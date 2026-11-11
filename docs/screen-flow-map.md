# Globe Rush — Screen & Flow Map (v1)

v1 has 21 screens. The 7 in `docs/design/screens/` show the happy path; this map adds the rest and every state each screen can be in.

## Navigation map

New players go through signup and a tutorial; returning players land straight on Home. From Home, five paths lead to play, the Daily Puzzle, ranks and prizes, the wallet, and profile.

```
1 Splash ──(new player)──▶ 2 Welcome & signup ─▶ 3 Enter code ─▶ 4 Tutorial ─┐
   └──────(signed in)──────────────────────────────────────────────────────▶ 5 Home
5 Home (streak, wallet, Daily Puzzle, Quick Round, bottom nav)
 ├─ Play:    6 Puzzle picker ─▶ 7 Quick Round ─▶ 8 Round result ─▶ 13 Boost offer
 │                                   ▲                 │ (play again)
 │                                   └─────────────────┘
 ├─ Daily:   9 Daily Puzzle ─▶ 10 Daily result & share
 ├─ Ranks:   11 Leaderboards ─▶ 12 Prize rules
 ├─ Wallet:  14 Wallet ─▶ 15 Withdraw ─▶ 16 Add account* ─▶ 18 Verify ID* ─▶ 17 Status
 │                └──▶ 19 Offers (P1)          (* only when needed)
 └─ Profile: 20 Profile & settings ─▶ 21 Help & FAQ
```

The bottom nav (Home, Play, Ranks, Wallet) jumps to the top of each path.

## Screen inventory

7 screens are mocked up; 14 still need designs.

| # | Screen | Purpose | Reached from | Mockup |
| --- | --- | --- | --- | --- |
| 1 | Splash | Load config, check session | App launch | Needed |
| 2 | Welcome & signup | Phone number, 18+ checkbox | Splash (no session) | Yes (Onboarding) |
| 3 | Enter code | 6-digit SMS code, resend timer | Welcome | Needed |
| 4 | First-play tutorial | Animated, no-text demo of one puzzle | After first signup | Needed |
| 5 | Home | Streak, XP, wallet, Daily Puzzle, Quick Round | Splash, bottom nav | Yes (Main) |
| 6 | Puzzle picker | Choose Quick Round type or random | Home, Play tab | Needed |
| 7 | Quick Round | 60-second play | Puzzle picker, Result (play again) | Yes (Round) |
| 8 | Round result | Score, XP, weekly rank, boost offer | Quick Round | Yes (Result) |
| 9 | Daily Puzzle | 15 items, no timer, one attempt | Home | Needed |
| 10 | Daily result & share | Share grid, leaderboard | Daily Puzzle | Yes (Daily) |
| 11 | Leaderboards | Daily and weekly, Nigeria and global | Ranks tab, results | Needed |
| 12 | Prize details | Sponsor, prize split, rules, my rank | Home, Leaderboards, Result | Needed |
| 13 | Boost offer | Confirm "Watch a video for +10 s" with a No option | Result, Quick Round start | Needed (sheet) |
| 14 | Wallet | Balance, pending, activity | Home, Wallet tab | Yes (Wallet) |
| 15 | Withdraw | Method, amount, summary | Wallet | Yes (Withdraw) |
| 16 | Add payout account | Bank account (OPay and PalmPay count as banks) with name check, or airtime to the verified sign-up phone | Withdraw | Needed |
| 17 | Withdrawal status | Requested → in review → sent → paid / failed | Withdraw, Wallet activity | Needed |
| 18 | Verify identity | Extra check above a set amount (hook for BVN/NIN) | Withdraw (when required) | Needed |
| 19 | Offers (P1) | Partner offerwall, opened in-app | Wallet | Partner's UI |
| 20 | Profile & settings | Name, age status, large text, calm mode, sound, haptics, language, cosmetics, referrals (P1), sign out, delete account | Home avatar | Needed |
| 21 | Help & FAQ | How points work, payout times, contact support | Profile, Wallet, error messages | Needed |

**Added in M7b.** Help & FAQ (21) and Verify identity (18) are built without mockups, styled like Profile, Wallet and Withdraw. Profile also opens a **Privacy and data** screen (what we keep and why, ask for a copy by email, delete account). Help and Privacy wording is a draft until the lawyer answers (outreach pack question 20).

**Added in M5.** A **Referral invite** bottom sheet (mockup `Referral.png`) over the dimmed Result screen, also reached from "Invite friends" in Profile and on the Wallet tab. That entry opens an **Invite progress** list (invited, joined, verified, paid; no mockup). Sign-up gets an optional **invite code** field as a fallback to the Play Store link. The pop-up shows only after a new personal best or 3-star Result, after the Daily Puzzle, or after a payout arrives; never during play or right after an ad, not in the first 2 days, at most once every 3 days, always with "Not now".

**Added in M4.** A **Game Over** screen in Quick Rounds (0 lives, time left): the puzzle is hidden, the clock stops, and it offers "Watch a video for +2 lives" or "No thanks" (offline: No thanks only). No mockup; it follows the Round and Result style.

**Added from the 9 Nov brief.** v1 also needs a **Sponsored video** player screen (behind the flag, reached from Wallet and Round result) that shows the RP reward and a No option before playing, and a one-time **Comfort** step in onboarding offering large text and calm mode. Later phases add: Live Arena lobby and live play, Family Room, Country leaderboard, Squads and season results, and Kids mode with guardian linking.

## States per screen

Every screen that loads data has a loading, error and offline state. Use skeleton cards for loading (not spinners) and keep last-known data on screen when offline.

| Screen | Loading | Empty | Error | Offline | Other states |
| --- | --- | --- | --- | --- | --- |
| Home | Skeleton cards | New player: no streak, "Play your first round" | Retry banner, cached data stays | Banner; Quick Round still works; Daily Puzzle and wallet greyed | Daily already played: card shows result and countdown |
| Puzzle picker | — | — | — | Shows rounds left in cache (of 20) | Cache empty: "Connect to get more rounds" |
| Quick Round | Countdown 3-2-1 | — | Submit fails: result kept, retried later | Plays from cache | App closed mid-round: round discarded, no penalty |
| Round result | Score animates in | — | Score pending verification | "Saved — will sync when online" | Rejected by fair-play check: "This round couldn't be counted" |
| Daily Puzzle | Loads all 15 items first | — | Can't load: retry | Not available offline | Already played: go to result |
| Daily result & share | Skeleton leaderboard | — | Leaderboard retry | Share grid still works | — |
| Leaderboards | Skeleton rows | Before anyone plays: "Be the first today" | Retry | Cached, marked "last updated" | Player not ranked: "Play to get on the board" |
| Prize details | Skeleton | No live prize: "Next prize starts [date]" | Retry | Cached | Under-18: rank shown, "Prizes are for adults only" |
| Boost offer | Ad loading spinner (max 5 s) | No ad available: "No video right now, try later" | Ad failed: no boost, no penalty | Hidden | Daily limit reached: offer hidden |
| Wallet | Skeleton | 0 RP: "Win prizes to earn points" | Retry | Cached, Withdraw disabled | Frozen account: balance shown, Withdraw disabled with reason |
| Withdraw | — | No payout account: go to Add payout account | Validation errors inline | Disabled | Below minimum: amount field shows "Minimum [x] RP" |
| Add payout account | Checking name | — | Name mismatch; account not found | Disabled | Already used by another player: blocked, contact support |
| Withdrawal status | — | — | — | Cached | In review (with expected time), sent, paid, failed (points returned), on hold (contact support) |
| Verify identity | Checking | — | Check failed: retry or contact support | Disabled | Passed: back to Withdraw |

## Special user situations

These change what several screens show at once. Each is driven by the server, never decided on the device.

| Situation | What changes |
| --- | --- |
| Under 18 | Wallet tab and balance hidden; prize screens show ranks with "Prizes are for adults only"; offers and withdrawals unavailable; boosts and XP work normally |
| First-time player | Tutorial after signup; Home shows "Play your first round" instead of streak; first boost offer explains what a boost is |
| Offline | Banner on Home; Quick Rounds from cache; Daily Puzzle, leaderboards, wallet actions and boosts unavailable; results sync on reconnect |
| Daily RP cap reached | Offers show "You've reached today's limit"; prize wins still credit |
| Boost limit reached | Boost offers hidden until tomorrow |
| First withdrawal | Status shows a 72-hour safety review with the expected date |
| Account under review | Withdraw disabled; message points to Help; play continues |
| Account frozen | Play continues but earns no RP; banner explains and links to support |
| Banned | Sign-in shows a short message and support contact |
| Forced update | Splash shows "Update to keep playing" with a Play Store link when the version is too old |

## Messages

Short, warm, plain English that works for non-native readers. Every message says what happened and what to do next. Put these in the localization files, not in code.

| Key | Message |
| --- | --- |
| offline.banner | You're offline. Quick Rounds still work and will sync later. |
| otp.wrong | That code didn't match. Check the SMS and try again. |
| otp.expired | That code has expired. We've sent a new one. |
| round.rejected | This round couldn't be counted. Play again — it won't affect your rank. |
| round.pending | Saved. Your score will update when you're back online. |
| daily.done | You've played today's puzzle. A new one starts in [time]. |
| boost.none | No video right now. Try again later. |
| boost.limit | You've used today's boosts. More tomorrow. |
| prize.minor | Prizes are for adults only. Keep playing to climb the ranks and earn cosmetic items! |
| cap.reached | You've reached today's points limit. Prize wins still count. |
| withdraw.min | The minimum is [x] RP. Keep playing to get there. |
| withdraw.first | For your safety, first withdrawals are checked. Expect it by [date]. |
| withdraw.review | We're checking this withdrawal. It usually takes up to 24 hours. |
| withdraw.failed | This withdrawal didn't go through. Your points are back in your wallet. |
| payout.mismatch | The account name doesn't match your profile. Check the details or contact support. |
| payout.taken | This account is already linked to another player. Contact support if this is a mistake. |
| account.frozen | Your account is under review, so you can't earn or withdraw points right now. You can still play. |
| update.required | A new version is ready. Update to keep playing. |
