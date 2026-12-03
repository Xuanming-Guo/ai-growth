import { database, session } from "./server";

export type Account = { id: string; email: string; name: string };
const sessionLife = 30 * 86_400_000;
// The hosted Workers runtime accepts at most 100,000 PBKDF2 iterations.
const iterations = 100_000;
const encoder = new TextEncoder();

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function bytes(value: string): Uint8Array {
  return new Uint8Array(value.match(/.{2}/g)?.map((part) => parseInt(part, 16)) || []);
}

async function digest(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

export function validEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 12 && value.length <= 128;
}

export async function passwordHash(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new Uint8Array(bytes(salt)), iterations }, key, 256)));
}

export function randomHex(length = 32): string {
  return hex(crypto.getRandomValues(new Uint8Array(length)));
}

export async function verifyPassword(password: string, salt: string, expected: string): Promise<boolean> {
  const actual = bytes(await passwordHash(password, salt));
  const wanted = bytes(expected);
  if (actual.length !== wanted.length) return false;
  let different = 0;
  for (let i = 0; i < actual.length; i++) different |= actual[i] ^ wanted[i];
  return different === 0;
}

export async function getAccount(request: Request): Promise<Account | null> {
  const token = request.headers.get("cookie")?.match(/(?:^|;\s*)sw_auth=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!token) return null;
  return await database().prepare("SELECT a.id, a.email, a.name FROM auth_sessions s JOIN auth_accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_at > ?")
    .bind(await digest(token), Date.now()).first<Account>();
}

export async function projectOwner(request: Request): Promise<{ id: string; account: Account | null; cookie?: string }> {
  const account = await getAccount(request);
  const visitor = session(request);
  return { id: account?.id || visitor.id, account, cookie: visitor.cookie };
}

export async function createLogin(request: Request, account: Account): Promise<{ cookie: string; token: string }> {
  const token = randomHex();
  const now = Date.now();
  await database().prepare("INSERT INTO auth_sessions (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(await digest(token), account.id, now, now + sessionLife).run();
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return { token, cookie: `sw_auth=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionLife / 1000}${secure}` };
}

export async function endLogin(request: Request): Promise<string> {
  const token = request.headers.get("cookie")?.match(/(?:^|;\s*)sw_auth=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (token) await database().prepare("DELETE FROM auth_sessions WHERE token_hash = ?").bind(await digest(token)).run();
  return `sw_auth=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}

export async function transferBrowserReels(request: Request, account: Account): Promise<void> {
  const visitor = session(request);
  if (!request.headers.get("cookie")?.includes("sw_session=")) return;
  await database().prepare("UPDATE projects SET session_id = ? WHERE session_id = ? AND email = ?")
    .bind(account.id, visitor.id, account.email).run();
}

export async function allowAuthAttempt(request: Request, email: string, action: string): Promise<boolean> {
  const ip = request.headers.get("cf-connecting-ip") || session(request).id;
  const now = Date.now();
  const windowStart = now - 15 * 60_000;
  async function count(key: string): Promise<number> {
    const row = await database().prepare("INSERT INTO auth_attempts (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = CASE WHEN window_started_at < ? THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at < ? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts")
      .bind(await digest(key), now, windowStart, windowStart).first<{ attempts: number }>();
    return row?.attempts || 0;
  }
  const emailAttempts = await count(`${action}:email:${email}`);
  const ipAttempts = await count(`${action}:ip:${ip}`);
  // Many hackathon visitors share the venue's public IP. Keep the tighter
  // per-email limit while allowing a room of people to register together.
  return emailAttempts <= (action === "register" ? 5 : 10) && ipAttempts <= (action === "register" ? 120 : 200);
}
