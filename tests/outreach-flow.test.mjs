import { test } from "node:test";
import assert from "node:assert/strict";
import { lockedOutreachKinds, outreachNextStep, saveDealSelection } from "../lib/outreach-flow.ts";

const paid = { signedIn: true, configured: true, active: true };

test("sign-in precedes subscription access even when stale billing says active", () => {
  assert.equal(outreachNextStep({ ...paid, signedIn: false }), "sign_in");
  assert.equal(outreachNextStep({ ...paid, active: false }), "subscribe");
  assert.equal(outreachNextStep(paid), "ready");
  assert.equal(outreachNextStep({ signedIn: true, configured: false, active: false }), "ready");
});

test("affiliate unlock works without any business results", () => {
  assert.deepEqual(lockedOutreachKinds(paid, [], [{ applicationDraftLocked: true }]), ["affiliate"]);
  assert.deepEqual(lockedOutreachKinds(paid, null, [{ applicationDraftLocked: true }]), ["affiliate"]);
});

test("only locked result types are refreshed after access is granted", () => {
  assert.deepEqual(lockedOutreachKinds(paid, [{ emailDraftLocked: true }], [{ applicationDraftLocked: false }]), ["business"]);
  assert.deepEqual(lockedOutreachKinds(paid, [{ emailDraftLocked: true }], [{ applicationDraftLocked: true }]), ["business", "affiliate"]);
  assert.deepEqual(lockedOutreachKinds(paid, [{ emailDraftLocked: false }], [{ applicationDraftLocked: false }]), []);
  assert.deepEqual(lockedOutreachKinds({ ...paid, active: false }, [{ emailDraftLocked: true }], [{ applicationDraftLocked: true }]), []);
  assert.deepEqual(lockedOutreachKinds({ ...paid, signedIn: false }, [], [{ applicationDraftLocked: true }]), []);
  assert.deepEqual(lockedOutreachKinds(null, [], [{ applicationDraftLocked: true }]), []);
});

test("restored selection remains unsaved until every POST confirms a deal", async () => {
  let finishSecond;
  let submitted = [];
  const saves = [];
  const pending = saveDealSelection(["first", "second"], async (website) => {
    saves.push(website);
    if (website === "second") return new Promise((resolve) => { finishSecond = resolve; });
    return { id: "first-server-id" };
  }).then((confirmed) => { submitted = confirmed; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(saves, ["first", "second"]);
  assert.deepEqual(submitted, []);
  finishSecond({ id: "second-server-id" });
  await pending;
  assert.deepEqual(submitted, ["first", "second"]);
});

test("a failed POST preserves retry state instead of marking restored pitches saved", async () => {
  let submitted = [];
  const pending = saveDealSelection(["first", "second"], async (website) => {
    if (website === "second") throw new Error("The database could not save the pitch");
    return { id: "first-server-id" };
  }).then((confirmed) => { submitted = confirmed; });
  await assert.rejects(pending, /database/);
  assert.deepEqual(submitted, []);
  // The server may return the same ID for the first draft on a recovery retry.
  assert.deepEqual(await saveDealSelection(["first", "second"], async (website) => ({ id: `${website}-server-id` })), ["first", "second"]);
});

test("an OK response without a saved deal ID never unlocks saved actions", async () => {
  await assert.rejects(saveDealSelection(["first"], async () => ({})), /not confirmed/);
});
