import { buildProof, type Proof } from "@/lib/proof";
import { claimProofCard, hashProofClaimToken, newProofClaimToken } from "@/lib/proof-claim";
import { database } from "@/lib/server";

export type ProofCard = Proof & { id: string; handle: string; source: string; bestUrl: string; bestHook: string; engagementPerThousand: number | null; createdAt: number };
type Row = { id: string; handle: string; source: string; reelsCount: number; usualViews: number; bestViews: number; bestUrl: string; bestHook: string; engagementPerThousand: number | null; createdAt: number };
const columns = "id, handle, source, reels_count AS reelsCount, usual_views AS usualViews, best_views AS bestViews, best_url AS bestUrl, best_hook AS bestHook, engagement_per_thousand AS engagementPerThousand, created_at AS createdAt";

function toCard(row: Row): ProofCard {
  // Rebuild score and worth from the stored usual/best so the maths lives in one place.
  const proof = buildProof([row.usualViews, row.usualViews, row.bestViews])!;
  return { ...proof, reelsCount: row.reelsCount, id: row.id, handle: row.handle, source: row.source, bestUrl: row.bestUrl, bestHook: row.bestHook, engagementPerThousand: row.engagementPerThousand, createdAt: row.createdAt };
}

export async function proofById(id: string): Promise<ProofCard | null> {
  const row = await database().prepare(`SELECT ${columns} FROM proof_cards WHERE id = ?`).bind(id).first<Row>();
  return row ? toCard(row) : null;
}

export async function recentPublicProof(handle: string): Promise<ProofCard | null> {
  const row = await database().prepare(`SELECT ${columns} FROM proof_cards WHERE handle = ? AND source = 'instagram_public' AND created_at > ? ORDER BY created_at DESC LIMIT 1`)
    .bind(handle, Date.now() - 86_400_000).first<Row>();
  return row ? toCard(row) : null;
}

export async function saveProof(card: Omit<ProofCard, "id" | "createdAt">, accountId: string | null): Promise<ProofCard & { claimToken?: string }> {
  const id = crypto.randomUUID(), createdAt = Date.now();
  const claimToken = accountId ? undefined : newProofClaimToken();
  await database().prepare("INSERT INTO proof_cards (id, handle, source, reels_count, usual_views, best_views, best_url, best_hook, engagement_per_thousand, account_id, claim_token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, card.handle, card.source, card.reelsCount, card.usualViews, card.bestViews, card.bestUrl, card.bestHook, card.engagementPerThousand, accountId, claimToken ? await hashProofClaimToken(claimToken) : null, createdAt).run();
  return { ...card, id, createdAt, ...(claimToken ? { claimToken } : {}) };
}

export async function ownedOrClaimedProof(id: string, accountId: string, claimToken: unknown): Promise<ProofCard | null> {
  if (!(await claimProofCard(database(), id, accountId, claimToken))) return null;
  return proofById(id);
}
