# Admin console

Plain HTML, CSS and JavaScript (no build step, no packages), served by the API
at `/admin-ui` and calling the `/admin/*` JSON endpoints. Prompt 14, decision T13.

- Sign in with email and password, then a 6-digit authenticator code.
- Roles: viewer (read), reviewer (also withdrawals, freezes, risk flags),
  admin (also config, prize pools, sponsors, finance, adjustments, staff).
- Every change is written to the audit log.

Create the first admin from `server/`:

    npm run staff:create -- you@example.com admin

It prints a one-time password and an authenticator key once.
