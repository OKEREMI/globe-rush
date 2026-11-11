# CLAUDE.md — Globe Rush

Read this file fully at the start of every session. It is the source of truth for how this project is built. If a request conflicts with a rule here, stop and ask.

## What we are building

Globe Rush is a language-free mobile puzzle game: one game gives a grandmother in Lagos, a student in Manila and a dad in São Paulo the same fun in under a minute. v1 launches in **Nigeria only**, Android first.

- **Quick Rounds:** 60-second, one-thumb puzzles: What Comes Next (pattern), Number Balance (number logic), Rotate & Fit (spatial). Icons, shapes and digits only. Playable offline.
- **Daily Global Puzzle:** one puzzle for every player worldwide, resets 00:00 UTC, one scored attempt, spoiler-free share grid.
- **Rewarded network video ads:** grant in-game boosts or cosmetic items only (+10 seconds, a hint, a streak save, an avatar).
- **Sponsor prize pools:** brand-funded daily/weekly prizes for top skill scores. Free entry.
- **Large text and calm mode:** comfort settings for older players (v1).
- **Sponsored videos (behind flag `sponsored_videos`, off):** videos a brand pays Globe Rush for directly, played in our own player, may credit RP. Off until the lawyer approves.
- **Offerwall (P1):** surveys and app trials that credit Reward Points, if a partner serves Nigeria.
- **Wallet and withdrawals:** Reward Points cash out by bank transfer or airtime in Nigeria (OPay and PalmPay count as banks). Mobile money is for later countries.
- **Later phases (do not build in v1):** Live Arena (5 min, twice daily, sponsor prizes), Family Room (5 players), country leaderboards, squads of 10 with weekly seasons, 8-week ranking seasons, kids mode (cosmetics only, guardian account), regional ad-free pass.

Reference docs (read the ones the task needs): `docs/prd.md`, `docs/decisions.md`, `docs/technical-spec.md`, `docs/puzzle-spec.md`, `docs/screen-flow-map.md`, `docs/build-plan.md`, `docs/prompt-pack.md`, `docs/analytics-plan.md`, `docs/design/README.md`, `docs/design/tokens.json`, mockups in `docs/design/screens/`.

## Rules that must never break

1. **Watching an ad-network video NEVER grants Reward Points or anything cash-convertible.** Network rewarded ads grant boosts or cosmetics only (AdMob and Unity Ads policy). No code path may connect `ad_views` to the RP ledger; keep a test that proves it. The only videos that may credit RP are direct sponsor campaigns (`sponsor_video_views`), behind the `sponsored_videos` flag. Ad rewards must not reach cash indirectly either: a round using a +10 seconds or hint boost earns XP only, never RP or prize rank, and a streak save keeps the streak but pays no streak RP bonus for the saved day.
2. **The client is never trusted.** All scoring, rankings, boosts, points and payouts are decided on the server. The client sends seeds, moves and timestamps; the server recomputes scores.
3. **Server-side verification only.** Boosts and offerwall credits are granted only after a verified, signed server-to-server callback. Every callback (accepted or rejected) is logged with a reason.
4. **The ledger is append-only.** Never update or delete ledger rows; correct with reversal entries. Balances are derived from the ledger, and pending versus available comes from each row's `available_at`, never from changing a row. Every credit has a unique `ref_id` (idempotent).
5. **No cash for under-18s.** Under-18 accounts play for XP only; wallet hidden; cannot win prizes. No RP ledger rows are ever written for them.
6. **Nothing economic is hard-coded.** Rates, caps, minimum payouts, review windows, boost types, prize rules and feature flags live in per-country remote config.
7. **Skill only.** No chance-based rewards, no paid entry, no deposits, no loot boxes.
8. **Never pay twice.** Payout requests are idempotent; timeouts are retried safely; failures reverse the debit.
9. **Secrets never in code.** API keys come from environment variables. Never commit `.env` files.

## Currencies

| Currency | Earned from | Converts to cash |
| --- | --- | --- |
| XP | Play, streaks, challenges, Arena placement | Never |
| Boosts and cosmetics | Rewarded network video ads, events, kids mode | Never |
| Reward Points (RP) | Play, streaks and challenges (small, capped), Arena placement, sponsor prize pools, direct sponsored videos (flagged), offerwall tasks, verified referrals | Yes, at a per-country rate that follows that country's real revenue, above the minimum payout, after the review window |

Reward rates differ by country (sometimes tenfold). The wallet must say so plainly. Keep total payouts under about 40% of ad revenue (sponsor-funded prizes tracked separately).

## Approved decisions (from the Decisions Sheet)

- Ad network: Google AdMob, behind an `AdProvider` interface, rewards verified only by AdMob server-side verification. AppLovin MAX can be added after launch through AdMob mediation.
- Rewarded videos: max 10/day per player, boosts only.
- Daily RP cap: 300 across play, streaks, challenges, offerwall tasks and sponsored videos. Prize pool and Arena wins do not count toward the cap.
- Data saving: preload ads only on Wi-Fi; sync points in one batch when connected.
- Comfort: large text and calm mode in Settings (calm mode = practice without timer pressure, softer effects, fewer interstitials).
- Review window: all RP pending 24 hours; a player's first withdrawal held 72 hours.
- Withdrawal fees: Globe Rush absorbs airtime fees; bank transfer has a higher minimum.
- Launch puzzle types: **What Comes Next** (pattern), **Number Balance** (number logic), **Rotate & Fit** (spatial). See docs/puzzle-spec.md.
- Round length: 60 s for Quick Rounds. Daily Puzzle has no time limit and is ranked by time.
- Adaptive difficulty: target ~65% success, separate skill rating per puzzle type, server-side only.
- Offline: cache 20 rounds. XP shows immediately (confirmed on sync); anything else is credited only after server verification.
- Signup: phone number + SMS OTP. No email or password in v1.
- One account per device and per payout destination; extras are flagged.
- Day boundaries: the Daily Puzzle resets at 00:00 UTC and streaks count on that UTC day. Daily RP caps, rewarded-video limits and challenges reset at the country's local midnight (Africa/Lagos for Nigeria).
- Prizes: offline rounds and boosted rounds never count toward prize rankings.
- Daily Puzzle: the attempt starts on the server (`POST /v1/daily/start`), which only then returns the seed.
- Puzzle generators and scoring are versioned; every round records its `generator_version`.
- Nigeria payouts: bank transfer and airtime. Airtime goes only to the user's verified sign-up phone, with no name match.
- Recycled numbers: if a phone number is re-verified on a new device after 90+ days of inactivity, the wallet is frozen for manual review.
- Account deletion anonymises personal data and keeps ledger rows under the anonymous user id for legal records.

## Open decisions (use placeholders, do not guess)

- `TBD_OFFERWALL` — Adscend Media or BitLabs (awaiting Nigeria fill and rates). Build behind an `OfferwallProvider` interface.
- `TBD_RP_RATE_NG` — RP-to-naira rate.
- `TBD_MIN_PAYOUT_NG` — minimum payout per method.
- Minimum signup age — **v1 is adults only (18+)**, set by `min_age` in config (decision S1). The XP-only under-18 code stays behind that setting; lowering it needs the lawyer's approval.
- SMS provider — **Infobip** (owner, M8): login codes by WhatsApp first, SMS as the backup, behind the `SmsProvider` interface (decision T7). Until the API key and the CAC-based sender id exist, the dev version prints codes in the server log.
- `sponsored_videos` flag — stays off until the lawyer confirms direct sponsor videos may credit RP (decision E8).
- Identity checks before payout (lawyer pending). Implement phone verification + payout account name match now; leave a hook for BVN/NIN checks above a configurable amount.

## Tech stack

- **App:** Flutter, Android only for v1. `minSdk 24` (Android 7.0). Target a 2 GB RAM phone at 60 fps. Install size under 30 MB. Linux desktop is a development preview only and never ships. Phone-only plugins are imported only in `app/lib/core/platform/android/`, behind our own interfaces.
- **Backend:** TypeScript on Node.js, PostgreSQL, Redis (rate limits, caps).
- **Payouts:** Flutterwave for Nigeria (bank transfers and airtime). Later phases: Tremendous (PayPal, gift cards) and Reloadly (international airtime). All behind a `PayoutProvider` interface chosen per country in config.
- **Hosting:** managed hosting in a region with low latency to Lagos.

## Repository layout

```
/app            Flutter client
  /lib/features  one folder per feature (rounds, daily, wallet, auth, ...)
  /lib/core      networking, config, theme, analytics
/server         TypeScript API and workers
  /src/modules   one folder per domain (ledger, ads, prizes, offerwall, payouts, puzzles, risk, auth)
  /src/providers adapters: ad, offerwall, payout, sms
  /migrations    SQL migrations
/admin          simple web admin console
/docs           PRD, decisions, specs (keep in sync with this file)
```

## Coding conventions

- Small, readable functions. Prefer clarity over cleverness.
- TypeScript `strict` mode. No `any` without a comment explaining why.
- Every module ships with unit tests. Money paths (ledger, callbacks, payouts, prizes) also need tests for: double credit, replayed callback, bad signature, cap reached, reversal, provider failure and timeout.
- Store money and points as integers (kobo, RP). Never floats.
- All times stored in UTC.
- UI text goes through localization files. Gameplay screens contain no text.
- Accessibility: touch targets ≥ 44 px, colour-blind-safe puzzle palettes, labels on icon-only buttons.

## Design

Follow `docs/design/README.md` and `docs/design/tokens.json` (exact values win over this summary): royal blue `#2B4BF2` for actions and XP, orange `#FF8A1F` for Reward Points, dark navy `#141A4A` for gameplay, light ground `#F4F6FB`, ink `#14162B`. Headings in Fredoka, UI text in Inter. Rounded corners (14–24 px). No casino or gambling visuals.

Screens and mockups:

- Before building or changing any screen, always open its PNG mockup in `docs/design/screens/` with the Read tool and match it: layout, colours, spacing, fonts.
- After building a screen, create a golden test that renders it to a PNG with the real Fredoka and Inter fonts. Open that PNG, compare it with the mockup, and fix any differences before committing.
- If a screen has no mockup, tell the user, and match the style of the existing mockups.
- Screens with no mockup follow `docs/screen-flow-map.md`, `docs/design/README.md` and `tokens.json`, and must look like the same family as the mockups.

## How to work in this repo

1. Before coding a feature, state your plan in a few lines and list files you will touch.
2. Build one feature at a time, in the order of the Prompt Pack, and run its tests.
3. Ask before adding a dependency, changing the database schema of an existing table, or changing any rule above.
4. When a decision is missing, use the placeholder names above and tell the user.
5. After finishing a feature, summarise what changed and what to test manually.

## Git workflow (always follow)

- Use one branch per milestone (e.g. `m1`). Don't commit milestone work directly to main.
- After finishing each task, when tests pass, commit with a clear message (e.g. "M0: add /health endpoint") and push the milestone branch.
- When the milestone's "done when" checks in docs/build-plan.md pass, merge its branch into main, push main, then tell the user the commit hash.
- Never commit .env files, secrets, keys or build outputs; check .gitignore first.
- Never force-push, rewrite history or delete branches without asking the user.
- If a push fails, tell the user the error in plain words.
