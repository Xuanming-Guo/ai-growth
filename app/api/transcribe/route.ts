import { env } from "cloudflare:workers";
import { apiJson, sameOrigin, session } from "@/lib/server";
import { finishAi, reserveAi } from "@/lib/ai";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (!env.OPENAI_TRANSCRIPTION_API_KEY) return apiJson({ error: "Server voice transcription is not configured. You can type your idea now." }, 503);
  if (Number(request.headers.get("content-length")) > 6 * 1024 * 1024) return apiJson({ error: "Keep the voice note under 30 seconds." }, 413);
  const form = await request.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof File) || audio.size < 100 || audio.size > 5 * 1024 * 1024 || !["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "video/webm", "video/mp4"].includes(audio.type)) return apiJson({ error: "Record a short voice note and try again." }, 400);
  const visitor = session(request);
  const reservation = await reserveAi(visitor.id, "transcribe");
  if (!reservation) return apiJson({ error: "AI limit reached today. Type your idea instead." }, 429, visitor.cookie);
  try {
    const body = new FormData();
    body.set("model", "gpt-transcribe");
    body.set("file", audio, audio.name || "idea.webm");
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { authorization: `Bearer ${env.OPENAI_TRANSCRIPTION_API_KEY}` }, body, signal: AbortSignal.timeout(25_000) });
    if (!response.ok) throw new Error("Could not transcribe your voice note.");
    const result = await response.json() as { text?: unknown };
    const text = typeof result.text === "string" ? result.text.trim().slice(0, 500) : "";
    if (!text) throw new Error("Could not hear a clear idea. Try typing it instead.");
    await finishAi(reservation, true);
    return apiJson({ text }, 200, visitor.cookie);
  } catch (error) {
    await finishAi(reservation, false).catch(() => {});
    return apiJson({ error: error instanceof Error ? error.message : "Voice input is unavailable. Type your idea instead." }, 502, visitor.cookie);
  }
}
