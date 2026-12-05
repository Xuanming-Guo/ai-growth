export type OutreachAccessState = { signedIn: boolean; configured: boolean; active: boolean; demoAccess?: boolean };

/** Server-provided full drafts can be used anonymously during the free demo. */
export function canUseOutreachDrafts(access: OutreachAccessState | null, demoAccess = false): boolean {
  return demoAccess || access?.demoAccess === true || Boolean(access?.signedIn && (access.active || !access.configured));
}

export function outreachNextStep(access: OutreachAccessState): "sign_in" | "subscribe" | "ready" {
  if (!access.signedIn) return "sign_in";
  if (access.demoAccess) return "ready";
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
  if (!canUseOutreachDrafts(access)) return [];
  return [...(leads?.some((lead) => lead.emailDraftLocked) ? ["business" as const] : []),
    ...(programs?.some((program) => program.applicationDraftLocked) ? ["affiliate" as const] : [])];
}
