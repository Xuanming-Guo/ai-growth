"use client";

import { useState, type FormEvent } from "react";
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

  return <div className={styles.page}>
    <header className={styles.header}><a className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></a></header>
    <main className={styles.main}>
      {done ? <section className={styles.screen}><h1>Thanks. We&apos;ve got your interest.</h1><p className={styles.lede}>The ABG team will review your note and follow up about a possible pilot.</p></section> : <section className={styles.screen}>
        <h1>Pay for posts that <em>work.</em></h1>
        <p className={styles.lede}>Interested in a creator challenge? Tell us the audience and budget you have in mind. Some proof cards use public Instagram views; others use creator-entered counts. We&apos;ll contact you to discuss a pilot and its terms.</p>
        <form onSubmit={(event) => void submit(event)}>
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
