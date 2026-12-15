---
name: periods-rules
description: Rules for Moneta budgeting periods, budgets, goal rollovers and the savings plan. Use when a task involves period start day, period boundaries, budgets, rollovers, savings targets or dashboard date ranges.
---

# Periods, budgets, savings plan — rules

Code: `core/utils/period.util.ts`, `savings-target.util.ts`, `services/budget.service.ts`,
`savings-plan.service.ts`, `period-settings.service.ts`.

## Periods

- Start day 1–28, start hour 0–23.
- A transaction marked `isPeriodStart` (e.g. the salary) sets the real start of that period;
  with several in one period the earliest wins. Marking one unmarks the others of its period.
- A period ends 1 ms before the next one's real start: no gaps.
- A period is labelled by the month its nominal start falls in; the label ignores markers.
- The savings plan's open period stays open past the nominal boundary until the next marker.

## Budgets

- One per label month; saving upserts.
- Category plus goal allocations cannot exceed the total.
- Missing months are copied forward from the latest budget. If the latest one is deleted,
  budgeting is paused and nothing is created.
- Goal allocations of past periods are resolved once: `kept`, `transferred` (account to
  account) or `saved` (leaves the account, becomes a goal contribution).
- Progress thresholds: warn at 80 %, over at 100 %.
- Suggested amounts come from past budgeting periods (markers included), not calendar months.

## Savings plan

- One plan, fixed id. Targets are period-scoped: changing the target applies from the current
  period on and never rewrites earlier ones.
- Income is the override, else the average of up to 3 previous periods with income, else the
  current period's income.
