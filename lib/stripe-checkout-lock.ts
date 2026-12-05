const staleAfterMs = 120_000;

/** One account can create only one Checkout Session at a time. */
export async function acquireCheckoutLock(db: D1Database, accountId: string, now = Date.now()): Promise<string | null> {
  const requestId = crypto.randomUUID();
  const inserted = await db.prepare("INSERT INTO billing_checkout_locks (account_id, request_id, started_at) VALUES (?, ?, ?) ON CONFLICT(account_id) DO NOTHING")
    .bind(accountId, requestId, now).run();
  if (inserted.meta.changes) return requestId;
  const lock = await db.prepare("SELECT request_id AS requestId, started_at AS startedAt FROM billing_checkout_locks WHERE account_id = ?")
    .bind(accountId).first<{ requestId: string; startedAt: number }>();
  if (!lock || lock.startedAt > now - staleAfterMs) return null;
  const claimed = await db.prepare("UPDATE billing_checkout_locks SET request_id = ?, started_at = ? WHERE account_id = ? AND request_id = ? AND started_at = ?")
    .bind(requestId, now, accountId, lock.requestId, lock.startedAt).run();
  return claimed.meta.changes ? requestId : null;
}

export async function releaseCheckoutLock(db: D1Database, accountId: string, requestId: string): Promise<void> {
  await db.prepare("DELETE FROM billing_checkout_locks WHERE account_id = ? AND request_id = ?").bind(accountId, requestId).run();
}
