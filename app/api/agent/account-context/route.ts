import { researchAccountContext } from "@/lib/account-context";
import { tiktokAccount } from "@/lib/monitor";
import { apiJson, sameOrigin, session } from "@/lib/server";

/** Search a public handle, with scanned posts when available. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 500) return apiJson({ error: "Request too large." }, 413);
  const raw = await request.text();
  if (raw.length > 500) return apiJson({ error: "Request too large." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid request." }, 400); }
  const handle = body && typeof body === "object" && !Array.isArray(body) && "handle" in body && typeof body.handle === "string"
    ? tiktokAccount(body.handle) : null;
  if (!handle) return apiJson({ error: "Enter a valid TikTok handle." }, 400);
  const visitor = session(request);
  try {
    const context = await researchAccountContext(handle, visitor.id);
    return apiJson(context, 200, visitor.cookie);
  } catch (cause) {
    console.warn("Account context unavailable:", cause instanceof Error ? cause.message : "unknown error");
    return apiJson({ error: "Account context is temporarily unavailable." }, 503, visitor.cookie);
  }
}
