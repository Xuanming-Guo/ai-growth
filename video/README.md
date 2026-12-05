# ABG video templates (Remotion)

Vertical 1080x1920 cuts made from a creator's own photos and clips. Separate from the site build.

| Composition | What it is |
|---|---|
| `GlowUpCut` | "then" photos (warm, faded, camcorder stamp) into "now" shots and a slow reveal, with a trend line split across the cut (e.g. the Creep progress trend) |
| `RepostCut` | two of the creator's clips, one short caption each in TikTok's plain style |
| `MemeCut` | full-screen footage, meme text, punchline cut, small sponsor tag |
| `CreatorCut` | launch-film look: white stage, gradient footage cards, views chip, business end card |

```bash
cd video && npm install
npx remotion render src/index.ts GlowUpCut out/cut.mp4 --props=props.json
```

Clips must be re-encoded to constant 30fps H.264 first (TikTok downloads have uneven frame timing):
`ffmpeg -i in.mp4 -vf fps=30 -fps_mode cfr -c:v libx264 -bf 0 -g 30 -video_track_timescale 30000 out.mp4`.
The default props point at test media that is not committed; pass your own paths under `public/`.
