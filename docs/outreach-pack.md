# Globe Rush — Vendor & Lawyer Outreach Pack

Six ready-to-send emails and a lawyer brief that close the open rows in the decisions sheet (E3, E4, E8, T4, T5, S2). Replace anything in [brackets] before sending.

## Tracker

Send the lawyer brief first: it decides whether the earning model works. (AppLovin declined new publisher accounts; the ad network is now Google AdMob, decision T4.)

| Contact | Answers | Where to reach them | Status |
| --- | --- | --- | --- |
| Nigerian lawyer | S2, E8; whether sponsor prizes, play points, offerwall cash and referrals are legal | A fintech/gaming lawyer in Lagos | Not sent |
| AppLovin | T4: policy confirmation, Nigeria eCPM | Sales/partnerships form on applovin.com | Declined (not accepting new publishers); revisit through AdMob mediation after launch |
| Adscend Media | E3: offerwall fill and rates in Nigeria | Publisher sign-up or support on adscendmedia.com | Not sent |
| BitLabs | E3: survey fill and rates in Nigeria | Contact form on bitlabs.ai | Not sent |
| Flutterwave | T5/E4: payout types, fees, minimums in Nigeria | Sales form on flutterwave.com | Not sent |
| Tremendous | T5: global payouts for later phases | Sales form on tremendous.com | Not sent |
| Reloadly | T5: airtime outside Nigeria | Sales form on reloadly.com | Not sent |

## Payout emails

### Flutterwave

```text
Subject: Payouts for a skill-game rewards app in Nigeria — fees and requirements

Hello Flutterwave team,

I'm building Globe Rush, a free-to-play mobile puzzle game launching in Nigeria. Adult players can win small cash prizes funded by sponsors and earn rewards from play and partner offers. We want to pay players through Flutterwave.

Expected volume at pilot: about 300 players and [number] payouts a month, mostly between ₦[min] and ₦[max]. We plan to grow across Africa.

Could you confirm:
1. Can we send bank transfers (including to OPay, PalmPay and Moniepoint accounts), and airtime through the Bills API, from one Flutterwave balance?
2. Fees per transfer and per airtime purchase, and any minimum amounts.
3. Bulk payout limits and how fast payouts arrive.
4. What business documents and compliance checks you need to onboard us for this use case.
5. Mobile money and bank payout support in Ghana, Kenya and South Africa for our next phase.

Thank you,
[Your name]
[Company name, phone, website]
```

### Tremendous

```text
Subject: Global payouts API for a mobile game's prize winners

Hello Tremendous team,

I'm building Globe Rush, a free-to-play skill puzzle game. Adult players can win small sponsor-funded cash prizes. We launch in Nigeria and plan to expand to India, the Philippines, Indonesia, Brazil, Europe and North America.

We'd like to send winners PayPal, gift card or prepaid card payouts through your API, in amounts often under $5.

Could you confirm:
1. Which payout options are available in those countries, and in Nigeria?
2. Fees for PayPal International and other premium options, and any minimum amount per payout.
3. Whether payouts to winners of free skill competitions are an approved use case.
4. Onboarding and verification requirements for our business.

Thank you,
[Your name]
[Company name, phone, website]
```

### Reloadly

```text
Subject: Airtime API for prize payouts in multiple countries

Hello Reloadly team,

I'm building Globe Rush, a free-to-play skill puzzle game. Adult players can win small sponsor-funded prizes, and many would like them as mobile airtime. We launch in Nigeria and plan to expand to Ghana, Kenya, South Africa, India, the Philippines, Indonesia and Brazil.

Could you confirm:
1. Local-currency airtime coverage in those countries and the smallest top-up amount in each.
2. Pricing, discounts and any fees per top-up.
3. How we fund the wallet, and in which currencies.
4. Whether rewards for skill-game winners are an approved use case, and what onboarding checks you need.

Thank you,
[Your name]
[Company name, phone, website]
```

## Ad and offerwall emails

Be upfront about the cash prizes in every email. A written "yes" protects the account from being banned later.

### AppLovin

```text
Subject: Policy check before integrating MAX — skill game with sponsor-funded cash prizes

Hello AppLovin team,

I'm building Globe Rush, a free-to-play mobile puzzle game launching in Nigeria (Android first), and I'd like to use AppLovin MAX.

How the game works:
- Rewarded video ads give only in-game boosts and cosmetic items (extra time, hints, avatars). Watching an ad never earns cash or points that convert to cash.
- Separately, adult players can win small cash prizes for top skill scores and earn small capped points from play. Sponsors fund the prizes, and entry is always free.
- Interstitial and banner ads show between rounds.

Could you confirm in writing:
1. Is this setup allowed under your publisher policies?
2. Typical rewarded and interstitial eCPM ranges for Android traffic in Nigeria.
3. Any requirements for apps that pay real-money prizes.

Thank you,
[Your name]
[Company name, phone, website]
```

### Adscend Media

```text
Subject: Offerwall for a rewards game in Nigeria — fill and payouts

Hello Adscend Media team,

I'm building Globe Rush, a free-to-play mobile puzzle game launching in Nigeria (Android). Players earn Reward Points that adults can cash out by bank transfer or airtime. We'd like to add your offerwall as one way to earn points.

Could you share:
1. How many offers and surveys are typically available to Android users in Nigeria, and average revenue per completion?
2. Your revenue share and payment terms for publishers.
3. Whether cash-redeemable points are allowed (your help centre suggests yes) and any rules on how we present them.
4. Your fraud and reversal policy, and how reversals are reported to us.
5. Coverage in Ghana, Kenya, India, the Philippines and Brazil for later.

Thank you,
[Your name]
[Company name, phone, website]
```

### BitLabs

```text
Subject: Survey offerwall for a rewards game in Nigeria (Flutter app)

Hello BitLabs team,

I'm building Globe Rush, a free-to-play mobile puzzle game built in Flutter, launching in Nigeria. Adult players earn Reward Points they can cash out by bank transfer or airtime. We'd like to add BitLabs surveys.

Could you share:
1. Survey availability and average revenue per completion for Nigerian users.
2. Revenue share and payment terms.
3. Confirmation that cash-redeemable points are allowed.
4. Screen-out rewards, reversals and fraud rules.
5. Whether your Flutter plugin is current and supports Android 7.0 (API 24) and up.

Thank you,
[Your name]
[Company name, phone, website]
```

## Lawyer brief

Send this with `prd.md` to a Nigerian lawyer who knows gaming and fintech. Ask for written answers and a quote before they start.

### Background to send

```text
Globe Rush is a free-to-play mobile puzzle game launching in Nigeria (Android). Key facts:

- All modes are skill based (timed puzzles scored by speed and accuracy). No chance elements, no paid entry, no deposits.
- Rewarded video ads from ad networks give only in-game boosts and cosmetic items. Those ad views never earn cash.
- Adults (18+) can win small cash prizes for top skill scores. Brands sponsor the prize pools. Entry is always free. A future Live Arena (5-minute live contest twice a day) works the same way.
- Adults can earn small, capped Reward Points from play, streaks and challenges.
- Adults can earn Reward Points by completing third-party offers (surveys, app trials) through an offerwall partner.
- Planned: brands pay us directly to show their videos, and watching credits Reward Points (switched off until you advise).
- Reward Points can be withdrawn as bank transfer (including OPay and PalmPay accounts) or airtime through a licensed payment provider (Flutterwave), above a minimum amount, after a review window.
- One-level referral bonus, paid only after the new player is verified and active, never tied to anyone paying.
- v1 is for adults only (18+): an under-18 answer at sign-up closes the new account and keeps no phone number. The app also has an XP-only mode for under-18s (no cash ever), switched off; we would only switch it on with your approval. A later kids mode would route any money through a guardian account.
- We collect phone numbers, device IDs, gameplay data and payout details.
```

### Questions

1. Do free-entry, sponsor-funded skill prizes fall under lottery, gaming or promotional-competition law in Nigeria? Do we need a licence or permit, and from which authority (federal or state)?
2. Does the answer change for Daily Puzzle prizes (one attempt per day), Quick Round weekly leaderboards (unlimited attempts) and a future Live Arena (5-minute live contest twice a day with sponsor prizes)?
3. Do sponsor-branded prize pools need any approval or specific terms (e.g. consumer promotion rules)?
4. Is holding player Reward Points before withdrawal a regulated stored-value or e-money activity, or is it covered because a licensed provider makes the payouts?
5. What identity checks are required before paying a player (phone only, name match, BVN/NIN), and at what amounts? (Decision S2.)
6. Are offerwall earnings that convert to cash allowed, and do they change our status? The same for videos a brand pays us to show directly, where watching credits Reward Points (decision E8), and for small capped points earned from play, streaks and challenges.
7. Is a one-level referral bonus with no payment requirement safe from pyramid or referral-scheme rules?
8. What do we need to comply with the Nigeria Data Protection Act for this data, including consent, storage location and appointing a data protection officer?
9. We launch adults only (18+) with a self-declared birth month and year. Is a self-declared age gate enough under the NDPA, or are stronger checks needed? What would a guardian-linked kids mode require?
10. Tax: do we withhold or report anything on player prizes, and how is our own revenue taxed?
11. Which company structure and registrations do we need before launch?
12. Which terms of service, prize rules and privacy policy clauses should we have, and can you draft them?
13. v1 requires players to be 18 or over, because under the NDPA a child's data needs verified parent or guardian consent. When an under-18 answers the age question we close the new account straight away and keep no phone number (only an audit entry with the account id and the age limit). Is that the right handling? If we later want 13–17-year-olds to play for XP only (no cash, no Reward Points ever), what consent and checks would we need?
14. Ad-earned boosts: a rewarded ad can give +10 seconds or a hint, but a round using one earns XP only, with no Reward Points and no prize rank. A "streak save" boost keeps a streak alive but pays no streak bonus for that day. Does this keep cash rewards legally separate from ad viewing and purely skill based, or is more needed?
15. Airtime payouts go only to the player's own verified sign-up phone number, with no name match (bank payouts do have a name match). Is that a sufficient check for airtime, and above what amount would more be required?
16. Points earned before a Game Over count; after watching a video to continue, the rest of the round earns XP only. Does this keep rewards separate from ad viewing?
17. Is a ₦1,000 referral reward, paid only after the friend verifies their phone and plays on 3 different days, allowed?
18. When a player deletes their account with points below the minimum payout, we warn them and the points are forfeited (recorded in our ledger). At or above the minimum we offer "Withdraw first". Is forfeiting a small balance on deletion allowed, and what must the warning say?
19. In the bank picker, may we show each bank's logo beside its name (OPay, PalmPay, Moniepoint, Kuda, GTBank, Access Bank, Zenith Bank, First Bank, UBA), so players pick the right bank to be paid into? The logos are the banks' trademarks; we would show them only to identify where the player's money goes, never to suggest a partnership. Do we need each bank's written permission, and must the logo files come from the bank (brand kit) rather than its website? Until you answer, every bank shows a coloured circle with its initials (flag `bank_logos`, off).

20. Please review the player-facing Help & FAQ and Privacy summary below (draft wording, in the app now). Is anything inaccurate, missing or risky under the Nigeria Data Protection Act or consumer rules? In particular: is the privacy summary enough until the full Privacy Policy is ready, may we say "as the law requires" about keeping payment records after deletion, and how quickly must we answer a request for a copy of a player's data? The numbers shown come from our settings and can change (daily cap 300 RP, review 24 hours, first withdrawal 72 hours, network records 90 days).

```text
HELP & FAQ

Quick answers to common questions. Tap a question to see the answer.

Q: How do I earn Reward Points?
A: You earn a few RP from rounds, streaks and challenges, up to 300 RP a day. Prize pool wins are extra and don't count toward this limit.

Q: Why are my points pending?
A: New RP waits 24 hours while we check it, then you can withdraw it. Your very first withdrawal also waits 72 hours. This keeps everyone's points safe.

Q: Do videos give me points?
A: No. Watching a video gives you a boost, like +10 seconds or a hint, or a new look. A round where you use a boost earns XP, not RP, and doesn't count for prizes.

Q: How do I cash out?
A: Open Wallet and tap Cash out. You can get a bank transfer (OPay and PalmPay count as banks) or airtime. Airtime only goes to the phone number you signed up with. Bank transfer has a higher minimum.

Q: What is the smallest amount I can withdraw?
A: The minimum amounts will show here before withdrawals start. Bank transfers will have a higher minimum than airtime. (Once set: "₦[amount] for airtime and ₦[amount] for a bank transfer. Bank transfers have a higher minimum because of the bank's charges; we pay the airtime charges for you.")

Q: How long does a withdrawal take?
A: Every withdrawal is checked for safety first, usually within 24 hours (your very first one waits a little longer). After that, airtime usually arrives within minutes and bank transfers within a day. You can follow each step in Wallet.

Q: My withdrawal was returned. What now?
A: If a payment can't be completed, your RP goes back to your wallet by itself. Check your account details and try again.

Q: Why is RP worth different amounts in other countries?
A: What RP is worth follows what advertisers pay in each country, so it can be very different from place to place, sometimes ten times different. Your wallet always shows what your RP is worth in naira.

Q: My account is being reviewed. What does that mean?
A: Sometimes we take a closer look at an account to keep things fair for everyone. You can keep playing and earning XP. A person checks, usually within a day or two, and then everything carries on as normal.

Q: Can I play without internet?
A: Yes. Quick Rounds work offline. Your XP shows straight away, and anything else is added once you're back online and your rounds are checked. Offline rounds don't count for prizes.

Q: What is the Daily Puzzle?
A: One puzzle for everyone in the world, new every day at 1:00 am Nigeria time. You get one scored try, and the fastest correct answers rank highest.

Q: Who can play?
A: Globe Rush is for adults aged 18 and over for now. Cash rewards and prizes are for adults only.

Q: Can I make the game easier to read or calmer?
A: Yes. In Profile, turn on Large text for bigger words and buttons, or Calm mode to practise without a timer, with softer effects and fewer ads.

Q: How do I report a problem?
A: Email us at the address below. Tell us the last 4 digits of your phone number and what happened; a screenshot helps. We will never ask for your PIN, password or SMS code.

Still need help? Email us and we'll reply as soon as we can. Tell us the last 4 digits of your phone number so we can find your account. (support@playgloberush.com)
We will never ask for your PIN, password or SMS code. Never share them with anyone.

PRIVACY AND DATA

A short, plain summary of what Globe Rush keeps about you, and why.

What we keep:
- Your phone number: To sign you in with a code by SMS, and to send airtime only to you.
- Your age: Only your birth month and year, to check you are 18 or over. If you are under 18, we close the new account and don't keep your phone number.
- How you play: Your rounds, answers and timings, so our server can score them and keep the game fair.
- Fair-play checks: A scrambled code for your phone and for your internet address, so one person can't run many accounts. Address codes are deleted after 90 days.
- Payout details: Only when you add a bank account. We check the account name with your bank, and the app shows only the last 4 digits.
- Simple counts: A few events, like "round finished", sent only to our own server, with no names or phone numbers. We use no other analytics companies.
- Crash reports: If the app crashes after you sign in, a report with your phone model and what went wrong goes to Google Firebase Crashlytics, with no name or phone number, so we can fix it.
- Ads: Google AdMob shows the ads and may use your phone's advertising ID to choose them. Watching ads never earns points or cash.

What we never do:
- We never sell your data.
- We never ask for your contacts, photos, camera, microphone or location.
- We never show your phone number to other players. Leaderboards show only the name you choose.

Your choices:
- A copy of your data: Email us to ask for a copy of your data, or to correct it.
- Delete your account: This removes your name and phone number. Records of points and payments are kept without them, as the law requires.

This is a short summary. The full Privacy Policy will be added here before launch.
```

When the answers come back, update rows S1, S2, E2, E4 and E8 and the minimum age in `decisions.md` and `CLAUDE.md`, and the Regulation risk in `prd.md`.
