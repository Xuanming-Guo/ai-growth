const tokenPattern = /^[0-9a-f]{64}$/;

export function newProofClaimToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashProofClaimToken(token: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A public card ID is not proof of ownership. Only its creator's private token can claim it. */
export async function claimProofCard(db: D1Database, id: string, accountId: string, token: unknown): Promise<boolean> {
  const row = await db.prepare("SELECT account_id AS accountId FROM proof_cards WHERE id = ?")
    .bind(id).first<{ accountId: string | null }>();
  if (!row) return false;
  if (row.accountId !== null) return row.accountId === accountId;
  if (typeof token !== "string" || !tokenPattern.test(token)) return false;

  // The conditional update makes two simultaneous claims resolve to one owner.
  const result = await db.prepare("UPDATE proof_cards SET account_id = ?, claim_token_hash = NULL WHERE id = ? AND account_id IS NULL AND claim_token_hash = ?")
    .bind(accountId, id, await hashProofClaimToken(token)).run();
  return result.meta.changes === 1;
}
