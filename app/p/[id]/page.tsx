"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "../../onboard.module.css";

type Card = { handle: string; source: string; reelsCount: number; usualViews: number; bestViews: number; score: number; usualWorth: [number, number]; bestHook: string };
const n = (value: number) => value.toLocaleString("en-GB");

/** A shared proof card. Its only job: show the number, then get the visitor to check their own. */
export default function SharedCard() {
  const [card, setCard] = useState<Card | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const id = window.location.pathname.split("/").pop() || "";
    fetch(`/api/proof/${encodeURIComponent(id)}`).then((response) => response.ok ? response.json() as Promise<Card> : Promise.reject()).then(setCard).catch(() => setMissing(true));
  }, []);
  return <div className={`${styles.page} ${styles.legacyPage} ${styles.proofPage}`}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link></header>
    <main className={styles.main}>
      {missing && <section className={styles.screen}><h1>This card has gone.</h1><Link className={styles.primary} href="/start">Check your own</Link></section>}
      {card && <section className={styles.screen}>
        <article className={styles.card} aria-label={`@${card.handle}'s proof card`}>
          <p className={styles.cardHandle}>@{card.handle}</p>
          <p className={styles.score}>{card.score}<span>×</span></p>
          <p className={styles.scoreLabel}>best post vs their usual</p>
          <dl>
            <div><dt>Usual</dt><dd>{n(card.usualViews)} views</dd></div>
            <div><dt>Best</dt><dd>{n(card.bestViews)} views{card.bestHook ? ` · ${card.bestHook}` : ""}</dd></div>
            <div><dt>Starting rate to discuss</dt><dd>£{n(card.usualWorth[0])}–£{n(card.usualWorth[1])}</dd></div>
          </dl>
          <p className={styles.fine}>{card.source === "instagram_public" ? `From ${card.reelsCount} public Instagram reels.` : card.source === "tiktok_public" ? `From ${card.reelsCount} public TikTok posts read in an ABG snapshot; counts can change.` : card.source === "youtube_public" ? `From ${card.reelsCount} public YouTube videos.` : "From views they entered; not independently verified."} Account ownership has not been verified. The £5–15 per 1,000 range is ABG&apos;s starting assumption, not a market benchmark or guaranteed rate.</p>
        </article>
        <h1>Beat {card.score}×.</h1>
        <p className={styles.lede}>See what your own posts are worth and pitch a brand you love. Takes a minute.</p>
        <Link className={styles.primary} href="/start">Check my @</Link>
      </section>}
    </main>
  </div>;
}
