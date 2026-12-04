"use client";

import { useEffect, useState, type FormEvent } from "react";
import { sourceLabel } from "@/lib/trend-score";
import styles from "./waitlist.module.css";

type Move = "up" | "flat" | "down";

// Sample rows so a visitor can see what a scan looks like. Not live data; labelled on the page.
const trending: { format: string; note: string; score: string; move: Move }[] = [
  { format: "5am gym routine, no talking", note: "fitness · first rep in second one", score: "4.1", move: "up" },
  { format: "Recipe in 15 seconds", note: "food · price of each step on screen", score: "2.9", move: "up" },
  { format: "Get ready with me", note: "fashion · outfit lands on the beat drop", score: "1.2", move: "flat" },
  { format: "Advice to camera", note: "any niche · one long take", score: "0.6", move: "down" },
];

// One complete sample brief: what a creator actually receives each week.
const sampleShots = [
  "Walk into the gym at 5am, phone propped on the floor",
  "First rep in the first second, timer on screen",
  "Fast cuts of three lifts, end on the walk out",
];

const getJson = <T,>(url: string): Promise<T | null> => fetch(url).then((response) => (response.ok ? response.json() as Promise<T> : null)).catch(() => null);

type LiveScan = { niche: string; items: Array<{ format: string; note: string; creator: string; url: string; score: number; move: Move; source: string; observedAt: number }> };

function Arrow({ move }: { move: Move }) {
  if (move === "flat") return <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8" /></svg>;
  return <svg viewBox="0 0 12 12" aria-hidden="true"><path d={move === "up" ? "M6 10V2M2.5 5.5 6 2l3.5 3.5" : "M6 2v8M2.5 6.5 6 10l3.5-3.5"} /></svg>;
}

export default function HomePage() {
  const [niche, setNiche] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");
  const [paymentEnabled, setPaymentEnabled] = useState(false);
  const [plansBuilt, setPlansBuilt] = useState<number | null>(null);
  const [scan, setScan] = useState<LiveScan | null>(null);

  useEffect(() => {
    void getJson<{ paymentEnabled?: boolean }>("/api/config").then((data) => setPaymentEnabled(Boolean(data?.paymentEnabled)));
    void getJson<{ strategiesCreated?: number }>("/api/traction").then((data) => setPlansBuilt(typeof data?.strategiesCreated === "number" ? data.strategiesCreated : null));
    void getJson<LiveScan>("/api/trends").then((data) => setScan(data?.items?.length ? data : null));
  }, []);

  // Real scan rows when the team or YouTube has scanned a niche; clearly-labelled sample rows otherwise.
  const rows = scan ? scan.items.slice(0, 5).map((item) => ({ format: item.format, note: [item.creator, item.note].filter(Boolean).join(" · "), score: String(item.score), move: item.move, url: item.url })) : trending.map((row) => ({ ...row, url: "" }));
  const scanLabel = scan ? `${scan.niche} · ${sourceLabel(scan.items[0].source)}, ${new Date(Math.max(...scan.items.map((item) => item.observedAt))).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : "Mixed niches · sample";

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams({ mode: "grow" });
    if (niche.trim()) query.set("topic", niche.trim().slice(0, 120));
    window.location.href = `/growth?${query}`;
  }

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/interest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
      const data = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(data?.error || "We couldn't save your email. Try again.");
      setJoined(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "We couldn't save your email. Try again."); }
    finally { setBusy(false); }
  }

  return <div className={styles.page}>
    <header className={styles.masthead}>
      <div className={styles.rail}>
        <span>The growth engine for creators</span>
        <nav aria-label="Main navigation"><a href="#plan">The plan</a><a href="#proof">Proof</a><a href="#pricing">Pricing</a><a href="/growth">Sign in</a></nav>
      </div>
      <a className={styles.brand} href="/" aria-label="Sendwise home">sendwise<span>.</span></a>
    </header>

    <main className={styles.main}>
      <section className={styles.front} aria-labelledby="home-title">
        <h1 id="home-title">Make content <em>that pays.</em></h1>
        <div className={styles.columns}>
          <div className={styles.lead}>
            <p className={styles.standfirst}>Tell us your niche and get three posts built from what&apos;s working in it right now: the shots to film, the sound, the caption and when to post. Then log your results, so you can see what&apos;s working instead of guessing.</p>
            <form className={styles.startForm} onSubmit={start}>
              <label htmlFor="niche">Your niche</label>
              <div>
                <input id="niche" value={niche} maxLength={120} placeholder="gym, cooking, comedy, fashion, study…" autoComplete="off" onChange={(event) => setNiche(event.target.value)} />
                <button type="submit">Get my plan</button>
              </div>
              <p>Free to build. <a href="/growth?mode=launch">New account? Start from zero.</a></p>
            </form>
          </div>

          <figure className={styles.listings}>
            <figcaption><strong>What&apos;s working now</strong><span>{scanLabel}</span></figcaption>
            <table>
              <thead><tr><th scope="col">Format</th><th scope="col">vs usual views</th></tr></thead>
              <tbody>
                {rows.map((row) => <tr key={row.url || row.format} className={styles[row.move]}>
                  <th scope="row">{row.url ? <a href={row.url} target="_blank" rel="noreferrer">{row.format}</a> : row.format}<small>{row.note}</small></th>
                  <td><Arrow move={row.move} />{row.score}×</td>
                </tr>)}
              </tbody>
            </table>
            <p className={styles.fine}>{scan ? <>Real posts, each scored as views divided by its creator&apos;s usual views. <a href={`/trends?niche=${encodeURIComponent(scan.niche)}`}>See the full scan</a></> : "Sample data. 4.1× means those posts got four times the views their creator normally gets."}</p>
          </figure>
        </div>
      </section>

      <section id="plan" className={styles.plan} aria-labelledby="plan-title">
        <div className={styles.planIntro}>
          <h2 id="plan-title">Your plan, down to the shot.</h2>
          <p>You get three of these, built from the formats rising in your niche. Film it on your phone. Our Reel maker can cut it for you. Post it, log the numbers, and ask for the next three.</p>
        </div>
        <article className={styles.brief} aria-label="Sample brief">
          <header><span>Post 1 of 3</span><span>Sample brief</span></header>
          <h3>The 5am routine nobody films</h3>
          <p className={styles.hook}>&ldquo;I trained at 5am for 30 days. Here&apos;s day one.&rdquo;</p>
          <ol>{sampleShots.map((shot) => <li key={shot}>{shot}</li>)}</ol>
          <dl>
            <div><dt>Caption</dt><dd>Day 1 of 30. Follow to see if I make it to day 30.</dd></div>
            <div><dt>Sound</dt><dd>A trending track with the beat drop on the first rep</dd></div>
            <div><dt>Post</dt><dd>Tuesday, 6:30pm. Your test slot this week.</dd></div>
          </dl>
        </article>
      </section>

      <section id="proof" className={styles.proof} aria-labelledby="proof-title">
        <h2 id="proof-title">Proof, not vibes.</h2>
        <div className={styles.proofGrid}>
          <p><strong>Your own baseline.</strong> Add your last few posts and their views. Every new post is measured against your normal, not against a celebrity.</p>
          <p><strong>Every post scored.</strong> Each post gets a score like 2.3× your usual, logged with the date. Good weeks and bad weeks both stay on the record.</p>
          <p><strong>Results in public.</strong> Reels made with Sendwise can go on <a href="/leaderboard">the results board</a>, with their views and where the number came from.</p>
        </div>
        <p className={styles.formula} aria-label="post views divided by your usual views">
          <span>post views</span><span className={styles.op}>÷</span><span>your usual views</span>
        </p>
        {plansBuilt !== null && plansBuilt > 0 && <p className={styles.counter}><strong>{plansBuilt}</strong> plans built so far</p>}
      </section>

      <section id="pricing" className={styles.pricing} aria-labelledby="pricing-title">
        <div className={styles.ad}>
          <h2 id="pricing-title">£2 for your first week.</h2>
          <p>Then £20 a month for fresh trend scans in your niche, new briefs whenever you post, and your results page. Cancel any time.</p>
          <a href={paymentEnabled ? "/api/checkout" : "/growth?mode=grow"}>{paymentEnabled ? "Start my £2 week" : "Build my free plan"}</a>
        </div>
        <div className={styles.paths}>
          <a href="/growth?mode=launch"><strong>New account</strong><span>Pick your angle, write the bio, plan your first week of posts.</span></a>
          <a href="/growth?mode=grow"><strong>Growing an account</strong><span>Bring your last few posts. We find what to double down on and what to drop.</span></a>
        </div>
      </section>

      <section className={styles.subscribe} aria-labelledby="subscribe-title">
        <h2 id="subscribe-title">Hear when your niche gets scanned.</h2>
        {joined ? <p className={styles.success} role="status">You&apos;re on the list. First scan soon.</p> : <form onSubmit={join}>
          <label htmlFor="waitlist-email" className={styles.srOnly}>Email address</label>
          <div><input id="waitlist-email" type="email" inputMode="email" autoComplete="email" maxLength={254} placeholder="you@example.com" required value={email} onChange={(event) => setEmail(event.target.value)} /><button disabled={busy}>{busy ? "Subscribing…" : "Subscribe"}</button></div>
          {error ? <p className={styles.error} role="alert">{error}</p> : <p>Sendwise updates only. No spam.</p>}
        </form>}
      </section>
    </main>

    <footer className={styles.footer}><span>Sendwise. Made in Manchester.</span><nav aria-label="Footer"><a href="/studio">Reel maker</a><a href="/leaderboard">Results board</a><a href="/growth">Build a plan</a></nav></footer>
  </div>;
}
