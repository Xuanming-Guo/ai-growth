"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import AuthForm from "@/components/AuthForm";
import type { Account } from "@/lib/auth";
import TikTokLog from "./TikTokLog";
import TikTokDiscoveries, { type Discovery } from "./TikTokDiscoveries";
import styles from "./monitor.module.css";

type Settings = {
  enabled: boolean;
  niche: string;
  area: string;
  platform: "instagram" | "youtube";
  instagramHandles: string[];
  youtubeChannels: string[];
  tiktokHandles: string[];
  lastCheckedAt: number | null;
  tiktokLastCheckedAt: number | null;
};
type Alert = { url: string; title: string; creator: string; platform: string; views: number; usualViews: number; score: number; postedAt: number | null; observedAt: number; source: string };
type Campaign = { id: string; business: string; area: string; brief: string; offer: string; ratePence: number; budgetLeftPence: number };
type Business = { name: string; website: string; reason: string; sourceUrl: string };
type Outreach = { id: string; business: string; website: string; draft: string; status: "draft" | "sent" | "replied"; createdAt: number };
type MonitorData = {
  settings: Settings | null;
  sources: { youtube: boolean; instagram: boolean; businessResearch: boolean };
  businessResearchStatus?: string;
  alerts: Alert[];
  discoveries: Discovery[];
  campaigns: Campaign[];
  businesses: Business[];
  outreach: Outreach[];
};

const defaults: Settings = { enabled: false, niche: "", area: "", platform: "instagram", instagramHandles: [], youtubeChannels: [], tiktokHandles: [], lastCheckedAt: null, tiktokLastCheckedAt: null };
const blank: MonitorData = { settings: null, sources: { youtube: false, instagram: false, businessResearch: false }, alerts: [], discoveries: [], campaigns: [], businesses: [], outreach: [] };
const number = (value: number) => value.toLocaleString("en-GB");
const when = (value: number | null) => value && Number.isFinite(value) ? new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Unknown";
const splitHandles = (value: string) => value.split(/[\s,]+/).map((handle) => handle.trim()).filter(Boolean);
const siteUrl = (value: string) => { try { const url = new URL(value); return url.protocol === "https:" ? url.href : null; } catch { return null; } };

async function request<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, { method, cache: "no-store", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
  return data;
}

export default function MonitorPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [data, setData] = useState<MonitorData>(blank);
  const [settings, setSettings] = useState<Settings>(defaults);
  const [instagramText, setInstagramText] = useState("");
  const [youtubeText, setYoutubeText] = useState("");
  const [tiktokText, setTiktokText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const checkedOnVisit = useRef(false);

  async function load() {
    const result = await request<MonitorData>("/api/monitor");
    setData(result);
    const params = new URLSearchParams(window.location.search);
    setSettings(result.settings || { ...defaults, niche: (params.get("topic") || "").slice(0, 80), area: "Manchester", platform: params.get("platform") === "youtube" ? "youtube" : "instagram" });
    setInstagramText((result.settings?.instagramHandles || []).join(", "));
    setYoutubeText((result.settings?.youtubeChannels || []).join(", "));
    setTiktokText((result.settings?.tiktokHandles || []).map((handle) => `@${handle}`).join(", "));
    setLoaded(true);
  }

  useEffect(() => {
    void request<{ account: Account | null }>("/api/auth/me")
      .then(async ({ account: current }) => { setAccount(current); if (current) await load(); })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load monitoring."))
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    if (!loaded || !data.settings?.enabled || checkedOnVisit.current) return;
    if (data.settings.lastCheckedAt && Date.now() - data.settings.lastCheckedAt < 15 * 60_000) return;
    checkedOnVisit.current = true;
    void request("/api/monitor/refresh", "POST", {})
      .then(() => request<MonitorData>("/api/monitor"))
      .then(setData)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not check monitoring."));
  }, [loaded, data.settings?.enabled, data.settings?.lastCheckedAt]);

  async function act(label: string, task: () => Promise<unknown>, message: string) {
    if (busy) return;
    setBusy(label); setError(""); setNotice("");
    try { await task(); await load(); setNotice(message); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not complete this action."); }
    finally { setBusy(""); }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const instagramHandles = splitHandles(instagramText);
    const youtubeChannels = splitHandles(youtubeText);
    const tiktokHandles = splitHandles(tiktokText);
    if (instagramHandles.length > 5 || youtubeChannels.length > 5 || tiktokHandles.length > 5) { setError("Add at most five accounts for each platform."); return; }
    void act("save", () => request("/api/monitor", "PUT", { enabled: settings.enabled, niche: settings.niche, area: settings.area, platform: settings.platform, instagramHandles, youtubeChannels, tiktokHandles }), settings.enabled ? "Monitoring preferences saved. TikTok profiles are checked by a scheduled job; other sources can be checked now." : "Monitoring is off. Your preferences were saved.");
  }

  async function copy(draft: string) {
    try { await navigator.clipboard.writeText(draft); setNotice("Draft copied. Review and send it yourself when ready."); }
    catch { setError("Copy failed on this browser. Select the draft text to copy it."); }
  }

  return <div className={styles.page}>
    <header className={styles.header}>
      <a className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></a>
      <nav aria-label="Main navigation"><a href="/growth">Strategy</a><a href="/">Proof cards</a></nav>
    </header>
    <main className={styles.main}>
      <div className={styles.hero}>
        <p className={styles.eyebrow}>THE SIGNAL DESK</p>
        <h1>Watch the niche.<br /><em>Make your move.</em></h1>
        <p>See public posts gaining traction, find businesses nearby, and prepare outreach you control. Set your niche once, then check for new signals.</p>
      </div>

      {!authReady && <p className={styles.loading} role="status">Loading your account…</p>}
      {authReady && !account && <section className={styles.authPanel}><p className={styles.eyebrow}>YOUR PRIVATE WORKSPACE</p><h2>Save your watchlist.</h2><p>Sign in to keep your niche, leads and outreach drafts together.</p><AuthForm onAuthenticated={(next) => { setAccount(next); setError(""); void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load monitoring.")); }} /></section>}
      {authReady && account && <>
        <section className={styles.settingsPanel} aria-labelledby="monitor-settings-title">
          <div className={styles.settingsTop}><div><p className={styles.eyebrow}>01 · SET YOUR WATCHLIST</p><h2 id="monitor-settings-title">Make the signal yours.</h2><p>Monitoring uses public information. It does not connect to or post from your social account.</p></div><span className={data.settings?.enabled ? styles.onBadge : styles.offBadge}>{data.settings?.enabled ? "On" : "Off"}</span></div>
          <form onSubmit={save}>
            <label className={styles.switchRow} htmlFor="monitor-enabled"><span><strong>Monitoring</strong><small>{settings.enabled ? "Public posts and business leads are shown below." : "Turn on to check for new public signals."}</small></span><input id="monitor-enabled" type="checkbox" checked={settings.enabled} onChange={(event) => setSettings({ ...settings, enabled: event.target.checked })} /></label>
            <div className={styles.formGrid}>
              <label>Your niche<input required maxLength={40} value={settings.niche} onChange={(event) => setSettings({ ...settings, niche: event.target.value })} placeholder="e.g. beginner gym routines" /></label>
              <label>Your area<input required maxLength={80} value={settings.area} onChange={(event) => setSettings({ ...settings, area: event.target.value })} placeholder="e.g. Manchester" /></label>
              <label>Main platform<select value={settings.platform} onChange={(event) => setSettings({ ...settings, platform: event.target.value as Settings["platform"] })}><option value="instagram">Instagram</option><option value="youtube">YouTube</option></select></label>
            </div>
            <details className={styles.watchAccounts}><summary>Follow specific creators <span>optional</span></summary><div className={styles.formGrid}><label>Instagram handles <small>up to five · separate with commas</small><textarea rows={2} maxLength={400} value={instagramText} onChange={(event) => setInstagramText(event.target.value)} placeholder="@creator1, @creator2" /></label><label>YouTube channels <small>up to five · separate with commas</small><textarea rows={2} maxLength={400} value={youtubeText} onChange={(event) => setYoutubeText(event.target.value)} placeholder="@channel1, @channel2" /></label></div></details>
            <div className={styles.formGrid}><label>TikTok profiles to scan <small>optional; up to five public handles, separated with commas</small><textarea rows={2} maxLength={400} value={tiktokText} onChange={(event) => setTiktokText(event.target.value)} placeholder="@creator1, @creator2" /></label></div><p className={styles.watchHint}>A GitHub Actions job checks saved TikTok profiles about hourly. Counts and posting times come from yt-dlp and can be incomplete.</p>
            <div className={styles.formBottom}><button className={styles.primary} disabled={Boolean(busy)}>{busy === "save" ? "Saving…" : "Save preferences"}</button><span>Nothing is sent to creators or brands automatically.</span></div>
          </form>
        </section>

        {error && <p className={styles.error} role="alert">{error}</p>}
        {notice && <p className={styles.notice} role="status">{notice}</p>}

        {loaded && data.settings?.enabled && <>
          <div className={styles.actionRow}><div><p className={styles.eyebrow}>02 · CURRENT SIGNALS</p><h2>What is happening now.</h2><p>Last checked {when(data.settings?.lastCheckedAt || null)}. Results depend on connected public sources and may be incomplete.</p></div><button className={styles.secondary} disabled={Boolean(busy)} onClick={() => void act("refresh", () => request("/api/monitor/refresh", "POST", {}), "Public signals checked. New results, if available, appear below.")}>{busy === "refresh" ? "Checking…" : "Check now ↗"}</button></div>
          <div className={styles.sourceStrip}><span><i data-on={data.sources.youtube} />YouTube {data.sources.youtube ? "available" : "unavailable"}</span><span><i data-on={data.sources.instagram} />Instagram {data.sources.instagram ? "available" : "unavailable"}</span><span><i data-on={data.sources.businessResearch} />Business research {data.sources.businessResearch ? "available" : "unavailable"}</span></div>

          {data.settings.tiktokHandles.length > 0 && <TikTokDiscoveries discoveries={data.discoveries} lastCheckedAt={data.settings.tiktokLastCheckedAt} />}
          <TikTokLog />

          <section className={styles.section} aria-labelledby="signals-title"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>POSTS TO STUDY</p><h3 id="signals-title">Breakouts in your orbit<span className={styles.count}>{data.alerts.length}</span></h3></div><p>Views compared with each creator’s usual, where available.</p></div>
            {data.alerts.length ? <div className={styles.alertList}>{data.alerts.map((item) => <article className={styles.alertCard} key={`${item.platform}-${item.url}`}><div className={styles.alertMain}><p className={styles.meta}>{item.platform} · {item.creator}</p><h4><a href={item.url} target="_blank" rel="noopener noreferrer">{item.title || "Open public post"} ↗</a></h4><p className={styles.meta}>Posted {when(item.postedAt)} · Seen {when(item.observedAt)}</p><p className={styles.sourceNote}>Source: {item.source}</p></div><div className={styles.scoreBlock}><strong>{Number.isFinite(item.score) && item.usualViews > 0 ? `${item.score.toFixed(1)}×` : "—"}</strong><span>vs usual</span><small>{number(item.views)} views{item.usualViews > 0 ? ` · usual ${number(item.usualViews)}` : ""}</small></div></article>)}</div> : <div className={styles.empty}><strong>No matching public breakouts yet.</strong><p>Check now after saving your watchlist. We only show measured posts when a source returns them.</p></div>}
          </section>

          <section className={styles.section} aria-labelledby="businesses-title"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>LOCAL OPPORTUNITIES</p><h3 id="businesses-title">Businesses worth a look<span className={styles.count}>{data.businesses.length}</span></h3></div><p>Research leads for your niche and area. Verify fit before reaching out.</p></div>
            {data.businesses.length ? <div className={styles.leadGrid}>{data.businesses.map((lead, index) => <article className={styles.leadCard} key={`${lead.website}-${index}`}><p className={styles.meta}>RESEARCH LEAD · {settings.area}</p><h4>{lead.name}</h4><p>{lead.reason}</p><div className={styles.cardLinks}>{siteUrl(lead.website) && <a href={siteUrl(lead.website)!} target="_blank" rel="noopener noreferrer">Visit website ↗</a>}{siteUrl(lead.sourceUrl) && <a href={siteUrl(lead.sourceUrl)!} target="_blank" rel="noopener noreferrer">Research source ↗</a>}</div><button className={styles.secondary} disabled={Boolean(busy)} onClick={() => void act(`draft-${index}`, () => request("/api/monitor/outreach", "POST", { business: lead.name, website: lead.website }), "Outreach draft created. Review it before sending.")}>{busy === `draft-${index}` ? "Drafting…" : "Draft an introduction"}</button></article>)}</div> : <div className={styles.empty}><strong>No business leads yet.</strong><p>{data.businessResearchStatus || (data.sources.businessResearch ? "Check now to research businesses in your area." : "Business research is not connected right now.")}</p></div>}
          </section>

          <section className={styles.section} aria-labelledby="campaigns-title"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>OPEN CAMPAIGNS</p><h3 id="campaigns-title">Brands already looking<span className={styles.count}>{data.campaigns.length}</span></h3></div><p>Business-submitted opportunities. A listed rate is an offer, not a payment.</p></div>{data.campaigns.length ? <div className={styles.leadGrid}>{data.campaigns.map((campaign) => <article className={styles.leadCard} key={campaign.id}><p className={styles.meta}>{campaign.area || "Remote"} · open campaign</p><h4>{campaign.business}</h4><p>{campaign.brief || campaign.offer}</p><p className={styles.rate}>{campaign.ratePence > 0 ? `£${(campaign.ratePence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })} listed rate` : "Ask for terms"}</p><a className={styles.cardCta} href={`/c/${encodeURIComponent(campaign.id)}`}>View campaign ↗</a></article>)}</div> : <div className={styles.empty}><strong>No matching open campaigns.</strong><p>Explore local leads above while businesses join ABG.</p></div>}</section>

          <section className={styles.section} aria-labelledby="outreach-title"><div className={styles.sectionHeading}><div><p className={styles.eyebrow}>YOUR OUTREACH</p><h3 id="outreach-title">Conversations you start<span className={styles.count}>{data.outreach.length}</span></h3></div><p>ABG drafts the message. You choose whether and where to send it.</p></div>{data.outreach.length ? <div className={styles.draftList}>{data.outreach.map((item) => <article className={styles.draftCard} key={item.id}><div className={styles.draftTop}><h4>{item.business}</h4><span>{item.status === "draft" ? "Draft" : `${item.status} · self-reported`}</span></div><p className={styles.meta}>Created {when(item.createdAt)}{siteUrl(item.website) ? <> · <a href={siteUrl(item.website)!} target="_blank" rel="noopener noreferrer">Website ↗</a></> : null}</p><textarea aria-label={`Outreach draft for ${item.business}`} readOnly rows={6} value={item.draft} /><div className={styles.draftActions}><button className={styles.secondary} type="button" onClick={() => void copy(item.draft)}>Copy draft</button><a className={styles.secondary} href={`mailto:?subject=${encodeURIComponent(`Partnership idea for ${item.business}`)}&body=${encodeURIComponent(item.draft)}`}>Open email draft</a>{item.status === "draft" && <button className={styles.textAction} disabled={Boolean(busy)} onClick={() => void act(`sent-${item.id}`, () => request("/api/monitor/outreach", "PATCH", { id: item.id, status: "sent" }), "Marked sent. This is your own record, not delivery verification.")}>Mark sent</button>}{item.status === "sent" && <button className={styles.textAction} disabled={Boolean(busy)} onClick={() => void act(`replied-${item.id}`, () => request("/api/monitor/outreach", "PATCH", { id: item.id, status: "replied" }), "Marked replied as your own record.")}>Mark replied</button>}</div></article>)}</div> : <div className={styles.empty}><strong>No drafts yet.</strong><p>Start with a researched business above. You can edit the message in your email app before sending.</p></div>}</section>
        </>}
        {loaded && !data.settings?.enabled && <div className={styles.offState}><strong>Monitoring is off.</strong><p>Turn it on above and save your watchlist to see public signals and local leads here. Nothing will be checked until you opt in.</p></div>}
      </>}
    </main>
    <footer className={styles.footer}><span>ABG · made in Manchester</span><a href="/growth">Back to strategy ↗</a></footer>
  </div>;
}
