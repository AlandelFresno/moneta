#!/bin/sh
# Points this clone's git hooks to the versioned ones in .agents/hooks.
root="$(git rev-parse --show-toplevel)"
git -C "$root" config core.hooksPath .agents/hooks
chmod +x "$root/.agents/hooks/"* "$root/.agents/scripts/lint-diff"
echo "Hooks installed: core.hooksPath = .agents/hooks"

[ -d "$root/.claude/skills" ] || echo "WARNING: .claude/skills is not a link to .agents/skills."
command -v python3 >/dev/null 2>&1 || echo "WARNING: no python3, the pre-commit will not check."
