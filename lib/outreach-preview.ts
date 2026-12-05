/** Only the visible preview crosses the wire for an unpaid creator. */
export function protectOutreachDraft(draft: string, fullDraftAccess: boolean): {
  draftPreview: string; draftLocked: boolean; draft?: string;
} {
  const firstSixLines = draft.split(/\r?\n/).slice(0, 6).join("\n");
  // Very short generated messages should still withhold a meaningful part.
  const draftPreview = firstSixLines.length < draft.length ? firstSixLines
    : draft.slice(0, Math.max(0, Math.floor(draft.length / 2)));
  return { draftPreview, draftLocked: !fullDraftAccess,
    ...(fullDraftAccess ? { draft } : {}) };
}
