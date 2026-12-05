// The largest bounded listing has 13 batches (indexes 0–12). This terminal
// value records a completed attempt without needing a second scan-status field.
export const HISTORY_ATTEMPT_FINISHED = 14;

export const publicHistoryQueueSql = "SELECT handle, requested_at AS requestedAt, next_batch_index AS nextBatchIndex FROM public_tiktok_scans WHERE status = 'queued' OR (status = 'ready' AND listing_finished = 0 AND next_batch_index < 14) ORDER BY CASE WHEN status = 'queued' THEN 0 ELSE 1 END, requested_at ASC LIMIT 2";

export function publicHistoryStatus(scan: { status: string; listingFinished: number; nextBatchIndex: number; postCount: number }): "pending" | "complete" | "partial" | "unavailable" {
  if (scan.status === "unavailable") return "unavailable";
  if (scan.listingFinished) return "complete";
  if (scan.postCount >= 500 || scan.nextBatchIndex >= HISTORY_ATTEMPT_FINISHED) return "partial";
  return "pending";
}
