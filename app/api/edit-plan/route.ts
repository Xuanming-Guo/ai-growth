import { env } from "cloudflare:workers";
import { apiJson, sameOrigin, session } from "@/lib/server";
import { finishAi, reserveAi, structuredAi, type AiContent } from "@/lib/ai";
import { applyTrimOverrides, editSchema, starterEdit, storyboardSchema, validEdit, withOpeningHook } from "@/lib/storyboard";

const cut = { type: "object", properties: { sourceIndex: { type: "integer" }, start: { type: "number" }, end: { type: "number" }, overlay: { type: "string" } }, required: ["sourceIndex", "start", "end", "overlay"], additionalProperties: false };
const schema = { type: "object", properties: { cuts: { type: "array", items: cut, minItems: 2, maxItems: 6 } }, required: ["cuts"], additionalProperties: false };
type Filmstrip = { image: string; timestamps: number[] };

function validFilmstrips(value: unknown, durations: number[]): value is Filmstrip[] {
  return Array.isArray(value) && value.length === durations.length && value.every((strip, index) =>
    strip && typeof strip === "object" && typeof strip.image === "string" &&
    strip.image.length < 220_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(strip.image) &&
    Array.isArray(strip.timestamps) && strip.timestamps.length === 12 &&
    strip.timestamps.every((second: unknown, frame: number) => typeof second === "number" && Number.isFinite(second) &&
      second >= 0 && second < durations[index] && (frame === 0 || second > strip.timestamps[frame - 1])));
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 1_500_000) return apiJson({ error: "Video previews are too large." }, 413);
  const raw = await request.text().catch(() => "");
  if (!raw || raw.length > 1_500_000) return apiJson({ error: "Invalid edit request." }, 400);
  let body: { storyboard?: unknown; durations?: unknown; filmstrips?: unknown; starts?: unknown; locked?: unknown; ends?: unknown };
  try { body = JSON.parse(raw); } catch { return apiJson({ error: "Invalid edit request." }, 400); }
  const storyboard = storyboardSchema.safeParse(body.storyboard);
  const durations = body.durations;
  if (!storyboard.success || !Array.isArray(durations) || durations.length !== storyboard.data.shots.length || durations.some((n) => typeof n !== "number" || !Number.isFinite(n) || n < 2 || n > 120)) return apiJson({ error: "Add one playable video for each planned shot." }, 400);
  const count = durations.length;
  const starts = body.starts === undefined ? Array(count).fill(0) : body.starts;
  const locked = body.locked === undefined ? Array(count).fill(false) : body.locked;
  const ends = body.ends === undefined ? Array(count).fill(null) : body.ends;
  if (!Array.isArray(starts) || starts.length !== count || starts.some((n, index) => typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > durations[index] - .3) ||
    !Array.isArray(locked) || locked.length !== count || locked.some((value) => typeof value !== "boolean") ||
    !Array.isArray(ends) || ends.length !== count || ends.some((n, index) => n !== null && (typeof n !== "number" || !Number.isFinite(n) || n <= starts[index] + .2 || n > durations[index] || n - starts[index] > 30))) return apiJson({ error: "Choose valid start and end points for each clip." }, 400);
  const visitor = session(request);
  const fallback = starterEdit(storyboard.data, durations, starts, ends);
  if (!env.ANTHROPIC_API_KEY?.trim()) return apiJson({ edit: fallback, source: "starter" }, 200, visitor.cookie);
  if (!validFilmstrips(body.filmstrips, durations)) return apiJson({ edit: fallback, source: "starter", notice: "Video timeline previews were unavailable, so an editable starter cut is ready." }, 200, visitor.cookie);
  const reservation = await reserveAi(visitor.id, "edit");
  if (!reservation) return apiJson({ edit: fallback, source: "starter", notice: "AI is at capacity, so a starter cut is ready." }, 200, visitor.cookie);
  try {
    const content: AiContent[] = [{ type: "input_text", text: `Storyboard (suggested seconds are estimates, not cut limits): ${JSON.stringify(storyboard.data)}. Actual source durations in seconds: ${JSON.stringify(durations)}. Creator-locked starts (null means choose): ${JSON.stringify(starts.map((start, index) => locked[index] ? start : null))}. Creator-locked ends (null means choose): ${JSON.stringify(ends)}. Each following image is a chronological 3-column by 4-row contact sheet of one uploaded video. Read printed timestamps left to right, then top to bottom.` }];
    body.filmstrips.forEach((strip, sourceIndex) => content.push(
      { type: "input_text", text: `Source clip ${sourceIndex}, planned action: ${storyboard.data.shots[sourceIndex].instruction}. Sampled times in seconds: ${strip.timestamps.join(", ")}.` },
      { type: "input_image", image_url: strip.image, detail: "low" },
    ));
    const result = await structuredAi("reel_edit_recipe", schema, content, "Act as a practical short-form editor. Inspect the chronological frames of every actual uploaded clip and use each source exactly once. Choose a sequence that fits the opening hook and story. For every source, choose the actual in and out points around the visible action, avoiding empty lead-in, setup, and trailing dead time when possible. Adapt duration to the footage rather than forcing the storyboard's suggested seconds. Respect creator-locked starts and ends, which may be longer than your preferred cut. Aim for 0.3-12 seconds per shot; total final duration must be 4-60 seconds. You only see sampled stills, not continuous motion or audio, so treat boundaries between samples as estimates. Use concise on-screen text and return only JSON.");
    const suggested = editSchema.safeParse(result);
    const edit = suggested.success ? editSchema.safeParse(withOpeningHook(applyTrimOverrides(suggested.data, durations, starts, locked, ends), storyboard.data.hook)) : suggested;
    if (!edit.success || !validEdit(edit.data, durations)) throw new Error("Invalid edit recipe.");
    await finishAi(reservation, true);
    return apiJson({ edit: edit.data, source: "ai" }, 200, visitor.cookie);
  } catch (cause) {
    console.warn("AI edit fallback:", cause instanceof Error ? cause.message : "unknown error");
    await finishAi(reservation, false).catch(() => {});
    return apiJson({ edit: fallback, source: "starter", notice: "AI editing guidance was unavailable; an editable starter cut is ready." }, 200, visitor.cookie);
  }
}
