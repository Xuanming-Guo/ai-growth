import { safeBusinessWebsite, tiktokAccount } from "@/lib/monitor";
import { safeId } from "@/lib/server";
import { protectOutreachDraft } from "@/lib/outreach-access";

export type DealStatus = "draft" | "sent" | "replied" | "agreed" | "paid" | "closed";

export type DealRow = {
  id: string;
  platform: "tiktok" | "instagram";
  creatorHandle: string;
  business: string;
  website: string;
  contactEmail: string | null;
  contactSourceUrl: string | null;
  pitch: string;
  status: DealStatus;
  createdAt: number;
  updatedAt: number;
};

export const dealSelect = "SELECT id, platform, creator_handle AS creatorHandle, business, website, contact_email AS contactEmail, contact_source_url AS contactSourceUrl, pitch, status, created_at AS createdAt, updated_at AS updatedAt FROM creator_deals";

export function dealResponse(row: DealRow, fullDraftAccess: boolean) {
  const protectedDraft = protectOutreachDraft(row.pitch, fullDraftAccess);
  return { ...row, pitch: protectedDraft.draft ?? protectedDraft.draftPreview,
    pitchPreview: protectedDraft.draftPreview, pitchLocked: protectedDraft.draftLocked,
    statusSource: "self_reported" as const, contactEmailSource: row.contactEmail ? "provided_unverified" as const : null };
}

export async function readDealInput(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get("content-length")) > 8_000) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 8_000) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const text = new TextDecoder().decode(bytes);
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}

function plainText(value: unknown, min: number, max: number): string | null {
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result.length >= min && result.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(result) ? result : null;
}

export function validContactEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email)) return null;
  return email;
}

export function parseNewDeal(value: Record<string, unknown>) {
  const platform = value.platform;
  if (platform !== "tiktok" && platform !== "instagram") return null;
  const rawHandle = plainText(value.creatorHandle, 1, 120);
  const creatorHandle = rawHandle && (platform === "tiktok" ? tiktokAccount(rawHandle) : /^@?[a-zA-Z0-9._]{1,30}$/.test(rawHandle) ? rawHandle.replace(/^@/, "").toLowerCase() : null);
  const business = plainText(value.business, 2, 100);
  const website = safeBusinessWebsite(value.website);
  const pitch = plainText(value.pitch, 20, 3_000);
  const contactEmail = value.contactEmail == null || value.contactEmail === "" ? null : validContactEmail(value.contactEmail);
  const contactSourceUrl = value.contactSourceUrl == null || value.contactSourceUrl === "" ? null : safeBusinessWebsite(value.contactSourceUrl);
  if (!creatorHandle || !business || !website || !pitch || (value.contactEmail && !contactEmail) || (value.contactSourceUrl && !contactSourceUrl) || (contactEmail && !contactSourceUrl)) return null;
  return { platform, creatorHandle, business, website, pitch, contactEmail, contactSourceUrl };
}

export function validDealId(value: string): boolean { return safeId(value); }

export function validPitch(value: unknown): string | null { return plainText(value, 20, 3_000); }

const next: Record<DealStatus, DealStatus[]> = {
  draft: ["sent", "closed"], sent: ["replied", "closed"], replied: ["agreed", "closed"],
  agreed: ["paid", "closed"], paid: [], closed: [],
};
export function validTransition(from: DealStatus, to: unknown): to is DealStatus {
  return typeof to === "string" && next[from]?.includes(to as DealStatus) || false;
}
