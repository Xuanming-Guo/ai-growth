import { apiJson, database, safeId, sameOrigin, session } from "@/lib/server";
import { canonicalScoutUrl, scoutSubmission } from "@/lib/scout";

const maxBodyBytes = 12_000;
const consentVersion = "human-feed-v1";

async function boundedBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get("content-length")) > maxBodyBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBodyBytes) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return ""; }
}

export async function GET(request: Request) {
  try {
    const visitor = session(request);
    const rows = await database().prepare(`SELECT s.id, s.platform, s.surface, s.interest, s.source, s.completed_at AS completedAt,
      (SELECT COUNT(*) FROM scout_impressions i WHERE i.scout_session_id = s.id) AS postCount
      FROM scout_sessions s WHERE s.session_id = ? ORDER BY s.completed_at DESC LIMIT 20`)
      .bind(visitor.id).all();
    return apiJson({ sessions: rows.results || [] }, 200, visitor.cookie);
  } catch { return apiJson({ error: "Could not load your scouting sessions." }, 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  let raw: string | null;
  try { raw = await boundedBody(request); } catch { return apiJson({ error: "Could not read the submission." }, 400); }
  if (raw === null) return apiJson({ error: "Submission is too large." }, 413);
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return apiJson({ error: "Invalid submission." }, 400); }
  const parsed = scoutSubmission.safeParse(input);
  if (!parsed.success) return apiJson({ error: parsed.error.issues[0]?.message || "Check the ten posts and try again." }, 400);
  const data = parsed.data, now = Date.now();
  if (data.observations.some((item) => item.observedAt < now - 2 * 3_600_000 || item.observedAt > now + 60_000)) {
    return apiJson({ error: "This session took too long. Please record a fresh set of ten posts." }, 400);
  }
  try {
    const db = database(), visitor = session(request);
    const day = new Date(now).toISOString().slice(0, 10);
    const attempts = await db.prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts")
      .bind(`scout_submit:${visitor.id}:${day}`, now).first<{ attempts: number }>();
    if ((attempts?.attempts || 0) > 3) return apiJson({ error: "Three scouting sessions per visitor are available today." }, 429, visitor.cookie);
    const id = crypto.randomUUID();
    const surface = data.platform === "tiktok" ? "for_you" : data.platform === "instagram" ? "reels" : "shorts";
    const statements = [db.prepare(`INSERT INTO scout_sessions
      (id, session_id, platform, surface, interest, source, consent_version, started_at, completed_at)
      VALUES (?, ?, ?, ?, ?, 'participant_reported', ?, ?, ?)`)
      .bind(id, visitor.id, data.platform, surface, data.interest, consentVersion, data.observations[0].observedAt, now)];
    for (const item of data.observations) {
      statements.push(db.prepare(`INSERT INTO scout_impressions
        (id, scout_session_id, ordinal, note, public_url, dwell_bucket, skipped, observed_at, source)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'participant_reported')`)
        .bind(crypto.randomUUID(), id, item.ordinal, item.note, item.url ? canonicalScoutUrl(data.platform, item.url) : null,
          item.dwell, item.skipped ? 1 : 0, item.observedAt));
    }
    await db.batch(statements);
    return apiJson({ id, postCount: 10, source: "participant_reported" }, 201, visitor.cookie);
  } catch { return apiJson({ error: "Could not save this session. Please try again." }, 503); }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!safeId(id)) return apiJson({ error: "Invalid session ID." }, 400);
  try {
    const db = database(), visitor = session(request);
    const owned = await db.prepare("SELECT id FROM scout_sessions WHERE id = ? AND session_id = ?").bind(id, visitor.id).first();
    if (!owned) return apiJson({ error: "Session not found." }, 404);
    await db.batch([
      db.prepare("DELETE FROM scout_impressions WHERE scout_session_id = ?").bind(id),
      db.prepare("DELETE FROM scout_sessions WHERE id = ? AND session_id = ?").bind(id, visitor.id),
    ]);
    return apiJson({ deleted: true });
  } catch { return apiJson({ error: "Could not delete this session." }, 503); }
}
