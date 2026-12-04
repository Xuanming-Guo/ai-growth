import { env } from "cloudflare:workers";

/** Checkout stays off until PAYMENT_LINK_URL is set (the team switches charging on when the product is ready). */
export function paymentLink(): string | null {
  const url = env.PAYMENT_LINK_URL?.trim();
  return url?.startsWith("https://buy.stripe.com/") ? url : null;
}
