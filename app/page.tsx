"use client";

import { useState, type FormEvent } from "react";
import styles from "./waitlist.module.css";

export default function HomePage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");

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
    <header className={styles.header}><a className={styles.brand} href="/">sendwise<span>.</span></a><nav aria-label="Main navigation"><a href="/growth">Strategy</a><a href="/studio">Tools</a></nav></header>
    <main className={styles.main}>
      <section className={styles.hero} aria-labelledby="home-title"><div className={styles.heroCopy}><p className={styles.eyebrow}>A GROWTH WORKSPACE FOR PERSONAL CREATORS</p><h1 id="home-title">Post with <em>a plan.</em></h1><p className={styles.lede}>Start your account with a point of view, or turn what you’ve already posted into a better next move. Leave with three specific briefs and a first action you can take today.</p><p className={styles.truth}>Your account and posts stay yours. Sendwise helps you decide what to make and what to test next.</p></div><div className={styles.paths}><a href="/growth?mode=launch"><span>01 · STARTING OUT</span><strong>Launch a new account</strong><p>Choose your audience, write your bio, and map your first week of posts.</p><b>Start your launch plan</b></a><a href="/growth?mode=grow"><span>02 · ALREADY POSTING</span><strong>Grow an account I already have</strong><p>Bring past posts and results. Choose one clearer experiment for your next post.</p><b>Start your growth plan</b></a></div></section>
      <section className={styles.below}><div><p className={styles.smallLabel}>THE FIRST LOOP</p><h2>Make a plan. Post it. Learn from it.</h2><p>Save published links, record dated results, and review a raw or edited video against the brief. Public YouTube data can be connected later; numbers you enter are clearly marked as yours.</p></div><div className={styles.tools}><p className={styles.smallLabel}>OPTIONAL TOOL</p><h3>Need help making the video?</h3><p>The existing Reel maker can plan and render a short video from your brief. It is separate from your strategy.</p><a href="/studio">Try the Reel maker</a></div></section>
      <section className={styles.waitlist}><div><p className={styles.smallLabel}>EARLY ACCESS UPDATES</p><h2>Follow what we build next.</h2><p>Join the email list for pilot updates and new tools. No account needed for the list.</p></div>{joined ? <div className={styles.success} role="status"><strong>You’re on the list.</strong><span>We’ll be in touch about early access.</span></div> : <form onSubmit={join}><label htmlFor="waitlist-email">Email address</label><div><input id="waitlist-email" type="email" inputMode="email" autoComplete="email" maxLength={254} placeholder="you@example.com" required value={email} onChange={(event) => setEmail(event.target.value)} /><button disabled={busy}>{busy ? "Joining…" : "Join the list"}</button></div><p>We’ll use your email for Sendwise early-access updates.</p>{error && <p className={styles.error} role="alert">{error}</p>}</form>}</section>
    </main><footer className={styles.footer}><span>Sendwise · Made in Manchester</span><a href="/growth">Build a strategy</a></footer>
  </div>;
}
