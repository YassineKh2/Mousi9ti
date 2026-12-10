# Optional Account Sync: Current Design

## Scope and Gates

Convex Auth supports Google and verified email/password sign-in. The Account UI is hidden unless `VITE_ACCOUNTS_ENABLED=true`; sync itself starts disabled and requires a separate explicit choice in Studio Settings > Account. Local-only use requires no credentials or network. Signing in does not select an account workspace, upload, download, merge, or associate guest data.

No production deployment or real migration has been run. See [Google auth setup](google-auth.md) for developer configuration.

## Local Storage and Compatibility

The app still reads and writes localStorage synchronously. Existing guest keys and value formats remain unchanged. Production application accesses now pass through `src/lib/localFirstStorage.ts`:

- Guest mode uses the original keys.
- Authenticated identity alone leaves the guest workspace selected.
- After explicit account-workspace selection, only an allowlist of durable keys maps to `Mousi9ti_account_data_v1:<owner>:<key>`.
- Auth/runtime state, active timer/session state, tour markers, derived `mous9iti_routine`, unrelated origin storage, and credentials are excluded from remote sync.
- The sync allowlist includes settings, timer preferences, dashboard layout, sessions, streaks (including the legacy `fretmaster_streak_v1` key), activity and attribution histories, custom chords, selections, progressions, tasks, weekly schedule, and custom tags. The legacy dashboard-layout key is retained for compatibility. Existing record IDs and fields are not rewritten.

Data is synchronized as a **whole localStorage collection snapshot per allowlisted key**, not as individual domain records. This preserves current serialized formats and legacy IDs without speculative ID migration. It also means concurrent edits to separate records in the same array are a collection-level conflict; the older whole collection is retained in the conflict archive for recovery. The Convex payload limit is 700,000 bytes per collection. Larger values remain local and report a sync error rather than being truncated.

## Account Caches, Queue, and Recovery

The active account owner is selected only after the backend verifies the owner ID. A hidden localStorage selector remembers which local workspace should be shown after logout or browser restart; this selector is only a local view preference, never authentication or authorization. On logout, sync stops and the current account cache remains the visible local-only workspace; its queue is preserved. A different verified account does not see that cache: the app shows guest data and requires an explicit choice before switching to the newly verified account. On an offline reload, the auth library's tab-held JWT subject must match the remembered local selector to reopen that cache. This is only local cache selection: no identity is shown as server-verified and no sync request runs until the server re-verifies online. Account caches and their outboxes remain namespaced and are never cleared on logout. Switching to guest hides the account cache; it does not delete it.

Each account-local write persists the serialized local value and an immutable pending operation with operation ID, record key, base server revision, attempts, retry time, and payload. The per-operation outbox is keyed separately to avoid shared-array read/modify/write races across tabs. A unique write-ahead journal covers the cache update and queue entry; recovery replays prepared journals in order. Operation receipts make delivery retries idempotent. Subsequent local changes remain queued while sync is paused.

Unsent operations for the same collection are compacted to the newest snapshot inside a multi-key journal; in-flight operations are retained. The superseded pending value is archived locally before compaction, so it remains recoverable. This compaction is collection-level, not a record merge.

The queue is bounded at 2 MiB. Quota or storage failures dispatch a visible error and fail the write rather than silently dropping a pending operation. Browser storage limits still apply to the account cache, queue, and recovery snapshot combined. The local adapter tests cover guest compatibility, account isolation, tombstones, acknowledgement, repeated writes, and prepared-journal recovery.

## Server Sync, Conflicts, and Deletes

Convex `syncRecords` are owned by the authenticated user and indexed by owner/key and owner/server sequence. Sync requests include an `expectedOwnerId` only as a stale-request consistency guard; each backend function independently derives the owner from the live auth identity and rejects a mismatch. The client value is never used to select database rows or grant access. Mutations also check the live auth session, deduplicate operation IDs, increment a per-account server sequence, and compare the client's base revision.

Authenticated account and sync reads are limited to 90 requests per account per minute; sync writes are limited to 40 per account per minute. Limits are enforced transactionally in Convex; sync limiter state is capped at one read and one write row per account. Exceeding a limit returns a retry message; queued local edits remain saved and the sync worker retries automatically. Convex Auth also allows at most 10 failed sign-in or code-verification attempts per identifier per hour. Password reset email sends are limited to 3 per password account per hour.

On stale revision the selected policy is **last accepted server write wins**. Client timestamps are not used to order content. The displaced remote snapshot is archived in `syncConflicts`, and the account panel can review the latest 100 local and remote versions and explicitly restore one. Restoring archives the currently active version first.

Deletes are represented by retained tombstones. The prior value is archived before deletion. A stale offline write cannot resurrect a tombstone: it is acknowledged as a conflict and its payload is archived, while the tombstone remains active. An explicit restore is required to revive that content. Tombstone and conflict retention is currently indefinite; no compaction is implemented, so long-offline devices cannot resurrect deleted records through ordinary sync. Storage growth and eventual retention/compaction policy need a later review.

Pulls use a numeric, server-maintained per-account sequence cursor and bounded pages, stored locally per account. The worker pulls before and after serial pushes so interrupted/idempotent operations converge to the latest state. The cursor advances only after applying a page. A Web Lock allows only one tab worker per account; BroadcastChannel signals remote updates to other tabs. If Web Locks are unavailable, automatic sync is disabled for that browser while local use remains available. Server-side operation receipts remain necessary even with tab coordination.

Requests have a 20-second client wait deadline. A timed-out mutation may still finish remotely because Convex client mutations cannot be cancelled reliably. Its operation ID is idempotent, and every request carries the expected server-derived owner ID; the client ignores any completion after a workspace change. A retry resolves an uncertain acknowledgement without duplicating an operation.

Remote application uses `appStorage.applyRemote`, which never enqueues another upload. A remote update remounts the app against the already-persisted local account workspace so existing hydrated views see the change.

## Enabling Sync and Migration

The Account tab first offers a preview showing local collection names, entry counts, byte sizes, and whether the account already has remote records. Choosing **Keep device data separate** selects the account workspace and downloads remote records only into that account's namespaced cache. Guest localStorage remains untouched.

For a new/separate account workspace, the first bounded remote baseline is fetched and written to the namespaced cache before the app remounts against that workspace. This prevents startup defaults from being queued over an already-populated remote account. If an existing same-account cache has pending operations, baseline replacement is blocked and the UI offers to resume that saved account workspace instead. A successful sync time is shown when returning to the same account; Resume remains an explicit action.

Uploading device data is a separate choice and a separate confirmation. Before enqueueing migration operations the app stores a recovery snapshot containing both guest and account-local collections. If that local recovery write fails, migration stops and instructs the user to export a backup. Migration IDs and deterministic per-collection operation IDs make replay repeatable; the guest copy is retained. Existing remote key collisions follow the disclosed LWW policy and retain the prior remote version in the archive. Migration is never triggered by login alone.

A migration backup remains in browser storage after completion and can be downloaded from the account panel. If the guest snapshot overlaps an existing account-local cache key on this device, migration is blocked; no overwrite/reconciliation policy for that cache collision has been approved. The preview and error identify this case. A separate account-cache merge/replace policy requires owner approval before implementation. Export a normal app backup before clearing site data. Do not clear browser data until recovery needs are resolved.

## Status and Limitations

The UI reports local-only, paused, offline-pending, syncing, synced, conflict, error, and unsupported states. Pending operations remain until a server receipt acknowledges them. A completed sync time is shown when the same account reconnects; sync still requires an explicit Resume action. Sign-out preserves the active account cache and outbox locally. Account switching requires a verified owner and does not display the previous account cache to the newly signed-in account.

A sync failure does not disable local practice features or local writes. Pending changes remain in the account-local queue, and a dismissible app-wide notice says sync failed while automatic retry continues.

Known limitations:

- Changes are collection snapshots, so editing different items in the same collection concurrently can produce an archived collection conflict.
- Maximum single collection payload is 700,000 bytes; larger histories need record-level chunking before they can sync.
- The queue has a 2 MiB bound; it is not evicted silently.
- Browser storage is not encrypted by this app. Account-local caches contain the same user content as guest storage.
- Web Locks are required for sync; unsupported browsers stay local-only.
- Account-local cache collisions with guest data block migration until a separate reconciliation policy is approved.
- No automatic cold-start offline app-shell guarantee is added.
- No tombstone/conflict pruning or server account deletion flow exists.
- Actual Google auth, live Convex deployment, cross-device data exchange, long-offline behavior against a live server, storage quota exhaustion in each browser, and production OAuth remain unverified. Emulator and mocked tests do not establish live deployment behavior.

## Tests

Run:

```sh
npm run test:auth
npm run test:accounts
npx tsx --test src/lib/localFirstStorage.test.ts
npm run convex:typecheck
npm run lint
npm run build
```

Convex emulator tests verify unauthenticated rejection, owner isolation, forged owner arguments, idempotency, LWW archives, tombstones, restore ownership, and payload bounds. Worker tests mock the transport and Web Lock. Local storage tests use an in-memory implementation. No real user data is migrated during tests.
