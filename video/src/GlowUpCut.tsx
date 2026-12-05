import type { CSSProperties } from "react";
import { AbsoluteFill, Img, interpolate, Sequence, staticFile, useCurrentFrame, Video } from "remotion";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadVT } from "@remotion/google-fonts/VT323";

// "2026 is the new 2016", cut from the creator's own photos and one clip.
// Then: warm, faded, camcorder date stamp. Now: crisp. Fast cuts on the photos, then a speed-ramped reveal.

const sans = loadInter("normal", { weights: ["700"] }).fontFamily;
const vt = loadVT("normal", { weights: ["400"] }).fontFamily;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

type Photo = { src: string; frames: number; era: "then" | "now" };
export type GlowUpProps = {
  hook: string;        // over the "then" photos
  payoff: string;      // over the "now" shots
  photos: Photo[];
  reveal: { src: string; fastFrom: number; fastSeconds: number; slowFrom: number; slowSeconds: number };
};
export const glowUpDefaults: GlowUpProps = {
  // The Creep (Radiohead) progress trend's own line, split across the cut. Add the sound in TikTok.
  hook: "far from my goal but",
  payoff: "better than where i started",
  photos: [
    { src: "cut/mh/then2.jpg", frames: 26, era: "then" },
    { src: "cut/mh/then1.jpg", frames: 24, era: "then" },
    { src: "cut/mh/now4.jpg", frames: 20, era: "now" },
    { src: "cut/mh/now1.jpg", frames: 20, era: "now" },
  ],
  // Shirt comes off at 1.4x, then the back spread plays at about half speed.
  reveal: { src: "cut/mh_punch.mp4", fastFrom: 0.8, fastSeconds: 1.6, slowFrom: 2.4, slowSeconds: 2.3 },
};
const FAST = 1.4, SLOW = 0.55;
const fastFrames = (p: GlowUpProps) => Math.round((p.reveal.fastSeconds / FAST) * 30);
const slowFrames = (p: GlowUpProps) => Math.round((p.reveal.slowSeconds / SLOW) * 30);
export const glowUpFrames = (p: GlowUpProps) => p.photos.reduce((sum, photo) => sum + photo.frames, 0) + fastFrames(p) + slowFrames(p);

function Stamp({ year, then }: { year: string; then: boolean }) {
  const style: CSSProperties = then
    ? { fontFamily: vt, fontSize: 92, color: "#ffb347", textShadow: "0 0 12px rgba(255,150,40,0.8), 2px 2px 0 rgba(0,0,0,0.5)", letterSpacing: "0.04em" }
    : { fontFamily: sans, fontWeight: 700, fontSize: 54, color: "#fff", textShadow: "0 2px 8px rgba(0,0,0,0.6)", letterSpacing: "0.02em" };
  return <div style={{ position: "absolute", right: 70, bottom: 420, ...style }}>{then ? `▶ ${year}` : year}</div>;
}

function PhotoShot({ photo }: { photo: Photo }) {
  const f = useCurrentFrame();
  const then = photo.era === "then";
  // Slow push-in, with a quick settle on the cut.
  const scale = interpolate(f, [0, photo.frames], [1.02, 1.1], clamp) * interpolate(f, [0, 4], [1.06, 1], clamp);
  return <AbsoluteFill>
    <Img src={staticFile(photo.src)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale})`,
      filter: then ? "sepia(0.35) saturate(0.8) contrast(0.92) brightness(1.04)" : "contrast(1.06) saturate(1.05)" }} />
    {then && <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.45) 100%)" }} />}
    <Stamp year={then ? "2016" : "2026"} then={then} />
  </AbsoluteFill>;
}

export function GlowUpCut(props: GlowUpProps) {
  const f = useCurrentFrame();
  let at = 0;
  const shots = props.photos.map((photo) => { const start = at; at += photo.frames; return { photo, start }; });
  const revealAt = at, slowAt = revealAt + fastFrames(props);
  const firstNow = shots.find((shot) => shot.photo.era === "now")?.start ?? -100;
  return <AbsoluteFill style={{ background: "#000" }}>
    {shots.map(({ photo, start }, index) => <Sequence key={index} from={start} durationInFrames={photo.frames} layout="none"><PhotoShot photo={photo} /></Sequence>)}
    <Sequence from={revealAt} durationInFrames={fastFrames(props)} layout="none">
      <Video src={staticFile(props.reveal.src)} startFrom={Math.round(props.reveal.fastFrom * 30)} playbackRate={FAST} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    </Sequence>
    <Sequence from={slowAt} layout="none">
      <Video src={staticFile(props.reveal.src)} startFrom={Math.round(props.reveal.slowFrom * 30)} playbackRate={SLOW} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    </Sequence>
    {f >= revealAt && <Stamp year="2026" then={false} />}
    {/* The one line: the trend itself, only while the "then" photos play. */}
    {f < firstNow && <div style={{ position: "absolute", left: 80, right: 80, top: 520, textAlign: "center", fontFamily: sans, fontWeight: 700, fontSize: 60,
      color: "#fff", textShadow: "0 2px 6px rgba(0,0,0,0.6), 0 0 2px rgba(0,0,0,0.6)", opacity: interpolate(f, [0, 4], [0, 1], clamp) }}>{props.hook}</div>}
    {/* White flash where 2016 turns into 2026. */}
    {f >= firstNow && <AbsoluteFill style={{ background: "#fff", opacity: interpolate(f, [firstNow, firstNow + 5], [0.95, 0], clamp) }} />}
    {f >= firstNow && <div style={{ position: "absolute", left: 80, right: 80, top: 520, textAlign: "center", fontFamily: sans, fontWeight: 700, fontSize: 60,
      color: "#fff", textShadow: "0 2px 6px rgba(0,0,0,0.6), 0 0 2px rgba(0,0,0,0.6)", opacity: interpolate(f, [firstNow + 2, firstNow + 6], [0, 1], clamp) }}>{props.payoff}</div>}
  </AbsoluteFill>;
}
