import { siInstagram, siTiktok, siYoutube } from "simple-icons";

// Official platform marks (Simple Icons, CC0), used to say which public sources Sendwise reads.
export const platformIcons = {
  instagram: { name: "Instagram", path: siInstagram.path, color: "#FF0069" },
  tiktok: { name: "TikTok", path: siTiktok.path, color: "#FFFFFF" },
  youtube: { name: "YouTube", path: siYoutube.path, color: "#FF0000" },
} as const;
export type PlatformKey = keyof typeof platformIcons;

export function PlatformIcon({ platform, size = 20, color }: { platform: PlatformKey; size?: number; color?: string }) {
  const icon = platformIcons[platform];
  return <svg role="img" aria-label={icon.name} width={size} height={size} viewBox="0 0 24 24" fill={color || icon.color}><path d={icon.path} /></svg>;
}
