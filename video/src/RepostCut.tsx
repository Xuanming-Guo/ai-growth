import { AbsoluteFill, interpolate, Sequence, spring, staticFile, useCurrentFrame, Video } from "remotion";
import { loadFont } from "@remotion/google-fonts/Inter";

// A creator's next post cut from their own clips, in the format their breakouts used:
// one short on-screen line in TikTok's plain caption style, the joke carried by the footage.

const F = loadFont("normal", { weights: ["600", "700"] }).fontFamily;

type Shot = { src: string; startSeconds: number; seconds: number; text: string };
export type RepostCutProps = { shots: Shot[] };
export const repostCutDefaults: RepostCutProps = {
  shots: [
    { src: "cut/mh_setup.mp4", startSeconds: 2.4, seconds: 1.9, text: "my cut lasted 4 days" },
    { src: "cut/mh_punch.mp4", startSeconds: 1.0, seconds: 4.2, text: "but the back stayed" },
  ],
};
export const repostCutFrames = (props: RepostCutProps) => props.shots.reduce((sum, shot) => sum + Math.round(shot.seconds * 30), 0);

/** TikTok's default caption look: white, semibold, soft shadow, centred in the upper third. */
function Caption({ text }: { text: string }) {
  const f = useCurrentFrame();
  const p = spring({ frame: f, fps: 30, config: { damping: 16, mass: 0.5 } });
  return <div style={{
    position: "absolute", left: 90, right: 90, top: 560, textAlign: "center", fontFamily: F, fontWeight: 700, fontSize: 58, lineHeight: 1.15,
    color: "#fff", textShadow: "0 2px 6px rgba(0,0,0,0.55), 0 0 2px rgba(0,0,0,0.6)", opacity: Math.min(1, p * 2), transform: `translateY(${(1 - p) * 10}px)`,
  }}>{text}</div>;
}

export function RepostCut(props: RepostCutProps) {
  let from = 0;
  return <AbsoluteFill style={{ background: "#000" }}>
    {props.shots.map((shot, index) => {
      const length = Math.round(shot.seconds * 30);
      const at = from;
      from += length;
      return <Sequence key={index} from={at} durationInFrames={length} layout="none">
        <Cut shot={shot} first={index === 0} />
      </Sequence>;
    })}
  </AbsoluteFill>;
}

function Cut({ shot, first }: { shot: Shot; first: boolean }) {
  const f = useCurrentFrame();
  // A small punch-in on the second shot lands the reveal; the first holds still.
  const zoom = first ? 1 : interpolate(f, [0, 5], [1.08, 1], { extrapolateRight: "clamp" });
  return <AbsoluteFill>
    <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
      <Video src={staticFile(shot.src)} startFrom={Math.round(shot.startSeconds * 30)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    </AbsoluteFill>
    <Caption text={shot.text} />
  </AbsoluteFill>;
}
