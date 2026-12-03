export type LeaderboardRow = {
  id: string;
  name: string;
  title: string;
  instagramUrl: string;
  hasThumbnail: number;
  viewCount: number | null;
  metricSource: string;
  publishedAt: number;
};

/** Public gallery responses are allowlisted because goals can contain private details. */
export function publicLeaderboardReel(row: LeaderboardRow) {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    instagramUrl: row.instagramUrl,
    hasThumbnail: row.hasThumbnail,
    viewCount: row.viewCount,
    metricSource: row.metricSource,
    publishedAt: row.publishedAt,
  };
}
