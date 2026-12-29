## What changes

<!-- What and why, two or three sentences. -->

## Verification

- **What I ran:** <!-- command or path in the app, or "nothing" -->
- **On what data:** <!-- fixtures, test data, a backup, or "none" -->
- **What I observed:** <!-- actual output, before and after -->
- **What is untested:** <!-- including platforms not tried -->

## Discrepancies

<!-- Format in AGENTS.md, or "No discrepancies" -->

## Checklist

- [ ] `.agents/scripts/lint-diff` without blocking alerts
- [ ] Types, tests and `ng build` pass
- [ ] Stored data shape changes have a one-time migration; synced entities follow `sync-rules`
- [ ] New or changed business rules are written in the module skill
