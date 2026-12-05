import styles from "./monitor.module.css";

export type Discovery = {
  handle: string;
  videoId: string;
  url: string;
  caption: string;
  views: number | null;
  postedAt: number | null;
  firstSeenAt: number;
  lastSeenAt: number;
  sampleMedianViews: number | null;
};

const when = (value: number | null) => value && Number.isFinite(value)
  ? new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
  : "Unknown";

export default function TikTokDiscoveries({ discoveries, lastCheckedAt }: { discoveries: Discovery[]; lastCheckedAt: number | null }) {
  return <section className={styles.section} aria-labelledby="tiktok-discoveries-title">
    <div className={styles.sectionHeading}>
      <div><p className={styles.eyebrow}>AUTOMATIC TIKTOK WATCHLIST</p><h3 id="tiktok-discoveries-title">New from your creators<span className={styles.count}>{discoveries.length}</span></h3></div>
      <p>Last successful profile scan {when(lastCheckedAt)}. View counts are snapshots, not live totals.</p>
    </div>
    {discoveries.length ? <div className={styles.discoveryGrid}>{discoveries.map((video) => {
      const ratio = video.views !== null && video.sampleMedianViews && video.sampleMedianViews > 0 ? video.views / video.sampleMedianViews : null;
      return <article className={styles.discoveryCard} key={video.videoId}>
        <div className={styles.discoveryTop}><span>@{video.handle}</span>{ratio !== null && ratio >= 2 && <strong>{ratio.toFixed(1)}× recent sample</strong>}</div>
        <h4><a href={video.url} target="_blank" rel="noopener noreferrer">{video.caption || "Watch this public TikTok"} ↗</a></h4>
        <div className={styles.discoveryStats}><strong>{video.views === null ? "—" : video.views.toLocaleString("en-GB")}</strong><span>views at last scan</span></div>
        <p className={styles.meta}>Posted {when(video.postedAt)} · Found {when(video.firstSeenAt)} · Updated {when(video.lastSeenAt)}</p>
      </article>;
    })}</div> : <div className={styles.empty}><strong>Waiting for the first profile scan.</strong><p>Your saved TikTok handles will appear here when the scheduled job succeeds. If it has run, check the GitHub Actions log for blocked or unavailable profiles.</p></div>}
    <p className={styles.watchHint}>“Recent sample” compares a video's views with the median of up to 20 posts returned in the same scan. It is a discovery cue, not a prediction or a claim about your audience. Sendwise does not inspect the video's visuals or send notifications outside this page.</p>
  </section>;
}
