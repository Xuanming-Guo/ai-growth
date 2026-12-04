# Sendwise: pitch, business model and traction plan

> Status: plan only, nothing here is launched. Product docs: [STRATEGY.md](STRATEGY.md) (what's built) and [PLAN.md](PLAN.md) (launch checklist).

## The pitch

**Making money from content, made fun.**

Loads of people want to earn online from their own face and ideas: Instagram creators, YouTube channels, people building a personal brand around fitness, food, study or style. Almost all of them guess. They copy what they *think* is working, post at random, and never check what actually moved the numbers.

Sendwise is the growth team they can't afford. It scans what is genuinely going viral right now, the way a human researcher would, tells you what to make and how to post it, then tracks your results so the next post is better than the last.

Hackathon sponsors care about revenue growth for businesses. A creator is a one-person business, so Sendwise does revenue growth for that business.

## Who it's for

- **First user:** someone in Manchester who already posts on Instagram (or wants to start) and wants to become the creative director of their own account. Fitness first, because it's easy to film and easy to show results.
- **Next:** YouTube creators, including faceless and "automation" channels, and small accounts (roughly 1k to 10k followers) trying to turn views into income.

## What it does

| Step | What the creator gets | How it works |
| --- | --- | --- |
| 1. What to make | "This is trending in your niche, this is fading, this is dead" | Scan real posts in the niche. Score each one against **that creator's own normal views** (views ÷ their median views), so a 50k-view post from a 5k-view account counts and a 500k post from a celebrity doesn't. Compare winners with flops from the same creators to find the pattern (hook, format, length, sound). |
| 2. How to post it | A brief: hook, shot list, caption, call to action, format and posting slot to test | Already built in `/growth` (see STRATEGY.md) |
| 3. Make it | Filming plan plus an edited Reel | Reel maker at `/studio` today. Heavier editing can go to outside editors later, so it's not core. |
| 4. Measure | KPI dashboard: views vs their median, shares, saves, follower growth, posting streak | Results are logged per post, then fed into the next set of briefs |

The trend scan is what makes it different. Most tools tell you what *they think* goes viral. Sendwise shows you what *actually* went viral this week, measured fairly, then checks whether its advice worked on your account.

### Honest gap

The trend scan isn't fully built. Today the strategy uses a capped Claude web search plus an optional sample of public YouTube videos (STRATEGY.md). Proper Instagram trend scanning and the "fresh vs fading" signal are the next build. Until then we run the scan **by hand** for early users, which doubles as the test of whether people value it.

## Business model

| Tier | Price | What's in it | Status |
| --- | --- | --- | --- |
| Trial | £2 for 7 days | Full access, card needed up front | Live Stripe link: https://buy.stripe.com/fZu3co0mydb8elO6ID3oA00 |
| Monthly | £20 a month after the trial | Weekly trend scan, briefs, KPI tracking | Same link, billed automatically after the trial |
| Done-for-you editing | To be set once we know what editors cost | We send the clips to vetted outside editors and keep a margin | Idea only |
| Brand deals | Commission | Match growing creators with brands once we have results data | Later |

Why £2 and not free: a free trial gets sign-ups, a £2 one proves people will pay, which counts for a lot more with judges.

The site's `/api/checkout` route already redirects to a Stripe Payment Link once `PAYMENT_LINK_URL` is set. Set it to the link above when we're ready to launch, not before.

## How we get traction

Per PLAN.md, Accelerate:ME scores 60% on new users and paying customers, so that's what this plan chases.

**Before the event**
1. Run Sendwise by hand for 5 to 10 real creators: send each one a trend scan of their niche plus three briefs, and log what we predicted.
2. Use Micky's own gym account as creator zero and post the results publicly. The growth story is content in its own right.
3. Ask every creator who gets value to start the £2 trial. Count only payments from people outside the team.

**Where to find creators**
- Uni fitness, dance, food and content societies, gym regulars and course group chats
- DMs to small Manchester Instagram accounts (1k to 10k followers) in fitness and lifestyle
- Every creator we help refers one creator friend; the public Reel page already tracks referrals

**On the day**
Follow the PLAN.md schedule: interview, watch people use it, fix the biggest drop-off, ask finished users to post and refer, then offer the paid trial.

## KPIs we report

| For creators | For Sendwise |
| --- | --- |
| Views vs their own median | External sign-ups |
| Shares and saves per view | Creators who saved a strategy |
| Follower growth per week | Creators who posted a brief and linked it |
| Posts per week | Paid £2 trials (checked in Stripe, team excluded) |
| | Trial to £20 a month conversion |
| | Creators coming back in week two |

Our own scorecard is predictions against results: for each brief, what we said would happen and what did. If our picks beat the creator's own median more often than their usual posts do, the product works. If not, we'll know quickly and change it.
