import { validEmail } from "@/lib/auth";
import { makeCode } from "@/lib/campaign";
import { publicCampaign, sha256, type Campaign } from "@/lib/campaign-data";
import { apiJson, database, sameOrigin } from "@/lib/server";

/** Open campaigns creators can join, newest first. */
export async function GET() {
  const rows = await database().prepare("SELECT id, business, area, brief, offer, code, rate_pence AS ratePence, budget_pence AS budgetPence, contact_email AS contactEmail, redemptions, created_at AS createdAt FROM campaigns ORDER BY created_at DESC LIMIT 20").all<Campaign>();
  const list = await Promise.all((rows.results || []).map(publicCampaign));
  return apiJson({ campaigns: list.filter((campaign) => campaign.budgetLeftPence > 0).map(({ code: _code, ...rest }) => rest) });
}

/** A local business creates a campaign. No account: the private report link is the key. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const text = (key: string, max: number) => typeof body?.[key] === "string" ? (body[key] as string).trim().slice(0, max) : "";
  const pence = (key: string) => Math.round(Number(body?.[key]) * 100);
  const business = text("business", 80), area = text("area", 60) || "Manchester", brief = text("brief", 400), offer = text("offer", 160), email = text("email", 254).toLowerCase();
  const ratePence = pence("ratePounds"), budgetPence = pence("budgetPounds");
  if (business.length < 2 || brief.length < 10 || offer.length < 3 || !validEmail(email)) return apiJson({ error: "Add your business name, what to post, an offer for viewers and an email." }, 400);
  if (!(ratePence >= 100 && ratePence <= 5000)) return apiJson({ error: "Set a rate between £1 and £50 per 1,000 views." }, 400);
  if (!(budgetPence >= 1000 && budgetPence <= 1_000_000)) return apiJson({ error: "Set a budget between £10 and £10,000." }, 400);
  const id = crypto.randomUUID();
  const ownerKey = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const code = typeof body?.code === "string" && /^[A-Za-z0-9]{3,12}$/.test(body.code) ? body.code.toUpperCase() : makeCode(business);
  await database().prepare("INSERT INTO campaigns (id, business, area, brief, offer, code, rate_pence, budget_pence, contact_email, owner_key_hash, redemptions, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)")
    .bind(id, business, area, brief, offer, code, ratePence, budgetPence, email, await sha256(ownerKey), Date.now()).run();
  return apiJson({ id, ownerKey, code }, 201);
}
