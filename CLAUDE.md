# CLAUDE.md

@AGENTS.md

## Claude Code

- The skills in `.agents/skills/` are exposed as `.claude/skills/` (symlink), so they load by
  description.
- In `review`, the lenses run in parallel with the `review-lens` agent
  (`.claude/agents/review-lens.md`), all in one block of tool calls.
- `.claude/settings.json` (versioned) enforces the limits in `AGENTS.md`: it **denies** force
  pushes and `gh pr merge`, and **always asks** before push, PRs, issues, destructive git
  commands and `npm run build`.
- Personal settings go in `CLAUDE.local.md` or `.claude/settings.local.json`, both unversioned.
