---
name: verification
description: Moneta verification before calling a task done or offering a commit, push or PR. Closing checklist and evidence report (what ran, on what data, what was observed, what is untested). Use at the end of any implementation.
---

# Verification — Moneta

## 1. Closing checklist

Review the diff (`git diff origin/dev` includes uncommitted work) and fix what fails:

1. **Standard:** `git diff origin/dev | .agents/scripts/lint-diff -`. Each line is an alert, not
   a verdict. Check by hand what the script cannot see (duplication, `takeUntil`, `updatedAt`
   bumps) against `AGENTS.md`.
2. **Reuse:** existing services, utils, types and components were used. No duplicated logic.
3. **Simplicity:** the simplest solution that meets the requirement.
4. **Stored data:** a changed shape has a one-time migration with a spec; a synced entity
   follows `sync-rules`.
5. **Zoneless:** async state changes in components call `markForCheck()`.
6. **Types and tests:**
   ```bash
   npx tsc --noEmit -p tsconfig.app.json
   npx tsc --noEmit -p tsconfig.spec.json
   npx ng test --watch=false --browsers=ChromeHeadless
   npx ng build
   ```
7. **Module rules:** if a rule changed or appeared, the module skill is updated.

## 2. Evidence from the running app

Unit tests do not show that a screen works. For UI changes run `npm start` and exercise the flow
in a browser with test data (the app starts empty; `core/utils/dev-seed.util.ts` has a seeder).
Mobile-only behaviour (keyboard, deep links, notifications) needs a device or emulator: if none
was used, say so.

## 3. Evidence report

1. **What I ran:** the exact command or path in the app. If nothing, "nothing".
2. **On what data:** spec fixtures, hand-made test data, a user backup, or "none". **Never
   omitted.**
3. **What I observed:** the output the code produced, before and after — not what it should be.
4. **What is untested:** what can break and is not covered, including platforms not tried.
5. **Discrepancies:** the block from `AGENTS.md`, or "No discrepancies".

Never present as evidence an artifact built from invented data without saying it is invented.
