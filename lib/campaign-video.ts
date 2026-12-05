/** Reject any footage ID the planner did not receive as an inspected source. */
export function selectedCampaignSource<T extends { videoId: string }>(id: string, inspected: T[]): T | null | undefined {
  if (!id) return null; // A text-only cut is valid when no footage fits the brief.
  return inspected.find((post) => post.videoId === id);
}
