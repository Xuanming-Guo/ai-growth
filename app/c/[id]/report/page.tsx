"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import styles from "../../../onboard.module.css";
import SwipeDeck, { type Applicant } from "./SwipeDeck";

type Entry = { id: string; handle: string; postUrl: string; views: number | null; viewsSource: string; owedPence: number };
type Report = { campaign: { business: string; code: string; ratePence: number; budgetPence: number; offer: string }; entries: Entry[]; totals: { posts: number; views: number; owedPence: number; redemptions: number }; viewCheckingAvailable: boolean };
type Agreement = { applicationId: string; handle: string; agreedRatePence: number; approvedAt: number; paidPence: number; payments: { id: string; amountPence: number; reference: string | null; recordedAt: number; source: "business_reported" }[] };
const pounds = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
const label = { instagram_public: "verified", self_reported: "creator entered", pending: "not checked yet" } as Record<string, string>;

function readPicks(id: string): { seen: string[]; shortlist: Applicant["card"][] } {
  try { return { seen: [], shortlist: [], ...JSON.parse(localStorage.getItem(`abg-picks-${id}`) || "{}") }; } catch { return { seen: [], shortlist: [] }; }
}

/** The business's private report. The owner key lives in the URL fragment, so it never reaches server logs. */
export default function CampaignReport() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [deck, setDeck] = useState<{ waiting: Applicant[]; approved: number; passed: number } | null>(null);
  const [pool, setPool] = useState<Applicant[] | null>(null);
  const [shortlist, setShortlist] = useState<Applicant["card"][]>([]);
  const [copied, setCopied] = useState(false);
  const [ownerKey, setOwnerKey] = useState("");
  const [agreements, setAgreements] = useState<Agreement[]>([]);
  const [paymentAmounts, setPaymentAmounts] = useState<Record<string, string>>({});
  const [paymentReferences, setPaymentReferences] = useState<Record<string, string>>({});
  const id = typeof window === "undefined" ? "" : window.location.pathname.split("/")[2] || "";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const key = window.location.hash.slice(1);
      if (/^[a-f0-9]{64}$/.test(key)) setOwnerKey(key);
      else setError("Open the private report link you received when creating this campaign.");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [id]);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/campaigns/${encodeURIComponent(id)}/report`, { headers: { "x-owner-key": ownerKey } });
      const data = await response.json().catch(() => ({})) as Report & { error?: string };
      if (response.ok) { setReport(data); setError(""); } else { setError(data.error || "Couldn't load the report."); return; }
      const applicants = await fetch(`/api/campaigns/${encodeURIComponent(id)}/applicants`, { headers: { "x-owner-key": ownerKey } });
      if (applicants.ok) setDeck(await applicants.json() as { waiting: Applicant[]; approved: number; passed: number });
      const payments = await fetch(`/api/campaigns/${encodeURIComponent(id)}/payments`, { headers: { "x-owner-key": ownerKey } });
      if (payments.ok) {
        const paymentData = await payments.json() as { agreements?: Agreement[] };
        setAgreements(paymentData.agreements || []);
      }
      // Shortlists are browser-local; approvals and payments are stored with the campaign.
      const saved = readPicks(id);
      setShortlist(saved.shortlist);
      const discover = await fetch(`/api/campaigns/${encodeURIComponent(id)}/discover`, { headers: { "x-owner-key": ownerKey } });
      if (discover.ok) setPool(((await discover.json() as { creators: Applicant[] }).creators).filter((item) => !saved.seen.includes(item.card.handle)));
    } catch { setError("Couldn't connect. Check your connection and refresh."); }
  }, [id, ownerKey]);

  async function decide(appId: string, decision: "approved" | "passed") {
    try {
      const response = await fetch(`/api/campaigns/${encodeURIComponent(id)}/applicants/${appId}`, { method: "POST", headers: { "content-type": "application/json", "x-owner-key": ownerKey }, body: JSON.stringify({ decision }) });
      if (!response.ok) { setError("Couldn't save that. Try again."); return; }
      setDeck((current) => current && { waiting: current.waiting.filter((item) => item.id !== appId), approved: current.approved + (decision === "approved" ? 1 : 0), passed: current.passed + (decision === "passed" ? 1 : 0) });
      if (decision === "approved") await load();
    } catch { setError("Couldn't connect. Check your connection and try again."); }
  }
  useEffect(() => { if (!ownerKey) return; const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load, ownerKey]);

  async function pick(proofId: string, decision: "approved" | "passed") {
    const card = pool?.find((item) => item.id === proofId)?.card;
    if (!card) return;
    const saved = readPicks(id);
    const next = { seen: [...saved.seen, card.handle], shortlist: decision === "approved" ? [...saved.shortlist, card] : saved.shortlist };
    try { localStorage.setItem(`abg-picks-${id}`, JSON.stringify(next)); } catch { /* private browsing */ }
    setShortlist(next.shortlist);
    setPool((current) => current && current.filter((item) => item.id !== proofId));
  }

  async function copyCreatorLink() {
    try { await navigator.clipboard.writeText(`${window.location.origin}/c/${id}`); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  }

  async function act(path: "redeem" | "verify") {
    if (busy) return;
    setBusy(path); setError("");
    try {
      const response = await fetch(`/api/campaigns/${encodeURIComponent(id)}/${path}`, { method: "POST", headers: { "x-owner-key": ownerKey } });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) setError(data.error || "That didn't work. Try again.");
      else await load();
    } catch { setError("Couldn't connect. Check your connection and try again."); }
    finally { setBusy(""); }
  }

  async function recordPayment(applicationId: string) {
    if (busy) return;
    const amountPence = Math.round(Number(paymentAmounts[applicationId]) * 100);
    if (!Number.isSafeInteger(amountPence) || amountPence < 1 || amountPence > 1_000_000) { setError("Enter a payment amount between £0.01 and £10,000."); return; }
    setBusy(applicationId); setError("");
    try {
      const response = await fetch(`/api/campaigns/${encodeURIComponent(id)}/payments`, {
        method: "POST", headers: { "content-type": "application/json", "x-owner-key": ownerKey },
        body: JSON.stringify({ applicationId, amountPence, requestId: crypto.randomUUID(), confirmPaid: true, reference: paymentReferences[applicationId]?.trim() || undefined }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not record the payment.");
      setPaymentAmounts((current) => ({ ...current, [applicationId]: "" }));
      setPaymentReferences((current) => ({ ...current, [applicationId]: "" }));
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not record the payment."); }
    finally { setBusy(""); }
  }

  return <div className={`${styles.page} ${styles.legacyPage} ${styles.reportPage}`}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link></header>
    <main className={styles.main}>
      {report && <section className={styles.screen}>
        <h1>{report.campaign.business}</h1>
        <div className={styles.stats}>
          <div><strong>{report.totals.posts}</strong><span>posts</span></div>
          <div><strong>{report.totals.views.toLocaleString("en-GB")}</strong><span>views so far, including ones creators typed in</span></div>
          <div><strong>{report.totals.redemptions}</strong><span>came in with {report.campaign.code}</span></div>
          <div><strong>{pounds(report.totals.owedPence)}</strong><span>estimated due of {pounds(report.campaign.budgetPence)} stated budget</span></div>
        </div>
        {deck && <div className={styles.pick}>
          <h2 className={styles.subhead}>Pick your creators <small>{deck.approved} approved · {deck.passed} passed</small></h2>
          <SwipeDeck applicants={deck.waiting} onDecide={decide} />
        </div>}
        {agreements.length > 0 && <section className={styles.paymentSection} aria-labelledby="payments-title">
          <h2 id="payments-title" className={styles.subhead}>Approved creator agreements</h2>
          <p className={styles.small}>The rate was set in your brief when you approved each creator. Record a payment only after you have paid the creator directly. ABG does not process or verify these transfers.</p>
          <div className={styles.paymentList}>{agreements.map((agreement) => <article key={agreement.applicationId} className={styles.paymentCard}>
            <div className={styles.paymentSummary}><div><strong>@{agreement.handle}</strong><span>{pounds(agreement.agreedRatePence)} agreed per 1,000 views</span></div><div><strong>{pounds(agreement.paidPence)}</strong><span>paid, reported by your business</span></div></div>
            <div className={styles.paymentForm}>
              <div><label htmlFor={`amount-${agreement.applicationId}`}>Amount already paid (£)</label><input id={`amount-${agreement.applicationId}`} inputMode="decimal" type="number" min="0.01" max="10000" step="0.01" value={paymentAmounts[agreement.applicationId] || ""} onChange={(event) => setPaymentAmounts((current) => ({ ...current, [agreement.applicationId]: event.target.value }))} placeholder="e.g. 5.00" /></div>
              <div><label htmlFor={`reference-${agreement.applicationId}`}>Your payment reference (optional)</label><input id={`reference-${agreement.applicationId}`} value={paymentReferences[agreement.applicationId] || ""} onChange={(event) => setPaymentReferences((current) => ({ ...current, [agreement.applicationId]: event.target.value }))} maxLength={100} placeholder="Bank reference or note" /></div>
              <button type="button" disabled={busy !== "" || !paymentAmounts[agreement.applicationId]} onClick={() => void recordPayment(agreement.applicationId)}>{busy === agreement.applicationId ? "Recording…" : "Confirm I paid this amount"}</button>
            </div>
            {agreement.payments.length > 0 && <p className={styles.paymentHistory}>{agreement.payments.map((payment) => `${pounds(payment.amountPence)} recorded ${new Date(payment.recordedAt).toLocaleDateString("en-GB")}${payment.reference ? ` · ${payment.reference}` : ""}`).join("  ·  ")}</p>}
          </article>)}</div>
        </section>}
        {pool && <div className={styles.pick}>
          <h2 className={styles.subhead}>Find creators <small>{shortlist.length} shortlisted</small></h2>
          <p className={styles.small}>Creators with an ABG account and a proof card. Their area isn&apos;t checked, so look at their posts before you invite them.</p>
          <SwipeDeck applicants={pool} onDecide={pick} approveLabel="Shortlist" empty="You've seen every creator on ABG for now. More join every day." />
          {shortlist.length > 0 && <>
            <ul className={styles.shortlist}>{shortlist.map((card) => <li key={card.handle}><a href={card.bestUrl || `https://www.instagram.com/${card.handle}/`} target="_blank" rel="noreferrer">@{card.handle}</a><span>{card.score}× best post · {card.usualViews.toLocaleString("en-GB")} usual views</span></li>)}</ul>
            <p className={styles.small}>Invite them by sending your creator link. They apply with their proof card and show up in Pick your creators.</p>
            <button className={styles.secondary} onClick={() => void copyCreatorLink()}>{copied ? "Copied" : "Copy my creator link"}</button>
          </>}
        </div>}
        <div className={styles.actions}>
          <button className={styles.primary} disabled={busy !== ""} onClick={() => void act("redeem")}>{busy === "redeem" ? "Adding…" : `+1 customer showed ${report.campaign.code}`}</button>
          {report.viewCheckingAvailable ? <button className={styles.secondary} disabled={busy !== ""} onClick={() => void act("verify")}>{busy === "verify" ? "Checking views…" : "Check Instagram views now"}</button> : <p className={styles.small}>Automatic Instagram view checks are not connected. Creator-entered counts remain self-reported.</p>}
        </div>
        {report.entries.length ? <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th scope="col">Creator</th><th scope="col">Views</th><th scope="col">Estimated due</th></tr></thead>
          <tbody>{report.entries.map((entry) => <tr key={entry.id}>
            <th scope="row"><a href={entry.postUrl} target="_blank" rel="noreferrer">@{entry.handle}</a></th>
            <td>{entry.views === null ? "–" : entry.views.toLocaleString("en-GB")}<small>{label[entry.viewsSource] || entry.viewsSource}</small></td>
            <td>{pounds(entry.owedPence)}</td>
          </tr>)}</tbody>
        </table></div> : <p className={styles.lede}>No posts yet. Share your creator link: {typeof window === "undefined" ? "" : `${window.location.origin}/c/${id}`}</p>}
        <p className={styles.small}>Estimated amounts use publicly checked views at {pounds(report.campaign.ratePence)} per 1,000, in submission order, capped at your stated budget. Self-reported counts do not create an amount due here. Payments above are entered by the business and are not transfer verified.</p>
      </section>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </main>
  </div>;
}
