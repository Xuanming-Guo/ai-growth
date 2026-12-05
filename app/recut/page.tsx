"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import styles from "../onboard.module.css";

type Plan = { trendName: string; trendSourceUrl: string; sound: string; before: string; after: string; why: string; shots: Array<{ videoId: string; era: string; seconds: number }> };
type Job = { status: string; plan?: Plan | null; caption?: string | null; previewUrl?: string | null; downloadUrl?: string | null; error?: string | null; niche?: string };

/** Trend recut: this month's trend in your niche, rebuilt from posts you already made. */
export default function Recut() {
  const [handle, setHandle] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const given = new URLSearchParams(window.location.search).get("handle");
      if (given) setHandle(given.replace(/^@/, ""));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!job || !["queued", "rendering"].includes(job.status) || !handle) return;
    const timer = setInterval(async () => {
      const response = await fetch(`/api/agent/trend-recut?handle=${encodeURIComponent(handle)}`, { cache: "no-store" });
      if (response.ok) setJob(await response.json() as Job);
    }, 8000);
    return () => clearInterval(timer);
  }, [job, handle]);

  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/agent/trend-recut", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle }) });
      const data = await response.json().catch(() => ({})) as Job & { error?: string };
      if (data.error && !data.plan) setError(data.error); else setJob(data);
    } catch { setError("Couldn't connect. Try again."); }
    finally { setBusy(false); }
  }

  return <div className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span></Link><Link href="/create">Scan an account</Link></header>
    <main className={styles.main}>
      <section className={styles.screen}>
        <h1>This month&apos;s trend. <em>Your old posts.</em></h1>
        <p className={styles.lede}>ABG finds what&apos;s trending in your niche right now, then rebuilds it from photos and clips you already posted. Scan the account on Create first.</p>
        <form className={styles.field} onSubmit={(event) => void start(event)}>
          <label htmlFor="handle">TikTok handle</label>
          <div><span>@</span><input id="handle" value={handle} onChange={(event) => setHandle(event.target.value.replace(/^@/, ""))} placeholder="yourhandle" autoCapitalize="none" autoComplete="off" required />
            <button disabled={busy || handle.trim().length < 2}>{busy ? "Researching trends…" : "Make my recut"}</button></div>
        </form>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {job?.plan && <div className={styles.followUp}>
          <h2>{job.plan.trendName}</h2>
          <p className={styles.small}>{job.plan.why} <a href={job.plan.trendSourceUrl} target="_blank" rel="noopener noreferrer">Where we saw it</a></p>
          <p>On screen: &ldquo;{job.plan.before}&rdquo; then &ldquo;{job.plan.after}&rdquo;</p>
          {job.plan.sound && <p>Add this sound in TikTok: <strong>{job.plan.sound}</strong></p>}
          <p className={styles.small}>{job.plan.shots.length} shots from {new Set(job.plan.shots.map((shot) => shot.videoId)).size} of your posts.</p>
          {job.status === "ready" && job.previewUrl
            ? <><video src={job.previewUrl} controls playsInline style={{ width: "100%", maxWidth: 360, borderRadius: 18 }} />
              {job.downloadUrl && <p><a className={styles.textButton} href={job.downloadUrl}>Download MP4</a></p>}
              {job.caption && <p className={styles.small}>Caption: {job.caption}</p>}</>
            : job.status === "failed" ? <p className={styles.error}>{job.error || "The edit failed. Try again."}</p>
            : <p role="status">Editing your video. This takes a few minutes.</p>}
        </div>}
      </section>
    </main>
  </div>;
}
