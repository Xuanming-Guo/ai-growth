import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { database, safeId } from "@/lib/server";
import DuelClient from "./DuelClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!safeId(id)) return {};
  const preview = await database().prepare("SELECT d.prompt, a.name FROM duels d JOIN creators a ON a.id = d.creator_a_id WHERE d.id = ?")
    .bind(id).first<{ prompt: string; name: string }>();
  if (!preview) return {};
  const title = `Would you send ${preview.name}'s reel? | Sendwise`;
  const description = `Watch ${preview.name}'s take on ${preview.prompt} and give an honest vote.`;
  return { title, description, openGraph: { title, description, type: "website" }, twitter: { card: "summary", title, description } };
}

export default async function DuelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!safeId(id)) notFound();
  const db = database();
  const duel = await db.prepare("SELECT d.id, d.parent_id AS parentId, d.prompt, d.hook_a AS hookA, d.hook_b AS hookB, d.caption_a AS captionA, d.caption_b AS captionB, d.video_a_key AS videoAKey, d.video_b_key AS videoBKey, d.created_at AS createdAt, a.name AS nameA, a.session_id AS sessionA, b.name AS nameB, b.session_id AS sessionB FROM duels d JOIN creators a ON a.id = d.creator_a_id LEFT JOIN creators b ON b.id = d.creator_b_id WHERE d.id = ?")
    .bind(id).first<{ id: string; parentId: string | null; prompt: string; hookA: string; hookB: string | null; captionA: string; captionB: string; videoAKey: string; videoBKey: string | null; createdAt: number; nameA: string; sessionA: string; nameB: string | null; sessionB: string | null }>();
  if (!duel) notFound();
  const phase = duel.nameB ? 1 : 0;
  const counts = await db.prepare("SELECT choice, COUNT(*) AS count FROM votes WHERE duel_id = ? AND phase = ? GROUP BY choice").bind(id, phase).all<{ choice: string; count: number }>();
  let previous: { id: string; votesFor: number; total: number; duel: boolean } | null = null;
  if (duel.parentId) {
    const parent = await db.prepare("SELECT p.id, p.creator_b_id AS challengerId, a.session_id AS sessionA, b.session_id AS sessionB FROM duels p JOIN creators a ON a.id = p.creator_a_id LEFT JOIN creators b ON b.id = p.creator_b_id WHERE p.id = ?")
      .bind(duel.parentId).first<{ id: string; challengerId: string | null; sessionA: string; sessionB: string | null }>();
    const side = parent?.sessionA === duel.sessionA ? "a" : parent?.sessionB === duel.sessionA ? "b" : null;
    if (parent && side) {
      const parentCounts = await db.prepare("SELECT choice, COUNT(*) AS count FROM votes WHERE duel_id = ? AND phase = ? GROUP BY choice")
        .bind(parent.id, parent.challengerId ? 1 : 0).all<{ choice: string; count: number }>();
      const byChoice = Object.fromEntries((parentCounts.results || []).map((item) => [item.choice, item.count]));
      previous = { id: parent.id, votesFor: byChoice[side] || 0, total: (byChoice.a || 0) + (byChoice.b || 0) + (byChoice.no || 0), duel: Boolean(parent.challengerId) };
    }
  }
  const requestHeaders = await headers();
  const visitor = requestHeaders.get("cookie")?.match(/(?:^|;\s*)sw_session=([a-f0-9-]{36})(?:;|$)/)?.[1] || "";
  const voted = visitor ? await db.prepare("SELECT choice FROM votes WHERE duel_id = ? AND session_id = ? AND phase = ?").bind(id, visitor, phase).first<{ choice: string }>() : null;
  return <DuelClient duel={{ id: duel.id, parentId: duel.parentId, previous, prompt: duel.prompt, hookA: duel.hookA, hookB: duel.hookB, nameA: duel.nameA, nameB: duel.nameB, owner: visitor === duel.sessionA, challenger: visitor === duel.sessionB, caption: visitor === duel.sessionA ? duel.captionA : visitor === duel.sessionB ? duel.captionB : null, clipIsWebm: (visitor === duel.sessionA ? duel.videoAKey : visitor === duel.sessionB ? duel.videoBKey : null)?.endsWith(".webm") || false, voted: voted?.choice || null, counts: Object.fromEntries((counts.results || []).map((item) => [item.choice, item.count])) }} />;
}
