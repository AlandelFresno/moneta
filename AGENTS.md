# AGENTS.md — Moneta

Single entry point for any coding agent (Claude Code, Cursor, Codex, Copilot, Gemini…) and for
any person working on the repo. Tool-specific notes live in each adapter (`CLAUDE.md`,
`.github/copilot-instructions.md`). How the harness works: `.agents/README.md`.

## Project

Moneta — Angular + Capacitor personal finance app (accounts, transactions, categories, bills,
budgets, goals, savings plan, statement import, dashboard, Google Drive sync). Runs on web,
Android and iOS. There is no backend: data lives on the device (`localStorage` and
`@capacitor/preferences`).

## Stack

- Angular 20, standalone components only — **no NgModules**
- Control flow: `@if` / `@for` / `@switch` — never `*ngIf` / `*ngFor`
- PrimeNG + Tailwind CSS
- RxJS, Capacitor (android/ios)
- Zoneless — use `ChangeDetectorRef.markForCheck()` / `detectChanges()` when needed

## Folder structure

```
src/app/
  core/         # types, utils — no components
  pages/        # routed, standalone feature components (one per folder)
  shared/       # reusable UI components, directives
  services/     # domain services, providedIn: 'root'
```

One component per folder: `.ts` + `.html` + `.scss`. Everything lives under `src/app/` (no
top-level `src/pages`, `src/services`, `src/models` or `src/components`).

## Commands

```bash
npm start                                              # http://localhost:4200
npx ng build                                           # production build
npx ng test --watch=false --browsers=ChromeHeadless    # unit tests (Karma + Jasmine)
npx tsc --noEmit -p tsconfig.app.json                  # types, app
npx tsc --noEmit -p tsconfig.spec.json                 # types, specs
npm run build:mobile                                   # ng build + cap sync

git diff origin/dev...HEAD | .agents/scripts/lint-diff -   # code standard over a diff
.agents/scripts/install-hooks.sh                           # installs the pre-commit hook
```

`npm run build` runs `scripts/generate-env.mjs` first, which **overwrites**
`src/environments/environment.ts` when any `GOOGLE_*` variable is set (a partial set blanks the
rest). To only check that the app builds, use `npx ng build`.

## Code standard (MANDATORY)

Source of truth for reviews. Gradual adoption (boy-scout rule): each change leaves the files it
touches compliant; nothing is rewritten in bulk. `.agents/scripts/lint-diff` checks what can be
checked by pattern.

### Language

- Code, comments and commits in **English**.
- **Spanish** only in user-visible strings: labels, toasts, validation messages.

### Types and reuse

- **Never use `any`.** All types explicit: interfaces, DTOs, service signatures, return types.
- **No duplication.** Before writing a method, model or component, search for an existing one.
  One model per domain entity, one service per domain, shared UI in `shared/`, utilities in
  `core/utils/`.
- Models live in `core/types/<domain>.types.ts` or the service file, never inline in components.

### Services and state

- Every service method returns `Observable<T>` with an explicit generic — never
  `Observable<any>`. No bare `.subscribe()` for one-shot calls: use `lastValueFrom` in `async`
  methods.
- Long-lived subscriptions use `takeUntil(this.destroy$)` (Subject + `ngOnDestroy`).
- Debounce inputs with `debounceTime` + `distinctUntilChanged`, not `setTimeout`.
- Query params with `HttpParams`, never string concatenation.

### Data

- Every synced entity has `id`, `createdAt`, `updatedAt` and optional `deletedAt`. Deletes are
  soft; every mutation bumps `updatedAt`. See `sync-rules`.
- **No legacy shims**: no deprecated or optional fields for old data shapes, no `resolveXxx()`
  runtime fallbacks. If stored data changes shape, write an explicit one-time migration.

### Comments

- Only when the *why* is not obvious (hidden constraint, workaround, subtle invariant). Never
  explain *what* the code does.
- No issue or ticket numbers in code comments; that context goes in the commit or PR.

### Git

- One PR = one topic. Branch from `dev`, PR against `dev`.
- Conventional Commits in English, one line: `type: description`.
- **No attribution.** Never add `Co-Authored-By` or any AI tool mention to commits or PRs.

## Domain scope

In scope: Transactions (with splits, nested sub-transactions and an amount calculator),
Categories, Bills (recurring), Budgets, Accounts + transfers, Goals, Savings plan, Statement
import, Dashboard/Analytics, Google Drive sync. Amounts are plain ARS — no multi-currency, no
rate conversion.

**Out of scope — do not bring back without an explicit request:** exchange rates /
multi-currency, fuel log, vehicle, billing / Monotributo.

## Working with an agent

Flows are skills in `.agents/skills/`. If your tool does not load skills on its own, open the
`SKILL.md` and follow it.

| When | Skill | What it does |
|---|---|---|
| Fixing a bug or building a feature or chore | `resolve-issue` | loads module rules, analyses, asks for plan approval, implements |
| Before offering a commit, push or PR | `verification` | closing checklist and evidence report |
| Reviewing a PR, branch or diff | `review` | standard lint + independent lenses + verdict |
| Committing | `commit` | one-line commits, no attribution, confirmed first |

### Limits for any agent

- **Never** commit, push or open a PR without explicit confirmation.
- Someone else's PR is reviewed **read-only**.
- Never overwrite `src/environments/environment.ts` or print its values. Never read or write
  the user's real Google Drive data to test something.
- If a request is ambiguous or clashes with a module rule, ask before implementing. Never
  complete a business rule by analogy.

## Module rules

Before touching or reviewing a module, read its skill **and the ones it references**.

| Request mentions | Skill |
|---|---|
| sync, Drive, backup, JSON import/export, merge, tombstone, OAuth, new entity | `sync-rules` |
| transaction, split, sub-transaction, items, account, balance, transfer, category, goal | `ledger-rules` |
| period, start day, budget, rollover, savings plan, target | `periods-rules` |
| bill, service, payment, due date, overdue, installment | `bills-rules` |
| statement, import, Santander, Lemon, MercadoPago, CSV, PDF, duplicate | `import-rules` |

Path: `.agents/skills/<skill>/SKILL.md`. A new or changed rule is written into the module skill
in the same change.

## Discrepancies between sources

The request says what the system **must** do, the code says what it **does today**, and the
module skill is a **summary** that may be stale.

- Check a skill rule in the code before relying on it. The skill guides; it is not evidence.
- Never resolve a discrepancy silently. Present it to whoever is working and stop the affected
  part until answered. The rest may continue.
- Code doing something does not make it correct.

Report each one in this block, part of the analysis, the verification report, the review and
the PR body. If there is none, write "No discrepancies".

```markdown
### Discrepancies
| Topic | Request says | Skill says | Code does | Reading |
|---|---|---|---|---|
| <topic> | <quote> | <quote, or "nothing"> | <behaviour, `file:line`> | possible bug / stale skill / undefined |
```
