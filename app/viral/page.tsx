"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "../onboard.module.css";
import wall from "./viral.module.css";

type Post = {
  handle: string; videoId: string; url: string; caption: string; views: number; usualViews: number; score: number;
  read: { hookLine?: string; whyItHooks?: string; humour?: string; culture?: string; audienceSignal?: string; recipe?: string[]; format?: string; evidence?: { transcript?: boolean } };
};
const n = (value: number) => value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}m` : value >= 1_000 ? `${(value / 1_000).toFixed(1)}k` : String(value);

/** Real posts that beat their creator's usual, read the way a person watches them. */
export default function ViralWall() {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState("");

  useEffect(() => {
    void fetch("/api/agent/viral").then(async (response) => {
      const data = await response.json().catch(() => ({})) as { posts?: Post[]; error?: string };
      if (response.ok && data.posts) setPosts(data.posts); else setError(data.error || "Couldn't load the wall. Refresh to try again.");
    }).catch(() => setError("Couldn't connect. Refresh to try again."));
  }, []);

  return <div className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link><Link href="/create">Make mine</Link></header>
    <main className={wall.main}>
      <p className={wall.eyebrow}>WHAT&apos;S WORKING RIGHT NOW</p>
      <h1 className={wall.title}>Real posts that beat their <em>own</em> usual.</h1>
      <p className={wall.lede}>Each one did several times its creator&apos;s normal views. Play it, see the hook, the joke and what people did with it, then make your version.</p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!posts && !error && <p className={wall.lede} role="status">Loading the wall…</p>}
      {posts && !posts.length && <p className={wall.lede}>Nothing read in depth yet. New posts get read every few minutes.</p>}
      <div className={wall.grid}>{posts?.map((post) => <article key={post.videoId} className={wall.card}>
        <div className={wall.player}>
          {playing === post.videoId
            ? <iframe src={`https://www.tiktok.com/embed/v2/${post.videoId}`} title={`TikTok by @${post.handle}`} allow="encrypted-media; fullscreen" loading="lazy" />
            : <button type="button" onClick={() => setPlaying(post.videoId)} aria-label={`Play @${post.handle}'s post`}><span className={wall.play}>▶</span><span>Play it here</span></button>}
        </div>
        <div className={wall.body}>
          <p className={wall.meta}><strong>{post.score}x</strong> @{post.handle}&apos;s usual · {n(post.views)} views vs {n(post.usualViews)}</p>
          {post.read.hookLine && <blockquote className={wall.hook}>&ldquo;{post.read.hookLine}&rdquo;</blockquote>}
          {post.read.whyItHooks && <p><b>Why it stops the scroll.</b> {post.read.whyItHooks}</p>}
          {post.read.humour && !/^not a comedy/i.test(post.read.humour) && <p><b>The joke.</b> {post.read.humour}</p>}
          {post.read.culture && !/^no clear reference/i.test(post.read.culture) && <p><b>What it plays on.</b> {post.read.culture}</p>}
          {post.read.audienceSignal && <p><b>What people did.</b> {post.read.audienceSignal}</p>}
          {post.read.recipe?.length ? <><p className={wall.recipeTitle}>Make your version</p><ol className={wall.recipe}>{post.read.recipe.map((step) => <li key={step}>{step}</li>)}</ol></> : null}
          <p className={wall.actions}><a href={post.url} target="_blank" rel="noopener noreferrer">Open on TikTok ↗</a><Link href="/create?platform=tiktok">Make mine</Link></p>
          <p className={wall.fine}>{post.read.evidence?.transcript ? "Read from frames, its captions track and public counts." : "Read from frames and public counts. No captions track was available."} Views as of the last scan.</p>
        </div>
      </article>)}</div>
    </main>
  </div>;
}
