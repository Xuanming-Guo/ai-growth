import { validEmail } from "@/lib/auth";
import { apiJson, database, sameOrigin } from "@/lib/server";

/** A brand asking to run a paid creator challenge: stored as a letter of intent for the team to follow up. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const text = (key: string, max: number) => typeof body?.[key] === "string" ? (body[key] as string).trim().slice(0, max) : "";
  const company = text("company", 80), email = text("email", 254).toLowerCase(), niche = text("niche", 60), budget = text("budget", 40), note = text("note", 400);
  if (company.length < 2 || !validEmail(email) || !budget) return apiJson({ error: "Add your company, a work email and a budget range." }, 400);
  await database().prepare("INSERT INTO brand_interest (id, company, email, niche, budget, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), company, email, niche, budget, note, Date.now()).run();
  return apiJson({ ok: true }, 201);
}
