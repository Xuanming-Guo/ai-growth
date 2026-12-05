"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import styles from "../onboard.module.css";

/** Brand side: an interest form for a possible creator challenge, not a commitment or payment. */
export default function Brands() {
  const [form, setForm] = useState({ company: "", email: "", niche: "", budget: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });

  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/brands", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (response.ok) setDone(true); else setError(data.error || "Couldn't send that. Try again.");
    } catch { setError("Couldn't connect. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  return <div className={`${styles.page} ${styles.businessPage}`}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link><Link className={styles.headerSwitch} href="/create">For creators</Link></header>
    <main className={styles.main}>
      {done ? <section className={`${styles.screen} ${styles.businessSuccess}`}><p className={styles.kicker}>INTEREST RECORDED</p><h1>Thanks. We&apos;ve got your interest.</h1><p className={styles.lede}>The ABG team will review your note and follow up about a possible pilot.</p></section> : <section className={`${styles.screen} ${styles.businessLayout}`}>
        <div className={styles.businessIntro}>
          <p className={styles.kicker}>FOR BRANDS</p>
          <h1>Less guesswork. <em>More good posts.</em></h1>
          <p className={styles.lede}>Tell us the audience and budget you have in mind for a creator challenge. We&apos;ll contact you to discuss a possible pilot and its terms.</p>
          <p className={styles.businessAside}>A creator&apos;s good post should be worth more than a polite “nice one.”</p>
          <p className={styles.small}>Some proof cards use public Instagram views; others use creator-entered counts. Check the source shown on each card.</p>
        </div>
        <form className={styles.businessForm} onSubmit={(event) => void submit(event)}>
          <div className={styles.formHeading}><span>EXPLORE A PILOT</span><h2>Tell us what you have in mind.</h2><p>This records interest. It does not start a campaign or commit a budget.</p></div>
          <label className={styles.label} htmlFor="company">Company</label><input id="company" className={styles.input} value={form.company} onChange={set("company")} maxLength={80} required />
          <label className={styles.label} htmlFor="email">Work email</label><input id="email" type="email" className={styles.input} value={form.email} onChange={set("email")} maxLength={254} required />
          <label className={styles.label} htmlFor="niche">Creators you want <small>niche or audience</small></label><input id="niche" className={styles.input} value={form.niche} onChange={set("niche")} maxLength={60} placeholder="e.g. Manchester students, gym, food" />
          <label className={styles.label} htmlFor="budget">Budget for a first challenge</label>
          <select id="budget" className={styles.input} value={form.budget} onChange={set("budget")} required><option value="">Choose a range</option><option>Under £100</option><option>£100–£500</option><option>£500–£2,000</option><option>£2,000+</option></select>
          <label className={styles.label} htmlFor="note">Anything else <small>optional</small></label><input id="note" className={styles.input} value={form.note} onChange={set("note")} maxLength={400} />
          <button className={styles.primary} disabled={busy}>{busy ? "Sending…" : "I want to run a challenge"}</button>
          {error && <p className={styles.error} role="alert">{error}</p>}
        </form>
      </section>}
    </main>
  </div>;
}
