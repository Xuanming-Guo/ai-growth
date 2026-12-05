"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import VideoEditor from "@/components/VideoEditor";
import { PlatformIcon } from "@/lib/platform-icons";
import styles from "./create.module.css";

type Platform = "instagram" | "tiktok";
type VisualAnalysis = { opening: string; sequence: string; visibleText: string; format: string; reusableIdea: string };
type PublicPost = { videoId: string; url: string; caption: string; views: number | null; postedAt: number | null; mediaKind?: string | null; analysis?: VisualAnalysis | null };
type PublicScan = { status: "not_requested" | "queued" | "ready" | "unavailable"; handle: string; requestedAt?: number; scannedAt?: number | null; postCount?: number; listingFinished?: boolean; analyzedCount?: number; inspectionUnavailable?: number; posts?: PublicPost[]; usualViews?: number | null; best?: (PublicPost & { score: number }) | null; visualExamples?: PublicPost[]; source?: string; error?: string };
type PreparedVideo = { id?: string; handle: string; status: "not_requested" | "scan_pending" | "inspecting" | "planning" | "queued" | "rendering" | "ready" | "failed"; script?: { hook: string; lines: string[]; cta: string; caption: string; topic: string; sourceSummary: string } | null; analysis?: { postCount: number; usualViews: number | null; bestViews: number | null; bestUrl: string | null; sourceVideos?: { videoId: string; url: string; views: number | null; mediaKind: string | null; selectionReason: string; notes: unknown }[]; visualExamples: { url: string; views: number | null; notes: unknown }[]; disclosure: string; outputNote?: string | null } | null; previewUrl?: string | null; downloadUrl?: string | null; sourceVideoUrls?: string[]; mediaSource?: "recycled" | "text-only-fallback" | null; error?: string | null; remixError?: string | null; message?: string };
type Lead = { name: string; website: string; reason: string; sourceUrl: string; contactEmail?: string; contactSourceUrl?: string; emailDraft: string };
const maxBytes = 150 * 1024 * 1024;

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.text();
  try { return JSON.parse(body) as T; }
  catch { throw new Error(response.ok ? "The server returned an empty response. Try again." : `The server could not complete this request (${response.status}).`); }
}

function opening(caption: string) {
  return caption.split("\n").map((line) => line.replace(/[#@][\w.]+/g, "").trim()).find((line) => line.length > 3)?.slice(0, 80) || "";
}

function emailLink(email: string, draft: string) {
  if (!/^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(email)) return null;
  const [subjectLine, ...body] = draft.split("\n");
  return `mailto:${email}?subject=${encodeURIComponent(subjectLine.replace(/^Subject:\s*/i, ""))}&body=${encodeURIComponent(body.join("\n").trim())}`;
}

export default function CreatePage() {
  const [platform, setPlatform] = useState<Platform>("tiktok");
  const [handle, setHandle] = useState("");
  const [activeHandle, setActiveHandle] = useState("");
  const [scan, setScan] = useState<PublicScan | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [prepared, setPrepared] = useState<PreparedVideo | null>(null);
  const [prepareBusy, setPrepareBusy] = useState(false);
  const [showProgress, setShowProgress] = useState(true);
  const progressDismiss = useRef<HTMLButtonElement>(null);
  const preparedRequested = useRef("");
  const upgradeAttempted = useRef("");
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [leadStatus, setLeadStatus] = useState("");
  const [leadsError, setLeadsError] = useState("");
  const [leadDrafts, setLeadDrafts] = useState<Record<string, string>>({});
  const leadsRequested = useRef("");
  const activeRequest = useRef("");
  const [source, setSource] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [topic, setTopic] = useState("");
  const [draftHook, setDraftHook] = useState("");
  const [draftReason, setDraftReason] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [exported, setExported] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [copiedTarget, setCopiedTarget] = useState("");

  async function loadScan(name: string, publish = true) {
    const response = await fetch(`/api/agent/public-tiktok?handle=${encodeURIComponent(name)}`, { cache: "no-store" });
    const result = await readJson<PublicScan>(response);
    if (!response.ok) throw new Error(result.error || "Could not read the public scan.");
    if (publish && activeRequest.current === `tiktok:${name}`) setScan(result);
    return result;
  }

  async function requestPrepared(name: string) {
    if (preparedRequested.current === name) return;
    preparedRequested.current = name;
    setPrepareBusy(true);
    try {
      const response = await fetch("/api/agent/prepared-video", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: name }) });
      const result = await readJson<PreparedVideo>(response);
      if (!response.ok) throw new Error(result.error || "Could not prepare your video.");
      if (activeRequest.current !== `tiktok:${name}`) return;
      setPrepared(result);
      if (result.status === "scan_pending" || result.status === "inspecting" || (result.status === "ready" && result.mediaSource === "text-only-fallback")) preparedRequested.current = "";
    } catch (cause) { if (activeRequest.current === `tiktok:${name}`) { setError(cause instanceof Error ? cause.message : "Could not prepare your video."); preparedRequested.current = ""; } }
    finally { setPrepareBusy(false); }
  }

  async function requestLeads(name: string) {
    if (leadsRequested.current === name) return;
    leadsRequested.current = name;
    try {
      const response = await fetch("/api/agent/prepared-video/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: name }) });
      const result = await readJson<{ leads?: Lead[]; status?: string; error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Could not find local businesses.");
      if (activeRequest.current === `tiktok:${name}`) { setLeads(result.leads || []); setLeadStatus(result.status || "available"); if (result.leads?.length) setShowProgress(false); }
    } catch (cause) { if (activeRequest.current === `tiktok:${name}`) { setLeadsError(cause instanceof Error ? cause.message : "Could not find local businesses."); leadsRequested.current = ""; } }
  }

  async function begin(name: string, chosen: Platform) {
    const clean = name.trim().replace(/^@/, "");
    if (!new RegExp(`^[A-Za-z0-9._]{2,${chosen === "tiktok" ? 24 : 30}}$`).test(clean)) { setError("Enter a valid account handle."); return; }
    activeRequest.current = `${chosen}:${clean}`;
    setHandle(clean); setPlatform(chosen); setActiveHandle(clean); setError(""); setScan(null); setPrepared(null); setLeads(null); setLeadDrafts({}); setLeadsError(""); setLeadStatus(""); setShowProgress(true); preparedRequested.current = ""; upgradeAttempted.current = ""; leadsRequested.current = "";
    window.history.replaceState(null, "", `/create?platform=${chosen}&handle=${encodeURIComponent(clean)}`);
    if (chosen !== "tiktok") return;
    setScanBusy(true);
    try {
      const existing = await loadScan(clean, false);
      if (activeRequest.current !== `tiktok:${clean}`) return;
      const recent = existing.scannedAt && Date.now() - existing.scannedAt < (existing.listingFinished || (existing.postCount || 0) >= 500 ? 6 * 60 * 60_000 : 15 * 60_000);
      const pending = existing.status === "queued" && existing.requestedAt && Date.now() - existing.requestedAt < 20 * 60_000;
      if (pending || (existing.status === "ready" && recent)) { setScan(existing); return; }
      const response = await fetch("/api/agent/public-tiktok", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: clean }) });
      const result = await readJson<PublicScan>(response);
      if (!response.ok) throw new Error(result.error || "Could not queue this scan.");
      if (activeRequest.current === `tiktok:${clean}`) setScan(result.status === "ready" ? await loadScan(clean, false) : result);
    } catch (cause) { if (activeRequest.current === `tiktok:${clean}`) setError(cause instanceof Error ? cause.message : "Could not start the scan."); }
    finally { setScanBusy(false); }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const chosen = params.get("platform") === "instagram" ? "instagram" : "tiktok";
    const given = params.get("handle") || "";
    const timer = window.setTimeout(() => { setPlatform(chosen); if (given) void begin(given, chosen); }, 0);
    return () => window.clearTimeout(timer);
    // Read the incoming URL once; later changes come from the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "queued" || !activeHandle) return;
    const timer = window.setInterval(() => {
      if (scan.requestedAt && Date.now() - scan.requestedAt >= 20 * 60_000) void begin(activeHandle, "tiktok");
      else void loadScan(activeHandle).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not check your scan."));
    }, 8_000);
    return () => window.clearInterval(timer);
    // Polling is keyed by the active scan; begin reads the latest form state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform, scan?.status, scan?.requestedAt, activeHandle]);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "ready" || !activeHandle) return;
    const timer = window.setTimeout(() => { void requestPrepared(activeHandle); }, 0);
    return () => window.clearTimeout(timer);
    // The first completed scan starts one prepared video for this handle.
  }, [platform, scan?.status, activeHandle]);
  useEffect(() => {
    if (!activeHandle || !["inspecting", "planning", "queued", "rendering"].includes(prepared?.status || "")) return;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`/api/agent/prepared-video?handle=${encodeURIComponent(activeHandle)}`, { cache: "no-store" });
        const result = await readJson<PreparedVideo>(response);
        if (!response.ok) throw new Error(result.error || "Could not check the video.");
        if (activeRequest.current === `tiktok:${activeHandle}`) setPrepared(result);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not check the video."); }
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [activeHandle, prepared?.status]);
  useEffect(() => {
    if (!activeHandle || !["scan_pending", "inspecting"].includes(prepared?.status || "")) return;
    const timer = window.setInterval(() => {
      if (prepared?.status === "inspecting") void loadScan(activeHandle).catch(() => {});
      void requestPrepared(activeHandle);
    }, 10_000);
    return () => window.clearInterval(timer);
    // Recheck while the public scan and sampled-frame inspection progress.
  }, [activeHandle, prepared?.status]);
  useEffect(() => {
    if (platform !== "tiktok" || !prepared?.script?.topic || !activeHandle) return;
    const timer = window.setTimeout(() => { void requestLeads(activeHandle); }, 0);
    return () => window.clearTimeout(timer);
    // Research can start once the post plan exists; rendering may continue.
  }, [platform, prepared?.script?.topic, activeHandle]);
  useEffect(() => {
    if (platform !== "tiktok" || !activeHandle || prepared?.status !== "ready" || prepared.mediaSource !== "text-only-fallback") return;
    const timer = window.setInterval(() => { void loadScan(activeHandle).catch(() => {}); }, 20_000);
    return () => window.clearInterval(timer);
  }, [platform, activeHandle, prepared?.status, prepared?.mediaSource]);
  useEffect(() => {
    if (prepared?.status !== "ready" || prepared.mediaSource !== "text-only-fallback" || !activeHandle || !scan?.analyzedCount) return;
    const key = `${activeHandle}:${scan.analyzedCount}`;
    if (upgradeAttempted.current === key) return;
    upgradeAttempted.current = key;
    preparedRequested.current = "";
    const timer = window.setTimeout(() => { void requestPrepared(activeHandle); }, 0);
    return () => window.clearTimeout(timer);
  }, [activeHandle, prepared?.status, prepared?.mediaSource, scan?.analyzedCount]);

  function submit(event: FormEvent) { event.preventDefault(); void begin(handle, platform); }
  function selectVideo(file: File | null) {
    setError(""); setExported(null);
    if (!file) return;
    if (!file.type.startsWith("video/") || file.size > maxBytes) { setError("Choose a video under 150 MB from your own camera roll."); return; }
    setSource(file);
  }
  async function copyCaption(value: string, target: string) {
    try { await navigator.clipboard.writeText(value); setCopiedTarget(target); window.setTimeout(() => setCopiedTarget((current) => current === target ? "" : current), 2200); }
    catch { setError("Select the caption and copy it from the text box."); }
  }
  function recordExport(file: File) {
    if (file === source) { setExported(null); return; }
    setExported(file);
    void fetch("/api/exports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: crypto.randomUUID() }), keepalive: true }).catch(() => {});
  }
  async function suggestDraft() {
    setDraftBusy(true); setError("");
    try {
      const response = await fetch("/api/agent/post-draft", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ platform, handle, exampleCaption: best?.caption || "", topic }) });
      const result = await response.json() as { draft?: { hook: string; caption: string; reason: string }; error?: string };
      if (!response.ok || !result.draft) throw new Error(result.error || "Could not write a post draft.");
      setDraftHook(result.draft.hook); setCaption(result.draft.caption); setDraftReason(result.draft.reason); setExported(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not write a post draft."); }
    finally { setDraftBusy(false); }
  }

  const best = scan?.best;
  const usual = scan?.usualViews;
  const ready = activeHandle.length >= 2;
  const proofHref = `/start?platform=${platform}&handle=${encodeURIComponent(activeHandle)}`;
  const preparing = platform === "tiktok" && (scanBusy || scan?.status === "queued" || (prepareBusy && prepared?.status !== "ready") || Boolean(prepared && ["scan_pending", "inspecting", "planning", "queued", "rendering"].includes(prepared.status)));
  const activeStage = scanBusy || scan?.status === "queued" || !scan || prepared?.status === "scan_pending" ? 0 : prepareBusy && scan.analyzedCount ? 2 : prepared?.status === "inspecting" || (!prepared && !scan.analyzedCount) ? 1 : prepared?.status === "queued" || prepared?.status === "rendering" ? 3 : 2;
  const preparationStages = [
    { title: "Read public posts", detail: scan?.status === "ready" ? `${scan.postCount || 0} accessible posts measured` : "Reading the accessible public listing" },
    { title: "Inspect the footage", detail: scan?.analyzedCount ? `${scan.analyzedCount} posts sampled visually` : "Checking sampled frames from accessible posts" },
    { title: "Plan the cut", detail: prepared?.script ? "New hook and caption written" : "Choosing an angle from the evidence" },
    { title: "Render the MP4", detail: prepared?.status === "rendering" ? "Editing the video now" : "Waiting for the video runner" },
  ];
  const progressTitles = ["Reading the account", "Looking at the footage", "Finding the next move", "Making your video"];
  const progressDescriptions = [
    "We are collecting the accessible public posts and view counts for this account.",
    "We are checking sampled frames to understand what is actually on screen before using footage.",
    "The post angle, on-screen text and caption are being written from the measured posts.",
    "The cut is queued for rendering. You can leave this view; return to this browser session for the result.",
  ];
  const progressVisible = preparing && showProgress;
  useEffect(() => {
    if (!progressVisible) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    progressDismiss.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowProgress(false);
      if (event.key === "Tab") { event.preventDefault(); progressDismiss.current?.focus(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", onKeyDown); };
  }, [progressVisible]);
  const captionText = prepared?.script?.caption || "";
  return <div className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link><a href={ready ? proofHref : "/start"}>Proof cards</a></header>
    {progressVisible && <div className={styles.progressOverlay} role="dialog" aria-modal="true" aria-labelledby="progress-title" aria-describedby="progress-description">
      <div className={styles.progressAmbient} aria-hidden="true"><i /><i /><i /></div>
      <div className={styles.progressShell}>
        <div className={styles.progressTop}><span className={styles.progressBrand}>ABG<span>.</span><small>Automated Brand Growth</small></span><button ref={progressDismiss} type="button" className={styles.progressDismiss} onClick={() => setShowProgress(false)}>Continue browsing <span aria-hidden="true">×</span></button></div>
        <div className={styles.progressBody}>
          <div className={styles.progressStory}>
            <p className={styles.progressEyebrow}><span className={styles.liveDot} /> BUILDING YOUR NEXT POST <span>·</span> @{activeHandle}</p>
            <h2 id="progress-title">{progressTitles[activeStage]}<span>.</span></h2>
            <p id="progress-description" role="status" aria-live="polite">{progressDescriptions[activeStage]}</p>
            <div className={styles.progressSignal} aria-hidden="true"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
          </div>
          <ol className={styles.progressTimeline} aria-label="Video preparation progress">{preparationStages.map((stage, index) => <li key={stage.title} data-state={index < activeStage ? "done" : index === activeStage ? "active" : "waiting"} aria-current={index === activeStage ? "step" : undefined}><span className={styles.timelineNumber}>{index < activeStage ? "✓" : String(index + 1).padStart(2, "0")}</span><div><strong>{stage.title}</strong><small>{stage.detail}</small></div>{index === activeStage && <span className={styles.timelineActive} aria-hidden="true" />}</li>)}</ol>
        </div>
        <div className={styles.progressFooter}><span>Public data can be incomplete. We only claim what the scan can confirm.</span><span>YOUR POST IS BEING PREPARED</span></div>
      </div>
    </div>}
    <main className={styles.main}>
      <div className={styles.hero}>
      <div className={styles.heroCopy}>
        <p className={styles.eyebrow}>FROM REACH TO A REAL CONVERSATION</p>
        <h1>Find the right brand.<br /><em>Make your pitch.</em></h1>
        <p className={styles.intro}>{platform === "tiktok" ? "Enter a TikTok handle. We measure accessible posts, suggest Manchester businesses to approach, and prepare a video and pitch you can review." : "Enter your Instagram handle to make a proof card and pitch. Automatic Instagram scans are not connected yet."}</p>
      </div>
      <form className={styles.handleForm} onSubmit={submit}>
        <fieldset><legend>Choose a platform</legend><div className={styles.platforms}>{(["tiktok", "instagram"] as const).map((item) => <button key={item} type="button" aria-pressed={platform === item} onClick={() => { activeRequest.current = ""; setPlatform(item); setActiveHandle(""); setScan(null); setPrepared(null); setLeads(null); preparedRequested.current = ""; leadsRequested.current = ""; }}><PlatformIcon platform={item} size={18} />{item === "tiktok" ? "TikTok" : "Instagram"}</button>)}</div></fieldset>
        <label htmlFor="creator-handle">Your public handle</label><div className={styles.inputRow}><span>@</span><input id="creator-handle" value={handle} onChange={(event) => setHandle(event.target.value.replace(/^@/, ""))} placeholder="yourhandle" maxLength={30} autoCapitalize="none" autoComplete="off" required /><button disabled={scanBusy || prepareBusy}>{scanBusy ? "Reading posts…" : prepareBusy ? "Preparing…" : platform === "tiktok" ? "Find my next move" : "Continue"}</button></div>
        {platform === "tiktok" && <p className={styles.rights}>Some public TikTok posts or footage may not be retrievable.</p>}
      </form>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {ready && <>
        {platform === "tiktok" && <section className={`${styles.panel} ${styles.dealPanel}`} aria-labelledby="leads-title">
          <div className={styles.sectionHead}><span>01 / YOUR NEXT DEAL CONVERSATION</span><h2 id="leads-title">A local business you could pitch</h2><p>Manchester pilot. These are potential fits, not businesses that have agreed to sponsor anyone. The public account and view counts are not proof that you own it.</p></div>
          {scan?.status === "ready" && <div className={styles.dealEvidence}><span>{scan.postCount || 0} accessible posts measured</span><span>{scan.usualViews?.toLocaleString("en-GB") ?? "—"} median views</span><span>Public snapshot · counts can change</span><a href={proofHref}>Make a shareable proof card ↗</a></div>}
          {leads?.length ? <div className={styles.leads}>{leads.map((lead, index) => { const draft = leadDrafts[lead.website] ?? lead.emailDraft; const mailto = lead.contactEmail ? emailLink(lead.contactEmail, draft) : null; return <article key={`${lead.name}:${lead.website}`} className={index === 0 ? styles.featuredLead : undefined}>
            <span className={styles.leadEyebrow}>{index === 0 ? "START HERE" : "ALSO WORTH REVIEWING"}</span><h3>{lead.name}</h3><p>{lead.reason}</p>
            <div className={styles.leadContact}><strong>Where to reach them</strong>{lead.contactEmail ? <><a href={mailto || undefined}>{lead.contactEmail}</a><small>Public business email from a community map listing. Check it before sending.</small></> : <><span>No public email found in the source.</span><small>Use the business website to find a current contact.</small></>}</div>
            <div className={styles.leadDraft}><label htmlFor={`pitch-${index}`}>Your editable pitch</label><textarea id={`pitch-${index}`} rows={8} value={draft} onChange={(event) => setLeadDrafts((current) => ({ ...current, [lead.website]: event.target.value.slice(0, 1800) }))} /><div className={styles.leadActions}>{mailto && <a className={styles.leadPrimary} href={mailto}>Open email draft ↗</a>}<button type="button" onClick={() => void copyCaption(draft, `lead:${lead.website}`)}>{copiedTarget === `lead:${lead.website}` ? "Copied" : "Copy pitch"}</button><a href={lead.website} target="_blank" rel="noopener noreferrer">Business website ↗</a><a href={lead.contactSourceUrl || lead.sourceUrl} target="_blank" rel="noopener noreferrer">View source ↗</a></div></div>
          </article>; })}</div> : leads ? <p>{leadStatus === "unavailable" ? "Local research is temporarily unavailable." : "No suitable Manchester business match was found for this account yet."} <a href="/local">Browse open campaigns</a>.</p> : leadsError ? <p>{leadsError} <button className={styles.inline} type="button" onClick={() => void requestLeads(activeHandle)}>Try business search again</button>.</p> : <p role="status">{prepared?.script ? "Finding relevant Manchester businesses and preparing a pitch…" : "First we need to read the account and plan the post. Business matches will appear here before the video finishes."}</p>}
          <p className={styles.dealFootnote}>You decide whether to send a pitch. ABG has not verified business interest, a deal or payment. Only send as the account owner or with their permission. <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>.</p>
        </section>}
        <section className={`${styles.panel} ${styles.outputPanel}`} aria-labelledby="video-title"><div className={styles.sectionHead}><span>02 / YOUR NEXT POST</span><h2 id="video-title">{prepared?.status === "ready" ? "Your post is ready" : error && !preparing && !prepared ? "Video not started" : "Building your next post"}</h2>{prepared?.status === "ready" && <p>Review the cut, copy its caption, then publish from your account.</p>}</div>
          {platform === "instagram" ? <p>Automatic Instagram media access is not connected. TikTok public accounts can use the automatic video flow now. You can still make a post from your own footage in the editor below.</p> : <>
            {error && !preparing && !prepared && <p>The request stopped before a video was queued. See the message above, or use your own footage below.</p>}
            {preparing && <div className={styles.preparation} role="status"><span className={styles.liveDot} aria-hidden="true" /><div><strong>{progressTitles[activeStage]}</strong><p>{progressDescriptions[activeStage]}</p></div>{!progressVisible && <button type="button" className={styles.inline} onClick={() => setShowProgress(true)}>View progress</button>}</div>}
            {scan?.status === "unavailable" && <p role="alert">The public profile could not be read this time. <button className={styles.inline} type="button" onClick={() => void begin(activeHandle, platform)}>Try again</button>.</p>}
            {prepared?.status === "failed" && <p role="alert">{prepared.error || "We could not prepare a video from this profile."} <button className={styles.inline} type="button" onClick={() => { preparedRequested.current = ""; void requestPrepared(activeHandle); }}>Try again</button> in a minute, or use footage you own below.</p>}
            {prepared?.status === "scan_pending" && <p role="status">We are waiting for the public scan. <button className={styles.inline} type="button" onClick={() => { preparedRequested.current = ""; void requestPrepared(activeHandle); }}>Check again</button></p>}
            {prepared?.status === "ready" && prepared.previewUrl && <div className={styles.videoResult}>
              <video className={styles.preview} src={prepared.previewUrl} controls playsInline preload="metadata" aria-label="Your prepared vertical video" />
              <div className={styles.resultCopy}><p className={styles.resultLabel}>{prepared.mediaSource === "recycled" ? "FOOTAGE REMIX · VERTICAL MP4" : "TEXT-LED CUT · VERTICAL MP4"}</p><h3>{prepared.script?.hook || "Your next post"}</h3><p className={styles.evidence}>{prepared.mediaSource === "recycled" ? "Edited from accessible public media on the entered account. Check that you have the rights to reuse it before posting." : prepared.mediaSource === "text-only-fallback" ? prepared.analysis?.sourceVideos?.length ? "We inspected a source post, but its footage could not be retrieved for this edit. This version uses original text graphics." : "No source footage had been inspected for this cut. This version uses original text graphics from public post data." : "Review the video, source and rights details before posting."}</p>
                {prepared.mediaSource === "text-only-fallback" && <div className={styles.fallbackNote}><strong>Want your footage in the cut?</strong><p>{prepared.remixError || "We will retry the remix when sampled footage becomes available. You can also check now or upload your own video below."}</p><button type="button" onClick={() => { preparedRequested.current = ""; void loadScan(activeHandle).then((latest) => { if (latest.analyzedCount) void requestPrepared(activeHandle); else setError("Footage inspection is still pending or unavailable for this account. You can use your own video below."); }).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not check footage.")); }}>Try footage remix</button></div>}
                {prepared.downloadUrl && <a className={styles.download} href={prepared.downloadUrl} download>Download MP4 <span aria-hidden="true">↗</span></a>}
                <div className={styles.caption}><label htmlFor="prepared-caption">Caption to post with it</label><textarea id="prepared-caption" value={captionText} readOnly rows={5} /><button type="button" onClick={() => void copyCaption(captionText, "prepared-caption")} disabled={!captionText.trim()}>{copiedTarget === "prepared-caption" ? "Copied" : "Copy caption"}</button></div>
                {prepared.mediaSource === "recycled" && Boolean(prepared.sourceVideoUrls?.length) && <p className={styles.evidence}>Source media: {prepared.sourceVideoUrls?.map((url, index) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">Post {index + 1} ↗ </a>)}</p>}
                <p className={styles.evidence}>Silent MP4; add a licensed sound in TikTok if you want one. Download the file, copy the caption, and publish from your own account.</p>
              </div>
            </div>}
          </>}
        </section>
        <section className={styles.panel} aria-labelledby="signal-title"><div className={styles.sectionHead}><span>THE EVIDENCE</span><h2 id="signal-title">Why this post</h2></div>
          {platform === "tiktok" ? <>
            {prepared?.script?.sourceSummary && <p className={styles.sourceSummary}>{prepared.script.sourceSummary}</p>}
            {prepared?.analysis?.disclosure && <p className={styles.evidence}>{prepared.analysis.disclosure}</p>}
            {scan?.status === "ready" && <div className={styles.metrics}><div><span>PUBLIC POSTS CHECKED</span><strong>{(scan.postCount || 0).toLocaleString("en-GB")}</strong></div><div><span>MEDIAN VIEWS</span><strong>{usual?.toLocaleString("en-GB") ?? "—"}</strong></div><div><span>TOP POST VIEWS</span><strong>{best?.views?.toLocaleString("en-GB") ?? "—"}</strong></div></div>}
            {scan?.status === "queued" && <p role="status">The public scan is running. Its results will appear here once available.</p>}
            {scan?.status === "unavailable" && <p>The public profile could not be read this time. <button className={styles.inline} onClick={() => void begin(handle, platform)}>Try again</button> or use your own footage below.</p>}
            {scan?.status === "ready" && <><p className={styles.evidence}>Found {scan.postCount || 0} posts in the accessible public listing {scan.scannedAt ? `on ${new Date(scan.scannedAt).toLocaleString("en-GB")}` : ""}. {scan.listingFinished ? "The public listing ended here; private, deleted or blocked posts may be missing." : "This is a sample of accessible posts; older posts may be missing."} View counts are dated snapshots. {scan.analyzedCount || 0} posts have been inspected using sampled visual frames{scan.inspectionUnavailable ? `; ${scan.inspectionUnavailable} could not be inspected` : ""}.</p>
              {best && usual !== null && usual !== undefined && <div className={styles.best}><div><span>BEST IN PUBLIC LISTING</span><strong>{best.score}× <small>this account’s median {usual.toLocaleString("en-GB")} views</small></strong><p>{opening(best.caption) || "Caption has no descriptive text"}</p><a href={best.url} target="_blank" rel="noopener noreferrer">Watch original ↗</a></div><span className={styles.viewCount}>{best.views?.toLocaleString("en-GB")} views</span></div>}
              {scan.visualExamples?.length ? <div className={styles.posts}><h3>What sampled frames show</h3><p className={styles.evidence}>These observations come from a few sampled frames per post. They do not include full video, speech or audience retention.</p><ol>{scan.visualExamples.map((post) => <li key={post.videoId}><div><a href={post.url} target="_blank" rel="noopener noreferrer">{post.analysis?.format || "Public post"} · {post.views?.toLocaleString("en-GB") ?? "unknown"} views</a><p><strong>Opening:</strong> {post.analysis?.opening}</p><p><strong>Sequence:</strong> {post.analysis?.sequence}</p>{post.analysis?.visibleText && <p><strong>Visible text:</strong> {post.analysis.visibleText}</p>}<p><strong>Reusable idea:</strong> {post.analysis?.reusableIdea}</p></div></li>)}</ol></div> : <p className={styles.evidence}>Visual inspection is queued or unavailable. The public counts are still shown above.</p>}
              {prepared?.analysis?.sourceVideos?.length ? <div className={styles.posts}><h3>Candidate source posts</h3><p className={styles.evidence}>These were considered for the edit. The media links beside the video identify what was actually reused.</p><ol>{prepared.analysis.sourceVideos.map((post) => <li key={post.videoId}><div><a href={post.url} target="_blank" rel="noopener noreferrer">Open source post ↗</a><p>{post.selectionReason}</p></div><span>{post.views?.toLocaleString("en-GB") ?? "Views unavailable"} views</span></li>)}</ol></div> : null}
              {scan.posts?.length ? <details className={styles.posts}><summary>See the latest {scan.posts.length} posts</summary><ol>{scan.posts.map((post) => <li key={post.videoId}><a href={post.url} target="_blank" rel="noopener noreferrer">{opening(post.caption) || "Open public post"}</a><span>{post.views?.toLocaleString("en-GB") ?? "Views unavailable"}</span></li>)}</ol></details> : <p>No public videos with usable view counts were returned.</p>}</>}
            {!scan && !scanBusy && <p>Check the account to request its public TikTok scan.</p>}
          </> : <p>Automatic Instagram history is not connected on this site. You can still make a postable cut below, or <a href={`/start?handle=${encodeURIComponent(handle)}`}>enter recent views</a> to create a clearly labelled proof card.</p>}
        </section>

        <details className={`${styles.panel} ${styles.manual}`}><summary>Use my own video instead</summary><p>Choose a file from your camera roll and edit it on this device. This is useful if your public footage cannot be retrieved or you want to film something new.</p>
          <label htmlFor="post-topic" className={styles.fieldLabel}>What is this next video about? <small>Optional if we found a past post</small></label><input id="post-topic" className={styles.topicInput} value={topic} onChange={(event) => setTopic(event.target.value.slice(0, 180))} maxLength={180} placeholder="e.g. a one-hour beginner gym session" />
          <button className={styles.suggest} type="button" disabled={draftBusy || ((best?.caption.trim().length || 0) < 5 && !scan?.analyzedCount && topic.trim().length < 5)} onClick={() => void suggestDraft()}>{draftBusy ? "Writing…" : "Suggest a fresh hook and caption"}</button>
          {draftReason && <p className={styles.evidence}>Why this angle: {draftReason} {platform === "tiktok" && (scan?.analyzedCount || 0) > 0 ? "This suggestion can use sampled visual frames from a public past post." : "This suggestion uses your topic and a public caption."} It has not inspected the video you upload here.</p>}
          <input id="owned-video" className={styles.fileInput} type="file" accept="video/*,.mp4,.mov,.webm" onChange={(event) => selectVideo(event.currentTarget.files?.[0] || null)} /><label className={styles.filePicker} htmlFor="owned-video">{source ? `Change video · ${source.name}` : "Choose a video from your phone"}</label>
          {source && <VideoEditor key={source.name + source.lastModified} source={source} platform={platform} suggestedTitle={draftHook || (best?.caption ? opening(best.caption) : "")} onExport={recordExport} />}
          <div className={styles.caption}><label htmlFor="post-caption">Caption for your next post</label><textarea id="post-caption" value={caption} onChange={(event) => setCaption(event.target.value.slice(0, 500))} placeholder="Write a caption, or ask for a fresh draft based on your topic." rows={4} maxLength={500} /><button type="button" onClick={() => void copyCaption(caption, "manual-caption")} disabled={!caption.trim()}>{copiedTarget === "manual-caption" ? "Copied" : "Copy caption"}</button></div>
          {exported && <p role="status" className={styles.evidence}>Your {exported.type === "video/mp4" ? "MP4" : "WebM"} cut is ready in the editor above. Preview it, download it, then publish from your social app. Some platforms require MP4; export format depends on your phone browser.</p>}
        </details>
        <section className={styles.next}><span>AFTER YOU POST</span><h2>Make your results useful to brands</h2><p>Save the link and actual views. Build a proof card, find a local business campaign, or draft outreach that you approve before sending.</p><div><a href={proofHref}>Make a proof card</a><a href="/local">Find local businesses</a><a href="/monitor">Track your niche</a><a href="/leaderboard">See the leaderboard</a><a href="/scout">Help study real feeds</a></div></section>
      </>}
    </main>
  </div>;
}
