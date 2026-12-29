---
name: import-rules
description: Rules for importing bank statements (Santander PDF, Lemon Card PDF, MercadoPago CSV) and Moneta's own CSV, including duplicate detection and category suggestion. Use when a task involves statement parsing or imports.
---

# Imports — rules

Code: `services/statement-import.service.ts`, `*-parser.service.ts`, `csv.service.ts`,
`core/utils/duplicate-transaction.util.ts`, `category-suggestion.util.ts`,
`currency-parse.util.ts`.

- `.csv` goes to MercadoPago. `.pdf` is identified by the bank's boilerplate text, never by a
  bare "lemon" or "santander" (they appear in transfer descriptions).
- Santander uses Argentine numbers (`1.981,00`), Lemon US style (`3,040.00`).
- Lemon foreign purchases with only a dollar figure arrive with amount 0 for the user to fill.
- MercadoPago investment returns (credits with no payment method nor business unit) become one
  income per budgeting period (`core/utils/returns.util.ts`), id `mp-returns-YYYY-MM`, one line
  item per day. Re-importing keeps the larger total of each day, so it never duplicates.
- "No contar" stores the movement with `excluded: true`: it counts in no total, balance or budget.
- A row without category is filed under "Sin categoría" (fixed ids, `system-categories.util.ts`).
- Duplicates: same statement reference, or same type, day and amount within 1, or (for rows
  without amount) day and merchant word. Each existing transaction covers one row only.
- Duplicates and zero amounts are excluded by default. Commit needs only the amount;
  account is optional.
- A bill is suggested only if exactly one active bill matches the category within 25 %.
- Moneta's own CSV import (`csv.service.ts`) is a separate path.

Real statements contain personal data: never commit one as a fixture. Specs use invented lines.
