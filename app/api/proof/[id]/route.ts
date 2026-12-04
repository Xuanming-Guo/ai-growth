import { proofById } from "@/lib/proof-data";
import { apiJson } from "@/lib/server";

/** Public proof card, for sharing. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  if (!/^[0-9a-f-]{36}$/.test(id)) return apiJson({ error: "Card not found." }, 404);
  const card = await proofById(id);
  return card ? apiJson(card) : apiJson({ error: "Card not found." }, 404);
}
