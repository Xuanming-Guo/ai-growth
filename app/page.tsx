"use client";

import { useEffect, useState, type FormEvent } from "react";
import styles from "./waitlist.module.css";

type Move = "up" | "flat" | "down";

// Illustrative listings so a visitor can see what a scan reads like. Not live data; labelled on the page.
const listings: { format: string; note: string; score: string; move: Move }[] = [
  { format: "Day-in-my-life gym vlog", note: "first rep lands in second one", score: "4.1", move: "up" },
  { format: "What I eat in a day", note: "prices on screen", score: "2.7", move: "up" },
  { format: "Before / after split", note: "same lighting both sides", score: "1.3", move: "flat" },
  { format: "Tips to camera", note: "talking head, no b-roll", score: "0.6", move: "down" },
];

function Arrow({ move }: { move: Move }) {
  if (move === "flat") return <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8" /></svg>;
  return <svg viewBox="0 0 12 12" aria-hidden="true"><path d={move === "up" ? "M6 10V2M2.5 5.5 6 2l3.5 3.5" : "M6 2v8M2.5 6.5 6 10l3.5-3.5"} /></svg>;
}

export default function HomePage() {
  const [topic, setTopic] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");
  const [paymentEnabled, setPaymentEnabled] = useState(false);

  useEffect(() => {
    fetch("/api/config")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { paymentEnabled?: boolean } | null) => setPaymentEnabled(Boolean(data?.paymentEnabled)))
      .catch(() => setPaymentEnabled(false));
  }, []);

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams({ mode: "grow" });
    if (topic.trim()) query.set("topic", topic.trim().slice(0, 120));
    window.location.href = `/growth?${query}`;
  }

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/interest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
      const data = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(data?.error || "We couldn't save your email. Please try again.");
      setJoined(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "We couldn't save your email. Please try again."); }
    finally { setBusy(false); }
  }

  return <div className={styles.page}>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
    <link rel="stylesheet" precedence="default" href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400;6..72,600;6..72,800&family=Libre+Franklin:wght@400;500;600;800&family=IBM+Plex+Mono:wght@500;600&display=swap" />

    <header className={styles.masthead}>
      <div className={styles.rail}>
        <span suppressHydrationWarning>{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
        <nav aria-label="Main navigation"><a href="#how">How it works</a><a href="#pricing">Pricing</a><a href="/growth">Sign in</a></nav>
      </div>
      <a className={styles.brand} href="/" aria-label="Sendwise home">sendwise<span>.</span></a>
      <p className={styles.motto}>The markets page for your content</p>
    </header>

    <main className={styles.main}>
      <section className={styles.front} aria-labelledby="home-title">
        <h1 id="home-title">Make content that <em>pays</em>.</h1>
        <div className={styles.columns}>
          <div className={styles.lead}>
            <p className={styles.standfirst}>Most creators post on a hunch. Sendwise reads what actually took off in your niche this week, tells you what to film and when to post it, then tracks every post so the next one lands harder.</p>
            <form className={styles.startForm} onSubmit={start}>
              <label htmlFor="topic">What do you post about?</label>
              <div>
                <input id="topic" value={topic} maxLength={120} placeholder="e.g. student gym routines" autoComplete="off" onChange={(event) => setTopic(event.target.value)} />
                <button type="submit">Get my plan</button>
              </div>
              <p>Free to build. <a href="/growth?mode=launch">No account yet? Start from zero.</a></p>
            </form>
          </div>

          <figure className={styles.listings}>
            <figcaption><strong>Today&apos;s movers</strong><span>Fitness, sample scan</span></figcaption>
            <table>
              <thead><tr><th scope="col">Format</th><th scope="col">vs usual</th></tr></thead>
              <tbody>
                {listings.map((row) => <tr key={row.format} className={styles[row.move]}>
                  <th scope="row">{row.format}<small>{row.note}</small></th>
                  <td><Arrow move={row.move} />{row.score}×</td>
                </tr>)}
              </tbody>
            </table>
            <p className={styles.fine}>Sample data. A score of 4.1× means those posts got four times the creator&apos;s normal views.</p>
          </figure>
        </div>
      </section>

      <section className={styles.fair} aria-labelledby="fair-title">
        <h2 id="fair-title">A celebrity&apos;s half a million views tells you nothing. A small account&apos;s fifty thousand tells you everything.</h2>
        <p className={styles.formula} aria-label="post views divided by the creator's usual views">
          <span>post views</span><span className={styles.op}>÷</span><span>their usual views</span>
        </p>
        <p>So we score every post against the account that made it. You copy formats that beat the odds, not accounts that were already famous.</p>
      </section>

      <section id="how" className={styles.how} aria-labelledby="how-title">
        <h2 id="how-title">How a week with Sendwise goes</h2>
        <div className={styles.howText}>
          <p><strong>Monday, the scan.</strong> We pull what&apos;s rising and what&apos;s dying in your niche, measured fairly.</p>
          <p><strong>Tuesday, the briefs.</strong> Three posts to make: the hook, the shots, the caption, the time to post.</p>
          <p><strong>Midweek, you post.</strong> Film on your phone. Our Reel maker can cut it if editing isn&apos;t your thing.</p>
          <p><strong>Sunday, the results.</strong> Log the numbers and next week&apos;s briefs learn from what worked on your account.</p>
        </div>
      </section>

      <section id="pricing" className={styles.pricing} aria-labelledby="pricing-title">
        <div className={styles.ad}>
          <h2 id="pricing-title">£2 buys you a week.</h2>
          <p>Full access for seven days. Then £20 a month for weekly scans, fresh briefs and your results page. Cancel any time.</p>
          <a href={paymentEnabled ? "/api/checkout" : "/growth?mode=grow"}>{paymentEnabled ? "Start my £2 week" : "Build my free plan"}</a>
        </div>
        <div className={styles.paths}>
          <a href="/growth?mode=launch"><strong>Starting a new account?</strong><span>Pick your audience and angle, write the bio, plan week one.</span></a>
          <a href="/growth?mode=grow"><strong>Already posting?</strong><span>Bring your last few posts. We&apos;ll find what to double down on.</span></a>
        </div>
      </section>

      <section className={styles.subscribe} aria-labelledby="subscribe-title">
        <h2 id="subscribe-title">Get the scans by email.</h2>
        {joined ? <p className={styles.success} role="status">You&apos;re on the list. First issue soon.</p> : <form onSubmit={join}>
          <label htmlFor="waitlist-email" className={styles.srOnly}>Email address</label>
          <div><input id="waitlist-email" type="email" inputMode="email" autoComplete="email" maxLength={254} placeholder="you@example.com" required value={email} onChange={(event) => setEmail(event.target.value)} /><button disabled={busy}>{busy ? "Subscribing…" : "Subscribe"}</button></div>
          {error ? <p className={styles.error} role="alert">{error}</p> : <p>Sendwise updates only. No spam.</p>}
        </form>}
      </section>
    </main>

    <footer className={styles.footer}><span>Sendwise. Printed in Manchester.</span><nav aria-label="Footer"><a href="/studio">Reel maker</a><a href="/leaderboard">Gallery</a><a href="/growth">Build a plan</a></nav></footer>
  </div>;
}
