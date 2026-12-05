import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, Sequence, spring, staticFile, useCurrentFrame, Video } from "remotion";
import { loadFont } from "@remotion/google-fonts/Outfit";

// "Make it for me": a creator's own footage cut into a vertical post in the launch film's look
// (white stage, Outfit, gradient accent words, gradient-glow footage cards, word-by-word reveals).
// Every number comes from props; nothing here is invented.

const F = loadFont("normal", { weights: ["500", "600", "700", "800"] }).fontFamily;
const ink = "#0b0b0f", mute = "#8d8d96", pink = "#ff3d7f", orange = "#ff7a2f", blue = "#5b78ff", violet = "#b85cff", green = "#34d27b";
const ease = Easing.bezier(0.22, 1, 0.36, 1);
const ramp = (f: number, a: number, b: number, from = 0, to = 1) => interpolate(f, [a, b], [from, to], { easing: ease, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
const pop = (f: number, at: number, damping = 14, mass = 0.7) => spring({ frame: f - at, fps: 30, config: { damping, mass } });
const gradText: CSSProperties = { background: `linear-gradient(180deg, ${orange} 4%, ${pink} 38%, #7a6bff 76%, #dfe6ff 100%)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" };
const mesh = (t: number) => {
  const p = (a: number, b: number, s: number) => `${50 + a * Math.sin(t * s)}% ${50 + b * Math.cos(t * s * 0.8)}%`;
  return `radial-gradient(75% 85% at ${p(32, 24, 0.9)}, ${orange} 0%, ${orange}cc 30%, transparent 72%), radial-gradient(70% 80% at ${p(-34, 28, 0.7)}, ${blue} 0%, ${blue}cc 28%, transparent 70%), radial-gradient(60% 70% at ${p(24, -34, 1.1)}, ${violet} 0%, transparent 66%), ${pink}`;
};

export type Clip = { src: string; startSeconds: number };
export type CreatorCutProps = {
  handle: string;
  clips: Clip[];                      // the creator's own posts, one beat each (cycled)
  hook: string;
  lines: [string, string, string];
  cta: string;
  accent?: string[];                  // words to colour with the gradient
  stat?: { views: number; usual: number };
  endCard?: { business: string; offer: string; code?: string };
};
export const BEAT = 90; // 3 seconds a beat at 30fps
export const creatorCutFrames = (props: CreatorCutProps) => BEAT * 4 + (props.endCard ? 75 : 0);
export const creatorCutDefaults: CreatorCutProps = {
  handle: "sample.creator",
  clips: [{ src: "cut/a.mp4", startSeconds: 0 }, { src: "cut/b.mp4", startSeconds: 0 }],
  hook: "Where I hide when I need 10 minutes",
  lines: ["Find the one spot nobody checks", "Bring a flat white with you", "Thank me later"],
  cta: "Show the code at the till",
  accent: ["hide", "nobody", "flat", "later", "code"],
  stat: { views: 16000, usual: 1200 },
  endCard: { business: "Ancoats Coffee Co.", offer: "20% off your first flat white", code: "ABG20" },
};

const compact = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}m` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : `${n}`);

/** Words rise in one after another; accent words take the gradient. */
function Say({ text, at, size, accent = [], each = 4, align = "center", style }: { text: string; at: number; size: number; accent?: string[]; each?: number; align?: "center" | "left"; style?: CSSProperties }) {
  const f = useCurrentFrame();
  return <div style={{ fontFamily: F, fontWeight: 700, fontSize: size, letterSpacing: "-0.04em", lineHeight: 1.08, textAlign: align, color: ink, ...style }}>
    {text.split(" ").map((w, i) => {
      const p = pop(f, at + i * each, 13);
      const hot = accent.some((a) => w.toLowerCase().replace(/[.,!?]/g, "") === a.toLowerCase());
      return <span key={i} style={{ display: "inline-block", marginRight: size * 0.24, opacity: Math.min(1, p * 2), transform: `translateY(${(1 - p) * size * 0.35}px)`, ...(hot ? { ...gradText, paddingBottom: size * 0.12 } : {}) }}>{w}</span>;
    })}
  </div>;
}

/** Footage in a rounded card with the moving gradient as its glow and border. */
function FootageCard({ clip, at, children }: { clip: Clip; at: number; children?: ReactNode }) {
  const f = useCurrentFrame();
  const p = pop(f, at, 16, 0.8);
  const out = ramp(f, at + BEAT - 8, at + BEAT);
  const t = f / 30;
  return <div style={{ position: "absolute", left: 120, top: 360, width: 840, height: 1100, transform: `translateY(${(1 - p) * 160 - out * 60}px) scale(${0.9 + 0.1 * p - out * 0.04}) rotate(${(1 - p) * -3}deg)`, opacity: Math.min(1, p * 1.6) * (1 - out) }}>
    <div style={{ position: "absolute", inset: -26, borderRadius: 90, background: mesh(t), filter: "blur(36px)", opacity: 0.55 }} />
    <div style={{ position: "absolute", inset: 0, borderRadius: 64, padding: 7, background: mesh(t + 1) }}>
      <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 58, overflow: "hidden", background: "#111" }}>
        <Video src={staticFile(clip.src)} startFrom={Math.round(clip.startSeconds * 30)} style={{ width: "100%", height: "100%", objectFit: "cover" }} volume={0.9} />
        {children}
      </div>
    </div>
  </div>;
}

function Chip({ children, at, style }: { children: ReactNode; at: number; style?: CSSProperties }) {
  const f = useCurrentFrame();
  const p = pop(f, at, 12, 0.6);
  return <div style={{ position: "absolute", display: "flex", alignItems: "center", gap: 14, padding: "16px 26px", borderRadius: 999, background: "#fff", boxShadow: "0 24px 50px -20px rgba(30,10,60,0.35)", fontFamily: F, fontWeight: 700, fontSize: 34, color: ink, transform: `scale(${p})`, opacity: Math.min(1, p * 2), ...style }}>{children}</div>;
}

const Check = () => <span style={{ display: "grid", placeItems: "center", width: 38, height: 38, borderRadius: 999, background: green, color: "#fff", fontSize: 24, fontWeight: 800 }}>✓</span>;

function Beat({ index, props }: { index: number; props: CreatorCutProps }) {
  const f = useCurrentFrame(); // relative to this beat
  const base = props.clips[index % props.clips.length];
  // A clip that comes round again continues three seconds later instead of repeating its opening.
  const clip = { ...base, startSeconds: base.startSeconds + Math.floor(index / props.clips.length) * 3 };
  const text = index === 0 ? props.hook : props.lines[index - 1];
  const at = 0;
  const showStat = index === 2 && props.stat;
  const count = props.stat ? Math.round(props.stat.views * ramp(f, at + 10, at + 45)) : 0;
  return <>
    <FootageCard clip={clip} at={at}>
      {index === 0 && <div style={{ position: "absolute", left: 28, top: 28, padding: "10px 18px", borderRadius: 999, background: "rgba(255,255,255,0.92)", fontFamily: F, fontWeight: 700, fontSize: 28, color: ink }}>@{props.handle}</div>}
    </FootageCard>
    <div style={{ position: "absolute", left: 80, right: 80, top: 120, minHeight: 200, display: "grid", placeItems: "end center" }}>
      <Say text={text} at={at + 6} size={index === 0 ? 84 : 76} accent={props.accent} />
    </div>
    {showStat && <Chip at={at + 8} style={{ left: 150, top: 1380 }}><Check />{count.toLocaleString("en-GB")} views<span style={{ ...gradText, marginLeft: 6 }}>{Math.round((props.stat!.views / props.stat!.usual) * 10) / 10}x</span><span style={{ color: mute, fontWeight: 600 }}>your usual</span></Chip>}
    {index === 3 && <div style={{ position: "absolute", left: 80, right: 80, top: 1530, display: "grid", placeItems: "center" }}>
      <Say text={props.cta} at={at + 30} size={54} accent={props.accent} style={{ fontWeight: 600 }} />
    </div>}
  </>;
}

function EndCard({ card, at }: { card: NonNullable<CreatorCutProps["endCard"]>; at: number }) {
  const f = useCurrentFrame();
  const p = pop(f, at, 15, 0.8);
  return <AbsoluteFill style={{ background: "#fff", opacity: ramp(f, at, at + 8) }}>
    <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", alignContent: "center", gap: 34, transform: `translateY(${(1 - p) * 80}px)` }}>
      <div style={{ fontFamily: F, fontWeight: 600, fontSize: 40, color: mute, letterSpacing: "0.02em" }}>Made for</div>
      <Say text={card.business} at={at + 4} size={110} style={{ fontWeight: 800, maxWidth: 920 }} />
      <Say text={card.offer} at={at + 16} size={58} accent={card.offer.split(" ")} style={{ maxWidth: 900 }} />
      {card.code && <div style={{ marginTop: 20, padding: "26px 46px", borderRadius: 999, background: `linear-gradient(90deg, ${orange}, ${pink} 55%, ${violet})`, color: "#fff", fontFamily: F, fontWeight: 800, fontSize: 52, letterSpacing: "0.04em", transform: `scale(${pop(f, at + 26, 11, 0.6)})`, boxShadow: `0 30px 60px -20px ${pink}99` }}>CODE {card.code}</div>}
      {card.code && <div style={{ fontFamily: F, fontWeight: 600, fontSize: 34, color: mute, opacity: ramp(f, at + 34, at + 44) }}>Show it at the till</div>}
    </div>
  </AbsoluteFill>;
}

export function CreatorCut(props: CreatorCutProps) {
  const f = useCurrentFrame();
  const t = f / 30;
  return <AbsoluteFill style={{ background: "#fff", overflow: "hidden" }}>
    {/* Soft moving colour behind the white stage, as in the launch film. */}
    <div style={{ position: "absolute", left: -200, right: -200, bottom: -520, height: 900, background: mesh(t * 0.6), filter: "blur(120px)", opacity: 0.22 }} />
    {[0, 1, 2, 3].map((index) => <Sequence key={index} from={index * BEAT} durationInFrames={BEAT} layout="none">
      <Beat index={index} props={props} />
    </Sequence>)}
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 60, display: "flex", justifyContent: "center", gap: 12 }}>
      {[0, 1, 2, 3].map((index) => <div key={index} style={{ width: 120, height: 8, borderRadius: 99, background: "#ececf0", overflow: "hidden" }}>
        <div style={{ width: `${ramp(f, index * BEAT, (index + 1) * BEAT) * 100}%`, height: "100%", background: `linear-gradient(90deg, ${orange}, ${pink})` }} />
      </div>)}
    </div>
    {props.endCard && <Sequence from={BEAT * 4} layout="none"><EndCard card={props.endCard} at={0} /></Sequence>}
  </AbsoluteFill>;
}
