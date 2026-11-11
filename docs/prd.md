# Globe Rush — Product Requirements Document (v1)

## Overview

Globe Rush v1 is a language-free mobile puzzle game that launches in Nigeria. Players earn small cash rewards from play, sponsor-funded skill prizes and optional offers; ad-network videos give in-game boosts and cosmetics only. The first release ships the Daily Global Puzzle, Quick Rounds, rewarded videos and withdrawals.

**Problem.** Casual mobile games earn ad revenue from players' attention but give nothing back. In markets like Nigeria, even small, reliable payouts by bank transfer or airtime matter. Most "earn money" apps are low quality, unclear about payouts, or close to gambling.

**Vision.** One game gives a grandmother in Lagos, a student in Manila and a dad in São Paulo the same fun in under a minute, with no language barrier. Three modes share one loop: Quick Rounds, the Daily Global Puzzle and the Live Arena. All play is skill based, difficulty adapts so every age feels clever, and payouts are honest about what each country's ads actually earn.

**Source and status.** This PRD is based on the *Globe Rush: Game Design Overview* by Dr. Dare Samseedeen Olayiwola. "Globe Rush" is a working title. All revenue figures are drafts until real ad network quotes confirm them.

## Earning model change (9 Nov 2026)

Cash can no longer come from watching ads. AdMob and Unity Ads both ban cash, or points that convert to cash, as a reward for watching ads ([AdMob policy](https://support.google.com/admob/answer/7313578?hl=en), [Unity policy](https://unity.com/legal/rewarded-inventory-policy)). The model is now split in two:

| Earns | From | Converts to cash |
| --- | --- | --- |
| In-game boosts and cosmetic items | Rewarded video ads from Google AdMob (other networks later through AdMob mediation) | Never |
| XP | Play, streaks, challenges | Never |
| Reward Points | Play, streaks and challenges (small, capped), Live Arena placement, sponsor prize pools, sponsored videos paid for directly by a brand, offerwall tasks, verified referrals | Yes, above the minimum payout |

- **Network ads never pay cash.** A rewarded video from AdMob or another network grants only a boost or cosmetic item.
- **Sponsored videos (direct deals):** a brand pays Globe Rush directly to show its video, outside any ad network. These may credit Reward Points. Feature flag off until the lawyer confirms (decision E8).
- **Live Arena and sponsor prize pools** are the main cash moments; entry is always free.
- **Play, streaks and challenges** earn small, capped Reward Points funded from total revenue, never tied to an individual ad view.
- **Offerwall (secondary):** a partner that allows cash-redeemable points (for example Adscend Media or BitLabs; Nigeria fill still to confirm).
- Total payouts stay under about 40% of ad revenue (plus pass-through sponsor funding) until there is real data.

## Goals, non-goals and success metrics

The pilot succeeds if players keep coming back for the game itself and payouts stay under 40% of ad revenue.

**Goals**

1. Prove the game is fun without the money, shown by day 7 and day 30 retention.
2. Prove the unit economics work: revenue per player covers payouts, fees and fraud losses.
3. Prove payouts are reliable, from earning to withdrawal on local rails in Nigeria.
4. Get organic growth from the Daily Puzzle share grid and verified referrals.

**Non-goals for v1**

- Live Arena, Family Room, Squads and seasons, or country leaderboards
- Any market other than Nigeria
- Cash rewards for under-18s; Kids mode is a later phase
- Games of chance, paid entry, or deposits of any kind

**Success metrics**

| Metric | Definition | Pilot target |
| --- | --- | --- |
| D1 / D7 / D30 retention | Share of new players who return on day 1, 7, 30 | D1 ≥ 35%, D7 ≥ 15%, D30 ≥ 6% (decision P2) |
| Ad revenue per DAU | Gross ad revenue ÷ daily active players | Track; validate vs CPM quotes |
| Payout ratio | Total payouts ÷ total ad revenue (sponsor money tracked separately) | ≤ 40% at launch |
| Ad-free pass conversion | Buyers ÷ monthly active players | Track (phase 2) |
| Referral quality | Referred players still active after 7 days | Track |
| Non-cash retention | D30 retention of players who never withdraw | At least half of overall D30 |

## Target users

v1 is for adult smartphone users in Nigeria who play casual games and value small, reliable rewards. Many use low-end Android phones on patchy, expensive data.

| Persona | Who | Needs | What Globe Rush gives them |
| --- | --- | --- | --- |
| Daily commuter | 18–35, urban, plays in short gaps | Fast fun, a small extra income | 60-second rounds, bank transfer or airtime payouts |
| Grandparent | 55+, less literate or not English-first | Simple, no reading, comfort | Icon-based puzzles, large text, calm mode; Family Room later |
| Student | 16–24, budget-conscious, social | Status with friends, data airtime | Daily Puzzle share grid, XP rankings, airtime rewards (18+) |
| Competitive player | Any age, plays to win | Fair skill contests, leaderboards | Adaptive difficulty; Live Arena and country leaderboards later |

Users aged 16–17 get no cash rewards. Kids mode and guardian-linked accounts arrive in a later phase.

## Scope

v1 ships in Nigeria only. Everything else waits until the pilot proves retention and economics.

| Feature | v1 (Nigeria) | Later phase | Trigger to build |
| --- | --- | --- | --- |
| Quick Rounds: pattern, number logic, spatial (offline) | Yes | — | — |
| Daily Global Puzzle + share grid | Yes | — | — |
| Rewarded video ads (boosts and cosmetics) | Yes | — | — |
| Reward Points + withdrawals (bank, airtime) | Yes | — | — |
| XP, streaks, challenges, basic profile | Yes | — | — |
| Sponsor prize pools | Yes (1 sponsor) | — | — |
| Interstitial ads (no banners in v1) | Yes, capped | — | — |
| Large text and calm mode | Yes | — | — |
| Ads preloaded on Wi-Fi, points synced when connected | Yes | — | — |
| Sponsored videos (direct brand deals) | Behind flag | Phase 2 | Lawyer sign-off + first brand deal |
| Ad-free pass (regional prices) | Optional | Phase 2 | Pass pricing validated per country |
| Referrals (one level) | Built in M5, flag off until decided | — | Fraud controls proven (decision S3) |
| Live Arena (twice daily) | No | Phase 2 | A few thousand daily players + a sponsor |
| Family Room (up to 5) | No | Phase 2 | Retention target met |
| Country vs country leaderboards | No | Phase 2 | 2+ markets live or a big event (AFCON, World Cup) |
| Squads (up to 10) and 8-week seasons | No | Phase 3 | Active player base per market |
| Kids mode (cosmetics, guardian account) | No | Phase 3 | Legal sign-off on minors |

"Optional" items can be turned on behind a remote flag during the pilot.

## Functional requirements

Every game mode is skill based, needs no reading, and adjusts difficulty to the player. P0 = required for v1, P1 = v1 if time allows, P2/P3 = later phase.

### Quick Rounds (P0)

- Each round is a 60-second puzzle played with one thumb, built only from icons, shapes, colours and digits. No text in gameplay.
- Three types at launch: **What Comes Next** (pattern matching), **Number Balance** (number logic) and **Rotate & Fit** (spatial). See the Puzzle Spec.
- Difficulty adapts to a per-player skill rating, so a 9-year-old and a 70-year-old both feel clever, not stuck.
- Works fully offline. Results sync and earn points when the phone reconnects, with server-side checks.
- **Acceptance:** a first-time player finishes a round without instructions in text; a round starts in under 2 seconds on a low-end device.

### Daily Global Puzzle (P0)

- One puzzle a day, the same for every player worldwide, resetting at 00:00 UTC.
- One scored attempt per player per day; results go to a global and country ranking.
- After finishing, the player gets a spoiler-free share grid (emoji or image) and a deep link.
- **Acceptance:** the share grid gives away no part of the answer; the deep link opens the app or store.

### Rewarded video ads, in-game boosts only (P0)

- Players choose to watch every rewarded video; nothing auto-plays.
- A verified view (server-side callback) grants an in-game boost or cosmetic item: extra time, a hint, a streak save or an avatar. Never Reward Points or anything cash-convertible.
- The reward is described clearly before the ad, as AdMob requires.
- **Acceptance:** no boost without a verified callback; no code path links ad views to Reward Points.

### Sponsored prize pools (P0)

- Admin sets up a pool: sponsor, amount, period (daily or weekly), mode (Daily Puzzle or Quick Rounds) and how many winners.
- Free entry for every eligible adult; ranking by server-verified skill score.
- At period end, winners get Reward Points (pending through the review window).
- **Acceptance:** results are reproducible from stored scores; prize rules shown before play.

### Large text and calm mode (P0)

- **Large text:** bigger UI text and buttons throughout menus and the wallet.
- **Calm mode:** no countdown pressure in practice play, softer sounds and animations, fewer interstitial ads. Scored rounds still use the normal timer.
- Both are in Settings and offered once during onboarding.

### Wallet and withdrawals (P0)

- The wallet shows Reward Points, their local-currency value, and pending vs available balance.
- Withdrawals go to bank transfer or airtime above a minimum payout. In Nigeria, OPay and PalmPay count as banks; mobile money is for later countries.
- Each withdrawal passes a review window and fraud checks before it is sent.
- The app explains plainly that reward rates depend on each country's real revenue.
- **Acceptance:** a verified adult in Nigeria completes a withdrawal end to end; every payout has an audit record.

### Progression (P0)

- XP from play gives levels and rankings. XP never converts to cash.
- Streaks and daily challenges add XP and small Reward Point bonuses within the daily caps.

### Offerwall (P1)

- Open a partner offerwall from the wallet; completed offers credit Reward Points via the network's server callback.
- Offer credits can be reversed if the network reverses them.

### Sponsored videos, direct brand deals (P1, behind flag)

- A brand pays Globe Rush directly to show its video. Watching it credits Reward Points set by the campaign.
- Served from Globe Rush's own campaign system, never through an ad network SDK, so network rules don't apply. Lawyer must confirm first (decision E8).
- Daily cap per player; the reward is shown before the video with a clear No option.

### Referrals (built in M5, behind the `referrals` flag)

- One level only. ₦1,000 per verified friend (config `referral_reward`), plus a small welcome reward for the friend (config). Paid as pending RP with the normal review window, within a monthly cap per referrer (config, start 10). Never tied to anyone paying money (decision E10).
- A friend counts only when: phone verified, 18+, a different device from the referrer, and played on 3 different days. Self-referral and same-device referral are rejected and flagged. Under-18 referrers get XP or a cosmetic, never RP.
- Sharing: a personal Play Store link carrying the code (Google Play Install Referrer), with a code field at sign-up as a fallback, shared through the system share sheet.
- The invite pop-up (`Referral.png`) appears only after a new personal best or a 3-star Result, after finishing the Daily Puzzle, or after a payout arrives. Never during play, never right after an ad, not in a player's first 2 days, at most once every 3 days, always with "Not now". A permanent "Invite friends" entry sits in Profile and on the Wallet tab, with progress (invited, joined, verified, paid).

### Ad-free pass (P2)

- Weekly or monthly in-app purchase that removes interstitials and banners, priced per country.
- Priced above the ad revenue a heavy viewer generates in that country. It is not a deposit and can never be withdrawn.

### Live Arena (P2)

- A 5-minute live competition, twice a day, with players worldwide answering the same puzzles in real time.
- Sponsors fund the prize pool; top finishers win Reward Points ("cash points"). Entry is always free.
- Launches only after daily players reach a few thousand, because it needs a crowd to feel alive.

### Family Room (P2)

- Up to five people compete on the same shared puzzles from different phones, in a private room joined by code or link.

### Country leaderboards (P2)

- Country vs country rankings built from players' scores, with special events timed to AFCON and the World Cup.

### Squads and seasons (P3)

- Squads of up to ten friends compete in weekly squad seasons.
- Individual rankings reset every eight weeks, so late joiners always have a shot.

### Kids mode (P3)

- No cash rewards. Kids earn cosmetic items only (avatars, tile themes).
- Any money flows through a linked guardian account.

## Earning, rewards and payouts

Players earn three kinds of reward. Only Reward Points convert to cash. Reward Points come from play, streaks, challenges, Arena placement, sponsor prize pools, direct sponsored videos, offerwall tasks and referrals, never from ad-network videos.

| Currency | Earned from | Use | Converts to cash |
| --- | --- | --- | --- |
| XP | Play, streaks, challenges, Arena placement | Levels, rankings, status | Never |
| Cosmetic items | Rewarded network videos, kids mode, events | Avatars, tile themes | Never |
| Reward Points | Play, streaks and challenges (small, capped), Live Arena placement, sponsor prize pools, direct sponsored videos, offerwall tasks, verified referrals | Withdrawals | Yes, above the minimum payout |

**Payout rules**

- No Reward Points are ever granted for watching an ad-network video. Those grant boosts or cosmetics only.
- Reward rates follow each country's real revenue (ad CPM and sponsor value). Revenue per view can differ tenfold or more between countries, so a Nigerian player and an American player won't earn the same, and the app says so plainly on the wallet screen.
- Daily earning caps and a minimum payout apply per country, set in remote config.
- Withdrawals use local rails: bank transfer, airtime or mobile money, depending on the country. Points stay pending through a review window first.
- Anyone under 18 earns no cash. Kids mode gives cosmetic items only; any money flows through a linked guardian account.

**What a player actually earns.** Earnings depend on prize pool size, offer rates and the capped play rewards, not ad views. Prize pools should pay many winners small amounts (for example the top 10% each week) so regular players can reach the minimum payout.

**Payout guardrail.** Total payouts stay under roughly 40% of ad revenue until there is real data. Sponsor-funded prizes and direct sponsored videos are paid from the sponsor's money and tracked separately.

## Monetization

Revenue comes from six streams. Ad-network videos never turn into player cash; sponsor money, offers and a capped share of ad revenue fund Reward Points.

| Stream | How it works | Player share | Phase |
| --- | --- | --- | --- |
| Rewarded network video ads | Player opts in; verified completion grants a boost or cosmetic item | Boost only, no cash | v1 |
| Interstitial ads | Shown only between Quick Rounds, frequency-capped (fewer in calm mode); no banners in v1 (decision G26) | None | v1 |
| Sponsor prize pools and Live Arena | Brands fund daily/weekly prizes and Arena pools for top skill scores | Prize pool, paid as RP | v1 pools; Arena phase 2 |
| Direct sponsored videos | Brand pays Globe Rush per view through its own campaign system | Set RP per view, from the brand's budget | Behind flag until lawyer approves |
| Offerwall | Surveys and app trials from a network that allows cash-redeemable points | Set % of offer revenue, paid as RP | v1 if a network serves Nigeria |
| Ad-free pass | Weekly or monthly purchase, priced regionally; removes interstitials and banners | None; not withdrawable | Phase 2 |

**Unit economics to validate**

- Real rewarded and interstitial CPMs in Nigeria from two or three ad networks (draft figure: $2 CPM).
- Fill rate for ads and for the offerwall in Nigeria.
- Withdrawal costs per payout rail (bank, airtime).
- Expected fraud loss after controls.
- Working capital: networks pay 30–60 days after views, but players withdraw sooner. Budget for at least 60 days of payouts up front.

**Ad-free pass pricing.** Priced regionally, above the ad revenue a heavy viewer generates in that country, so it never loses money. Players who buy it can still choose to watch rewarded videos for boosts.

## Non-functional requirements

The app has to run well on cheap Android phones over slow, expensive data.

| Area | Requirement |
| --- | --- |
| Install size | Under 30 MB |
| Devices | Android 7.0 (API 24) and up, smooth on a 2 GB RAM phone; iOS later |
| Offline | Quick Rounds playable offline; results sync later with server checks |
| Data use | Preload ads only on Wi-Fi; sync points when connected; small, compressed assets; no large background downloads |
| Performance | Cold start and round start fast on low-end devices (targets set during prototype) |
| One-thumb play | All gameplay controls reachable with one thumb in portrait |
| Localization | Gameplay needs no text; menus, wallet and legal screens translated per market |
| Accessibility | Large text option; calm mode; colour-blind-safe puzzle palettes; large touch targets |
| Security | Server-side scoring and point ledger; signed ad and sponsor callbacks; encrypted payout data |
| Privacy | Data protection compliant per market (Nigeria first); minimal personal data; clear consent |
| Reliability | No points lost on crash or disconnect; every ledger change is auditable |

## Trust, safety and compliance

The game earns trust by staying skill based, keeping payouts honest, and keeping cash away from minors. A local lawyer must sign off before money moves.

**Fraud and bots**

- Device checks, emulator detection and duplicate-account detection
- Server-side checks on scores, timing and ad callbacks
- Payout review windows; withdrawals held when risk signals fire
- Referral bonuses paid only after the new player is verified and active

**Minors**

- Age gate at signup; no cash rewards under 18.
- Kids mode (later) has no cash rewards: kids earn cosmetic items only, and any money flows through a linked guardian account.

**Legal checklist for Nigeria (brief a Nigerian lawyer)**

- [ ] Gaming and lottery law: confirm skill-based status of every mode, including Live Arena
- [ ] Wallet and payout rules for stored value and mobile money
- [ ] Direct sponsored videos that credit Reward Points (decision E8)
- [ ] Referral scheme rules: one level, no pay-in, no pyramid features
- [ ] Data protection and consent
- [ ] Rules for minors, kids mode and guardian accounts
- [ ] Consumer law: clear terms on country reward rates, caps and payout timing
- [ ] Tax treatment of player payouts
- [ ] Repeat a payout licensing check with a local lawyer for every new country

**Ad network policy.** AdMob and Unity ban cash for ad views, so network ads give boosts only. Confirm the chosen network's policy in writing before building. Direct sponsor deals are the backup revenue.

## Rollout plan

Globe Rush launches in Nigeria after a closed pilot, then expands region by region. Each step waits on a gate, not a date.

1. **Closed pilot, Nigeria:** a few hundred players. Gate: retention target met, payouts ≤ 40% of ad revenue.
2. **Phase 1, Nigeria (v1):** Daily Puzzle, Quick Rounds, rewarded video, payouts. Gate: economics proven, local legal sign-off.
3. **Phase 2, Ghana, Kenya, South Africa:** adds Live Arena (at a few thousand daily players) and Family Room. Gate: local legal sign-off, CPMs validated per market.
4. **Phase 3, India, the Philippines, Indonesia:** adds Squads, 8-week seasons, country leaderboards and Kids mode. Gate: local legal sign-off per market.
5. **Phase 4, Brazil, then Europe and North America:** full feature set; country events timed to AFCON and the World Cup.

Pre-launch steps, in order:

1. Validate CPM and policy terms with two or three ad networks.
2. Build a clickable prototype of the Daily Puzzle and the cash-out flow.
3. Brief a Nigerian lawyer on the compliance checklist.
4. Run a closed pilot with a few hundred players and track retention.

## Risks and open questions

The biggest risk is that players cash out once and leave: the game must be fun without the money.

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Ad networks ban cash for ad views (confirmed for AdMob and Unity) | High: model breaks if ignored | Network ads give boosts only; direct sponsor deals as backup |
| Players cash out once and leave | High: economics fail | Make the game fun without money; track non-cash retention |
| Real CPMs below the $2 draft | High: payouts feel worthless | Validate quotes; tune caps, minimum payout and rates per market |
| Fraud and bot farms | High: payouts drained | Device checks, review windows, duplicate detection |
| Cash flow gap of 30–60 days | Medium: can't pay out on time | Working capital reserve; payout holds |
| Regulation (gaming, wallets, minors) | High: forced shutdown | Local lawyer sign-off per market before launch |
| Withdrawal fees eat small payouts | Medium: poor player trust | Pick the cheapest rail per amount; airtime for small sums |

**Open questions**

- [ ] Lawyer: are direct sponsored videos and points from play allowed? (E8)
- [ ] Minimum payout and daily cap values for Nigeria
- [ ] Offerwall partner and Nigeria rates (E3)
- [ ] First sponsor and prize pool budget
- [ ] Which payout provider(s) handle bank and airtime (proposed: Flutterwave)
- [ ] Tax and reporting rules for player payouts

**Dependencies:** an ad network, a payout provider for Nigeria, a fraud and device-check SDK, a first sponsor, and a Nigerian lawyer.

Source: *Globe Rush: Game Design Overview*, Dr. Dare Samseedeen Olayiwola (draft figures).
