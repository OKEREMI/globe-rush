# Google Play listing and forms (draft)

Prompt 23. For the Play Console closed-testing release. Honest by design: a skill game; small cash rewards come from play and sponsored skill prizes, never from watching ads; rates differ by country; caps and minimum payouts apply; adults only. No "get rich" or guaranteed-income wording. Have the lawyer read it with the terms (Gate 2).

## Store listing

**App name** (30 characters max): `Globe Rush` (10)

**Short description** (80 max):

> Quick 60-second puzzles and a Daily Puzzle. Small skill prizes for adults 18+.

(78 characters)

**Full description** (4,000 max):

> Globe Rush is a puzzle game you can play in a minute, with shapes and numbers instead of words.
>
> • Quick Rounds: 60-second puzzles. What Comes Next (patterns), Number Balance (numbers) and Rotate & Fit (shapes). One thumb, no reading needed.
> • Daily Puzzle: one puzzle for everyone in the world each day. One scored try, ranked by time. Share your result grid without giving away the answers.
> • Plays offline: Quick Rounds work without internet and sync later.
> • Comfortable for everyone: large text and a calm mode with no timer pressure.
>
> Rewards, honestly
> • Globe Rush is a game of skill. There is no chance, no paid entry and nothing to buy to win.
> • You can earn a small number of Reward Points from play, streaks and challenges, up to a daily limit. Sponsors fund prizes for the top skill scores.
> • Watching an ad never earns points or cash. Optional videos only give boosts such as +10 seconds or a hint, and a round with a boost earns XP only.
> • Reward Points can be withdrawn as airtime or a bank transfer in Nigeria, above a minimum amount, after a short safety check. Earnings are small and are not an income.
> • What points are worth follows what advertisers pay in each country, so it differs from country to country.
> • Globe Rush is for adults aged 18 and over.
>
> Questions? Open Help and FAQ in the app, or email support@playgloberush.com.

**Screenshot captions** (5):

1. "60-second puzzles. No words needed." (Quick Round)
2. "One Daily Puzzle for the whole world." (Daily Puzzle and share grid)
3. "Large text and calm mode for comfortable play." (Profile, Comfort)
4. "Skill prizes from sponsors. Videos give boosts, never cash." (Result, prize place)
5. "Withdraw small rewards as airtime or bank transfer. Adults 18+." (Wallet)

Screenshots come from the test phone during the pre-pilot test week (real data, no mock-ups). Feature graphic: 1024 × 500, brand blue with the globe logo and the app name.

**Category:** Puzzle. **Contact email:** support@playgloberush.com. **Privacy policy URL:** required; the lawyer's full policy published on a web page (Gate 2).

## Target audience and content

- **Target age group:** 18 and over only (decision S1). Not designed for children; the app is not in the Families programme.
- **Contains ads:** Yes (Google AdMob: rewarded videos and a few interstitials).
- **App access:** sign-in needs a phone code. Give Google reviewers a test number and code in "App access" (a dev-only test login set up in the console before submitting).
- **Real-money features:** skill-based prizes with free entry, funded by sponsors; no gambling, no paid entry, no deposits. Confirm the wording of the declaration with the lawyer (questions 1–3).

## Data safety form (draft answers)

All data is encrypted in transit (HTTPS). Players can ask for deletion in the app (Profile → Delete account); Play also needs a **web link** for deletion requests (a page with the support email; checklist item).

| Data type (Play category) | Collected | Shared | Why | Optional |
| --- | --- | --- | --- | --- |
| Phone number (Personal info) | Yes | No (Infobip sends the code as our service provider) | Account management, sign-in, airtime payouts | Required |
| Name (Personal info) | Yes: display name; legal name at the first bank withdrawal | No | Account; payout name check (Flutterwave as service provider) | Display name optional; legal name only for bank payouts |
| Other info: birth month and year | Yes | No | Age check (18+) | Required |
| Financial info: bank account number | Yes, only when added | No (Flutterwave as service provider) | Payouts | Optional |
| App activity: in-app actions, game rounds | Yes | No | App functionality, fair play, our own analytics | Required |
| App info and performance: crash logs, diagnostics | Yes (after sign-in) | No (Firebase Crashlytics as service provider) | Fixing crashes | Required while signed in |
| Device or other IDs | Yes: a scrambled device code; the advertising ID through AdMob | Advertising ID with Google AdMob | Fraud prevention; advertising | AdMob's use follows the device's ad settings |
| Approximate location (from IP address) | Yes: a scrambled code of the network address, kept 90 days | No | Fraud prevention only | Required |

Not collected: precise location, contacts, photos, files, messages, audio, health, web history.

Note for review: data handled by service providers on our behalf (Infobip, Flutterwave, Firebase Crashlytics) is "not shared" under Play's definitions; AdMob's advertising ID use is declared as collected for advertising. Confirm with the lawyer before submitting.

## Content rating (IARC questionnaire)

- Category: Game (puzzle).
- Violence, sexual content, fear, drugs, crude humour, bad language: none.
- Gambling or simulated gambling: **no** (no chance-based rewards, no loot boxes, no paid entry). Prizes are for skill only.
- Users interact or share content: players choose a display name shown on leaderboards (filtered); the share grid shares no personal data. No chat.
- Shares location: no. Digital purchases: no.
- Expect an adult-appropriate rating; whatever IARC gives, the target audience stays 18+.
