import { env } from "cloudflare:workers";
import { database, safeId } from "@/lib/server";
import { projectOwner } from "@/lib/auth";
import { instagramConfigured } from "@/lib/instagram";

export async function GET(request: Request) {
  if (!instagramConfigured()) return new Response("Instagram insights are not configured yet.", { status: 503 });
  const current = new URL(request.url);
  const redirect = new URL(env.INSTAGRAM_REDIRECT_URI!);
  if (redirect.origin !== current.origin || redirect.pathname !== "/api/instagram/callback") return new Response("Instagram redirect URI is misconfigured.", { status: 503 });
  const projectId = current.searchParams.get("project") || "";
  if (!safeId(projectId)) return new Response("Reel not found.", { status: 404 });
  const visitor = await projectOwner(request);
  if (visitor.cookie && !visitor.account) return new Response("Sign in or open the Reel in the browser where you made it.", { status: 403 });
  const owned = await database().prepare("SELECT id FROM projects WHERE id = ? AND session_id = ? AND instagram_url IS NOT NULL").bind(projectId, visitor.id).first();
  if (!owned) return new Response("Add your published Reel link first.", { status: 403 });
  const state = `${crypto.randomUUID()}.${projectId}`;
  const authorize = new URL("https://www.instagram.com/oauth/authorize");
  authorize.searchParams.set("client_id", env.INSTAGRAM_APP_ID!);
  authorize.searchParams.set("redirect_uri", env.INSTAGRAM_REDIRECT_URI!);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "instagram_business_basic,instagram_business_manage_insights");
  authorize.searchParams.set("state", state);
  const headers = new Headers({ location: authorize.toString(), "cache-control": "no-store", "referrer-policy": "no-referrer" });
  headers.set("set-cookie", `sw_ig_state=${state}; Path=/api/instagram; HttpOnly; SameSite=Lax; Max-Age=600; Secure`);
  return new Response(null, { status: 302, headers });
}
