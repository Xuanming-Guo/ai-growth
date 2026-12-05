"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import styles from "../onboard.module.css";

/** Local business: set up a creator campaign in two minutes. No account; the private report link is the key. */
export default function LocalCampaign() {
  const [form, setForm] = useState({ business: "", area: "Manchester", brief: "", offer: "", ratePounds: "10", budgetPounds: "50", email: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [made, setMade] = useState<{ id: string; ownerKey: string; code: string } | null>(null);
  const [copied, setCopied] = useState("");
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });

  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/campaigns", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...form, ratePounds: Number(form.ratePounds), budgetPounds: Number(form.budgetPounds) }) });
      const data = await response.json().catch(() => ({})) as { id?: string; ownerKey?: string; code?: string; error?: string };
      if (response.ok && data.id && data.ownerKey && data.code) setMade({ id: data.id, ownerKey: data.ownerKey, code: data.code });
      else setError(data.error || "Couldn't create the campaign. Try again.");
    } catch { setError("Couldn't connect. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  async function copy(text: string, label: string) { try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(""), 2000); } catch { setCopied(""); } }
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const views = Math.round(Number(form.budgetPounds) / Math.max(1, Number(form.ratePounds)) * 1000);

  return <div className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link></header>
    <main className={styles.main}>
      {made ? <section className={styles.screen}>
        <p className={styles.kicker}>BUSINESS ONBOARDING / COMPLETE</p>
        <h1>Your creator brief is live.</h1>
        <p className={styles.lede}>Share the creator link. Save the private report link now: it lets you review applications, approve creators, record results, and report direct payments.</p>
        <label className={styles.label}>Creator link</label>
        <div className={styles.copyRow}><code>{origin}/c/{made.id}</code><button className={styles.textButton} onClick={() => void copy(`${origin}/c/${made.id}`, "creator")}>{copied === "creator" ? "Copied" : "Copy"}</button></div>
        <label className={styles.label}>Your private report link <small>save this now</small></label>
        <div className={styles.copyRow}><code>{origin}/c/{made.id}/report#{made.ownerKey}</code><button className={styles.textButton} onClick={() => void copy(`${origin}/c/${made.id}/report#${made.ownerKey}`, "report")}>{copied === "report" ? "Copied" : "Copy"}</button></div>
        <p className={styles.lede}>Your till code is <strong>{made.code}</strong>. Customers who show it get your offer, and staff tap +1 on the report each time.</p>
        <a className={styles.primary} href={`/c/${made.id}/report#${made.ownerKey}`}>Open my report</a>
      </section> : <section className={styles.screen}>
        <p className={styles.kicker}>FOR LOCAL BUSINESSES</p>
        <h1>Find local creators. <em>Agree a clear rate.</em></h1>
        <p className={styles.lede}>Publish a brief with a proposed rate per 1,000 views. Review applications and approve creators before they post. You arrange and pay creators directly.</p>
        <ol className={styles.businessSteps}><li><strong>01 / Publish</strong><span>Describe the video and set your proposed rate.</span></li><li><strong>02 / Approve</strong><span>Choose creators from real applications.</span></li><li><strong>03 / Report</strong><span>Check results and record direct payments.</span></li></ol>
        <form onSubmit={(event) => void submit(event)}>
          <label className={styles.label} htmlFor="business">Business name</label><input id="business" className={styles.input} value={form.business} onChange={set("business")} maxLength={80} required placeholder="e.g. Ancoats Coffee Co." />
          <label className={styles.label} htmlFor="area">Area</label><input id="area" className={styles.input} value={form.area} onChange={set("area")} maxLength={60} />
          <label className={styles.label} htmlFor="brief">What should creators post?</label><input id="brief" className={styles.input} value={form.brief} onChange={set("brief")} maxLength={400} required placeholder="e.g. A reel trying our new pistachio latte, tag us" />
          <label className={styles.label} htmlFor="offer">Offer for their viewers</label><input id="offer" className={styles.input} value={form.offer} onChange={set("offer")} maxLength={160} required placeholder="e.g. 20% off your first drink" />
          <div className={styles.twoUp}>
            <div><label className={styles.label} htmlFor="rate">£ per 1,000 views</label><input id="rate" className={styles.input} type="number" min={1} max={50} step={1} value={form.ratePounds} onChange={set("ratePounds")} required /></div>
            <div><label className={styles.label} htmlFor="budget">Total budget £</label><input id="budget" className={styles.input} type="number" min={10} max={10000} step={5} value={form.budgetPounds} onChange={set("budgetPounds")} required /></div>
          </div>
          <p className={styles.small}>{Number.isFinite(views) && views > 0 ? `At your proposed rate, this budget covers about ${views.toLocaleString("en-GB")} views. Views and payment are not guaranteed.` : ""}</p>
          <label className={styles.label} htmlFor="email">Your email</label><input id="email" type="email" className={styles.input} value={form.email} onChange={set("email")} maxLength={254} required />
          <button className={styles.primary} disabled={busy}>{busy ? "Setting it up…" : "Launch my campaign"}</button>
          {error && <p className={styles.error} role="alert">{error}</p>}
        </form>
        <p className={styles.small}>Your business details and budget will be publicly listed as self-submitted. ABG does not verify your identity or reserve the stated budget. Agree terms and pay creators directly.</p>
      </section>}
    </main>
  </div>;
}
