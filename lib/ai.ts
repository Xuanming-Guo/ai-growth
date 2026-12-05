import { env } from "cloudflare:workers";
import { database } from "@/lib/server";
import { effortForAction, parseStructuredResponse, structuredRequest, type AiContent, type AiEffort } from "@/lib/ai-wire";

export type { AiContent } from "@/lib/ai-wire";

export async function reserveAi(sessionId: string, action: string): Promise<string | null> {
  const db = database();
  const since = Date.now() - 86_400_000;
  await db.prepare("DELETE FROM coach_requests WHERE created_at < ?").bind(since).run();
  const id = crypto.randomUUID();
  const result = await db.prepare("INSERT INTO coach_requests (id, session_id, action, status, created_at) SELECT ?, ?, ?, 'pending', ? WHERE (SELECT COUNT(*) FROM coach_requests WHERE session_id = ? AND created_at > ?) < 12 AND (SELECT COUNT(*) FROM coach_requests WHERE session_id = ? AND status IN ('pending', 'success') AND created_at > ?) < 6 AND (SELECT COUNT(*) FROM coach_requests WHERE created_at > ?) < 120")
    .bind(id, sessionId, action, Date.now(), sessionId, since, sessionId, since, since).run();
  return result.meta.changes ? id : null;
}

export async function finishAi(id: string, success: boolean): Promise<void> {
  await database().prepare("UPDATE coach_requests SET status = ? WHERE id = ?").bind(success ? "success" : "failed", id).run();
}

// The judgement-heavy calls (which business fits, who to email, what to say) run on Opus.
export const TOP_MODEL = "claude-opus-5-5";
type AiOptions = { model?: string; effort?: AiEffort; maxTokens?: number; timeoutMs?: number };

export async function structuredAi(name: string, schema: Record<string, unknown>, content: AiContent[], instructions: string, options: AiOptions = {}): Promise<unknown> {
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (!key) throw new Error("AI is not configured.");
  const effort = options.effort || effortForAction(name);
  const model = options.model || env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
  const maxTokens = options.maxTokens || (name.startsWith("creator_strategy") ? 5000 : effort === "medium" ? 3000 : 2048);
  const opus = model === TOP_MODEL;
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`, "anthropic-version": "2026-10-21", "content-type": "application/json",
      // If Opus declines on safety grounds, the API reruns the request on a fallback model in the same call.
      ...(opus ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {}),
      ...(env.ANTHROPIC_WORKSPACE_ID ? { "anthropic-workspace-id": env.ANTHROPIC_WORKSPACE_ID.trim() } : {}),
    },
    body: JSON.stringify({ ...structuredRequest(model, schema, content, instructions, maxTokens, effort), ...(opus ? { fallbacks: "default" } : {}) }),
    signal: AbortSignal.timeout(options.timeoutMs || 45_000),
  });
  if (!response.ok) throw new Error(`Claude request failed (HTTP ${response.status}).`);
  return parseStructuredResponse(await response.json());
}
