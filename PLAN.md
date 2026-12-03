# Sendwise: product and launch plan

> Current launch state, 3 December 2026: the homepage offers creator launch and growth strategy at `/growth`; the Reel workflow below remains an optional tool at `/studio`. See [STRATEGY.md](STRATEGY.md) for the current primary product and its evidence limits. Waitlist emails are leads, not verified users or proof of product use.

## What we are proving

Accelerate:ME gives 60% of the score to new users and paying customers. Sendwise's first claim is narrow: a personal-brand creator can go from "I should post" to a finished Reel faster if the product tells them exactly what to film and does the assembly. We should measure creators who **finish and download** a Reel, creators who **publish**, and external **payments**. A page visit or hypothetical interest is weaker evidence.

First customer: Manchester student creators and small fitness or lifestyle accounts who already have a phone and Instagram but do not have a repeatable filming process. Fitness is a good first demo because three visible actions are easy to film. Interview at least five creators before assuming the niche is the strongest one.

## What the MVP does

| Stage | Customer action | What the system does | Proof to collect |
| --- | --- | --- | --- |
| Goal | Type or dictate what the account should show | Claude chooses two to six named shots with suggested durations; the starter plan has three | Number of plans requested |
| Film | Record one clip per shot with the phone camera | Displays matching upload slots, timeline previews, and manual in/out overrides | Number of completed upload sets |
| Edit | Tap Make my Reel | Samples 12 frames per upload, asks Claude to choose actual cuts and order, composites portrait video, preserves clip audio, and offers a playable download | Browser sessions completing an export, then saved Reels |
| Publish | Post manually through Instagram | Stores a final Reel and its optional Instagram permalink | Number of published Reels |
| Learn | Enter views and optional Insights shares, or connect a professional Instagram account | Shows a public gallery, source-labelled metrics, a cautious observation and next test | Repeat creators and second Reels |

The browser exports the montage locally. This keeps raw clips private and avoids a server video encoding bill, but export takes real time and depends on device codec support. The server stores only a final montage when the creator chooses Save Reel. There is no automatic Instagram posting, soundtrack selection, or objective send probability in this release.

## Data and interfaces

The app uses Vinext/React on the phone, Cloudflare Worker route handlers, D1 for records and R2 for saved final videos. New records live in the `projects` table, with changed view and share readings in `project_metrics` so a creator can see progress over time. Changing the linked Reel clears its old readings. A public Reel page links to the creator flow with the source Reel ID; the first saved Reel from a different account stores that referral. Earlier `creators`, `duels`, and `votes` data are retained for old links. Each new project stores the owning account ID, creator name and email, goal, storyboard, edit recipe, R2 key, optional Instagram URL, view and share counts, metric source, and analysis. Legacy projects may still be owned by an anonymous browser ID until claimed. The email/password account uses a salted PBKDF2 password hash and revocable, hashed login tokens in HttpOnly, SameSite=Lax, Secure-on-HTTPS cookies. The creator can also save a private tracking link with a 256-bit random token; only its hash is stored. Opening that link moves editing access to the current account or browser. Password reset emails are not available, and entered emails are not verified.

- `POST /api/plan`: validates goal length; asks Claude for structured JSON when an Anthropic key exists; otherwise returns editable starter guidance. For a repeat goal with a linked Reel and a view count in the same browser, the keyless path proposes a controlled follow-up that changes only the first visual.
- `POST /api/edit-plan`: validates two to six clip durations and bounded 12-frame contact sheets; asks Claude to choose order, in/out points, and overlays when configured; otherwise uses a deterministic cut. Creator timing overrides take priority. Claude sees sampled stills, not continuous video or audio.
- `POST /api/transcribe`: accepts up to 5 MB of voice audio only when a separate OpenAI key is configured. Browser speech recognition is used first where available; keyboard dictation and typing remain available.
- `POST /api/auth/register` and `login`: create an email/password account and a revocable login session. `GET /api/auth/me` returns the current account; `POST /api/auth/logout` revokes that browser's login. Login and registration transfer only same-browser legacy Reels with the same email. Credentials are rate-limited by email and client address.
- `POST /api/projects`: requires sign-in, checks origin, account identity, storyboard, edit, video size/type/signature; stores final video in R2 and metadata in D1; deletes the blob if the record insert fails.
- `GET /api/projects`: lists projects for the signed-in account, or legacy browser-owned projects. `PATCH /api/projects/:id` allows the owner to attach an Instagram Reel URL and reported views and shares. `DELETE` removes an owned project and its final video. `POST /api/projects/:id/claim` accepts a private tracking token and moves ownership to the current account or browser; `POST /api/projects/:id/access-link` rotates that token for the current owner.
- `GET /api/leaderboard`: lists published projects ordered by verified views when available, otherwise reported views. `GET /api/reels/:id` returns only the public project details needed to watch and understand the Reel; it omits email, original goal, caption, and edit recipe. `GET /api/project-video/:id` streams the video with HTTP range support.
- `POST /api/exports`: records a successful in-browser video export without uploading raw clips. A repeated event ID does not inflate counts; analytics failure never blocks the download. `GET /api/traction` returns successful plan and export counts, distinct browser sessions for each, created accounts, saved Reels, distinct entered emails, linked Reels, and referrals. Optional UTC `from` and `to` parameters bound the measurement window. The link timestamp is captured when a URL is first attached or replaced; changing view counts does not reset it. Browser sessions are not verified people, account emails are not verified, and an export event does not prove a download. No email addresses or session IDs are returned.
- `GET /api/instagram/connect` and `callback`: optional Instagram Login for professional accounts. The server exchanges and encrypts a long-lived token; the creator's browser owns that connection. `POST /api/projects/:id/sync` matches an owned Reel and reads views, reach, likes, shares, saves, and the estimated first-three-second skip rate where available. The Reel page refreshes on visits, subject to a 15-minute cache. There is no background polling while nobody visits.
- `POST /api/projects/:id/analyze`: returns a cautious outcome analysis that names the planned opening and proposes one follow-up experiment. With AI, it considers the creator's recent projects and optional verified insights. The next AI plan reads that creator's prior analyses and may include anonymized high-share verified formats as low-confidence hints. This is prompt feedback, not model weight training.
- `GET /api/checkout`: redirects to a validated Stripe Payment Link when one is configured.

The API limits AI calls per browser and globally per day, finished videos to 30 MB, source clips to 60 MB each in the browser, and project saves to eight per account per hour. When AI quota is full, filming plans, edit recipes, and outcome analyses use labelled starter logic so quota does not block Reel creation. It checks same-origin write requests and random project IDs. The private link is a bearer credential: whoever has it can move editing access to their account or browser. Account email is self-entered, so do not count it as verified identity.

## Day-before launch checklist

1. Publish the current site and open it on an actual iPhone and Android phone. Test the complete path with three short portrait videos. Confirm the exported file opens in Instagram. Export is the main device-specific risk.
2. Configure `ANTHROPIC_API_KEY` as a hosted secret if custom planning and edit guidance are part of the pitch. Verify the response says AI on two different goals and produces distinct usable shot lists. If no key is available, market the editable starter workflow honestly.
3. Create a Stripe Payment Link for a specific, deliverable founding offer with a clear price and refund terms. Configure `PAYMENT_LINK_URL` only after the offer exists. Ask for payment after a user has completed a Reel. Stripe, not a site click, is payment evidence.
4. Recruit five to ten external creators before the event. Ask each to show their last Reel workflow, try Sendwise on their phone, and say where they get stuck. Ask them to create an account only when they are ready to save; measure account creation separately from Reel completion. Record only consented feedback and actual created Reels. Do not count team test content.
5. Prepare three real short portrait clips as a live demo fallback, plus a screen recording. Keep the site URL and a QR code ready. The live demo should show plan, three uploads, export, and gallery in under three minutes.

## Hackathon day

| Time | Action | Honest evidence |
| --- | --- | --- |
| 09:00-10:30 | Interview creators and watch first completions | Interviews, independent users, friction notes |
| 10:30-13:00 | Fix the largest drop-off; help real users create Reels | External accounts created, completed saved Reels |
| 13:00-16:00 | Ask finished users to publish and refer a creator friend | Published URLs, referred users, repeat use |
| 16:00-19:00 | Offer the concrete founding product to engaged external users | Confirmed Stripe payments and objections |
| 19:00-20:30 | Audit counts, record the three-minute demo video, rehearse | D1 counts, Stripe receipts, working links |
| 20:30-21:00 | Submit product, video, and traction proof | Submission receipt |

Suggested discovery questions: "Show me how you made your last Reel." "Where did you stop or lose time?" "What did you use to edit?" "What would make you use this for your next post?" Ask for a real attempt or payment after they see the product; stated intent alone is weak evidence.

## Measurement rules

Report a time window, count external accounts, and remove team and QA records. Account emails are self-entered and unverified. A project save is a completed product use, not necessarily a published Instagram Reel. A URL is a creator submission, not an API-verified publication. A view count is labelled creator-reported until it comes from the connected professional account's media insights. Compare Reels only at a similar age and audience size; a high count alone cannot identify the successful shot or hook. The gallery analysis labels observations, hypotheses, and next tests separately. Payment means a successful non-team Stripe transaction.

For a quick day-of snapshot, open `/api/traction?from=2026-12-05T09:45:00Z&to=2026-12-05T21:00:00Z`. The UTC window matches Manchester time in December. Inspect underlying records and payment receipts before submitting the counts to judges; email entry and Instagram links are not independently verified.

Possible production D1 queries:

```sql
SELECT COUNT(DISTINCT email) AS creators_with_saved_reels FROM projects;
SELECT COUNT(*) AS saved_reels FROM projects;
SELECT COUNT(*) AS linked_instagram_reels FROM projects WHERE instagram_url IS NOT NULL;
SELECT COUNT(DISTINCT email) AS repeat_creators FROM projects WHERE email IN (SELECT email FROM projects GROUP BY email HAVING COUNT(*) >= 2);
SELECT COUNT(DISTINCT session_id) AS referred_creators_with_saved_reels FROM projects WHERE referred_by_project_id IS NOT NULL;
```

These queries need a separate team/QA exclusion step before submitting numbers.

## Mobile export evidence

[WebKit's MediaRecorder guidance](https://webkit.org/blog/11353/mediarecorder-api/) documents MP4 with H.264/AAC and streams generated by canvas and Web Audio. A [WebKit iPhone report](https://bugs.webkit.org/show_bug.cgi?id=236604) confirms that `seeked` alone can precede the drawable video frame; the editor now waits for `requestVideoFrameCallback` when available. [Safari Technology Preview notes](https://developer.apple.com/documentation/safari-technology-preview-release-notes/stp-release-114) recorded an error with MediaRecorder's timeslice parameter, so the short Reel export records without a timeslice. [Meta's Reels ad guide](https://business-auth.facebook.com/business/ads-guide/update/video/facebook-facebook-reels/outcome-engagement) recommends a 9:16 frame, H.264, and stereo AAC at 128 kbps or more for ads. Sendwise requests a 9:16 MP4 with H.264/AAC and 128 kbps audio; an encoding request and a desktop codec check do not prove that a particular phone's Instagram app will accept the file. Test that import on the actual launch device.

## Next integrations, in order

1. **Reliable export:** verify device support; if WebM blocks Instagram posting for users, add a server MP4 transcoder or a browser WebCodecs MP4 path. Do this before investing in more editing features.
2. **Meta access:** create a Meta Business app, configure the exact callback URI and server secrets, and obtain Advanced Access before serving professional accounts outside the app owner's test accounts. Test OAuth and insights on a real owned Reel. The code is present but cannot be proven against Meta without that external setup. Add scheduled refresh later if creators want unattended tracking. A public Reel URL alone does not provide insights. See [Meta insights](https://developers.facebook.com/documentation/instagram-platform/insights) and [Business Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login).
3. **Better learning:** the current AI prompt can use unverified reported shot labels from at least three different entered emails as low-confidence inspiration, plus verified Meta patterns when available. After enough verified outcomes exist, compare formats and hooks within similar audiences and time windows. Ask the model to use evidence with uncertainty; do not claim causal ranking signals from sparse data.
4. **Publishing and music:** official publishing requires professional accounts and a finished accessible video. We found no documented official endpoint to find or attach Instagram trending music. Let creators choose licensed music in Instagram; business accounts need music rights suitable for commercial use. See [Meta publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing).
5. **Account recovery and billing:** add verified email delivery and password reset, then consent controls, subscriptions, and payment webhooks only after repeat usage supports the extra complexity.

The original duel concept remains available on old links. Treat the gallery and referrals from finished Reels as the current distribution experiment. Do not pitch the old AI "send test" as an actual prediction of Instagram reach.
