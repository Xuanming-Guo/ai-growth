"use client";

import { useState, type FormEvent } from "react";
import styles from "../onboard.module.css";

/** Brand side: ask to run a paid challenge with small creators who have proven breakouts. Each submission is a letter of intent. */
export default function Brands() {
  const [form, setForm] = useState({ company: "", email: "", niche: "", budget: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });

  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    const response = await fetch("/api/brands", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    const data = await response.json().catch(() => ({})) as { error?: string };
    setBusy(false);
    if (response.ok) setDone(true); else setError(data.error || "Couldn't send that. Try again.");
  }

  return <div className={styles.page}>
    <header className={styles.header}><a className={styles.brand} href="/">sendwise<span>.</span></a></header>
    <main className={styles.main}>
      {done ? <section className={styles.screen}><h1>Thanks. We&apos;ll be in touch today.</h1><p className={styles.lede}>We&apos;ll send you creators in your niche whose posts already beat their usual views, and a challenge brief to approve.</p></section> : <section className={styles.screen}>
        <h1>Pay for posts that <em>work.</em></h1>
        <p className={styles.lede}>Run a paid challenge with small creators in your niche. Every creator has a proof card: their usual views and their best breakout, read from public numbers. You set a prize pool or a rate per 1,000 views, and only pay for posts that go out.</p>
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
