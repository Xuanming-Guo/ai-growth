# Creator pipeline: shipped path and next architecture

## Product promise

For a creator with existing footage, ABG should identify a useful past signal, turn their own file into a new short video, and help them measure and sell the result. A handle alone is sufficient to request **public TikTok metadata**; it is not sufficient to access an account's complete history, download its source footage, prove ownership, or post on its behalf.

The entry path is `/` → `/create?platform=…&handle=…` → public sample or manual starting point → owned file → hook/caption suggestion → browser export → publish in the platform app → proof card/monitoring/campaigns. The `/start`, `/growth`, `/studio`, `/monitor`, `/local`, and `/leaderboard` flows remain available.

## Working implementation

| Step | Implementation | Evidence shown to creator |
| --- | --- | --- |
| Enter account | Platform and handle in the homepage and `/create` | Selected platform |
| Public TikTok sample | D1 queue, GitHub Actions OIDC, `yt-dlp` profile listing every five minutes | Sample size, scan time, public snapshot counts, own median |
| Instagram | Existing connected Apify agent remains optional; the new path explains when it is unavailable | Manual counts remain labelled self-reported |
| Choose a post | Highest views relative to the account's own sample median | Original URL and observed views |
| Create | Creator selects a video file they own; browser trims and overlays a hook; Claude can draft copy from supplied text | Local preview, output format, editable caption |
| Track and sell | Existing proof card, published-link, niche monitoring, campaigns and leaderboard | Public vs self-reported sources remain distinct |

The TikTok worker reads up to 20 recent public posts per requested handle. GitHub may delay scheduled runs, and TikTok may block profile listing. The interface reports an unavailable result instead of inventing one. The video editor runs on the creator's device. An Instagram-ready MP4 depends on browser support; WebM is accepted in TikTok's developer media specification but is not the listed Instagram Reels format.

## Data flow and controls

```mermaid
flowchart LR
  B[Phone browser] -->|request handle| W[ABG Worker]
  W -->|bounded queue| D[(D1 public_tiktok_scans)]
  G[GitHub scheduled runner] -->|OIDC signed request| W
  G -->|public profile list| T[TikTok]
  G -->|post metadata| W
  W --> P[(D1 public_tiktok_posts)]
  B -->|topic or past caption| A[Claude via Worker]
  B -->|creator-owned file| E[Browser video editor]
  E -->|download| B
```

The public scan API validates handles, limits its body and queues at most 40 new scans globally per day plus an IP-based hourly cap. Worker ingestion requires a signed, short-lived GitHub Actions OIDC token bound to this repository, branch and workflow; the JSON batch is bounded and validated. AI drafts share the site's AI limits and allow three per browser session per day. Video bytes are processed locally in this path. No social password is collected, no automatic outreach is sent, and no platform post is made without the creator.

## What a complete zero-effort version requires

1. **Connected accounts.** Meta's Instagram API with Instagram Login and TikTok's Display API require app setup, permissions and creator authorization. Paginate the creator's accessible media history; store source, sample size, retrieval time and per-post metrics. The official TikTok Display API exposes video metadata and embed links, not downloadable originals. [Meta API changelog](https://developers.facebook.com/docs/instagram/platform/instagram-api/changelog/), [TikTok Display API setup](https://developers.tiktok.com/docs/en/display-api-get-started/), [TikTok video object](https://developers.tiktok.com/doc/tiktok-api-v2-video-object).
2. **Owned media.** Use a creator-authorized original upload or a platform-approved media source. Keep a rights acknowledgement and an R2 object with short retention. A typed public handle does not establish rights to republish its videos.
3. **Trend database.** Continuously collect *consented* accounts and permitted public examples. Save dated view snapshots, niche, format and hook annotations. Compare 24–48 hour velocity with that creator's baseline and account size, rather than ranking lifetime views across unrelated accounts. Track provenance and failure rates for each source.
4. **Real editing.** Extract sampled frames and speech transcript, detect scene/voice boundaries, propose cut points, render a standard MP4/H.264/AAC server-side, and let the creator preview and approve. The current browser editor trims one file with a text overlay; it does not inspect motion, hear the audio or autonomously reuse posted media.
5. **Publishing and feedback.** Request reviewed platform publishing scopes, then record publish IDs and pull dated metrics. Until approved, keep final publishing in the creator's app. The next recommendation should compare equal-age results and change one variable at a time.
6. **Paid collaborations.** Match opted-in creators and local businesses by niche, area, budget and deliverables. A proof card should show source and observation time. Add a shared brief covering deliverables, revisions, usage rights, ad disclosure, payment amount and trigger; confirm actual payment independently. Do not call a self-entered view count or a brand reply a verified sale.

## Why the money problem is plausible

UK government qualitative research interviewed 34 creators and describes limited time to pursue income, low-value gifting as an early step, and negotiated sponsorship/UGC contracts with review periods and invoices. It is evidence of real creator workflows, **not a market-size estimate**. [HMRC/NatCen creator research](https://www.gov.uk/government/publications/understanding-social-media-content-creators/research-to-understand-social-media-content-creators). A small brand's account of paying three creators with inconsistent outcomes, and a UK discussion of unclear deliverables and payment triggers, are useful interview prompts, **not proof of prevalence**. [Brand account](https://www.reddit.com/r/influencermarketing/comments/1xopywf/influencers_didnt_work_for_our_small_skincare/), [collaboration discussion](https://www.reddit.com/r/smallbusiness/comments/1thqau6/where_do_brandcreator_collaborations_quietly/). Paid or gifted posts need clear advertising disclosure. [UK CMA guidance for brands](https://www.gov.uk/government/publications/reviews-and-social-media-endorsements-guidance-for-businesses-and-brands/social-media-endorsements-guidance-for-brands).

## Hackathon proof

Report distinct public handles requested for scanning, scans with public results, creators who exported a video, published links, repeat result readings, business applications, letters of intent and verified payments **separately**. Do not count queued scans as users who received an output, or estimate revenue from a rate card. Interview creators who already have camera-roll files and local businesses who currently commission content; ask each for a concrete next action or paid pilot.
