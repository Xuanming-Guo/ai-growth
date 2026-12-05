"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./trends.module.css";

type Item = { platform: string; url: string; format: string; note: string; creator: string; views: number; creatorMedianViews: number; source: string; observedAt: number; score: number; move: "up" | "flat" | "down" };
type Scan = { niche: string; niches: string[]; items: Item[] };

/** Public, shareable scan: what's working in a niche right now, no account needed. */
export default function TrendsPage() {
  const [scan, setScan] = useState<Scan | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const niche = new URLSearchParams(window.location.search).get("niche") || "";
    fetch(`/api/trends${niche ? `?niche=${encodeURIComponent(niche)}` : ""}`)
      .then((response) => (response.ok ? response.json() as Promise<Scan> : Promise.reject()))
      .then(setScan)
      .catch(() => setFailed(true));
  }, []);

  const latest = scan?.items.length ? new Date(Math.max(...scan.items.map((item) => item.observedAt))).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : "";
  const rising = scan?.items.filter((item) => item.move === "up") || [];

  return <div className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link><a href="/growth">Get my plan</a></header>
    <main className={styles.main}>
      {failed && <p className={styles.empty}>The scan couldn&apos;t load. Refresh to try again.</p>}
      {!scan && !failed && <p className={styles.empty}>Loading the scan…</p>}
      {scan && !scan.items.length && <section className={styles.empty}><h1>No scan for this niche yet.</h1><p>Build a plan and we&apos;ll use the closest scanned niche.</p><a className={styles.cta} href="/growth?mode=grow">Build my plan</a></section>}
      {scan && scan.items.length > 0 && <>
        <p className={styles.eyebrow}>THE FORMAT SCOREBOARD · PUBLIC POSTS ONLY</p>
        <h1>The feed has <em>receipts.</em></h1>
        <p className={styles.lede}>A snapshot of {scan.niche} posts, scored against each creator&apos;s usual views. A useful clue for your next post, not a promise from the algorithm.</p>
        <div className={styles.stats} aria-label="Scan summary"><span><strong>{scan.items.length}</strong> posts sampled</span><span><strong>{rising.length}</strong> above usual</span><span><strong>{latest}</strong> latest update</span></div>
        <ol className={styles.list}>
          {scan.items.map((item) => <li key={item.url} data-move={item.move}>
            <span className={styles.score} aria-label={`${item.score} times this creator's usual views`}>{item.score}×</span>
            <div><a href={item.url} target="_blank" rel="noreferrer">{item.format}</a><small>{[item.creator, item.note].filter(Boolean).join(" · ")}</small></div>
            <span className={styles.counts}>{item.views.toLocaleString()} views<br />usual {item.creatorMedianViews.toLocaleString()}</span>
          </li>)}
        </ol>
        <aside className={styles.next}>
          <h2>Your next move, minus the crystal ball.</h2>
          <p>ABG builds briefs from the rising formats: the shots, the sound, the caption and when to post.</p>
          <a className={styles.cta} href={`/growth?mode=grow&topic=${encodeURIComponent(scan.niche)}`}>Build my {scan.niche} plan</a>
        </aside>
        {scan.niches.length > 1 && <nav className={styles.niches} aria-label="Other scanned niches">{scan.niches.filter((niche) => niche !== scan.niche).map((niche) => <a key={niche} href={`/trends?niche=${encodeURIComponent(niche)}`}>{niche}</a>)}</nav>}
      </>}
    </main>
  </div>;
}
