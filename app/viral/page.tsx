"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import styles from "../onboard.module.css";
import wall from "./viral.module.css";

type Post = {
  handle: string; videoId: string; url: string; caption: string; views: number; postedAt: number | null; usualViews: number; score: number;
  read: { hookLine?: string; whyItHooks?: string; humour?: string; culture?: string; audienceSignal?: string; whatPeopleSay?: string; recipe?: string[]; format?: string; evidence?: { transcript?: boolean; topComment?: { text: string; likes: number } | null } };
};
const posted = (at: number | null) => at ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
const n = (value: number) => value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}m` : value >= 1_000 ? `${(value / 1_000).toFixed(1)}k` : String(value);

/** Real posts that beat their creator's usual, read the way a person watches them. */
export default function ViralWall() {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState("");
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState("");
  const [addNote, setAddNote] = useState("");

  async function addCreator(event: FormEvent) {
    event.preventDefault();
    const handle = adding.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?tiktok\.com\/@/i, "").split(/[/?#]/)[0];
    if (!/^[A-Za-z0-9._]{2,24}$/.test(handle)) { setAddNote("Type a TikTok handle, like @creator."); return; }
    setAddNote("Adding…");
    try {
      const response = await fetch("/api/agent/public-tiktok", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle }) });
      const data = await response.json().catch(() => ({})) as { status?: string; error?: string };
      setAddNote(response.ok ? `@${handle} is queued. Their breakouts show up here in about 10 minutes.` : data.error || "Couldn't add that creator. Try again.");
      if (response.ok) setAdding("");
    } catch { setAddNote("Couldn't connect. Try again."); }
  }

  const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = posts?.filter((post) => {
    if (!words.length) return true;
    const text = [post.caption, post.handle, post.read.format, post.read.culture, post.read.humour, post.read.hookLine].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  }) ?? null;

  useEffect(() => {
    void fetch("/api/agent/viral").then(async (response) => {
      const data = await response.json().catch(() => ({})) as { posts?: Post[]; error?: string };
      if (response.ok && data.posts) setPosts(data.posts); else setError(data.error || "Couldn't load the wall. Refresh to try again.");
    }).catch(() => setError("Couldn't connect. Refresh to try again."));
  }, []);

  return <div className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link><Link href="/create">Make mine</Link></header>
    <main className={wall.main}>
      <div className={wall.intro}>
        <div>
          <p className={wall.eyebrow}>THE SCROLL REPORT · PAST 30 DAYS</p>
          <h1 className={wall.title}>The algorithm had <em>favourites.</em><br />We kept receipts.</h1>
          <p className={wall.lede}>Real public TikToks that beat each creator&apos;s usual views. Watch the post, inspect the sampled evidence, and borrow the format for your own idea.</p>
        </div>
        <div className={wall.introStamp} aria-hidden="true"><span>GOOD IDEAS</span><strong>DON&apos;T<br />NEED<br />GUESSWORK</strong><span>ABG / RESEARCH</span></div>
      </div>
      <div className={wall.controls}>
        <label className={wall.filter}><span>Find your corner of the internet</span><input value={filter} onChange={(event) => setFilter(event.target.value.slice(0, 60))} placeholder="gym, food, comedy, magic…" /></label>
        <form className={wall.add} onSubmit={(event) => void addCreator(event)}><label htmlFor="add-creator">Know a creator we should study?</label><div><span>@</span><input id="add-creator" value={adding} onChange={(event) => setAdding(event.target.value.slice(0, 80))} placeholder="creator" autoCapitalize="none" autoComplete="off" /><button>Add creator</button></div>{addNote && <p role="status">{addNote}</p>}</form>
      </div>
      {shown && <p className={wall.count} role="status">{shown.length} {shown.length === 1 ? "post" : "posts"} in this view <span>· measured against each creator&apos;s own usual</span></p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!posts && !error && <p className={wall.lede} role="status">Loading the wall…</p>}
      {posts && !posts.length && <p className={wall.lede}>No posts published in the past 30 days have been read in depth and beaten their creator&apos;s usual views yet.</p>}
      {posts && posts.length > 0 && shown && !shown.length && <p className={wall.lede}>Nothing matches that yet. Add a creator from your niche above.</p>}
      <div className={wall.grid}>{shown?.map((post) => <article key={post.videoId} className={wall.card}>
        <div className={wall.player}>
          {playing === post.videoId
            ? <iframe src={`https://www.tiktok.com/embed/v2/${post.videoId}`} title={`TikTok by @${post.handle}`} allow="encrypted-media; fullscreen" loading="lazy" />
            : <button type="button" onClick={() => setPlaying(post.videoId)} aria-label={`Play @${post.handle}'s post`}><span className={wall.play}>▶</span><span>Watch the post</span></button>}
        </div>
        <div className={wall.body}>
          <p className={wall.meta}><strong>{post.score}×</strong> <span>@{post.handle}&apos;s usual<br /><small>{n(post.views)} views vs {n(post.usualViews)}{post.postedAt ? ` · posted ${posted(post.postedAt)}` : ""}</small></span></p>
          {post.read.hookLine && <blockquote className={wall.hook}>&ldquo;{post.read.hookLine}&rdquo;</blockquote>}
          {post.read.whyItHooks && <p><b>Why it stops the scroll.</b> {post.read.whyItHooks}</p>}
          {post.read.humour && !/^not a comedy/i.test(post.read.humour) && <p><b>The joke.</b> {post.read.humour}</p>}
          {post.read.culture && !/^no clear reference/i.test(post.read.culture) && <p><b>What it plays on.</b> {post.read.culture}</p>}
          {post.read.audienceSignal && <p><b>What people did.</b> {post.read.audienceSignal}</p>}
          {post.read.whatPeopleSay && <p><b>From sampled comments.</b> {post.read.whatPeopleSay}</p>}
          {post.read.evidence?.topComment && <p className={wall.comment}>&ldquo;{post.read.evidence.topComment.text}&rdquo; <span>{n(post.read.evidence.topComment.likes)} likes</span></p>}
          {post.read.recipe?.length ? <><p className={wall.recipeTitle}>Make your version</p><ol className={wall.recipe}>{post.read.recipe.map((step) => <li key={step}>{step}</li>)}</ol></> : null}
          <p className={wall.actions}><a href={post.url} target="_blank" rel="noopener noreferrer">Open on TikTok</a><Link href="/create?platform=tiktok">Try this format</Link></p>
          <p className={wall.fine}>{post.read.evidence?.transcript ? "Read from sampled frames, a transcript, public counts and up to the first 20 public comments." : "Read from sampled frames, public counts and up to the first 20 public comments. Nothing spoken could be read."} Views as of the last scan.</p>
        </div>
      </article>)}</div>
    </main>
  </div>;
}
