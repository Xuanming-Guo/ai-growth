import { Composition } from "remotion";
import { CreatorCut, creatorCutDefaults, creatorCutFrames } from "./CreatorCut";
import { GlowUpCut, glowUpDefaults, glowUpFrames } from "./GlowUpCut";
import { MemeCut, memeCutDefaults, memeCutFrames } from "./MemeCut";
import { RepostCut, repostCutDefaults, repostCutFrames } from "./RepostCut";

// Vertical creator cuts. Each takes the creator's own media (in public/) and its lines as props.
export function Root() {
  return <>
    <Composition id="CreatorCut" component={CreatorCut} durationInFrames={creatorCutFrames(creatorCutDefaults)} fps={30} width={1080} height={1920} defaultProps={creatorCutDefaults} />
    <Composition id="MemeCut" component={MemeCut} durationInFrames={memeCutFrames} fps={30} width={1080} height={1920} defaultProps={memeCutDefaults} />
    <Composition id="RepostCut" component={RepostCut} durationInFrames={repostCutFrames(repostCutDefaults)} fps={30} width={1080} height={1920} defaultProps={repostCutDefaults} />
    <Composition id="GlowUpCut" component={GlowUpCut} durationInFrames={glowUpFrames(glowUpDefaults)} fps={30} width={1080} height={1920} defaultProps={glowUpDefaults} />
  </>;
}
