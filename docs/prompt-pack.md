# Globe Rush — AI Prompt Pack (v1)

## How to use this pack

CLAUDE.md in the project root already gives Claude Code the context every session, so you normally skip Prompt 0 in Claude Code. Use Prompt 0 only in other AI tools. Run the prompts in the order the Build Plan lists them, one at a time, and review and test the output before moving on. Replace anything in `[brackets]` with your own values.

### Prompt 0 — Context (only for tools that don't read CLAUDE.md)

```text
You are a senior engineer helping build Globe Rush v1.

PRODUCT: A language-free mobile puzzle game. One game gives a grandmother in Lagos, a student in Manila and a dad in São Paulo the same fun in under a minute. All modes are skill based (no chance, no paid entry, no deposits). Difficulty adapts so every age feels clever.

V1 SCOPE (Nigeria only): Quick Rounds (60-second, one-thumb puzzles: What Comes Next = pattern, Number Balance = number logic, Rotate & Fit = spatial; icons, shapes and digits only; playable offline), Daily Global Puzzle (same puzzle worldwide, resets 00:00 UTC, spoiler-free share grid), rewarded network video ads that grant boosts or cosmetics, sponsor prize pools, large text and calm mode, Reward Points wallet, withdrawals via bank transfer and airtime (OPay and PalmPay count as banks; mobile money is for later countries). Direct sponsored videos are built behind a flag that stays off.

LATER (do not build yet): Live Arena (5 min, twice daily, sponsor prizes), Family Room (5), country leaderboards, squads of 10 with weekly seasons, 8-week ranking seasons, kids mode (cosmetics only, guardian account), regional ad-free pass.

CURRENCIES: XP (never cash). Cosmetics/boosts (never cash). Reward Points (RP) from play/streaks/challenges (small, capped), prize pools, Arena placement, direct sponsored videos (flagged), offerwall and referrals; convert to local cash at a per-country rate that follows that country's real revenue, after a review window, above a minimum payout, within daily caps. The wallet says plainly that rates differ by country.

RULES THAT MUST NEVER BREAK:
- Watching an ad-network video NEVER grants RP or anything cash-convertible (AdMob and Unity policy). Only direct sponsor campaigns may credit RP, behind the sponsored_videos flag.
- Boosts, sponsor views and offerwall credits are granted only after server verification.
- All scoring and the point ledger live on the server; the client is never trusted.
- Every ledger change is append-only and auditable.
- No cash rewards for users under 18.
- Caps, minimum payout, rates, prize rules and flags are remote config per country, never hard-coded.
- Total payouts stay under about 40% of ad revenue (sponsor-funded prizes tracked separately).

CONSTRAINTS: Install size under 30 MB. Android 7.0 (API 24) and up, low-end phones, slow and costly data: preload ads only on Wi-Fi, sync points when connected. No text in gameplay; UI text is localizable.

STACK: Flutter (Android first), TypeScript/Node backend, PostgreSQL, Redis for rate limits.

WORKING STYLE: Ask before making big assumptions. Write tests with every feature. Keep code small and readable. Explain trade-offs briefly.
```

## Architecture and backend

Build the money layer carefully. If the ledger and callbacks are wrong, everything else fails.

### Prompt 1 — Architecture plan

```text
Using CLAUDE.md and docs/technical-spec.md, propose the v1 system architecture and repo setup.

Deliver:
1. A component list (Flutter app, API, workers, Postgres, Redis, ad network callbacks, payout provider, admin console) and what each owns.
2. Confirm the data model from docs/technical-spec.md and flag anything missing.
3. The request flow for: play a round, watch a rewarded ad, request a withdrawal.
4. The top 5 security and fraud risks in this design and how the architecture handles each.
5. A folder structure for the repo.

Keep it simple enough for a team of 1–3 engineers. Do not write code yet.
```

### Prompt 2 — Points ledger

```text
Build the Reward Points and XP ledger service.

Requirements:
- Append-only ledger_entries table: id, user_id, currency (XP | RP), amount (signed integer), reason (round, streak, challenge, prize_award, sponsor_view, offer, referral, withdrawal, reversal, adjustment), ref_type, ref_id, status (pending | available | reversed), created_at, available_at.
- There is NO ad_view reason: ad-network views can never create ledger entries.
- Wallet balance is always derived from the ledger (cache allowed, ledger is the source of truth).
- Reward Points move from pending to available after a configurable review window per country.
- Enforce daily earning caps per user per country from country_config (prize and Arena wins excluded).
- Idempotency: the same (reason, ref_type, ref_id) can never credit twice.
- XP can never be withdrawn or converted.

Write the schema migration, the service, and unit tests for: double credit, cap reached, reversal, review window release.
```

### Prompt 3 — Rewarded ads (boosts only)

```text
Build the rewarded video flow. Rewards are in-game boosts or cosmetic items only: NEVER Reward Points or anything cash-convertible.

- Before the ad, show exactly what the player gets (e.g. "Watch a video for +10 seconds") with a clear No option.
- Client asks the API for an ad slot; API returns a signed, single-use reward token tied to user, device and boost type.
- Client shows the ad through the ad network SDK, passing the token as custom data.
- The ad network calls our server-side verification (SSV) endpoint. Verify the signature, token, user and that the token is unused.
- Only then grant the boost (extra time, a hint, or a streak save).
- Enforce a daily rewarded-view cap per user.
- Log every callback (accepted or rejected, with reason).
- Add a test proving no code path links ad views to the RP ledger.

Support [AdMob / AppLovin MAX]. Write tests for: replayed callback, bad signature, cap exceeded, unknown token.
```

### Prompt 3b — Sponsored prize pools

```text
Build sponsored prize pools, a main source of Reward Points.

- Admin creates a pool: sponsor name and logo, total RP (funded amount), period (daily or weekly), mode (Daily Puzzle or Quick Rounds), number of winners and payout split.
- Free entry for every eligible verified adult; under-18s see the leaderboard but can't win cash.
- Ranking uses server-verified scores only; ties broken by earliest finish.
- Show prize rules and the sponsor before play.
- At period end, a job ranks players and credits winners' RP as pending through the review window, with an audit record.
- Results must be reproducible from stored scores.

Write tests for: tie-breaks, ineligible winner skipped, pool total never exceeded, rerun gives the same winners.
```

### Prompt 3c — Offerwall

```text
Integrate an offerwall from [Adscend Media / BitLabs / other] that allows cash-redeemable points.

- Open the offerwall from the wallet screen with the user's ID.
- Credit RP only from the network's signed server-to-server callback, at a set % of offer revenue (remote config).
- Handle reversals: if the network reverses an offer, reverse the RP (even if it means a negative pending balance).
- Count offerwall RP toward the daily RP cap.

Write tests for: bad signature, duplicate callback, reversal after credit.
```

### Prompt 3d — Direct sponsored videos (behind a flag)

```text
Build direct sponsored videos, OFF by default behind the sponsored_videos feature flag.

- These are videos a brand pays Globe Rush for directly. They play in our own video player, never through an ad network SDK.
- Admin creates a campaign: sponsor, country, video URL, RP per view, daily cap per player, total RP budget.
- App asks for the next eligible video; server checks the flag, cap and budget and returns a single-use view ID.
- Before playing, show the RP reward and a clear No option.
- On completion, server checks the view ID and that elapsed time >= video length, then writes a pending RP entry (ref_type = sponsor_view) and updates campaign spend.
- Keep the existing test that ad-network views (ad_views) can never create ledger entries.

Write tests for: flag off returns nothing, cap reached, budget exhausted, completion too fast, replayed view ID.
```

### Prompt 3e — Comfort and data saving

```text
Add large text and calm mode to Settings (and offer them once in onboarding). Large text scales UI text and buttons in menus and the wallet. Calm mode removes timer pressure in practice play, softens sounds and animations, and lowers the interstitial frequency (calm_mode_interstitial_cap in config). Also make the ad layer preload ads only on Wi-Fi and load one at a time on mobile data, and batch-sync points when the phone reconnects.
```

### Prompt 4 — Wallet and withdrawals

```text
Build the wallet and withdrawal flow for Nigeria.

- Wallet API: available RP, pending RP, local currency value (per-country rate), next release time, and a plain line that rates differ by country.
- Withdrawal request: method (bank transfer or airtime in Nigeria; mobile money is for later countries), amount, destination details. Check minimum payout, available balance, verified adult status, and open risk flags.
- On request: debit the ledger with status pending, create a withdrawal record, queue it for review.
- After review passes, send through a PayoutProvider adapter interface (implement a Flutterwave adapter and a mock). Handle success, failure (reverse the debit) and timeout (retry safely, never pay twice).
- Every state change is written to an audit log.

Write tests for: below minimum, insufficient balance, provider failure reversal, duplicate submit.
```

### Prompt 5 — Remote country config

```text
Build a country_config service and admin endpoint.

Fields per country: currency, RP-to-cash rate, offerwall revenue share, daily RP cap, daily rewarded view cap, boost types, minimum payout per method, review window hours, first withdrawal hold hours, enabled payout methods and providers, ad-free pass price, payout guardrail %, calm mode interstitial cap, preload_ads_on_wifi_only, risk thresholds, feature flags (offerwall, referrals, ad_free_pass, sponsored_videos, live_arena, squads, kids_mode).

The app fetches config at launch and caches it. Changes take effect without an app update. Every change is versioned with who changed it and when.
```

## Game

The game has to be fun without the money. Prototype fast and test on real players before polishing.

### Prompt 6 — Puzzle generators

```text
Build the three launch puzzle generators from docs/puzzle-spec.md: What Comes Next (pattern), Number Balance (number logic) and Rotate & Fit (spatial).

Each must be a pure function generate(type, item_seed, level) -> item, implemented identically in Dart (app) and TypeScript (server), using one shared random generator. Write a shared test-vector file (seed + level -> expected item) that both implementations must pass, plus a validator test proving every generated item has exactly one correct answer. Use only icons, shapes, colours and digits (+ - x); no text.
```

### Prompt 7 — Quick Rounds engine

```text
Build the Quick Rounds engine in Flutter for What Comes Next, Number Balance and Rotate & Fit. Every control must be reachable with one thumb in portrait.

- A 60-second round with a visible timer and no text in gameplay.
- Puzzles come from the seeded generators so the server can regenerate and verify any round from its seed.
- The client sends seed, moves and timestamps; the server recomputes the score. The client score is display-only.
- Smooth at 60 fps on a 2 GB RAM Android phone; keep assets as vector or tiny sprites.
- Show a short animated hint on the first round instead of text instructions.

Include widget tests and a server-side verifier with tests.
```

### Prompt 8 — Adaptive difficulty

```text
Build adaptive difficulty for Quick Rounds as defined in docs/puzzle-spec.md.

- Keep a skill rating per player per puzzle type (start 900).
- Level = clamp(round((rating - 800) / 100) + 1, 1, 10).
- After each round: rating += K x (accuracy - 0.65), K = 100 for the first 10 rounds of that type, then 40.
- Within a round, move up one level after 3 correct in a row and down one after 2 wrong (max ±2).
- The rating updates on the server only.

Implement it with tests and a small simulation showing ratings settle for weak, average and strong players.
```

### Prompt 9 — Daily Global Puzzle

```text
Build the Daily Global Puzzle.

- 15 items per day (5 of each type, levels 3 to 8), generated from a date-based seed, reset at 00:00 UTC.
- One scored attempt per player per day, enforced on the server. Ranked by total time plus 10 s per wrong answer.
- Global and Nigeria leaderboards for the day.
- Streak tracking (consecutive days played).
- Pre-generate puzzles 7 days ahead and let an admin preview or replace one.

Include tests for: second attempt blocked, timezone edge cases near midnight UTC, streak break.
```

### Prompt 10 — Spoiler-free share grid

```text
Build the share feature for the Daily Puzzle, similar in spirit to Wordle's grid.

- 15 squares in 3 rows of 5: green = correct and fast, yellow = correct but slower, grey = wrong, with a dot or pattern mark so it reads without colour.
- It must reveal nothing about the answers.
- Share as text with emoji AND as an image, plus a deep link that opens the app or the Play Store.
- Works with WhatsApp, X, Instagram Stories and SMS.

Show 3 design options for the grid, then implement the chosen one.
```

### Prompt 11 — Offline play and sync

```text
Make Quick Rounds playable offline.

- Cache enough seeds for 20 rounds on the device.
- Store finished rounds locally (seed, moves, timestamps, device clock and monotonic clock).
- On reconnect, upload them in order; the server verifies each and credits XP and points within the daily caps.
- Reject rounds with impossible timing or reused seeds.
- Never lose a finished round if the app is killed.

Include tests for: clock tampering, duplicate upload, cap reached during sync.
```

## Trust and safety

These prompts protect the payout budget and keep minors away from cash. Run them before any real money moves.

### Prompt 12 — Fraud and bot detection

```text
Build a risk scoring service for Globe Rush.

Signals: Play Integrity verdict, emulator/root detection, device fingerprint, accounts per device, accounts per payout destination, IP and ASN patterns, round timing that is too fast or too regular, ad-view bursts, referral clusters, the fair-play checks in docs/puzzle-spec.md.

- Compute a risk score per user, updated on key events.
- Above threshold A: hold withdrawals for manual review. Above threshold B: freeze earning and flag.
- Every flag stores its reasons so a reviewer can see why.
- Thresholds are remote config.

Write tests with sample fraud patterns (device farm, one payout account shared by 20 users, scripted taps).
```

### Prompt 13 — Signup, age gate and verification

```text
Build signup and verification for Nigeria.

- Phone number signup with OTP.
- Age gate at signup: under-18 users get no cash features (wallet hidden, cannot win prizes); XP play, boosts and cosmetics still work.
- Before the first withdrawal: verified phone and payout account name match. Leave a hook for a BVN/NIN check above a configurable amount (decision S2, pending lawyer).
- Store the minimum personal data needed; encrypt sensitive fields; follow Nigeria's data protection law.

Include the consent screens and tests for: under-18 path, failed verification, name mismatch.
```

### Prompt 14 — Admin review console

```text
Build a simple web admin console for ops staff.

Pages: withdrawal review queue (approve / reject / hold with reason), user profile with ledger history and risk flags, prize pools, sponsor campaigns, country_config editor, daily puzzle preview, payout provider status, audit log.

Role-based access (viewer, reviewer, admin) with 2FA. Every action is logged with who and when. Keep it plain and fast; no fancy UI needed.
```

### Prompt 15 — Referrals (P1)

```text
Build one-level referrals, switched off by default.

- Each user gets a referral code and link.
- The referrer earns a bonus only after the new user is verified AND has been active on [N] separate days.
- No bonus is ever tied to anyone paying money. No multi-level rewards.
- Detect and block self-referral and referral rings (same device, IP, or payout destination).
```

## UI/UX and art

The look should feel joyful and global, work for a grandmother and a teenager, and stay readable on a cheap screen in sunlight. Follow `docs/design/README.md` and `docs/design/tokens.json`.

### Prompt 16 — Apply the design system

```text
Turn docs/design/tokens.json into a Flutter theme (colours for light and dark, Fredoka and Inter text styles, spacing, radius, shadows) and build the shared components described in docs/design/README.md: primary button, reward button, secondary button, card, stat chip, pill, progress bar, bottom nav, puzzle tile and optional video offer card.

Include a large-text variant and a calm-mode variant (softer motion). Avoid casino or gambling visual cues (no slot machines, coins raining, flashing jackpots).
```

### Prompt 17 — Core screens

```text
Build every screen in docs/screen-flow-map.md using the design system, matching the mockups in docs/design/screens/ where they exist.

Include each screen's loading, empty, error and offline states, the special user situations (under 18, offline, caps reached, frozen account) and the messages table (as localization keys). Make rewarded videos clearly optional and boosts-only. Show earnings honestly; no exaggerated money promises.
```

### Prompt 18 — Puzzle art style

```text
Create an icon set for Globe Rush puzzles: 48 simple, universally recognisable icons in 8 groups (fruit, animals, transport, weather, tools, food, sports, nature) in one consistent flat vector style.

Rules: readable at 32 px, distinct silhouettes so they work in greyscale, no text, no culture-specific gestures, no religious or political symbols. Export as SVG.
```

### Prompt 19 — App icon and store art

```text
Design an app icon for "Globe Rush" [working title]: a bright, friendly mark combining a globe and a sense of speed. It must read clearly at 48 px on a busy home screen. No text, no money symbols. Give 3 concepts, then a Play Store feature graphic (1024×500) for the chosen one.
```

## QA, analytics and launch

These prompts get the build ready for the closed pilot of a few hundred players in Nigeria.

### Prompt 20 — Analytics events

```text
Define and implement the analytics event plan for Globe Rush v1.

It must measure: D1/D7/D30 retention, ad revenue per daily active player, payout ratio (total payouts ÷ ad revenue, target ≤ 40%, sponsor money tracked separately), ad-free pass conversion, referral quality, and D30 retention of players who never withdraw.

List each event with its properties, where it fires (client or server), and which metric it feeds. Money events (ad callbacks, ledger, payouts) must come from the server, not the client. Then write the SQL for a daily metrics dashboard.
```

### Prompt 21 — Test plan

```text
Write a test plan for Globe Rush v1 before the closed pilot.

Cover: puzzle scoring and server verification, ledger correctness (no double credit, caps, reversals, no ad-view credits), ad callback edge cases, sponsored video flag off, withdrawal success/failure/timeout for each payout method, offline sync, under-18 restrictions, fraud rules, large text and calm mode, low-end device performance (2 GB RAM, slow 3G), install size under 30 MB.

Output a checklist with priority, steps, and expected result for each case.
```

### Prompt 22 — Economics simulator

```text
Build a small spreadsheet-style simulator for Globe Rush unit economics in Nigeria.

Inputs: daily active players, rewarded views per player per day, rewarded eCPM, interstitial eCPM and views, monthly sponsor funding, offerwall completions per player and revenue per completion, offerwall share paid to players, capped play-reward RP per player, withdrawal fee per method, fraud loss %, ad network payment delay (days).

Outputs: monthly gross revenue by stream, total payouts, payout ratio vs the 40% guardrail, average monthly earnings per active player, share of players who reach the minimum payout each month, and working capital needed to cover the payment delay.
```

### Prompt 23 — Play Store listing

```text
Write a Google Play listing for Globe Rush [working title] for Nigeria.

Include: app name (30 chars), short description (80 chars), full description, and 5 screenshot captions.

Be honest: say it is a skill game, cash rewards are small and come from play, sponsored skill prizes and optional offers (not from watching ads), rates differ by country, caps and minimum payouts apply, and cash is for adults only. No "get rich" or guaranteed-income language. Follow Google Play's policies on rewarded apps and real-money features.
```

### Prompt 24 — Pilot invite and FAQ

```text
Write the closed pilot invite message (WhatsApp-friendly, under 80 words) and an in-app FAQ for Globe Rush.

FAQ topics: how points work, why videos give boosts not cash, why earnings differ by country, minimum payout and caps, how long withdrawals take, why a withdrawal is under review, why under-18s can't earn cash, how to report a problem.

Tone: warm, clear, simple English that also works for non-native speakers.
```

Based on the Globe Rush PRD and the *Globe Rush: Game Design Overview* by Dr. Dare Samseedeen Olayiwola.
