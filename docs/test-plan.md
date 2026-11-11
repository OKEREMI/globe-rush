# Globe Rush v1 test plan (closed pilot)

Prompt 21. Every case has a priority, the steps, the expected result and where it is checked: **Auto** means an automated test (file named, runs on every commit), **TW n** means step n of the pre-pilot test week in `build-plan.md` (real phones, the console, the Flutterwave sandbox). The pilot starts only when every P0 and P1 case passes.

- **P0**: money, safety or the law; a failure stops the pilot.
- **P1**: a player would be stuck or misled; fix before the pilot.
- **P2**: polish; fix when found, may ship with a note.

## 1. Puzzle scoring and server verification

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 1.1 | P0 | Play a Quick Round of each type; compare app score with the server's | Same score every time; the server's score is the one kept | Auto: `rounds.test.ts`, `vectors.test.ts`, `rounds_engine_test.dart`; TW 26 |
| 1.2 | P0 | Send a round with moves that don't fit the seed, or a used seed with other moves | Rejected; nothing credited | Auto: `rounds.test.ts` |
| 1.3 | P0 | Resend the same round, and send it twice at once | One result, credited once | Auto: `rounds.test.ts` (concurrent uploads) |
| 1.4 | P1 | Daily Puzzle: start, play, try a second attempt | Seed only after `/v1/daily/start`; second attempt refused | Auto: `daily.test.ts`; TW (M3 record) |
| 1.5 | P1 | Old generator version | Older rounds still verify; app below `min_generator_version` shows "Update on Google Play" | Auto: `generators.test.ts`, `m8_test.dart` |

## 2. Ledger correctness

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 2.1 | P0 | Credit the same `ref_id` twice | One row; the second is a duplicate | Auto: `ledger.service.test.ts` |
| 2.2 | P0 | Earn past 300 RP in a Lagos day | Paid up to the cap; prizes don't count toward it | Auto: `ledger.service.test.ts`; TW 31 |
| 2.3 | P0 | Correct a credit | A reversal row; the first row never changes (UPDATE/DELETE refused) | Auto: `ledger.guards.test.ts` |
| 2.4 | P0 | Pending vs available | From `available_at`: 24 hours, first withdrawal 72 hours | Auto: `ledger.service.test.ts`, `payouts.test.ts`; TW 4 |
| 2.5 | P0 | Watch a rewarded ad, use a boost, save a streak | No RP row ever points at an ad view; boosted rounds earn XP only and never rank; a saved streak pays no streak RP | Auto: `ads.guard.test.ts`, `boosts-lives.test.ts`, `ads.test.ts` |
| 2.6 | P0 | Under-18 (setting off) | No RP row can be written | Auto: `auth.routes.test.ts` |

## 3. Ad callbacks

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 3.1 | P0 | Valid signed AdMob callback | Boost granted once; logged as accepted | Auto: `ads.test.ts`; TW (M4 record) |
| 3.2 | P0 | Replayed callback, bad signature, unknown key, expired token, other player's token | Refused and logged with a reason; nothing granted | Auto: `ads.test.ts` |
| 3.3 | P1 | 11th rewarded video in a day | Refused; the offer is hidden | Auto: `ads.test.ts` |
| 3.4 | P1 | Callback log | Append-only, even for the owner | Auto: `ads.test.ts` |

## 4. Sponsored videos flag off

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 4.1 | P0 | With `sponsored_videos` off, call the sponsored video endpoints | Not available; no RP | Auto: `sponsors.test.ts` |
| 4.2 | P0 | Production config | Flag off until the lawyer approves (E8) | Pilot checklist |

## 5. Withdrawals (each method)

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 5.1 | P0 | Airtime through the Flutterwave sandbox | Requested → in review → approved → paid; only to the sign-up phone | Auto: `payouts.test.ts`; TW 5 |
| 5.2 | P0 | Bank transfer through the sandbox | Name check; requested → paid | Auto: `payouts.test.ts`; TW 6–7 |
| 5.3 | P0 | Failed transfer | Points returned by a reversal; Home notice | Auto: `payouts.test.ts`; TW 8 |
| 5.4 | P0 | Provider timeout, then retry | Same payout reference; never paid twice | Auto: `payouts.test.ts` |
| 5.5 | P0 | Retry from the app after a timeout | Same idempotency key | Auto: `m5_test.dart` |
| 5.6 | P0 | Over 40% of the month's ad income | Approval held | Auto: `payouts.test.ts`; TW 5 |
| 5.7 | P0 | Webhook with a wrong secret hash | Rejected and logged | Auto: `payouts.test.ts`; TW 9 |
| 5.8 | P1 | At or above `identity_check_min_kobo` | Verify identity opens ("not ready yet" until S2) | Auto: `identity.test.ts`, `m7b_test.dart`; TW 29 |

## 6. Offline sync

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 6.1 | P0 | Play offline, reconnect | Rounds sync once; XP shows at once; RP only after the server checks | Auto: `round_sync_test.dart`; TW (M2 record) |
| 6.2 | P1 | 20 cached rounds used up | "Connect to get more rounds" | Auto: `rounds_flow_test.dart` |
| 6.3 | P1 | Offline wallet and leaderboards | Last copy marked "Saved"/"Last updated"; Withdraw off | Auto: `m7b_test.dart`; TW 30–33 |
| 6.4 | P0 | Offline rounds and prizes | Never count for prize rankings | Auto: `prizes.test.ts` |

## 7. Age (adults only in v1)

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 7.1 | P0 | Sign up and answer an age under 18 | "Globe Rush is for adults 18+ for now"; account closed, phone number cleared, sessions ended | Auto: `auth.routes.test.ts`, `home_screen_test.dart`; TW 39 |
| 7.2 | P0 | Same closed account, old access token | Refused | Auto: `auth.routes.test.ts` |
| 7.3 | P1 | `min_age` lowered in a test config | XP-only under-18 play works, no wallet, no RP | Auto: `auth.routes.test.ts`, `m7b_test.dart` |

## 8. Fair play

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 8.1 | P0 | The six sample cheats (scripted taps, device farm, shared payout account, sign-up burst, replayed ads, impossible streak) | Flagged or refused; nobody banned automatically | Auto: `risk.test.ts`, `play-checks.test.ts`, `account-checks.test.ts`, `auth.routes.test.ts` |
| 8.2 | P0 | Network signals alone (carrier NAT) | Never hold or pause | Auto: `risk.test.ts` |
| 8.3 | P1 | Paused player | Plays on; RP withheld; calm note | Auto: `risk.test.ts`, `m6_test.dart`; TW 19–20 |
| 8.4 | P1 | Rate limits | "Please wait a moment" | Auto: `rate-limit.test.ts`; TW 21 |

## 9. Login codes

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 9.1 | P0 | Code by WhatsApp; WhatsApp refused or slow | Arrives on WhatsApp, else by SMS | Auto: `infobip.provider.test.ts`; TW 40 |
| 9.2 | P0 | Wrong, expired or reused code; too many requests | Refused with a plain message | Auto: `auth.routes.test.ts` |
| 9.3 | P0 | Logs | No phone number, code or key in the server log with Infobip on | Auto: `infobip.provider.test.ts`; TW 40 |

## 10. Comfort and accessibility

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 10.1 | P1 | Large text on every screen | Nothing cut off | Auto: goldens (`*_large.png`), `a11y_l10n_test.dart`; TW 12, 36 |
| 10.2 | P1 | Calm mode | No timer pressure in Practice, softer effects, fewer interstitials | Auto: `m7a_test.dart`; TW (M7a record) |
| 10.3 | P1 | TalkBack | Every button can be pressed; puzzle answers are labelled | Auto: `a11y_l10n_test.dart`; TW 35 |
| 10.4 | P2 | Contrast and colour-blind safety | 4.5:1 text; puzzles never need colour | Auto: `a11y_l10n_test.dart` |

## 11. Low-end phones and networks

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 11.1 | P0 | 2 GB RAM phone, profile build, a week of play | Smooth 60-second rounds (frame stats), no crashes | TW 26; Crashlytics shows no crash |
| 11.2 | P1 | Slow 3G (Android developer options or a weak signal) | Sign-in, rounds and sync work; clear messages on timeouts | TW 41 |
| 11.3 | P1 | Ads preload | Only on Wi-Fi | Auto: `m4_test.dart` |

## 12. Install and release

| # | Pri | Steps | Expected | Where |
| --- | --- | --- | --- | --- |
| 12.1 | P0 | Release APKs split per chip | Each under 30 MB | `build-plan.md` install size table; TW 42 |
| 12.2 | P0 | Closed-testing build on Google Play | Approved; Data safety and content rating accepted; target audience 18+ | TW 43–44 |
| 12.3 | P1 | A crash on the test phone | Appears in Crashlytics with no name or phone number | TW 45 |
| 12.4 | P0 | Account deletion in the app | Works (Google Play requires it) | Auto: `account.test.ts`; TW 11 |
