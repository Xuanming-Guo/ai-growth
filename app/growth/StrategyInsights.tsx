import type { StrategyInput, StrategyOutput } from "@/lib/strategy";
import { weeklyTimingFor } from "@/lib/strategy";
import styles from "./strategy.module.css";

type Reading = { source: string; views: number | null; observedAt: number };
type Post = { id: string; kind: string; briefIndex: number | null; readings: Reading[] };
type ResearchExample = { url: string; title: string; channel: string; views: number | null; publishedAt: string };
type Props = {
  input: StrategyInput;
  output: StrategyOutput & { research?: { status: string; examples: ResearchExample[]; web?: { status: string; note: string; sources: Array<{ url: string; title: string }> } } };
  posts: Post[];
  source: string;
  revision: number;
};

type Bar = { label: string; value: number; detail: string; url?: string };

function ViewChart({ title, bars, empty }: { title: string; bars: Bar[]; empty: string }) {
  const maximum = Math.max(1, ...bars.map((bar) => bar.value));
  return <div className={styles.dataCard}>
    <h3>{title}</h3>
    {bars.length ? <div className={styles.barChart}>
      {bars.map((bar, index) => <div className={styles.barRow} key={`${bar.label}-${index}`}>
        <div className={styles.barHeading}>
          {bar.url ? <a href={bar.url} target="_blank" rel="noopener noreferrer">{bar.label}</a> : <span>{bar.label}</span>}
          <strong>{bar.value.toLocaleString()} views</strong>
        </div>
        <div className={styles.barTrack} aria-hidden="true"><span style={{ width: `${bar.value / maximum * 100}%` }} /></div>
        <small>{bar.detail}</small>
      </div>)}
    </div> : <p className={styles.dataEmpty}>{empty}</p>}
  </div>;
}

export default function StrategyInsights({ input, output, posts, source, revision }: Props) {
  const ownBars: Bar[] = posts.flatMap((post, index) => {
    const reading = post.readings.find((item) => item.views !== null);
    if (!reading || reading.views === null) return [];
    return [{
      label: post.kind === "baseline" ? `Past post ${index + 1}` : post.briefIndex === null ? "Your post" : `Brief ${post.briefIndex + 1}`,
      value: reading.views,
      detail: `${reading.source === "youtube_public" ? "Public YouTube count" : "You entered this result"} · ${new Date(reading.observedAt).toLocaleDateString()}`,
    }];
  }).slice(0, 5);
  const publicBars: Bar[] = (output.research?.status === "available" ? output.research.examples : []).filter((item) => item.views !== null).slice(0, 5).map((item) => ({
    label: item.title,
    value: item.views!,
    detail: `${item.channel} · ${item.publishedAt ? new Date(item.publishedAt).toLocaleDateString() : "date unavailable"}`,
    url: item.url,
  }));
  const schedule = weeklyTimingFor(output, input);
  const planned = schedule.filter((slot) => slot.post);
  const aiSchedule = source === "ai" && Boolean(output.weeklyTiming?.length === 7);

  return <section className={styles.insightsSection} aria-labelledby="insights-title">
    <div className={styles.sectionHead}><div><p className={styles.kicker}>YOUR NICHE, IN CONTEXT</p><h2 id="insights-title">What the numbers show</h2><p className={styles.insightIntro}>{input.topic} · {input.audience}</p></div></div>
    <div className={styles.dataGrid}>
      <ViewChart title="Your post results" bars={ownBars} empty="No view counts recorded yet. Add a published post and its first result below to start a real baseline." />
      <ViewChart title="Related public YouTube examples" bars={publicBars} empty="No measured public niche examples are connected to this plan. We won't draw a performance graph from guesses." />
    </div>
    <p className={styles.dataNote}>Bars show raw view counts, not equal-age comparisons. Your entered results are self-reported. Public examples are a small, selected YouTube sample; they do not predict reach on {input.platform === "instagram" ? "Instagram" : "your channel"}.</p>

    <div className={styles.scheduleCard}>
      <div className={styles.sectionHead}><div><p className={styles.kicker}>PUBLISHING EXPERIMENT</p><h2>When to try posting this week</h2></div><span className={styles.muted}>{input.timeZone}</span></div>
      <p className={styles.scheduleLead}>{aiSchedule ? "Claude's proposed slots for your niche and time budget" : "Starter slots based on the time you said you can post"}. These are testing times, not measured best times for your audience.</p>
      <div className={styles.weekChart} role="list" aria-label="Suggested posting days and local times">
        {schedule.map((slot) => <div className={`${styles.weekDay} ${slot.post ? styles.weekDayActive : ""}`} key={slot.day} role="listitem"><strong>{slot.day.slice(0, 3)}</strong><span>{slot.post ? slot.time : "—"}</span><small>{slot.post ? "Post" : "No post"}</small></div>)}
      </div>
      <div className={styles.slotReasons}>{planned.map((slot) => <p key={slot.day}><strong>{slot.day} · {slot.time}</strong><span>{slot.reason}</span></p>)}</div>
      {output.research?.web?.status === "available" && output.research.web.sources.length > 0 && <aside className={styles.researchSources}><strong>Claude's web research</strong><p>{output.research.web.note}</p><div>{output.research.web.sources.map((item) => <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a>)}</div></aside>}
      <p className={styles.dataNote}>Why these slots: your stated {input.postingWindow} availability, {input.minutesPerWeek / 60} hours per week, and the {input.topic} briefs above. Save post links and dated results below; revise after you have something to compare. {aiSchedule ? `Strategy revision ${revision}.` : ""}</p>
    </div>
  </section>;
}
