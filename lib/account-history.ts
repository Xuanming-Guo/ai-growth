type HistoricalPost = { caption: string; views: number | null; postedAt?: number | null; analysisJson?: string | null };

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

/** Compact measurements across the whole accessible listing, for a bounded research prompt. */
export function accountHistorySignals(posts: HistoricalPost[]) {
  const validViews = (post: HistoricalPost): post is HistoricalPost & { views: number } =>
    typeof post.views === "number" && Number.isFinite(post.views) && post.views >= 0;
  const allViews = posts.filter(validViews).map((post) => post.views);
  const recentViews = posts.slice(0, 10).filter(validViews).map((post) => post.views);
  const timestamps = posts.map((post) => post.postedAt).filter((time): time is number =>
    typeof time === "number" && Number.isFinite(time) && time > 0);
  const hashtags = new Map<string, number>();
  for (const post of posts) {
    const unique = new Set([...post.caption.matchAll(/#([\p{L}\p{N}_]{2,30})/gu)].map((match) => match[1].toLocaleLowerCase()));
    for (const tag of unique) hashtags.set(tag, (hashtags.get(tag) || 0) + 1);
  }
  return {
    accessiblePosts: posts.length,
    postsWithViews: allViews.length,
    medianViews: median(allViews),
    recentTenMedianViews: median(recentViews),
    bestViews: allViews.length ? Math.max(...allViews) : null,
    oldestPostDate: timestamps.length ? new Date(Math.min(...timestamps)).toISOString().slice(0, 10) : null,
    newestPostDate: timestamps.length ? new Date(Math.max(...timestamps)).toISOString().slice(0, 10) : null,
    postsWithSampledVisuals: posts.filter((post) => Boolean(post.analysisJson)).length,
    repeatedHashtags: [...hashtags].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tag, count]) => ({ tag, count })),
  };
}
