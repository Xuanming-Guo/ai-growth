# Sendwise: the pitch

**Sendwise helps small creators show their reach and pitch paid work. Local businesses can test creator campaigns and track submitted posts.**

## The problem

Every café and restaurant gets DMs from "influencers" asking for a free meal in exchange for a post. Owners can't tell who has real local reach, so they either say no or hand over food and get nothing they can measure. Small creators get the other side of the same bad deal: brands and businesses only ever offer them free product, and they can't get paid until they're big.

Both sides distrust each other, so the market settles on the worst trade: freebies for unmeasured "exposure".

## What real people say (public threads)

| Who | What they say | Thread |
|---|---|---|
| Restaurant owners | Influencers ask to eat free in exchange for posts; owners check the influencer's stats by hand before deciding | [r/restaurant](https://www.reddit.com/r/restaurant/comments/y855zd/thoughts_on_influencers_asking_to_eat_free_at) |
| Owners and the public | Repeated threads calling out "influencers" asking cafés for free food for exposure, including accounts under 300 followers | [r/ChoosingBeggars](https://www.reddit.com/r/ChoosingBeggars/comments/154ijxq/influencer_asks_for_free_meals_in_exchange_for), [r/ChoosingBeggars](https://www.reddit.com/r/ChoosingBeggars/comments/8kl9cr/im_nice_enough_to_not_ask_for_your_money_just), [r/brisbane](https://www.reddit.com/r/brisbane/comments/bo1oh4/did_anyone_else_see_this_craziness_over_the) |
| The public, proposing the fix themselves | Pay creators once their influence has actually worked | [r/brisbane](https://www.reddit.com/r/brisbane/comments/bo1oh4/did_anyone_else_see_this_craziness_over_the) |
| Small creators | With around 1,000 followers, creators "only get selected for the free product review ones" | [r/influencermarketing](https://www.reddit.com/r/influencermarketing) |
| Brands | Micro creators get free product in return for image rights | [r/marketing](https://www.reddit.com/r/marketing/comments/er0xgq/does_your_company_work_with_micro_influencers) |
| Food creators | You make nothing as a restaurant creator until you have a large following | [r/FoodieSnark](https://www.reddit.com/r/FoodieSnark/comments/1f1uhgk/how_do_influencers_get_compensated_for_restaurant) |
| Brands paying per result | A small flat fee plus a per-sale bonus gets far more creators to say yes than pay-per-sale alone | [r/influencermarketing](https://www.reddit.com/r/influencermarketing/comments/1x9jl65/small_niche_brand_how_do_you_set_up_persale_deals) |

Threads were found through search snippets; Reddit blocked full-page reads, so the table only reports what the snippets show.

## Why it happens (the bottleneck)

- **Each creator costs a business the same admin, however small.** Rising management costs push brands to fewer, bigger creators ([Digiday](https://digiday.com/marketing/marketing-briefing-saturation-and-cost-concerns-push-brands-to-concentrate-influencer-spend-on-fewer-creators)).
- **Small businesses find influencer marketing the hardest channel** to work out ([Campaign Monitor survey of 1,000+ small businesses](https://www.campaignmonitor.com/blog/email-marketing/influencer-marketing-for-small-businesses/)); finding local creators and vetting them post by post is the main pain ([IZEA](https://izea.com/resources/find-local-influencers/)).
- **Nobody can measure it.** 49% of marketers who think they overpay cite unclear ROI, and 56% are moving to performance-based pay ([Capterra](https://www.capterra.com/resources/data-influencer-payments/)).
- **Online brands already have fixes** (TikTok Shop affiliates, UGC marketplaces). **Local service businesses don't**: they have no product to ship, so TikTok Shop can't help them.

## What Sendwise does

1. **Creators show their recent reach.** Paste an Instagram handle and get a proof card from public views when available, or clearly labelled self-entered counts. The £5–15 per 1,000 view range is a Sendwise starting assumption for a price conversation, not a validated market benchmark.
2. **A business sets a campaign in two minutes.** What to post, an offer for viewers with a till code, a rate per 1,000 views, a budget cap. One link to share.
3. **Creators apply, post and paste the link.** Creator-entered views stay labelled as such. Public view checks require an Apify token and can fail.
4. **The business swipes to pick creators.** Applicants arrive as proof cards; right to approve, left to pass. Only approved creators post, so the café never gets another blind free-meal DM.
5. **Creators compare outcomes.** Campaign leaderboards show views, verification state, and conditional payment estimates; they do not show confirmed earnings.
6. **The business sees one report.** Posts, checked views when available, estimated amounts under the stated budget, and staff-recorded code redemptions. It arranges payment directly; Sendwise does not confirm payments.

That is the "pay once the influence has worked" deal the threads ask for, made cheap enough for a café.

## Business model

- Creators use it free.
- A future business fee could be charged for verified results. The pilot has no payment collection or recorded revenue yet.
- Free-product offers become small cash deals: a 2,000-view local reel at £10 per 1,000 costs £20, about the price of the free meal it replaces, but only if the views are real.

## How we get traction (5 December)

- Walk into 10 businesses near the venue and ask each to set a £50 proposed budget. Record explicit commitment or actual payment separately; a submitted campaign is not a letter of intent or a payment.
- Pitch Housr (event partner, student housing): student creators, student audience.
- Get local creators to make proof cards and join the first campaigns.
- Count it all at `/api/traction`: proof cards, campaigns and their budgets, posts submitted, till redemptions.

## Risks we know about

- Will a café pay cash instead of food? That is the one assumption to test tomorrow.
- Without an Apify token, view checking is unavailable and entered counts remain self-reported.
- Business names, emails, and budgets are self-submitted. Verify the business and payment terms directly before asking creators to post.
- Local creator platforms may already exist in Manchester; not yet checked.
