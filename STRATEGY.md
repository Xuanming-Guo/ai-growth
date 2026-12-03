# Sendwise strategy MVP

The homepage offers two equal paths: **Launch a new account** and **Grow an account I already have**. Both lead to `/growth`, a phone-first, three-step onboarding flow. Creators enter their platform, audience, topic, experience, available time, posting window, and goal. Existing creators can add up to three direct post links, notes, and self-reported counts. Anyone can add up to three reference links and notes. Email sign-in is required only when saving the generated strategy.

## What a creator gets

- Three post briefs appear first. Every brief has a hook, three talking points, caption, call to action, and a distribution action. Account promise, bio, themes, and the seven-day checklist remain stored for compatibility but are no longer shown on the strategy dashboard.
- Below the briefs, bar charts show actual creator-entered or public YouTube view counts when available. Empty states never invent niche figures. A seven-day posting experiment shows Claude's proposed slots and a reason for each posting day; it is not measured audience activity.
- A dashboard to add published links, record dated result readings, upload a raw or edited video for frame-based review, and request revised briefs after publishing or reviewing a video.
- A link from each brief to `/studio`, where the existing Reel maker can render a video. Filming, platform account creation, and posting remain optional and under the creator's control.

## Data and trust boundaries

`strategy_plans`, `strategy_posts`, `strategy_metrics`, `strategy_actions`, and `strategy_videos` are separate from Reel projects. Every strategy endpoint requires the existing email-account session. Plan, post, metric, and video access is checked against the account ID. Video files are stored privately in the Site's R2 bucket and served through an owner-checked route. Video uploads are limited to 30 MB, 10 minutes, accepted MIME types, and MP4/WebM signatures; the browser must decode the file to sample frames. The AI sees sampled JPEG frames and an optional creator-entered transcript, not full motion or audio. Feedback includes this limitation. The original uploaded video can be downloaded; it is not automatically edited by the strategy tool.

All write endpoints use same-origin checks and the shared IP write limits. AI requests reuse the existing per-account and global daily reservations. Strategy creation is capped at five plans per account per day; video reviews are capped at three per account per day. The public traction endpoint reports counts only, never emails or strategy contents. User-entered views, likes, comments, and shares are always labelled `self_reported`.

## Market research and tracking

Claude tries a bounded web search for current, cited niche and timing context when a strategy is created. It is limited to two searches per request and 20 new research requests per day; successful results are cached for 24 hours and source links appear below the week chart. A failed or unsupported search does not block the strategy. The web note may rely on broad platform studies, so it never proves an optimal time for this creator. [Claude web search](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool)

Without a platform credential, the strategy can use the creator's own notes, links, and self-entered results. It does **not** inspect the contents or metrics of arbitrary links. Adding `YOUTUBE_API_KEY` as a server-side Sites secret enables a bounded official Data API search for up to five recent public examples, cached for 24 hours and capped at 20 new searches per day. The related YouTube sample can appear for either platform, but on Instagram it is cross-platform context only. Supplied and newly published YouTube links can retrieve public views, likes, and comments. Public counts are labelled `youtube_public`; retention, audience activity, and private analytics are unavailable without the channel owner's OAuth consent. Search examples are context, not proof of what will perform for a new account. [YouTube search](https://developers.google.com/youtube/data/reference/rest/v3/search/list), [public video statistics](https://developers.google.com/youtube/data/reference/rest/v3/videos/list)

Instagram personal accounts do not provide official insights to this app. Professional-account insights require a connected account, Meta permissions, and Advanced Access for outside creators. This new strategy area currently accepts manual results; the older Reel area has a separate optional owned-account Meta connection. A direct Instagram URL is not verified proof of views or publishing. [Meta Insights](https://developers.facebook.com/documentation/instagram-platform/insights)

Posting time is a **test based on availability and available research**, not a claimed optimal slot. Each future result is a dated snapshot so creators can compare similar post ages. The app does not claim a causal explanation from a few posts.

## APIs and deployment

`POST /api/strategy/plans` creates a strategy; `GET /api/strategy/plans` lists the account's plans; `GET /api/strategy/plans/:id` reads the dashboard. Nested `posts`, `actions`, `videos`, and `revise` routes change the owned plan. `POST /api/strategy/posts/:id/metrics` saves a manual reading; `/sync` gets YouTube public counts when configured. `GET /api/strategy/videos/:id` streams the original owner-only video with range support. The schema is in `db/schema.ts`, with migrations `0019` and `0020`.

The Site uses Cloudflare Workers through ChatGPT Sites, D1 for records, R2 for files, and Claude through `ANTHROPIC_API_KEY`. Hosted migrations run during Sites publication. The GitHub repo is a source snapshot; GitHub pushes do not deploy to Sites automatically.

## Hackathon evidence

Use `/live` or `/api/traction` with the event window. Report these separately: signed-in accounts that saved a strategy, creators who linked a post to a generated brief, published links, result readings, frame-based video reviews, creators returning to take an action after six hours, waitlist emails, Reel saves, and confirmed external Stripe payments. A signup is not a product user; a link is creator-submitted; manually entered results are unverified; Stripe payments must be checked in Stripe. Exclude team and QA accounts from judge figures.

## Verification

`node --test scripts/strategy.test.mjs scripts/request-policy.test.mjs` covers link parsing, invalid metrics, strategy structure, and limits. `node scripts/strategy-smoke.mjs` runs against a **local built Worker only** and checks both onboarding paths, account ownership, invalid links/results, action completion, post linking, metric readings, and existing pages. Real phone video sampling and live Claude output still require a device and configured key check. Keep the existing `/check` device test for the Reel exporter.
