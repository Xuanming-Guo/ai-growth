export type OutreachAccessState = { signedIn: boolean; configured: boolean; active: boolean };

export function outreachNextStep(access: OutreachAccessState): "sign_in" | "subscribe" | "ready" {
  if (!access.signedIn) return "sign_in";
  return access.configured && !access.active ? "subscribe" : "ready";
}

/** A restored selection is not saved until every server write confirms a deal ID. */
export async function saveDealSelection(
  websites: string[],
  save: (website: string) => Promise<{ id?: string }>,
): Promise<string[]> {
  for (const website of websites) {
    const deal = await save(website);
    if (typeof deal.id !== "string" || !deal.id.trim()) throw new Error("The pitch was not confirmed as saved. Please try again.");
  }
  return [...websites];
}

/** Each paid result type refreshes independently; local matches may be empty. */
export function lockedOutreachKinds(
  access: OutreachAccessState | null,
  leads: Array<{ emailDraftLocked?: boolean }> | null,
  programs: Array<{ applicationDraftLocked?: boolean }> | undefined,
): Array<"business" | "affiliate"> {
  if (!access || outreachNextStep(access) !== "ready") return [];
  return [...(leads?.some((lead) => lead.emailDraftLocked) ? ["business" as const] : []),
    ...(programs?.some((program) => program.applicationDraftLocked) ? ["affiliate" as const] : [])];
}
