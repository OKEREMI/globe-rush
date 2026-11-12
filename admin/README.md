# Admin console

Plain HTML, CSS and JavaScript (no build step, no packages), served by the API
at `/admin-ui` and calling the `/admin/*` JSON endpoints. Prompt 14, decision T13.

- Sign in with email and password, then a 6-digit authenticator code.
- Roles: viewer (read), reviewer (also withdrawals, freezes, risk flags,
  staff notes), admin (also config, prize pools, sponsors, finance,
  adjustments, exports, staff).
- Every change, export and sign-in is written to the audit log. Passwords and
  authenticator keys never are.
- Staff are signed out after 15 minutes without activity.
- The risk score only holds or pauses; a person always decides (see below).

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page shell |
| `core.js` | Requests, plain-English errors, messages, confirmation boxes |
| `table.js` | Tables: search, filters, sorting, pages, dates, exports |
| `app.js` | The pages |
| `style.css` | Globe Rush colours and fonts (from `docs/design/tokens.json`) |
| `fonts/` | Fredoka and Inter, SIL Open Font License (licence files alongside) |
| `tools/` | Screenshot harness only; never served |

## Metrics

**Metrics** (any staff role) shows, for the chosen Lagos days: active players, new players, rounds, rewarded videos, RP earned, ad income per active player, payouts and the payout ratio (target 40% or less; sponsor money is shown separately), invites joined, qualified and blocked, and return on day 1, 7 and 30 by sign-up day, including players who never withdrew. Everything comes from our own records; money comes only from server records. See `docs/analytics-plan.md`.

## Reviewing risk (fair play)

The server gives each player a **risk score** (0–100) from their open flags
(device farms, robotic timing, impossible scores, shared payout accounts, ad
bursts, referral rings, and weak network signals). It only ever does two
things by itself:

- **On hold** (score 40+): withdrawals and prize places wait for a person.
- **Earning paused** (score 70+): RP is held back; the player keeps playing
  and earning XP.

Nobody is banned automatically. Players never see the reasons: their wallet
just says some points are on hold while we check, and a withdrawal says it is
being reviewed.

**Network signals are weak.** Many people in Nigeria share one mobile network
address, so those flags add at most 15 and can never hold or pause anyone on
their own.

How to review (Menu → *Risk review*, highest score first):

1. Open the player. The Risk section shows the score, how it was built, every
   flag with its reasons, and any withheld RP.
2. Check the evidence: their devices (and other accounts on them), payout
   accounts, withdrawals, ledger, notes, and their play history.
3. Decide:
   - **Clear player** (reviewer or admin) when it was a false alarm, for
     example a family sharing one phone. All open flags are resolved and any
     withheld RP is credited to them once (pending 24 hours). Say what you
     checked: it goes in the audit log.
   - **Drop withheld RP** (admin only) when the points should not be paid,
     for example a confirmed device farm. They never reach the ledger. Give
     the reason.
   - **Freeze wallet** stays a separate, manual step for serious cases.
   - **Resolve** a single flag when only that one was wrong; withheld RP still
     waits for Clear or Drop.
4. Add a staff note explaining the decision, so the next reviewer knows.

The weights and thresholds are in Country config (`risk`), and the rate
limits in `rate_limits`.

## Passwords

Rules (shown on screen and checked by the server):

- at least 12 characters;
- not a common password (like `Password123` or `qwerty`), not a simple run
  (`123456789012`, `abcdefghijkl`), and not your email name;
- different from your current password.

Three or four unrelated words with a number work well, for example
`Mango-Lagoon-Kettle-42`.

**Temporary passwords.** A new login, and any password an admin resets, is
temporary: at the next sign-in the console asks for a new password, and
nothing else works until it is changed.

**Changing your own password.** Menu → *Change password*. You need your
current password and a fresh code from your authenticator app. Any other
place you are signed in is signed out.

**Forgotten password.** Ask another admin: Staff → *Reset password* on your
row. They see a temporary password once, on screen, and give it to you in
person or by phone. You are signed out everywhere and must change it at the
next sign-in. Nobody can reset their own password this way.

**Never** send a password or an authenticator key by WhatsApp, SMS, email or
any chat, and never paste one into a support ticket. Nobody at Globe Rush
will ask you for your password.

## Lost or replaced authenticator phone

1. Tell another admin straight away (in person or by phone). Your login
   still needs a code, so nobody can use it without the old phone; if the
   phone may be in someone else's hands, say so.
2. The other admin checks it is really you (a call to your known number, or
   in person), then opens Staff and presses *Reset 2FA* on your row.
   - Your old codes stop working at once and you are signed out everywhere.
   - They see, once, a new authenticator key (and link) and a temporary
     password. They give these to you in person or by phone, not in a chat.
   - The audit log records who reset whose authenticator, and when (never
     the key or password).
3. On your new phone, add the key in Microsoft Authenticator (*Add account →
   Other account → Enter code manually*), sign in with the temporary
   password, and choose your own password when asked.
4. The other admin checks the audit log (filter *Changed: Staff*) for
   anything done with your login since the phone was lost.

Nobody can reset their own authenticator in the console.

**If no other admin can help** (for example, the only admin lost their phone
or password), someone with access to the server runs, from `server/`:

    npm run staff:reset -- you@example.com --out /path/to/file.txt          # new temporary password
    npm run staff:reset -- you@example.com --out /path/to/file.txt --2fa    # also a new authenticator key

The details go only into that file (readable only by its owner), never to the
screen. Hand it over in person, then delete it. The reset is audited as
`cli`.

## First admin

From `server/`:

    npm run staff:create -- you@example.com admin --out ~/first-admin.txt

The temporary password and authenticator key go only into that file
(readable only by its owner), never to the screen, so they don't end up in
terminal or server session logs. Change the password at the first sign-in,
then delete the file.

## Login codes (staging only)

While there is no SMS provider, the staging server prints each login code
in its log instead of sending it. **Login codes** lists the codes sent in the
last 15 minutes (masked phone, code, time sent, expiry; newest first,
refreshed every 10 seconds) so you can read a code to a pilot tester.

- Reviewers and admins only. Every view is written to the audit log
  (`view_login_codes`).
- Only phones are masked (e.g. `0803•••4521`); full numbers are never stored
  for this page. Codes are kept in Redis for 15 minutes, at most 100.
- The page and its route exist only when `APP_ENV=staging` **and** the
  SMS provider is the dev one (no Infobip key). In production, or once the
  Infobip key is set, the route is never registered and the menu item never
  appears (tested in `login-codes.test.ts`).
- Check the tester's number before you read out a code: ask them for the
  last four digits.

## Screenshots

`tools/make-screens.sh <folder under /mnt/c/...>` renders every page with
sample data (desktop and phone width) using Chrome on Windows.
