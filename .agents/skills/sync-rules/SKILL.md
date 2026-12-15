---
name: sync-rules
description: Rules of Moneta's Google Drive sync and JSON backup. Use when a task involves sync, Drive, backup, import/export JSON, merging, tombstones, Google sign-in, or adding or changing a stored entity.
---

# Sync — rules

Code: `services/drive-sync.service.ts`, `services/google-auth.service.ts`,
`core/utils/sync-merge.util.ts`, `core/utils/category-dedupe.util.ts`.

## Behaviour

- Manual "sync now" plus one automatic **pull** at startup (`app.ts`) when signed in. No
  background sync.
- One file, `moneta-sync.json`, in Drive's `appDataFolder`.
- Merge by `id` and `updatedAt`: newest wins, ties go to local. A soft delete is just another
  mutation.
- `pull` merges and persists locally, no upload. `push` merges and uploads, no local write.
- JSON import has the same merge semantics and does not update "last synced".
- Tombstones older than 30 days are purged, except budgets with a `saved` rollover (their
  effect on an account outlives them).
- Account balances are recomputed from the merged movements, never merged. `openingBalance`
  merges with the account record. Accounts without it (older files) get it from their own file.
- Goal amounts work the same way with `openingAmount` and contributions.
- Categories with the same type and name are merged: the oldest survives and transactions,
  bills and budget allocations are repointed to it.
- Synced: transactions, categories, bills, budgets, accounts, transfers, goals, goal
  contributions, transaction calculations, savings plans.
- Not synced (device settings): period start day and hour, theme.
- A 401 from Drive invalidates the token and asks to reconnect.

## Adding a synced entity

1. Type with `id`, `createdAt`, `updatedAt`, `deletedAt?`.
2. Service with `getAllIncludingDeleted()`, `replaceAll()`, `Stored*` and `to*` / `from*`.
3. In `drive-sync.service.ts`: `DriveSyncPayload`, `EMPTY_PAYLOAD`, `SyncResult`,
   `mergeWithLocal`, `toOutgoingPayload`, **both** `pull` and `importFromJson`, and
   `SYNC_SUMMARY_LABELS` if the user should see it.
4. Specs for merge and tombstone behaviour.

A Drive file or backup written by an older version lacks the new key: `EMPTY_PAYLOAD` must
cover it.
