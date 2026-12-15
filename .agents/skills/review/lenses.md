# Review lenses

## Common rules

Assume there are holes until argued otherwise with evidence. No praise. Do not cover other
lenses' angles.

**Read-only:** no file writes, no commits, pushes or PR comments, no branch checkout (use
`git show origin/<branch>:<file>`), no `npm run build` (it can overwrite `environment.ts`), no
calls to Google. Allowed: unit tests, `tsc`, lint.

Read `REVIEW.md` first. Do not report style or formatting.

Each finding is **VERIFIED** (read at `file:line`, or run and observed) or **INFERRED**. A
finding without `file:line` is a Question.

Severity: **Blocker** (wrong behaviour, data loss, security problem, mandatory standard
violation), **Major** (probable bug or significant gap), **Minor**, **Question**.

### Output (fixed, the merge depends on it)

```markdown
## LENS: <name>

### Findings
| Severity | File:line | Finding | Evidence | Status |
|---|---|---|---|---|

### Rules I could not evaluate
| Rule | Why | What it would take |
|---|---|---|

### What I ran
- **Commands:** <or "nothing">
- **On what data:** <or "none">
```

Return empty tables when there is nothing.

## L1 · Correctness and money math

Bugs with a concrete failing case: which input or state gives which wrong output. Look at
rounding and floating point sums, sign of income vs expense, filters that miss `deletedAt`,
nested or split records counted twice, date edges (month length, midnight, period boundaries,
the period start day and hour). For each acceptance criterion, say how it could still fail:
double tap, empty state, huge file, edit after sync. Do the specs test the criterion or only
the happy path?

## L2 · Data, sync and runtime seams

What neither the compiler nor a unit test sees:

- A mutation that does not bump `updatedAt` is lost on the next sync.
- A new field missing from `Stored*`, `to*` / `from*` or the sync payload.
- Hard deletes that resurrect from another device.
- Data already stored in the old shape, with no migration.
- A write that skips the service path that keeps account balances or goal amounts in step.
- Zoneless: async updates without `markForCheck()`; subscriptions without `takeUntil`.
- Every other consumer of a changed util or service: `grep` for callers not in the diff.
- Web vs native differences (popup, deep link, file download, notifications).

## L3 · Security — conditional

Read `security.md` and answer its points with `file:line`.

## L4 · Business rules and scope

Read the module skills passed in and the ones they reference, then the request. Does the code do
what the rule says? What the request asks **and nothing more**? Which documented rule appears
nowhere in the code? Any out-of-scope feature from `AGENTS.md` coming back? Report differences
between request, skill and code as Questions with a row in the *Discrepancies* format.
