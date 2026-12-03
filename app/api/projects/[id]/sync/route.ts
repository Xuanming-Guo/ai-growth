import { apiJson, safeId, sameOrigin } from "@/lib/server";
import { projectOwner } from "@/lib/auth";
import { instagramConfigured, syncInstagramProject } from "@/lib/instagram";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (!instagramConfigured()) return apiJson({ error: "Instagram insights are not configured yet." }, 503);
  const { id } = await context.params;
  if (!safeId(id)) return apiJson({ error: "Reel not found." }, 404);
  if (!request.headers.get("cookie")?.includes("sw_session=") && !request.headers.get("cookie")?.includes("sw_auth=")) return apiJson({ error: "Sign in or open your private tracking link." }, 403);
  try {
    const result = await syncInstagramProject(id, (await projectOwner(request)).id);
    return apiJson(result);
  } catch (cause) {
    return apiJson({ error: cause instanceof Error ? cause.message : "Could not sync Instagram insights." }, 400);
  }
}
