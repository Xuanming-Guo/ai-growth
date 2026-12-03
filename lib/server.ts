import { env } from "cloudflare:workers";
import { sameOriginRequest } from "./request-policy";

export function database(): D1Database {
  if (!env.DB) throw new Error("Database binding is missing");
  return env.DB;
}

export function bucket(): R2Bucket {
  if (!env.BUCKET) throw new Error("Video storage binding is missing");
  return env.BUCKET;
}

export function session(request: Request): { id: string; cookie?: string } {
  const existing = request.headers.get("cookie")?.match(/(?:^|;\s*)sw_session=([a-f0-9-]{36})(?:;|$)/)?.[1];
  if (existing) return { id: existing };
  const id = crypto.randomUUID();
  return {
    id,
    cookie: `sw_session=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=15552000${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`,
  };
}

export function sameOrigin(request: Request): boolean {
  return sameOriginRequest(request);
}

export function apiJson(data: unknown, status = 200, cookie?: string): Response {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  if (cookie) headers.set("set-cookie", cookie);
  return new Response(JSON.stringify(data), { status, headers });
}

export function textField(form: FormData, name: string, max: number): string | null {
  const value = form.get(name);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
}

export function optionalTextField(form: FormData, name: string, max: number): string | null {
  const value = form.get(name);
  if (value === null) return "";
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : null;
}

export function emailField(form: FormData): string | null {
  const email = textField(form, "email", 254)?.toLowerCase();
  return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function videoField(form: FormData): File | null {
  const video = form.get("video");
  if (!(video instanceof File)) return null;
  if (video.size < 1 || video.size > 30 * 1024 * 1024) return null;
  if (!["video/mp4", "video/webm", "video/quicktime", "video/x-m4v"].includes(video.type)) return null;
  return video;
}

export function videoKey(id: string, side: "a" | "b", type: string): string {
  const ext = type === "video/quicktime" ? "mov" : type === "video/webm" ? "webm" : "mp4";
  // A unique key prevents two simultaneous challengers from overwriting one another's file.
  return `${id}/${side}-${crypto.randomUUID()}.${ext}`;
}

export async function validVideoSignature(video: File): Promise<boolean> {
  const bytes = new Uint8Array(await video.slice(0, 12).arrayBuffer());
  if (video.type === "video/webm") return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  return bytes.length >= 8 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp";
}

export function safeId(id: string): boolean {
  return /^[a-f0-9-]{36}$/.test(id);
}
