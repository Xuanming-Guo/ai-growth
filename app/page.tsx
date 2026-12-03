"use client";

import { useState, type FormEvent } from "react";
import styles from "./waitlist.module.css";

export default function WaitlistPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/interest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error || "We couldn't save your email. Please try again.");
      setJoined(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't save your email. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.page}>
    <header className={styles.header}>
      <a className={styles.brand} href="/" aria-label="Sendwise home">sendwise<span>.</span></a>
      <a className={styles.toolLink} href="/studio">Try the current tool</a>
    </header>

    <main className={styles.main}>
      <section className={styles.hero} aria-labelledby="waitlist-title">
        <div className={styles.message}>
          <p className={styles.eyebrow}>EARLY ACCESS <span aria-hidden="true" /> FOR PERSONAL CREATORS</p>
          <h1 id="waitlist-title">Post with <em>a plan</em><span className={styles.period}>.</span></h1>
          <p className={styles.lede}>Sendwise is building a launch and growth coach for personal creators. Find your angle, plan your first posts, and learn what to try next.</p>

          {joined ? <div className={styles.success} role="status">
            <span className={styles.successMark} aria-hidden="true">✓</span>
            <div><strong>You’re on the list.</strong><p>We’ll be in touch about early access.</p></div>
          </div> : <form className={styles.form} onSubmit={join}>
            <label htmlFor="waitlist-email">Your email address</label>
            <div className={styles.formRow}>
              <input id="waitlist-email" name="email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} aria-describedby="waitlist-purpose" />
              <button type="submit" disabled={busy}>{busy ? "Joining…" : "Join the waitlist"}</button>
            </div>
            {error && <p className={styles.error} role="alert">{error}</p>}
          </form>}
          <p className={styles.purpose} id="waitlist-purpose">We’ll use your email for Sendwise early-access updates.</p>
        </div>

        <aside className={styles.aside} aria-label="Who Sendwise is for">
          <p className={styles.asideLabel}>A clearer way forward</p>
          <div><strong>Starting from zero?</strong><span>Find your angle and map out your first posts.</span></div>
          <div><strong>Already posting?</strong><span>Turn what you’ve learned into a better next move.</span></div>
        </aside>
      </section>
    </main>

    <footer className={styles.footer}><span>Sendwise · Made in Manchester</span><a href="/studio">Explore the current Reel tool</a></footer>
  </div>;
}
