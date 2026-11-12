# Globe Rush — Technical Spec (v1)

The v1 system has a Flutter Android app, a TypeScript API with background workers, PostgreSQL and Redis, plus outside providers behind adapters. Rules in CLAUDE.md override anything here.

## Architecture

The app and admin console talk only to the API. Providers call back into the server with signed requests, and workers send payouts. The app shows ads through the ad network's SDK, but only the server's callback grants a boost.

```
Flutter app (Android 7.0+, offline rounds) ──HTTPS──▶ API (TypeScript/Node: scoring, wallet, callbacks)
Admin console (reviews, prize pools, config) ───────▶ API
API + Workers (payouts, prizes, risk, release) ─────▶ PostgreSQL (ledger + data), Redis (caps, rate limits)
Providers ◀──signed traffic──▶ API / Workers:
  - Google AdMob: rewarded-video SSV callbacks (boosts and continues only)
  - Offerwall (P1): offer credit callbacks
  - Flutterwave: bank + airtime payouts
  - SMS provider: signup OTP codes
```

Each provider sits behind an adapter (`AdProvider`, `OfferwallProvider`, `PayoutProvider`, `SmsProvider`), so swapping one is a config change, not a rewrite.

## Data model

PostgreSQL holds everything. The ledger is the source of truth for XP and RP; balances are derived from it. Money and points are integers (kobo, RP); all times are UTC (`timestamptz`).

| Table | Key columns | Notes |
| --- | --- | --- |
| users | id, phone_encrypted, phone_hash (unique; both cleared on deletion), country, birth_year, birth_month, adult_from, status (active, frozen, banned, deleted), wallet_frozen_at, created_at | `adult_from` (first day of the month after the 18th birthday) gates every cash feature. No RP rows are ever written for under-18s, enforced in the database. `wallet_frozen_at` blocks withdrawals while play continues |
| devices | id, user_id, device_hash, integrity_verdict, first_seen, last_seen | Unique (user_id, device_hash). A second account on a device is allowed and flagged. M1 hashes a random install ID; Play Integrity comes in M6 |
| sessions | id, user_id, device_id, refresh_token_hash, previous_refresh_token_hash, rotated_at, expires_at, revoked_at | Short access token + rotating refresh token. Reusing an old token ends the session, apart from a 30-second retry window |
| skill_ratings | user_id, puzzle_type, rating_x100, rounds_played, updated_at | PK (user_id, puzzle_type) |
| puzzle_rules | version, generator, rules (jsonb), changed_by, changed_at | Append-only. Publishing also writes `audit_log` |
| round_seeds | seed (PK), user_id, puzzle_type, start_level, generator, rules_version, offline, issued_at, expires_at, used_at | One use per seed |
| rounds | id, user_id, seed (unique), puzzle_type, mode, generator, rules_version, start_level, moves (jsonb), boosts_used (jsonb), payload_hash, played_offline, client_started_ms, client_ended_ms, monotonic_ms, server_received_at, status (verified, rejected), reject_reason, server_score, correct, attempted, accuracy_bp, best_combo, stars, xp, new_best | Score always recomputed on the server, with the recorded generator version. Rounds with a +10 seconds or hint boost earn XP only. Boosted and offline rounds never count toward prize rankings |
| daily_puzzles | date (PK), number, seed, generator, rules_version, replaced_by | Pre-generated 7 days ahead. Seed is random and stored. 5 items of each type; order comes from the seed |
| daily_attempts | user_id, date, country, started_at (server), submitted_at, status (open, finished, rejected, expired), reject_reason, moves, payload_hash, time_ms, rank_time_ms, correct, wrong, grid, xp | Row created by `/daily/start`; PK (user_id, date) enforces one attempt |
| daily_challenges | country, local_date, challenges (jsonb) | The day's challenges for a country |
| challenge_progress | user_id, local_date, challenge_key, progress, target, completed_at | Paid once when completed |
| streaks | user_id, current, longest, last_played_date | `last_played_date` is the Daily Puzzle's UTC date. A streak save keeps the streak but pays no streak RP bonus for the saved day |
| ad_views | id, user_id, device_id, token (unique), network (`admob`), reward_type (boost, cosmetic), reward_id (plus_seconds, hint, streak_save, continue), seed (continues only), status (issued, verified, rejected, expired), reject_reason, provider_txn_id (unique), ad_unit, local_day, created_at, expires_at, verified_at | Never referenced by ledger_entries. Cosmetic rewards off until the Avatars screen exists. Asking again for the same boost reuses its open offer; continue offers don't count toward the open-offer limit and expire when their round is submitted |
| boosts | id, user_id, type, source_ad_view_id (unique), granted_at, consumed_at, consumed_seed, consumed_day | In-game only. At most `boost_rules.inventory_max` unused per type |
| streak_saves | user_id, day, boost_id (unique), created_at; PK (user_id, day) | The saved day adds nothing to the streak and pays no streak XP or RP |
| round_continues | seed (unique), user_id, ad_view_id or sponsor_view_id (unique), lives_added, offered_at, continued_at | One continue per round; moves after it earn XP only |
| callback_log | id, provider, received_at, query, key_id, provider_txn_id, ad_view_id, outcome (accepted, duplicate, rejected, error, ping), reason | Every provider callback, accepted or not (Rule 3). Append-only |
| prize_pools | id, sponsor_id, country, mode, period_start, period_end, total_rp, winners_count, payout_split (jsonb), status (draft, live, settling, settled) | |
| prize_awards | id, pool_id, user_id, rank, rp_amount | Unique (pool_id, user_id) |
| sponsors | id, name, logo_url, contact, notes | |
| offer_events | id, user_id, provider, provider_txn_id (unique), payout_usd_micros, rp_amount, status (credited, reversed) | |
| ledger_entries | id, user_id, currency (XP, RP), amount (signed), reason, ref_type, ref_id, reversal_of, available_at, created_at | Append-only: no row ever changes. Unique (currency, reason, ref_type, ref_id) |
| withdrawals | id, user_id, idempotency_key (unique per user), method (bank, airtime; mobile_money later), destination_id, amount_rp, amount_kobo, fee_kobo, rate_rp, rate_kobo, payout_reference (unique, made once), provider, provider_transfer_id, status (in_review, held, approved, sending, sent, paid, failed, rejected, cancelled), hold_until, reviewer_id, reason, timestamps | Debit written at request with `available_at = now()`; failed, rejected and cancelled withdrawals get a reversal entry |
| payout_destinations | id, user_id, method, bank_code, account_number (encrypted), account_last4, details_hash, resolved_name, name_match, verified_at, status | details_hash unique across users. Airtime destinations are only the user's verified sign-up phone, with no name |
| user_identity | user_id, legal_name (encrypted), id_check_status, id_checked_at | Legal name collected at the first bank withdrawal (S12); BVN/NIN hook above `identity_check_min_kobo` |
| staff_users, staff_sessions | email, password_hash, totp_secret (encrypted), role (viewer, reviewer, admin); session token hash, totp_passed, expiry | T13 |
| referral_codes, referrals | user_id, code; referrer_id, referred_id (unique), source, status (joined, verified, qualified, paid, blocked), play_days, block_reason | E10, behind the `referrals` flag |
| ad_revenue_daily, sponsor_payments | day, network, amount_usd_micros, usd_to_kobo, entered_by; sponsor_id, amount_kobo, received_on, reference | Income side of the 40% payout limit |
| adjustment_requests | user_id, amount, reason, requested_by, approved_by | Large manual adjustments need a second admin |
| risk_flags | id, user_id, signal, score, details (jsonb), resolved_by, resolved_at | |
| country_config | country, version, config (jsonb), changed_by, changed_at | Versioned; latest version is live |
| audit_log | id, actor, action, entity, entity_id, before, after, at | Every admin and money action |

**Ledger rule:** a balance is `SUM(amount)` by currency. Available means `available_at <= now()`; pending is the rest. Corrections are new `reversal` rows that set `reversal_of` and copy the original's `available_at`, never updates. Debits use `available_at = now()`.

**Leaderboards:** PostgreSQL (`daily_attempts`, verified `rounds`) is the only source of truth. Ranks are computed by query; Redis only reuses a response for about 15 seconds. Ties go to the earliest finish. Offline and boosted rounds never rank.

**Added in M7:** `analytics_events` (user_id, name, props, client_at, received_at) and the `metrics_retention` view (D1, D7, D30 by signup day). Money events stay server-side.

**Added in M1:** `user_consents` (user_id, document, version, accepted_at), which records acceptance of the terms.

**Added for the 9 Nov brief** (v1 unless marked):

| Table | Key columns | Notes |
| --- | --- | --- |
| user_settings | user_id (PK), large_text, calm_mode, sound (sound effects), haptics, music, language | Large text and calm mode are v1 |
| cosmetics | id, type (avatar, tile_theme), name, asset_url | Earned from network videos, events, kids mode |
| user_cosmetics | user_id, cosmetic_id, source, earned_at | Never cash-convertible |
| sponsor_campaigns | id, sponsor_id, country, placement (continue, rp_offer), video_url, video_ms, rp_per_view, price_per_view_kobo, daily_cap_per_user, budget_views, views_used, budget_rp, spent_rp, status | Direct deals only; feature flag `sponsored_videos` off until lawyer approves |
| sponsor_video_views | id, campaign_id, user_id, token (unique), purpose (continue, rp_offer), seed, started_at, completed_at, status | Continue views give lives only, no RP, and are counted for billing | Our own player reports completion; server verifies watch time |
| arena_sessions (P2) | id, starts_at, ends_at, prize_pool_id, status | Twice daily, 5 minutes |
| arena_answers (P2) | session_id, user_id, item_index, answer, answered_at_ms | Scored live on the server |
| seasons (P3) | id, country, starts_at, ends_at (8 weeks) | Individual rankings reset per season |
| squads (P3) | id, name, owner_id; squad_members (squad_id, user_id), max 10 | Weekly squad seasons |
| guardians (P3) | child_user_id, guardian_user_id, verified_at | Kids mode money flows only here |

`sponsor_video_views` may create RP ledger entries (`ref_type = sponsor_view`); `ad_views` never may.

## API endpoints

REST over HTTPS, JSON bodies, versioned under `/v1`. Client calls use a bearer access token; callbacks verify the provider's signature; admin calls need a staff role.

### Client

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /v1/auth/otp/request | Send SMS code to a phone number |
| POST | /v1/auth/otp/verify | Verify code, register device, return tokens |
| POST | /v1/auth/refresh | Rotate tokens |
| POST | /v1/auth/logout | End the session |
| POST | /v1/profile/age | Set birth month and year (one time); sets `adult_from`; enforces `min_age` (18 in v1); below it the new account is anonymised and 403 `below_min_age` is returned |
| POST | /v1/consents | Record acceptance of the terms and privacy policy |
| DELETE | /v1/account | Delete the account: anonymise personal data, keep ledger rows |
| GET | /v1/config | Public country config (cached on device); needs no sign-in, because Splash loads it first |
| GET | /v1/home | Name, level, XP progress, streak, rounds played, RP balance (adults only), today's rank, level and best per puzzle type, Lagos hour |
| POST | /v1/rounds/start | Get a seed, start level and versions for a Quick Round; the server picks an enabled type unless one is named |
| GET | /v1/rounds/offline-seeds | Up to 20 seeds, each with its generator version, for offline play |
| POST | /v1/rounds/submit | Submit seed, moves, timestamps (single or batch for offline sync) |
| GET | /v1/daily/today | Whether today's Daily Puzzle is available or already attempted; never the seed |
| POST | /v1/daily/start | Record the one attempt's server start time, then return the seed |
| POST | /v1/daily/submit | Submit the one scored attempt |
| GET | /v1/leaderboards/{board} | `daily` or `weekly`, `?region=country` or `global`. Top 50 plus your own rank |
| GET | /v1/challenges/today | Today's challenges and your progress |
| GET | /v1/prizes/live | Live pools, rules, sponsor, the player's current rank |
| POST | /v1/ads/reward-token | Single-use token for a rewarded ad (`plus_seconds`, `hint`, `streak_save`), after the daily and inventory caps |
| GET | /v1/ads/reward-token/{token} | Whether the server has verified that video yet |
| GET | /v1/boosts | Unused boosts and today's videos left |
| POST | /v1/streak/save | Use a streak save on yesterday's missed day |
| POST | /v1/rounds/{seed}/continue-offer | Game Over began: records the time and returns the video to show (sponsor or AdMob token) |
| POST | /v1/rounds/{seed}/continue | After a verified video: records the continue (+2 lives) |
| GET | /v1/wallet | Available and pending RP, next release time, frozen state (adults only; local value arrives with the wallet in M5) |
| GET | /v1/wallet/activity | Ledger history, paged |
| POST | /v1/payout-destinations | Add a bank account (name check) or the verified sign-up phone for airtime (no name check) |
| POST | /v1/withdrawals | Request a withdrawal (idempotency key required) |
| GET | /v1/withdrawals/{id} | Withdrawal status |
| GET | /v1/offerwall/url | Signed offerwall link for this user (P1) |
| GET | /v1/referrals | Referral code and status (P1, flag off in pilot) |
| GET/PUT | /v1/settings | Large text, calm mode, sound effects (`sound`), music, haptics |
| PUT | /v1/profile/name | Set the public display name |
| POST | /v1/events | Batched product events from a fixed list; `type` must be a short code (no personal data); stored only with Privacy Policy consent (`docs/analytics-plan.md`) |
| GET | /v1/identity | Identity check status, the amount from which it is needed, and whether checks are available (screen 18) |
| POST | /v1/identity/check | One BVN or NIN check through `IdentityProvider` (adults only, rate limited); the number is never stored. 503 `identity_unavailable` until a provider exists |
| GET | /v1/cosmetics | Owned and available cosmetic items |
| GET | /v1/sponsored-videos/next | Next eligible direct sponsor video (flag-gated) |
| POST | /v1/sponsored-videos/{viewId}/complete | Report completion; server checks watch time, then credits RP |
| GET | /v1/arena/next (P2) | Next Arena session time and prize |
| WS | /v1/arena/live (P2) | Live Arena items and answers over a WebSocket |
| GET | /v1/leaderboards/countries (P2) | Country vs country rankings |
| GET/POST | /v1/squads (P3) | Create, join and view squads |

### Provider callbacks

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /v1/callbacks/ads/admob | AdMob server-side verification: signature checked with Google's public keys, single-use token in `custom_data`, replays refused; grants a boost or continue only |
| POST | /v1/callbacks/offerwall/{provider} | Offer completed or reversed; credits or reverses RP |
| POST | /v1/callbacks/payouts/{provider} | Payout succeeded or failed |

### Admin

| Method | Path | Purpose |
| --- | --- | --- |
| GET/POST | /admin/withdrawals | Review queue; approve, reject or hold with a reason |
| GET | /admin/users/{id} | Profile, ledger, devices, risk flags |
| POST | /admin/users/{id}/status | Freeze, unfreeze or ban; release a frozen wallet after review |
| GET/POST | /admin/prize-pools | Create, edit and publish pools; view results |
| GET/POST | /admin/sponsor-campaigns | Create and monitor direct sponsor video campaigns |
| GET/POST | /admin/config/{country} | View and publish a new config version |
| GET/POST | /admin/daily-puzzles | List upcoming puzzles; replace a future date only |
| GET/POST | /admin/puzzle-rules | View and publish a new puzzle rules version |
| GET | /admin/audit | Audit log |
| GET | /admin/metrics | Daily metrics and sign-up cohorts for a date range (any staff role) |

## Key flows

Every flow that touches money ends in a ledger entry with a unique `ref_id` and an audit record.

### 1. Quick Round scoring

1. App calls `/rounds/start`; server picks difficulty from the skill rating and returns a seed.
2. Player plays; app records each move with a monotonic timestamp.
3. App calls `/rounds/submit` with seed, moves and timings.
4. Server regenerates the puzzle from the seed using the round's generator version, replays the moves and computes the score. Impossible timings or reused seeds are rejected.
5. Server updates the skill rating, writes an XP ledger entry (and small capped RP if configured), and updates the weekly leaderboard. A round with a +10 seconds or hint boost gets the XP entry only: no RP and no prize rank. A continued round earns RP and rank from its score at Game Over (`ranked_score`) only; moves after the continue add XP only.

Offline: the app plays from cached seeds, stores results, and submits them in order on reconnect. The same checks apply. Offline rounds never count toward prize rankings.

### 2. Rewarded ad boost

1. Player taps "Watch a video for +10 seconds" after seeing the reward and a No option.
2. App calls `/ads/reward-token`; server checks the daily cap and returns a single-use token.
3. App shows the AdMob ad, passing the token as `custom_data` and the user id.
4. AdMob calls `/callbacks/ads/admob`. Server writes `callback_log`, checks the signature with Google's public key for `key_id`, the timestamp, the ad unit, the token, the user and that the transaction is new.
5. Server creates a `boosts` row (or, for a continue, marks the video verified for that seed). No ledger entry is ever written. Replies 200 to every decided outcome and 503 only when it can't decide (keys or database unavailable).

Continue: at Game Over the app calls `/rounds/{seed}/continue-offer` (server records the time and picks sponsor or AdMob), shows the video, then calls `/rounds/{seed}/continue`.

### 3. Prize pool settlement

1. Admin creates and publishes a pool (sponsor, period, mode, total RP, winners, split).
2. During the period, verified scores feed the pool's leaderboard.
3. At `period_end`, a job locks the pool (status `settling`), ranks eligible adults, ignores boosted and offline rounds, skips frozen or ineligible users, and breaks ties by earliest finish.
4. Job writes `prize_awards` and pending RP ledger entries (`ref_type = prize_award`), never exceeding `total_rp`.
5. Pool becomes `settled`; winners are notified. Re-running the job gives the same result.

### 4. Offerwall credit (P1)

1. App opens a signed offerwall URL for the user.
2. Provider calls `/callbacks/offerwall/{provider}` on completion; server verifies the signature and checks `provider_txn_id` is new.
3. Server converts revenue to RP using the config share and writes a pending RP entry, within the daily cap.
4. On a reversal callback, server writes a reversal entry.

### 5. Withdrawal

1. Player picks method and amount; app calls `/withdrawals` with an idempotency key.
2. In one transaction holding a per-user lock, server checks adult status, frozen wallet, minimum payout, available balance, verified destination and open risk flags. Airtime goes only to the verified sign-up phone; bank payouts need a name match.
3. In the same transaction, server writes a negative RP entry with `available_at = now()`, so the available balance falls at once, and a `withdrawals` row (`in_review`). First withdrawals wait 72 hours.
4. Reviewer or rules approve; worker sends through the country's `PayoutProvider` (Flutterwave in Nigeria).
5. Provider callback marks it `paid`, or `failed` with a reversal entry that returns the RP. Timeouts retry with the same reference, so a payout is never sent twice.

### 6. Direct sponsored video (behind flag)

1. App asks `/sponsored-videos/next`; server checks the flag, the player's daily cap and campaign budget, and returns a video and a single-use view ID.
2. Before playing, the app shows the RP reward and a No option. The video plays in Globe Rush's own player, not an ad network SDK.
3. On completion the app calls `/complete`; server checks the view ID and that elapsed time is at least the video length.
4. Server writes a pending RP entry (`ref_type = sponsor_view`) and adds to the campaign's `spent_rp`.

### 7. Data saving

Ads are preloaded only on Wi-Fi. On mobile data the app loads one ad at a time on request. Offline rounds and any point changes sync in one batch when the phone reconnects.

### 8. Daily Puzzle attempt

1. App calls `/daily/today` to see if today's puzzle is available. The response has no seed.
2. App calls `/daily/start`. Server creates the `daily_attempts` row with `started_at`, then returns the seed and generator version. Calling it again cannot start a second attempt.
3. App saves each answer on the phone and submits moves and timings to `/daily/submit`. Server recomputes the result and rejects a reported time longer than the server-observed time between start and submit, plus tolerance. A reported time more than `time_slack_ms` (15 s) under the server's time is replaced by the server's time.
   If the app crashes, reopening resumes the same attempt; the clock never stops. An attempt must finish within 10 minutes after the next 00:00 UTC, or it expires with no rank, reward or streak.
4. The Daily Puzzle accepts no boosts in v1 (decision G25).

### 9. Recycled phone number

When a phone number is verified on a new device and the account has had no activity for `phone_reverify_inactive_days` (90) or more, server sets `wallet_frozen_at` and adds a `risk_flags` row. Inactivity comes from the latest `devices.last_seen`. A reviewer must release the wallet.

### 10. Account deletion

`DELETE /v1/account` clears personal data such as the phone number, birth year and payout details, and sets status to `deleted`. Ledger rows stay under the now-anonymous user id for legal records.

### 11. Daily RP cap

Play, streak and challenge credits that would pass the cap are paid up to the cap and the rest is dropped. Offerwall credits are never dropped silently: over-cap handling is undecided (C17), so the credit fails loudly. Direct sponsored videos are treated the same way until that decision.

### 12. Day boundaries

The Daily Puzzle resets at 00:00 UTC, and streaks count on that UTC day. Daily RP caps, rewarded-video limits and challenges reset at local midnight in the country's `timezone` (Africa/Lagos for Nigeria).

## Jobs, config, security and monitoring

### Background jobs

| Job | Schedule | What it does |
| --- | --- | --- |
| settle-prize-pools | Every 5 min | Settles pools whose period has ended |
| generate-daily | Daily | Keeps 7 days of Daily Puzzles generated ahead |
| send-payouts | Every 1 min | Sends approved withdrawals; retries timeouts safely |
| risk-scan | Hourly | Recomputes risk scores; holds withdrawals above threshold |
| reconcile | Daily | Matches payouts and offer events against provider reports |

### Remote config (per country)

`currency`, `timezone` (Africa/Lagos), `min_age` (18 in Nigeria for v1, decision S1), `phone_reverify_inactive_days` (90), `rp_to_minor_unit_rate` (`TBD_RP_RATE_NG`; an `{rp, minor_units}` ratio), `min_payout` per method (`TBD_MIN_PAYOUT_NG`), `daily_rp_cap` (300), `daily_rewarded_views` (10), `boost_types`, `review_window_hours` (24), `first_withdrawal_hold_hours` (72), `offerwall_share`, `payout_providers` per method, `risk_thresholds`, `ad_free_pass_price` (regional), `payout_guardrail_pct` (40 of ad revenue), `calm_mode_interstitial_cap`, `preload_ads_on_wifi_only` (true), `daily` (`time_slack_ms` 15000, `grace_ms` 600000, `days_ahead` 7), `challenges_per_day` (3), `challenge_pool`, `leaderboards.weekly_method` (`best_round`; can be `weekly_total`), `share_url`, `display_names` (3–20 characters, at most 4 digits in a row, blocked words), `puzzle_types` (on/off per type), `offline_seed_ttl_days` (14), `offline_clock_tolerance_ms` (5000), `min_generator_version`, `identity_check_min_kobo`, `boost_plus_seconds` (10), `offline_seed_limit` (20), `fair_play` (`min_reaction_ms` 150, `round_tolerance_ms` 2000), `interstitial_cap`, `interstitial_every_n_rounds`, `interstitial_first_rounds_free`, `lives_per_round` (3), `continue_lives` (2), `max_continues_per_round` (1), `continue_max_pause_ms` (180000), `boost_rules` (inventory max, streak save limit, token expiry), `rewards` (XP and RP per round, streak and challenge amounts, referral bonus, level curve; an empty value pays nothing), and feature flags `offerwall`, `referrals`, `ad_free_pass`, `sponsored_videos`, `live_arena`, `squads`, `kids_mode`. RP rates are reviewed monthly against real CPM and can differ tenfold between countries. `support` (`email`, `whatsapp`; shown in the app's Help screen). The app also receives `network_retention_days` from `risk.accounts` for the Privacy screen; the rest of `risk` stays private.

### Security

- Every player request checks its access token's session in the database (live, not expired, account not deleted), so signing out or deleting an account takes effect at once (decision S19).
- Play Integrity check at signup and before each withdrawal; emulators and rooted devices flagged.
- Rate limits per user, device and IP in Redis (OTP, round submits, token requests).
- Signatures verified on every callback; tokens single-use and short-lived.
- Login codes go through `SmsProvider`: Infobip (WhatsApp first, then SMS; decision T7) when `SMS_PROVIDER=infobip`. The dev version prints the OTP in the server log; it must be switched on by a setting and refuse to run in production.
- Payout destinations encrypted at rest; only hashes used for matching.
- Admin access by role (viewer, reviewer, admin) with 2FA; every action in `audit_log`.
- Minimal personal data, consent at signup, and data protection steps from the lawyer's answers.

### Monitoring

- Crash reporting in the app; structured logs and error alerts on the server.
- Alerts: payout failures above 2%, callback rejection spikes, payout coverage above 100%, job delays.
- Daily metrics dashboard: D1/D7/D30 retention, revenue by stream, payouts, payout coverage, fraud holds.
