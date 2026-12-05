import { env } from "cloudflare:workers";
import { getAccount } from "@/lib/auth";
import { apiJson, database, sameOrigin } from "@/lib/server";
import { stripeApi, stripeHostedUrl } from "@/lib/stripe-billing";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const account = await getAccount(request);
  if (!account) return apiJson({ error: "Sign in to manage billing." }, 401);
  const secret = env.STRIPE_SECRET_KEY?.trim();
  if (!secret) return apiJson({ error: "Billing is not configured." }, 503);
  const customer = await database().prepare("SELECT stripe_customer_id AS id FROM billing_customers WHERE account_id = ?").bind(account.id).first<{ id: string }>();
  if (!customer) return apiJson({ error: "No billing account found." }, 404);
  try {
    const result = await stripeApi(secret, "billing_portal/sessions", new URLSearchParams({ customer: customer.id, return_url: `${new URL(request.url).origin}/create` }));
    const url = stripeHostedUrl(result.url, "billing.stripe.com");
    if (!url) throw new Error("Invalid portal URL");
    return apiJson({ url });
  } catch (cause) {
    console.warn("Stripe portal failed:", cause instanceof Error ? cause.name : "unknown");
    return apiJson({ error: "Could not open the billing portal." }, 502);
  }
}
