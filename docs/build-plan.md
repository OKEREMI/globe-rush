# Globe Rush — Build Plan (v1)

Build v1 in 9 milestones across 4 phases, then run a 4-week closed pilot. Two gates stop real money from moving until vendors are chosen and a lawyer has signed off.

## Roadmap

Phase 1 needs no vendor answers, so building can start today while the outreach emails are out.

| Phase | Milestones | What | Gate after it |
| --- | --- | --- | --- |
| 1 · Build the core | M0–M3 | Setup, sign-up, ledger, 3 puzzles, Daily Puzzle | **Gate 1:** ad network and payout provider confirmed |
| 2 · Earning & money | M4–M6 (sandbox only) | Boosts, prize pools, wallet, payouts, fair-play checks | — |
| 3 · Polish & ready | M7–M8 | All 21 screens, analytics, QA, Play Store listing | **Gate 2:** lawyer sign-off, terms live, sponsor funded |
| DevOps phase | After M8 | Real staging, CI/CD, monitoring | — |
| 4 · Closed pilot | 4 weeks, ~300 players | Real payouts start; public launch only if pass bars are met | — |

Phase 2 uses test ads and the Flutterwave sandbox; real money only flows in the pilot, after Gate 2.

## Milestones

Finish each milestone's "done when" checks before starting the next. Prompt numbers refer to `docs/prompt-pack.md`; specs are `technical-spec.md`, `puzzle-spec.md` and `screen-flow-map.md`.

| # | Milestone | What gets built | Prompts | Done when |
| --- | --- | --- | --- | --- |
| M0 | Project setup | Repo with `/app`, `/server`, `/admin`, `/docs`; CLAUDE.md; CI running tests | 1 | Empty app runs on a phone; CI is green; local API answers `/health`. Staging server and staging `/health` are deferred to the DevOps phase. |
| M1 | Backbone | Phone + OTP signup, age gate, sessions, country config, append-only ledger | 2, 5, 13 | You can sign up on a real phone; config loads; ledger tests (double credit, cap, reversal) pass |
| M2 | Game core | Shared random generator with test vectors; 3 puzzle generators (What Comes Next, Number Balance, Rotate & Fit); Quick Round engine; server score check; adaptive difficulty; offline play | 6, 7, 8, 11 | 60-second rounds play smoothly on a 2 GB phone; server and app scores always match; offline rounds sync correctly |
| M3 | Daily & ranks | Daily Puzzle (15 items), share grid, leaderboards, streaks | 9, 10 | Two phones get the same daily puzzle; second attempt blocked; share grid reveals no answers |
| M4 | Boosts | Rewarded network video with server verification, boost and cosmetic rewards, daily limit; ads preload on Wi-Fi only; direct sponsored videos built behind a flag that stays off | 3, 3d, 3e | Test ads grant boosts only after the server callback; the "no ad view earns points" test passes |
| M5 | Money | Prize pools, wallet, payout accounts, withdrawals through Flutterwave sandbox, admin console, referrals with the invite pop-up (moved from P1) | 3b, 4, 14, 15 | A test prize pool settles correctly; a sandbox withdrawal goes requested → paid; a failed one returns the points; every step is in the audit log |
| M6 | Fair play & safety | Risk scoring, fair-play checks, device limits, rate limits | 12 | Sample cheats (scripted taps, device farm, shared payout account) are rejected or flagged |
| M7 | Polish | All 21 screens and their states, full Home from Main.png, bottom nav, a way back to Home from every screen, a profile button in the top corner, Profile & settings (screen 20) with sign out, large text and calm mode, design system applied, messages localized, analytics events | 16, 17, 20 | Every screen in the Screen & Flow Map exists with loading, error and offline states; events reach the dashboard |
| M8 | Pilot ready | Test plan run, economics simulator, Play Store closed-testing listing, in-app FAQ | 21, 22, 23, 24 | Test plan passes; app under 30 MB; closed-testing build approved by Google Play |

Offerwall (prompt 3c), direct sponsored videos and referrals stay off for the pilot. Live Arena, Family Room, country leaderboards, squads, seasons and kids mode come after the pilot, once there are a few thousand daily players. These are switched on afterwards if the vendor answers allow.

### M4 notes

- Music must pause while a video ad plays and resume after it ends.
- Lives in Quick Rounds with a Game Over continue (decisions G23, G24).
- In the M4 phone test, also check that the Music switch saves to the server (not confirmed in the M7a sound test).

### M5 and M7 part 2 notes

- The wallet must clearly show today's RP against the 300 limit, the naira value, the next payout date, sponsor prize pools with their amounts, and payout history.
- Referrals (prompt 15) move into M5: invite pop-up from `Referral.png`, Play Install Referrer link plus a sign-up code field, qualification and caps from decision E10, behind the `referrals` flag.
- Bank list (M5): every bank Flutterwave supports for Nigeria, cached on the server for 24 hours (the last good copy is kept if Flutterwave is down). Names tidied for players; OPay, PalmPay, Moniepoint, Kuda, GTBank, Access Bank, Zenith Bank, First Bank and UBA first, then A–Z with search. Old wallet codes of big banks and test entries are hidden; when two codes share a name, the 6-digit code is kept. Bank logos sit behind the `bank_logos` flag (off until the lawyer answers question 19); until then each bank shows a coloured circle with its initials. No logo files are bundled yet (see `app/assets/banks/README.md`).
- [ ] **Later: real Flutterwave sandbox check.** The M5 phone test ran on the mock payout provider because `FLW_SECRET_KEY` held the public key (`FLWPUBK…`). Once the owner puts the test secret key (`FLWSECK_TEST-…`) in `server/.env`: restart without the mock, set the webhook URL (`<tunnel>/v1/callbacks/payouts/flutterwave`) and secret hash in the Flutterwave dashboard, then check that the bank list loads (OPay, PalmPay and the other pinned banks first), a real test account resolves its name, a bank whose name appears twice in Flutterwave's list works with the 6-digit code we keep, one airtime and one bank withdrawal go requested → paid, a failed transfer returns the points, the webhook is logged (accepted and rejected) and every step is in the audit log.

### M8 (pilot ready)

Built on branch m8: adults only (18+) through `min_age` (decision S1); the Play Store link on the update screen (`url_launcher`); Infobip login codes, WhatsApp first then SMS (T7); Firebase Crashlytics for crash reports only (T19); the release upload key with Play App Signing (T20); the rest of the FAQ and the pilot invite (`docs/pilot-invite.md`, prompt 24); the test plan (`docs/test-plan.md`, prompt 21); the economics simulator (`docs/economics-simulator.xlsx`, prompt 22); the Play listing and forms (`docs/play-listing.md`, prompt 23). Phone and Play checks are test week steps 39–46. "Done when" (test plan passes, under 30 MB, closed testing approved) completes in the test week.

### M7 part 2

Built on branch m7b: Help & FAQ (screen 21) with the support contact from config; Privacy and data; Verify identity (screen 18) behind `IdentityProvider` ("not available" until S2 is decided, decision S18); a states pass against the screen-flow map (wallet and leaderboards offline from a saved copy, wallet empty, daily limit reached, prizes not started, banned message with the support email, Home offline); a localization and accessibility pass (screen-reader taps on 15 buttons, labelled puzzle options, a test for hard-coded text, 44 px targets, contrast and colour-blind checks); first-party analytics with the console Metrics page (decision T17, `docs/analytics-plan.md`); honest Profile placeholders (decision G32). Help and Privacy wording is a draft for the lawyer (outreach pack question 20). Phone and console checks are in the pre-pilot test week (steps 27–37).

- ~~Real game sounds: our own short tones for correct, wrong, round end and button taps, played through the media volume, respecting the Sound setting and calm mode. Must work even when Android touch sounds are off.~~ Moved into M7 part 1 (branch m7a) at the owner's request: sound effects, looped music, separate Sound effects and Music switches. See `docs/design/sounds.md`.

## DevOps phase (AWS)

On branch `devops`: one server in AWS Stockholm (eu-north-1, the only Region this free-plan account may use) behind Cloudflare (`docs/devops/architecture.md`), Docker images for the API and PostgreSQL 17 with pgBackRest, continuous WAL archiving plus daily encrypted dumps with a tested restore (`docs/devops/recovery.md`), deploy and rollback through GitHub Actions and SSM (`docs/devops/runbook.md`), the session check on every request (S19), the cost estimate (`docs/devops/costs.md`), AWS access and free-plan limits (`docs/devops/aws-access.md`, `docs/devops/free-plan.md`) and Cloudflare Access for the console (`docs/devops/cloudflare.md`). Creating anything on AWS waits for the owner's D0 setup and approval.

## Before you start

Set these up yourself; Claude Code can write the code but cannot open accounts. Items marked "before M4" or "before M5" can wait until then.

**Tools**

- [ ] A computer with Claude Code, Git, Flutter SDK, Node.js (LTS) and the Android command-line tools installed (see `setup-guide.md`)
- [ ] A low-end Android test phone (2 GB RAM, Android 7.0+) and one newer phone
- [ ] A GitHub (or similar) account for the code

**Accounts**

- [ ] Google Play Console developer account
- [ ] Hosting account for the API and database (staging and production)
- [ ] SMS provider for OTP codes
- [ ] Crash reporting (e.g. Firebase Crashlytics)
- [ ] Ad network account — before M4 (after Gate 1)
- [ ] Flutterwave business account with sandbox keys — before M5
- [ ] Play Integrity — before the pilot: the app in Play Console, a Google Cloud project with the Play Integrity API switched on and linked to it. Then add Google's library to the app and switch on the real verdict (M6 built the check behind our own interface; in dev it reports "not available")
- [ ] Registered company and business bank account — before real payouts

## Running a milestone with Claude Code

Work in small loops: one milestone, one session or a few, reviewed before moving on.

1. Open the project folder in Claude Code. It reads CLAUDE.md automatically.
2. Say which milestone you're on and point it to the spec sections, e.g. "We're on M2. Read docs/puzzle-spec.md and build the shared random generator with test vectors first."
3. Paste the milestone's prompts from the Prompt Pack one at a time.
4. Ask it to state a plan and the files it will touch before it writes code.
5. Run the app on the low-end phone and run the tests after each prompt.
6. Check the milestone's "done when" items yourself, then commit with a clear message.
7. If a decision is missing, Claude Code uses the `TBD_` placeholders from CLAUDE.md. Fill them in once vendors and the lawyer answer.

Tip: start a fresh session for each milestone so earlier conversation doesn't crowd out the specs.

## Install size (C23)

Release APKs, split per chip type (`flutter build apk --release --split-per-abi --target-platform android-arm,android-arm64`). The limit is 30 MB. Measure again whenever a large dependency is added.

**Before handing out any release APK, open it once on an emulator or phone:** `app/tool/release_smoke.sh <apk>` installs it, opens it and fails if it crashes or stops within 25 seconds (CI's `release-smoke` job does this for every push). Release builds shrink code with R8, so they can crash where debug and profile builds don't: on 12 Nov 2026 the staging APK crashed at launch because R8 removed a constructor WorkManager's database needs (fixed by the keep rule in `app/android/app/proguard-rules.pro`). Staging APKs are built with `--dart-define=API_BASE_URL=https://playgloberush.duckdns.org --dart-define-from-file=config/ads.json`.

| When | Commit | arm64-v8a | armeabi-v7a |
| --- | --- | --- | --- |
| M4, before the ads SDK | `5ee4f06` | 20.0 MB (20,014,829 bytes) | 17.6 MB (17,581,637 bytes) |
| M4, with `google_mobile_ads` 9.2.0 and `connectivity_plus` 7.3.2 | `08d8ed6` | 22.6 MB (22,646,904 bytes) | 20.2 MB (20,213,716 bytes) |
| M8, with `url_launcher` 6.3.3, `firebase_core` 5.1.0 and `firebase_crashlytics` 6.0.1, signed with the upload key | m8 (release step) | 23.4 MB (23,390,842 bytes) | 21.0 MB (21,023,194 bytes) |

The ads SDK adds about 2.6 MB per chip type. Play delivers only the phone's own chip type, so a phone downloads one of these.

## Device test record

| Milestone | Date | Device | Build | Result |
| --- | --- | --- | --- | --- |
| M2 | 2026-11-09 | Android phone styled like an iPhone. RAM reported 12 GB, likely inaccurate; it also reports a fake Android version | Profile APK through a temporary tunnel | Passed: rounds smooth, wrong-answer pause works, XP shows on Result, Rotate & Fit turning felt fine. Offline sync not confirmed on this first run: the phone showed the round as saved, but the server received no upload |
| M2 retest | 2026-11-09 | Same phone | Profile APK with sync indicator, through a temporary tunnel | Passed: offline round saved, Home showed "1 round waiting to sync", then "Synced" after reconnecting. Database shows 6 verified offline rounds, including rounds saved before the app update |
| M3 | 2026-11-09 | Same phone | Profile APK through a temporary tunnel | Passed on the phone (reported by the owner): Home, Daily Puzzle, crash-resume, share, leaderboards and Quick Round weekly rank. Two-device check skipped by owner decision; automated tests cover two players getting the same puzzle |
| M7a | 2026-11-09 | Same phone | Profile APK through a temporary tunnel | Passed on the phone (reported by the owner): four tabs and back-to-Home, avatar opens Profile, large text and calm mode, Practice, tutorial and Replay tutorial, Wallet shows real RP, offline states, sign out with a round waiting. Sound: no sound heard; likely Android's touch-sound setting or this phone (the built-in system click stayed silent even after checking settings), so our own game sounds were added. First database check failed (name not saved, session not revoked: the sign-out was done offline), so it was retested online: an 11-digit number as a name was refused twice, "Ada Test" saved, online sign-out revoked the session on the server. Practice sent nothing (no rounds stored) |
| M7a sounds | 2026-11-09 | Same phone | Profile APK with game sounds, through a temporary tunnel | Passed (reported by the owner), with Android touch sounds off: tap, correct, wrong, round end, level up, home and round music, Sound effects and Music switches, calm mode, pause in background and during a call. Server received the sign-up and two Quick Rounds; no switch changes reached the server during this test, so check that the Music switch saves to the server in the next phone test. After the test, all volumes were lowered 20% (effects 64%, music 20%) and the wrong-answer sound was made easier to hear (E5 to C5); these changes get checked on the phone in the next milestone's test |
| M4 | 2026-11-10 | Same phone | Profile APK with Google test ads, simulated signed AdMob callbacks, through a temporary tunnel | Passed after fixes (reported by the owner, checked in the database): hearts and Game Over with the puzzle hidden; +2 lives continue (two rounds continued, each video verified by a signed callback; ranked_score 169 of 476 and 0 of 1,427); No thanks; +10 s (timer 1:10) and hint; interstitial after the 3rd plain round and never right after a video; streak save (yesterday saved, streak kept at 5, no points); Music switch saves to the server (left over from M7a); 7 callbacks, all accepted; no RP on any ad-assisted round. Found and fixed during the test: (1) a combo built after a continue completed a daily challenge that paid 5 RP (Rule 1 leak, test data only; challenges now see only moves that can earn RP); (2) streak save failed because an unfinished video and an abandoned Game Over offer filled the 2-open-offer limit (offers are now reused, continue offers don't count and expire with their round); (3) sound effects played late because every tap built a new player (now preloaded low-latency players); (4) lag from duplicate reloads and the sound bug. Recheck: streak save, instant sounds and smoother feel all confirmed. Frame times on Home (2,394 frames): 3% over the 16.7 ms budget, 90th percentile 0.8 ms to build and 11.8 ms to draw, worst 155 ms |
| M5 | 2026-11-10 to 2026-11-11 | Same phone, and the admin console in a desktop browser | Profile APK and console through a temporary tunnel, mock payout provider, test rates in the dev database only | **Partly tested; merged at the owner's request with the rest NOT TESTED.** Tested and checked in the database: Wallet (3,000 test RP, naira value, Withdraw, today's RP, activity); airtime withdrawal of 400 RP held at the 40% limit, then approved and paid after ad income was entered, shown as paid on Wallet and Home; bank name check refused a wrong name; console sign-in with authenticator code, approve and hold, ad income entry, staff create and disable, config, payout provider and audit log pages; the forced password change after a temporary password (it needed Ctrl+Shift+R because the browser kept the old console files; cache-busting added). **NOT TESTED** on a phone or in the console: failed bank withdrawal and points returned; prize pool settle and the win notice; Players page (search, notes, freeze); adjustments; ad income edit; exports; idle sign-out; the console at phone width; the bank picker at large text; the real Flutterwave sandbox check |
| M8 | 2026-11-11 | None | Not run | **Merged with the phone and Play checks moved to the pre-pilot test week** (steps 39–46), at the owner's request. Golden images reviewed (the 18+ age screen, the adults-only screen, the update screen, Help and Privacy); automated tests pass. **NOT TESTED** on a phone: everything in steps 39–46 |
| M7b | 2026-11-11 | None | Not run | **Merged with the phone and console checks moved to the pre-pilot test week** (steps 27–37), at the owner's request. Golden images reviewed for Help, Privacy, Verify identity, the new wallet and Home states and Profile, in normal and large text; automated tests pass. **NOT TESTED** on a phone or in the console: everything in steps 27–37 |
| M6 | 2026-11-11 | None | Not run | **Merged at the owner's request, NOT TESTED** on a phone or in the console (screenshots and golden images only briefly looked at). Automated tests pass, including the six sample cheats. **NOT TESTED:** the wallet on-hold note; withheld RP; Clear and Drop in the console; the Risk review page; the invite pop-up; the typed invite code; the invite progress screen; large text on these screens; the rate-limit message ("Please wait a moment"); the invite link through Play Install Referrer (needs a Play internal testing install) |

This phone does not prove the 2 GB target; the real 2 GB test is on the checklist below.

## Pre-pilot test week

One full pass on real phones before Gate 2. **Invite no pilot players until every step passes.** Use two phones: the **2 GB RAM phone** and a **newer phone**. Use a profile build through the test server, test values in the dev database only (decision S13), and record each result in the device test record above.

**Before you start**

1. Put the real Flutterwave **test secret key** (`FLWSECK_TEST-…`) in `server/.env`, start the server *without* the mock, and set the webhook URL and secret hash in the Flutterwave dashboard.
2. Install the app on both phones from a **Play internal testing** track (needed for the invite link in step 22).
3. Sign in to the admin console with your own password and authenticator code.

**Money (M5)**

4. Wallet: balance, naira value, today's RP against the 300 cap, recent activity, sponsor prizes.
5. Airtime withdrawal through **real Flutterwave sandbox**: requested → in review → approved in the console → paid; Wallet and Home show it as paid.
6. Bank withdrawal through Flutterwave sandbox to a test account: the bank list loads with OPay, PalmPay and the other pinned banks first; search works; the name check refuses a wrong name and accepts the right one; requested → approved → paid.
7. A bank whose name appears twice in Flutterwave's list works with the 6-digit code we keep.
8. A failed transfer returns the points, and Home shows a notice.
9. The Flutterwave webhook arrives and is logged (one accepted, one with a wrong secret hash rejected); every step is in the audit log.
10. Prize pool: create (sponsor from the list, Lagos times), publish, play a round without boosts, see "you're #…" on Result, settle, see the win notice on Home.
11. Delete account screen: balance shown, "Withdraw first" offered at or above the minimum, Delete greyed out until the box is ticked (then **Not now**).
12. Bank picker and wallet at **large text**.

**Admin console (M5)**

13. Players: search by full phone, last 4 digits, player id and name; add a note; freeze and unfreeze with reasons (Freeze history updates).
14. Adjustments: a small one applies at once; a large one waits for a different admin.
15. Money: edit a day's ad income with a reason; the audit log shows the old and new figures.
16. Exports: CSV and Excel on Withdrawals, Players, Prize pools, Audit log and Money; open them in Excel; phone and account numbers show only the last 4 digits; each export is in the audit log.
17. Idle sign-out: a warning after about 14 minutes untouched, signed out at 15.
18. The console on a **phone browser**: Menu button, tables scroll sideways, confirmation boxes work.

**Fair play (M6)**

19. With a dev-only test flag on a test player: the wallet shows the calm on-hold note (no reasons, never "cheat"); RP earned while paused is withheld, XP still counts.
20. Console Risk review: the player is listed with score and signals; the player page shows the breakdown and reasons; **Clear** pays the withheld RP once (pending 24 hours); **Drop** (admin) discards it with a reason; both audited.
21. The rate-limit message: starting rounds quickly enough to hit the limit shows "Please wait a moment, then try again", and a round upload refused this way syncs later.

**Invites (M6, dev config only)**

22. The invite link: share it from one phone, install from the Play link on the other, sign up, and check the invite was claimed (Play Install Referrer).
23. The invite pop-up after a new best, 3 stars or a finished Daily Puzzle; "Not now" keeps it away for 3 days.
24. The typed invite code at sign-up ("Have an invite code?").
25. The invite progress screen (Profile → Invite friends), and all invite screens at large text.

**Performance**

26. On the 2 GB phone: 60-second Quick Rounds stay smooth (check the frame stats), sounds on time, no crashes through the whole week.

**Help, privacy and identity (M7b)**

27. Help & FAQ from Profile, from Wallet ("Questions? See Help and FAQ") and from a withdrawal's status: the answers show the real numbers from config (300 RP a day, 24 hours, 72 hours); questions open and close; **Copy email address** copies support@playgloberush.com; an under-18 player sees no money questions.
28. Privacy and data from Profile: the retention days (90); no payout row for an under-18 player; **Delete account** there opens the usual delete sheet; **Not now** keeps the account.
29. Verify identity: in the console, set a test `identity_check_min_kobo` in the **dev config only**, then ask for a withdrawal at or above it. The "This check isn't ready yet" screen opens with the amount, and **Withdraw a smaller amount** goes back. Put the value back to null afterwards.

**States (M7b)**

30. Wallet offline: open Wallet online, turn on aeroplane mode, reopen it. The saved balance shows "Saved [time]", Withdraw is replaced by "You're offline…", and Retry works once back online.
31. Wallet with 0 RP (a new test player) shows the empty message; a player at 300 RP today sees "You've reached today's limit".
32. Leaderboards offline after viewing them once online: the last board with "You're offline. Last updated [time]".
33. Home offline: the wallet card is greyed and can't be tapped, the Daily card shows its offline note, and Quick Round still plays.
34. The wallet's review note (with a dev-only test flag) opens Help when tapped.

**Accessibility (M7b)**

35. With **TalkBack** on (Settings → Accessibility): Back on Help, Privacy and Withdraw, the bottom tabs, the Profile switches, the consent box at sign-up and the puzzle answers ("Answer option 1…") can all be pressed by double-tap.
36. Large text on Help, Privacy, Verify identity and Profile: nothing cut off; the email wraps after "@".

**Metrics (M7b, console)**

37. Console → **Metrics**: the days and sign-up cohorts match what you played during the week (active players, rounds, rewarded videos, RP earned); the payout ratio matches **Money in and out**; Ad-free pass says "Not in v1"; changing the dates changes the table.

**Pilot ready (M8)**

39. Age (adults only): sign up a test number and pick a birth year under 18. "Globe Rush is for adults 18+ for now" shows; **OK** goes back to Welcome; in the console the account shows as deleted with no phone number. Then sign up with an adult age and continue normally.
40. Login codes through **Infobip** (after the keys, the sender id and the WhatsApp template exist): a number on WhatsApp gets the code there with a "Copy code" button; a number without WhatsApp gets it by SMS from the registered sender id; the server log shows neither the number nor the code.
41. Slow network: turn on a slow 3G profile (Android developer options, or a weak signal). Sign-in, a Quick Round and sync still work, with clear messages if something times out.
42. Install size: Play Console → **App size** for the uploaded bundle; each download under 30 MB (record it in the install size table).
43. Play Console: create the app (com.globerush.app) with **Play App Signing**, upload the release bundle signed with the upload key, fill in the store listing, Data safety, content rating, target audience **18+**, ads and app access from `docs/play-listing.md`, add the account-deletion web link, and send it to **closed testing**.
44. Once approved, install from the closed-testing opt-in link on both phones (this is also the install for step 22).
45. Crashlytics: with USB debugging on, run `adb shell am crash com.globerush.app` while signed in, reopen the app, and check that the crash appears in the Firebase console (project globe-rush) within a few minutes, with no name or phone number. Signed out, a crash must **not** appear.
46. Forced update: in the console, raise `min_generator_version` in the **dev config only**; the app says "Update to keep playing", and **Update on Google Play** opens the listing. Put the value back afterwards.

**Finish**

47. Record every result in the device test record, fix anything that failed and retest it, then tick "Pre-pilot test week passed" in the pilot launch checklist.

## Pilot launch checklist

All boxes ticked before the first real payout.

- [ ] Gate 1 passed: ad network confirmed in writing; Flutterwave onboarding complete
- [ ] Test the invite link through a Play internal testing install before invites go live (needs Play Console)
- [ ] Pre-pilot test week passed (section above): every NOT TESTED item from M5, M6 and M7b plus the real Flutterwave sandbox check, on the 2 GB phone and a newer phone. No pilot players are invited before this
- [ ] Lawyer's answer to question 20: Help & FAQ and the privacy summary updated; the full Privacy Policy replaces the draft note on the Privacy screen
- [ ] Identity check decided (S2, S18): provider and `identity_check_min_kobo` set, or confirmed not needed
- [ ] Forced update opens the Play Store listing (built in M8 with url_launcher; checked in test week step 46 once the app is on Play)
- [ ] Upload key backed up in two places and deleted from Downloads; Play App Signing turned on (decision T20)
- [ ] Infobip live: API key, base URL and the CAC-registered sender id in the production `.env`, WhatsApp AUTHENTICATION template approved, `SMS_PROVIDER=infobip` (decision T7)
- [ ] Account-deletion web link published (a page with the support email) and added in Play Console
- [ ] Play Integrity verifier built once the app is in Play Console (decision S17)
- [ ] AWS account upgraded to the **paid plan**, with the owner's approval, before the pilot and at least two weeks before the free-plan credits run out (the account closes otherwise; `docs/devops/free-plan.md`)
- [ ] enoch-admin's access key (no MFA possible on this free plan) **deleted once GitHub OIDC deploys work**; until then **rotated every 30 days, first by 11 December 2026** (`docs/devops/aws-access.md`)
- [ ] Root MFA on (account name menu → Security credentials; never "activate advanced features")
- [ ] `claude-readonly-user` and its access key deleted (the `claude-readonly` role works in eu-north-1 since 12 Nov 2026; `docs/devops/aws-access.md`)
- [ ] **Decide option D before the pilot**: upgrade to the paid plan, and whether to activate advanced features (irreversible; needed for GitHub OIDC or another Region). Claude reminds the owner with the trade-offs (`docs/devops/free-plan.md`, "Deploying")
- [x] Free-plan spend limit raised to $30 a month (owner, 12 Nov 2026; above the ~$20 estimate)
- [ ] Restore drill on AWS passed within the last month (`docs/devops/recovery.md`)
- [x] Pilot API address: `playgloberush.duckdns.org` → Elastic IP 13.51.192.233, Let's Encrypt from Caddy; 443 opened with the owner's yes on 12 Nov 2026; admin console only through Session Manager port forwarding (`docs/devops/domain-later.md`)
- [ ] Phone check on mobile data: `/health` OK, `/admin-ui` 404, the API log shows the carrier's address (not Caddy's, not a forged `X-Forwarded-For`)
- [ ] Privacy policy page published at a stable free URL for Google Play (Cloudflare Pages recommended; GitHub Pages needs a public repository); the page is prepared in `docs/privacy-policy/index.html` and gets the lawyer's full policy before the pilot
- [ ] **Emails before the pilot (Claude reminds):** an interim support address (the app and privacy page show `support@playgloberush.com`, which needs the domain; change `support.email` in config, no app update needed); alert emails (subscribed 12 Nov 2026)
- [ ] After the pilot: the domain switch as one step (DNS, Cloudflare, Cloudflare Access for the console, Flutterwave webhook and AdMob SSV URLs, app API address) (`docs/devops/domain-later.md`)
- [ ] Gate 2 passed: lawyer's written answers received; terms, prize rules and privacy policy live in the app
- [ ] Privacy policy covers the legal name collected at the first bank withdrawal (decision S12) and account deletion (S11)
- [ ] Privacy policy covers fair-play checks: keyed hashes of network addresses kept 90 days, device and play-pattern checks, and that a person reviews every hold (decisions S14–S17)
- [ ] All `TBD_` values replaced in production config (RP rate, minimum payouts)
- [ ] First sponsor signed and prize pool funded in the payout balance
- [ ] Working capital set aside for at least 60 days of payouts
- [ ] Admin reviewers trained on the withdrawal queue and risk flags
- [ ] Alerts working: payout failures, callback rejections, payout coverage
- [ ] Closed-testing build approved on Google Play; ~300 invites ready
- [ ] Quick Rounds tested on a real 2 GB RAM phone with a profile build: smooth 60-second rounds
- [ ] Two devices get the same Daily Puzzle (real check)
- [ ] In-app account deletion works (C12, built in M5; Google Play requires it)
- [ ] Pilot invite message and in-app FAQ final
- [ ] Daily metrics dashboard shows D1/D7/D30, revenue by stream, payouts and fraud holds (console Metrics page built in M7b; fraud holds are on Risk review)

After 4 weeks, compare results with the pilot pass bars (P2–P4 in `decisions.md`) before planning public launch.
