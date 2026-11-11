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

    npm run staff:create -- you@example.com admin

It prints a temporary password and an authenticator key once, on the
server's screen. Run it yourself on the server, so it never passes through a
chat. Change the password at the first sign-in.

## Screenshots

`tools/make-screens.sh <folder under /mnt/c/...>` renders every page with
sample data (desktop and phone width) using Chrome on Windows.
