# Test-only values on the staging server (lawyer demo, November 2026)

**TEST ONLY. FAKE NUMBERS. NOT DECISIONS.** These exist only on the staging
server so the Wallet shows money and a withdrawal can be started in a demo.
The real values stay open decisions (`TBD_RP_RATE_NG`, `TBD_MIN_PAYOUT_NG`,
and later the USD rates). Never copy them into production or into a migration.

| What the demo needs | Test value | Country config line today (before the USD change) |
| --- | --- | --- |
| RP to USD | 1 RP = $0.01 | (no USD setting yet; folded into the next line) |
| USD to NGN | $1 = ₦1,500 | (no USD setting yet; folded into the next line) |
| RP to naira (the two above together) | 1 RP = ₦15 = 1,500 kobo | `"rp_to_minor_unit_rate": { "rp": 1, "minor_units": 1500 },` |
| Minimum payout | $0.05 = ₦75 = 7,500 kobo, both methods | `"min_payout": { "bank": 7500, "airtime": 7500 },` |
| RP review window | 1 hour | `"review_window_hours": 1,` |
| First-withdrawal wait | 1 hour | `"first_withdrawal_hold_hours": 1,` |

Set by the owner in the admin console (**Country config → NG → Publish new
version**). Every published version is kept and audited.

## Things to know for the demo

- The review window is fixed when RP is earned (the ledger never changes a
  row). RP earned **before** the change still waits 24 hours; play a few
  rounds **after** publishing, and that RP is available an hour later.
- 5 RP = ₦75 = the minimum. The Wallet shows naira only until the USD change
  is built.
- Staging has no Flutterwave keys, so payouts go to the mock provider: a
  withdrawal can be started, reviewed and "paid" in the console, but no real
  money moves.
- Use airtime to the sign-up phone for the simplest demo (bank needs a name
  match).

## Putting it back after the meeting

Publish a new version with the old lines:

```
"rp_to_minor_unit_rate": null,
"min_payout": { "bank": null, "airtime": null },
"review_window_hours": 24,
"first_withdrawal_hold_hours": 72,
```

Then in **Withdrawals**, reject any open test withdrawal (that reverses its
debit). RP already credited stays in the test accounts; that's fine on staging.
