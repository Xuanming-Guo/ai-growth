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

function ViewChart({ title, bars }: { title: string; bars: Bar[] }) {
  const maximum = Math.max(1, ...bars.map((bar) => bar.value));
  return <div className={styles.dataCard}>
    <div className={styles.chartTop}><h3>{title}</h3><span>VIEWS</span></div>
    <div className={styles.barChart}>
      {bars.map((bar, index) => <div className={styles.barRow} key={`${bar.label}-${index}`}>
        <div className={styles.barHeading}>
          {bar.url ? <a href={bar.url} target="_blank" rel="noopener noreferrer">{bar.label}</a> : <span>{bar.label}</span>}
          <strong>{bar.value.toLocaleString()}</strong>
        </div>
        <div className={styles.barTrack} aria-hidden="true"><span style={{ width: `${Math.max(bar.value > 0 ? 2 : 0, bar.value / maximum * 100)}%` }} /></div>
        <small>{bar.detail}</small>
      </div>)}
    </div>
    <div className={styles.barScale}><span>0</span><span>{maximum.toLocaleString()} views</span></div>
  </div>;
}

function researchNoteIsComplete(note: string): boolean {
  const trimmed = note.trim();
  return trimmed.length >= 35 && /^[A-Z0-9]/.test(trimmed) && /[.!?]$/.test(trimmed);
}

export default function StrategyInsights({ input, output, posts, source, revision }: Props) {
  const ownBars: Bar[] = posts.flatMap((post, index) => {
    const reading = post.readings.find((item) => item.views !== null);
    if (!reading || reading.views === null) return [];
    return [{
      label: post.kind === "baseline" ? `Past post ${index + 1}` : post.briefIndex === null ? "Your post" : `Brief ${post.briefIndex + 1}`,
      value: reading.views,
      detail: `${reading.source === "youtube_public" ? "Public YouTube count" : "Self-reported"} · ${new Date(reading.observedAt).toLocaleDateString()}`,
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
  const tailoredSchedule = source === "ai" && Boolean(output.weeklyTiming?.length === 7);
  const research = output.research?.web;

  return <section className={styles.insightsSection} aria-labelledby="insights-title">
    <div className={styles.sectionHead}><div><p className={styles.kicker}>YOUR GROWTH PICTURE</p><h2 id="insights-title">Results and timing</h2><p className={styles.insightIntro}>{input.topic} · {input.audience}</p></div></div>
    {ownBars.length || publicBars.length ? <>
      <div className={styles.dataGrid}>
        {ownBars.length > 0 ? <ViewChart title="Your post results" bars={ownBars} /> : <div className={styles.dataCard}><h3>Your post results</h3><p className={styles.dataEmpty}>Your first view chart starts when you record a published post.</p><a className={styles.chartLink} href="#track-post">Track a post</a></div>}
        {publicBars.length > 0 ? <ViewChart title="Related public YouTube examples" bars={publicBars} /> : <div className={styles.dataCard}><h3>Public niche examples</h3><p className={styles.dataEmpty}>No measured examples are connected to this plan.</p></div>}
      </div>
      <p className={styles.dataNote}>Bars show raw views at different post ages. Your entries are self-reported. Public YouTube examples are a selected sample and do not predict reach on {input.platform === "instagram" ? "Instagram" : "your channel"}.</p>
    </> : <div className={styles.noDataPanel}>
      <div className={styles.noDataNumbers}><div><strong>0</strong><span>posts with views</span></div><div><strong>0</strong><span>measured examples</span></div></div>
      <div className={styles.noDataMessage}><h3>Your charts start with real results.</h3><p>Save a post link and its first view count to build your baseline. No performance bars are drawn from estimates.</p><a className={styles.chartLink} href="#track-post">Track your first post</a></div>
    </div>}

    <div className={styles.scheduleCard}>
      <div className={styles.sectionHead}><div><p className={styles.kicker}>PUBLISHING EXPERIMENT</p><h2>When to try posting</h2></div><span className={styles.muted}>{input.timeZone}</span></div>
      <p className={styles.scheduleLead}>{tailoredSchedule ? "Suggested slots for your niche and time budget" : "Starter slots based on when you can post"}. These are experiments, not measured best times for your audience.</p>
      <div className={styles.schedulePlot} aria-label="Suggested posting days and local times">
        <div className={styles.plotAxis}><span></span><div><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div><span></span></div>
        {schedule.map((slot) => {
          const [hours, minutes] = slot.post ? slot.time.split(":").map(Number) : [0, 0];
          const position = (hours * 60 + minutes) / (24 * 60) * 100;
          return <div className={`${styles.plotRow} ${slot.post ? styles.plotRowActive : ""}`} key={slot.day}>
            <strong>{slot.day.slice(0, 3)}</strong>
            <div className={styles.plotTrack}>{slot.post && <span className={styles.plotPoint} style={{ left: `${position}%` }} aria-hidden="true" />}</div>
            <span className={styles.plotTime}>{slot.post ? slot.time : "—"}</span>
          </div>;
        })}
      </div>
      <div className={styles.slotReasons}>{planned.map((slot) => <p key={slot.day}><strong>{slot.day} · {slot.time}</strong><span>{slot.reason}</span></p>)}</div>
      {research?.status === "available" && research.sources.length > 0 && <aside className={styles.researchSources}><strong>Research behind the timing</strong>{researchNoteIsComplete(research.note) && <p>{research.note}</p>}<div>{research.sources.map((item) => <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a>)}</div></aside>}
      <p className={styles.dataNote}>The schedule fits your {input.postingWindow} availability and {input.minutesPerWeek / 60} hours per week. Compare dated results from your own posts before deciding which slot works best. {tailoredSchedule ? `Plan revision ${revision}.` : ""}</p>
    </div>
  </section>;
}
