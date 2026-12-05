"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Play, RefreshCw } from "lucide-react";
import "../social-pages.css";

type Reel = { id: string; name: string; title: string; instagramUrl: string; hasThumbnail: number; viewCount: number | null; metricSource: string; publishedAt: number };

function ReelList({ reels, title, latest }: { reels: Reel[]; title: string; latest?: boolean }) {
  if (!reels.length) return null;
  return <div className="studio-board-group">
    <h2>{title}</h2>
    <div className="studio-board-list">{reels.map((reel, index) =>
      <article key={reel.id} className="studio-board-card">
        <a href={`/reel/${reel.id}`} className="studio-board-cover" aria-label={`Watch ${reel.title}`}>{Boolean(reel.hasThumbnail) && <img src={`/api/project-thumbnail/${reel.id}`} alt="" loading="lazy" />}<Play size={28} fill="currentColor" /><span>Watch Reel</span></a>
        <div>
          <span className="studio-board-rank">{latest ? `Linked ${new Date(reel.publishedAt).toLocaleString()}` : String(index + 1).padStart(2, "0")}</span>
          <h2><a href={`/reel/${reel.id}`}>{reel.title}</a></h2>
          <p>Made by {reel.name}</p>
          <div className="studio-board-stats">
            <strong>{reel.viewCount === null ? "Views pending" : reel.viewCount.toLocaleString() + " views"}</strong>
            <small>{reel.metricSource === "meta" ? "From Instagram insights" : reel.viewCount === null ? "Awaiting count" : "Entered by creator"}</small>
          </div>
          <a className="studio-text-button" href={`/reel/${reel.id}`}>Watch and learn <ArrowUpRight size={15} /></a>
        </div>
      </article>)}</div>
  </div>;
}

export default function Leaderboard() {
  const [reels, setReels] = useState<Reel[]>([]);
  const [sort, setSort] = useState<"views" | "latest">("views");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function load(order: "views" | "latest", signal?: AbortSignal, silent = false) {
    if (!silent) { setLoading(true); setError(""); }
    try {
      const response = await fetch(`/api/leaderboard?sort=${order}`, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Could not load the creator gallery.");
      const data = await response.json() as { reels?: Reel[] };
      if (signal?.aborted) return;
      setReels(data.reels || []);
      setError("");
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Could not load the creator gallery.");
    } finally { if (!signal?.aborted && !silent) setLoading(false); }
  }
  useEffect(() => {
    const controller = new AbortController();
    void load(sort, controller.signal);
    const refresh = () => { if (document.visibilityState === "visible") void load(sort, controller.signal, true); };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [sort]);
  return <div className="studio-shell abg-social-board abg-leaderboard">
    <header className="studio-header"><div><a className="studio-logo" href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></a><nav><a href="/studio">Make a Reel</a></nav></div></header>
    <main className="studio-main"><section className="studio-board">
      <a className="studio-back" href="/studio"><ArrowLeft size={16} /> Back to studio</a>
      <div className="studio-eyebrow">THE CREATOR SCOREBOARD · REAL LINKS, REAL CAVEATS</div><h1>Show us the receipts<span className="abg-title-dot">.</span></h1>
      <p className="studio-lead">Watch Reels creators linked here. View counts show their source, so the board stays useful even when the numbers need a second look.</p>
      <div className="studio-board-controls" aria-label="Gallery order"><button className={sort === "views" ? "active" : ""} type="button" disabled={loading} aria-pressed={sort === "views"} onClick={() => setSort("views")}>Most views</button><button className={sort === "latest" ? "active" : ""} type="button" disabled={loading} aria-pressed={sort === "latest"} onClick={() => setSort("latest")}>Recently linked</button><button className="studio-board-refresh" type="button" disabled={loading} onClick={() => void load(sort)}><RefreshCw size={15} /> Refresh</button></div>
      {error && <p role="alert" className="studio-error">{error}</p>}
      {loading ? <p>Loading Reels...</p> : reels.length ?
        sort === "latest" ? <ReelList reels={reels} title="New links" latest /> : <ReelList reels={reels} title="Most views" /> :
        <div className="studio-empty"><span className="abg-empty-stamp">NO RECEIPTS YET</span><h2>First post gets the front row.</h2><p>Make a Reel, publish it on Instagram, then add its link to join the gallery.</p><a className="studio-primary" href="/studio">Make a Reel <ArrowUpRight size={17} /></a></div>}
    </section></main><footer className="studio-footer">ABG · Made in Manchester</footer>
  </div>;
}
