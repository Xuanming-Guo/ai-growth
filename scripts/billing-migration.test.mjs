import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

test("billing mode migration preserves legacy data and separates test from live", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys=ON; CREATE TABLE auth_accounts(id TEXT PRIMARY KEY); INSERT INTO auth_accounts VALUES ('a'), ('b');");
    db.exec(readFileSync(new URL("../drizzle/0037_creator_billing.sql", import.meta.url), "utf8"));
    db.exec("INSERT INTO billing_customers VALUES ('a','cus_a',1),('b','cus_b',1);");
    const session = db.prepare("INSERT INTO billing_checkout_sessions VALUES (?,?,?,?,?,?)");
    session.run("cs_test_first", "a", "cus_a", "https://checkout.stripe.com/test", 99, 1);
    session.run("cs_live_first", "a", "cus_a", "https://checkout.stripe.com/live", 99, 2);
    session.run("cs_unknown", "b", "cus_b", "https://checkout.stripe.com/unknown", 99, 3);
    db.exec("INSERT INTO billing_subscriptions VALUES ('sub_legacy','a','cus_a','active','price_a',0,1,'evt_a',1,1);");
    db.exec(readFileSync(new URL("../drizzle/0040_billing_modes.sql", import.meta.url), "utf8"));
    assert.equal(db.prepare("SELECT COUNT(*) n FROM billing_checkout_sessions").get().n, 3);
    assert.equal(db.prepare("SELECT livemode FROM billing_subscriptions").get().livemode, null);
    assert.deepEqual(db.prepare("SELECT livemode FROM billing_customer_modes ORDER BY livemode").all().map(row => row.livemode), [0, 1]);
    assert.equal(db.prepare("SELECT livemode FROM billing_checkout_sessions WHERE session_id='cs_unknown'").get().livemode, null);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM billing_customer_modes WHERE account_id='b'").get().n, 0);
    assert.throws(() => db.exec("INSERT INTO billing_customer_modes VALUES ('b',0,'cus_a',1)"), /UNIQUE/);
    assert.throws(() => db.exec("INSERT INTO billing_customer_modes VALUES ('b',2,'cus_b',1)"), /CHECK/);
    db.exec("DELETE FROM auth_accounts WHERE id='a'");
    assert.equal(db.prepare("SELECT COUNT(*) n FROM billing_customer_modes").get().n, 0);
  } finally { db.close(); }
});
