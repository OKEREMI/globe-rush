# Analytics event plan (v1)

Prompt 20. How Globe Rush measures retention, ad income, payouts and referrals.

## Rules

1. **First-party only.** Events go to our own server (`POST /v1/events`) and nowhere else. The app has no analytics or tracking SDK, and none may be added without a decision. The one outside service is **Firebase Crashlytics, for crash reports only** (owner-approved in M8): Google Analytics and the advertising id are off in the manifest, reports carry no player id, and collection is on only while a signed-in player (who accepted the Privacy Policy) is present. A test allows only `firebase_core` and `firebase_crashlytics`.
2. **No personal data in events.** An event is a name from a fixed list, a time and two optional properties: `type`, a short code that must start with a letter and contain no spaces or `@`, and `value`, a whole number. The server refuses anything else, so a phone number, name or email can't be sent.
3. **Consent.** Events are stored only for players who accepted the Privacy Policy at sign-up (`user_consents`, document `privacy`). Others are accepted and dropped.
4. **Money never comes from the app.** Ad rewards, Reward Points, prizes, payouts and ad income are read only from server records: verified ad callbacks, the ledger, withdrawals and the ad income staff enter. A test refuses money-sounding event names from the app.
5. **Days** are the country's local days (Africa/Lagos for Nigeria).

## Events the app sends

All are client events, sent in batches of up to 50 when online. A batch the server refuses as invalid is dropped, so it never blocks later events.

| Event | `type` | `value` | Feeds |
| --- | --- | --- | --- |
| `app_open` | — | — | Active players, retention |
| `round_finish` | puzzle type | — | Activity (rounds themselves are counted from server records) |
| `daily_finish` | — | correct answers | Daily Puzzle engagement |
| `share` | — | — | Sharing |
| `tutorial_finish` | — | — | Onboarding funnel |
| `practice_start` | — | — | Calm mode use |
| `ad_offer_shown` | reward | — | Ad funnel (offers seen) |
| `ad_started` | reward | — | Ad funnel (started) |
| `ad_completed` | reward | — | Ad funnel (finished on the phone; rewards come only from the server callback) |
| `boost_granted` | reward | — | Ad funnel |
| `boost_used` | boost | — | Boost use |
| `interstitial_shown` | — | — | Ad load per player |
| `game_over` | puzzle type | — | Difficulty |
| `continue_used` | puzzle type | — | Continues after Game Over |
| `frame_stats` | `screen:stat` | milliseconds | Performance on 2 GB phones |
| `invite_offered` | moment | — | Referral funnel |
| `invite_shared` | — | — | Referral funnel |

## Server records used for metrics

| Record | Table | Feeds |
| --- | --- | --- |
| Verified round | `rounds` (status `verified`) | Active players, rounds |
| Verified rewarded video | `ad_views` (status `verified`) | Rewarded videos per active player |
| RP earned | `ledger_entries` (RP, positive; round, streak, challenge, prize, sponsor video, offer, referral) | RP earned |
| Paid withdrawal | `withdrawals` (status `paid`) | Payouts, payout ratio |
| Ad income | `ad_revenue_daily` (entered by staff from AdMob) | Ad income per active player, payout ratio |
| Sponsor money | `sponsor_payments` | Shown separately; never in the payout ratio |
| Referral | `referrals` | Referral quality |
| Sign-up | `users.created_at` | New players, cohorts |

## Metrics (console: Metrics page, `GET /admin/metrics`)

| Metric | How it is worked out |
| --- | --- |
| Active players (a day) | Players with an app event received that day **or** a verified round that day |
| D1 / D7 / D30 retention | Of players who signed up on a day, the share active exactly 1, 7 or 30 days later. Day 30 shows once 30 days have passed |
| D30 retention, never withdrew | The same for players who have never asked for a withdrawal (as of today) |
| Ad income per active player | Ad income ÷ active players, per day and over the period |
| Payout ratio | Payouts paid ÷ ad income over the period. Target 40% or less (the approval guardrail uses the same figures per month). Sponsor money is kept separate |
| Referral quality | Of invited players who joined, the share who qualified (verified phone, played on 3 days) and the share blocked |
| Ad-free pass conversion | Not in v1: the pass is a later phase (flag `ad_free_pass`) |

The SQL is in `server/src/modules/metrics/metrics.service.ts` (tested in `metrics.test.ts`). The older `metrics_retention` view (UTC days, app events only) stays for reference; the Metrics page uses Lagos days and also counts verified rounds.
