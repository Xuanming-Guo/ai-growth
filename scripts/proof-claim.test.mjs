import assert from "node:assert/strict";
import test from "node:test";
import { claimProofCard, hashProofClaimToken, newProofClaimToken } from "../lib/proof-claim.ts";

function fakeDatabase(cards) {
  return {
    prepare(sql) {
      return {
        bind(...args) {
          if (sql.startsWith("SELECT account_id")) return {
            async first() {
              const row = cards.get(args[0]);
              return row ? { accountId: row.accountId } : null;
            },
          };
          assert.match(sql, /WHERE id = \? AND account_id IS NULL AND claim_token_hash = \?/);
          return {
            async run() {
              const [accountId, id, hash] = args;
              const row = cards.get(id);
              if (!row || row.accountId !== null || row.claimTokenHash !== hash) return { meta: { changes: 0 } };
              row.accountId = accountId;
              row.claimTokenHash = null;
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
}

test("a public card ID alone cannot claim an anonymous card", async () => {
  const token = newProofClaimToken();
  assert.match(token, /^[0-9a-f]{64}$/);
  const hash = await hashProofClaimToken(token);
  assert.notEqual(hash, token);
  const cards = new Map([["card", { accountId: null, claimTokenHash: hash }]]);
  const db = fakeDatabase(cards);
  assert.equal(await claimProofCard(db, "card", "alice", undefined), false);
  assert.equal(await claimProofCard(db, "card", "alice", "0".repeat(64)), false);
  assert.equal(cards.get("card").accountId, null);
  assert.equal(await claimProofCard(db, "card", "alice", token), true);
  assert.deepEqual(cards.get("card"), { accountId: "alice", claimTokenHash: null });
  assert.equal(await claimProofCard(db, "card", "alice", undefined), true);
  assert.equal(await claimProofCard(db, "card", "bob", token), false);
});

test("an existing account-owned card cannot be claimed by another account", async () => {
  const db = fakeDatabase(new Map([["card", { accountId: "alice", claimTokenHash: null }]]));
  assert.equal(await claimProofCard(db, "card", "alice", undefined), true);
  assert.equal(await claimProofCard(db, "card", "bob", newProofClaimToken()), false);
  assert.equal(await claimProofCard(db, "missing", "alice", undefined), false);
});

test("older anonymous cards without a claim token cannot be claimed", async () => {
  const db = fakeDatabase(new Map([["old", { accountId: null, claimTokenHash: null }]]));
  assert.equal(await claimProofCard(db, "old", "alice", newProofClaimToken()), false);
});

test("two concurrent claims cannot both win", async () => {
  const token = newProofClaimToken();
  const cards = new Map([["card", { accountId: null, claimTokenHash: await hashProofClaimToken(token) }]]);
  const db = fakeDatabase(cards);
  const results = await Promise.all([claimProofCard(db, "card", "alice", token), claimProofCard(db, "card", "bob", token)]);
  assert.deepEqual(results.sort(), [false, true]);
  assert.ok(["alice", "bob"].includes(cards.get("card").accountId));
});
