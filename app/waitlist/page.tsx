"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import styles from "../waitlist.module.css";

export default function WaitlistPage() {
  const [email, setEmail] = useState("");
  const [socialProfile, setSocialProfile] = useState("");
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
        body: JSON.stringify({ email, socialProfile }),
      });
      const data = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(data?.error || "We couldn't save your email. Please try again.");
      setJoined(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn't save your email. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.page}>
    <header className={styles.header}>
      <Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link>
      <nav aria-label="Main navigation"><Link href="/">Proof cards</Link><Link href="/growth">Strategy</Link></nav>
    </header>
    <main className={styles.main}>
      <section className={styles.hero} aria-labelledby="waitlist-title">
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>EARLY ACCESS · FOR CREATORS WITH PLANS</p>
          <h1 id="waitlist-title">Make content.<br /><em>Make rent.</em></h1>
          <p className={styles.lede}>We’re building more ways for small creators to turn good posts into real opportunities with brands.</p>
          <p className={styles.truth}>The proof card and growth strategy tools are live now. Join the list for updates on what we build next. No “just keep posting” advice, promise.</p>
          <a className={styles.heroLink} href="#join">Get early access</a>
        </div>
        <div className={styles.heroArt} aria-hidden="true">
          <div className={styles.artTop}><span>ABG / YOUR CREATOR ERA</span><span>✳</span></div>
          <div className={styles.artPost}><span>01</span><strong>Post something good.</strong><i>Views are nice. Invoices are nicer.</i></div>
          <div className={styles.artPost}><span>02</span><strong>Show your proof.</strong><i>Bring receipts, minus the awkward spreadsheet.</i></div>
          <div className={styles.artPost}><span>03</span><strong>Start a conversation.</strong><i>Brands can’t say yes to a pitch you never send.</i></div>
          <div className={styles.artBottom}><span>FROM POST TO POSSIBILITIES</span><span>↗</span></div>
        </div>
      </section>
      <section className={styles.waitlist} id="join" aria-labelledby="join-heading">
        <div className={styles.waitlistCopy}>
          <p className={styles.smallLabel}>THE LIST</p>
          <h2 id="join-heading">Get the good stuff first.</h2>
          <p>Email is all we need. Add your profile if you’d like us to understand what you make. No account required.</p>
        </div>
        {joined ? <div className={styles.success} role="status"><strong>You’re on the list.</strong><span>We’ll be in touch about early access.</span></div> : <form onSubmit={join}>
          <label htmlFor="waitlist-email">Email address</label>
          <input id="waitlist-email" type="email" inputMode="email" autoComplete="email" maxLength={254} placeholder="you@example.com" required value={email} onChange={(event) => setEmail(event.target.value)} />
          <label htmlFor="waitlist-profile">Social handle or profile link <span className={styles.optional}>(optional)</span></label>
          <input id="waitlist-profile" type="text" autoComplete="url" maxLength={300} placeholder="@yourhandle or https://instagram.com/you" value={socialProfile} onChange={(event) => setSocialProfile(event.target.value)} />
          <button disabled={busy}>{busy ? "Joining…" : "Join the waitlist"}</button>
          <p>We’ll use your email for ABG early access updates and your profile to learn about the creators joining us.</p>
          {error && <p className={styles.error} role="alert">{error}</p>}
        </form>}
      </section>
    </main>
    <footer className={styles.footer}><span>ABG · Made in Manchester</span><Link href="/start">Make a proof card</Link></footer>
  </div>;
}
