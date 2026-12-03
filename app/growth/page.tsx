"use client";

import { useEffect, useState, type FormEvent } from "react";
import AuthForm from "@/components/AuthForm";
import type { Account } from "@/lib/auth";
import type { StrategyInput, StrategyOutput } from "@/lib/strategy";
import { ensurePlayableVideo, normaliseClipFile } from "@/lib/video-client";
import { seekVideoFrame } from "@/lib/montage";
import styles from "./strategy.module.css";

type Reading = { source: string; views: number | null; likes: number | null; comments: number | null; shares: number | null; observedAt: number };
type Post = { id: string; kind: string; url: string; briefIndex: number | null; publishedAt: number | null; readings: Reading[] };
type VideoReview = { id: string; kind: string; durationSeconds: number; analysis: { summary: string; whatWorks: string; biggestGap: string; fixes: Array<{ atSeconds: number; observation: string; action: string }>; nextVersion: string; limitation: string }; createdAt: number };
type Plan = { id: string; mode: "launch" | "grow"; platform: "instagram" | "youtube"; input: StrategyInput; output: StrategyOutput & { research?: { status: string; examples: Array<{ url: string; title: string; channel: string; views: number | null; publishedAt: string }> } }; source: string; revision: number; posts: Post[]; actions: Array<{ actionKey: string; completedAt: number }>; videos: VideoReview[]; createdAt: number };
type PlanSummary = { id: string; mode: string; platform: string; topic: string; revision: number; updatedAt: number };
type Step = "choose" | "audience" | "capacity" | "evidence" | "account" | "dashboard";

const blankPast = () => ({ url: "", note: "", views: null as number | null, likes: null as number | null, shares: null as number | null });
const blankReference = () => ({ url: "", note: "" });
const initialInput = (): StrategyInput => ({ mode: "launch", platform: "instagram", audience: "", topic: "", experience: "new", minutesPerWeek: 180, goal: "", postingWindow: "evening", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/London", pastPosts: [], referenceLinks: [] });

async function json<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...options });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) throw new Error(data?.error || `Request failed (HTTP ${response.status}).`);
  return data as T;
}
const postJson = <T,>(url: string, value: unknown) => json<T>(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value) });

async function sampleVideo(file: File): Promise<{ duration: number; frames: Array<{ at: number; image: string }> }> {
  await ensurePlayableVideo(file);
  const url = URL.createObjectURL(file), video = document.createElement("video");
  video.preload = "auto"; video.muted = true; video.playsInline = true;
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("Video inspection took too long. Try a shorter MP4 file.")), 12_000);
      video.onloadedmetadata = () => { window.clearTimeout(timeout); resolve(); };
      video.onerror = () => { window.clearTimeout(timeout); reject(new Error("This browser could not inspect the video. Try an MP4 file.")); };
      video.src = url; video.load();
    });
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration < 1 || duration > 600) throw new Error("Use a video between 1 second and 10 minutes.");
    const count = Math.min(6, Math.max(3, Math.ceil(duration / 7)));
    const frames: Array<{ at: number; image: string }> = [];
    for (let index = 0; index < count; index++) {
      const at = Math.min(duration - .05, index === 0 ? Math.min(.1, duration / 10) : duration * index / (count - 1));
      await seekVideoFrame(video, at);
      const canvas = document.createElement("canvas"), scale = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale)); canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Your browser could not inspect the video frames.");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = canvas.toDataURL("image/jpeg", .64);
      if (image.length > 240_000) throw new Error("Preview frames were too large. Try a smaller video.");
      frames.push({ at, image });
    }
    return { duration, frames };
  } finally { video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); }
}

export default function GrowthPage() {
  const [step, setStep] = useState<Step>("choose");
  const [input, setInput] = useState<StrategyInput>(initialInput);
  const [account, setAccount] = useState<Account | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoKind, setVideoKind] = useState<"raw" | "edited">("raw");
  const [transcript, setTranscript] = useState("");
  const [postUrl, setPostUrl] = useState("");
  const [postDate, setPostDate] = useState(new Date().toISOString().slice(0, 10));
  const [postBrief, setPostBrief] = useState("0");
  const [metricPost, setMetricPost] = useState("");
  const [metricValues, setMetricValues] = useState({ views: "", likes: "", comments: "", shares: "" });
  const [youtubeEnabled, setYoutubeEnabled] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get("mode");
    if (mode === "launch" || mode === "grow") { setInput((current) => ({ ...current, mode })); setStep("audience"); }
    void json<{ account: Account | null }>("/api/auth/me").then(async ({ account }) => {
      setAccount(account);
      if (account) {
        const list = await json<{ plans: PlanSummary[] }>("/api/strategy/plans");
        setPlans(list.plans);
        const id = params.get("plan");
        if (id) { const result = await json<{ plan: Plan }>(`/api/strategy/plans/${encodeURIComponent(id)}`); setPlan(result.plan); setStep("dashboard"); }
      }
    }).catch(() => {}).finally(() => setAuthReady(true));
    void json<{ youtubeEnabled?: boolean }>("/api/config").then((data) => setYoutubeEnabled(Boolean(data.youtubeEnabled))).catch(() => {});
  }, []);

  async function loadPlan(id: string) {
    const result = await json<{ plan: Plan }>(`/api/strategy/plans/${encodeURIComponent(id)}`);
    setPlan(result.plan); setStep("dashboard"); setError(""); setNotice("");
    window.history.replaceState(null, "", `/growth?plan=${id}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function next(nextStep: Step) { setError(""); setStep(nextStep); window.scrollTo({ top: 0, behavior: "smooth" }); }
  async function createPlan() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const clean = { ...input, pastPosts: input.pastPosts.filter((post) => post.url.trim()), referenceLinks: input.referenceLinks.filter((link) => link.url.trim()) };
      const result = await postJson<{ id: string; source: string }>("/api/strategy/plans", clean);
      await loadPlan(result.id);
      if (result.source === "starter") setNotice("Claude was unavailable or at capacity, so this is a clearly marked starter strategy you can still use.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not make your strategy."); }
    finally { setBusy(false); }
  }
  async function mutate(task: () => Promise<unknown>, success?: string): Promise<boolean> {
    if (busy || !plan) return false;
    setBusy(true); setError(""); setNotice("");
    try { await task(); await loadPlan(plan.id); if (success) setNotice(success); return true; }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this change."); return false; }
    finally { setBusy(false); }
  }
  async function addPost(event: FormEvent) {
    event.preventDefault(); if (!plan) return;
    const publishedAt = new Date(`${postDate}T12:00:00`).getTime();
    if (await mutate(() => postJson(`/api/strategy/plans/${plan.id}/posts`, { url: postUrl, briefIndex: postBrief === "none" ? null : Number(postBrief), publishedAt }), "Post linked. Add a result reading when it has had time to reach viewers.")) setPostUrl("");
  }
  async function addReading(event: FormEvent) {
    event.preventDefault(); if (!metricPost) return;
    const numbers = Object.fromEntries(Object.entries(metricValues).map(([key, value]) => [key, value.trim() === "" ? null : Number(value)]));
    if (await mutate(() => postJson(`/api/strategy/posts/${metricPost}/metrics`, { ...numbers, observedAt: Date.now() }), "Result saved as self-reported. Record another reading later to see change over time.")) setMetricValues({ views: "", likes: "", comments: "", shares: "" });
  }
  async function reviewVideo(event: FormEvent) {
    event.preventDefault(); if (!plan || !videoFile || busy) return;
    setBusy(true); setError(""); setNotice("Inspecting sampled frames and reviewing the brief. This may take up to a minute.");
    try {
      if (videoFile.size > 30 * 1024 * 1024) throw new Error("Use a video under 30 MB.");
      const usableFile = normaliseClipFile(videoFile);
      if (!usableFile) throw new Error("Use an MP4, MOV, M4V, or WebM video.");
      const sampled = await sampleVideo(usableFile);
      const form = new FormData(); form.set("video", usableFile); form.set("kind", videoKind); form.set("duration", String(sampled.duration)); form.set("frames", JSON.stringify(sampled.frames)); form.set("transcript", transcript);
      await json(`/api/strategy/plans/${plan.id}/videos`, { method: "POST", body: form });
      setVideoFile(null); setTranscript(""); await loadPlan(plan.id); setNotice("Video review saved. Your original upload is available below.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not review this video."); setNotice(""); }
    finally { setBusy(false); }
  }

  return <div className={styles.page}>
    <header className={styles.header}><a className={styles.brand} href="/">sendwise<span>.</span></a><nav aria-label="Main navigation"><a href="/">Home</a><a href="/studio">Reel tool</a></nav></header>
    <main className={styles.main}>
      {step !== "dashboard" && <div className={styles.progress}><span>{step === "choose" ? "Choose your path" : step === "audience" ? "1 / 3 · Your audience" : step === "capacity" ? "2 / 3 · Your routine" : step === "evidence" ? "3 / 3 · Your examples" : "Save your strategy"}</span><div aria-hidden="true"><i style={{ width: step === "choose" ? "0%" : step === "audience" ? "33%" : step === "capacity" ? "66%" : "100%" }} /></div></div>}
      {step === "choose" && <section className={styles.intro}><p className={styles.kicker}>START HERE</p><h1>Make your next post <em>count.</em></h1><p>Choose where you are today. You’ll leave with a content plan, three post briefs, and a clear first move.</p><div className={styles.choiceGrid}><button onClick={() => { setInput({ ...initialInput(), mode: "launch" }); next("audience"); }}><strong>Launch a new account</strong><span>Find your audience, angle, and first week of posts.</span></button><button onClick={() => { setInput({ ...initialInput(), mode: "grow" }); next("audience"); }}><strong>Grow an account I already have</strong><span>Use your existing posts to choose a better next test.</span></button></div>{authReady && account && plans.length > 0 && <div className={styles.saved}><h2>Your strategies</h2>{plans.map((item) => <button key={item.id} onClick={() => void loadPlan(item.id)}>{item.topic} <span>{item.platform} · updated {new Date(item.updatedAt).toLocaleDateString()}</span></button>)}</div>}</section>}
      {step === "audience" && <section className={styles.wizard}><button className={styles.back} onClick={() => next("choose")}>Back</button><p className={styles.kicker}>{input.mode === "launch" ? "LAUNCH A NEW ACCOUNT" : "GROW AN EXISTING ACCOUNT"}</p><h1>Who should stop scrolling?</h1><p className={styles.lede}>Specific people and problems make better posts than broad niches.</p><div className={styles.panel}><label htmlFor="platform">Where will you post first?</label><select id="platform" value={input.platform} onChange={(event) => setInput({ ...input, platform: event.target.value as StrategyInput["platform"], pastPosts: [], referenceLinks: [] })}><option value="instagram">Instagram</option><option value="youtube">YouTube</option></select><label htmlFor="audience">Who is it for?</label><input id="audience" placeholder="e.g. Manchester students starting strength training" maxLength={120} value={input.audience} onChange={(event) => setInput({ ...input, audience: event.target.value })} /><label htmlFor="topic">What can you help them with?</label><input id="topic" placeholder="e.g. simple gym routines on a student budget" maxLength={120} value={input.topic} onChange={(event) => setInput({ ...input, topic: event.target.value })} /><button className={styles.primary} disabled={input.audience.trim().length < 5 || input.topic.trim().length < 3} onClick={() => next("capacity")}>Continue</button></div></section>}
      {step === "capacity" && <section className={styles.wizard}><button className={styles.back} onClick={() => next("audience")}>Back</button><p className={styles.kicker}>YOUR ROUTINE</p><h1>Make it fit your life.</h1><p className={styles.lede}>A plan is useful only if you can keep doing it.</p><div className={styles.panel}><label htmlFor="experience">Your experience</label><select id="experience" value={input.experience} onChange={(event) => setInput({ ...input, experience: event.target.value as StrategyInput["experience"] })}><option value="new">New to posting</option><option value="some">Posted a few times</option><option value="experienced">Post regularly</option></select><label htmlFor="time">Time you can spend each week</label><select id="time" value={input.minutesPerWeek} onChange={(event) => setInput({ ...input, minutesPerWeek: Number(event.target.value) })}><option value={60}>About 1 hour</option><option value={180}>About 3 hours</option><option value={360}>About 6 hours</option><option value={600}>About 10 hours</option></select><label htmlFor="window">When can you usually post?</label><select id="window" value={input.postingWindow} onChange={(event) => setInput({ ...input, postingWindow: event.target.value as StrategyInput["postingWindow"] })}><option value="morning">Morning</option><option value="midday">Midday</option><option value="evening">Evening</option><option value="varies">It varies</option></select><label htmlFor="goal">What would make the next month worthwhile?</label><textarea id="goal" rows={3} maxLength={200} placeholder="e.g. publish six useful posts and get my first 20 real conversations" value={input.goal} onChange={(event) => setInput({ ...input, goal: event.target.value })} /><button className={styles.primary} disabled={input.goal.trim().length < 8} onClick={() => next("evidence")}>Continue</button></div></section>}
      {step === "evidence" && <section className={styles.wizard}><button className={styles.back} onClick={() => next("capacity")}>Back</button><p className={styles.kicker}>WHAT WE CAN LEARN</p><h1>{input.mode === "grow" ? "Bring your real posts." : "Bring a useful example."}</h1><p className={styles.lede}>Links and results help us avoid generic advice. You can skip this and start with a first experiment.</p><div className={styles.panel}>{input.mode === "grow" && <><h2>Your past posts <small>up to 3</small></h2><p className={styles.hint}>Use direct public post links. Numbers you type are labelled self-reported.</p>{input.pastPosts.map((post, index) => <div className={styles.example} key={index}><div className={styles.exampleTop}><strong>Post {index + 1}</strong><button type="button" onClick={() => setInput({ ...input, pastPosts: input.pastPosts.filter((_, i) => i !== index) })}>Remove</button></div><input aria-label={`Post ${index + 1} link`} type="url" placeholder={input.platform === "instagram" ? "https://www.instagram.com/reel/..." : "https://www.youtube.com/watch?v=..."} value={post.url} onChange={(event) => setInput({ ...input, pastPosts: input.pastPosts.map((item, i) => i === index ? { ...item, url: event.target.value } : item) })} /><textarea aria-label={`What you noticed about post ${index + 1}`} rows={2} placeholder="What was the hook or format? What did people say?" maxLength={300} value={post.note} onChange={(event) => setInput({ ...input, pastPosts: input.pastPosts.map((item, i) => i === index ? { ...item, note: event.target.value } : item) })} /><div className={styles.metricsRow}>{(["views", "likes", "shares"] as const).map((key) => <label key={key}>{key}<input type="number" min={0} max={2_000_000_000} inputMode="numeric" value={post[key] ?? ""} onChange={(event) => setInput({ ...input, pastPosts: input.pastPosts.map((item, i) => i === index ? { ...item, [key]: event.target.value === "" ? null : Number(event.target.value) } : item) })} /></label>)}</div></div>)}{input.pastPosts.length < 3 && <button className={styles.secondary} type="button" onClick={() => setInput({ ...input, pastPosts: [...input.pastPosts, blankPast()] })}>Add a past post</button>}</>}
      <h2>Posts you admire <small>optional · up to 3</small></h2><p className={styles.hint}>Tell us what you like about them. A link alone does not let us watch or measure the post.</p>{input.referenceLinks.map((link, index) => <div className={styles.example} key={index}><div className={styles.exampleTop}><strong>Reference {index + 1}</strong><button type="button" onClick={() => setInput({ ...input, referenceLinks: input.referenceLinks.filter((_, i) => i !== index) })}>Remove</button></div><input aria-label={`Reference ${index + 1} link`} type="url" placeholder={input.platform === "instagram" ? "Instagram post link" : "YouTube video link"} value={link.url} onChange={(event) => setInput({ ...input, referenceLinks: input.referenceLinks.map((item, i) => i === index ? { ...item, url: event.target.value } : item) })} /><input aria-label={`What you like about reference ${index + 1}`} placeholder="What works about it?" maxLength={300} value={link.note} onChange={(event) => setInput({ ...input, referenceLinks: input.referenceLinks.map((item, i) => i === index ? { ...item, note: event.target.value } : item) })} /></div>)}{input.referenceLinks.length < 3 && <button className={styles.secondary} type="button" onClick={() => setInput({ ...input, referenceLinks: [...input.referenceLinks, blankReference()] })}>Add a reference</button>}<div className={styles.researchNote}>{input.platform === "youtube" ? youtubeEnabled ? "We can also inspect recent public YouTube examples and counts for this topic." : "Live YouTube research is not connected yet. Your own examples still shape the plan." : "Instagram does not expose arbitrary personal post results to this app. Your notes and self-entered counts remain clearly labelled."}</div><button className={styles.primary} onClick={() => { if (account) void createPlan(); else next("account"); }} disabled={busy}>{busy ? "Making your strategy…" : "Build my strategy"}</button></div></section>}
      {step === "account" && <section className={styles.wizard}><button className={styles.back} onClick={() => next("evidence")}>Back</button><p className={styles.kicker}>SAVE YOUR WORK</p><h1>Keep your strategy.</h1><p className={styles.lede}>Create an account or sign in so your plan, links, and results stay together across devices.</p><div className={styles.panel}><AuthForm onAuthenticated={(nextAccount) => { setAccount(nextAccount); void createPlan(); }} /></div></section>}
      {step === "dashboard" && plan && <div className={styles.dashboard}><div className={styles.dashboardTop}><div><p className={styles.kicker}>{plan.mode === "launch" ? "LAUNCH STRATEGY" : "GROWTH STRATEGY"} · {plan.platform.toUpperCase()}</p><h1>Post with a plan.</h1><p className={styles.lede}>For {plan.input.audience}. Made around {plan.input.minutesPerWeek / 60} hours a week.</p></div><button className={styles.secondary} onClick={() => { setPlan(null); next("choose"); window.history.replaceState(null, "", "/growth"); }}>Your strategies</button></div>
        <div className={styles.evidenceBar}><strong>{plan.source === "ai" ? "Claude-assisted strategy" : "Starter strategy"}</strong><span>Revision {plan.revision}</span><span>Results you enter are marked self-reported.</span></div>
        {error && <p className={styles.error} role="alert">{error}</p>}{notice && <p className={styles.notice} role="status">{notice}</p>}
        <section className={styles.promise}><p className={styles.kicker}>YOUR ACCOUNT PROMISE</p><h2>{plan.output.accountPromise}</h2><div><div><span>Profile bio draft</span><p>{plan.output.bio}</p></div><div><span>Why this angle</span><p>{plan.output.positioning}</p></div></div></section>
        <section className={styles.section}><div className={styles.sectionHead}><div><p className={styles.kicker}>WHAT TO POST</p><h2>Three content themes</h2></div></div><div className={styles.themeGrid}>{plan.output.themes.map((theme, index) => <article key={index}><span>0{index + 1}</span><h3>{theme.name}</h3><p>{theme.angle}</p></article>)}</div></section>
        <section className={styles.section}><div className={styles.sectionHead}><div><p className={styles.kicker}>READY TO MAKE</p><h2>Your next three posts</h2></div><span className={styles.muted}>One brief is enough to start.</span></div><div className={styles.briefGrid}>{plan.output.briefs.map((brief, index) => <article className={styles.brief} key={index}><div className={styles.briefHead}><span>POST 0{index + 1}</span><span>{brief.format}</span></div><h3>{brief.title}</h3><p className={styles.hook}>“{brief.hook}”</p><ol>{brief.talkingPoints.map((point, i) => <li key={i}>{point}</li>)}</ol><div className={styles.briefMeta}><strong>Caption</strong><p>{brief.caption}</p><strong>Call to action</strong><p>{brief.callToAction}</p><strong>Distribution</strong><p>{brief.distribution}</p></div><a className={styles.toolButton} href={`/studio?brief=${encodeURIComponent(`${brief.title}. Hook: ${brief.hook}. Show: ${brief.talkingPoints.join(" ")}`.slice(0, 480))}`}>Make a Reel from this brief</a></article>)}</div><p className={styles.hint}>The Reel maker is optional. You can film, edit, and publish in your own apps.</p></section>
        <section className={styles.section}><div className={styles.sectionHead}><div><p className={styles.kicker}>NEXT SEVEN DAYS</p><h2>Small actions, real progress</h2></div><span className={styles.muted}>{plan.actions.length} of 7 done</span></div><div className={styles.checklist}>{plan.output.checklist.map((item) => { const key = `day-${item.day}`, done = plan.actions.some((action) => action.actionKey === key); return <label key={key}><input type="checkbox" checked={done} disabled={busy} onChange={(event) => void mutate(() => postJson(`/api/strategy/plans/${plan.id}/actions`, { actionKey: key, done: event.target.checked }))} /><span>DAY {item.day}</span><strong>{item.action}</strong></label>; })}</div></section>
        <section className={styles.insightGrid}><article><p className={styles.kicker}>WHAT THE EVIDENCE SUGGESTS</p><h2>{plan.output.marketObservation}</h2>{plan.output.research?.status === "available" && plan.output.research.examples.length > 0 && <div className={styles.sources}><strong>Recent public YouTube examples</strong>{plan.output.research.examples.map((example) => <a key={example.url} href={example.url} target="_blank" rel="noopener noreferrer">{example.title} <span>{example.channel}{example.views !== null ? ` · ${example.views.toLocaleString()} public views` : ""}</span></a>)}</div>}<p className={styles.hint}>Market examples show what exists, not what will work for your account.</p></article><article><p className={styles.kicker}>ONE TEST TO RUN</p><h2>{plan.output.nextTest}</h2><p>{plan.output.growthHypothesis}</p><div className={styles.timeBox}><strong>When to try posting</strong><p>{plan.output.timing.suggestion}</p><span>{plan.output.timing.reason}</span></div></article></section>
        <section className={styles.section}><div className={styles.sectionHead}><div><p className={styles.kicker}>WATCH YOUR OWN WORK</p><h2>Review a video before you post</h2></div></div><div className={styles.twoColumn}><form className={styles.panel} onSubmit={(event) => void reviewVideo(event)}><p>Upload a raw take or an edited cut. We inspect sampled frames and give concrete changes for the next version.</p><div className={styles.segmented}><button type="button" className={videoKind === "raw" ? styles.selected : ""} onClick={() => setVideoKind("raw")}>Raw footage</button><button type="button" className={videoKind === "edited" ? styles.selected : ""} onClick={() => setVideoKind("edited")}>Edited cut</button></div><label htmlFor="video-file">Your video · MP4, MOV, or WebM · under 30 MB</label><input id="video-file" type="file" accept="video/mp4,video/quicktime,video/webm,.mov,.m4v" onChange={(event) => setVideoFile(event.target.files?.[0] || null)} required />{videoFile && <p className={styles.hint}>{videoFile.name} · {(videoFile.size / 1024 / 1024).toFixed(1)} MB</p>}<label htmlFor="transcript">What do you say? <small>optional, helps review the hook</small></label><textarea id="transcript" rows={3} maxLength={2000} value={transcript} onChange={(event) => setTranscript(event.target.value)} placeholder="Paste a rough transcript or the opening line" /><p className={styles.hint}>We do not hear the audio or see every frame. Feedback states these limits.</p><button className={styles.primary} disabled={busy || !videoFile}>{busy ? "Reviewing…" : "Review my video"}</button></form><div className={styles.reviewList}>{plan.videos.length ? plan.videos.map((video) => <article key={video.id}><div className={styles.exampleTop}><strong>{video.kind === "raw" ? "Raw take" : "Edited cut"} review</strong><span>{new Date(video.createdAt).toLocaleDateString()}</span></div><video controls playsInline preload="metadata" src={`/api/strategy/videos/${video.id}`} /><h3>{video.analysis.summary}</h3><p><strong>Working:</strong> {video.analysis.whatWorks}</p><p><strong>Biggest gap:</strong> {video.analysis.biggestGap}</p><ul>{video.analysis.fixes.map((fix, index) => <li key={index}><strong>About {Math.round(fix.atSeconds)}s:</strong> {fix.observation} {fix.action}</li>)}</ul><p><strong>Next version:</strong> {video.analysis.nextVersion}</p><p className={styles.hint}>{video.analysis.limitation}</p><a href={`/api/strategy/videos/${video.id}?download=1`}>Download original video</a></article>) : <div className={styles.empty}>Your video reviews will appear here. The original file stays private to your account.</div>}</div></div></section>
        <section className={styles.section}><div className={styles.sectionHead}><div><p className={styles.kicker}>AFTER YOU PUBLISH</p><h2>Track the next post</h2></div></div><div className={styles.twoColumn}><form className={styles.panel} onSubmit={(event) => void addPost(event)}><p>Paste the direct Instagram or YouTube post link. Sendwise does not publish to your account.</p><label htmlFor="published-link">Published post link</label><input id="published-link" type="url" required placeholder={plan.platform === "instagram" ? "https://www.instagram.com/reel/..." : "https://www.youtube.com/watch?v=..."} value={postUrl} onChange={(event) => setPostUrl(event.target.value)} /><label htmlFor="published-date">Date published</label><input id="published-date" type="date" required value={postDate} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setPostDate(event.target.value)} /><label htmlFor="published-brief">Which brief?</label><select id="published-brief" value={postBrief} onChange={(event) => setPostBrief(event.target.value)}><option value="none">My own idea</option>{plan.output.briefs.map((brief, index) => <option key={index} value={index}>{brief.title}</option>)}</select><button className={styles.primary} disabled={busy}>Save published link</button></form><div className={styles.postList}>{plan.posts.filter((post) => post.kind === "published").length ? plan.posts.filter((post) => post.kind === "published").map((post) => <article key={post.id}><a href={post.url} target="_blank" rel="noopener noreferrer">{post.url}</a><p>{post.briefIndex !== null ? `From brief ${post.briefIndex + 1}` : "Your own idea"} · {post.publishedAt ? new Date(post.publishedAt).toLocaleDateString() : "date unknown"}</p>{post.readings.length ? <div className={styles.readings}>{post.readings.map((reading, index) => <div key={index}><strong>{reading.views?.toLocaleString() ?? "—"} views</strong><span>{reading.source === "youtube_public" ? "YouTube public count" : "Self-reported"} · {new Date(reading.observedAt).toLocaleString()}</span></div>)}</div> : <p className={styles.hint}>No readings yet.</p>}{plan.platform === "youtube" && youtubeEnabled && <button className={styles.textButton} disabled={busy} onClick={() => void mutate(() => postJson(`/api/strategy/posts/${post.id}/sync`, {}), "Public YouTube counts updated.")}>Update public YouTube counts</button>}</article>) : <div className={styles.empty}>Your published links and dated results will appear here.</div>}</div></div>{plan.posts.length > 0 && <form className={styles.metricForm} onSubmit={(event) => void addReading(event)}><h3>Record a result reading</h3><p>Enter what the platform shows now. This is self-reported until an official API confirms it.</p><label htmlFor="metric-post">Post</label><select id="metric-post" value={metricPost} required onChange={(event) => setMetricPost(event.target.value)}><option value="">Choose a post</option>{plan.posts.map((post) => <option key={post.id} value={post.id}>{post.kind === "baseline" ? "Past post" : "New post"} · {post.url.slice(0, 55)}</option>)}</select><div className={styles.metricsRow}>{(["views", "likes", "comments", "shares"] as const).map((key) => <label key={key}>{key}<input type="number" min={0} max={2_000_000_000} inputMode="numeric" value={metricValues[key]} onChange={(event) => setMetricValues({ ...metricValues, [key]: event.target.value })} /></label>)}</div><button className={styles.primary} disabled={busy}>Save reading</button></form>}</section>
        <section className={styles.revise}><div><p className={styles.kicker}>LEARN, THEN ADJUST</p><h2>Ready for your next move?</h2><p>Use completed actions, published links, result readings, and video reviews to revise your briefs. One creative change at a time.</p></div><button className={styles.primary} disabled={busy || (!plan.actions.length && !plan.posts.some((post) => post.kind === "published"))} onClick={() => void mutate(() => postJson(`/api/strategy/plans/${plan.id}/revise`, {}), "Your next briefs and test have been revised. Your completed checklist stays intact.")}>{busy ? "Working…" : "Revise my next step"}</button></section>
      </div>}
      {error && step !== "dashboard" && <p className={styles.error} role="alert">{error}</p>}
    </main><footer className={styles.footer}><span>Sendwise · Made in Manchester</span><a href="/studio">Make a Reel</a></footer>
  </div>;
}
