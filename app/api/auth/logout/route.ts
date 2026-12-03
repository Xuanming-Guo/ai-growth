import { endLogin } from "@/lib/auth";
import { apiJson, sameOrigin } from "@/lib/server";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  return apiJson({ ok: true }, 200, await endLogin(request));
}
