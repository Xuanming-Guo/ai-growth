import { allowAuthAttempt, createLogin, passwordHash, randomHex, transferBrowserReels, validEmail, validPassword } from "@/lib/auth";
import { apiJson, database, sameOrigin } from "@/lib/server";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return apiJson({ error: "Invalid request origin." }, 403);
  if (Number(request.headers.get("content-length")) > 2048) return apiJson({ error: "Please keep these details short." }, 413);
  const body = await request.json().catch(() => null) as { name?: unknown; email?: unknown; password?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = validEmail(body?.email);
  if (!name || name.length > 60 || !email || !validPassword(body?.password)) return apiJson({ error: "Enter your name, a valid email and a password of 12–128 characters." }, 400);
  if (!(await allowAuthAttempt(request, email, "register"))) return apiJson({ error: "Too many attempts. Try again later." }, 429);
  const salt = randomHex(16);
  const account = { id: crypto.randomUUID(), name, email };
  const hash = await passwordHash(body.password, salt);
  try {
    await database().prepare("INSERT INTO auth_accounts (id, email, name, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(account.id, email, name, hash, salt, Date.now()).run();
  } catch (cause) {
    if (cause instanceof Error && /UNIQUE constraint failed/i.test(cause.message)) return apiJson({ error: "Could not create this account. If you signed up already, sign in instead." }, 409);
    throw cause;
  }
  const login = await createLogin(request, account);
  await transferBrowserReels(request, account);
  return apiJson({ account }, 201, login.cookie);
}
