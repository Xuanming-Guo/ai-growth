"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { parseScanRows, scoreTrends } from "@/lib/trend-score";
import styles from "./entry.module.css";

const example = "https://www.instagram.com/reel/ABC123xyz/, Get ready with me, 48k, 6.2k, @someone, outfit lands on the beat drop";

/** Team page: paste a hand-run scan, check the scores, save it. Needs the SCAN_ADMIN_TOKEN secret. */
export default function TrendEntryPage() {
  const [niche, setNiche] = useState("fashion");
  const [token, setToken] = useState("");
  const [rows, setRows] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [handles, setHandles] = useState("");
  const [scanning, setScanning] = useState(false);

  const parsed = useMemo(() => parseScanRows(rows), [rows]);
  const preview = useMemo(() => scoreTrends(parsed.rows.map((row) => ({ ...row, niche, source: "hand_run" as const, observedAt: 0 }))), [parsed.rows, niche]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || !parsed.rows.length) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/trends", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ niche, items: parsed.rows }) });
      const data = await response.json().catch(() => null) as { error?: string; saved?: number; niche?: string } | null;
      if (!response.ok) throw new Error(data?.error || "Couldn't save the scan.");
      setMessage(`Saved ${data?.saved} posts to "${data?.niche}". The homepage and new plans in this niche now use them.`);
      setRows("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn't save the scan."); }
    finally { setBusy(false); }
  }

  async function scanCreators() {
    const list = handles.split(/[\s,]+/).filter(Boolean);
    if (scanning || !list.length) return;
    setScanning(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/trends/scan", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ niche, handles: list }) });
      const data = await response.json().catch(() => null) as { error?: string; creators?: number; reelsRead?: number; saved?: number; niche?: string } | null;
      if (!response.ok) throw new Error(data?.error || "Couldn't scan those creators.");
      setMessage(`Read ${data?.reelsRead} reels from ${data?.creators} creators. ${data?.saved} beat their creator's usual views and were saved to "${data?.niche}".`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn't scan those creators."); }
    finally { setScanning(false); }
  }

  return <main className={styles.page}>
    <Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link>
    <p className={styles.eyebrow}>TEAM DESK · ADD EVIDENCE</p>
    <h1>Add to the trend scan</h1>
    <p className={styles.lede}>One post per line: link, format, views, the creator&apos;s usual views, creator, note. Commas or tabs both work, so you can paste straight from a spreadsheet. Usual views = the middle value of that creator&apos;s last 10 posts.</p>
    <form onSubmit={save}>
      <div className={styles.row}>
        <label>Niche<input value={niche} onChange={(event) => setNiche(event.target.value)} maxLength={40} required /></label>
        <label>Team token<input type="password" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" required /></label>
      </div>
      <section className={styles.auto}>
        <h2>Scan creators automatically</h2>
        <p>List Instagram creators in this niche (usernames or profile links). ABG reads their last 12 public reels and keeps the ones that beat that creator&apos;s usual views. Needs the APIFY_TOKEN secret.</p>
        <textarea rows={3} value={handles} onChange={(event) => setHandles(event.target.value)} placeholder="@creator_one, @creator_two, https://www.instagram.com/creator_three/" />
        <button type="button" disabled={scanning || !handles.trim() || !token} onClick={() => void scanCreators()}>{scanning ? "Scanning, up to 4 minutes…" : "Scan these creators"}</button>
      </section>
      <h2 className={styles.or}>Or paste rows by hand</h2>
      <label>Posts<textarea rows={10} value={rows} onChange={(event) => setRows(event.target.value)} placeholder={example} /></label>
      {parsed.errors.length > 0 && <ul className={styles.errors}>{parsed.errors.map((line) => <li key={line}>{line}</li>)}</ul>}
      {preview.length > 0 && <table className={styles.table}>
        <thead><tr><th scope="col">Format</th><th scope="col">Views</th><th scope="col">Usual</th><th scope="col">Score</th></tr></thead>
        <tbody>{preview.map((item) => <tr key={item.url} data-move={item.move}><th scope="row">{item.format}<small>{item.creator}</small></th><td>{item.views.toLocaleString()}</td><td>{item.creatorMedianViews.toLocaleString()}</td><td>{item.score}×</td></tr>)}</tbody>
      </table>}
      <button disabled={busy || !parsed.rows.length}>{busy ? "Saving…" : parsed.rows.length === 1 ? "Save 1 post" : `Save ${parsed.rows.length || ""} posts`}</button>
      {message && <p className={styles.ok} role="status">{message}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </form>
  </main>;
}
