"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";
import type { Storyboard } from "@/lib/storyboard";

type Analysis = { observation: string; hypothesis: string; nextTest: string };
type Insights = { views: number; reach: number | null; likes: number | null; shares: number | null; saved: number | null; skipRate?: number | null };
type MetricSnapshot = { source: "creator_reported" | "meta"; views: number; shares: number | null; observedAt: number };
type Reel = {
  id: string; name: string; title: string;
  caption?: string;
  storyboard: Pick<Storyboard, "hook" | "shots">; instagramUrl: string | null;
  reportedViews: number | null; reportedShares: number | null; verifiedViews: number | null; viewCount: number | null;
  metricSource: string; metricUpdatedAt: number | null; metaSyncedAt: number | null; metaInsights: Insights | null;
  analysis: Analysis | null; owner: boolean; history: MetricSnapshot[]; referralSaves: number;
  hasThumbnail: boolean;
  parent: { id: string; title: string; viewCount: number | null; metricSource: string; metricUpdatedAt: number | null } | null;
};
type InstagramStatus = { configured: boolean; connected: boolean; username?: string | null };

export default function ReelPage() {
  const { id } = useParams<{ id: string }>();
  const [reel, setReel] = useState<Reel | null>(null);
  const [instagram, setInstagram] = useState<InstagramStatus>({ configured: false, connected: false });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const [trackingStatus, setTrackingStatus] = useState("");
  const [captionStatus, setCaptionStatus] = useState("");
  const [privateTrackingUrl, setPrivateTrackingUrl] = useState("");
  const [views, setViews] = useState("");
  const [shares, setShares] = useState("");
  const [url, setUrl] = useState("");

  async function reload(): Promise<Reel | null> {
    const response = await fetch(`/api/reels/${id}`);
    const data = await response.json() as { reel?: Reel; error?: string };
    if (!response.ok || !data.reel) { setError(data.error || "Reel not found."); return null; }
    if (data.reel.owner) {
      // The public Reel response omits the caption. Retrieve it only through
      // the existing owner-only endpoint after a private link has been claimed.
      const privateResponse = await fetch(`/api/projects/${id}`, { cache: "no-store" }).catch(() => null);
      if (privateResponse?.ok) {
        const privateData = await privateResponse.json().catch(() => null) as { project?: { caption?: unknown } } | null;
        if (typeof privateData?.project?.caption === "string") data.reel.caption = privateData.project.caption;
      }
    }
    setReel(data.reel);
    setViews(data.reel.reportedViews?.toString() || "");
    setShares(data.reel.reportedShares?.toString() || "");
    setUrl(data.reel.instagramUrl || "");
    return data.reel;
  }

  async function loadInstagram(): Promise<InstagramStatus> {
    const response = await fetch("/api/instagram/status");
    const data = await response.json() as InstagramStatus;
    setInstagram(data);
    return data;
  }

  async function syncMetrics(): Promise<void> {
    setSyncing(true); setError("");
    try {
      const response = await fetch(`/api/projects/${id}/sync`, { method: "POST" });
      const data = await response.json() as { status?: string; error?: string };
      if (!response.ok) throw new Error(data.error || "Could not sync Instagram views.");
      setNotice(data.status === "pending" ? "Instagram has not returned views for this Reel yet. Try again later." : "Instagram insights updated.");
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not sync Instagram views."); }
    finally { setSyncing(false); }
  }

  useEffect(() => {
    let mounted = true;
    const params = new URLSearchParams(window.location.search);
    const result = params.get("instagram");
    if (result === "denied") setNotice("Instagram connection was cancelled.");
    if (result === "failed") setNotice("Instagram could not be connected. Check your account and try again.");
    if (result === "connected" || result === "verified") setNotice("Instagram account connected.");
    const token = new URLSearchParams(window.location.hash.slice(1)).get("manage");
    (async () => {
      if (token) {
        const response = await fetch(`/api/projects/${id}/claim`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
        if (response.ok) window.history.replaceState(null, "", window.location.pathname + window.location.search);
        else setNotice("This private tracking link could not be opened. Ask for a new link from the browser where the Reel was saved.");
      }
      const [project, status] = await Promise.all([reload(), loadInstagram()]);
      if (mounted && project?.owner && project.instagramUrl && status.connected) void syncMetrics();
    })().catch(() => { if (mounted) setError("Could not load this Reel."); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [id]);

  async function update(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch(`/api/projects/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ instagramUrl: url, reportedViews: views.trim() ? Number(views) : null, reportedShares: shares.trim() ? Number(shares) : null }) });
      const data = await response.json().catch(() => ({})) as { error?: string; analysisNeedsRefresh?: boolean };
      if (!response.ok) throw new Error(data.error || "Could not update Reel.");
      await reload();
      setNotice("Published Reel updated.");
      if (instagram.connected) await syncMetrics();
      if (data.analysisNeedsRefresh) {
        setNotice("Published Reel updated. Analysing results…");
        try {
          const analysisResponse = await fetch(`/api/projects/${id}/analyze`, { method: "POST" });
          if (!analysisResponse.ok) throw new Error("Analysis request failed.");
          await reload();
          setNotice("Published Reel and outcome analysis updated.");
        } catch { setNotice("Published Reel updated. Use Refresh outcome analysis to try again."); }
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update Reel."); }
    finally { setBusy(false); }
  }

  async function analyse() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/projects/${id}/analyze`, { method: "POST" });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not analyse Reel.");
      await reload();
      setNotice("Outcome analysis updated.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not analyse Reel."); }
    finally { setBusy(false); }
  }

  async function deleteReel() {
    if (!window.confirm("Delete this Reel from ABG? Its saved video, results, and gallery entry will be removed. Your Instagram post will stay live.")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/projects/${id}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Could not delete this Reel.");
      window.location.assign("/studio");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete this Reel."); setBusy(false); }
  }

  async function disconnectInstagram() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/instagram/status", { method: "DELETE" });
      if (!response.ok) throw new Error("Could not disconnect Instagram.");
      setInstagram({ configured: true, connected: false });
      setNotice("Instagram disconnected. Previously verified results remain on your Reel.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not disconnect Instagram."); }
    finally { setBusy(false); }
  }

  async function sharePage() {
    const pageUrl = `${window.location.origin}/reel/${id}`;
    setShareStatus("");
    try {
      if (navigator.share) {
        await navigator.share({ title: reel?.title || "ABG Reel", url: pageUrl });
        return;
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(pageUrl);
      setShareStatus("Page link copied. Send it to a friend.");
    } catch { setShareStatus("Could not share the page. Copy its address from your browser."); }
  }

  async function createTrackingLink() {
    setBusy(true); setError(""); setTrackingStatus("");
    try {
      const response = await fetch(`/api/projects/${id}/access-link`, { method: "POST" });
      const data = await response.json() as { trackingUrl?: string; error?: string };
      if (!response.ok || !data.trackingUrl) throw new Error(data.error || "Could not create a private link.");
      setPrivateTrackingUrl(data.trackingUrl);
      setTrackingStatus("Private link ready. Save it before leaving this page.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create a private link."); }
    finally { setBusy(false); }
  }

  async function shareTrackingLink() {
    if (!privateTrackingUrl) return;
    setTrackingStatus("");
    try {
      if (navigator.share) {
        try {
          await navigator.share({ title: "Your private ABG tracking link", url: privateTrackingUrl });
          setTrackingStatus("Private link shared. Open it later to update this Reel.");
          return;
        } catch (cause) { if (cause instanceof DOMException && cause.name === "AbortError") return; }
      }
      await navigator.clipboard.writeText(privateTrackingUrl);
      setTrackingStatus("Private link copied. Save it in Notes or a message to yourself.");
    } catch { setTrackingStatus("Select and copy the private link shown below."); }
  }

  async function copyCaption() {
    if (!reel?.caption) return;
    try { await navigator.clipboard.writeText(reel.caption); setCaptionStatus("Caption copied."); }
    catch { setCaptionStatus("Select and copy the caption above."); }
  }

  return <div className="studio-shell">
    <header className="studio-header"><div><a className="studio-logo" href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></a><nav><a href="/studio?account=1">My Reels</a><a href="/leaderboard">Leaderboard</a></nav></div></header>
    <main className="studio-main"><section className="studio-reel-page">
      <a className="studio-back" href="/leaderboard"><ArrowLeft size={16} /> Creator gallery</a>
      {loading ? <p>Loading Reel...</p> : error && !reel ? <p role="alert">{error}</p> : reel && <>
        <div className="studio-eyebrow">{reel.instagramUrl ? "PUBLISHED REEL" : "READY TO PUBLISH"}</div>
        <h1>{reel.title}</h1><p className="studio-lead">Made by {reel.name}</p>
        {!reel.owner && notice && <p role="alert" className="studio-error">{notice}</p>}
        <div className="studio-reel-grid">
          <div>
            <video src={`/api/project-video/${id}`} poster={reel.hasThumbnail ? `/api/project-thumbnail/${id}` : undefined} controls playsInline preload="metadata" aria-label={reel.title} className="studio-feature-video" />
            {reel.owner && <a className="studio-secondary" href={`/api/project-video/${id}?download=1`}>Download video</a>}
            <button className="studio-secondary" type="button" onClick={() => void sharePage()}>Share Reel page</button>
            {shareStatus && <p role="status" className="studio-footnote">{shareStatus}</p>}
            {reel.instagramUrl && <a className="studio-text-button" href={reel.instagramUrl} target="_blank" rel="noopener noreferrer">See on Instagram <ArrowUpRight size={16} /></a>}
            {!reel.owner && <a className="studio-primary studio-refer" href={`/studio?via=${id}`}>Make your own Reel <ArrowUpRight size={16} /></a>}
          </div>
          <div>
            <div className="studio-reel-metric">
              <strong>{reel.viewCount === null ? "—" : reel.viewCount.toLocaleString()}</strong>
              <span>views {reel.metricSource === "meta" ? "· Instagram verified" : reel.viewCount === null ? "· awaiting count" : "· creator reported"}</span>
              {reel.metricUpdatedAt && reel.metricSource === "meta" && <small>Verified {new Date(reel.metricUpdatedAt).toLocaleString()}</small>}
            </div>
            {reel.referralSaves > 0 && <p className="studio-inspired">{reel.referralSaves.toLocaleString()} saved Reel{reel.referralSaves === 1 ? "" : "s"} started from this page.</p>}
            {reel.metaInsights && <div className="studio-insights">
              {([["Reach", reel.metaInsights.reach], ["Shares", reel.metaInsights.shares], ["Likes", reel.metaInsights.likes], ["Saves", reel.metaInsights.saved]] as const)
                .filter(([, value]) => value !== null).map(([label, value]) => <div key={label}><strong>{value?.toLocaleString()}</strong><span>{label}</span></div>)}
              {typeof reel.metaInsights.skipRate === "number" && <div className="studio-skip-rate"><strong>{reel.metaInsights.skipRate.toLocaleString(undefined, { maximumFractionDigits: 1 })}%</strong><span>Skipped in first 3 seconds · estimated</span></div>}
            </div>}
            {reel.metricSource !== "meta" && reel.reportedShares !== null && <p className="studio-inspired">{reel.reportedShares.toLocaleString()} shares · creator reported from Instagram Insights</p>}
            {reel.parent && <div className="studio-metric-history">
              <h2>Compared with your earlier Reel</h2>
              <p><a href={`/reel/${reel.parent.id}`}>{reel.parent.title}</a>: {reel.parent.viewCount === null ? "views pending" : `${reel.parent.viewCount.toLocaleString()} views (${reel.parent.metricSource === "meta" ? "Instagram verified" : "creator reported"})`}</p>
              <p>This follow-up: {reel.viewCount === null ? "views pending" : `${reel.viewCount.toLocaleString()} views (${reel.metricSource === "meta" ? "Instagram verified" : "creator reported"})`}</p>
              <p>These are the latest recorded counts, which may be from different times after posting. Compare again after the same number of days; counts alone cannot show what caused a difference.</p>
            </div>}
            {reel.history.length > 0 && <div className="studio-metric-history">
              <h2>View history</h2>
              <p>Each update is saved so you can see how this Reel changes over time.</p>
              <ol>{reel.history.map((entry, index) => <li key={`${entry.observedAt}-${index}`}>
                <span>{new Date(entry.observedAt).toLocaleString()}</span>
                <strong>{entry.views.toLocaleString()} views</strong>
                <small>{entry.source === "meta" ? "Instagram verified" : "Creator reported"}{entry.shares !== null ? ` · ${entry.shares.toLocaleString()} shares` : ""}</small>
              </li>)}</ol>
            </div>}
            <h2>The filming plan</h2>
            <ol className="studio-reel-shots">{reel.storyboard.shots.map((shot, index) => <li key={index}><strong>{shot.label}</strong><p>{shot.instruction}</p></li>)}</ol>
            <h2>What we can learn</h2>
            {reel.analysis ? <div className="studio-analysis"><p><strong>What we know</strong><br />{reel.analysis.observation}</p><p><strong>Our hypothesis</strong><br />{reel.analysis.hypothesis}</p><p><strong>Try next</strong><br />{reel.analysis.nextTest}</p></div> : <p className="studio-muted">Views alone cannot explain why a Reel performed as it did.</p>}
          </div>
        </div>
        {reel.owner && <div className="studio-owner">
          <h2>Post and track your Reel</h2>
          {reel.caption && <div className="studio-owner-caption"><label htmlFor="owner-caption">Your caption</label><textarea id="owner-caption" readOnly rows={3} value={reel.caption} onFocus={(event) => event.target.select()} /><button className="studio-text-button" type="button" onClick={() => void copyCaption()}>Copy caption</button>{captionStatus && <p role="status" className="studio-footnote">{captionStatus}</p>}</div>}
          <p>Publish the video in Instagram, then add its link below. Return to update views and shares; each new count is saved above. Counts you enter are labelled creator reported until Instagram provides verified insights. With AI enabled, the saved opening image helps explain results. Public shot labels and reported counts may inform future suggestions; your name and email are excluded.</p>
          <button className="studio-text-button" type="button" disabled={busy || syncing} onClick={() => void createTrackingLink()}>Create new private tracking link</button>
          <p className="studio-footnote">Use this link to return from another browser. Keep it private: anyone with it can manage or delete this Reel. Making a new link replaces the old one.</p>
          {privateTrackingUrl && <><label htmlFor="private-tracking-url">Your private link</label><input id="private-tracking-url" readOnly value={privateTrackingUrl} onFocus={(event) => event.target.select()} /><button className="studio-text-button" type="button" onClick={() => void shareTrackingLink()}>Save private link</button></>}
          {trackingStatus && <p role="status" className="studio-footnote">{trackingStatus}</p>}
          <form onSubmit={update}>
            <label htmlFor="owner-url">Instagram Reel URL</label><input id="owner-url" type="url" required value={url} onChange={(event) => { setUrl(event.target.value); if (event.target.value !== reel.instagramUrl) { setViews(""); setShares(""); } }} placeholder="https://www.instagram.com/reel/..." />
            <p className="studio-footnote">On your published Reel in Instagram, tap Share, then Copy link. Paste it here.</p>
            <label htmlFor="owner-views">Views you see in Instagram <small>Optional</small></label><input id="owner-views" type="number" min="0" max="1000000000" value={views} onChange={(event) => setViews(event.target.value)} />
            <label htmlFor="owner-shares">Shares in Instagram Insights <small>Optional · requires views</small></label><input id="owner-shares" type="number" min="0" max="1000000000" value={shares} onChange={(event) => setShares(event.target.value)} />
            <button className="studio-secondary" type="submit" disabled={busy || syncing}>Update Reel</button>
          </form>
          {instagram.configured && reel.instagramUrl && <div className="studio-instagram">
            {instagram.connected ? <><p>Connected to @{instagram.username}. Verified insights refresh when you open this page.</p><button className="studio-text-button" type="button" disabled={syncing || busy} onClick={() => void syncMetrics()}><RefreshCw size={16} /> {syncing ? "Syncing..." : "Sync Instagram insights"}</button><button className="studio-text-button" type="button" disabled={syncing || busy} onClick={() => void disconnectInstagram()}>Disconnect Instagram</button></> :
              <><p>Have a professional Instagram account? Connect it to verify views and shares.</p><a className="studio-secondary" href={`/api/instagram/connect?project=${id}`}>Connect Instagram</a></>}
          </div>}
          {reel.instagramUrl && reel.viewCount !== null && <button className="studio-text-button" type="button" disabled={busy || syncing} onClick={() => void analyse()}><RefreshCw size={16} /> Refresh outcome analysis</button>}
          {reel.instagramUrl && reel.viewCount !== null && <a className="studio-secondary" href={`/studio?followup=${id}`}>Test a new first shot</a>}
          {notice && <p role="status" className="studio-success">{notice}</p>}
          {error && <p role="alert" className="studio-error">{error}</p>}
          <button className="studio-text-button studio-delete" type="button" disabled={busy || syncing} onClick={() => void deleteReel()}>Delete Reel from ABG</button>
        </div>}
      </>}
    </section></main><footer className="studio-footer">ABG · Made in Manchester</footer>
  </div>;
}
