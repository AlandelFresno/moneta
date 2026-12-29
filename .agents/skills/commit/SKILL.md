---
name: commit
description: Commits with the git-configured author, one line, no AI attribution. Use when asked to commit or save changes in git.
---

# Commit

Format, one line: `type: description`

- `type`: `feat`, `fix`, `chore`, `refactor`, `test`, `docs`.
- Description in English, lowercase, imperative, no trailing period.
- **No body**, no `Co-Authored-By`, no "Generated with".

## Steps

1. `git status` and `git diff`.
2. One commit per topic.
3. Show each message with its files and **wait for confirmation**.
4. `git add <files>` one by one (never `-A` or `.`), then `git commit -m "<message>"`.
5. Show `git log -n <count> --format='%an | %s%n%b'`.

## Rules

- Never `--author`, never change git config.
- Never commit `src/environments/environment*.ts` (except the example), `*.local.json` or
  anything with credentials.
- If the pre-commit blocks, show the line and ask. Never `--no-verify` on your own.
- Never push, `--amend` or rewrite history unless asked.
