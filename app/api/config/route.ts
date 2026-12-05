import { env } from "cloudflare:workers";
import { apiJson } from "@/lib/server";

export async function GET() {
  const creatorSubscriptionConfigured = Boolean(env.STRIPE_SECRET_KEY?.trim() && /^price_[A-Za-z0-9]+$/.test(env.STRIPE_SUBSCRIPTION_PRICE_ID?.trim() || "") && env.STRIPE_WEBHOOK_SECRET?.trim() && /^https:\/\/billing\.stripe\.com\//.test(env.STRIPE_PORTAL_LOGIN_URL?.trim() || ""));
  return apiJson({ creatorSubscriptionConfigured, aiEnabled: Boolean(env.ANTHROPIC_API_KEY?.trim()), youtubeEnabled: Boolean(env.YOUTUBE_API_KEY?.trim()), voiceTranscriptionEnabled: Boolean(env.OPENAI_TRANSCRIPTION_API_KEY?.trim()) });
}
