import { z } from "zod";

export const shotSchema = z.object({
  label: z.string().trim().min(3).max(48),
  instruction: z.string().trim().min(8).max(180),
  overlay: z.string().trim().max(70),
  seconds: z.number().min(2).max(12),
});

export const storyboardSchema = z.object({
  title: z.string().trim().min(4).max(80),
  hook: z.string().trim().min(5).max(90),
  caption: z.string().trim().min(5).max(400),
  shots: z.array(shotSchema).min(2).max(6),
}).refine((storyboard) => storyboard.shots.reduce((total, shot) => total + shot.seconds, 0) <= 60, { path: ["shots"], message: "Keep the suggested Reel under 60 seconds." });

export type Storyboard = z.infer<typeof storyboardSchema>;

export function followupStoryboard(previous: Storyboard): Storyboard {
  const [opening, ...remaining] = previous.shots;
  const instruction = opening.instruction.includes("closer angle")
    ? `Film ${opening.label.toLowerCase()} from a wider angle. Show the full action immediately, then hold long enough to make it clear.`
    : `Film ${opening.label.toLowerCase()} from a closer angle. Show the key action immediately, then hold long enough to make it clear.`;
  return storyboardSchema.parse({
    ...previous,
    shots: [{ ...opening, instruction }, ...remaining],
  });
}

export const editSchema = z.object({
  cuts: z.array(z.object({ sourceIndex: z.number().int().min(0).max(5), start: z.number().min(0).max(120), end: z.number().min(0).max(120), overlay: z.string().trim().max(90) })).min(2).max(6),
});
export type EditRecipe = z.infer<typeof editSchema>;

export function starterStoryboard(goal: string): Storyboard {
  const gym = /gym|fitness|lifting|bench|squat|deadlift|workout|treadmill/i.test(goal);
  if (gym) return {
    title: "A gym habit worth sharing",
    hook: "The gym routine I wish I started sooner",
    caption: "Three small parts of my gym routine. Which one would you try?",
    shots: gymShots(goal),
  };
  const namedShots = explicitShots(goal);
  if (namedShots) return {
    title: "Three moments from my process",
    hook: "Here is what my process actually looks like",
    caption: "Three moments from my process. Which part would you like to see more of?",
    shots: namedShots,
  };
  if (/cook|recipe|food|meal|baking|chef|restaurant/i.test(goal)) return {
    title: "From ingredients to the final bite",
    hook: "Here is the part of cooking I love most",
    caption: "A quick look at how I made this. What would you add?",
    shots: [
      { label: "Ingredients", instruction: "Film the ingredients or food before you begin, close enough to see the details.", overlay: "Start here", seconds: 3 },
      { label: "Key cooking step", instruction: "Film one clear action that changes the dish, such as mixing, cooking, or plating.", overlay: "The key step", seconds: 5 },
      { label: "Finished food", instruction: "Film the finished dish from an angle that shows its texture and shape.", overlay: "The result", seconds: 4 },
    ],
  };
  if (/study|revision|student|learn|university|exam|productivity/i.test(goal)) return {
    title: "A study session in three moments",
    hook: "What my study session actually looks like",
    caption: "A small look at how I study. What helps you focus?",
    shots: [
      { label: "Study setup", instruction: "Film your desk, notes, or materials before you start.", overlay: "The setup", seconds: 3 },
      { label: "Focus moment", instruction: "Film one specific action, such as solving a question or reviewing a page.", overlay: "The work", seconds: 5 },
      { label: "What changed", instruction: "Film a finished page, checked task, or short takeaway that shows progress.", overlay: "The takeaway", seconds: 4 },
    ],
  };
  if (/fashion|style|outfit|clothes|wardrobe|makeup|beauty/i.test(goal)) return {
    title: "One look, three details",
    hook: "The detail that makes this look work for me",
    caption: "Three details from today's look. Which would you keep?",
    shots: [
      { label: "First look", instruction: "Film the outfit or look as a whole in good light.", overlay: "The look", seconds: 4 },
      { label: "Favorite detail", instruction: "Film a close-up of one item, texture, or technique you chose.", overlay: "The detail", seconds: 4 },
      { label: "Final reveal", instruction: "Film a second angle or movement that shows the finished look.", overlay: "The final view", seconds: 4 },
    ],
  };
  if (/travel|trip|holiday|hotel|city|destination/i.test(goal)) return {
    title: "A place in three moments",
    hook: "The small detail I remember from this place",
    caption: "Three moments from this place. What would you explore first?",
    shots: [
      { label: "Arriving", instruction: "Film the first view that shows where you are.", overlay: "First impression", seconds: 4 },
      { label: "One detail", instruction: "Film a close-up of a sound, food, street, or detail that feels specific to this place.", overlay: "Look closer", seconds: 4 },
      { label: "Favorite moment", instruction: "Film the moment or view you would show a friend first.", overlay: "My favorite part", seconds: 4 },
    ],
  };
  if (/business|startup|founder|client|shop|service/i.test(goal)) return {
    title: "Behind the work",
    hook: "Here is one part of my work people rarely see",
    caption: "A quick look behind the work. What would you like to see next?",
    shots: [
      { label: "The starting task", instruction: "Film the task, material, or customer problem you are working on without exposing private information.", overlay: "The task", seconds: 4 },
      { label: "Your process", instruction: "Film one clear action you take to move the work forward.", overlay: "What I do", seconds: 4 },
      { label: "Visible result", instruction: "Film a real finished step or result that you can show publicly.", overlay: "The result", seconds: 4 },
    ],
  };
  return {
    title: "A story in three moments",
    hook: "Here is how this came together",
    caption: "A quick look at the process. Which part would you like to see more of?",
    shots: [
      { label: "The starting point", instruction: "Film the first moment, material, or problem in your story.", overlay: "The starting point", seconds: 4 },
      { label: "The action", instruction: "Film yourself doing the main action, from an angle that makes it easy to see.", overlay: "What I did", seconds: 4 },
      { label: "The result", instruction: "Film the result, takeaway, or next step as a distinct close-up.", overlay: "The takeaway", seconds: 4 },
    ],
  };
}

function explicitShots(goal: string): Storyboard["shots"] | null {
  const match = goal.match(/\b(?:show|showing|film|filming|record|recording|include|including|feature|featuring)\s+(?:me\s+)?(?:(?:three|3)\s+(?:clips|shots)\s*(?::|of)?\s*)?([^.!?]+)/i)
    || goal.match(/\b(?:where\s+(?:I|we)\s+|with\s+(?:me\s+)?(?:doing\s+)?|by\s+(?:doing|filming|showing)\s+)([^.!?]+)/i);
  if (!match) return null;
  let description = match[1].trim();
  if (description.includes(":")) description = description.slice(description.indexOf(":") + 1).trim();
  description = description.replace(/^.{0,60}\bwith\s+(?=[^,]+,)/i, "").replace(/,\s*(?:and|then)\s+/gi, ", ");
  const parts = description.split(/\s*,\s*|\s+and\s+|\s+then\s+/i).map((part) => part.trim().replace(/[.;:,]+$/, ""));
  if (parts.length !== 3 || parts.some((part) => part.length < 3 || part.length > 42 || part.split(/\s+/).length > 7)) return null;
  return parts.map((part, index) => ({
    label: part[0].toUpperCase() + part.slice(1),
    instruction: `Film one short, clear clip of ${part.toLowerCase()}.`,
    overlay: part[0].toUpperCase() + part.slice(1),
    seconds: index === 0 ? 3 : 4,
  }));
}

function gymShots(goal: string): Storyboard["shots"] {
  const options: Array<{ match: RegExp; shot: Storyboard["shots"][number] }> = [
    { match: /\bbench(?:\s+press)?\b/i, shot: { label: "Bench press", instruction: "Film a short side angle of one controlled bench press rep.", overlay: "Start with one rep", seconds: 4 } },
    { match: /\bsquat(?:s|ting)?\b/i, shot: { label: "Squat", instruction: "Film one clear squat rep from a safe side angle.", overlay: "Keep it simple", seconds: 4 } },
    { match: /\bdeadlift(?:s|ing)?\b/i, shot: { label: "Deadlift", instruction: "Film one controlled deadlift rep from the side.", overlay: "One clear rep", seconds: 4 } },
    { match: /\b(?:run|running|treadmill|cardio)\b/i, shot: { label: "Cardio", instruction: "Film a short section of your run or cardio session in good light.", overlay: "The cardio", seconds: 4 } },
    { match: /\b(?:stretch|stretching|warm.?up)\b/i, shot: { label: "Warm-up", instruction: "Film one warm-up or stretch that is part of your actual routine.", overlay: "Before the work", seconds: 3 } },
    { match: /\b(?:water|drink|hydration|drinking)\b/i, shot: { label: "Water break", instruction: "Film yourself taking a water break or resetting between sets.", overlay: "Show the routine", seconds: 3 } },
  ];
  const requested = options.map((option) => ({ option, at: goal.search(option.match) })).filter((item) => item.at >= 0).sort((a, b) => a.at - b.at);
  const named = explicitShots(goal);
  if (named && requested.length < 3) return named;
  const selected = requested.slice(0, 3).map((item) => item.option);
  for (const index of [0, 1, 5]) {
    if (selected.length === 3) break;
    if (!selected.includes(options[index])) selected.push(options[index]);
  }
  return selected.map((option) => option.shot);
}

export function starterEdit(storyboard: Storyboard, durations: number[], starts: number[] = [], ends: Array<number | null> = []): EditRecipe {
  return withOpeningHook({ cuts: storyboard.shots.map((shot, sourceIndex) => {
    const duration = durations[sourceIndex] || shot.seconds;
    const selectedEnd = ends[sourceIndex];
    const start = Math.min(Math.max(0, starts[sourceIndex] || 0), Math.max(0, duration - .3));
    return { sourceIndex, start, end: selectedEnd === null || selectedEnd === undefined ? Math.min(start + shot.seconds, duration) : selectedEnd, overlay: shot.overlay };
  }) }, storyboard.hook);
}

export function applyTrimOverrides(edit: EditRecipe, durations: number[], starts: number[], locked: boolean[], ends: Array<number | null> = []): EditRecipe {
  return { cuts: edit.cuts.map((cut) => {
    const index = cut.sourceIndex;
    const duration = durations[index];
    const selectedEnd = ends[index];
    if (!locked[index] && selectedEnd == null) return cut;
    const start = locked[index] ? starts[index] : Math.min(cut.start, selectedEnd! - .3);
    return { ...cut, start, end: selectedEnd === null || selectedEnd === undefined ? Math.min(duration, start + cut.end - cut.start) : selectedEnd };
  }) };
}

export function withOpeningHook(edit: EditRecipe, hook: string): EditRecipe {
  return { cuts: edit.cuts.map((cut, index) => index === 0 ? { ...cut, overlay: hook } : cut) };
}

export function validEdit(edit: EditRecipe, durations: number[]): boolean {
  if (edit.cuts.length !== durations.length || durations.length < 2 || durations.length > 6) return false;
  if (new Set(edit.cuts.map((cut) => cut.sourceIndex)).size !== durations.length) return false;
  const total = edit.cuts.reduce((sum, cut) => sum + cut.end - cut.start, 0);
  return edit.cuts.every((cut) => cut.sourceIndex < durations.length && cut.start >= 0 && cut.end > cut.start + .2 && cut.end - cut.start <= 30 && cut.end <= durations[cut.sourceIndex] + .05)
    && total >= 4 && total <= 60;
}
