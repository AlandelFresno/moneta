---
name: review
description: Adversarial review of a Moneta PR, branch or diff. Runs the deterministic standard lint, applies independent lenses (correctness, data and runtime seams, security, business rules) and delivers one report with a verdict. Use to review a PR, get a second opinion on a sensitive change or before opening your own PR.
---

# Adversarial review — Moneta

Independent lenses look at the same diff from different angles (`lenses.md`), plus a script
that checks the standard without a model. No lens sees the others' findings; results are merged
afterwards.

**Read-only.** No comments, approvals, pushes or branch checkouts on someone else's PR. The
report goes to whoever asked.

## 0. Prepare

```bash
git fetch origin dev <branch>
git diff origin/dev...origin/<branch> --stat
git diff origin/dev...origin/<branch> > <scratch dir>/review.diff
```

For local work, `git diff origin/dev > <scratch dir>/review.diff`.

Read `REVIEW.md`. Note the module skills involved, and whether this same session wrote the
change (say so up front: author bias matters). A trivial one-file diff gets step 1 and a single
direct pass, no lenses.

## 1. Standard (deterministic)

```bash
.agents/scripts/lint-diff <diff> --ref origin/<branch>     # omit --ref for local work
```

One alert per line: `RULE|file:line|content`. The blocking rules are listed in the script;
confirmed ones are **Blocker**. `SEC-*` are not violations, just places for L3 to look. Discard
false positives line by line.

## 2. Lenses

| # | Lens | When |
|---|---|---|
| L1 | Correctness and money math | always |
| L2 | Data, sync and runtime seams | always |
| L3 | Security | only if the diff touches what `security.md` lists |
| L4 | Business rules and scope | always |

Each lens gets: the diff path, branch, request or issue, the exact paths of the module skills,
and the instruction to be read-only. With subagents, launch all at once (Claude Code:
`review-lens`). Without them, run one pass per lens, in order, without looking at the previous
result.

## 3. Merge

Join the tables and confirmed lint findings, deduplicate by `file:line` (two lenses raise
confidence: `L1+L4`), order Blocker, Major, Minor, Question. Keep every *could not evaluate*
table. If a lens did not return, say so.

## Rounds

Notes per branch in `.agents/rounds/<branch>.md` (unversioned): reviewed commit, findings with
ids and their outcome. Round 1 reviews the full diff; rounds 2 and 3 only the new commits plus
the previous findings. After round 3 with a Blocker or Major open, stop and say the approach
needs rethinking.

## Report

```markdown
## Review

**Scope:** <PR / branch / commit>
**Modules and skills loaded:** <list>
**Implemented by:** <someone else / this session>
**Lenses:** L1 ✓ · L2 ✓ · L3 ✓|n/a · L4 ✓
**Standard:** <raw alerts / confirmed>

### Findings
| Sev. | Lens | File:line | Finding | Status |
|---|---|---|---|---|

### Discrepancies
<block from AGENTS.md>

### Rules the lenses could not evaluate
| Rule | Why | What it would take |
|---|---|---|

### What was run
- **Commands:** <or "nothing">
- **On what data:** <or "none">

### Verdict
PASS | PASS WITH GAPS | FAIL
```

PASS: no Blockers or Majors. PASS WITH GAPS: only Minors. FAIL: at least one Blocker or Major.
