---
name: bills-rules
description: Rules for Moneta recurring bills (shown as "Servicios"), their payments, due dates, overdue periods and notifications. Use when a task involves bills, payments or due dates.
---

# Bills — rules

Code: `services/bill.service.ts`, `bill-notification.service.ts`,
`core/utils/bill-match.util.ts`. See `ledger-rules` for the transaction a payment creates.

- Periods: weekly, monthly, yearly, anchored on `dueDate`. A monthly day past the month's end
  clamps to its last day. Weeks run Sunday to Saturday.
- Nothing is due before the anchor date. Changing the anchor never alters past payments, and
  history keeps payments made before it.
- A payment covers `periodDueDate`; without it, the period of `paidDate`.
- Paying several periods creates **one** transaction; each payment records an equal share.
- A payment can be marked without a transaction (someone else paid).
- A bill finishes after `endDate` or after `totalInstallments` payments. `active: false` is a
  manual pause, independent of that.
- A transaction is linked to at most one bill; relinking removes the previous payment.
