# Moneta agent harness

Shared context, flows and checks for any agent or person. Adapted from the Proyecta harness.

## Layers

| Layer | Where | Can it be skipped? |
|---|---|---|
| Context and standard | `AGENTS.md`, `skills/*-rules/` | it is information |
| Flows | `skills/{resolve-issue,verification,review,commit}/` | it is guidance |
| Permissions (Claude Code) | `.claude/settings.json` | only by running by hand |
| Pre-commit | `hooks/pre-commit` → `scripts/lint-diff` | `--no-verify` |

## Setup, once per clone

```bash
.agents/scripts/install-hooks.sh
```

## Use

Ask in plain words: "fix X" (`resolve-issue`), "review this branch" (`review`), "commit this"
(`commit`). `verification` runs before anything is called done.

## Maintenance

- A business rule changes: update the module skill in the same change.
- A new module: add `skills/<module>-rules/SKILL.md` and its row in `AGENTS.md`.
- The lint reports a false positive: fix the pattern in `scripts/lint_diff.py`.
- Skills must stay short and verifiable in the code.

## Limits

- The lint matches patterns on added lines; it does not understand the code.
- There is no CI: nothing is enforced outside the local clone.
- Permission rules apply to Claude Code only.
