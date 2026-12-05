"use client";

import { useEffect, useRef, useState } from "react";
import styles from "../../../onboard.module.css";

type Card = { handle: string; usualViews: number; bestViews: number; score: number; usualWorth: [number, number]; bestHook: string; engagementPerThousand: number | null; source: string; bestUrl?: string };

const sourceNote = (source: string) => ({ instagram_public: "From their public Instagram reels.", tiktok_public: "From their public TikToks.", youtube_public: "From their public YouTube videos." } as Record<string, string>)[source] || "From views they entered, not checked.";
export type Applicant = { id: string; card: Card };

/** One creator at a time: drag right or press → to approve, left or ← to pass. */
export default function SwipeDeck({ applicants, onDecide, approveLabel = "Approve", empty = "No one waiting. Share your creator link to get more applicants." }: { applicants: Applicant[]; onDecide: (id: string, decision: "approved" | "passed") => Promise<void>; approveLabel?: string; empty?: string }) {
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState<"approved" | "passed" | null>(null);
  const start = useRef<number | null>(null);
  const top = applicants[0];

  async function decide(decision: "approved" | "passed") {
    if (!top || leaving) return;
    setLeaving(decision);
    await new Promise((resolve) => setTimeout(resolve, 220));
    await onDecide(top.id, decision);
    setLeaving(null); setDx(0);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "ArrowRight") void decide("approved"); if (event.key === "ArrowLeft") void decide("passed"); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!top) return <p className={styles.small}>{empty}</p>;
  const offset = leaving === "approved" ? 600 : leaving === "passed" ? -600 : dx;
  const n = (value: number) => value.toLocaleString("en-GB");

  return <div className={styles.deck}>
    <p className={styles.small}>{applicants.length} creator{applicants.length === 1 ? "" : "s"} waiting. Drag right to {approveLabel.toLowerCase()}, left to pass.</p>
    <article
      className={styles.card}
      style={{ transform: `translateX(${offset}px) rotate(${offset / 22}deg)`, transition: start.current === null ? "transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)" : "none", touchAction: "pan-y", cursor: "grab" }}
      onPointerDown={(event) => { start.current = event.clientX; (event.target as Element).setPointerCapture?.(event.pointerId); }}
      onPointerMove={(event) => { if (start.current !== null) setDx(event.clientX - start.current); }}
      onPointerUp={() => { const moved = dx; start.current = null; if (moved > 110) void decide("approved"); else if (moved < -110) void decide("passed"); else setDx(0); }}
      aria-label={`@${top.card.handle}'s proof card`}
    >
      <span className={styles.stamp} data-side={offset > 40 ? "yes" : offset < -40 ? "no" : ""}>{offset > 40 ? approveLabel : offset < -40 ? "Pass" : ""}</span>
      <p className={styles.cardHandle}>@{top.card.handle}</p>
      <p className={styles.score}>{top.card.score}<span>×</span></p>
      <p className={styles.scoreLabel}>best post vs their usual</p>
      <dl>
        <div><dt>Usual</dt><dd>{n(top.card.usualViews)} views</dd></div>
        <div><dt>Best</dt><dd>{n(top.card.bestViews)} views{top.card.bestHook ? ` · ${top.card.bestHook}` : ""}</dd></div>
        {top.card.engagementPerThousand !== null && <div><dt>Real engagement</dt><dd>{(top.card.engagementPerThousand / 10).toFixed(1)}%</dd></div>}
        <div><dt>Fair price per post</dt><dd>£{n(top.card.usualWorth[0])}–£{n(top.card.usualWorth[1])}</dd></div>
      </dl>
      <p className={styles.fine}>{sourceNote(top.card.source)} <a href={top.card.bestUrl || `https://www.instagram.com/${top.card.handle}/`} target="_blank" rel="noreferrer" onPointerDown={(event) => event.stopPropagation()}>{top.card.bestUrl ? "See their best post" : "See their profile"}</a></p>
    </article>
    <div className={styles.swipeButtons}>
      <button type="button" aria-label="Pass" onClick={() => void decide("passed")}>Pass</button>
      <button type="button" aria-label={approveLabel} onClick={() => void decide("approved")}>{approveLabel}</button>
    </div>
  </div>;
}
