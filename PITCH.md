# Sendwise: the pitch

**Making money from social media should be fun and easy. Sendwise makes local businesses pay local creators for real results, not free meals.**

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

1. **Creators prove their reach.** Paste your @ and get a proof card: your usual views, your best breakout, real engagement, and a fair price per post (UK paid-social range £5–15 per 1,000 views, [Awin](https://www.awin.com/gb/sector-insights/uk-influencer-marketing-cost)).
2. **A business sets a campaign in two minutes.** What to post, an offer for viewers with a till code, a rate per 1,000 views, a budget cap. One link to share.
3. **Creators join, post and paste the link.** Views are read from public data.
4. **The business swipes to pick creators.** Applicants arrive as proof cards; right to approve, left to pass. Only approved creators post, so the café never gets another blind free-meal DM.
5. **Creators compete.** Every campaign has a public leaderboard (views and money earned), and the homepage shows the month's top earners and the week's biggest breakouts.
6. **The business sees one report.** Posts, verified views, what it owes each creator, and how many customers showed the code at the till. It pays creators directly; Sendwise never holds the money.

That is the "pay once the influence has worked" deal the threads ask for, made cheap enough for a café.

## Business model

- Creators use it free.
- Businesses pay per verified result. Our fee comes on top of what they pay creators (later; free during the pilot).
- Free-product offers become small cash deals: a 2,000-view local reel at £10 per 1,000 costs £20, about the price of the free meal it replaces, but only if the views are real.

## How we get traction (5 December)

- Walk into 10 businesses near the venue and ask each to set a £50 budget. Every campaign created is a letter of intent with a number attached.
- Pitch Housr (event partner, student housing): student creators, student audience.
- Get local creators to make proof cards and join the first campaigns.
- Count it all at `/api/traction`: proof cards, campaigns and their budgets, posts submitted, till redemptions.

## Risks we know about

- Will a café pay cash instead of food? That is the one assumption to test tomorrow.
- Views without the Apify token are what creators type, clearly labelled until checked.
- Local creator platforms may already exist in Manchester; not yet checked.
