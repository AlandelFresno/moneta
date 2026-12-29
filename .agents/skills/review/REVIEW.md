# REVIEW.md — what counts as a failure in Moneta

Does not repeat the standard in `AGENTS.md`.

| Module | A failure is… |
|---|---|
| Ledger | a balance that no longer matches its movements, an amount counted twice or not at all |
| Sync | data lost, duplicated or resurrected after merging two devices |
| Periods and budgets | spend assigned to the wrong period, a past period's target or budget silently changed |
| Bills | a paid period shown as due, an unpaid one hidden, a payment without its transaction when one was asked |
| Import | a movement skipped, duplicated, with the wrong sign, date or amount |
| Auth | a token or credential leaked, or sent to a host other than Google |
| Stored data | data from the previous version that no longer loads |

**Not reviewed:** `package-lock.json`, `dist/`, `android/`, `ios/` generated files, style and
formatting.

**Reporting:** each finding has `file:line` and a concrete failing case. At most five Minors.
Report a repeated pattern once with all its places. Something already in `origin/dev` that the
change does not worsen is Minor, tagged `pre-existing`. Start with the count by severity.
