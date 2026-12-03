import { allowAuthAttempt, createLogin, transferBrowserReels, validEmail, verifyPassword } from "@/lib/auth";
import { apiJson, database, sameOrigin } from "@/lib/server";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 2048) return apiJson({ error: "Could not sign in." }, 400);
  const body = await request.json().catch(() => null) as { email?: unknown; password?: unknown } | null;
  const email = validEmail(body?.email);
  const password = body?.password;
  if (!email || typeof password !== "string" || password.length > 128) return apiJson({ error: "Email or password is incorrect." }, 401);
  if (!(await allowAuthAttempt(request, email, "login"))) return apiJson({ error: "Too many attempts. Try again later." }, 429);
  const row = await database().prepare("SELECT id, email, name, password_hash AS passwordHash, password_salt AS passwordSalt FROM auth_accounts WHERE email = ?")
    .bind(email).first<{ id: string; email: string; name: string; passwordHash: string; passwordSalt: string }>();
  const passwordMatches = await verifyPassword(password, row?.passwordSalt || "0".repeat(32), row?.passwordHash || "0".repeat(64));
  if (!row || !passwordMatches) return apiJson({ error: "Email or password is incorrect." }, 401);
  const account = { id: row.id, email: row.email, name: row.name };
  const login = await createLogin(request, account);
  await transferBrowserReels(request, account);
  return apiJson({ account }, 200, login.cookie);
}
