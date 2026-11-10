# Globe Rush — Architecture Review (Prompt 1)

Date: 2026-11-09. Reviewed: `CLAUDE.md`, `docs/prd.md`, `docs/decisions.md`, `docs/technical-spec.md`, `docs/puzzle-spec.md`, `docs/build-plan.md`, and the M0 code on disk.

This is a review only. No other doc or code was changed. `CLAUDE.md` still wins over this file; findings below are proposals until the owner accepts them. Finding IDs (A1, B1, ...) are stable so later sessions can refer to them.

## Summary

The architecture is right for a team of 1–3: one API, one set of workers, PostgreSQL, Redis and four provider adapters. Do not split it into services.

Fix these before the milestone shown, because they are expensive to change later:

| ID | Problem | Fix before |
| --- | --- | --- |
| A1 | The spec's pending-to-available job updates ledger rows, which breaks the append-only rule | M1 |
| A2 | A withdrawal's negative *pending* entry doesn't reduce the available balance, so RP can be spent twice | M1 (ledger design) |
| A3 | +10 seconds and hints from ad videos can raise scores that earn RP and prizes | M2 (round model), M4 at the latest |
| A4 | Daily Puzzle time is client-measured and the seed is known before the clock starts, yet it can carry prizes | M3 |
| A5 | No generator version, so an app update can make valid old or offline rounds fail verification | M2 |
| A6 | M1 needs a real phone to reach the API, but staging is deferred and the local API isn't reachable from a phone | M1 |

## M0 as built

### State at the time of this review

This table is a snapshot from the time of the review. M0 was later finished and merged to `main` at `3155a0d`, with CI green.

| Check | Status |
| --- | --- |
| `origin/main` | At `3dbb65d`; contains no `app/`, `server/` or `admin/` |
| `m0-project-setup` | Has server, admin and docs commits (`85336bc`, `23caf54`) |
| `app/`, `.github/` | On disk but never committed |
| CI | Never run: the workflow has not been pushed |
| Android debug APK | Not produced: no output exists in `app/build/app/outputs/` |
| App on a phone | Not done |
| Flutter analyze, tests, Linux build | Passed locally (3 tests); Linux window opened |
| Server typecheck, tests, build | Passed locally (11 tests); `/health` returned 200 with Postgres and Redis up |
| Staging `/health` | Deferred by owner decision |

### What exists

| Area | Built | Notes |
| --- | --- | --- |
| App | Flutter 3.47.9; `com.globerush.app`; `minSdk = 24`; blank `HomeScreen` on `surface` | Dart package is named `app` |
| Platform seam | `core/platform/app_platform.dart`, import-guard test | `isPhone` has no production caller until the first plugin |
| API | Fastify, `/health`, `config.ts`, Postgres and Redis clients | Domain modules not started; only `modules/health` |
| Database | `migrations/` is empty; no migration tool chosen | First need is M1 |
| CI | `.github/workflows/ci.yml` written: server job and app job | Unproven until pushed |

### Findings in the M0 code

| ID | Finding | Action | When |
| --- | --- | --- | --- |
| M-1 | `INTERNET` permission is only in the debug and profile manifests. A release APK cannot reach the API | Add to `src/main/AndroidManifest.xml` | M1 |
| M-2 | Release build is still signed with debug keys (Flutter template) | Add a real upload key via ignored `key.properties` | M8 |
| M-3 | The server defaults to `127.0.0.1`, unreachable from outside WSL | Set `HOST=0.0.0.0` wherever it must be reachable (see A6) | M1 |
| M-4 | Locally the API connects as `root`, a PostgreSQL superuser. Superusers bypass table permissions, so `REVOKE UPDATE, DELETE` on the ledger would pass untested | Add a non-superuser app role in M1, and use it in tests | M1 |
| M-5 | `/health` reveals which backing service is down, to anyone | Fine locally. Public deployments: public `{status}` only | Before staging |
| M-6 | CI triggers on both `push` and `pull_request`, so PR branches run twice | Limit `push` to `main` if PRs are adopted | Low |
| M-7 | npm skipped esbuild's install script. Local tests passed anyway; CI is unproven | Confirm on first CI run | M0 |
| M-8 | Layout has no place for files shared by Dart and TypeScript | Add `/shared/puzzle-vectors/` (see B9) | M2 |

## 1. Components and what each owns

| Component | Owns | Must never |
| --- | --- | --- |
| Flutter app | UI, puzzle display, recording moves and monotonic timings, offline cache (20 rounds), showing ads through the SDK | Decide scores, boosts, RP, ranks or payouts |
| API (TypeScript) | Auth, sessions, config delivery, seed issue, score recomputation, wallet reads, callback verification | Trust client scores or client time alone |
| Workers (same codebase, separate process) | Six scheduled jobs in the tech spec: release, settlement, daily generation, payouts, risk scan, reconcile | Run the same payout or settlement twice; every job must be safe to re-run |
| PostgreSQL | All durable truth: ledger, rounds, withdrawals, config, audit | Allow `UPDATE`/`DELETE` on ledger rows |
| Redis | Rate limits, cap fast-path, OTP codes, leaderboard cache | Be the source of truth; everything must be rebuildable from PostgreSQL |
| Ad network (`TBD_AD_NETWORK`) behind `AdProvider` | Serving videos; signed reward callback | Reach the RP ledger |
| Offerwall (`TBD_OFFERWALL`, P1) behind `OfferwallProvider` | Offers; signed credit and reversal callbacks | Credit without a verified callback |
| Flutterwave behind `PayoutProvider` | Sending bank and airtime payouts; payout callback | Be sent the same reference for two different payouts |
| SMS provider behind `SmsProvider` | OTP delivery | — |
| Admin console | Reviews, prize pools, config, daily puzzles, audit view; talks only to the API | Touch the database directly |

## 2. Data model

The tables in `technical-spec.md` are a sound base. Changes below are proposals; the tables do not exist yet, so none is a change to an existing schema.

### Must change

| ID | Table | Problem | Proposal |
| --- | --- | --- | --- |
| A1 | `ledger_entries` | `status` (pending, available, reversed) plus a `release-pending` job that "moves" RP means updating rows. Marking a row `reversed` is also an update. Conflicts with Rule 4 | Remove mutable `status`. Each row is immutable with `available_at`. Available = `SUM(amount) WHERE available_at <= now()`; pending = the rest. A reversal is a new row pointing at the original. `release-pending` is then not needed for balances |
| A2 | `ledger_entries`, withdrawal flow | Step 3 of the withdrawal flow writes a "negative pending" entry, so the available sum doesn't fall and the balance can be withdrawn again | Debit with `available_at = now()`, inside a transaction holding a per-user lock |
| B1 | `ledger_entries` | `ref_type` is polymorphic, so a foreign key can't stop an `ad_view` link | `CHECK` on allowed `ref_type` values excluding ad views; DB trigger blocking `UPDATE`/`DELETE`; keep the Rule 1 test |
| B2 | `daily_puzzles` | Has one `puzzle_type`, but the Daily is 5 items of each of 3 types | Remove the column, or define it as `mixed` |
| B3 | `rounds`, `daily_attempts` | No generator version (A5), mode, boosts used, or server start time (A4) | Add `generator_version`, `mode`, `boosts_used`, `issued_at`, `server_received_at`; add `started_at` to the daily attempt |
| B4 | `rounds` | "Each seed accepted once" has no enforcement, and offline seeds exist before any round | Add `round_seeds` (seed, user, type, level, issued_at, expires_at, used_at), or create `rounds` at issue with unique seed |
| B5 | `skill_ratings` | `deviation` isn't used by the rating formula; "first 10 rounds" needs a counter; the formula yields fractions | Drop `deviation`, add `rounds_played`, define rating storage (integer ×100 suggested) |
| B6 | `ad_views`, `boosts` | Only `boost_type`, yet network videos may also grant cosmetics | Add `reward_type` and `reward_id`; flow 2 and the callback table must say "boost or cosmetic" |
| B7 | `withdrawals` | No idempotency key column; no stable payout reference made before sending; no destination link; no state for admin rejection | Add `idempotency_key` (unique per user), `payout_reference` (unique, generated once), `destination_id`, `rejected` status |
| B8 | `payout_destinations` | Only a hash and name, so a payout has nowhere to read the account from except a copy on the withdrawal | Store encrypted details here; define key handling (env secret, Rule 9) |

### Missing tables

| Table | Needed for |
| --- | --- |
| `callback_log` | Rule 3: every callback logged with a reason. Today a bad-signature callback has no row to go in |
| `ad_revenue_daily` | The 40% guardrail and "payout coverage": nothing stores ad revenue |
| `staff_users` | Admin roles and 2FA in the spec have no table |
| `daily_challenges`, `challenge_progress` | Challenges are in the PRD and earn RP, but have no table, endpoint or rules |
| `leaderboard_entries` or a defined derived query | Prize results must be "reproducible from stored scores" (PRD); Redis can't be that source |
| `device_push_tokens` | "Winners are notified", if push is chosen (C8) |

### Remote-config gaps (Rule 6)

Missing from the config list: XP and RP per round, streak and challenge rewards, level curve, referral bonus, interstitial and banner caps outside calm mode, the identity-check amount (`BVN/NIN` hook), fair-play thresholds (150 ms, 2 s tolerance), boost durations, and offline seed limit (20).

Scoring constants in `puzzle-spec.md` are game rules shared with the client. Decide whether they are versioned with the generator (recommended, part of A5) or exempt from Rule 6.

## 3. Request flows

These reflect the proposed fixes above.

### Play a round

1. App calls `POST /v1/rounds/start`. API reads the skill rating, picks the level, stores a single-use seed with `issued_at` and `generator_version`, and returns them.
2. App generates items from the seed locally and records each answer with monotonic timestamps.
3. App calls `POST /v1/rounds/submit`.
4. API checks the seed is issued to this user and unused; server-observed elapsed time is plausible; timing rules pass.
5. API regenerates items with the recorded generator version, replays the moves and computes the score. The client score is ignored.
6. In one transaction: mark the seed used, save the round, write XP and capped RP ledger rows (`ref_id` = round id), update the rating.
7. Rejected rounds earn nothing and are logged.

Offline: the app takes up to 20 seeds in advance and submits in order on reconnect. The same checks run, with credits only after verification. Offline rounds should not count for prizes (A7).

### Watch a rewarded ad

1. App shows the reward and a No option.
2. App calls `POST /v1/ads/reward-token`. API checks the daily cap and returns a signed, single-use token bound to user, device and reward.
3. App shows the ad through `AdProvider`, passing the token as custom data.
4. Network calls `/v1/callbacks/ads/{network}`.
5. API writes `callback_log`, verifies signature, token, user and non-use.
6. API grants a `boosts` or `user_cosmetics` row. **No ledger row is ever written.**

### Request a withdrawal

1. App calls `POST /v1/withdrawals` with an idempotency key. A repeat returns the original result.
2. In one transaction with a per-user lock: check adult, `status`, minimum, available balance, verified destination, and risk flags; lock the rate and kobo amount; generate `payout_reference`; write the debit (A2) and the `withdrawals` row.
3. Hold 72 hours if it's the first withdrawal; reviewer or rules approve.
4. `send-payouts` claims the row with `FOR UPDATE SKIP LOCKED` and calls `PayoutProvider` with `payout_reference`.
5. A timeout is resolved by querying the provider, or retrying with the same reference. Never with a new one.
6. The callback marks it `paid`, or `failed` plus a reversal row returning the RP. Each step goes to `audit_log`.

## 4. Top five security and fraud risks

| # | Risk | How the design handles it | Remaining gap |
| --- | --- | --- | --- |
| 1 | **Scripted play.** The app can compute every answer from the seed, so a bot can submit perfect rounds with human-looking timings | Server replay, single-use seeds, timing checks, risk flags, review windows, Play Integrity | Replay proves a round is valid, not that a human played. A4 and A7: treat prize-eligible play more strictly. Optional later: reveal items one at a time from the server for prize modes |
| 2 | **Account and device farms** claiming caps and prizes | OTP, one account per device and destination, Play Integrity, 24 h and 72 h holds, 300 RP cap | Recycled SIMs (C9); shared airtime numbers can trigger false flags (C4) |
| 3 | **Forged or replayed callbacks** | Signature checks, single-use tokens, unique `provider_txn_id`, unique ledger refs | `callback_log` is missing (table above) |
| 4 | **Double payment and balance races** | Idempotency keys, same-reference retries, reversals, append-only ledger | A1, A2, B7; balance checks need a per-user lock |
| 5 | **Ad rewards leaking into cash value**, risking the ad account and Rule 1 | Boosts-only rule, no ledger link, test proving it | A3: the leak is indirect, through score |

Next in line: staff misuse. Roles, 2FA and audit are planned; add a second approver for large manual adjustments.

## 5. Folder structure

Keep the `CLAUDE.md` layout. Proposed additions are marked `+`.

```
/app
  /lib/features        one folder per feature (home exists)
  /lib/core            networking, config, theme, analytics
  /lib/core/platform   app_platform.dart; /android holds phone-only plugins
+ /lib/core/puzzles    Dart generators and scoring
/server
  /src/modules         ledger, ads, prizes, offerwall, payouts, puzzles, risk, auth (health exists)
  /src/providers       ad, offerwall, payout, sms
+ /src/workers         one file per scheduled job
  /migrations          SQL migrations
+ /shared/puzzle-vectors   seed → expected item and score, read by both test suites
/admin                 web console (placeholder)
/docs
```

## Conflicts and gaps in the docs

### Design-level, need a decision

| ID | Issue | Recommendation |
| --- | --- | --- |
| A3 | +10 seconds and hints come from ad videos. They can raise score, and score earns RP and prize rank. That's an indirect path from ad view to cash value, and it sits badly with Rule 1 and Skill only (Rule 7). A streak save has the same problem if streaks pay RP | Boosted rounds earn XP only and never enter prize rankings or RP. Confirm with the lawyer and in the ad network's written policy |
| A4 | Daily Puzzle: ranked by time and can carry prizes, but `GET /daily/today` hands over the seed before any clock starts, and all timing is from the client. One worldwide seed also lets answers spread | Add `POST /v1/daily/start` that records the attempt and returns the seed, so one attempt really starts there. Use server elapsed time as an upper check. Define what happens on a crash mid-attempt |
| A5 | Generators are shared code, and offline rounds can be old. Any generator change makes an older round re-score differently, and "same puzzle for everyone" can break across versions | Version the generator; keep old versions on the server; define when old versions expire |
| A6 | Build plan M1 is done when "you can sign up on a real phone", but the owner's phone connects only by installed APK, and `/health` staging is deferred to a "DevOps phase" that isn't in the roadmap | Pick one before M1: temporary tunnel to local API, WSL mirrored networking on the same Wi-Fi, or early staging. Add the DevOps phase to the roadmap |
| A7 | Docs don't say if offline rounds count toward prize pools. Offline seeds can be practised repeatedly before submitting | Exclude offline rounds from prizes |

### Conflicts between documents

| ID | Where | Conflict | Recommendation |
| --- | --- | --- | --- |
| C1 | `CLAUDE.md` Git workflow vs owner's M0 instruction | The file says commit to `main`; M0 was run on a branch | Say whether branches are the norm from M1 on |
| C2 | `CLAUDE.md` "Approved decisions" vs `decisions.md` | CLAUDE lists as approved items still marked Changed or Proposed: E5, G1, G6, G8, S5. T5 (Flutterwave) is Proposed and a PRD open question | Update statuses, or note that CLAUDE reflects re-approval |
| C3 | CLAUDE vs PRD, T5, spec | CLAUDE's Nigeria payouts: "bank transfers and airtime". PRD and spec: also mobile money. T5 suggests OPay/PalmPay are bank transfers in Nigeria | Decide if `mobile_money` is a separate method in Nigeria |
| C4 | S2 vs airtime | "Name match for every withdrawal" can't apply to an airtime number; `details_hash` unique across users also flags shared family numbers | Define airtime checks: the verified signup phone only, for example |
| C5 | PRD ages | Target is adults; personas include 16–17; "9-year-old" appears in Quick Rounds; no minimum age exists for v1 | Lawyer to set a minimum signup age. Ensure under-18s get no RP rows at all |
| C6 | PRD "Optional" vs phases | Ad-free pass is v1 Optional in scope but P2 in requirements and off per S4. Referrals are similar | Align to "built off" or "not built" |
| C7 | PRD vs build plan and spec | Interstitial and banner ads are v1 in the PRD, but no milestone covers them and only a calm-mode cap is in config | Add to M4 or remove from v1 |
| C10 | Offerwall | "v1 if a network serves Nigeria" (PRD) vs "off for the pilot" (build plan) | Clarify: built after pilot, or built and off |
| C11 | Tap targets | CLAUDE ≥ 44 px, puzzle spec ≥ 56 px in play | Not contradictory: 56 in play, 44 elsewhere; say so once |

### Missing or undefined

| ID | Gap |
| --- | --- |
| C8 | Push notifications: spec says winners are notified, with no provider or decision |
| C9 | Phone recycling: a reassigned Nigerian number would inherit an account and its wallet |
| C12 | Account deletion is on screen 20, but there is no endpoint or rule for how it works alongside an append-only ledger and data protection law |
| C13 | Daily challenges: PRD and CLAUDE reward them, with no rules anywhere |
| C14 | Practice mode (calm mode): no API or data support, and no statement about whether it earns XP |
| C15 | No `TBD_SMS` placeholder, though an SMS provider is required by M1 |
| C16 | Which "day" caps use: UTC, or Lagos time |
| C17 | What happens when a verified offer callback lands after the 300 RP cap is hit: no credit, partial, or deferred. Cap must be decided in the ledger transaction; Redis is only a fast-path |
| C18 | How a Quick Round prize pool ranks players: best round, weekly sum, or average |
| C19 | XP amounts and the level curve |
| C20 | Under-18 turning 18: `is_adult` is set once, with no update job. Birth year alone can't say the exact date |
| C21 | Worker scheduling tool and migration tool; each will need dependency approval |
| C22 | Analytics provider and event store for the daily dashboard (M7) |
| C23 | Install size budget: the ad SDK, Firebase and Flutter engine must together fit 30 MB. Measure release app bundles from M4 on |
| C24 | USD to naira source for offerwall revenue and the guardrail; `rp_to_minor_unit_rate` should be an integer ratio, since a fractional kobo rate can't be an integer |

### Puzzle spec

| ID | Gap | Recommendation |
| --- | --- | --- |
| B9 | `hash(round_seed, i)` is unspecified, and 64-bit seeds exceed JavaScript's safe integers | Name the hash; send seeds as strings; use `BigInt` in TypeScript; put vectors in `/shared/puzzle-vectors` |
| B10 | Scoring uses fractions and rounds only the total. Dart and TypeScript must match exactly | Define integer maths from milliseconds, or exact operation order, covered by vectors |
| B11 | Number Balance: "exactly one combination" is unclear when 3 + 4 and 4 + 3 both balance | Define uniqueness as a set of tiles, or require positional order |
| B12 | The "fits in 60 s + 2 s" check doesn't mention Daily (no timer) or +10 s boosts | Exempt Daily; subtract a verified boost (A3) |
| B13 | Submission format lists one answer per item, but Number Balance and Rotate & Fit need several taps, including counted rotation taps | Define `moves` per item, per type |
| B14 | The dot mark in the share grid can't be carried by plain emoji | Use three distinct emoji shapes, or image only |

## Recommended next steps

1. Finish M0: build the APK, commit `app/` and CI, get CI green, then merge.
2. Decide A1 and A2 (they shape Prompt 2), A6 (it blocks M1) and C1.
3. Bring A3, C4 and C5 to the lawyer along with the existing list.
4. Update `technical-spec.md`, `puzzle-spec.md` and `build-plan.md` once decisions are made.

## Decisions and follow-up (2026-11-09)

The owner accepted A1, A2, A3, A4, A5 and A7, and decided A6 (Cloudflare Quick Tunnel for development), C1 (one branch per milestone), C3, C4, C5, C9, C12, C15 and C16. These are now in `CLAUDE.md`, `technical-spec.md`, `puzzle-spec.md` and `decisions.md`.

Everything below is still open. Raise each with the owner at its milestone; don't decide it alone.

| Milestone | Items |
| --- | --- |
| Start of M1 | Propose updating `gh` from GitHub's official package; show the `cloudflared` install command |
| M1 (done) | B1, C2, C20, C21 (migration tool: `node-pg-migrate`), M-1, M-4, remote-config gaps |
| M2 (done) | B3, B4, B5, B9, B10, B11, B12, B13, C19, M-8; old generator versions: offline seeds expire after 14 days, and a generator is kept 44 days after its last seed (A5) |
| M3 (done) | B2, B14, C13, leaderboard source; a crash resumes the attempt with the clock still running (A4) |
| M4 (done on branch m4) | B6 (`reward_type`, `reward_id`; cosmetics off, G28), C7 (interstitials, no banners, G26), C23 (release sizes measured per chip type, see `build-plan.md`), `callback_log` (append-only, every AdMob callback), C21 (`pg-boss`, installed in M5, G27) |
| M5 (on branch m5) | B7, B8, C8 (no push, G31), C17 (decide later, T14), C18 (best round, G30), C24 (exchange rate entered with each day's ad income), `staff_users`, `ad_revenue_daily`; account deletion (C12, S11) |
| M7 part 1 (done) | C11 (56 px in play, 44 px elsewhere, checked by test), C14 (Practice), C22 (own events table) |
| Before the pilot | C6, C10, M-2, M-5, M-6 |

