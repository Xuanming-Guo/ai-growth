"use client";

import { useEffect, useState, type FormEvent } from "react";
import AuthForm from "@/components/AuthForm";
import type { Account } from "@/lib/auth";
import styles from "./onboard.module.css";

type Card = { id: string; handle: string; source: string; reelsCount: number; usualViews: number; bestViews: number; score: number; usualWorth: [number, number]; bestWorth: [number, number]; bestUrl: string; bestHook: string; engagementPerThousand: number | null };
type Pitch = { brand: string; message: string; followUp: string };
type Step = "handle" | "views" | "card" | "brand" | "account" | "pitch";

const n = (value: number) => value.toLocaleString("en-GB");
const money = ([low, high]: [number, number]) => `£${n(low)}–£${n(high)}`;

async function postJson<T>(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: T & { error?: string; needViews?: boolean } }> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: response.ok, status: response.status, data: await response.json().catch(() => ({})) as T & { error?: string; needViews?: boolean } };
}

/** The whole product in one guided flow: prove what your posts are worth, then pitch a brand with that proof. */
export default function Home() {
  const [step, setStep] = useState<Step>("handle");
  const [handle, setHandle] = useState("");
  const [views, setViews] = useState(["", "", "", "", ""]);
  const [bestHook, setBestHook] = useState("");
  const [card, setCard] = useState<Card | null>(null);
  const [brand, setBrand] = useState("");
  const [why, setWhy] = useState("");
  const [mode, setMode] = useState<"pitch" | "reply">("pitch");
  const [offer, setOffer] = useState("");
  const [pitch, setPitch] = useState<Pitch | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [board, setBoard] = useState<{ topEarners: Array<{ handle: string; earnedPence: number }>; topBreakouts: Array<{ handle: string; score: number }> } | null>(null);
  const [openCampaigns, setOpenCampaigns] = useState<Array<{ id: string; business: string; area: string; ratePence: number; budgetLeftPence: number }>>([]);

  useEffect(() => {
    void fetch("/api/auth/me").then((response) => response.ok ? response.json() as Promise<{ account?: Account | null }> : null).then((data: { account?: Account | null } | null) => setAccount(data?.account || null)).catch(() => {});
    void fetch("/api/creators/leaderboard").then((response) => response.ok ? response.json() as Promise<NonNullable<typeof board>> : null).then(setBoard).catch(() => {});
    void fetch("/api/campaigns").then((response) => response.ok ? response.json() as Promise<{ campaigns: typeof openCampaigns }> : null).then((data) => setOpenCampaigns(data?.campaigns || [])).catch(() => {});
  }, []);

  function go(next: Step) { setError(""); setStep(next); window.scrollTo({ top: 0, behavior: "smooth" }); }

  async function makeCard(event?: FormEvent, typed?: string[]) {
    event?.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    const { ok, data } = await postJson<Card>("/api/proof", { handle, ...(typed ? { views: typed, bestHook } : {}) });
    setBusy(false);
    if (data.needViews) { go("views"); if (typed) setError(data.error || ""); return; }
    if (ok) { setCard(data); go("card"); return; }
    setError(data.error || "Something went wrong. Try again.");
  }

  async function writePitch(signedIn = account) {
    if (!card || busy) return;
    if (!signedIn) { go("account"); return; }
    setBusy(true); setError("");
    const { ok, data } = await postJson<Pitch>("/api/pitch", { proofId: card.id, brand, why, mode, offer });
    setBusy(false);
    if (ok) { setPitch(data); go("pitch"); }
    else if (data.error?.includes("account")) go("account");
    else setError(data.error || "Couldn't write the pitch. Try again.");
  }

  async function copy(text: string, label: string) {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(""), 2000); } catch { setCopied(""); }
  }

  const shareUrl = card ? `${typeof window === "undefined" ? "" : window.location.origin}/p/${card.id}` : "";
  const progress = { handle: 1, views: 1, card: 2, brand: 3, account: 3, pitch: 4 }[step];

  return <div className={styles.page}>
    <header className={styles.header}>
      <a className={styles.brand} href="/">sendwise<span>.</span></a>
      <span className={styles.progress} aria-label={`Step ${progress} of 4`}>{[1, 2, 3, 4].map((dot) => <i key={dot} data-on={dot <= progress} />)}</span>
    </header>

    <main className={styles.main}>
      {step === "handle" && <section className={styles.screen}>
        <h1>Get paid for what you <em>post.</em></h1>
        <p className={styles.lede}>Brands judge small creators by follower count. Your best posts say more. Paste your @ and see what your posts are actually worth, then pitch a brand you already love.</p>
        <form className={styles.field} onSubmit={(event) => void makeCard(event)}>
          <label htmlFor="handle">Your Instagram</label>
          <div><span>@</span><input id="handle" value={handle} onChange={(event) => setHandle(event.target.value.replace(/^@/, ""))} placeholder="yourname" autoComplete="off" autoCapitalize="none" maxLength={40} required /><button disabled={busy || handle.trim().length < 2}>{busy ? "Checking…" : "See my worth"}</button></div>
        </form>
        <p className={styles.small}>Free. We only read public numbers. Nothing is posted to your account.</p>
        {board && (board.topEarners.length > 0 || board.topBreakouts.length > 0) && <div className={styles.board}>
          {board.topEarners.length > 0 && <><h2 className={styles.subhead}>Top earners this month</h2>
          <ol>{board.topEarners.slice(0, 5).map((row, index) => <li key={row.handle}><span>{index + 1}</span><strong>@{row.handle}</strong><em>from local campaigns</em><b>£{(row.earnedPence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}</b></li>)}</ol></>}
          {board.topBreakouts.length > 0 && <><h2 className={styles.subhead}>Biggest breakouts this week</h2>
          <ol>{board.topBreakouts.slice(0, 5).map((row, index) => <li key={row.handle}><span>{index + 1}</span><strong>@{row.handle}</strong><em>best post vs usual</em><b>{row.score}×</b></li>)}</ol></>}
        </div>}
      </section>}

      {step === "views" && <section className={styles.screen}>
        <button className={styles.back} onClick={() => go("handle")}>Back</button>
        <h1>Your last 5 posts.</h1>
        <p className={styles.lede}>Open your profile and type the view counts under your last 5 reels. 12k and 1.2m work.</p>
        <form onSubmit={(event) => { event.preventDefault(); void makeCard(undefined, views.filter((value) => value.trim())); }}>
          <div className={styles.viewsGrid}>{views.map((value, index) => <input key={index} aria-label={`Views on post ${index + 1}`} inputMode="decimal" placeholder={["2.1k", "980", "1.4k", "12k", "1.1k"][index]} value={value} onChange={(event) => setViews(views.map((old, i) => i === index ? event.target.value : old))} />)}</div>
          <label className={styles.label} htmlFor="hook">What was your best one about? <small>optional</small></label>
          <input id="hook" className={styles.input} value={bestHook} maxLength={120} onChange={(event) => setBestHook(event.target.value)} placeholder="e.g. my 5am gym routine" />
          <button className={styles.primary} disabled={busy || views.filter((value) => value.trim()).length < 3}>{busy ? "Working it out…" : "Show my worth"}</button>
        </form>
      </section>}

      {step === "card" && card && <section className={styles.screen}>
        <article className={styles.card} aria-label="Your proof card">
          <p className={styles.cardHandle}>@{card.handle}</p>
          <p className={styles.score}>{card.score}<span>×</span></p>
          <p className={styles.scoreLabel}>your best post vs your usual</p>
          <dl>
            <div><dt>Your usual</dt><dd>{n(card.usualViews)} views</dd></div>
            <div><dt>Your best</dt><dd>{n(card.bestViews)} views{card.bestHook ? ` · ${card.bestHook}` : ""}</dd></div>
            {card.engagementPerThousand !== null && <div><dt>Real engagement</dt><dd>{(card.engagementPerThousand / 10).toFixed(1)}% of viewers liked or commented</dd></div>}
            <div><dt>A fair price per post</dt><dd>{money(card.usualWorth)}</dd></div>
            <div><dt>What your best post&apos;s views were worth</dt><dd>{money(card.bestWorth)}</dd></div>
          </dl>
          <p className={styles.fine}>{card.source === "instagram_public" ? `From your last ${card.reelsCount} public reels.` : "From the views you typed."} Prices use the UK paid-social range of £5–15 per 1,000 views (<a href="https://www.awin.com/gb/sector-insights/uk-influencer-marketing-cost" target="_blank" rel="noreferrer">Awin</a>).</p>
        </article>
        <p className={styles.lede}>{card.score >= 3 ? `Your best post did ${card.score}× your usual. That's proof you can reach people a brand can't reach on its own, and it's what gets small creators paid.` : "Your posts are steady. Brands pay for steady reach too, and one breakout post will change this card."}</p>
        <div className={styles.actions}>
          <button className={styles.primary} onClick={() => go("brand")}>Use this to get paid</button>
          <button className={styles.secondary} onClick={() => void copy(shareUrl, "card")}>{copied === "card" ? "Link copied" : "Share my card"}</button>
        </div>
        {openCampaigns.length > 0 && <div className={styles.followUp}>
          <h2>Paid local campaigns</h2>
          {openCampaigns.slice(0, 5).map((campaign) => <p key={campaign.id}><a className={styles.textButton} href={`/c/${campaign.id}?proof=${card.id}`}>{campaign.business}, {campaign.area}</a>: £{(campaign.ratePence / 100).toLocaleString("en-GB")} per 1,000 views, £{Math.floor(campaign.budgetLeftPence / 100).toLocaleString("en-GB")} left</p>)}
        </div>}
      </section>}

      {step === "brand" && card && <section className={styles.screen}>
        <button className={styles.back} onClick={() => go("card")}>Back</button>
        <div className={styles.toggle} role="group" aria-label="What do you need">
          <button type="button" aria-pressed={mode === "pitch"} onClick={() => setMode("pitch")}>Pitch a brand I love</button>
          <button type="button" aria-pressed={mode === "reply"} onClick={() => setMode("reply")}>A brand messaged me</button>
        </div>
        <h1>{mode === "pitch" ? "A brand you already use." : "Turn free stuff into paid."}</h1>
        <p className={styles.lede}>{mode === "pitch" ? "Brands care more about fit than follower count. Pick one you actually buy, wear or eat, and say why in a few words." : "Most brands offer small creators free product. Reply with your proof and a fair cash price for one reel instead."}</p>
        <form onSubmit={(event) => { event.preventDefault(); void writePitch(); }}>
          <label className={styles.label} htmlFor="brand">Brand</label>
          <input id="brand" className={styles.input} value={brand} maxLength={60} onChange={(event) => setBrand(event.target.value)} placeholder="e.g. Gymshark, Gail's, Lush, a local café" required />
          {mode === "reply" && <><label className={styles.label} htmlFor="offer">What did they offer?</label>
          <input id="offer" className={styles.input} value={offer} maxLength={160} onChange={(event) => setOffer(event.target.value)} placeholder="e.g. a free hoodie for 2 posts and a story" /></>}
          <label className={styles.label} htmlFor="why">Why you like it <small>optional</small></label>
          <input id="why" className={styles.input} value={why} maxLength={200} onChange={(event) => setWhy(event.target.value)} placeholder="e.g. I train in their leggings every morning" />
          <button className={styles.primary} disabled={busy || brand.trim().length < 2}>{busy ? "Writing it…" : mode === "pitch" ? "Write my pitch" : "Write my reply"}</button>
        </form>
      </section>}

      {step === "account" && <section className={styles.screen}>
        <button className={styles.back} onClick={() => go("brand")}>Back</button>
        <h1>Save your card.</h1>
        <p className={styles.lede}>Create a free account so your card and pitches stay yours. Then we write the pitch.</p>
        <div className={styles.auth}><AuthForm onAuthenticated={(next) => { setAccount(next); void writePitch(next); }} /></div>
      </section>}

      {step === "pitch" && pitch && card && <section className={styles.screen}>
        <h1>{mode === "pitch" ? "Your pitch" : "Your reply"} to {pitch.brand}.</h1>
        <p className={styles.lede}>Edit anything that doesn&apos;t sound like you. Send it as a DM to their Instagram or to their partnerships email. A short, personal message beats a long one.</p>
        <textarea className={styles.message} rows={7} value={pitch.message} onChange={(event) => setPitch({ ...pitch, message: event.target.value })} aria-label="Your pitch" />
        <div className={styles.actions}>
          <button className={styles.primary} onClick={() => void copy(pitch.message, "pitch")}>{copied === "pitch" ? "Copied" : "Copy for DM"}</button>
          <a className={styles.secondary} href={`mailto:?subject=${encodeURIComponent(`Post idea from @${card.handle}`)}&body=${encodeURIComponent(pitch.message)}`}>Open in email</a>
        </div>
        <div className={styles.followUp}>
          <h2>In 4 days, if they haven&apos;t replied</h2>
          <p>{pitch.followUp}</p>
          <button className={styles.textButton} onClick={() => void copy(pitch.followUp, "follow")}>{copied === "follow" ? "Copied" : "Copy follow-up"}</button>
        </div>
        <div className={styles.next}>
          <button className={styles.secondary} onClick={() => { setBrand(""); setWhy(""); setPitch(null); go("brand"); }}>Pitch another brand</button>
          <a className={styles.textButton} href={`/growth?mode=grow&topic=${encodeURIComponent(card.bestHook || "")}`}>Get 3 posts to beat your {card.score}×</a>
        </div>
      </section>}

      {error && <p className={styles.error} role="alert">{error}</p>}
    </main>

    <footer className={styles.footer}><span>Sendwise. Made in Manchester.</span><a href="/local">Local business? Get paid local creators</a></footer>
  </div>;
}
