"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import AuthForm from "@/components/AuthForm";
import type { Account } from "@/lib/auth";
import { readProofClaim, saveProofClaim } from "@/lib/proof-client";
import { PlatformIcon } from "@/lib/platform-icons";
import styles from "../onboard.module.css";

type Card = { id: string; claimToken?: string; handle: string; source: string; reelsCount: number; usualViews: number; bestViews: number; score: number; usualWorth: [number, number]; bestWorth: [number, number]; bestUrl: string; bestHook: string; engagementPerThousand: number | null };
type Pitch = { brand: string; message: string; followUp: string };
type Step = "handle" | "scanning" | "views" | "report" | "card" | "brand" | "account" | "pitch";
type ProofPlatform = "instagram" | "tiktok";
type ScanPost = { platform: "instagram" | "tiktok" | "youtube"; url: string; caption: string; views: number; score: number };
type Report = {
  handle: string; youtubeHandle?: string | null; tiktokHandle: string | null; tiktokFoundBy: "given" | "bio" | "same_handle" | null; followers: number | null;
  platforms: Array<{ platform: "instagram" | "tiktok" | "youtube"; handle: string; posts: number; usualViews: number; best: ScanPost | null; bestHook: string; breakouts: ScanPost[] }>;
  repost: Array<{ kind: "cross_post" | "recut"; from: ScanPost; to: "instagram" | "tiktok" | "youtube"; why: string; firstLine: string }>;
  niche: string[]; sponsors: Array<{ brand: string; paidPosts: number; creators: string[]; examples: string[] }>;
};
const platformName = (platform: string) => (platform === "tiktok" ? "TikTok" : platform === "youtube" ? "YouTube" : "Instagram");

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
  const [platform, setPlatform] = useState<ProofPlatform>("instagram");
  const [views, setViews] = useState(["", "", "", "", ""]);
  const [youtube, setYoutube] = useState("");
  const [tick, setTick] = useState(0);
  const [bestHook, setBestHook] = useState("");
  const [card, setCard] = useState<Card | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [brand, setBrand] = useState("");
  const [why, setWhy] = useState("");
  const [mode, setMode] = useState<"pitch" | "reply">("pitch");
  const [offer, setOffer] = useState("");
  const [pitch, setPitch] = useState<Pitch | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [board, setBoard] = useState<{ topEstimatedOwed: Array<{ handle: string; estimatedOwedPence: number }>; topBreakouts: Array<{ handle: string; score: number }> } | null>(null);
  const [openCampaigns, setOpenCampaigns] = useState<Array<{ id: string; business: string; area: string; ratePence: number; budgetLeftPence: number }>>([]);

  // Preserve the platform when arriving from the public TikTok scan.
  const [autoStart, setAutoStart] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const given = params.get("handle")?.replace(/^@/, "").trim();
    const timer = window.setTimeout(() => {
      setPlatform(params.get("platform") === "tiktok" ? "tiktok" : "instagram");
      if (given) { setHandle(given); setAutoStart(true); }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!autoStart || !handle) return;
    const timer = window.setTimeout(() => { setAutoStart(false); void makeCard(); }, 0);
    return () => window.clearTimeout(timer);
  }, [autoStart, handle]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void fetch("/api/auth/me").then((response) => response.ok ? response.json() as Promise<{ account?: Account | null }> : null).then((data: { account?: Account | null } | null) => setAccount(data?.account || null)).catch(() => {});
    void fetch("/api/creators/leaderboard").then((response) => response.ok ? response.json() as Promise<NonNullable<typeof board>> : null).then(setBoard).catch(() => {});
    void fetch("/api/campaigns").then((response) => response.ok ? response.json() as Promise<{ campaigns: typeof openCampaigns }> : null).then((data) => setOpenCampaigns(data?.campaigns || [])).catch(() => {});
  }, []);

  function go(next: Step) { setError(""); setStep(next); window.scrollTo({ top: 0, behavior: "smooth" }); }

  // While the agent works, show each thing it is doing, one after another.
  useEffect(() => {
    if (step !== "scanning") return;
    const timer = setInterval(() => setTick((value) => value + 1), 1400);
    return () => clearInterval(timer);
  }, [step]);

  async function makeCard(event?: FormEvent, typed?: string[], youtubeHandle?: string) {
    event?.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    try {
      if (!typed && platform === "instagram") {
        // The agent goes out first: finds the creator's accounts and reads their public posts.
        setTick(0); go("scanning");
        const scan = await postJson<{ result: Report; proof: Card | null }>("/api/agent/scan", { handle, ...(youtubeHandle ? { youtube: youtubeHandle } : {}) });
        if (scan.ok && scan.data.result) {
          setReport(scan.data.result);
          if (scan.data.proof) { saveProofClaim(scan.data.proof.id, scan.data.proof.claimToken); setCard(scan.data.proof); }
          go("report"); return;
        }
        if (youtubeHandle) { go("views"); setError(scan.data.error || "Couldn't read that YouTube. Type your views instead."); return; }
      }
      const { ok, data } = await postJson<Card>("/api/proof", { handle, platform, ...(typed ? { views: typed, bestHook } : {}) });
      if (data.needViews) { go("views"); if (typed) setError(data.error || ""); return; }
      if (ok) { saveProofClaim(data.id, data.claimToken); setCard(data); go("card"); return; }
      go(typed ? "views" : "handle"); setError(data.error || "Something went wrong. Try again.");
    } catch { go(typed ? "views" : "handle"); setError("Couldn't connect. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  async function writePitch(signedIn = account) {
    if (!card || busy) return;
    if (!signedIn) { go("account"); return; }
    setBusy(true); setError("");
    try {
      const { ok, data } = await postJson<Pitch>("/api/pitch", { proofId: card.id, claimToken: card.claimToken || readProofClaim(card.id), brand, why, mode, offer });
      if (ok) { setPitch(data); go("pitch"); }
      else if (data.error?.includes("account")) go("account");
      else setError(data.error || "Couldn't write the pitch. Try again.");
    } catch { setError("Couldn't connect. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  async function copy(text: string, label: string) {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(""), 2000); } catch { setCopied(""); }
  }

  const shareUrl = card ? `${typeof window === "undefined" ? "" : window.location.origin}/p/${card.id}` : "";
  const progress = { handle: 1, scanning: 1, views: 1, report: 2, card: 2, brand: 3, account: 3, pitch: 4 }[step];

  return <div className={styles.page}>
    <header className={styles.header}>
      <Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link>
      <span className={styles.progress} aria-label={`Step ${progress} of 4`}>{[1, 2, 3, 4].map((dot) => <i key={dot} data-on={dot <= progress} />)}</span>
    </header>

    <main className={styles.main}>
      {step === "handle" && <section className={styles.screen}>
        <h1>Get paid for what you <em>post.</em></h1>
        <p className={styles.lede}>Your best posts say more than follower count. Paste your @ to see the reach we can check and a starting rate to discuss with a relevant brand.</p>
        <div className={styles.toggle} role="group" aria-label="Your platform">
          <button type="button" aria-pressed={platform === "instagram"} onClick={() => setPlatform("instagram")}>Instagram</button>
          <button type="button" aria-pressed={platform === "tiktok"} onClick={() => setPlatform("tiktok")}>TikTok</button>
        </div>
        <form className={styles.field} onSubmit={(event) => void makeCard(event)}>
          <label htmlFor="handle">Your {platformName(platform)}</label>
          <div><span>@</span><input id="handle" value={handle} onChange={(event) => setHandle(event.target.value.replace(/^@/, ""))} placeholder="yourname" autoComplete="off" autoCapitalize="none" maxLength={40} required /><button disabled={busy || handle.trim().length < 2}>{busy ? "Checking public posts…" : "Scan me"}</button></div>
        </form>
        <p className={styles.small}>Free. Public data is used when available; otherwise we ask you to enter recent views. Nothing is posted to your account.</p>
        {board && (board.topEstimatedOwed.length > 0 || board.topBreakouts.length > 0) && <div className={styles.board}>
          {board.topEstimatedOwed.length > 0 && <><h2 className={styles.subhead}>Estimated value from verified campaign views</h2>
          <p className={styles.small}>These are estimates under business-submitted rates, not confirmed payments.</p>
          <ol>{board.topEstimatedOwed.slice(0, 5).map((row, index) => <li key={row.handle}><span>{index + 1}</span><strong>@{row.handle}</strong><em>estimated</em><b>£{(row.estimatedOwedPence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}</b></li>)}</ol></>}
          {board.topBreakouts.length > 0 && <><h2 className={styles.subhead}>Biggest public-reel breakouts this week</h2>
          <ol>{board.topBreakouts.slice(0, 5).map((row, index) => <li key={row.handle}><span>{index + 1}</span><strong>@{row.handle}</strong><em>best post vs usual</em><b>{row.score}×</b></li>)}</ol></>}
        </div>}
      </section>}

      {step === "scanning" && <section className={styles.screen} aria-live="polite">
        <h1>Scanning <em>@{handle}</em></h1>
        <p className={styles.lede}>Reading your public posts. Nothing is posted and no login is needed.</p>
        <ol className={styles.agentSteps}>{["Finding your accounts", "Reading your recent public posts", "Comparing each post to your usual views", "Picking posts you can reuse with no filming", "Looking for brands that pay creators like you"].map((line, index) => <li key={line} data-state={index < tick ? "done" : index === tick ? "now" : "next"}>{line}</li>)}</ol>
      </section>}

      {step === "views" && <section className={styles.screen}>
        <button className={styles.back} onClick={() => go("handle")}>Back</button>
        <h1>Let&apos;s find your <em>numbers.</em></h1>
        <p className={styles.lede}>We couldn&apos;t read those {platformName(platform)} posts automatically yet. Scan your YouTube, or type the views under your last 5 posts (12k and 1.2m work).</p>
        <form className={styles.field} onSubmit={(event) => { event.preventDefault(); void makeCard(undefined, undefined, youtube); }}>
          <label htmlFor="youtube">Got a YouTube channel? We can read it automatically.</label>
          <div><span>@</span><input id="youtube" value={youtube} onChange={(event) => setYoutube(event.target.value.replace(/^@/, ""))} placeholder="yourchannel" autoComplete="off" autoCapitalize="none" maxLength={60} /><button disabled={busy || youtube.trim().length < 3}>Scan it</button></div>
        </form>
        <p className={styles.small}>Or type your numbers below.</p>
        <form onSubmit={(event) => { event.preventDefault(); void makeCard(undefined, views.filter((value) => value.trim())); }}>
          <div className={styles.viewsGrid}>{views.map((value, index) => <input key={index} aria-label={`Views on post ${index + 1}`} inputMode="decimal" placeholder={["2.1k", "980", "1.4k", "12k", "1.1k"][index]} value={value} onChange={(event) => setViews(views.map((old, i) => i === index ? event.target.value : old))} />)}</div>
          <label className={styles.label} htmlFor="hook">What was your best one about? <small>optional</small></label>
          <input id="hook" className={styles.input} value={bestHook} maxLength={120} onChange={(event) => setBestHook(event.target.value)} placeholder="e.g. my 5am gym routine" />
          <button className={styles.primary} disabled={busy || views.filter((value) => value.trim()).length < 3}>{busy ? "Working it out…" : "Show my worth"}</button>
        </form>
      </section>}

      {step === "report" && report && <section className={styles.screen}>
        <h1>Here&apos;s what&apos;s <em>working.</em></h1>
        <p className={styles.lede}>Read just now from your public {report.platforms.map((item) => `${platformName(item.platform)} @${item.handle}`).join(", ")}{report.tiktokFoundBy === "bio" ? " (TikTok found in your bio)" : ""}.</p>
        <div className={styles.stats}>{report.platforms.map((item) => <div key={item.platform}><strong><PlatformIcon platform={item.platform} size={18} /> {item.best ? `${item.best.score}×` : "–"}</strong><span>best {platformName(item.platform)} post vs your usual {n(item.usualViews)} views</span></div>)}</div>

        {report.repost.length > 0 && <div className={styles.followUp}>
          <h2>Post these first. No filming.</h2>
          {report.repost.slice(0, 3).map((idea) => <div key={idea.from.url + idea.to} className={styles.idea}>
            <p><strong>{idea.kind === "cross_post" ? `Repost to ${platformName(idea.to)}` : `Re-cut on ${platformName(idea.to)}`}:</strong> &ldquo;{idea.firstLine || "your best post"}&rdquo;</p>
            <p className={styles.small}>{idea.why}</p>
            <p><a className={styles.textButton} href={idea.from.url} target="_blank" rel="noreferrer">Open the original</a> <button className={styles.textButton} onClick={() => void copy(idea.firstLine, idea.from.url)}>{copied === idea.from.url ? "Copied" : "Copy the first line"}</button></p>
          </div>)}
        </div>}

        {report.sponsors.length > 0 && <div className={styles.followUp}>
          <h2>Brands already paying creators like you</h2>
          <p className={styles.small}>From disclosed paid posts (#ad, paid partnership) in {report.niche.map((tag) => `#${tag}`).join(", ")} right now.</p>
          {report.sponsors.slice(0, 4).map((lead) => <p key={lead.brand}><strong>@{lead.brand}</strong> paid {lead.creators.length} creator{lead.creators.length === 1 ? "" : "s"} here <a className={styles.textButton} href={lead.examples[0]} target="_blank" rel="noreferrer">see one</a> <button className={styles.textButton} onClick={() => { setBrand(lead.brand); setMode("pitch"); go(card ? "brand" : "card"); }}>Pitch them</button></p>)}
        </div>}

        {card && <button className={styles.primary} onClick={() => go("card")}>See my proof card</button>}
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
            <div><dt>Starting rate to discuss</dt><dd>{money(card.usualWorth)}</dd></div>
            <div><dt>Range at your best post&apos;s reach</dt><dd>{money(card.bestWorth)}</dd></div>
          </dl>
          <p className={styles.fine}>{/_public$/.test(card.source) ? `From ${card.reelsCount} public ${card.source === "tiktok_public" ? "TikTok posts" : card.source === "youtube_public" ? "YouTube videos" : "Instagram reels"} on @${card.handle}; account ownership has not been verified.` : "From the views you typed; not independently verified."} The £5–15 per 1,000 views range is an ABG starting assumption, not a market benchmark or guaranteed rate. Agree your own price with each brand.</p>
        </article>
        <p className={styles.lede}>{card.score >= 3 ? `Your best post did ${card.score}× the sample median. Show that result when you propose a collaboration.` : "The posts checked have steady reach. Use this as a starting point when you propose a collaboration."}</p>
        <div className={styles.actions}>
          <button className={styles.primary} onClick={() => go("brand")}>Use this to get paid</button>
          <button className={styles.secondary} onClick={() => void copy(shareUrl, "card")}>{copied === "card" ? "Link copied" : "Share my card"}</button>
        </div>
        {openCampaigns.length > 0 && <div className={styles.followUp}>
          <h2>Business-submitted campaigns</h2>
          <p className={styles.small}>Businesses enter their own details and proposed budgets. ABG has not verified their identity or reserved funds.</p>
          {openCampaigns.slice(0, 5).map((campaign) => <p key={campaign.id}><a className={styles.textButton} href={`/c/${campaign.id}?proof=${card.id}`}>{campaign.business}, {campaign.area}</a>: proposed £{(campaign.ratePence / 100).toLocaleString("en-GB")} per 1,000 views, £{Math.floor(campaign.budgetLeftPence / 100).toLocaleString("en-GB")} estimated budget remaining</p>)}
        </div>}
      </section>}

      {step === "brand" && card && <section className={styles.screen}>
        <button className={styles.back} onClick={() => go("card")}>Back</button>
        <div className={styles.toggle} role="group" aria-label="What do you need">
          <button type="button" aria-pressed={mode === "pitch"} onClick={() => setMode("pitch")}>Pitch a relevant brand</button>
          <button type="button" aria-pressed={mode === "reply"} onClick={() => setMode("reply")}>A brand messaged me</button>
        </div>
        <h1>{mode === "pitch" ? "A brand to approach." : "Turn free stuff into paid."}</h1>
        <p className={styles.lede}>{mode === "pitch" ? "Brands care more about fit than follower count. Pick one relevant to your content, and say why if you have a genuine connection." : `If a brand offers free product, reply with your proof and a cash price for one ${card.source.startsWith("tiktok_") ? "TikTok video" : "reel"}.`}</p>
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
        <p className={styles.lede}>Edit anything that doesn&apos;t sound like you. Send it as a DM or to their partnerships email. A short, personal message beats a long one.</p>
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

    <footer className={styles.footer}><span>ABG · Automated brand growth. Made in Manchester.</span><a href="/growth">Growth strategy</a><a href="/monitor">Monitor your niche</a><a href="/waitlist">Early access</a><a href="/studio">Reel maker</a><a href="/local">Local business?</a></footer>
  </div>;
}
