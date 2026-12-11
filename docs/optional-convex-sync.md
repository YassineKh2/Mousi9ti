# Optional Account Sync: Current Design

## Scope and Gates

Convex Auth supports Google and verified email/password sign-in. The Account UI is hidden unless `VITE_ACCOUNTS_ENABLED=true`. Local-only use requires no credentials or network. Once the backend verifies a signed-in account, sync is on by default and each device runs a one-time setup (see [First Sync on a Device](#first-sync-on-a-device)). Setup never deletes guest data and never uploads it into an account that already has data without the user's choice.

No production deployment or real migration has been run. See [Google auth setup](google-auth.md) for developer configuration.

## Local Storage and Compatibility

The app still reads and writes localStorage synchronously. Existing guest keys and value formats remain unchanged. Production application accesses now pass through `src/lib/localFirstStorage.ts`:

- Guest mode uses the original keys.
- An unverified or still-loading identity leaves the guest workspace selected.
- After first-sync setup selects the account workspace, only an allowlist of durable keys maps to `Mousi9ti_account_data_v1:<owner>:<key>`.
- Auth/runtime state, active timer/session state, tour markers, derived `mous9iti_routine`, unrelated origin storage, and credentials are excluded from remote sync.
- The sync allowlist includes settings, timer preferences, dashboard layout, sessions, streaks (including the legacy `fretmaster_streak_v1` key), activity and attribution histories, custom chords, selections, progressions, tasks, weekly schedule, and custom tags. The legacy dashboard-layout key is retained for compatibility. Existing record IDs and fields are not rewritten.

Data is synchronized as a **whole localStorage collection snapshot per allowlisted key**, not as individual domain records. This preserves current serialized formats and legacy IDs without speculative ID migration. It also means concurrent edits to separate records in the same array are a collection-level conflict; the older whole collection is retained in the conflict archive for recovery. The Convex payload limit is 700,000 bytes per collection. Larger values remain local and report a sync error rather than being truncated.

## Account Caches, Queue, and Recovery

The active account owner is selected only after the backend verifies the owner ID. A hidden localStorage selector remembers which local workspace should be shown after logout or browser restart; this selector is only a local view preference, never authentication or authorization. On logout, sync stops and the current account cache remains the visible local-only workspace; its queue is preserved. A different verified account does not see that cache: the app shows guest data and runs that account's own first-sync setup. On an offline reload, the auth library's tab-held JWT subject must match the remembered local selector to reopen that cache. This is only local cache selection: no identity is shown as server-verified and no sync request runs until the server re-verifies online. Account caches and their outboxes remain namespaced and are never cleared on logout. Switching to guest hides the account cache; it does not delete it.

Each account-local write persists the serialized local value and an immutable pending operation with operation ID, record key, base server revision, attempts, retry time, and payload. The per-operation outbox is keyed separately to avoid shared-array read/modify/write races across tabs. A unique write-ahead journal covers the cache update and queue entry; recovery replays prepared journals in order. Operation receipts make delivery retries idempotent. Subsequent local changes remain queued while sync is paused.

Unsent operations for the same collection are compacted to the newest snapshot inside a multi-key journal; in-flight operations are retained. The superseded pending value is archived locally before compaction, so it remains recoverable. This compaction is collection-level, not a record merge.

The queue is bounded at 2 MiB. Quota or storage failures dispatch a visible error and fail the write rather than silently dropping a pending operation. Browser storage limits still apply to the account cache, queue, and recovery snapshot combined. The local adapter tests cover guest compatibility, account isolation, tombstones, acknowledgement, repeated writes, and prepared-journal recovery.

## Server Sync, Conflicts, and Deletes

Convex `syncRecords` are owned by the authenticated user and indexed by owner/key and owner/server sequence. Sync requests include an `expectedOwnerId` only as a stale-request consistency guard; each backend function independently derives the owner from the live auth identity and rejects a mismatch. The client value is never used to select database rows or grant access. Mutations also check the live auth session, deduplicate operation IDs, increment a per-account server sequence, and compare the client's base revision.

Authenticated account and sync reads are limited to 90 requests per account per minute; sync writes are limited to 40 per account per minute. Limits are enforced transactionally in Convex; sync limiter state is capped at one read and one write row per account. Exceeding a limit returns a retry message; queued local edits remain saved and the sync worker retries automatically. Convex Auth also allows at most 10 failed sign-in or code-verification attempts per identifier per hour. Password reset email sends are limited to 3 per password account per hour.

For ordinary queued edits, on stale revision the selected policy is **last accepted server write wins**. Client timestamps are not used to order content. The displaced remote snapshot is archived in `syncConflicts`, and the account panel can review the latest 100 local and remote versions and explicitly restore one. Restoring archives the currently active version first. **Setup and guest merges do not use this last-write-wins path:** they require an atomic server revision check as described below.

Deletes are represented by retained tombstones. The prior value is archived before deletion. A stale offline write cannot resurrect a tombstone: it is acknowledged as a conflict and its payload is archived, while the tombstone remains active. An explicit restore is required to revive that content. Tombstone and conflict retention is currently indefinite; no compaction is implemented, so long-offline devices cannot resurrect deleted records through ordinary sync. Storage growth and eventual retention/compaction policy need a later review.

Data-section changes affect the selected workspace. Syncable changes in an account workspace are queued even while sync is paused and sent when it resumes. Backup imports update only changed keys, rather than clearing and rewriting unrelated collections. Exported backup files are not changed by subsequent edits. Not every Data-section deletion has a recoverable server snapshot, and automatic 30-day recovery and expiry are not implemented; export a backup before replacing or deleting data.

Pulls use a numeric, server-maintained per-account sequence cursor and bounded pages, stored locally per account. The worker pulls before and after serial pushes so interrupted/idempotent operations converge to the latest state. The cursor advances only after applying a page. A Web Lock allows only one tab worker per account; BroadcastChannel signals remote updates to other tabs. If Web Locks are unavailable, automatic sync is disabled for that browser while local use remains available. Server-side operation receipts remain necessary even with tab coordination.

Requests have a 20-second client wait deadline. A timed-out mutation may still finish remotely because Convex client mutations cannot be cancelled reliably. Its operation ID is idempotent, and every request carries the expected server-derived owner ID; the client ignores any completion after a workspace change. A retry resolves an uncertain acknowledgement without duplicating an operation.

Remote application uses `appStorage.applyRemote`, which never enqueues another upload. A remote update remounts the app against the already-persisted local account workspace so existing hydrated views see the change.

## First Sync on a Device

Setup state is stored per account and per device in `Mousi9ti_sync_setup_v1:<owner>`: unset, `complete` (the device shows the account workspace), or `guest` (the user chose to keep this device's data separate). Workspaces created before this key existed are treated as `complete` when selected and as `guest` when an unselected account cache exists. When a verified account has no setup state, the app decides automatically:

1. **The device has no guest data and no unsent changes for the account:** the account is downloaded into its namespaced cache, selected, and sync turns on.
2. **The account is brand new:** the device saves a local recovery copy, then calls `commitSetup` to atomically check the new-account marker, require an empty remote snapshot, upload the guest data, and consume the marker. There is no separate claim followed by queued writes. An empty initial device also consumes the marker, so a later device cannot mistake that account for unused. Only one device can initialize it; a device with saved data that loses the race falls through to the choice below. The marker is created with the user, not inferred from an empty account, and is also consumed by ordinary sync writes, a restore, or account deletion. Linking to an existing verified identity does not create a new marker for that identity.
3. **Otherwise** a dialog offers:
   - **Use my account's data:** downloads the account into the account cache and selects it. Guest data is not uploaded or deleted.
   - **Merge this device's data into my account:** builds a merge plan (see below). Disabled while the device has unsent changes for this account; those must be sent first.
   - **Not now:** postpones setup for the current tab. The Account tab then offers **Finish sync setup** or **Keep this device's data separate** (stores `guest`). A `guest` device can start setup again with **Set up sync on this device**.

Every saved allowlisted guest value counts as device data, including empty arrays and automatically generated defaults. A fresh browser may therefore show the choice for an existing account after the app has written defaults. Only a genuinely empty guest snapshot is automatically replaced by a download. This follows the requested conservative first-setup rule.

An account cache that still has unsent changes is never replaced by a download. Choosing the account's data in that case selects the cache as-is and sends its queue.

### Merge

Merging (`src/lib/syncMerge.ts`) compares the account and the device per collection: settings and timer preferences per field; sessions, activity histories, time records, custom chords, progressions, and tasks per item id; the weekly schedule per day; custom tags per tag; and dashboard layouts, chord selections, and streaks as whole values (a streak otherwise identical keeps the newer visit date). A collection deleted from the account but present on the device is one conflict, and so is a collection whose shape cannot be merged item by item. Items that exist on only one side are kept. Each conflicting item, field, day or whole collection needs an explicit account/device choice. Only collections whose merged value differs from the account are uploaded.

Before applying, the app rechecks the guest data and saves a local recovery copy of both versions. `commitSetup` compares **all** reviewed account revisions, including tombstones and collections not being modified, inside the same Convex transaction that writes the changes. Unexpected new collections also invalidate the review. Any mismatch rejects the entire upload without changing account data, returns the current account snapshot, and opens a fresh review with all old choices cleared. Successful changes archive the displaced account values and are installed locally as remote data, not queued again. Each request has an idempotency receipt; a delivery retry after success returns the current account snapshot without replaying old values.

After setup, **Merge this device's data** uses the same server-checked path, reading the account rather than trusting a possibly stale cache. It requires a connection, sync resumed, and no unsent account edits. A pause is never silently overridden for a manual merge. Local account edits made while a commit is in flight remain queued and are not overwritten by the response. If guest data changes during an accepted upload, its original copy is retained and another review opens for the remaining data.

Uploads are limited to 700,000 bytes per collection and 2 MiB of serialized changes per atomic setup. Oversized uploads fail visibly before changing account data. Setup receipts are removed during account deletion.

Merge limitation: a union by id can bring back an item deleted on the other side, because whole-collection snapshots do not contain individual item deletion histories. Collection tombstones require an explicit choice to restore.

### Pause, Sign-Out, and Failures

Sync is on unless paused for this account on this device (`Mousi9ti_sync_enabled_v1:<owner>` = `false`). The pause survives sign-out, reload, and sign-in. Signing out stops sync for the session without changing the pause preference. A `false` value written by sign-out in the earlier opt-in 2.0 build is now read as paused; the user can resume in the Account tab.

**Stop syncing and show this device's own data** sets the device to `guest` and shows guest data; the account cache is hidden, not deleted.

Setup steps share the normal sync worker's per-account Web Lock when available and are guarded against sign-out, unmount or an account change while a request is in flight. The server transaction, not the browser lock, protects against other devices. Setup requests have the same 20-second wait deadline as ordinary sync. A timeout may still commit remotely: the UI explicitly reports that uncertainty, retains original device data and recovery copies, and never queues a blind retry. If a storage write fails after the device has switched to the account, sync pauses and the user is told to free storage and resume; if the pause cannot be persisted, the notice says so.

Deploy the updated Convex schema and functions together with the frontend; the setup flow requires `sync.commitSetup` and the `syncSetupReceipts` table.

## Status and Limitations

The UI reports local-only, paused, offline-pending, syncing, synced, conflict, error, and unsupported states. Pending operations remain until a server receipt acknowledges them. A completed sync time is shown when the same account reconnects. Sync resumes on sign-in unless it was paused. Sign-out preserves the active account cache and outbox locally. Account switching requires a verified owner and does not display the previous account cache to the newly signed-in account.

A sync failure does not disable local practice features or local writes. Pending changes remain in the account-local queue, and a dismissible app-wide notice says sync failed while automatic retry continues.

Known limitations:

- Changes are collection snapshots, so editing different items in the same collection concurrently can produce an archived collection conflict.
- Maximum single collection payload is 700,000 bytes; larger histories need record-level chunking before they can sync.
- The queue has a 2 MiB bound; it is not evicted silently.
- Browser storage is not encrypted by this app. Account-local caches contain the same user content as guest storage.
- Web Locks are required for sync; unsupported browsers stay local-only.
- Merges by item id can revive items deleted on one side; see [Merge](#merge).
- Setup selection is not live-updated across already-open tabs; another tab picks it up on its next verification.
- No automatic cold-start offline app-shell guarantee is added.
- No tombstone/conflict pruning exists.
- Actual Google auth, live Convex deployment, first-sync setup and merge against a live deployment, cross-device data exchange, long-offline behavior against a live server, storage quota exhaustion in each browser, and production OAuth remain unverified. Emulator and mocked tests do not establish live deployment behavior.

## Tests

Run:

```sh
npm run test:auth
npm run test:accounts
npx tsx --test src/lib/localFirstStorage.test.ts src/data/releaseNotes.test.ts src/components/ReleaseNotesModal.test.tsx
npm run convex:typecheck
npm run lint
npm run build
```

Convex emulator tests verify unauthenticated rejection, owner isolation, forged owner arguments, idempotency, LWW archives, tombstones, restore ownership, and payload bounds. Two-session regressions cover writes between the new-account check and upload, competing initializations, account updates/deletes/new collections during merge review, atomic rejection followed by a fresh reviewed commit, and retries after a lost response. Worker tests mock the transport and Web Lock. UI tests cover saved defaults, automatic download/upload, conflict choices cleared on server rejection, manual merges, uncertain uploads, late responses after sign-out, guest edits during upload, postponing, unsent edits, and pause across sign-out. Local storage tests use an in-memory implementation. No real user data is migrated during tests.
