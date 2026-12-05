"use client";

import { useEffect, useState, type FormEvent } from "react";
import styles from "./monitor.module.css";

type Reading = { views: number; source: "manual" | "tikwm"; recordedAt: number };
type Video = { id: string; url: string; creator: string; note: string; readings: Reading[] };

export default function TikTokLog() {
  const [videos, setVideos] = useState<Video[]>([]);
  const [url, setUrl] = useState("");
  const [views, setViews] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function read() {
    const response = await fetch("/api/monitor/tiktok", { cache: "no-store" });
    const data = await response.json() as { videos?: Video[]; error?: string };
    if (!response.ok) throw new Error(data.error || "Could not load TikTok readings.");
    setVideos(data.videos || []);
  }

  useEffect(() => { void read().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load TikTok readings.")); }, []);

  async function save(lookup: boolean) {
    if (busy) return;
    if (!lookup && views === "") { setError("Enter the view count shown on TikTok."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/monitor/tiktok", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, ...(lookup ? { lookup: true } : { views: Number(views) }), note }) });
      const data = await response.json() as { error?: string; views?: number };
      if (!response.ok) throw new Error(data.error || "Could not record views.");
      await read();
      setUrl(""); setViews(""); setNote("");
      setNotice(lookup ? `TikWM returned ${Number(data.views).toLocaleString("en-GB")} views. The dated reading is saved.` : "View count saved as a self-reported reading. Add another reading later to see the change.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not record views."); }
    finally { setBusy(false); }
  }

  async function remove(id: string) {
    if (busy || !window.confirm("Remove this video and all its view readings?")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/monitor/tiktok", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not remove this video.");
      await read(); setNotice("Video removed from your log.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not remove this video."); }
    finally { setBusy(false); }
  }

  return <section className={styles.section} aria-labelledby="tiktok-log-title">
    <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>FREE TIKTOK VIEW LOG</p><h3 id="tiktok-log-title">Track the videos you find<span className={styles.count}>{videos.length}</span></h3></div><p>Save a public link and its visible views. Return later to record a new count and see the change.</p></div>
    <div className={styles.tiktokIntro}><p>Find videos in your niche on <a href="https://ads.tiktok.com/business/creativecenter/inspiration/popular/pc/en" target="_blank" rel="noopener noreferrer">TikTok Creative Center ↗</a>. Open a video and copy its full <code>tiktok.com/@creator/video/…</code> link. Fetch a free live count through TikWM, or enter the visible count yourself. Each reading shows its source and time.</p></div>
    <form className={styles.tiktokForm} onSubmit={(event: FormEvent) => { event.preventDefault(); void save(false); }}>
      <label>Public TikTok video link<input required type="url" maxLength={500} value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://www.tiktok.com/@creator/video/123…" /></label>
      <label>Views shown on TikTok <span>for manual entry</span><input type="number" min="0" max="100000000000" step="1" value={views} onChange={(event) => setViews(event.target.value)} placeholder="e.g. 12500" /></label>
      <label>What stood out? <span>optional</span><input maxLength={120} value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. workout myth, fast hook" /></label>
      <div className={styles.tiktokActions}><button className={styles.primary} disabled={busy || !url} type="button" onClick={() => void save(true)}>{busy ? "Checking…" : "Fetch live views"}</button><button className={styles.secondary} disabled={busy || !url || views === ""} type="submit">Enter views manually</button></div>
    </form>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {videos.length ? <div className={styles.tiktokList}>{videos.map((video) => {
      const readings = video.readings;
      const first = readings[0], latest = readings[readings.length - 1];
      const change = first && latest && readings.length > 1 ? latest.views - first.views : null;
      const scale = Math.max(1, ...readings.map((reading) => reading.views));
      return <article className={styles.tiktokCard} key={video.id}>
        <div className={styles.tiktokCardTop}><div><p className={styles.meta}>{video.creator} · self-reported views</p><h4><a href={video.url} target="_blank" rel="noopener noreferrer">Watch this video ↗</a></h4>{video.note && <p className={styles.tiktokNote}>{video.note}</p>}</div><button type="button" className={styles.textAction} disabled={busy} onClick={() => void remove(video.id)}>Remove</button></div>
        <div className={styles.tiktokStats}><strong>{latest.views.toLocaleString("en-GB")}</strong><span>latest views</span>{change !== null && <span className={styles.tiktokChange}>{change >= 0 ? "+" : ""}{change.toLocaleString("en-GB")} since first reading</span>}</div>
        <div className={styles.tiktokBars} aria-label={`View count history for ${video.creator}`}>{readings.slice(-8).map((reading) => <div className={styles.tiktokBarRow} key={reading.recordedAt}><time dateTime={new Date(reading.recordedAt).toISOString()} title={new Date(reading.recordedAt).toLocaleString("en-GB")}>{new Date(reading.recordedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</time><div className={styles.tiktokTrack}><div style={{ width: `${Math.max(2, reading.views / scale * 100)}%` }} /></div><span title={reading.source === "tikwm" ? "Fetched from TikWM" : "Entered by you"}>{reading.views.toLocaleString("en-GB")} {reading.source === "tikwm" ? "T" : "M"}</span></div>)}</div>
        <p className={styles.meta}>T = TikWM lookup · M = manually entered. Hover or tap a date for the recording time.</p>
        <button type="button" className={styles.secondary} onClick={() => { setUrl(video.url); setNote(video.note); document.querySelector(`.${styles.tiktokForm}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>Add a new reading</button>
      </article>;
    })}</div> : <div className={styles.empty}><strong>No TikTok videos logged yet.</strong><p>Start with one video you found interesting. Come back later to record how its views changed.</p></div>}
    <p className={styles.tiktokFootnote}>TikWM is an independent service, not TikTok’s official API. Lookups can fail or change without notice and are capped at 10 per account and 200 site-wide each day. The log updates only when you request a reading. A creator can connect their own account through TikTok’s Display API after app approval; it does not provide competitor view tracking.</p>
  </section>;
}
