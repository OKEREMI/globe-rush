# Globe Rush — v1 Decisions Sheet

Each row is a decision Claude Code needs before building. Status: Approved, Changed (re-approve), Proposed or Needs info. Rows marked "verify" depend on a quote, a vendor or a lawyer.

## Economics

Ad-network videos never pay cash. Reward Points come from play, prizes, the Arena, direct sponsor videos, offers and referrals, and total payouts stay under about 40% of ad revenue until there is real data.

| # | Decision | Recommendation | Why | Status |
| --- | --- | --- | --- | --- |
| E1 | Payout rule | RP comes from play, streaks and challenges (small, capped), Live Arena placement, sponsor prize pools, direct sponsored videos, offerwall tasks and verified referrals, never from ad-network videos. Guardrail: total payouts under about 40% of ad revenue until real data; sponsor-funded prizes and videos tracked separately. | AdMob and Unity ban cash for watching ads; every naira paid out is funded before it's promised. | Changed |
| E2 | Reward per rewarded video | One in-game boost per verified video: +10 seconds, a hint, or a streak save (or a cosmetic item). No RP. Rounds using +10 seconds or a hint earn XP only, with no RP or prize rank. A streak save pays no streak RP bonus for the saved day. | AdMob allows only in-app items that can't become cash. | Changed |
| E3 | RP-to-naira rate | One rate per country that follows that country's real revenue (ad CPM and sponsor value). Rates can differ tenfold between countries, and the wallet says so plainly. Review monthly in remote config. | Needs offerwall rates for Nigeria and the first sponsor's budget. | Needs info |
| E4 | Minimum payout | The smallest airtime amount your payout provider supports, as long as a regular player reaches it in 2–3 weeks. Higher minimum for bank transfer. | Prizes and offerwall payouts are small, so a high minimum feels unreachable (verify: provider limits). | Needs info |
| E5 | Daily caps | 10 rewarded videos a day (boosts only). Daily RP cap 300 across play, streaks, challenges, offerwall tasks and sponsored videos; prize pool and Arena wins don't count toward it. Both reset at the country's local midnight (Africa/Lagos for Nigeria). | Limits fraud exposure without capping fair prize wins. | Approved |
| E6 | Review window | All RP pending for 24 hours. First withdrawal held 72 hours for review. | Time to catch fraud before money leaves; short enough to feel fair. | Approved |
| E7 | Withdrawal fees | Globe Rush absorbs fees on airtime. Bank transfer fees are passed on, or covered by its higher minimum. | Airtime suits small sums; bank fees would eat small payouts. | Approved |
| E8 | Sponsored videos | Allow RP only for videos a brand pays Globe Rush for directly, served by our own campaign system, never an ad network SDK. Behind a feature flag, off until the lawyer approves. | Network policies ban cash for ad views; direct deals are our own contracts (verify: lawyer). | Needs info |
| E9 | Ad-free pass pricing | Priced per country, above the ad revenue a heavy viewer generates there. Launch in phase 2. | Revenue per view varies tenfold between countries. | Proposed |
| E10 | Referral reward | ₦1,000 per verified friend (`referral_reward`, in config, changeable without an app update; paid as pending RP once the RP-to-naira rate exists). The friend gets a small welcome reward (`referral_welcome`). A friend counts only after: verified phone, 18+, a different device from the referrer, and play on 3 different days. Normal review window. Monthly cap per referrer (`referral_monthly_cap`, start 10). Under-18 referrers get XP or a cosmetic, never RP. Self-referral and same-device referral are rejected and flagged. One level only; never tied to anyone paying. | Organic growth in Nigeria, with fraud controls before any payout. Lawyer question 17. | Approved |

## Game

Ship three puzzle types that need no words and can be generated and checked by the server. Test them in the pilot before adding more.

| # | Decision | Recommendation | Why | Status |
| --- | --- | --- | --- | --- |
| G1 | Launch puzzle types | 1) **What Comes Next** (pattern matching): finish a shape or colour sequence. 2) **Number Balance** (number logic): make both sides equal using digit tiles. 3) **Rotate & Fit** (spatial): rotate a shape to fill the gap. All one-thumb. | All three are learnable without text, scale in difficulty, and can be regenerated from a seed to verify scores. | Approved |
| G2 | Round length | 60 seconds for Quick Rounds; no time limit on the Daily Puzzle, ranked by time. | Matches the design overview; the Daily Puzzle rewards care over panic. | Approved |
| G3 | Daily Puzzle reset | 00:00 UTC (01:00 in Lagos). One scored attempt per player. Streaks count on this UTC day. | Same puzzle for everyone worldwide. | Approved |
| G4 | Adaptive difficulty | Aim for players to succeed about 65% of the time; a separate skill rating per puzzle type. | Hard enough to feel earned, easy enough to keep playing. | Approved |
| G5 | Offline play | Cache 20 rounds. Offline rounds show XP right away (confirmed on sync); RP is credited only after the server verifies them on reconnect, within daily caps. Offline rounds never count toward prize rankings. | Keeps offline fun without opening a fraud hole. | Approved |
| G6 | Comfort options | Large text and calm mode in v1 (calm mode: practice play without timer pressure, softer effects, fewer interstitials). | Keeps it comfortable for older players. | Approved |
| G9 | Day boundaries | Daily Puzzle and streaks use the UTC day. Daily RP caps, rewarded-video limits and challenges reset at the country's local midnight (Africa/Lagos for Nigeria). | One shared puzzle worldwide; limits follow the player's own day. | Approved |
| G10 | Puzzle rules | Level tables, round length, item limits and scoring numbers live in a versioned file. A change applies only to new rounds and is recorded like country config. Each type can be switched off per country. | Puzzles can change without an app update or touching earlier scores. | Approved |
| G11 | Colour | Every puzzle must be solvable without colour; no two options differ in colour alone. | Colour-blind players are never stuck. | Approved |
| G12 | XP | 10 per round (needs 1 correct answer), plus 2 per correct answer, capped at 60. Next level costs 100 + 50 × (level − 1) XP, up to level 50. | About a week to level 10 at 10 rounds a day. | Approved |
| G13 | Daily and streak rewards | Daily Puzzle: 20 XP + 2 per correct, no RP. Streak: 5 XP × day (max 35 from day 7), 5 RP from day 2. Each of 3 daily challenges: 15 XP, 5 RP. At most 20 RP a day from these. | Small, and well inside the 300 RP cap. | Approved |
| G14 | Daily timing | The phone's time counts only if within 15 seconds of the server's; otherwise the server's time ranks. The clock never stops after a crash. 10 minutes' grace after 00:00 UTC. | A phone can't report a faked time. | Approved |
| G15 | Weekly board | Each player's best single online round, Monday 00:00 UTC. A per-country setting. How sponsor prize pools rank (C18) stays open until M5. | Rewards skill over grinding. | Approved |
| G16 | Share grid | Text uses ✅ 🔶 ⬜; the app and image add a check and a dot to the squares. | Readable without colour, and displays on old phones. | Approved |
| G17 | Player names | Generated "Player 4821" until players can choose a name in M7. | Sign-up collects only a phone number. | Approved |
| G18 | Practice (calm mode) | Untimed practice runs only on the phone and sends nothing: no XP, RP, rating or rank. Scored rounds keep the normal timer. | Can't be farmed; removes time pressure for those who want it. | Approved |
| G19 | Display names | 3–20 letters, digits, spaces, `.` or `_`; at most 4 digits in a row, so no phone numbers on public boards; blocked words in config; not unique. | Names are public. | Approved |
| G20 | Sound and vibration | Flutter's built-in SystemSound and HapticFeedback for now. Custom tones can come later. | No new code or install size. | Approved |
| G21 | Analytics | Our own events table, no third-party SDK. Money events only from the server. | Protects the 30 MB limit and player data. | Approved |
| G22 | Game sounds | Our own sound effects (tap, correct, wrong, round end, level up) and two looped music tracks, generated by a script in the repo and bundled in the app (about 240 KB). Played through the media volume with `audioplayers`, so they work with Android touch sounds off. Separate Sound effects and Music switches, both on by default; music at 20%, effects at 64% (lowered 20% after the phone test), calm mode halves both. All sound pauses in the background; music gives way to phone calls (audio focus) and, from M4, to video ads. | The system click was silent on the test phone; players should not need to change phone settings. | Approved |
| G23 | Lives in Quick Rounds | Every Quick Round starts with 3 lives (`lives_per_round`); each wrong answer costs one. The round ends at 60 s or 0 lives. Lives are copied onto the seed when it is issued, so a config change never alters a round already issued. Practice and the Daily Puzzle have no lives. | Adds tension and a natural moment for an optional video. | Approved |
| G24 | Continue after Game Over | At 0 lives with time left, Game Over offers "Watch a video for +2 lives" (`continue_lives`) or No thanks; at most 1 continue per round. The clock stops at Game Over and the puzzle is hidden; play resumes on a fresh item. The server allows at most `continue_max_pause_ms` (3 min) of pause, measured by its own clock. Moves before Game Over count fully for RP and prize rank; moves after a continue earn XP only, and they never count toward challenges (found in the M4 phone test: a combo built after a continue completed a challenge that paid RP; fixed). The server works this out from the moves and the continue record, never from the app. A sponsor video plays first when the `sponsored_videos` flag is on and a continue campaign has budget, otherwise AdMob; a sponsor continue gives the 2 lives only, no RP, and is counted for billing. Offline Game Over offers No thanks only. | Keeps every ad reward non-cash (Rule 1) while letting players keep playing. Lawyer question 16. | Approved |
| G25 | Boosts and the Daily Puzzle | No boosts in the Daily Puzzle in v1. Boosts (+10 seconds, hint) apply to Quick Rounds only; streak saves apply to streaks. | The shared daily puzzle stays equal for everyone. | Approved |
| G26 | Interstitials and banners | Interstitials only between Quick Rounds: never during play, never after the Daily Puzzle, never right after a rewarded video or continue, not in a player's first 3 rounds; at most 1 every 3 rounds and 6 a day, fewer in calm mode (all in config). No banners in v1. | Closes C7: ad revenue without breaking the calm, clean design. | Approved |
| G27 | Background jobs | `pg-boss` (jobs stored in PostgreSQL, no extra service). Installed in M5 when prize settlement and payouts first need it. | Closes C21; one fewer system to run. | Approved |
| G28 | Cosmetic ad rewards | `ad_views` records `reward_type` (boost or cosmetic) and `reward_id`, but cosmetic rewards stay off until the Avatars screen exists. | Closes B6 without building an unseen feature. | Approved |
| G29 | Streak save | Offered only when exactly one UTC day was missed, the streak is 2 or more and today isn't played yet; at most 1 per 7 days. The missed day counts as kept but adds nothing to the count and pays no streak XP or RP. | A forgiving streak that ad views can't turn into points. | Approved |
| G30 | Prize pool ranking | Quick Round pools rank each player's best single round in the period, a per-country setting like the weekly board (`prize_pools.quick_method`, default `best_round`). Ties go to the earliest finish. Offline and boosted rounds never rank; a continued round ranks by its score at Game Over. | Rewards skill, not hours played; matches the weekly board. Closes C18. | Approved |
| G31 | Winner and payout notices | No push notifications in v1. Prize wins and payout results show on Home when the app opens. | Push needs Firebase: another SDK and more install size. Closes C8. | Approved |
| G7 | Seasons and squads | Individual rankings reset every 8 weeks; squads of up to 10 compete in weekly seasons (phase 3). | Late joiners always have a shot; friends pull each other back. | Proposed |
| G8 | Data saving | Preload ads only on Wi-Fi; sync points when connected. | Data costs are a real barrier in first markets. | Approved |

## Tech and vendors

Build Android-first in Flutter on a TypeScript backend.

| # | Decision | Recommendation | Why | Status |
| --- | --- | --- | --- | --- |
| T1 | App framework | Flutter, Android only for v1; iOS later from the same code. | Small install, smooth on low-end phones, one codebase. | Approved |
| T2 | Minimum Android version | Android 7.0 Nougat (API 24), the minimum since Flutter 3.35. Test on a 2 GB RAM phone. | It's the lowest Flutter allows, so it reaches the most low-end phones. | Proposed |
| T3 | Backend | TypeScript/Node API, PostgreSQL, Redis for rate limits; managed hosting in a region with low latency to Lagos. | Common, well supported, easy for Claude Code to build and test. | Approved |
| T4 | Ad network | **Google AdMob**, behind the `AdProvider` interface. AppLovin MAX refused our publisher signup (not accepting new publishers); it can be added after launch through AdMob mediation. Rewards are verified only by AdMob server-side verification (SSV). Google's test ad units only until the real account and SSV are set up. | [AdMob reward policy](https://support.google.com/admob/answer/7313578?hl=en); [AdMob SSV](https://developers.google.com/admob/android/ssv). | Approved |
| T5 | Payout provider | **Nigeria and Africa: Flutterwave** (bank transfers incl. OPay/PalmPay accounts, airtime, African mobile money). **Rest of world: Tremendous** (PayPal, gift cards, prepaid Visa) and **Reloadly** (airtime in 140+ countries). All behind one payout adapter, picked per country in config. Paystack not chosen: it only pays out within your own country and has no airtime API. | [Flutterwave payouts](https://developer.flutterwave.com/docs/making-payments/overview), [Tremendous](https://tremendous.com/products/global-payouts/), [Reloadly](https://www.reloadly.com/blog/virtual-airtime-suppliers/). Still confirm fees and minimums with each. | Proposed |
| T6 | Signup | Phone number + SMS code (OTP); no email or password in v1. | Matches how most users in Nigeria identify; works with airtime payouts. | Approved |
| T12 | Over-cap credits | Play, streaks and challenges are paid up to the 300 RP cap and the rest is dropped. Offerwall credits stay undecided (C17, M5) and are never dropped silently. | A completed offer must not be lost without a decision. | Approved |
| T13 | Admin access | Staff accounts with email, password (scrypt) and a 6-digit authenticator code (TOTP); roles viewer, reviewer and admin; 12-hour sessions; every action in `audit_log`. Manual adjustments above a set amount need a second admin. The bootstrap token is removed once staff logins work. | Replaces the M1 bootstrap token. | Approved |
| T14 | Offerwall credits over the cap | Decided later, when an offerwall is built. Until then over-cap offerwall credits keep failing loudly (C17). | The offerwall isn't built yet. | Open |
| T15 | Payout provider | Flutterwave (sandbox only in M5) behind `PayoutProvider`: bank transfers and airtime bills, each with one payout reference made once and reused on every retry. Webhooks checked with the secret hash, then confirmed by asking Flutterwave. | Never pay twice. | Approved |
| T7 | SMS provider | `TBD_SMS_PROVIDER`. M1 builds `SmsProvider` with a dev version that prints the OTP in the server log. | Lets signup be built and tested before a vendor is chosen. | Needs info |
| T8 | Phone access to the local API in development | Temporary cloudflared Quick Tunnel until the DevOps phase. | The test phone can't reach the API inside WSL. | Approved |
| T9 | Nigeria payout methods | Bank transfer (OPay and PalmPay count as banks) and airtime. Mobile money is for later countries. | Matches how these accounts are paid through Flutterwave. | Approved |
| T10 | Ledger design | Rows never change. Pending versus available comes from `available_at`. Withdrawals debit the available balance at once, under a per-user lock. | Keeps the ledger append-only and stops the same RP being withdrawn twice. | Approved |
| T11 | Round integrity | Generators and scoring are versioned. The Daily Puzzle attempt starts on the server, which only then releases the seed. | Older rounds still verify after an update, and the clock can't be dodged. | Approved |

## Trust and safety

Keep the pilot small and locked down: adults only for cash, no referrals and no paid pass until fraud controls are proven.

| # | Decision | Recommendation | Why | Status |
| --- | --- | --- | --- | --- |
| S1 | Age rule | 18+ for any cash feature. Under-18s can play for XP only; wallet hidden; no RP rows at all. Minimum signup age is `TBD_MIN_AGE` (lawyer decides). No Kids mode in v1. | Keeps minors away from money. | Proposed |
| S2 | Identity check | Verified phone + payout account name match for every bank withdrawal. Airtime goes only to the verified sign-up phone, with no name match. Full ID check (e.g. BVN or NIN) only above a set amount or when risk flags fire. | Light enough for small payouts, strong where it matters (verify: lawyer and provider requirements). | Needs info |
| S3 | Referrals in v1 | Built in M5 (prompt 15 moved from P1) behind the `referrals` flag, with the invite pop-up from `Referral.png`. The flag stays **off** until the M6 fraud checks have run. | Referral bonuses attract fake accounts, so the qualification rules (E10) and fraud checks come first. | Approved |
| S4 | Ad-free pass in v1 | Off for the pilot; launch after you know real ad revenue per heavy viewer. | The pass must be priced above that revenue. | Proposed |
| S9 | Age data | Ask for birth month and year. A player counts as adult from the first day of the month after their 18th birthday. | Stores little, needs no daily job, and nobody qualifies early. | Approved |
| S10 | Phone numbers at rest | Encrypted, with a keyed hash for matching. | Protects numbers if the database leaks. | Approved |
| S11 | Account deletion and balances | The delete screen shows the remaining balance. At or above the minimum payout it offers "Withdraw first". Below the minimum it warns that the points will be lost, then forfeits them with a ledger adjustment. A withdrawal not yet sent is cancelled and its points returned before the forfeit; one already sent makes deletion wait until it is paid or failed. Personal data is anonymised; ledger rows stay under the anonymous id. | Clear to the player and safe for the ledger. Closes C12. Lawyer question 18. | Approved |
| S12 | Legal name for bank payouts | Collected once, at the first bank withdrawal, stored encrypted, and matched against the bank's account name. Airtime needs no name. Must be added to the privacy policy. | Bank name match (S2) needs a name to compare. | Approved |
| S13 | Test payout values | Test RP rates and minimum payouts exist only in the development database, clearly labelled, never in a migration. Real Nigeria values stay `TBD_RP_RATE_NG` and `TBD_MIN_PAYOUT_NG`. | Sandbox testing without guessing real economics. | Approved |
| S7 | Recycled phone numbers | If a phone number is re-verified on a new device after 90+ days of inactivity, freeze the wallet for manual review. | A reassigned number must not inherit someone else's balance. | Approved |
| S8 | Account deletion | Anonymise personal data; keep ledger rows under the anonymous user id for legal records. | Respects deletion requests while keeping money records. | Approved |
| S5 | Device limit | One account per device and per payout destination; extra accounts flagged for review. | Simplest defence against multi-account farming. | Approved |
| S6 | Kids mode | Cosmetic items only, no cash; any money via a linked guardian account (phase 3). | Keeps minors away from cash while still rewarding play. | Proposed |

## Pilot

Run a 4-week closed pilot with about 300 adult players in Nigeria. Go to public launch only if retention and the payout ratio both pass.

| # | Decision | Recommendation | Why | Status |
| --- | --- | --- | --- | --- |
| P1 | Pilot size and length | ~300 players, invite-only, 4 weeks. | "A few hundred" per the PRD; 4 weeks gives a real day-30 reading for early joiners. | Proposed |
| P2 | Retention bar to pass | D1 ≥ 35%, D7 ≥ 15%, D30 ≥ 6%. | Proposed starting bar for a casual game; adjust once you see real data. | Proposed |
| P3 | Money bar to pass | Payout ratio ≤ 40% and fraud losses ≤ 5% of payouts. | Proves the economics hold before scaling. | Proposed |
| P4 | Fun-without-money signal | D30 retention of players who never withdraw is at least half of the overall D30. | Shows players stay for the game, not only the cash. | Proposed |

Once every row is Approved, update the matching values in CLAUDE.md (the `TBD_` placeholders).
