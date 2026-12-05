"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import styles from "../../../onboard.module.css";
import SwipeDeck, { type Applicant } from "./SwipeDeck";

type Entry = { id: string; handle: string; postUrl: string; views: number | null; viewsSource: string; owedPence: number };
type Report = { campaign: { business: string; code: string; ratePence: number; budgetPence: number; offer: string }; entries: Entry[]; totals: { posts: number; views: number; owedPence: number; redemptions: number }; viewCheckingAvailable: boolean };
const pounds = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
const label = { instagram_public: "verified", self_reported: "creator entered", pending: "not checked yet" } as Record<string, string>;

/** The business's private report. The owner key lives in the URL fragment, so it never reaches server logs. */
export default function CampaignReport() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [deck, setDeck] = useState<{ waiting: Applicant[]; approved: number; passed: number } | null>(null);
  const [ownerKey, setOwnerKey] = useState("");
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
    } catch { setError("Couldn't connect. Check your connection and refresh."); }
  }, [id, ownerKey]);

  async function decide(appId: string, decision: "approved" | "passed") {
    try {
      const response = await fetch(`/api/campaigns/${encodeURIComponent(id)}/applicants/${appId}`, { method: "POST", headers: { "content-type": "application/json", "x-owner-key": ownerKey }, body: JSON.stringify({ decision }) });
      if (!response.ok) { setError("Couldn't save that. Try again."); return; }
      setDeck((current) => current && { waiting: current.waiting.filter((item) => item.id !== appId), approved: current.approved + (decision === "approved" ? 1 : 0), passed: current.passed + (decision === "passed" ? 1 : 0) });
    } catch { setError("Couldn't connect. Check your connection and try again."); }
  }
  useEffect(() => { if (!ownerKey) return; const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load, ownerKey]);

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

  return <div className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link></header>
    <main className={styles.main}>
      {report && <section className={styles.screen}>
        <h1>{report.campaign.business}</h1>
        <div className={styles.stats}>
          <div><strong>{report.totals.posts}</strong><span>posts</span></div>
          <div><strong>{report.totals.views.toLocaleString("en-GB")}</strong><span>views recorded, including self-reported</span></div>
          <div><strong>{report.totals.redemptions}</strong><span>came in with {report.campaign.code}</span></div>
          <div><strong>{pounds(report.totals.owedPence)}</strong><span>estimated due of {pounds(report.campaign.budgetPence)} stated budget</span></div>
        </div>
        {deck && <div className={styles.pick}>
          <h2 className={styles.subhead}>Pick your creators <small>{deck.approved} approved · {deck.passed} passed</small></h2>
          <SwipeDeck applicants={deck.waiting} onDecide={decide} />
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
        <p className={styles.small}>Estimated amounts use publicly checked views at {pounds(report.campaign.ratePence)} per 1,000, in submission order, capped at your stated budget. Self-reported counts do not create an amount due here. Confirm terms and pay creators directly; ABG does not track payments.</p>
      </section>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </main>
  </div>;
}
