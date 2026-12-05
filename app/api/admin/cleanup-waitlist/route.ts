import { env } from "cloudflare:workers";
import { authorizedMonitorRun } from "@/lib/github-monitor-identity";
import { apiJson, database } from "@/lib/server";

// One-time cleanup of explicitly approved test signups. Targets live only in
// the temporary Site secret, never in this public repository.
export async function POST(request: Request) {
  if (!await authorizedMonitorRun(request)) return apiJson({ error: "Unauthorized." }, 401);
  let body: unknown;
  try { body = await request.json(); } catch { return apiJson({ error: "Invalid request." }, 400); }
  if (!body || typeof body !== "object" || (body as { confirm?: unknown }).confirm !== "delete approved waitlist test rows") {
    return apiJson({ error: "Invalid request." }, 400);
  }
  let targets: unknown;
  try { targets = JSON.parse(env.WAITLIST_CLEANUP_TARGETS || ""); } catch { return apiJson({ error: "Cleanup is unavailable." }, 503); }
  if (!Array.isArray(targets) || targets.length !== 4 ||
    !targets.every((pair) => Array.isArray(pair) && pair.length === 2 &&
      typeof pair[0] === "string" && pair[0].length <= 254 &&
      Number.isSafeInteger(pair[1]) && pair[1] > 0)) {
    return apiJson({ error: "Cleanup is unavailable." }, 503);
  }
  try {
    const bindings = targets.flat() as (string | number)[];
    const where = targets.map(() => "(email = ? AND created_at = ?)").join(" OR ");
    const result = await database().prepare(`DELETE FROM pilot_interest WHERE ${where}`).bind(...bindings).run();
    return apiJson({ deleted: result.meta.changes });
  } catch { return apiJson({ error: "Cleanup failed." }, 503); }
}
