"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "../../../onboard.module.css";

type Entry = { id: string; handle: string; postUrl: string; views: number | null; viewsSource: string; owedPence: number };
type Report = { campaign: { business: string; code: string; ratePence: number; budgetPence: number; offer: string }; entries: Entry[]; totals: { posts: number; views: number; owedPence: number; redemptions: number } };
const pounds = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
const label = { instagram_public: "verified", self_reported: "creator entered", pending: "not checked yet" } as Record<string, string>;

/** The business's private report. The owner key lives in the URL fragment, so it never reaches server logs. */
export default function CampaignReport() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const id = typeof window === "undefined" ? "" : window.location.pathname.split("/")[2] || "";
  const key = typeof window === "undefined" ? "" : window.location.hash.slice(1);

  const load = useCallback(async () => {
    const response = await fetch(`/api/campaigns/${encodeURIComponent(id)}/report`, { headers: { "x-owner-key": key } });
    const data = await response.json().catch(() => ({})) as Report & { error?: string };
    if (response.ok) setReport(data); else setError(data.error || "Couldn't load the report.");
  }, [id, key]);
  useEffect(() => { void load(); }, [load]);

  async function act(path: "redeem" | "verify") {
    if (busy) return;
    setBusy(path); setError("");
    const response = await fetch(`/api/campaigns/${encodeURIComponent(id)}/${path}`, { method: "POST", headers: { "x-owner-key": key } });
    const data = await response.json().catch(() => ({})) as { error?: string };
    setBusy("");
    if (!response.ok) setError(data.error || "That didn't work. Try again.");
    await load();
  }

  return <div className={styles.page}>
    <header className={styles.header}><a className={styles.brand} href="/">sendwise<span>.</span></a></header>
    <main className={styles.main}>
      {report && <section className={styles.screen}>
        <h1>{report.campaign.business}</h1>
        <div className={styles.stats}>
          <div><strong>{report.totals.posts}</strong><span>posts</span></div>
          <div><strong>{report.totals.views.toLocaleString("en-GB")}</strong><span>views</span></div>
          <div><strong>{report.totals.redemptions}</strong><span>came in with {report.campaign.code}</span></div>
          <div><strong>{pounds(report.totals.owedPence)}</strong><span>owed of {pounds(report.campaign.budgetPence)}</span></div>
        </div>
        <div className={styles.actions}>
          <button className={styles.primary} disabled={busy !== ""} onClick={() => void act("redeem")}>{busy === "redeem" ? "Adding…" : `+1 customer showed ${report.campaign.code}`}</button>
          <button className={styles.secondary} disabled={busy !== ""} onClick={() => void act("verify")}>{busy === "verify" ? "Checking views…" : "Check views now"}</button>
        </div>
        {report.entries.length ? <table className={styles.table}>
          <thead><tr><th scope="col">Creator</th><th scope="col">Views</th><th scope="col">You owe</th></tr></thead>
          <tbody>{report.entries.map((entry) => <tr key={entry.id}>
            <th scope="row"><a href={entry.postUrl} target="_blank" rel="noreferrer">@{entry.handle}</a></th>
            <td>{entry.views === null ? "–" : entry.views.toLocaleString("en-GB")}<small>{label[entry.viewsSource] || entry.viewsSource}</small></td>
            <td>{pounds(entry.owedPence)}</td>
          </tr>)}</tbody>
        </table> : <p className={styles.lede}>No posts yet. Share your creator link: {typeof window === "undefined" ? "" : `${window.location.origin}/c/${id}`}</p>}
        <p className={styles.small}>Pay each creator directly. Amounts use {pounds(report.campaign.ratePence)} per 1,000 views, in the order creators joined, capped at your budget.</p>
      </section>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </main>
  </div>;
}
