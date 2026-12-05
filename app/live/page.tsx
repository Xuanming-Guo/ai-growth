"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";
import "../social-pages.css";

const eventFrom = "2026-12-05T09:45:00Z";
const eventTo = "2026-12-05T21:00:00Z";
type Period = "recent" | "event" | "all";
const periodLabels: Record<Period, string> = {
  recent: "Last 24 hours",
  event: "5 December 2026, 09:45–21:00 UK time",
  all: "All activity",
};

function timeWindow(period: Period) {
  const now = Date.now();
  if (period === "event") return { from: Date.parse(eventFrom), to: Date.parse(eventTo), query: `?from=${encodeURIComponent(eventFrom)}&to=${encodeURIComponent(eventTo)}` };
  if (period === "all") return { from: 0, to: now + 1, query: "" };
  const from = now - 86_400_000, to = now + 1;
  return { from, to, query: `?from=${encodeURIComponent(new Date(from).toISOString())}&to=${encodeURIComponent(new Date(to).toISOString())}` };
}
type Traction = {
  newMonitoringAccounts: number;
  monitoringAccountsChecked: number;
  publicBreakoutPosts: number;
  outreachDrafts: number;
  selfReportedBrandReplies: number;
  waitlistEmails: number;
  strategiesCreated: number;
  strategyCreators: number;
  strategyPublishedLinks: number;
  strategyPublishers: number;
  creatorsWhoPublishedABrief: number;
  strategyResultReadings: number;
  creatorsRecordingResults: number;
  strategyVideoReviews: number;
  creatorsReviewingVideo: number;
  creatorsReturningToAct: number;
  planMakers: number;
  plansCreated: number;
  exportMakers: number;
  exportsCompleted: number;
  accountsCreated: number;
  savedReels: number;
  awaitingLinks: number;
  distinctEnteredEmails: number;
  linkedReels: number;
  distinctLinkedEmails: number;
  referredSaves: number;
  instagramVerifiedLinks: number;
};
type LinkedReel = {
  id: string;
  name: string;
  title: string;
  publishedAt: number;
  viewCount: number | null;
  metricSource: string;
};

export default function LiveProgress() {
  const [traction, setTraction] = useState<Traction | null>(null);
  const [reels, setReels] = useState<LinkedReel[]>([]);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshNow, setRefreshNow] = useState(0);
  const [period, setPeriod] = useState<Period>("recent");

  function choosePeriod(next: Period) {
    if (next === period) return;
    setTraction(null); setReels([]); setCheckedAt(null); setLoading(true); setError("");
    setPeriod(next);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      if (document.visibilityState !== "visible") return;
      try {
        const range = timeWindow(period);
        const [tractionResponse, reelsResponse] = await Promise.all([
          fetch(`/api/traction${range.query}`, { signal: controller.signal, cache: "no-store" }),
          fetch("/api/leaderboard?sort=latest", { signal: controller.signal, cache: "no-store" }),
        ]);
        if (!tractionResponse.ok || !reelsResponse.ok) throw new Error("Could not load live progress. Try Refresh.");
        const [nextTraction, latest] = await Promise.all([
          tractionResponse.json() as Promise<Traction>,
          reelsResponse.json() as Promise<{ reels: LinkedReel[] }>,
        ]);
        if (controller.signal.aborted) return;
        setTraction(nextTraction);
        setReels((latest.reels || []).filter((reel) => reel.publishedAt >= range.from && reel.publishedAt < range.to).slice(0, 10));
        setCheckedAt(Date.now());
        setError("");
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load live progress.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [refreshNow, period]);

  return <div className="studio-shell abg-social-board abg-live">
    <header className="studio-header"><div><a className="studio-logo" href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></a><nav><a href="/leaderboard">Leaderboard</a></nav></div></header>
    <main className="studio-main"><section className="studio-live">
      <a className="studio-back" href="/growth"><ArrowLeft size={16} /> Back to strategy</a>
      <div className="studio-eyebrow">LIVE ACTIVITY · THE NUMBERS HAVE FOOTNOTES</div>
      <h1>What actually happened<span className="abg-title-dot">.</span></h1>
      <p className="studio-lead">Track saved strategies, creator actions, video reviews, and published links. Refreshes every 30 seconds while this page is open.</p>
      <div className="studio-board-controls">
        <button type="button" className={period === "recent" ? "active" : ""} aria-pressed={period === "recent"} onClick={() => choosePeriod("recent")}>Last 24 hours</button>
        <button type="button" className={period === "event" ? "active" : ""} aria-pressed={period === "event"} onClick={() => choosePeriod("event")}>Event day</button>
        <button type="button" className={period === "all" ? "active" : ""} aria-pressed={period === "all"} onClick={() => choosePeriod("all")}>All time</button>
        <button type="button" className="studio-board-refresh" onClick={() => setRefreshNow((count) => count + 1)}><RefreshCw size={15} /> Refresh</button>
      </div>
      <p className="studio-live-window">{periodLabels[period]}{checkedAt ? ` · Checked ${new Date(checkedAt).toLocaleTimeString()}` : ""}</p>
      {error && <p role="alert" className="studio-error">{error}</p>}
      {loading && !traction ? <p role="status">Loading progress…</p> : <>
        <h2>Strategy activity</h2>
        <div className="studio-live-counts">
          <div><strong>{traction?.strategyCreators ?? "—"}</strong><span>Accounts that finished a strategy</span></div>
          <div><strong>{traction?.creatorsWhoPublishedABrief ?? "—"}</strong><span>Creators who linked a post from a brief</span></div>
          <div><strong>{traction?.strategyPublishedLinks ?? "—"}</strong><span>Published links added to strategies</span></div>
          <div><strong>{traction?.creatorsRecordingResults ?? "—"}</strong><span>Creators who recorded results</span></div>
          <div><strong>{traction?.creatorsReviewingVideo ?? "—"}</strong><span>Creators who reviewed a video</span></div>
          <div><strong>{traction?.creatorsReturningToAct ?? "—"}</strong><span>Creators who acted again after six hours</span></div>
        </div>
        <p className="studio-footnote">These are signed-in accounts, not verified people. Post links and brief associations are creator submitted. Manual results are self-reported. A return here means a new recorded action after six hours, not a passive page view.</p>
        <h2>Monitoring and brand outreach</h2>
        <div className="studio-live-counts">
          <div><strong>{traction?.newMonitoringAccounts ?? "—"}</strong><span>New accounts with monitoring on</span></div>
          <div><strong>{traction?.monitoringAccountsChecked ?? "—"}</strong><span>Accounts that checked signals</span></div>
          <div><strong>{traction?.publicBreakoutPosts ?? "—"}</strong><span>Distinct breakout posts observed</span></div>
          <div><strong>{traction?.outreachDrafts ?? "—"}</strong><span>Outreach drafts created</span></div>
          <div><strong>{traction?.selfReportedBrandReplies ?? "—"}</strong><span>Replies reported by creators</span></div>
        </div>
        <p className="studio-footnote">Monitoring is opt-in. Public posts are data points, not ABG users. Drafts do not prove outreach happened; reported replies are unverified and are not paid deals.</p>
        <h2>Waitlist and Reel tool</h2>
        <div className="studio-live-counts">
          <div><strong>{traction?.waitlistEmails ?? "—"}</strong><span>Distinct waitlist emails</span></div>
          <div><strong>{traction?.planMakers ?? "—"}</strong><span>Browser sessions that made a plan</span></div>
          <div><strong>{traction?.exportMakers ?? "—"}</strong><span>Browser sessions that exported a Reel</span></div>
          <div><strong>{traction?.accountsCreated ?? "—"}</strong><span>Email accounts created</span></div>
          <div><strong>{traction?.savedReels ?? "—"}</strong><span>Finished Reels saved</span></div>
          <div><strong>{traction?.awaitingLinks ?? "—"}</strong><span>Saved Reels awaiting a link</span></div>
          <div><strong>{traction?.linkedReels ?? "—"}</strong><span>Instagram links submitted</span></div>
        </div>
        <p className="studio-footnote">Waitlist emails are self-entered leads, counted separately from product users, and are not verified. Plans and exports can be repeated; browser sessions are not verified people. Accounts use self-entered, unverified emails. An export is a playable file made in a browser, not proof of download or Instagram posting. Awaiting a link means it has not been added here, not that the creator has not posted. Saved Reels and links are separate activity counts; links and manually entered views are creator submitted.</p>
        <h2>Newest Instagram links</h2>
        {reels.length ? <ol className="studio-live-links">{reels.map((reel) => <li key={reel.id}>
          <div><strong>{reel.title}</strong><span>Made by {reel.name} · Linked {new Date(reel.publishedAt).toLocaleString()}</span><small>{reel.viewCount === null ? "Views pending" : `${reel.viewCount.toLocaleString()} views · ${reel.metricSource === "meta" ? "Instagram verified" : "creator reported"}`}</small></div>
          <a href={`/reel/${reel.id}`}>Open Reel <ArrowUpRight size={15} /></a>
        </li>)}</ol> : <p className="studio-muted">No Instagram links in this window yet.</p>}
        <p className="studio-footnote">Only public Reel details appear here. Compare these counts with your own outreach notes before presenting traction to judges.</p>
      </>}
    </section></main><footer className="studio-footer">ABG · Made in Manchester</footer>
  </div>;
}
