/** Verify a Stripe snapshot webhook's raw bytes in Workers' Web Crypto runtime. */
export async function verifyStripeSignature(
  payload: Uint8Array,
  signatureHeader: string | null,
  secret: string,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!signatureHeader || !secret) return false;
  const parts = signatureHeader.split(",").map((part) => part.trim().split("="));
  const timestamp = parts.find(([key]) => key === "t")?.[1];
  const signatures = parts.filter(([key]) => key === "v1").map(([, value]) => value);
  if (!timestamp || !/^\d{10}$/.test(timestamp) || !signatures.length) return false;
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(nowMs - seconds * 1000) > 300_000) return false;

  const prefix = new TextEncoder().encode(`${timestamp}.`);
  const signedPayload = new Uint8Array(prefix.length + payload.length);
  signedPayload.set(prefix);
  signedPayload.set(payload, prefix.length);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, signedPayload));

  // Stripe may send multiple v1 signatures while rotating an endpoint secret.
  for (const hex of signatures) {
    if (!/^[0-9a-f]{64}$/i.test(hex || "")) continue;
    const actual = new Uint8Array(32);
    for (let index = 0; index < 32; index++) actual[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    let difference = 0;
    for (let index = 0; index < 32; index++) difference |= expected[index] ^ actual[index];
    if (difference === 0) return true;
  }
  return false;
}

