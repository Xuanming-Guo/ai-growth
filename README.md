# ABG

The public homepage starts with a handle and opens `/create`. For a public TikTok account, ABG scans accessible posts, prepares a 12-second vertical MP4 and caption, and shows the measured account evidence underneath. The older proof-card and pitch path remains at `/start`: a creator enters an Instagram handle and either reads public reel counts (when Apify is configured) or enters recent view counts. A private claim token prevents someone who only has a public card link from using it as their own. Local businesses can submit a campaign at `/local`, review applicants from a private report link, and record posts and code redemptions. Campaigns and budgets are self-submitted; ABG does not verify businesses, reserve funds, process payments, or confirm creator earnings.

The previous tools remain available: `/growth` for launch and growth strategies, `/studio` for the Reel maker, and `/waitlist` for early-access updates. See [STRATEGY.md](STRATEGY.md) for the strategy architecture and [START_HERE.md](START_HERE.md) for the original hackathon walkthrough.

Waitlist emails are normalized and deduplicated in `pilot_interest`. The form also accepts an optional social handle or HTTPS profile link, stored in `social_profile`; an existing signup can fill an empty profile on a later submission. `POST /api/interest` accepts a small JSON body and is subject to the shared same-origin policy plus a signup-specific limit of 120 attempts per client address per hour. `/api/traction` and `/live` report distinct waitlist emails separately from product activity; the emails are self-entered and unverified. No public endpoint returns the addresses or profiles.

## Handle to video (`/create`)

1. A visitor enters a TikTok handle. `/api/agent/public-tiktok` first tries a bounded recent public listing directly from Sites compute (up to 30 posts, at most two pages). If TikTok blocks that request, the scan is queued for a GitHub Actions runner that can fetch up to 500 accessible posts with `yt-dlp`. A separate worker inspects sampled frames from a few posts. These are snapshots, not complete private/deleted history or full audio/video analysis. The GitHub schedule checks for queued work, but GitHub may delay or skip scheduled runs. An optional server-side `GITHUB_ACTIONS_TOKEN` enables immediate dispatch of the fallback runner.
2. Once the listing is ready, `/api/agent/prepared-video` uses the configured Anthropic key to write an original hook, three short screen lines, CTA and caption using the observed captions and visual notes. The session-owned job is stored in `prepared_videos` (migration `0034`). Five non-failed jobs per visitor and 60 globally are allowed per rolling day; the request policy also limits requests per client address. A new visitor needs no account or questionnaire.
3. `.github/workflows/prepared-video.yml` checks for queued jobs on pushes and its five-minute schedule, independently of the profile scanner. It retrieves one visually inspected source post when available, validates source identity, and remixes video footage or slideshow images into a silent 720 × 1280 H.264 MP4. If no inspected source or retrievable media is available, it labels the result as a text-only fallback. The GitHub runner authenticates to the Site through OIDC. The Site stores the MP4 in R2 and serves playback/download only to the requesting browser session, including byte-range playback. GitHub may delay scheduled jobs; the browser polls for progress.
4. The page shows the video and caption first, then measured median and best views, sampled-frame notes, candidate posts and actual reused source links. It can suggest local businesses with source links and drafts that the creator reviews and sends. It does not contact businesses, verify interest, process payment, post to TikTok, or attach music. Only reuse account media you own or have permission to use. Instagram automatic media access is not connected; its `/create` path offers the manual upload editor.

Production smoke check on 5 December 2026: `@mouse_house06` produced a 428,094-byte MP4 using two prior slideshows in about 2 minutes 45 seconds from request to ready. The session-owned file served `206` for range playback and `404` without the requesting session. This was an internal test, not a customer or traction figure.

## Optional Reel tool journey

1. Open `/studio` and describe the account and desired Reel by typing or voice. Voice uses browser speech recognition where available, with a start/stop button and a typing fallback; optional OpenAI transcription requires a separate OpenAI key. With an Anthropic key, Claude chooses two to six specific shots and a suggested final length for each. Without a key, editable starter plans cover fitness, food, study, style, travel, small business, and a general three-shot story. When a description clearly lists three things to film, those become named upload slots; fitness plans also recognise common exercises and water breaks. If the planning request cannot reach the server after the page has loaded, the browser makes a starter plan locally; that offline plan does not create a plan-usage event.
2. Edit the title, opening line, and shot directions. The opening line appears on the first clip of the exported Reel. Film in the phone camera app and upload one video to each named slot. A phone picker may omit a selected clip's MIME type; known MP4, MOV, M4V, and WebM extensions are then assigned a media type before the browser tests actual playback. The text plan is saved on that device for seven days. Selected clips are also kept locally in browser storage for that draft and restored after a reload. The app checks them again before use and clears them after the Reel is saved. Browser storage can be unavailable or evicted, so users are told when a clip could not be kept.
3. When AI editing is enabled, the browser makes a 12-frame timeline contact sheet for each clip. It waits for the presented frame after seeking when the browser supports `requestVideoFrameCallback`, because Safari can report a completed seek before that frame is drawable. A creator can override both the start and end of a cut if the AI misses the action. With an Anthropic key, the compressed contact sheets go to Claude to choose in and out points, order, and short on-screen text, while respecting manual overrides. Otherwise, frame sampling is skipped and a deterministic cut runs entirely in the browser using the planned shot count and any manual timing. If the AI editing request cannot reach the server, the browser also falls back to that starter cut. The browser composites the video at 540 x 960 with audio and asks for H.264/AAC MP4 first, then generic MP4 or WebM where supported. Media startup and finalization have time limits so a stalled browser can show a retryable error. A finished file is checked for playback, a minimum 3-second duration, an obviously truncated duration, and MP4 codec tracks before it is offered for download. The app warns if its codec tracks cannot be confirmed as H.264 or HEVC video with AAC audio.
4. Preview and download the finished file. On phones that support sharing MP4 files, a Share button also opens the device share sheet. Create an email/password account or sign in when saving the Reel. Planning and downloading need no account. Copy the caption, post manually in Instagram, and add music there. The signed-in creator can open My Reels on another device to add the post URL. Older private tracking links continue to work. Sharing a file does not confirm that it was posted.
5. Add the published Instagram Reel URL and optional view count. A professional-account creator can also copy the share count shown in Instagram Insights. Return to update either count; each changed reading appears in a time-stamped history, clearly marked as creator reported or Instagram verified. Shares are broader than DM sends. The public gallery lists published Reels by views and labels creator-entered metrics. Visitors to a public Reel page can start their own Reel from that page; the first save from a different browser records the source Reel as a referral. If Instagram Login is configured and approved, a professional-account creator can connect their account; ABG matches the Reel to their own media and refreshes verified insights when they open its page. A Reel page shows its video, filming plan, and a tentative outcome analysis that refers to the actual shots. With AI configured, adding a new view or share count also starts a richer analysis automatically. The analysis is saved only if the Reel link and results still match the snapshot the AI read. Saving unchanged counts, or syncing unchanged verified insights, preserves an existing analysis and its result timestamp. A creator can start a linked follow-up from an existing Reel page. The app keeps the hook and later shots, changes the first visual, stores the parent Reel ID, and shows the latest results together. Results should be compared after similar time periods; a view difference alone is not causal evidence.

An Instagram URL alone cannot provide trustworthy view counts. Meta OAuth and verified insights are coded but stay disabled until a Meta app ID, secret, exact redirect URI, and the necessary Meta access are configured. Creators can disconnect Instagram; this removes the stored token, while previously verified results remain labelled with their verification time. Reconnecting to a different account clears the old verified counts and searches the new account's own media; creator-reported counts remain. A sync in progress cannot write results after the linked Reel or connected account changes. When available, the Instagram connection also reads the estimated percentage of initial Reel views skipped in the first three seconds. It does not reveal the exact swipe-away second. When AI is enabled and verified results exist, new prompts can draw tentative inspiration from similar-topic hooks and shot formats with substantial views and shares. For linked follow-ups by the same creator, the AI prompt can also see both first-shot instructions and their latest labelled view counts, with an explicit warning that different posting ages make the comparison observational. The AI prompt can also include shot labels from at least three different self-entered email addresses in the same niche with substantial view and share counts. Email entry does not prove distinct people; those counts are unverified and explicitly labelled low-confidence. Names, email addresses, and exact opening lines are excluded from these reported-format hints. This is retrieval from observed or creator-entered results, not model weight training or proof of causation. The app does not discover trending sounds, attach Instagram music, publish through Instagram, or predict virality. Claude is optional at runtime but required for genuinely custom shot plans, clip-aware edit recipes, and AI outcome analysis. Browser speech recognition works independently; server transcription still requires an OpenAI key.

The editor sends sampled, timestamped stills to Claude, not the raw videos. It cannot hear audio or locate an action boundary between samples with frame-level certainty. The result screen lists chosen in and out points; the creator can return to the upload screen, override a cut, and export again.

## Architecture

```text
Phone browser (React)
  - idea and variable-shot workflow
  - local clip inspection and montage export
  - MP4/WebM download
       |
       v
Cloudflare Worker (Vinext route handlers)
  - /api/plan and /api/edit-plan -> Claude Messages API when configured
  - /api/transcribe -> optional OpenAI audio transcription with a separate key
  - /api/projects and /api/reels -> Cloudflare D1
  - /api/project-video -> Cloudflare R2
  - /api/instagram -> optional Meta OAuth and owned-Reel insights
  - /api/checkout -> optional Stripe Payment Link redirect
```

The creator's raw uploaded clips remain in the browser. Saving uploads the final montage and a small JPEG of its opening frame to R2; that image appears in the public gallery when the Reel is linked. With Claude configured, result analysis may send that saved opening image to Anthropic alongside the planned shots and labelled counts. The image provides evidence about the opening only; the model does not see the rest of the finished video or hear its audio. New saved Reels require an email/password account. Passwords are hashed with PBKDF2-HMAC-SHA256 and a separate salt per account; random 256-bit login tokens are stored only as SHA-256 hashes and sent through HttpOnly, SameSite=Lax cookies. Multiple signed-in devices can manage the same account's Reels. Emails are self-entered and unverified; password reset email is not available. Same-browser legacy Reels with the account's email move to the account at sign-in. Reels from another browser need their existing private tracking link to move safely. Each saved Reel still gets a private, random tracking link whose token is stored only as a SHA-256 hash. Opening it in another browser moves editing access to that browser or its signed-in account and removes the token from the address bar. Issuing a new private link revokes the previous one. Anyone holding the private link can view the owner's email and manage or delete the Reel, so it must not be shared as the public Reel page. A Meta connection follows the account for new signed-in Reels, while a legacy connection may need reconnecting after a private-link transfer. Public Reel pages show the creator's name, video, hook, filming steps, and labelled results; they omit email, the original free-form goal, caption, and edit recipe. The gallery shows only Reels with an Instagram URL. Anyone with an unguessable saved video URL can view that video.

Successful filming plans create a small usage event with a browser session ID, AI or starter source, and timestamp. The event contains no goal text, name, email, or video. Aggregate plan counts in `/api/traction` help distinguish people who used the planner from visitors who only opened the page; one person on two browsers can still count twice.

The same browser can delete a saved Reel from its Reel page. This removes the ABG video, results, and gallery entry; it does not delete a post the creator made in Instagram.

`GET /api/traction` returns public aggregate counts for completed filming plans and in-browser exports, distinct browser sessions that made a plan or finished an export, first-time plan sessions, email accounts created, saved Reels, saved Reels awaiting an Instagram link, distinct creator emails with saved Reels, Instagram links added, and referred saves. It returns neither email addresses nor session IDs. Pass UTC `from` and `to` parameters to count a specific period, for example `/api/traction?from=2026-12-05T09:45:00Z&to=2026-12-05T21:00:00Z`. Browser sessions are not verified people, and account email addresses are not verified. An export event means a playable file was produced in the browser; it does not prove a download. A saved Reel is a completed upload to ABG; a linked Reel is a URL submitted by its creator, not proof that Instagram verified it. Check all figures against team/test activity before reporting hackathon traction.

## Configure and run

Requires Node 22.13+ and npm. From `ai-growth/`:

```powershell
npm ci
npm run build
$env:XDG_CONFIG_HOME=(Join-Path (Get-Location).Path '.xdg')
Get-ChildItem ./drizzle/*.sql | Sort-Object Name | ForEach-Object { node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file $_.FullName }
npm run start -- --port 5179
```

For an existing local database, apply any new SQL file once with `wrangler d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/<migration>.sql`. Production D1 and R2 are bound through Sites.

Optional server-side runtime variables:

| Variable | Purpose |
| --- | --- |
| `ANTHROPIC_API_KEY` | Enables tailored plans, clip-aware edit recipes, coaching, and outcome analysis through Claude |
| `ANTHROPIC_MODEL` | Defaults to `claude-sonnet-5-5`; must accept images and structured JSON output |
| `ANTHROPIC_WORKSPACE_ID` | Required only if the Anthropic API key is scoped to an organization rather than a workspace |
| `APIFY_TOKEN` | Optional paid Apify credential for public Instagram reel scans and campaign view checks. Without it, proof cards require manual view entry and campaign views remain self-reported. |
| `YOUTUBE_API_KEY` | Optional server-side YouTube Data API key for public examples, video counts, and monitoring scans |
| `GITHUB_ACTIONS_TOKEN` | Optional fine-grained GitHub token with **Actions: read and write** permission for `Xuanming-Guo/ai-growth`. When a public TikTok scan is queued, the server dispatches `tiktok-monitor.yml` immediately. Store only as a Sites secret; without it, scans depend on the GitHub schedule. This token is for starting Actions only; scanner-to-Site requests use short-lived GitHub OIDC. |
| `OPENAI_TRANSCRIPTION_API_KEY` | Optional, separate OpenAI key for server voice transcription when browser speech recognition is unavailable |
| `PAYMENT_LINK_URL` | A real `https://buy.stripe.com/...` link, shown as a founding offer after Reel creation |
| `INSTAGRAM_APP_ID` | **Instagram App ID** under Instagram → API setup with Instagram login → Business login settings; this differs from the Meta App ID at the top of the dashboard |
| `INSTAGRAM_APP_SECRET` | **Instagram App Secret** from the same Business login settings; server-side only, and used to derive the encryption key for stored tokens |
| `INSTAGRAM_REDIRECT_URI` | Exact Meta-approved callback URI, for example `https://<site>/api/instagram/callback` |

Do not put API or Stripe secret keys in source. The configured Stripe Payment Link must state its actual offer and price. The app does not provision paid access or count Stripe revenue automatically. Confirm payments in Stripe and exclude team payments from hackathon evidence.

Meta grants Standard Access for professional accounts the app owns or manages and adds as testers. Serving other creators' professional accounts requires Advanced Access and Meta App Review. See [Meta's Business Login setup](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login) and [Insights requirements](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights).

## Launch verification

- Use the actual iPhone and Android phones intended for the demo. Record and upload portrait clips for every planned shot, each at least 2 seconds long. Export, play, download, and open the file in Instagram before promoting the site. [Meta's Reel publishing format](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api?entity=request-23987686-44282184-4e45-416a-97df-37f581b8679b) lists MP4/MOV, H.264/HEVC, AAC, and 23–60 fps; passing the in-app codec check does not prove phone import. Browser support for MP4 recording differs; WebM requires another browser for this path.
- Open the public site in a fresh browser and complete the flow without an AI key. With a key configured, verify that the plan and edit screens say AI rather than starter.
- Save a Reel, add an actual Instagram Reel link, and confirm the public gallery and individual page. Counts stay creator-reported unless the creator connects a professional account, Meta allows this app to access it, and the Reel is found among that account's own media. Verify the full OAuth path with a real test account before promising automatic insights. Insights may arrive late or be absent; absent is not zero.
- Check sign-ups and completed creations in production D1. Suggested SQL: `SELECT COUNT(*) FROM auth_accounts`, `SELECT COUNT(*) FROM projects`, and `SELECT COUNT(*) FROM projects WHERE instagram_url IS NOT NULL`. Exclude team and QA records from judge figures.
- For revenue, count only successful payments visible in Stripe. A configured Payment Link and a click are not a sale.

See [PLAN.md](PLAN.md) for the event plan, product decisions, failure modes, and next integrations. Legacy duel routes remain reachable for earlier tests; they are not part of the current home workflow.

## Creator monitoring

`/monitor` is an opt-in workspace for new and existing creator accounts. Each signed-in user can save a niche, area, and up to five public handles each for Instagram, YouTube, and TikTok. `POST /api/monitor/refresh` checks the available Instagram and YouTube sources, compares recent public post views with each creator's recent median, and saves breakouts at 1.5 times usual views. Results and outreach drafts belong to the signed-in account. Refreshes are limited to once per 15 minutes per account.

Instagram and YouTube checks run when an opted-in creator opens the page or presses Check now; these still need `APIFY_TOKEN` or `YOUTUBE_API_KEY`. TikTok profile discovery runs separately through `.github/workflows/tiktok-monitor.yml` at about hourly intervals. The GitHub-hosted runner uses yt-dlp to list up to 20 videos per watched public profile and posts their metadata to the Site. GitHub Actions OIDC authenticates the runner without a shared secret; the Site verifies the token's signature, audience, repository, workflow, and branch. GitHub may delay or skip scheduled jobs, and TikTok may block profile extraction. The UI shows the last successful scan and never implies an empty feed means no new videos. `ANTHROPIC_API_KEY` enables cited business leads; these are possible fits, not verified sponsors. Open campaigns are business submitted. ABG only creates outreach drafts; the creator reviews and sends them. No automatic messages are performed.

Apply `drizzle/0028_medical_purifiers.sql` to an existing local database before testing. Sites applies new tracked migrations during deployment. For the demo, count opted-in monitor settings, creators who checked, distinct public breakout URLs saved, drafts, and actual brand responses separately. Do not count a draft or self-reported sent status as a brand deal or payment.

The monitoring page also has an on-demand TikTok view log (`drizzle/0029_tiktok_view_log.sql`). A signed-in creator can save up to 25 public video links and dated view counts. The **Fetch live views** button asks unofficial TikWM from the visitor's browser; those readings are labelled unverified. Manual entry works when the lookup fails. Automatic discoveries live in a separate table (`drizzle/0031_tiktok_discovery.sql`) and show the newest tracked video IDs, posting time when provided, view snapshots, and a comparison with the median of the same profile's recent sample. The scanner does not watch video frames or know the actual format. `yt-dlp` runs only on the GitHub runner, never in the hosted Worker.

## Trend scan

Scored posts live in `trend_items` (migration `0021`). Each post's score is its views divided by its creator's median views, so a small account's breakout counts and a celebrity's normal post doesn't. `GET /api/trends?niche=` or `?topic=` returns the scan; the homepage shows the latest scanned niche and new plans feed matching rows into the briefs (`basedOn`, `shots`, `sound`).

- **Hand-run scan:** open `/trends/entry`, paste rows (`link, format, views, creator's usual views, creator, note`), and save. Needs the `SCAN_ADMIN_TOKEN` secret (16+ characters) set in Sites; the page asks for it.
- **Instagram creator scan:** on `/trends/entry`, list creators in a niche and press Scan. ABG reads each one's last 12 public reels through an Apify actor (`APIFY_TOKEN`, optional `APIFY_REELS_ACTOR`, default `scrapesmith~instagram-reels-scraper`, roughly $0.45-5 per 1,000 reels) and saves reels at 1.5x or more of that creator's median, with likes and comments. No Instagram login is used.
- **YouTube Shorts scan:** set `YOUTUBE_API_KEY`. The first request for a niche each day searches last week's most-viewed Shorts and scores each against its channel's last 10 uploads (about 100 + 3 per channel quota units), capped at 30 scans a day.

## Growth agent (`/api/agent/scan`)

The optional `/scan` tool accepts an Instagram handle and, when its public-data provider is configured, reads the Instagram profile and last 12 reels, finds the TikTok from the bio (or the same handle) and reads its last 12 videos, then scores every post against that creator's usual views. It returns:

- **Post these first, no filming:** breakouts that never went up on the other platform, and month-old winners to re-cut.
- **Brands already paying creators like you:** @mentions on disclosed paid posts (#ad, paid partnership) in the creator's own top hashtags.
- A proof card built from the scan, for pitching and campaigns.

Needs `APIFY_TOKEN` (public-data scrapers, no logins, nothing is posted). Scans are cached per handle for 24 hours and capped at 20 a day. Without the token the start flow falls back to typed view counts. `APIFY_MOCK=1` runs the whole flow locally on test data.
