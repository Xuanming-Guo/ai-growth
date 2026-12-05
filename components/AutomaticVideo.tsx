"use client";

import { useEffect, useRef, useState } from "react";
import { renderBrowserVideo, sampleBrowserSource, type BrowserSource, type PreparedScript } from "@/lib/browser-video";

type Result = { file: File; sourceUrls: string[] };
type Props = { jobId: string; handle: string; script?: PreparedScript | null; onPrepared?: (result: { script: PreparedScript; analysis?: Record<string, unknown> }) => void; onReady?: (result: Result) => void; onUnavailable?: (message: string) => void };

async function sourceForJob(jobId: string, signal: AbortSignal): Promise<{ source: BrowserSource; sourceUrls: string[] }> {
  const response = await fetch(`/api/agent/prepared-video/${encodeURIComponent(jobId)}/source`, { method: "POST", signal, headers: { accept: "video/mp4,application/json" } });
  const contentType = response.headers.get("content-type") || "";
  if (contentType.startsWith("video/mp4") && response.ok) {
    const file = await response.blob();
    if (file.size > 20_000_000 || file.size < 12) throw new Error("The source video was empty or too large.");
    return { source: { kind: "video", file }, sourceUrls: [response.headers.get("x-abg-source-url") || ""].filter(Boolean) };
  }
  const payload = await response.json().catch(() => null) as { error?: string; kind?: string; sourceUrl?: string; images?: { type: string; base64: string }[] } | null;
  if (!response.ok) throw new Error(payload?.error || "The source footage is not available. Upload a clip below to continue.");
  if (payload?.kind !== "slideshow" || !payload.images?.length || payload.images.length > 3) throw new Error("No usable source footage was returned.");
  const images = payload.images.map((image) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(image.type) || image.base64.length > 4_000_000) throw new Error("Unsupported source image.");
    return new Blob([Uint8Array.from(atob(image.base64), (character) => character.charCodeAt(0))], { type: image.type });
  });
  return { source: { kind: "slideshow", images }, sourceUrls: payload.sourceUrl ? [payload.sourceUrl] : [] };
}

export default function AutomaticVideo({ jobId, handle, script, onPrepared, onReady, onUnavailable }: Props) {
  const [phase, setPhase] = useState<"loading" | "inspecting" | "rendering" | "ready" | "failed">("loading");
  const [progress, setProgress] = useState(0), [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null), [preview, setPreview] = useState("");
  const [retry, setRetry] = useState(0), [copied, setCopied] = useState(false);
  const [activeScript, setActiveScript] = useState<PreparedScript | null>(script || null);
  const callbacks = useRef({ onPrepared, onReady, onUnavailable }), scriptRef = useRef(script);
  useEffect(() => { callbacks.current = { onPrepared, onReady, onUnavailable }; scriptRef.current = script; }, [onPrepared, onReady, onUnavailable, script]);

  useEffect(() => {
    const abort = new AbortController(); let url = "";
    // Effects are scheduled so React's development mount check can cancel before a download starts.
    const timer = window.setTimeout(() => {
      setPhase("loading"); setProgress(0); setError(""); setResult(null); setPreview("");
      void (async () => {
        let deadline = window.setTimeout(() => abort.abort(new Error("Source download timed out. Upload the original clip below.")), 50_000);
        try {
          const { source, sourceUrls } = await sourceForJob(jobId, abort.signal);
          window.clearTimeout(deadline);
          let renderScript = scriptRef.current;
          if (!renderScript) {
            setPhase("inspecting");
            deadline = window.setTimeout(() => abort.abort(new Error("Video inspection timed out.")), 75_000);
            const samples = await sampleBrowserSource(source, abort.signal);
            const response = await fetch(`/api/agent/prepared-video/${encodeURIComponent(jobId)}/inspect`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(samples), signal: abort.signal });
            const result = await response.json().catch(() => null) as { error?: string; script?: PreparedScript; analysis?: Record<string, unknown> } | null;
            if (!response.ok || !result?.script) throw new Error(result?.error || "The video could not be analyzed. Use your original clip below.");
            renderScript = result.script;
            callbacks.current.onPrepared?.({ script: renderScript, analysis: result.analysis });
            window.clearTimeout(deadline);
          }
          setActiveScript(renderScript);
          setPhase("rendering");
          const file = await renderBrowserVideo(source, handle, renderScript, abort.signal, setProgress);
          if (abort.signal.aborted) return;
          url = URL.createObjectURL(file); const next = { file, sourceUrls };
          setResult(next); setPreview(url); setPhase("ready"); callbacks.current.onReady?.(next);
        } catch (cause) {
          if (abort.signal.aborted && !(abort.signal.reason instanceof Error && abort.signal.reason.name !== "AbortError")) return;
          const message = abort.signal.aborted ? (abort.signal.reason instanceof Error ? abort.signal.reason.message : "Video preparation took too long. Upload your original clip below to continue.") : cause instanceof Error ? cause.message : "Video export is unavailable. Upload a clip below to continue.";
          setError(message); setPhase("failed"); callbacks.current.onUnavailable?.(message);
        } finally { window.clearTimeout(deadline); }
      })();
    }, 0);
    return () => { clearTimeout(timer); abort.abort(); if (url) URL.revokeObjectURL(url); };
  }, [jobId, handle, retry]);

  if (phase === "failed") return <div className="create-empty" role="status">
    <h3>Your research is ready. The footage needs your help.</h3>
    <p>{error}</p>
    <button className="button secondary" onClick={() => setRetry((value) => value + 1)}>Try source again</button>
    <p className="small">Use the upload tool below with an original clip. No video has been marked ready.</p>
  </div>;

  if (!result || !activeScript) return <div className="create-empty" role="status" aria-live="polite">
    <h3>{phase === "loading" ? "Opening the selected footage" : phase === "inspecting" ? "Reading the opening, middle and ending" : "Making the cut on your device"}</h3>
    <p>{phase === "loading" ? "Checking the original public post for reusable video or images." : phase === "inspecting" ? "Three frames from this source are being analyzed for a private draft. Your business results are available while this runs." : "Keep this tab visible. The silent 12-second edit renders here, without waiting for a server."}</p>
    {phase === "rendering" && <progress value={progress} max={1} aria-label="Video render progress" style={{ width: "100%", accentColor: "var(--hot, #ff2e88)" }} />}
  </div>;

  const format = result.file.type === "video/mp4" ? "MP4" : "WebM";
  return <div className="automatic-video-result">
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: "24px", alignItems: "start" }}>
      <video src={preview} controls playsInline preload="metadata" aria-label="Your finished video" style={{ width: "100%", maxWidth: "300px", aspectRatio: "9/16", borderRadius: "12px", background: "#151015" }} />
      <div>
        <p className="eyebrow">{format} · rendered on your device</p><h3>{activeScript.hook}</h3>
        <p>A 12-second cut using footage from the selected public post. Review it before publishing.</p>
        <a className="button" href={preview} download={result.file.name}>Download {format}</a>
        <p className="small">Silent export. Add your chosen licensed sound in the app. {format === "WebM" ? "This browser exported WebM; your social app may require MP4. Try Safari or a browser with MP4 recording support." : ""} Download before leaving this page; this file is saved only on your device.</p>
        <label htmlFor={`caption-${jobId}`}>Caption</label>
        <textarea id={`caption-${jobId}`} readOnly value={activeScript.caption} rows={5} style={{ width: "100%" }} />
        <button className="button secondary" onClick={async () => { try { await navigator.clipboard.writeText(activeScript.caption); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Copied" : "Copy caption"}</button>
        {result.sourceUrls.map((url) => <p key={url}><a href={url} target="_blank" rel="noreferrer">View source post ↗</a></p>)}
      </div>
    </div>
  </div>;
}
