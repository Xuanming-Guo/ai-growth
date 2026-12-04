import { validEmail } from "@/lib/auth";
import { apiJson, database, sameOrigin } from "@/lib/server";
import { normalizeWaitlistProfile } from "@/lib/waitlist-profile";

const maxBodyBytes = 1024;

async function limitedJson(request: Request): Promise<unknown> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBodyBytes) {
      await reader.cancel();
      throw new RangeError("Request too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { return null; }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return apiJson({ error: "Send a JSON request." }, 415);
  const declaredLength = Number(request.headers.get("content-length"));
  if (declaredLength > maxBodyBytes) return apiJson({ error: "Request too large." }, 413);
  let body: unknown;
  try { body = await limitedJson(request); }
  catch (cause) {
    if (cause instanceof RangeError) return apiJson({ error: "Request too large." }, 413);
    return apiJson({ error: "Could not read your request. Try again." }, 400);
  }
  const fields = body && typeof body === "object" && !Array.isArray(body) ? body as { email?: unknown; socialProfile?: unknown } : null;
  const email = validEmail(fields?.email);
  if (!email) return apiJson({ error: "Enter a valid email." }, 400);
  const socialProfile = normalizeWaitlistProfile(fields?.socialProfile);
  if (socialProfile === undefined) return apiJson({ error: "Enter a valid social handle or HTTPS profile link." }, 400);
  try {
    await database().prepare("INSERT INTO pilot_interest (email, created_at, social_profile) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET social_profile = COALESCE(pilot_interest.social_profile, excluded.social_profile)").bind(email, Date.now(), socialProfile).run();
  } catch {
    console.warn("Waitlist signup database unavailable.");
    return apiJson({ error: "We couldn't save your email. Please try again soon." }, 503);
  }
  // The same response for first and repeat signups avoids revealing membership.
  return apiJson({ ok: true }, 201);
}
