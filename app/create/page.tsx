"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import VideoEditor from "@/components/VideoEditor";
import { PlatformIcon } from "@/lib/platform-icons";
import styles from "./create.module.css";

type Platform = "instagram" | "tiktok" | "youtube";
type VisualAnalysis = { opening: string; sequence: string; visibleText: string; format: string; reusableIdea: string };
type PublicPost = { videoId: string; url: string; caption: string; views: number | null; postedAt: number | null; mediaKind?: string | null; analysis?: VisualAnalysis | null };
type PublicScan = { status: "not_requested" | "queued" | "ready" | "unavailable"; handle: string; scannedAt?: number | null; postCount?: number; listingFinished?: boolean; analyzedCount?: number; inspectionUnavailable?: number; posts?: PublicPost[]; usualViews?: number | null; best?: (PublicPost & { score: number }) | null; visualExamples?: PublicPost[]; source?: string; error?: string };
const maxBytes = 150 * 1024 * 1024;

function opening(caption: string) {
  return caption.split("\n").map((line) => line.replace(/[#@][\w.]+/g, "").trim()).find((line) => line.length > 3)?.slice(0, 80) || "";
}

export default function CreatePage() {
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [handle, setHandle] = useState("");
  const [scan, setScan] = useState<PublicScan | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [source, setSource] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [topic, setTopic] = useState("");
  const [draftHook, setDraftHook] = useState("");
  const [draftReason, setDraftReason] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [exported, setExported] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function loadTikTokScan(name: string) {
    const response = await fetch(`/api/agent/public-tiktok?handle=${encodeURIComponent(name)}`, { cache: "no-store" });
    const result = await response.json() as PublicScan;
    if (!response.ok) throw new Error(result.error || "Could not read the public scan.");
    setScan(result);
    return result;
  }

  async function begin(name: string, chosen: Platform) {
    const clean = name.trim().replace(/^@/, "");
    const valid = chosen === "youtube" ? /^[A-Za-z0-9._-]{3,30}$/.test(clean) : new RegExp(`^[A-Za-z0-9._]{2,${chosen === "tiktok" ? 24 : 30}}$`).test(clean);
    if (!valid) { setError("Enter a valid account handle."); return; }
    setHandle(clean); setPlatform(chosen); setError(""); setScan(null);
    window.history.replaceState(null, "", `/create?platform=${chosen}&handle=${encodeURIComponent(clean)}`);
    if (chosen === "instagram") return;
    setScanBusy(true);
    try {
      if (chosen === "tiktok") {
        const existing = await loadTikTokScan(clean);
        if (existing.status === "queued" || (existing.status === "ready" && (existing.listingFinished || (existing.postCount || 0) >= 500))) return;
      }
      const response = await fetch(chosen === "youtube" ? "/api/agent/public-youtube" : "/api/agent/public-tiktok", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: clean }) });
      const result = await response.json() as PublicScan;
      if (!response.ok) throw new Error(result.error || "Could not queue this scan.");
      setScan(result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not scan the public account."); }
    finally { setScanBusy(false); }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const chosen = params.get("platform") === "tiktok" ? "tiktok" : params.get("platform") === "youtube" ? "youtube" : "instagram";
    const given = params.get("handle") || "";
    const timer = window.setTimeout(() => { setPlatform(chosen); if (given) void begin(given, chosen); }, 0);
    return () => window.clearTimeout(timer);
    // Read the incoming URL once; later changes come from the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "queued" || !handle) return;
    const timer = window.setInterval(() => { void loadTikTokScan(handle).catch(() => {}); }, 15_000);
    return () => window.clearInterval(timer);
  }, [platform, scan?.status, handle]);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "ready" || !handle || (scan.analyzedCount || 0) + (scan.inspectionUnavailable || 0) >= (scan.postCount || 0)) return;
    const timer = window.setInterval(() => { void loadTikTokScan(handle).catch(() => {}); }, 60_000);
    return () => window.clearInterval(timer);
  }, [platform, scan?.status, scan?.analyzedCount, scan?.inspectionUnavailable, scan?.postCount, handle]);

  function submit(event: FormEvent) { event.preventDefault(); void begin(handle, platform); }
  function selectVideo(file: File | null) {
    setError(""); setExported(null);
    if (!file) return;
    if (!file.type.startsWith("video/") || file.size > maxBytes) { setError("Choose a video under 150 MB from your own camera roll."); return; }
    setSource(file);
  }
  async function copyCaption() {
    try { await navigator.clipboard.writeText(caption); setCopied(true); window.setTimeout(() => setCopied(false), 2200); }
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
  const ready = handle.length >= 2;
  const proofHref = `/start?${platform === "youtube" ? "" : `platform=${platform}&`}handle=${encodeURIComponent(handle)}`;
  return <div className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link><a href={ready ? proofHref : "/start"}>Proof cards</a></header>
    <main className={styles.main}>
      <p className={styles.eyebrow}>YOUR NEXT POST</p>
      <h1>Start with what<br /><em>already worked.</em></h1>
      <p className={styles.intro}>Check a public account, choose a promising post, then turn footage you own into a video you can download and publish today.</p>
      <form className={styles.handleForm} onSubmit={submit}>
        <fieldset><legend>Where do you post?</legend><div className={styles.platforms}>{(["instagram", "tiktok", "youtube"] as const).map((item) => <button key={item} type="button" aria-pressed={platform === item} onClick={() => { setPlatform(item); setScan(null); }}><PlatformIcon platform={item} size={18} />{item === "tiktok" ? "TikTok" : item === "youtube" ? "YouTube" : "Instagram"}</button>)}</div></fieldset>
        <label htmlFor="creator-handle">Your public handle</label><div className={styles.inputRow}><span>@</span><input id="creator-handle" value={handle} onChange={(event) => setHandle(event.target.value.replace(/^@/, ""))} placeholder="yourhandle" maxLength={30} autoCapitalize="none" autoComplete="off" required /><button disabled={scanBusy}>{scanBusy ? "Checking…" : "Check account"}</button></div>
      </form>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {ready && <>
        <section className={styles.panel} aria-labelledby="signal-title"><div className={styles.sectionHead}><span>01 / FIND THE SIGNAL</span><h2 id="signal-title">Your recent posts.</h2></div>
          {platform === "tiktok" ? <>
            {scan?.status === "queued" && <p role="status">Your public TikTok scan is queued. It runs on a schedule and may take several minutes. You can prepare a video while it runs; this page checks for results automatically.</p>}
            {scan?.status === "unavailable" && <p>The public profile could not be read this time. <button className={styles.inline} onClick={() => void begin(handle, platform)}>Try again</button> or use your own footage below.</p>}
            {scan?.status === "ready" && <><p className={styles.evidence}>Found {scan.postCount || 0} posts in the accessible public listing {scan.scannedAt ? `on ${new Date(scan.scannedAt).toLocaleString("en-GB")}` : ""}. {scan.listingFinished ? "The public listing ended here; private, deleted or blocked posts may be missing." : "The scan stopped at its 500-post cap; older posts may be missing."} View counts are dated snapshots. {scan.analyzedCount || 0} posts have been inspected using sampled visual frames{scan.inspectionUnavailable ? `; ${scan.inspectionUnavailable} could not be inspected` : ""}.</p>
              {best && usual !== null && usual !== undefined && <div className={styles.best}><div><span>BEST IN PUBLIC LISTING</span><strong>{best.score}× <small>this account’s median {usual.toLocaleString("en-GB")} views</small></strong><p>{opening(best.caption) || "Caption has no descriptive text"}</p><a href={best.url} target="_blank" rel="noopener noreferrer">Watch original ↗</a></div><span className={styles.viewCount}>{best.views?.toLocaleString("en-GB")} views</span></div>}
              {scan.visualExamples?.length ? <div className={styles.posts}><h3>What the top posts show</h3><p className={styles.evidence}>These observations come from a few sampled frames per post. They do not include full video, speech or audience retention.</p><ol>{scan.visualExamples.map((post) => <li key={post.videoId}><div><a href={post.url} target="_blank" rel="noopener noreferrer">{post.analysis?.format || "Public post"} · {post.views?.toLocaleString("en-GB") ?? "unknown"} views</a><p><strong>Opening:</strong> {post.analysis?.opening}</p><p><strong>Sequence:</strong> {post.analysis?.sequence}</p>{post.analysis?.visibleText && <p><strong>Visible text:</strong> {post.analysis.visibleText}</p>}<p><strong>Try with your own footage:</strong> {post.analysis?.reusableIdea}</p></div></li>)}</ol></div> : <p className={styles.evidence}>Visual inspection is queued. You can still use the public counts now.</p>}
              {scan.posts?.length ? <details className={styles.posts}><summary>See the latest {scan.posts.length} posts</summary><ol>{scan.posts.map((post) => <li key={post.videoId}><a href={post.url} target="_blank" rel="noopener noreferrer">{opening(post.caption) || "Open public post"}</a><span>{post.views?.toLocaleString("en-GB") ?? "Views unavailable"}</span></li>)}</ol></details> : <p>No public videos with usable view counts were returned.</p>}</>}
            {!scan && !scanBusy && <p>Check the account to request its public TikTok scan.</p>}
          </> : platform === "youtube" ? <>
            {scanBusy && <p role="status">Reading recent uploads from the public YouTube channel feed…</p>}
            {scan?.status === "unavailable" && <p>{scan.error || "Recent public uploads could not be read for this channel."} <button className={styles.inline} onClick={() => void begin(handle, platform)}>Try again</button> or use your own footage below.</p>}
            {scan?.status === "ready" && <><p className={styles.evidence}>Read {scan.postCount || 0} recent public uploads {scan.scannedAt ? `on ${new Date(scan.scannedAt).toLocaleString("en-GB")}` : ""}. YouTube supplies up to 15 recent videos in its public channel feed. View counts are dated snapshots.</p>
              {best && usual !== null && usual !== undefined && <div className={styles.best}><div><span>BEST RECENT UPLOAD</span><strong>{best.score}× <small>this channel’s median {usual.toLocaleString("en-GB")} views</small></strong><p>{opening(best.caption) || "Video title unavailable"}</p><a href={best.url} target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a></div><span className={styles.viewCount}>{best.views?.toLocaleString("en-GB")} views</span></div>}
              {scan.posts?.length ? <details className={styles.posts}><summary>See all {scan.posts.length} recent uploads</summary><ol>{scan.posts.map((post) => <li key={post.videoId}><a href={post.url} target="_blank" rel="noopener noreferrer">{opening(post.caption) || "Open public video"}</a><span>{post.views?.toLocaleString("en-GB") ?? "Views unavailable"}</span></li>)}</ol></details> : <p>No public videos with usable view counts were returned.</p>}</>}
            {!scan && !scanBusy && <p>Check the channel to read its recent public YouTube uploads now. No API key or login is needed.</p>}
          </> : <p>Automatic Instagram history is not connected on this site. You can still make a postable cut below, or <a href={`/start?handle=${encodeURIComponent(handle)}`}>enter recent views</a> to create a clearly labelled proof card.</p>}
        </section>
        <section className={styles.panel} aria-labelledby="make-title"><div className={styles.sectionHead}><span>02 / MAKE THE NEXT ONE</span><h2 id="make-title">Use footage you own.</h2></div><p>Choose the original file from your camera roll. We edit it on this device; a public handle alone does not provide a downloadable source video or prove ownership.</p>
          <label htmlFor="post-topic" className={styles.fieldLabel}>What is this next video about? <small>Optional if we found a past post</small></label><input id="post-topic" className={styles.topicInput} value={topic} onChange={(event) => setTopic(event.target.value.slice(0, 180))} maxLength={180} placeholder="e.g. a one-hour beginner gym session" />
          <button className={styles.suggest} type="button" disabled={draftBusy || ((best?.caption.trim().length || 0) < 5 && !scan?.analyzedCount && topic.trim().length < 5)} onClick={() => void suggestDraft()}>{draftBusy ? "Writing…" : "Suggest a fresh hook and caption"}</button>
          {draftReason && <p className={styles.evidence}>Why this angle: {draftReason} {platform === "tiktok" && (scan?.analyzedCount || 0) > 0 ? "This suggestion can use sampled visual frames from a public past post." : "This suggestion uses your topic and a public caption."} It has not inspected the video you upload here.</p>}
          <input id="owned-video" className={styles.fileInput} type="file" accept="video/*,.mp4,.mov,.webm" onChange={(event) => selectVideo(event.currentTarget.files?.[0] || null)} /><label className={styles.filePicker} htmlFor="owned-video">{source ? `Change video · ${source.name}` : "Choose a video from your phone"}</label>
          {source && <VideoEditor key={source.name + source.lastModified} source={source} platform={platform} suggestedTitle={draftHook || (best?.caption ? opening(best.caption) : "")} onExport={recordExport} />}
          <div className={styles.caption}><label htmlFor="post-caption">Caption for your next post</label><textarea id="post-caption" value={caption} onChange={(event) => setCaption(event.target.value.slice(0, 500))} placeholder="Write a caption, or ask for a fresh draft based on your topic." rows={4} maxLength={500} /><button type="button" onClick={() => void copyCaption()} disabled={!caption.trim()}>{copied ? "Copied" : "Copy caption"}</button></div>
          {exported && <p role="status" className={styles.evidence}>Your {exported.type === "video/mp4" ? "MP4" : "WebM"} cut is ready in the editor above. Preview it, download it, then publish from your social app. Some platforms require MP4; export format depends on your phone browser.</p>}
        </section>
        <section className={styles.next}><span>03 / PROVE IT</span><h2>Post it. Track it. Get paid.</h2><p>Once it is live, save the link and results. Turn your real reach into a proof card and apply to local business campaigns. A leaderboard makes the next test more fun.</p><div><a href={proofHref}>Make a proof card</a><a href="/monitor">Track your niche</a><a href="/local">Find business campaigns</a><a href="/leaderboard">See the leaderboard</a></div></section>
      </>}
    </main>
  </div>;
}
