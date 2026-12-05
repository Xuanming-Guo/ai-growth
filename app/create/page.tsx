"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import VideoEditor from "@/components/VideoEditor";
import { PlatformIcon } from "@/lib/platform-icons";
import styles from "./create.module.css";

type Platform = "instagram" | "tiktok" | "youtube";
type VisualAnalysis = { opening: string; sequence: string; visibleText: string; format: string; reusableIdea: string };
type PublicPost = { videoId: string; url: string; caption: string; views: number | null; postedAt: number | null; mediaKind?: string | null; analysis?: VisualAnalysis | null };
type PublicScan = { status: "not_requested" | "queued" | "ready" | "unavailable"; handle: string; scannedAt?: number | null; postCount?: number; listingFinished?: boolean; analyzedCount?: number; inspectionUnavailable?: number; posts?: PublicPost[]; usualViews?: number | null; best?: (PublicPost & { score: number }) | null; visualExamples?: PublicPost[]; source?: string; error?: string };
type PreparedVideo = { id?: string; handle: string; status: "not_requested" | "scan_pending" | "planning" | "queued" | "rendering" | "ready" | "failed"; script?: { hook: string; lines: string[]; cta: string; caption: string; topic: string; sourceSummary: string } | null; analysis?: { postCount: number; usualViews: number | null; bestViews: number | null; bestUrl: string | null; sourceVideos?: { videoId: string; url: string; views: number | null; mediaKind: string | null; selectionReason: string; notes: unknown }[]; visualExamples: { url: string; views: number | null; notes: unknown }[]; disclosure: string; outputNote?: string | null } | null; previewUrl?: string | null; downloadUrl?: string | null; sourceVideoUrls?: string[]; mediaSource?: "recycled" | "text-only-fallback" | null; error?: string | null; message?: string };
type Lead = { name: string; website: string; reason: string; sourceUrl: string; emailDraft: string };
const maxBytes = 150 * 1024 * 1024;

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.text();
  try { return JSON.parse(body) as T; }
  catch { throw new Error(response.ok ? "The server returned an empty response. Try again." : `The server could not complete this request (${response.status}).`); }
}

function opening(caption: string) {
  return caption.split("\n").map((line) => line.replace(/[#@][\w.]+/g, "").trim()).find((line) => line.length > 3)?.slice(0, 80) || "";
}

function safeLink(value: string) {
  try { const url = new URL(value); return url.protocol === "https:" ? url.toString() : null; }
  catch { return null; }
}

export default function CreatePage() {
  const [platform, setPlatform] = useState<Platform>("tiktok");
  const [handle, setHandle] = useState("");
  const [activeHandle, setActiveHandle] = useState("");
  const [scan, setScan] = useState<PublicScan | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [prepared, setPrepared] = useState<PreparedVideo | null>(null);
  const [prepareBusy, setPrepareBusy] = useState(false);
  const preparedRequested = useRef("");
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [leadStatus, setLeadStatus] = useState("");
  const [leadsError, setLeadsError] = useState("");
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
      if (result.status === "scan_pending") preparedRequested.current = "";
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
      if (activeRequest.current === `tiktok:${name}`) { setLeads(result.leads || []); setLeadStatus(result.status || "available"); }
    } catch (cause) { if (activeRequest.current === `tiktok:${name}`) setLeadsError(cause instanceof Error ? cause.message : "Could not find local businesses."); }
  }

  async function begin(name: string, chosen: Platform) {
    const clean = name.trim().replace(/^@/, "");
    const valid = chosen === "youtube" ? /^[A-Za-z0-9._-]{3,30}$/.test(clean) : new RegExp(`^[A-Za-z0-9._]{2,${chosen === "tiktok" ? 24 : 30}}$`).test(clean);
    if (!valid) { setError("Enter a valid account handle."); return; }
    activeRequest.current = `${chosen}:${clean}`;
    setHandle(clean); setPlatform(chosen); setActiveHandle(clean); setError(""); setScan(null); setPrepared(null); setLeads(null); setLeadsError(""); setLeadStatus(""); preparedRequested.current = ""; leadsRequested.current = "";
    window.history.replaceState(null, "", `/create?platform=${chosen}&handle=${encodeURIComponent(clean)}`);
    if (chosen === "instagram") return;
    setScanBusy(true);
    try {
      if (chosen === "youtube") {
        const response = await fetch("/api/agent/public-youtube", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: clean }) });
        const result = await readJson<PublicScan>(response);
        if (!response.ok) throw new Error(result.error || "Could not scan this YouTube channel.");
        if (activeRequest.current === `youtube:${clean}`) setScan(result);
        return;
      }
      const existing = await loadScan(clean, false);
      if (activeRequest.current !== `tiktok:${clean}`) return;
      const recent = existing.scannedAt && Date.now() - existing.scannedAt < 6 * 60 * 60_000;
      if (existing.status === "queued" || (existing.status === "ready" && recent && (existing.listingFinished || (existing.postCount || 0) >= 500))) { setScan(existing); return; }
      const response = await fetch("/api/agent/public-tiktok", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: clean }) });
      const result = await readJson<PublicScan>(response);
      if (!response.ok) throw new Error(result.error || "Could not queue this scan.");
      if (activeRequest.current === `tiktok:${clean}`) setScan(result);
    } catch (cause) { if (activeRequest.current === `${chosen}:${clean}`) setError(cause instanceof Error ? cause.message : "Could not start the scan."); }
    finally { setScanBusy(false); }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const chosen = params.get("platform") === "instagram" ? "instagram" : params.get("platform") === "youtube" ? "youtube" : "tiktok";
    const given = params.get("handle") || "";
    const timer = window.setTimeout(() => { setPlatform(chosen); if (given) void begin(given, chosen); }, 0);
    return () => window.clearTimeout(timer);
    // Read the incoming URL once; later changes come from the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "queued" || !activeHandle) return;
    const timer = window.setInterval(() => { void loadScan(activeHandle).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not check your scan.")); }, 8_000);
    return () => window.clearInterval(timer);
  }, [platform, scan?.status, activeHandle]);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "ready" || !activeHandle) return;
    const timer = window.setTimeout(() => { void requestPrepared(activeHandle); }, 0);
    return () => window.clearTimeout(timer);
    // The first completed scan starts one prepared video for this handle.
  }, [platform, scan?.status, activeHandle]);
  useEffect(() => {
    if (!activeHandle || !["planning", "queued", "rendering"].includes(prepared?.status || "")) return;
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
    if (!activeHandle || prepared?.status !== "scan_pending") return;
    const timer = window.setInterval(() => { void requestPrepared(activeHandle); }, 10_000);
    return () => window.clearInterval(timer);
    // Retry automatically if the scan finished between the browser checks.
  }, [activeHandle, prepared?.status]);
  useEffect(() => {
    if (prepared?.status !== "ready" || !activeHandle) return;
    const timer = window.setTimeout(() => { void requestLeads(activeHandle); }, 0);
    return () => window.clearTimeout(timer);
    // Local leads are optional and should not block the video result.
  }, [prepared?.status, activeHandle]);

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
  const proofHref = `/start?${platform === "youtube" ? "" : `platform=${platform}&`}handle=${encodeURIComponent(activeHandle)}`;
  const preparing = platform === "tiktok" && (scanBusy || scan?.status === "queued" || prepareBusy || Boolean(prepared && ["scan_pending", "planning", "queued", "rendering"].includes(prepared.status)));
  const captionText = prepared?.script?.caption || "";
  return <div className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link><a href={ready ? proofHref : "/start"}>Proof cards</a></header>
    <main className={styles.main}>
      <p className={styles.eyebrow}>YOUR NEXT POST</p>
      <h1>One handle.<br /><em>One video to post.</em></h1>
      <p className={styles.intro}>Enter your public account. TikTok can prepare a vertical video and caption; YouTube can read recent public uploads instantly with no login or API key.</p>
      <form className={styles.handleForm} onSubmit={submit}>
        <fieldset><legend>Choose a platform</legend><div className={styles.platforms}>{(["tiktok", "instagram", "youtube"] as const).map((item) => <button key={item} type="button" aria-pressed={platform === item} onClick={() => { activeRequest.current = ""; setPlatform(item); setActiveHandle(""); setScan(null); setPrepared(null); setLeads(null); preparedRequested.current = ""; leadsRequested.current = ""; }}><PlatformIcon platform={item} size={18} />{item === "tiktok" ? "TikTok" : item === "youtube" ? "YouTube" : "Instagram"}</button>)}</div></fieldset>
        <label htmlFor="creator-handle">Your public handle</label><div className={styles.inputRow}><span>@</span><input id="creator-handle" value={handle} onChange={(event) => setHandle(event.target.value.replace(/^@/, ""))} placeholder="yourhandle" maxLength={30} autoCapitalize="none" autoComplete="off" required /><button disabled={scanBusy || prepareBusy}>{scanBusy || prepareBusy ? "Starting…" : platform === "youtube" ? "Check channel" : "Make my video"}</button></div>
        <p className={styles.rights}>Only enter an account whose posts you own or have permission to reuse. Public media may be unavailable; ABG never posts for you.</p>
      </form>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {ready && <>
        <section className={`${styles.panel} ${styles.outputPanel}`} aria-labelledby="video-title"><div className={styles.sectionHead}><span>{platform === "youtube" ? "01 / CHANNEL SCAN" : "01 / READY TO POST"}</span><h2 id="video-title">{platform === "youtube" ? "Your channel scan." : prepared?.status === "ready" ? "Your video is ready." : "Preparing your next video."}</h2></div>
          {platform === "instagram" ? <p>Automatic Instagram media access is not connected. TikTok public accounts can use the automatic video flow now. You can still make a post from your own footage in the editor below.</p> : platform === "youtube" ? <>
            {scanBusy && <p role="status">Reading recent uploads from the public YouTube channel feed…</p>}
            {scan?.status === "unavailable" && <p role="alert">{scan.error || "Recent public uploads could not be read for this channel."} <button className={styles.inline} type="button" onClick={() => void begin(activeHandle, platform)}>Try again</button>.</p>}
            {scan?.status === "ready" && <p>Recent public uploads are ready below. Use the evidence to shape a new post, then edit footage you own.</p>}
          </> : <>
            {preparing && <div className={styles.progress} role="status"><span className={styles.progressDot} aria-hidden="true" /><div><strong>{scan?.status === "queued" || scanBusy ? "Scanning your public posts" : prepared?.status === "rendering" ? "Editing your video" : "Choosing an angle and preparing the cut"}</strong><p>{scan?.status === "queued" ? "The public profile scan runs on a schedule and can take several minutes. Keep this page open; we check automatically." : "Your MP4 and caption will appear here automatically. This may take a few minutes."}</p></div></div>}
            {scan?.status === "unavailable" && <p role="alert">The public profile could not be read this time. <button className={styles.inline} type="button" onClick={() => void begin(activeHandle, platform)}>Try again</button>.</p>}
            {prepared?.status === "failed" && <p role="alert">{prepared.error || "We could not prepare a video from this profile."} <button className={styles.inline} type="button" onClick={() => { preparedRequested.current = ""; void requestPrepared(activeHandle); }}>Try again</button> in a minute, or use footage you own below.</p>}
            {prepared?.status === "scan_pending" && <p role="status">We are waiting for the public scan. <button className={styles.inline} type="button" onClick={() => { preparedRequested.current = ""; void requestPrepared(activeHandle); }}>Check again</button></p>}
            {prepared?.status === "ready" && prepared.previewUrl && <div className={styles.videoResult}>
              <video className={styles.preview} src={prepared.previewUrl} controls playsInline preload="metadata" aria-label="Your prepared vertical video" />
              <div className={styles.resultCopy}><p className={styles.resultLabel}>VERTICAL MP4 · READY TO DOWNLOAD</p><h3>{prepared.script?.hook || "Your next post"}</h3><p className={styles.evidence}>{prepared.analysis?.outputNote || (prepared.mediaSource === "recycled" ? "Edited from accessible public media on the entered account. Check that you have the rights to reuse it before posting." : prepared.mediaSource === "text-only-fallback" ? "Source media could not be retrieved. This is a text-led video based on public post data, without reused footage." : "Review the video, source and rights details before posting.")}</p>
                {prepared.downloadUrl && <a className={styles.download} href={prepared.downloadUrl} download>Download MP4 <span aria-hidden="true">↗</span></a>}
                <div className={styles.caption}><label htmlFor="prepared-caption">Caption to post with it</label><textarea id="prepared-caption" value={captionText} readOnly rows={5} /><button type="button" onClick={() => void copyCaption(captionText, "prepared-caption")} disabled={!captionText.trim()}>{copiedTarget === "prepared-caption" ? "Copied" : "Copy caption"}</button></div>
                {prepared.mediaSource === "recycled" && Boolean(prepared.sourceVideoUrls?.length) && <p className={styles.evidence}>Source media: {prepared.sourceVideoUrls?.map((url, index) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">Post {index + 1} ↗ </a>)}</p>}
                <p className={styles.evidence}>Silent MP4; add a licensed sound in TikTok if you want one. Download the file, copy the caption, and publish from your own account.</p>
              </div>
            </div>}
          </>}
        </section>
        <section className={styles.panel} aria-labelledby="signal-title"><div className={styles.sectionHead}><span>02 / WHY THIS POST</span><h2 id="signal-title">The evidence behind it.</h2></div>
          {platform === "tiktok" ? <>
            {prepared?.script?.sourceSummary && <p className={styles.sourceSummary}>{prepared.script.sourceSummary}</p>}
            {prepared?.analysis?.disclosure && <p className={styles.evidence}>{prepared.analysis.disclosure}</p>}
            {scan?.status === "ready" && <div className={styles.metrics}><div><span>PUBLIC POSTS CHECKED</span><strong>{(scan.postCount || 0).toLocaleString("en-GB")}</strong></div><div><span>MEDIAN VIEWS</span><strong>{usual?.toLocaleString("en-GB") ?? "—"}</strong></div><div><span>TOP POST VIEWS</span><strong>{best?.views?.toLocaleString("en-GB") ?? "—"}</strong></div></div>}
            {scan?.status === "queued" && <p role="status">The public scan is running. Its results will appear here once available.</p>}
            {scan?.status === "unavailable" && <p>The public profile could not be read this time. <button className={styles.inline} onClick={() => void begin(handle, platform)}>Try again</button> or use your own footage below.</p>}
            {scan?.status === "ready" && <><p className={styles.evidence}>Found {scan.postCount || 0} posts in the accessible public listing {scan.scannedAt ? `on ${new Date(scan.scannedAt).toLocaleString("en-GB")}` : ""}. {scan.listingFinished ? "The public listing ended here; private, deleted or blocked posts may be missing." : "The scan stopped at its 500-post cap; older posts may be missing."} View counts are dated snapshots. {scan.analyzedCount || 0} posts have been inspected using sampled visual frames{scan.inspectionUnavailable ? `; ${scan.inspectionUnavailable} could not be inspected` : ""}.</p>
              {best && usual !== null && usual !== undefined && <div className={styles.best}><div><span>BEST IN PUBLIC LISTING</span><strong>{best.score}× <small>this account’s median {usual.toLocaleString("en-GB")} views</small></strong><p>{opening(best.caption) || "Caption has no descriptive text"}</p><a href={best.url} target="_blank" rel="noopener noreferrer">Watch original ↗</a></div><span className={styles.viewCount}>{best.views?.toLocaleString("en-GB")} views</span></div>}
              {scan.visualExamples?.length ? <div className={styles.posts}><h3>What sampled frames show</h3><p className={styles.evidence}>These observations come from a few sampled frames per post. They do not include full video, speech or audience retention.</p><ol>{scan.visualExamples.map((post) => <li key={post.videoId}><div><a href={post.url} target="_blank" rel="noopener noreferrer">{post.analysis?.format || "Public post"} · {post.views?.toLocaleString("en-GB") ?? "unknown"} views</a><p><strong>Opening:</strong> {post.analysis?.opening}</p><p><strong>Sequence:</strong> {post.analysis?.sequence}</p>{post.analysis?.visibleText && <p><strong>Visible text:</strong> {post.analysis.visibleText}</p>}<p><strong>Reusable idea:</strong> {post.analysis?.reusableIdea}</p></div></li>)}</ol></div> : <p className={styles.evidence}>Visual inspection is queued or unavailable. The public counts are still shown above.</p>}
              {prepared?.analysis?.sourceVideos?.length ? <div className={styles.posts}><h3>Candidate source posts</h3><p className={styles.evidence}>These were considered for the edit. The media links beside the video identify what was actually reused.</p><ol>{prepared.analysis.sourceVideos.map((post) => <li key={post.videoId}><div><a href={post.url} target="_blank" rel="noopener noreferrer">Open source post ↗</a><p>{post.selectionReason}</p></div><span>{post.views?.toLocaleString("en-GB") ?? "Views unavailable"} views</span></li>)}</ol></div> : null}
              {scan.posts?.length ? <details className={styles.posts}><summary>See the latest {scan.posts.length} posts</summary><ol>{scan.posts.map((post) => <li key={post.videoId}><a href={post.url} target="_blank" rel="noopener noreferrer">{opening(post.caption) || "Open public post"}</a><span>{post.views?.toLocaleString("en-GB") ?? "Views unavailable"}</span></li>)}</ol></details> : <p>No public videos with usable view counts were returned.</p>}</>}
            {!scan && !scanBusy && <p>Check the account to request its public TikTok scan.</p>}
          </> : platform === "youtube" ? <>
            {scan?.status === "ready" && <><p className={styles.evidence}>Read {scan.postCount || 0} recent public uploads {scan.scannedAt ? `on ${new Date(scan.scannedAt).toLocaleString("en-GB")}` : ""}. YouTube supplies up to 15 recent videos in its public channel feed. View counts are dated snapshots.</p>
              {best && usual !== null && usual !== undefined && <div className={styles.best}><div><span>BEST RECENT UPLOAD</span><strong>{best.score}× <small>this channel’s median {usual.toLocaleString("en-GB")} views</small></strong><p>{opening(best.caption) || "Video title unavailable"}</p><a href={best.url} target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a></div><span className={styles.viewCount}>{best.views?.toLocaleString("en-GB")} views</span></div>}
              {scan.posts?.length ? <details className={styles.posts}><summary>See all {scan.posts.length} recent uploads</summary><ol>{scan.posts.map((post) => <li key={post.videoId}><a href={post.url} target="_blank" rel="noopener noreferrer">{opening(post.caption) || "Open public video"}</a><span>{post.views?.toLocaleString("en-GB") ?? "Views unavailable"}</span></li>)}</ol></details> : <p>No public videos with usable view counts were returned.</p>}</>}
            {!scan && !scanBusy && <p>Check the channel to read its recent public YouTube uploads now. No API key or login is needed.</p>}
          </> : <p>Automatic Instagram history is not connected on this site. You can still make a postable cut below, or <a href={`/start?handle=${encodeURIComponent(handle)}`}>enter recent views</a> to create a clearly labelled proof card.</p>}
        </section>
        {platform === "tiktok" && prepared?.status === "ready" && <section className={styles.panel} aria-labelledby="leads-title"><div className={styles.sectionHead}><span>03 / FIND A BRAND</span><h2 id="leads-title">Local brands to approach.</h2></div><p>Manchester is our starting point. These are potential matches to review, not sponsorship offers. You choose whether to contact them.</p>
          {leads?.length ? <div className={styles.leads}>{leads.map((lead) => <article key={`${lead.name}:${lead.website}`}><h3>{lead.name}</h3><p>{lead.reason}</p><div>{safeLink(lead.website) && <a href={safeLink(lead.website)!} target="_blank" rel="noopener noreferrer">Visit website ↗</a>}{safeLink(lead.sourceUrl) && <a href={safeLink(lead.sourceUrl)!} target="_blank" rel="noopener noreferrer">See source ↗</a>}{lead.emailDraft && <button type="button" onClick={() => void copyCaption(lead.emailDraft, `lead:${lead.name}:${lead.website}`)}>{copiedTarget === `lead:${lead.name}:${lead.website}` ? "Copied" : "Copy outreach draft"}</button>}</div></article>)}</div> : leads ? <p>{leadStatus === "unavailable" ? "Local research is temporarily unavailable." : "No suitable local leads were found yet."} <a href="/local">Browse open campaigns</a>.</p> : leadsError ? <p>{leadsError} <a href="/local">Browse open campaigns</a>.</p> : <p role="status">Looking for relevant local businesses…</p>}
        </section>}
        <details className={`${styles.panel} ${styles.manual}`}><summary>Use my own video instead</summary><p>Choose a file from your camera roll and edit it on this device. This is useful if your public footage cannot be retrieved or you want to film something new.</p>
          <label htmlFor="post-topic" className={styles.fieldLabel}>What is this next video about? <small>Optional if we found a past post</small></label><input id="post-topic" className={styles.topicInput} value={topic} onChange={(event) => setTopic(event.target.value.slice(0, 180))} maxLength={180} placeholder="e.g. a one-hour beginner gym session" />
          <button className={styles.suggest} type="button" disabled={draftBusy || ((best?.caption.trim().length || 0) < 5 && !scan?.analyzedCount && topic.trim().length < 5)} onClick={() => void suggestDraft()}>{draftBusy ? "Writing…" : "Suggest a fresh hook and caption"}</button>
          {draftReason && <p className={styles.evidence}>Why this angle: {draftReason} {platform === "tiktok" && (scan?.analyzedCount || 0) > 0 ? "This suggestion can use sampled visual frames from a public past post." : "This suggestion uses your topic and a public caption."} It has not inspected the video you upload here.</p>}
          <input id="owned-video" className={styles.fileInput} type="file" accept="video/*,.mp4,.mov,.webm" onChange={(event) => selectVideo(event.currentTarget.files?.[0] || null)} /><label className={styles.filePicker} htmlFor="owned-video">{source ? `Change video · ${source.name}` : "Choose a video from your phone"}</label>
          {source && <VideoEditor key={source.name + source.lastModified} source={source} platform={platform} suggestedTitle={draftHook || (best?.caption ? opening(best.caption) : "")} onExport={recordExport} />}
          <div className={styles.caption}><label htmlFor="post-caption">Caption for your next post</label><textarea id="post-caption" value={caption} onChange={(event) => setCaption(event.target.value.slice(0, 500))} placeholder="Write a caption, or ask for a fresh draft based on your topic." rows={4} maxLength={500} /><button type="button" onClick={() => void copyCaption(caption, "manual-caption")} disabled={!caption.trim()}>{copiedTarget === "manual-caption" ? "Copied" : "Copy caption"}</button></div>
          {exported && <p role="status" className={styles.evidence}>Your {exported.type === "video/mp4" ? "MP4" : "WebM"} cut is ready in the editor above. Preview it, download it, then publish from your social app. Some platforms require MP4; export format depends on your phone browser.</p>}
        </details>
        <section className={styles.next}><span>03 / GET PAID</span><h2>Make your results useful to brands.</h2><p>After you post, save the link and actual views. Build a proof card, find a local business campaign, or draft outreach that you approve before sending.</p><div><a href={proofHref}>Make a proof card</a><a href="/local">Find local businesses</a><a href="/monitor">Track your niche</a><a href="/leaderboard">See the leaderboard</a></div></section>
      </>}
    </main>
  </div>;
}
