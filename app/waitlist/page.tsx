"use client";

import { useState, type FormEvent } from "react";
import styles from "../waitlist.module.css";

export default function WaitlistPage() {
  const [email, setEmail] = useState("");
  const [socialProfile, setSocialProfile] = useState("");
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/interest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, socialProfile }) });
      const data = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(data?.error || "We couldn't save your email. Please try again.");
      setJoined(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "We couldn't save your email. Please try again."); }
    finally { setBusy(false); }
  }

  return <div className={styles.page}>
    <header className={styles.header}><a className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></a><nav aria-label="Main navigation"><a href="/">Proof cards</a><a href="/growth">Strategy</a></nav></header>
    <main className={styles.main}>
      <section className={styles.hero} aria-labelledby="waitlist-title"><div className={styles.heroCopy}><p className={styles.eyebrow}>ABG EARLY ACCESS</p><h1 id="waitlist-title">Post with <em>a plan.</em></h1><p className={styles.lede}>We’re building new ways to help personal creators choose what to post, pitch brands, and learn from their results.</p><p className={styles.truth}>The proof card and growth strategy tools are available now. Join for updates on what we build next.</p></div></section>
      <section className={styles.waitlist}><div><p className={styles.smallLabel}>EARLY ACCESS UPDATES</p><h2>Stay in the loop.</h2><p>Email is all we need. Add your profile if you would like us to understand your work. No account required.</p></div>{joined ? <div className={styles.success} role="status"><strong>You’re on the list.</strong><span>We’ll be in touch about early access.</span></div> : <form onSubmit={join}><label htmlFor="waitlist-email">Email address</label><input id="waitlist-email" type="email" inputMode="email" autoComplete="email" maxLength={254} placeholder="you@example.com" required value={email} onChange={(event) => setEmail(event.target.value)} /><label htmlFor="waitlist-profile">Social handle or profile link <span className={styles.optional}>(optional)</span></label><input id="waitlist-profile" type="text" autoComplete="url" maxLength={300} placeholder="@yourhandle or https://instagram.com/you" value={socialProfile} onChange={(event) => setSocialProfile(event.target.value)} /><button disabled={busy}>{busy ? "Joining…" : "Join the waitlist"}</button><p>We’ll use your email for ABG early-access updates and your profile to learn about the creators joining us.</p>{error && <p className={styles.error} role="alert">{error}</p>}</form>}</section>
    </main><footer className={styles.footer}><span>ABG · Made in Manchester</span><a href="/start">Make a proof card</a></footer>
  </div>;
}
