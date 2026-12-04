import { env } from "cloudflare:workers";
import { apiJson } from "@/lib/server";
import { paymentLink } from "@/lib/payment";

export async function GET() {
  return apiJson({ paymentEnabled: Boolean(paymentLink()), aiEnabled: Boolean(env.ANTHROPIC_API_KEY?.trim()), youtubeEnabled: Boolean(env.YOUTUBE_API_KEY?.trim()), voiceTranscriptionEnabled: Boolean(env.OPENAI_TRANSCRIPTION_API_KEY?.trim()) });
}
