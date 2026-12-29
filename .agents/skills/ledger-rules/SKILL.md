---
name: ledger-rules
description: Rules for Moneta transactions, splits, sub-transactions, line items, accounts, balances, transfers, categories and goals. Use when a task changes how money is recorded, counted or displayed.
---

# Ledger — rules

Code: `services/transaction.service.ts`, `account.service.ts`, `goal.service.ts`,
`category.service.ts`, `core/utils/transaction-nesting.util.ts`, `split-lines.util.ts`,
`line-items.util.ts`.

## Transactions

- `amount` is positive; `type` (`income` / `expense`) gives the sign.
- **Split:** two or more records sharing `splitGroupId`. Editing a split deletes the group and
  recreates it.
- **Nested:** children have `parentId` and `parentEffect` (`add` / `subtract`). The parent's
  `nestedCounting` is `parent` (only the parent counts, at its net) or `separate` (each child
  counts on its own). The net must be greater than 0. Deleting a parent deletes its children.
- Line `items` are informational: they do not affect totals.
- Aggregates (balances, budgets, dashboard) read `effectiveTransactions` (`getAll()`); the list
  screen reads `getAllNested()`.

## Balances

- `balance` = `openingBalance` + transactions + transfers + `saved` goal rollovers
  (`core/utils/account-balance.util.ts`). Editing the balance by hand changes `openingBalance`.
- Locally `balance` is kept up to date incrementally: `TransactionService.commit` applies the
  difference; transfers and rollovers go through `AccountService.adjustBalance`. A new kind of
  movement must be added to `accountMovements` or a sync discards it.
- `adjustBalance` does not bump `updatedAt`: a movement is not an edit of the account.
- `updateCategoryMany` skips `commit` on purpose: category does not affect balances.
- A transaction without `accountId` affects no balance.
- Transfers move balance between accounts and are not income or expense.
- Goal `currentAmount` = `openingAmount` + contributions (`core/utils/goal-amount.util.ts`), with
  the same rules as balances: a manual edit changes `openingAmount`, `adjustAmount` does not bump
  `updatedAt`.

## Categories and defaults

- Categories are typed `income` or `expense`. First run seeds "Salario" and "Almacén" with
  fixed ids so two devices do not duplicate them.

Account UI is hidden while `ACCOUNTS_ENABLED` (`core/utils/features.ts`) is false: no account fields,
filter, net worth or `/accounts`, and goal allocations need no account. Stored accounts are kept.

Excluded records (`excluded: true`, "No contar") and their children are dropped by
`effectiveTransactions`, so they count in no total.
