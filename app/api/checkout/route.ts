import { env } from "cloudflare:workers";

export async function GET() {
  const url = env.PAYMENT_LINK_URL;
  if (!url?.startsWith("https://buy.stripe.com/")) return new Response("Checkout is not configured yet.", { status: 503 });
  return Response.redirect(url, 302);
}
