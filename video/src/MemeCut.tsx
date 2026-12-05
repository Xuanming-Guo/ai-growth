import type { CSSProperties } from "react";
import { AbsoluteFill, Easing, interpolate, Sequence, spring, staticFile, useCurrentFrame, Video } from "remotion";
import { loadFont } from "@remotion/google-fonts/Outfit";

// A creator's post in a format that is viral right now, not an ad: full-screen footage, native meme text,
// a beat change on the punchline, and only a small sponsor tag at the end.
// The trend and its wording come from props (the trend radar); nothing here is invented at render time.

const F = loadFont("normal", { weights: ["700", "800", "900"] }).fontFamily;
const pink = "#ff3d7f", orange = "#ff7a2f", violet = "#b85cff";
const ease = Easing.bezier(0.22, 1, 0.36, 1);
const ramp = (f: number, a: number, b: number, from = 0, to = 1) => interpolate(f, [a, b], [from, to], { easing: ease, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
const pop = (f: number, at: number) => spring({ frame: f - at, fps: 30, config: { damping: 11, mass: 0.6 } });

export type MemeCutProps = {
  trend: string;                         // e.g. "I got so mad"
  setup: { clip: string; startSeconds: number; text: string };
  punch: { clip: string; startSeconds: number; text: string };
  sponsor?: { business: string; code?: string };
};
export const memeCutFrames = 270; // 9 seconds: memes are short
export const memeCutDefaults: MemeCutProps = {
  trend: "I got so mad",
  setup: { clip: "cut/b.mp4", startSeconds: 1.6, text: "I got so mad Ancoats Coffee ran out of oat milk" },
  punch: { clip: "cut/b.mp4", startSeconds: 8, text: "that I ordered two flat whites to calm down" },
  sponsor: { business: "Ancoats Coffee Co.", code: "ABG20" },
};

/** TikTok-native caption: white, heavy, black outline, sits in the top safe area. */
function MemeText({ text, at, top }: { text: string; at: number; top: number }) {
  const f = useCurrentFrame();
  const p = pop(f, at);
  const style: CSSProperties = {
    position: "absolute", left: 60, right: 60, top, textAlign: "center", fontFamily: F, fontWeight: 900, fontSize: 74, lineHeight: 1.08,
    color: "#fff", WebkitTextStroke: "10px #000", paintOrder: "stroke fill", letterSpacing: "-0.01em",
    transform: `scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 3),
  };
  return <div style={style}>{text}</div>;
}

function Shot({ clip, startSeconds, zoom }: { clip: string; startSeconds: number; zoom: number }) {
  return <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
    <Video src={staticFile(clip)} startFrom={Math.round(startSeconds * 30)} style={{ width: "100%", height: "100%", objectFit: "cover" }} volume={1} />
  </AbsoluteFill>;
}

export function MemeCut(props: MemeCutProps) {
  const f = useCurrentFrame();
  const punchAt = 120;
  // Slow push-in on the setup, a hard punch-in on the punchline (the meme's beat change).
  return <AbsoluteFill style={{ background: "#000" }}>
    <Sequence from={0} durationInFrames={punchAt} layout="none">
      <Shot clip={props.setup.clip} startSeconds={props.setup.startSeconds} zoom={1 + ramp(f, 0, punchAt, 0, 0.06)} />
      <MemeText text={props.setup.text} at={4} top={210} />
    </Sequence>
    <Sequence from={punchAt} layout="none">
      <Shot clip={props.punch.clip} startSeconds={props.punch.startSeconds} zoom={1.18 - ramp(f, punchAt, punchAt + 6, 0, 0.08)} />
      <MemeText text={props.punch.text} at={punchAt + 3} top={210} />
      {/* White flash on the cut. */}
      <AbsoluteFill style={{ background: "#fff", opacity: 1 - ramp(f, punchAt, punchAt + 5) }} />
    </Sequence>
    {props.sponsor && <div style={{
      position: "absolute", left: 60, bottom: 330, display: "flex", alignItems: "center", gap: 14, padding: "14px 22px", borderRadius: 999,
      background: "rgba(255,255,255,0.94)", fontFamily: F, fontWeight: 800, fontSize: 30, color: "#0b0b0f",
      transform: `translateY(${(1 - pop(f, punchAt + 40)) * 30}px)`, opacity: ramp(f, punchAt + 40, punchAt + 48),
    }}>
      <span style={{ width: 22, height: 22, borderRadius: 99, background: `radial-gradient(circle at 35% 35%, ${orange}, ${pink} 45%, ${violet})` }} />
      {props.sponsor.business}{props.sponsor.code ? <span style={{ color: pink }}> · code {props.sponsor.code}</span> : null}
    </div>}
  </AbsoluteFill>;
}
