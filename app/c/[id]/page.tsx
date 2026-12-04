"use client";

import { useEffect, useState, type FormEvent } from "react";
import AuthForm from "@/components/AuthForm";
import type { Account } from "@/lib/auth";
import { parseCount } from "@/lib/proof";
import styles from "../../onboard.module.css";

type Campaign = { id: string; business: string; area: string; brief: string; offer: string; code: string; ratePence: number; budgetLeftPence: number; entries: number };
const pounds = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;

/** Creator side: see the brief and the rate, post, paste the link. */
export default function JoinCampaign() {
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [missing, setMissing] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [handle, setHandle] = useState("");
  const [postUrl, setPostUrl] = useState("");
  const [views, setViews] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [joined, setJoined] = useState(false);
  const id = typeof window === "undefined" ? "" : window.location.pathname.split("/")[2] || "";

  useEffect(() => {
    const campaignId = window.location.pathname.split("/")[2] || "";
    fetch(`/api/campaigns/${encodeURIComponent(campaignId)}`).then((response) => response.ok ? response.json() as Promise<Campaign> : Promise.reject()).then(setCampaign).catch(() => setMissing(true));
    fetch("/api/auth/me").then((response) => response.ok ? response.json() as Promise<{ account?: Account | null }> : null).then((data) => setAccount(data?.account || null)).catch(() => {});
  }, []);

  async function join(event?: FormEvent) {
    event?.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    const count = views.trim() ? parseCount(views) : NaN;
    const response = await fetch(`/api/campaigns/${encodeURIComponent(id)}/entries`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle, postUrl, views: Number.isFinite(count) ? count : undefined }) });
    const data = await response.json().catch(() => ({})) as { error?: string };
    setBusy(false);
    if (response.ok) setJoined(true); else setError(data.error || "Couldn't join. Try again.");
  }

  const estimate = campaign && views.trim() && Number.isFinite(parseCount(views)) ? Math.min(Math.floor(parseCount(views) / 1000 * campaign.ratePence), campaign.budgetLeftPence) : null;

  return <div className={styles.page}>
    <header className={styles.header}><a className={styles.brand} href="/">sendwise<span>.</span></a></header>
    <main className={styles.main}>
      {missing && <section className={styles.screen}><h1>This campaign has ended.</h1><a className={styles.primary} href="/">See what your posts are worth</a></section>}
      {campaign && <section className={styles.screen}>
        <h1>{campaign.business} pays <em>{pounds(campaign.ratePence)}</em> per 1,000 views.</h1>
        <p className={styles.lede}>{campaign.area}. {pounds(campaign.budgetLeftPence)} of budget left{campaign.entries ? `, ${campaign.entries} creator${campaign.entries === 1 ? "" : "s"} in so far` : ""}.</p>
        <article className={styles.brief}>
          <h2>What to post</h2><p>{campaign.brief}</p>
          <h2>Your viewers get</h2><p>{campaign.offer}, with code <strong>{campaign.code}</strong> at the till. Put the code in your caption.</p>
        </article>
        {joined ? <div className={styles.followUp}><h2>You&apos;re in.</h2><p>{campaign.business} checks the views and pays you directly. Posts paid in the order they join, until the budget runs out.</p></div> : <>
          <form onSubmit={(event) => { event.preventDefault(); if (account) void join(); else setError(""); }}>
            <label className={styles.label} htmlFor="handle">Your Instagram</label><input id="handle" className={styles.input} value={handle} onChange={(event) => setHandle(event.target.value)} placeholder="@yourname" required />
            <label className={styles.label} htmlFor="post">Link to your post</label><input id="post" className={styles.input} value={postUrl} onChange={(event) => setPostUrl(event.target.value)} placeholder="https://www.instagram.com/reel/…" required />
            <label className={styles.label} htmlFor="views">Views so far <small>optional, the business verifies</small></label><input id="views" className={styles.input} value={views} onChange={(event) => setViews(event.target.value)} placeholder="e.g. 2.4k" inputMode="decimal" />
            {estimate !== null && <p className={styles.small}>That&apos;s about {pounds(estimate)} at this rate.</p>}
            {account && <button className={styles.primary} disabled={busy}>{busy ? "Joining…" : "Submit my post"}</button>}
          </form>
          {!account && <div className={styles.auth}><p className={styles.lede}>Create a free account to submit, so your posts and earnings stay yours.</p><AuthForm onAuthenticated={(next) => { setAccount(next); void join(); }} /></div>}
        </>}
      </section>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </main>
  </div>;
}
