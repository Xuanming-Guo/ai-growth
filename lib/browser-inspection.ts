import { z } from "zod";

export const privateFramesSchema = z.object({ mediaKind: z.enum(["video", "slideshow"]), frames: z.array(z.object({
  position: z.enum(["opening", "middle", "ending"]), jpegBase64: z.string().min(8).max(160_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
}).strict()).length(3) }).strict().refine((value) => new Set(value.frames.map((frame) => frame.position)).size === 3, "Supply three distinct positions.");

const text = z.string().trim().min(1).max(4000);
export const privateInspectionOutput = z.object({ opening: text, sequence: text, visibleText: z.string().max(4000), format: text, reusableIdea: text,
  hook: text, lines: z.array(text).min(1).max(12), cta: text, caption: text, topic: text }).strict();

export const privateInspectionAiSchema = { type: "object", properties: {
  ...Object.fromEntries(["opening", "sequence", "visibleText", "format", "reusableIdea", "hook", "cta", "caption", "topic"].map((name) => [name, { type: "string" }])),
  lines: { type: "array", items: { type: "string" } },
}, required: ["opening", "sequence", "visibleText", "format", "reusableIdea", "hook", "lines", "cta", "caption", "topic"], additionalProperties: false };

export function privateInspectionResult(value: unknown, sourceSummary: string) {
  const parsed = privateInspectionOutput.parse(value);
  const cut = (text: string, max: number) => text.length <= max ? text : text.slice(0, max).replace(/\s+\S*$/, "").trimEnd();
  return {
    notes: { opening: cut(parsed.opening, 240), sequence: cut(parsed.sequence, 350), visibleText: cut(parsed.visibleText, 240), format: cut(parsed.format, 120), reusableIdea: cut(parsed.reusableIdea, 240), evidenceSource: "browser-session-sample" },
    script: { hook: cut(parsed.hook, 100), lines: [parsed.lines[0], parsed.lines[1] || parsed.topic, parsed.lines[2] || parsed.cta].map((line) => cut(line, 110)), cta: cut(parsed.cta, 80), caption: cut(parsed.caption, 500), topic: cut(parsed.topic, 60), sourceSummary },
  };
}
