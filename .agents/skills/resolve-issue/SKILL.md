---
name: resolve-issue
description: Flow for resolving a Moneta task or GitHub issue (bug, feature or chore). Loads the module rules, shows an analysis, asks for plan approval and implements. Use whenever the request is to fix, resolve or implement something in the app.
---

# Resolve a task — Moneta

## 1. Read the request

If it is an issue: `gh issue view <n> --json title,body,labels,comments`. Comments bind as much
as the description.

## 2. Classify and load rules

- **Type:** `bug`, `feature` or `chore`.
- **Module(s):** table *Module rules* in `AGENTS.md`. Read each skill that applies and the ones
  it references.
- Check in the code every rule the change relies on. Differences go to the *Discrepancies*
  block of `AGENTS.md`.

## 3. Analysis (before touching code)

First answer: **what does this change depend on that is not in the code?** Data already stored
on the user's devices, data in the Drive file written by an older version, per-platform
behaviour (web, Android, iOS), environment credentials.

```
ANALYSIS
Title:
Type: bug | feature | chore
Module(s) and skills read:
Complexity: low | medium | high
Stored data shape changes: yes (one-time migration) | no
Dependencies outside the code:

Summary: <2-3 sentences>
Relevant rule: <what the skill says and whether the code confirms it>
Plan: <what gets touched, in order>
```

Plus the *Discrepancies* block.

For a **bug**, include the root cause traced end to end (component → service → storage → sync)
with `file:line`, and how it was confirmed. If it could not be confirmed, call it a hypothesis
and list the alternatives.

## 4. Approval

- **Feature, or non-trivial bug:** wait for explicit confirmation of the plan.
- **Simple chore or one-line bug:** implement directly, showing the analysis.
- Ambiguous request, or a discrepancy that affects the change: do not implement that part.

## 5. Implement

Follow the module's existing pattern. Order: types → util (pure, with spec) → service (with
spec) → component and template.

- Bug fix: write the failing spec first.
- New field on an entity: update the `Stored*` shape and its `to*` / `from*` mappers.
- New entity: follow the checklist in `sync-rules`.
- A rule enforced in the service must be reflected in the UI: a rejected action must not leave
  its button enabled.

If implementing requires departing from the approved plan, leave it pending and explain.

## 6. Verify and report

Run the `verification` skill. The final report lists: modified and new files (one line each),
what was left out on purpose, the verification report, **how to test** (steps and expected
result) and the *Discrepancies* block.

## 7. Feed back the module rules

If the task revealed an undocumented or wrong rule, propose the exact change to the module
skill and apply it with confirmation, in the same change.
