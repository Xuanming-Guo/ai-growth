import { env } from "cloudflare:workers";
import { apiJson } from "@/lib/server";

export async function GET() {
  return apiJson({ paymentEnabled: Boolean(env.PAYMENT_LINK_URL?.startsWith("https://buy.stripe.com/")), aiEnabled: Boolean(env.ANTHROPIC_API_KEY?.trim()), youtubeEnabled: Boolean(env.YOUTUBE_API_KEY?.trim()), voiceTranscriptionEnabled: Boolean(env.OPENAI_TRANSCRIPTION_API_KEY?.trim()) });
}
