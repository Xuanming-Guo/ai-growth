"use client";

import { useEffect, useState, type FormEvent } from "react";
import AuthForm from "@/components/AuthForm";
import type { Account } from "@/lib/auth";
import { parseCount } from "@/lib/proof";
import styles from "../../onboard.module.css";

type Row = { handle: string; views: number; earnedPence: number; verified: boolean };
type Campaign = { id: string; business: string; area: string; brief: string; offer: string; code: string; ratePence: number; budgetLeftPence: number; entries: number; leaderboard: Row[] };
type Status = "applied" | "approved" | "passed" | null;
const pounds = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;

async function post<T>(url: string, body: unknown) {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: response.ok, data: await response.json().catch(() => ({})) as T & { error?: string; needViews?: boolean } };
}

/** Creator side: apply with a proof card, get picked by the business, post, climb the leaderboard. */
export default function JoinCampaign() {
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [missing, setMissing] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [proofId, setProofId] = useState("");
  const [handle, setHandle] = useState("");
  const [views, setViews] = useState(["", "", "", "", ""]);
  const [postUrl, setPostUrl] = useState("");
  const [postViews, setPostViews] = useState("");
  const [needsAccount, setNeedsAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [posted, setPosted] = useState(false);
  const id = typeof window === "undefined" ? "" : window.location.pathname.split("/")[2] || "";

  useEffect(() => {
    const campaignId = window.location.pathname.split("/")[2] || "";
    setProofId(new URLSearchParams(window.location.search).get("proof") || "");
    fetch(`/api/campaigns/${encodeURIComponent(campaignId)}`).then((response) => response.ok ? response.json() as Promise<Campaign> : Promise.reject()).then(setCampaign).catch(() => setMissing(true));
    fetch(`/api/campaigns/${encodeURIComponent(campaignId)}/me`).then((response) => response.json() as Promise<{ status: Status; handle: string | null }>).then((data) => { setStatus(data.status); if (data.handle) setHandle(data.handle); }).catch(() => {});
    fetch("/api/auth/me").then((response) => response.ok ? response.json() as Promise<{ account?: Account | null }> : null).then((data) => setAccount(data?.account || null)).catch(() => {});
  }, []);

  /** Proof card first (reuse one from the homepage if we have it), then the application. */
  async function apply(event?: FormEvent, signedIn = account) {
    event?.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    let cardId = proofId;
    if (!cardId) {
      const typed = views.filter((value) => value.trim());
      const made = await post<{ id: string }>("/api/proof", { handle, ...(typed.length ? { views: typed } : {}) });
      if (made.data.needViews) { setBusy(false); setError(made.data.error || "Type the views from your last 5 posts."); return; }
      if (!made.ok) { setBusy(false); setError(made.data.error || "Couldn't make your proof card."); return; }
      cardId = made.data.id; setProofId(cardId);
    }
    if (!signedIn) { setBusy(false); setNeedsAccount(true); return; }
    const applied = await post(`/api/campaigns/${encodeURIComponent(id)}/apply`, { proofId: cardId });
    setBusy(false);
    if (applied.ok) { setStatus("applied"); setNeedsAccount(false); } else setError(applied.data.error || "Couldn't apply. Try again.");
  }

  async function submitPost(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    const count = postViews.trim() ? parseCount(postViews) : NaN;
    const sent = await post(`/api/campaigns/${encodeURIComponent(id)}/entries`, { handle, postUrl, views: Number.isFinite(count) ? count : undefined });
    setBusy(false);
    if (sent.ok) setPosted(true); else setError(sent.data.error || "Couldn't submit. Try again.");
  }

  return <div className={styles.page}>
    <header className={styles.header}><a className={styles.brand} href="/">sendwise<span>.</span></a></header>
    <main className={styles.main}>
      {missing && <section className={styles.screen}><h1>This campaign has ended.</h1><a className={styles.primary} href="/">See what your posts are worth</a></section>}
      {campaign && <section className={styles.screen}>
        <h1>{campaign.business} pays <em>{pounds(campaign.ratePence)}</em> per 1,000 views.</h1>
        <p className={styles.lede}>{campaign.area}. {pounds(campaign.budgetLeftPence)} of budget left{campaign.entries ? `, ${campaign.entries} post${campaign.entries === 1 ? "" : "s"} in so far` : ""}.</p>
        <article className={styles.brief}>
          <h2>What to post</h2><p>{campaign.brief}</p>
          <h2>Your viewers get</h2><p>{campaign.offer}, with code <strong>{campaign.code}</strong> at the till. Put the code in your caption.</p>
        </article>

        {status === null && !needsAccount && <form onSubmit={(event) => void apply(event)}>
          <h2 className={styles.subhead}>Apply with your proof card</h2>
          <p className={styles.small}>{campaign.business} picks creators from their real numbers, not follower counts.</p>
          {proofId ? <p className={styles.lede}>Using the proof card you just made.</p> : <>
            <label className={styles.label} htmlFor="handle">Your Instagram</label><input id="handle" className={styles.input} value={handle} onChange={(event) => setHandle(event.target.value)} placeholder="@yourname" required />
            <label className={styles.label}>Views on your last 5 posts <small>12k and 1.2m work</small></label>
            <div className={styles.viewsGrid}>{views.map((value, index) => <input key={index} aria-label={`Views on post ${index + 1}`} inputMode="decimal" value={value} onChange={(event) => setViews(views.map((old, i) => i === index ? event.target.value : old))} />)}</div>
          </>}
          <button className={styles.primary} disabled={busy}>{busy ? "Applying…" : "Apply"}</button>
        </form>}
        {needsAccount && <div className={styles.auth}><p className={styles.lede}>Create a free account so {campaign.business} can approve you.</p><AuthForm onAuthenticated={(next) => { setAccount(next); void apply(undefined, next); }} /></div>}
        {status === "applied" && <div className={styles.followUp}><h2>You&apos;ve applied.</h2><p>{campaign.business} is picking creators now. Come back to this link: once you&apos;re approved, you post and paste your link here.</p></div>}
        {status === "passed" && <div className={styles.followUp}><h2>Not this one.</h2><p>{campaign.business} picked other creators this time. <a className={styles.textButton} href="/">Find other paid campaigns</a></p></div>}
        {status === "approved" && (posted ? <div className={styles.followUp}><h2>Posted. You&apos;re on the board.</h2><p>{campaign.business} checks the views and pays you directly, in the order posts came in, until the budget runs out.</p></div> : <form onSubmit={(event) => void submitPost(event)}>
          <h2 className={styles.subhead}>You&apos;re approved. Post, then paste your link.</h2>
          <label className={styles.label} htmlFor="handle2">Your Instagram</label><input id="handle2" className={styles.input} value={handle} onChange={(event) => setHandle(event.target.value)} placeholder="@yourname" required />
          <label className={styles.label} htmlFor="post">Link to your post</label><input id="post" className={styles.input} value={postUrl} onChange={(event) => setPostUrl(event.target.value)} placeholder="https://www.instagram.com/reel/…" required />
          <label className={styles.label} htmlFor="views">Views so far <small>optional, the business verifies</small></label><input id="views" className={styles.input} value={postViews} onChange={(event) => setPostViews(event.target.value)} placeholder="e.g. 2.4k" inputMode="decimal" />
          <button className={styles.primary} disabled={busy}>{busy ? "Submitting…" : "Submit my post"}</button>
        </form>)}

        {campaign.leaderboard.length > 0 && <div className={styles.board}>
          <h2 className={styles.subhead}>Leaderboard</h2>
          <ol>{campaign.leaderboard.map((row, index) => <li key={row.handle + index}><span>{index + 1}</span><strong>@{row.handle}</strong><em>{row.views.toLocaleString("en-GB")} views{row.verified ? "" : "*"}</em><b>{pounds(row.earnedPence)}</b></li>)}</ol>
          {campaign.leaderboard.some((row) => !row.verified) && <p className={styles.small}>* entered by the creator, not checked yet</p>}
        </div>}
      </section>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </main>
  </div>;
}
