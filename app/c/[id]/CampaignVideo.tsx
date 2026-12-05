"use client";

import { useEffect, useState } from "react";
import styles from "./campaignVideo.module.css";

type Video = {
  status: string; script?: { hook: string; lines: string[]; cta: string; caption: string; topic: string } | null;
  sourceHandle?: string; sourceUrl?: string | null; sourceReason?: string | null;
  mediaSource?: string | null; previewUrl?: string | null; downloadUrl?: string | null; error?: string | null;
};

async function json(url: string, options?: RequestInit) {
  const response = await fetch(url, { cache: "no-store", ...options });
  const data = await response.json().catch(() => ({})) as Video & { analyzedCount?: number; error?: string };
  return { response, data };
}

export default function CampaignVideo({ campaignId, business, initialHandle }: { campaignId: string; business: string; initialHandle: string }) {
  const [handle, setHandle] = useState(initialHandle);
  const [rights, setRights] = useState(false);
  const [video, setVideo] = useState<Video | null>(null);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const endpoint = `/api/campaigns/${encodeURIComponent(campaignId)}/video`;

  useEffect(() => {
    let cancelled = false;
    void json(endpoint).then(({ response, data }) => { if (!cancelled && response.ok) setVideo(data); }).catch(() => {});
    return () => { cancelled = true; };
  }, [endpoint]);

  useEffect(() => {
    if (!video || !["queued", "rendering"].includes(video.status)) return;
    const timer = window.setInterval(() => {
      void json(endpoint).then(({ response, data }) => { if (response.ok) setVideo(data); }).catch(() => {});
    }, 7000);
    return () => window.clearInterval(timer);
  }, [endpoint, video]);

  async function prepare() {
    if (!rights || stage) return;
    setStage("Scanning your TikTok posts"); setError("");
    try {
      const scanStart = await json("/api/agent/public-tiktok", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle }),
      });
      if (!scanStart.response.ok) throw new Error(scanStart.data.error || "Could not start the public scan.");
      let inspected = false;
      for (let attempt = 0; attempt < 60; attempt++) {
        const scan = await json(`/api/agent/public-tiktok?handle=${encodeURIComponent(handle)}`);
        if (!scan.response.ok) throw new Error(scan.data.error || "The public scan is unavailable.");
        if (scan.data.status === "ready" && (scan.data.analyzedCount || 0) > 0) { inspected = true; break; }
        await new Promise((resolve) => window.setTimeout(resolve, 5000));
      }
      if (!inspected) throw new Error("The scan found no inspected footage yet. Please try again after the account's public videos have been checked.");
      setStage(`Matching your footage to ${business}'s brief`);
      const made = await json(endpoint, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceHandle: handle, confirmMediaRights: true }) });
      if (!made.response.ok) throw new Error(made.data.error || "Could not prepare the campaign video.");
      setVideo(made.data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not prepare the video."); }
    finally { setStage(""); }
  }

  async function copyCaption() {
    if (!video?.script?.caption) return;
    try { await navigator.clipboard.writeText(video.script.caption); setCopied(true); window.setTimeout(() => setCopied(false), 2000); }
    catch { setError("Select and copy the caption manually."); }
  }

  return <section className={styles.section} aria-labelledby="campaign-video-title">
    <div className={styles.heading}><span>YOUR CAMPAIGN VIDEO</span><h2 id="campaign-video-title">Make this brief yours.</h2>
      <p>ABG can prepare a cut for {business} from a post you can reuse. Review the result and the business claims before publishing.</p></div>
    {(!video || video.status === "not_requested" || video.status === "failed") && <div className={styles.inputGrid}>
      <label htmlFor="campaign-source-handle">Your TikTok with reusable footage</label>
      <input id="campaign-source-handle" value={handle} onChange={(event) => setHandle(event.target.value)} placeholder="@yourhandle" autoComplete="off" />
      <label className={styles.check}><input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} />
        <span>I own this footage or have permission to reuse it, and I will review the final video before posting.</span></label>
      <button type="button" disabled={!rights || !handle.trim() || Boolean(stage)} onClick={() => void prepare()}>{stage || "Prepare my video"}</button>
      <p className={styles.fine}>TikTok footage is supported for this cut. Your campaign application may use a different Instagram handle. Public access alone does not grant reuse rights.</p>
    </div>}
    {stage && <p className={styles.progress} role="status">{stage}… This can take several minutes.</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {video?.status === "failed" && <p className={styles.error} role="alert">{video.error || "The render failed."} You can retry after a minute.</p>}
    {video && ["queued", "rendering"].includes(video.status) && <p className={styles.progress} role="status">Preparing your {business} cut. Keep this page or return later; the preview will appear here.</p>}
    {video?.status === "ready" && video.script && <div className={styles.result}>
      {video.previewUrl && <video src={video.previewUrl} controls playsInline preload="metadata" aria-label={`Campaign video draft for ${business}`} />}
      <div className={styles.details}><span>READY TO REVIEW</span><h3>{video.script.hook}</h3>
        <p>{video.mediaSource === "recycled" ? "Uses one of your linked TikTok posts. Check that its footage fits the message." : "Original text graphics; account footage was unavailable."}</p>
        {video.sourceUrl && <a href={video.sourceUrl} target="_blank" rel="noopener noreferrer">See source post ↗</a>}
        <label htmlFor="campaign-caption">Caption draft</label><textarea id="campaign-caption" readOnly value={video.script.caption} rows={5} />
        <div className={styles.actions}><button type="button" onClick={() => void copyCaption()}>{copied ? "Copied" : "Copy caption"}</button>
          {video.downloadUrl && <a href={video.downloadUrl}>Download MP4 ↗</a>}</div>
        <p className={styles.fine}>This is a draft, not a posted ad. Confirm the final claims, terms, disclosure and media rights with {business} before you post. ABG does not publish for you.</p>
      </div>
    </div>}
  </section>;
}
