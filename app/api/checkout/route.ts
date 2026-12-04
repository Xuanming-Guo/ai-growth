import { getAccount } from "@/lib/auth";
import { paymentLink } from "@/lib/payment";

/** Sends the visitor to Stripe; a signed-in account is attached so each payment can be matched to a user. */
export async function GET(request: Request) {
  const link = paymentLink();
  if (!link) return new Response("Checkout is not configured yet.", { status: 503 });
  const url = new URL(link);
  const account = await getAccount(request).catch(() => null);
  if (account) {
    url.searchParams.set("client_reference_id", account.id);
    url.searchParams.set("prefilled_email", account.email);
  }
  return Response.redirect(url.toString(), 302);
}
