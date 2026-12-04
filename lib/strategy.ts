import { z } from "zod";

const short = z.string().trim().min(3).max(160);
const metric = z.number().int().min(0).max(2_000_000_000).nullable();

export function parsePostUrl(value: string, platform: "instagram" | "youtube"): { url: string; videoId?: string } | null {
  let url: URL;
  try { url = new URL(value.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (platform === "instagram") {
    if (host !== "instagram.com" && host !== "www.instagram.com") return null;
    const match = /^\/(p|reel|tv)\/([A-Za-z0-9_-]{5,30})\/?$/.exec(url.pathname);
    return match ? { url: `https://www.instagram.com/${match[1]}/${match[2]}/` } : null;
  }
  if (host === "youtu.be" || host === "www.youtu.be") {
    const match = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname);
    return match ? { url: `https://www.youtube.com/watch?v=${match[1]}`, videoId: match[1] } : null;
  }
  if (host !== "youtube.com" && host !== "www.youtube.com" && host !== "m.youtube.com") return null;
  const id = url.pathname === "/watch" ? url.searchParams.get("v") : /^\/(?:shorts|live)\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1];
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  return { url: url.pathname.startsWith("/shorts/") ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`, videoId: id };
}

export const strategyInputSchema = z.object({
  mode: z.enum(["launch", "grow"]),
  platform: z.enum(["instagram", "youtube"]),
  audience: z.string().trim().min(5).max(120),
  topic: z.string().trim().min(3).max(120),
  experience: z.enum(["new", "some", "experienced"]),
  minutesPerWeek: z.number().int().min(30).max(1200),
  goal: z.string().trim().min(8).max(200),
  postingWindow: z.enum(["morning", "midday", "evening", "varies"]),
  timeZone: z.string().trim().min(3).max(60),
  pastPosts: z.array(z.object({ url: z.string().trim().max(250), note: z.string().trim().max(300), views: metric, likes: metric, shares: metric })).max(3),
  referenceLinks: z.array(z.object({ url: z.string().trim().max(250), note: z.string().trim().max(300) })).max(3),
}).superRefine((input, context) => {
  const seen = new Set<string>();
  for (const [index, post] of input.pastPosts.entries()) if (!parsePostUrl(post.url, input.platform)) context.addIssue({ code: "custom", path: ["pastPosts", index, "url"], message: `Use a public ${input.platform} post link.` });
  for (const [index, post] of input.pastPosts.entries()) {
    const normalized = parsePostUrl(post.url, input.platform)?.url;
    if (normalized && seen.has(normalized)) context.addIssue({ code: "custom", path: ["pastPosts", index, "url"], message: "Use each past post once." });
    if (normalized) seen.add(normalized);
  }
  for (const [index, link] of input.referenceLinks.entries()) if (!parsePostUrl(link.url, input.platform)) context.addIssue({ code: "custom", path: ["referenceLinks", index, "url"], message: `Use a public ${input.platform} post link.` });
});
export type StrategyInput = z.infer<typeof strategyInputSchema>;

const briefSchema = z.object({
  title: short, format: short, hook: short,
  talkingPoints: z.array(short).length(3),
  caption: z.string().trim().min(10).max(500),
  callToAction: short,
  distribution: short,
  // Added Dec 2026; optional so older saved plans still parse.
  shots: z.array(short).length(3).optional(),
  sound: short.optional(),
  basedOn: z.string().trim().max(200).optional(),
});
const weekDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const weeklySlotSchema = z.object({
  day: z.enum(weekDays),
  post: z.boolean(),
  time: z.string().trim().max(20),
  reason: z.string().trim().min(8).max(180),
});
export type WeeklySlot = z.infer<typeof weeklySlotSchema>;
export const strategyOutputSchema = z.object({
  accountPromise: z.string().trim().min(12).max(220),
  bio: z.string().trim().min(10).max(180),
  positioning: z.string().trim().min(10).max(300),
  themes: z.array(z.object({ name: short, angle: short })).length(3),
  briefs: z.array(briefSchema).length(3),
  checklist: z.array(z.object({ day: z.number().int().min(1).max(7), action: short })).length(7),
  growthHypothesis: z.string().trim().min(10).max(350),
  nextTest: z.string().trim().min(10).max(350),
  timing: z.object({ suggestion: short, reason: short }),
  marketObservation: z.string().trim().min(10).max(350),
  weeklyTiming: z.array(weeklySlotSchema).length(7).optional(),
});
export type StrategyOutput = z.infer<typeof strategyOutputSchema>;

const outputCaps: Record<string, number> = {
  accountPromise: 220, bio: 180, positioning: 300,
  name: 160, angle: 160, title: 160, format: 160, hook: 160, talkingPoints: 160,
  caption: 500, callToAction: 160, distribution: 160, shots: 160, sound: 160, basedOn: 200,
  action: 160, growthHypothesis: 350, nextTest: 350,
  suggestion: 160, reason: 160, marketObservation: 350,
  summary: 350, whatWorks: 350, biggestGap: 350, observation: 220, nextVersion: 350, limitation: 250,
};

/** Keep an otherwise useful model response within the product's field limits. */
export function compactStrategyOutput(value: unknown, field = ""): unknown {
  if (typeof value === "string") {
    const max = outputCaps[field];
    const clean = value.trim();
    if (!max || clean.length <= max) return clean;
    const head = clean.slice(0, max - 1);
    const breakAt = head.lastIndexOf(" ");
    return `${head.slice(0, breakAt > max * .6 ? breakAt : undefined).trimEnd()}…`;
  }
  if (Array.isArray(value)) return value.map((item) => compactStrategyOutput(item, field));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, compactStrategyOutput(item, key)]));
  return value;
}

const text = { type: "string" };
const object = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const array = (item: unknown) => ({ type: "array", items: item });
/** Shared prompt rules for the brief fields that turn a plan into something filmable. */
export const briefFieldRules = "Each brief also needs: shots = exactly 3 filmable shots in order, saying what is on screen (under 140 characters each); sound = the kind of audio to use, such as a trending track with a beat drop on the first cut or a voiceover, never a specific song you cannot verify; basedOn = when trendScan.items exist, the scanned format this brief copies with its score, for example 'Get ready with me, 4.1x its creator's usual views', otherwise an empty string. When trendScan has items with move=up, base at least two briefs on them and avoid move=down formats. trendScan rows are real posts scored as views divided by that creator's median views: hand_run rows were entered by the Sendwise team, youtube_api rows come from the YouTube Data API. Do not invent scan rows or scores.";

export const strategyAiSchema = object({
  accountPromise: text, bio: text, positioning: text,
  themes: array(object({ name: text, angle: text })),
  briefs: array(object({ title: text, format: text, hook: text, talkingPoints: array(text), caption: text, callToAction: text, distribution: text, shots: array(text), sound: text, basedOn: text })),
  checklist: array(object({ day: { type: "integer" }, action: text })),
  growthHypothesis: text, nextTest: text,
  timing: object({ suggestion: text, reason: text }), marketObservation: text,
  weeklyTiming: array(object({ day: text, post: { type: "boolean" }, time: text, reason: text })),
});

function starterWeeklyTiming(input: StrategyInput): WeeklySlot[] {
  const time = input.postingWindow === "morning" ? "08:00" : input.postingWindow === "midday" ? "12:30" : input.postingWindow === "evening" ? "18:30" : "18:30";
  const days = input.minutesPerWeek < 120 ? [2] : input.minutesPerWeek < 300 ? [1, 4] : input.minutesPerWeek < 480 ? [0, 2, 5] : [0, 1, 3, 5];
  return weekDays.map((day, index) => ({
    day,
    post: days.includes(index),
    time: days.includes(index) ? time : "",
    reason: days.includes(index)
      ? `A repeatable ${input.postingWindow === "varies" ? "evening" : input.postingWindow} slot for your ${input.topic} posts, within your weekly time budget.`.slice(0, 180)
      : "No post planned; use the gap to prepare and compare results.",
  }));
}

/** Older saved strategies have no weekly slots; show an honest availability-based experiment. */
export function weeklyTimingFor(output: StrategyOutput, input: StrategyInput): WeeklySlot[] {
  const slots = output.weeklyTiming;
  const postCount = slots?.filter((slot) => slot.post).length || 0;
  if (slots?.length === 7 && postCount >= 1 && postCount <= 4 && slots.every((slot, index) => slot.day === weekDays[index] && (slot.post ? /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time) : slot.time === ""))) return slots;
  return starterWeeklyTiming(input);
}

export function starterStrategy(input: StrategyInput): StrategyOutput {
  const topic = input.topic, audience = input.audience;
  const time = input.postingWindow === "morning" ? "08:00" : input.postingWindow === "midday" ? "12:30" : input.postingWindow === "evening" ? "18:30" : "a repeatable time you can keep";
  const reported = input.pastPosts.map((post, index) => post.views === null ? null : `post ${index + 1}: ${post.views.toLocaleString()} views`).filter(Boolean);
  const pastObservation = input.pastPosts.length
    ? `You supplied ${input.pastPosts.length} past post${input.pastPosts.length === 1 ? "" : "s"}${reported.length ? ` (${reported.join(", ")})` : ""}. These counts are self-reported and post ages are unknown, so they do not show which creative choice caused reach.`
    : "No past post results were supplied yet. Start with one brief and collect a dated reading before drawing a growth conclusion.";
  const briefs: StrategyOutput["briefs"] = [
    { title: `The first thing I learned about ${topic}`, format: "Short talking-head video", hook: `I wish I knew this before I started ${topic}.`, talkingPoints: ["Show the problem in one concrete example.", "Explain the one step you changed.", "Show or describe the result honestly."], caption: `One useful lesson from my experience with ${topic}. What would you add?`, callToAction: "Ask viewers what they have tried.", distribution: "Send it to one relevant community where sharing is welcome.", shots: ["Face to camera, say the hook in the first second.", "Show the one thing you changed, close up.", "Show the result, then point at the caption."], sound: "Your own voice; add a quiet trending track under it in Instagram.", basedOn: "" },
    { title: `A useful mistake in ${topic}`, format: "Demonstration or screen recording", hook: `This common ${topic} mistake cost me time.`, talkingPoints: ["Show the mistake or a representative example.", "Demonstrate the better approach.", "Explain who this advice is for."], caption: `A practical correction for people working on ${topic}. Save this if it helps.`, callToAction: "Invite a question for a follow-up.", distribution: "Reply to every relevant comment with a useful answer.", shots: ["The mistake, shown in one quick clip.", "The better way, same angle and lighting.", "Side by side, then the takeaway on screen."], sound: "A trending track with a clear beat to cut the before and after on.", basedOn: "" },
    { title: `A simple starting point for ${audience}`, format: "Step-by-step short video", hook: `If you're starting ${topic}, try this first.`, talkingPoints: ["Name the starting point.", "Show the smallest possible action.", "Explain what to look for next."], caption: `A small first step for ${audience} interested in ${topic}.`, callToAction: "Ask viewers to share their first step.", distribution: "Share with one person who matches the audience, without mass messaging.", shots: ["Name the starting point on screen.", "Do the smallest first action on camera.", "Show what to look for next, then end on your face."], sound: "Calm trending audio; keep the text on screen readable.", basedOn: "" },
  ];
  return {
    accountPromise: `Practical, honest ${topic} ideas for ${audience}.`,
    bio: `${topic} for ${audience}. Clear lessons and simple next steps.`,
    positioning: `Start with useful first-hand examples about ${topic}; show who each post helps and what viewers can try.`,
    themes: [{ name: "First-hand lessons", angle: `What you have actually learned about ${topic}.` }, { name: "Useful mistakes", angle: `A specific problem ${audience} can avoid.` }, { name: "Small next steps", angle: "One action a viewer can use today." }],
    briefs,
    checklist: [
      { day: 1, action: "Set your profile promise and bio; choose one audience." },
      { day: 2, action: "Film or draft the first brief with one concrete example." },
      { day: 3, action: "Publish the first post and save its link here." },
      { day: 4, action: "Reply to comments and share where the topic is welcome." },
      { day: 5, action: "Record views and engagement at a consistent post age." },
      { day: 6, action: "Create the second brief with one changed hook." },
      { day: 7, action: "Review the two posts and choose one change to test next." },
    ],
    growthHypothesis: input.mode === "grow" ? `${pastObservation} A clearer first sentence may help viewers understand who the post is for; test it.`.slice(0, 350) : "A specific audience promise may help the first posts feel relevant; this needs testing after publication.",
    nextTest: "Keep the topic and format similar; change only the opening line in the next post and compare results at the same age.",
    timing: { suggestion: `Test ${time} in your local time zone.`, reason: "This fits your stated availability. There is no connected audience-activity data yet, so treat it as an experiment." },
    marketObservation: "No independently verified competitor analysis is available in this starter plan. Use the reference links you supplied as examples to inspect, not as measured market evidence.",
    weeklyTiming: starterWeeklyTiming(input),
  };
}

export const resultsSchema = z.object({ views: metric, likes: metric, comments: metric, shares: metric, observedAt: z.number().int().min(1).max(9_999_999_999_999) }).refine((value) => [value.views, value.likes, value.comments, value.shares].some((number) => number !== null), "Enter at least one result.");
