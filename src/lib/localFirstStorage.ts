export const SYNCABLE_STORAGE_KEYS = [
  "Mousi9ti_settings_v1",
  "Mousi9ti_timer_preferences_v1",
  "Mousi9ti_dashboard_layout_v1",
  "Mousi9ti_dashboard_layout_v2",
  "Mousi9ti_sessions_v1",
  "Mousi9ti_streak_v1",
  "fretmaster_streak_v1",
  "Mousi9ti_task_activities_v1",
  "Mousi9ti_practice_activities_v1",
  "Mousi9ti_task_time_attributions_v1",
  "Mousi9ti_chord_selections_v1",
  "Mousi9ti_custom_chords_v1",
  "Mousi9ti_saved_progressions",
  "mous9iti_tasks",
  "mous9iti_weekly_schedule",
  "mous9iti_custom_tags",
] as const;

export type SyncableStorageKey = (typeof SYNCABLE_STORAGE_KEYS)[number];

/** "complete": this device uses the account workspace. "guest": the user chose this device's guest data. */
export type DeviceSyncSetup = "complete" | "guest";

export interface PendingStorageOperation {
  operationId: string;
  recordId: SyncableStorageKey;
  value: string | null;
  baseRevision: number;
  attempts: number;
  nextAttemptAt: number;
  createdAt: number;
  state: "pending" | "inFlight";
}

interface Journal {
  physicalKey: string;
  previousValue: string | null;
  nextValue: string | null;
  metadataChanges: { key: string; previousValue: string | null; nextValue: string | null }[];
  writtenAt?: number;
}

const JOURNAL_PREFIX = "Mousi9ti_sync_journal_v1:";
const QUEUE_PREFIX = "Mousi9ti_sync_queue_v1:";
const REVISION_PREFIX = "Mousi9ti_sync_revision_v1:";
const ACCOUNT_DATA_PREFIX = "Mousi9ti_account_data_v1:";
const MIGRATION_BACKUP_PREFIX = "Mousi9ti_sync_migration_backup_v1:";
const SETUP_PREFIX = "Mousi9ti_sync_setup_v1:";
const ENABLED_PREFIX = "Mousi9ti_sync_enabled_v1:";
const SYNC_METADATA_PREFIXES = [
  JOURNAL_PREFIX,
  QUEUE_PREFIX,
  REVISION_PREFIX,
  ACCOUNT_DATA_PREFIX,
  MIGRATION_BACKUP_PREFIX,
  SETUP_PREFIX,
  "Mousi9ti_sync_migration_latest_v1:",
  "Mousi9ti_sync_migration_active_v1:",
  ENABLED_PREFIX,
  "Mousi9ti_sync_last_success_v1:",
  "Mousi9ti_sync_cursor_v1:",
  "Mousi9ti_sync_conflict_v1:",
  "Mousi9ti_sync_device_id_v1",
  "Mousi9ti_sync_active_account_v1",
];
const SYNCABLE_KEY_SET = new Set<string>(SYNCABLE_STORAGE_KEYS);
const MAX_QUEUE_BYTES = 2 * 1024 * 1024;

function isSyncableKey(key: string): key is SyncableStorageKey {
  return SYNCABLE_KEY_SET.has(key);
}

function encodedOwner(ownerId: string) {
  return encodeURIComponent(ownerId);
}

function event(message: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("mousi9ti:storage-error", { detail: { message } }));
  }
}

export class LocalFirstStorage {
  private ownerId: string | null = null;
  private syncEnabled = false;
  private workspaceChannel: BroadcastChannel | undefined;
  private workspaceStorageHandler: ((event: StorageEvent) => void) | undefined;

  constructor(private readonly storage: Storage) {}

  activateAccountWorkspace(ownerId: string, syncEnabled: boolean) {
    if (!ownerId) throw new Error("A verified account is required.");
    this.unbindWorkspaceNotifications();
    this.ownerId = null;
    this.syncEnabled = false;
    try {
      this.recover(ownerId);
    } catch (error) {
      this.activateGuestWorkspace();
      throw error;
    }
    this.ownerId = ownerId;
    this.syncEnabled = syncEnabled;
    this.bindWorkspaceNotifications(ownerId);
  }

  activateGuestWorkspace() {
    const changed = this.ownerId !== null;
    this.unbindWorkspaceNotifications();
    this.ownerId = null;
    this.syncEnabled = false;
    if (changed) this.notifyWorkspaceChanged();
  }

  activateVerifiedAccount(ownerId: string) {
    const selectedOwner = this.getSelectedLocalOwnerId();
    if (selectedOwner !== ownerId) {
      this.activateGuestWorkspace();
      return false;
    }
    const enabled = this.getSyncPreference(ownerId);
    const changed = this.ownerId !== ownerId;
    this.activateAccountWorkspace(ownerId, enabled);
    if (changed) this.notifyWorkspaceChanged();
    return true;
  }

  activateOfflineAccountWorkspace(ownerId: string) {
    const selectedOwner = this.getSelectedLocalOwnerId();
    if (!selectedOwner || selectedOwner !== ownerId) {
      this.activateGuestWorkspace();
      return false;
    }
    const changed = this.ownerId !== ownerId;
    this.activateAccountWorkspace(ownerId, false);
    if (changed) this.notifyWorkspaceChanged();
    return true;
  }

  getSelectedLocalOwnerId() {
    try {
      return this.storage.getItem("Mousi9ti_sync_active_account_v1");
    } catch {
      return null;
    }
  }

  activateSelectedLocalWorkspace() {
    const ownerId = this.getSelectedLocalOwnerId();
    if (!ownerId) {
      this.activateGuestWorkspace();
      return null;
    }
    const changed = this.ownerId !== ownerId;
    this.activateAccountWorkspace(ownerId, false);
    if (changed) this.notifyWorkspaceChanged();
    return ownerId;
  }

  deactivateSyncKeepWorkspace() {
    this.setSyncEnabled(false);
  }

  /** Stops sync for this session without changing the saved pause preference. */
  suspendSync() {
    this.syncEnabled = false;
  }

  /** Sync is on unless the user paused it for this account on this device. */
  getSyncPreference(ownerId: string) {
    return this.storage.getItem(`${ENABLED_PREFIX}${encodedOwner(ownerId)}`) !== "false";
  }

  getDeviceSyncSetup(ownerId: string): DeviceSyncSetup | null {
    const stored = this.storage.getItem(`${SETUP_PREFIX}${encodedOwner(ownerId)}`);
    if (stored === "complete" || stored === "guest") return stored;
    // Workspaces created before setup tracking: the selected one is in use; others were left for guest data.
    if (this.getSelectedLocalOwnerId() === ownerId) return "complete";
    return this.hasLocalAccountWorkspace(ownerId) ? "guest" : null;
  }

  setDeviceSyncSetup(ownerId: string, setup: DeviceSyncSetup) {
    this.writeMetadata(`${SETUP_PREFIX}${encodedOwner(ownerId)}`, setup);
  }

  hasLocalAccountWorkspace(ownerId: string) {
    const owner = encodedOwner(ownerId);
    const prefixes = [`${ACCOUNT_DATA_PREFIX}${owner}:`, `${QUEUE_PREFIX}${owner}:`, `${REVISION_PREFIX}${owner}:`];
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (!key) continue;
      if (key === `${ENABLED_PREFIX}${owner}` || prefixes.some((prefix) => key.startsWith(prefix))) return true;
    }
    return false;
  }

  /** Removes a freshly downloaded account cache after a failed setup. Refuses if it holds unsent changes. */
  discardUnsyncedAccountCache(ownerId: string) {
    if (this.getPendingOperationsForOwner(ownerId).length > 0) {
      throw new Error("This account cache has unsent changes and was kept.");
    }
    if (this.getSelectedLocalOwnerId() === ownerId) this.clearSelectedAccountWorkspace();
    else if (this.ownerId === ownerId) this.activateGuestWorkspace();
    const owner = encodedOwner(ownerId);
    const prefixes = [`${ACCOUNT_DATA_PREFIX}${owner}:`, `${REVISION_PREFIX}${owner}:`];
    const exact = new Set([
      `${ENABLED_PREFIX}${owner}`,
      `Mousi9ti_sync_cursor_v1:${owner}`,
      `Mousi9ti_sync_last_success_v1:${owner}`,
    ]);
    const keys: string[] = [];
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (key && (exact.has(key) || prefixes.some((prefix) => key.startsWith(prefix)))) keys.push(key);
    }
    for (const key of keys) this.storage.removeItem(key);
  }

  /** Marks the selected account's setup as "guest" and shows this device's guest data. */
  returnToGuestWorkspace() {
    const ownerId = this.getSelectedLocalOwnerId() ?? this.ownerId;
    if (ownerId) this.setDeviceSyncSetup(ownerId, "guest");
    this.clearSelectedAccountWorkspace();
  }

  selectVerifiedAccountWorkspace(ownerId: string, syncEnabled: boolean, notify = true) {
    this.activateGuestWorkspace();
    this.writeMetadata(`Mousi9ti_sync_enabled_v1:${encodedOwner(ownerId)}`, String(syncEnabled));
    this.writeMetadata("Mousi9ti_sync_active_account_v1", ownerId);
    this.activateAccountWorkspace(ownerId, syncEnabled);
    if (notify) this.notifyWorkspaceChanged();
  }

  announceWorkspaceChange() {
    this.notifyWorkspaceChanged();
  }

  clearSelectedAccountWorkspace() {
    this.storage.removeItem("Mousi9ti_sync_active_account_v1");
    this.activateGuestWorkspace();
  }

  setSyncEnabled(enabled: boolean) {
    if (enabled && !this.ownerId) throw new Error("Select a verified account workspace first.");
    if (this.ownerId) {
      this.writeMetadata(`Mousi9ti_sync_enabled_v1:${encodedOwner(this.ownerId)}`, String(enabled));
    }
    this.syncEnabled = enabled;
  }

  get activeOwnerId() { return this.ownerId; }
  get isSyncEnabled() { return this.syncEnabled; }

  getItem(key: string): string | null {
    return this.storage.getItem(this.physicalKey(key));
  }

  setItem(key: string, value: string) {
    if (typeof value !== "string") value = String(value);
    const physicalKey = this.physicalKey(key);
    if (this.ownerId && isSyncableKey(key)) {
      this.commitSyncableWrite(key, value);
      return;
    }
    try {
      this.storage.setItem(physicalKey, value);
    } catch (error) {
      event("Your change could not be saved locally. Free browser storage and try again.");
      throw error;
    }
  }

  removeItem(key: string) {
    const physicalKey = this.physicalKey(key);
    if (this.ownerId && isSyncableKey(key)) {
      this.commitSyncableWrite(key, null);
      return;
    }
    try {
      this.storage.removeItem(physicalKey);
    } catch (error) {
      event("Your change could not be saved locally. Free browser storage and try again.");
      throw error;
    }
  }

  clear() {
    if (this.ownerId) {
      for (const key of SYNCABLE_STORAGE_KEYS) {
        if (this.getItem(key) !== null) this.removeItem(key);
      }
      return;
    }
    for (let index = this.storage.length - 1; index >= 0; index -= 1) {
      const key = this.storage.key(index);
      if (key && !SYNC_METADATA_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        this.storage.removeItem(key);
      }
    }
  }

  key(index: number): string | null { return this.visibleKeys()[index] ?? null; }
  get length() { return this.visibleKeys().length; }

  getPendingOperations(): PendingStorageOperation[] {
    if (!this.ownerId) return [];
    return this.getPendingOperationsForOwner(this.ownerId);
  }

  getPendingOperationsForOwner(ownerId: string) {
    const prefix = this.queuePrefix(ownerId);
    const operations: PendingStorageOperation[] = [];
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const raw = this.storage.getItem(key);
      if (!raw) continue;
      const operation = JSON.parse(raw) as PendingStorageOperation;
      if (key !== this.queueKey(ownerId, operation.operationId)) {
        throw new Error("The local sync queue contains a mismatched operation.");
      }
      operations.push(operation);
    }
    return operations.sort((left, right) => left.createdAt - right.createdAt || left.operationId.localeCompare(right.operationId));
  }

  getLocalConflicts(ownerId: string, recordId?: SyncableStorageKey) {
    const prefix = `Mousi9ti_sync_conflict_v1:${encodedOwner(ownerId)}:pending:`;
    const conflicts: {
      id: string;
      recordId: SyncableStorageKey;
      revision: number;
      value: string | null;
      deleted: boolean;
      archivedAt: number;
    }[] = [];
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const raw = this.storage.getItem(key);
      if (!raw) continue;
      const conflict = JSON.parse(raw) as Omit<(typeof conflicts)[number], "id">;
      if (!recordId || conflict.recordId === recordId) conflicts.push({ ...conflict, id: `local:${key}` });
    }
    return conflicts.sort((left, right) => right.archivedAt - left.archivedAt).slice(0, 100);
  }

  setOperationState(operationId: string, state: PendingStorageOperation["state"], attempts?: number) {
    const ownerId = this.requireOwner();
    const operation = this.getPendingOperations().find((item) => item.operationId === operationId);
    if (!operation) return;
    this.writeMetadata(this.queueKey(ownerId, operationId), JSON.stringify({
      ...operation,
      state,
      attempts: attempts ?? operation.attempts,
    }));
  }

  deferOperation(operationId: string, attempts: number, nextAttemptAt: number) {
    const ownerId = this.requireOwner();
    const operation = this.getPendingOperations().find((item) => item.operationId === operationId);
    if (!operation) return;
    this.writeMetadata(this.queueKey(ownerId, operationId), JSON.stringify({
      ...operation,
      state: "pending",
      attempts,
      nextAttemptAt,
    }));
  }

  applyRemote(key: SyncableStorageKey, value: string | null, revision: number, notifyCurrentTab = true) {
    const ownerId = this.requireOwner();
    const revisionKey = this.revisionKey(ownerId, key);
    this.commitJournal({
      physicalKey: this.accountDataKey(ownerId, key),
      previousValue: this.storage.getItem(this.accountDataKey(ownerId, key)),
      nextValue: value,
      metadataChanges: [{
        key: revisionKey,
        previousValue: this.storage.getItem(revisionKey),
        nextValue: String(revision),
      }],
    }, `remote:${crypto.randomUUID()}`);
    if (notifyCurrentTab) this.notifyLocalDataChanged();
  }

  notifyLocalDataChanged() {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("mousi9ti:remote-data-changed"));
  }

  acknowledge(operationId: string, revision: number) {
    const ownerId = this.requireOwner();
    const acknowledged = this.getPendingOperations().find((item) => item.operationId === operationId);
    if (!acknowledged) return;
    const revisionKey = this.revisionKey(ownerId, acknowledged.recordId);
    this.commitJournal({
      physicalKey: revisionKey,
      previousValue: this.storage.getItem(revisionKey),
      nextValue: String(revision),
      metadataChanges: [
        {
          key: revisionKey,
          previousValue: this.storage.getItem(revisionKey),
          nextValue: String(revision),
        },
        {
          key: this.queueKey(ownerId, operationId),
          previousValue: this.storage.getItem(this.queueKey(ownerId, operationId)),
          nextValue: null,
        },
      ],
    }, `ack:${operationId}`);
    const next = this.getPendingOperations().find((operation) =>
      operation.recordId === acknowledged.recordId && operation.state === "pending",
    );
    if (next) {
      this.writeMetadata(this.queueKey(ownerId, next.operationId), JSON.stringify({
        ...next,
        baseRevision: revision,
      }));
    }
    if (acknowledged.operationId.startsWith("migration:")) {
      this.completeMigrationIfDrained(
        ownerId,
        acknowledged.operationId.slice("migration:".length).split(":")[0],
      );
    }
  }

  getRevision(key: SyncableStorageKey) {
    return Number(this.storage.getItem(this.revisionKey(this.requireOwner(), key)) ?? 0);
  }

  getPullCursor() {
    const ownerId = this.requireOwner();
    return Number(this.storage.getItem(`Mousi9ti_sync_cursor_v1:${encodedOwner(ownerId)}`) ?? 0);
  }

  setPullCursor(sequence: number) {
    const ownerId = this.requireOwner();
    this.writeMetadata(`Mousi9ti_sync_cursor_v1:${encodedOwner(ownerId)}`, String(sequence));
  }

  resetPullCursor() {
    this.setPullCursor(0);
  }

  getLastSyncedAt() {
    const ownerId = this.requireOwner();
    const value = this.storage.getItem(`Mousi9ti_sync_last_success_v1:${encodedOwner(ownerId)}`);
    return value === null ? null : Number(value);
  }

  markSynced() {
    const ownerId = this.requireOwner();
    this.writeMetadata(`Mousi9ti_sync_last_success_v1:${encodedOwner(ownerId)}`, String(Date.now()));
  }

  recordConflict(key: SyncableStorageKey, value: string | null, revision: number) {
    const ownerId = this.requireOwner();
    const conflictKey = `Mousi9ti_sync_conflict_v1:${encodedOwner(ownerId)}:${encodeURIComponent(key)}:${revision}`;
    this.writeMetadata(conflictKey, JSON.stringify({ key, value, revision, createdAt: Date.now() }));
  }

  getAccountStorageSnapshot(ownerId: string): Record<string, string> {
    const snapshot: Record<string, string> = {};
    for (const key of SYNCABLE_STORAGE_KEYS) {
      const value = this.storage.getItem(this.accountDataKey(ownerId, key));
      if (value !== null) snapshot[key] = value;
    }
    return snapshot;
  }

  getGuestStorageSnapshot(): Record<string, string> {
    const snapshot: Record<string, string> = {};
    for (const key of SYNCABLE_STORAGE_KEYS) {
      const value = this.storage.getItem(key);
      if (value !== null) snapshot[key] = value;
    }
    return snapshot;
  }

  saveMigrationRecovery(
    ownerId: string,
    migrationId: string,
    guest: Record<string, string>,
    options: { activate?: boolean; account?: Record<string, string> } = {},
  ) {
    const key = this.migrationBackupKey(ownerId, migrationId);
    const backup = JSON.stringify({
      migrationId,
      ownerId,
      createdAt: Date.now(),
      guest,
      account: options.account ?? this.getAccountStorageSnapshot(ownerId),
    });
    this.writeMetadata(key, backup, "Sync setup stopped: the browser could not store a recovery copy. Download a local backup and free space before retrying.");
    if (options.activate === false) {
      this.writeMetadata(this.migrationLatestKey(ownerId), migrationId, "Sync setup recovery index could not be saved. Nothing was changed.");
      return;
    }
    const activeKey = this.migrationActiveKey(ownerId);
    const previousActive = this.storage.getItem(activeKey);
    try {
      this.writeMetadata(this.migrationLatestKey(ownerId), migrationId, "Migration recovery index could not be saved. No upload was started.");
      this.writeMetadata(activeKey, migrationId, "Migration recovery state could not be saved. No upload was started.");
    } catch (error) {
      try {
        if (previousActive === null) this.storage.removeItem(activeKey);
        else this.storage.setItem(activeKey, previousActive);
      } catch {
        event("Migration state needs recovery. Do not retry until this device's sync setup is reviewed.");
      }
      throw error;
    }
  }

  getMigrationRecovery(ownerId: string, migrationId: string) {
    const raw = this.storage.getItem(this.migrationBackupKey(ownerId, migrationId));
    return raw ? JSON.parse(raw) as {
      migrationId: string; ownerId: string; createdAt: number;
      guest: Record<string, string>; account: Record<string, string>;
    } : null;
  }

  getActiveMigrationRecovery(ownerId: string) {
    const activeId = this.storage.getItem(this.migrationActiveKey(ownerId));
    return activeId ? this.getMigrationRecovery(ownerId, activeId) : null;
  }

  getLatestMigrationRecovery(ownerId: string) {
    const migrationId = this.storage.getItem(this.migrationLatestKey(ownerId));
    return migrationId ? this.getMigrationRecovery(ownerId, migrationId) : null;
  }

  completeMigration(ownerId: string, migrationId: string) {
    if (this.storage.getItem(this.migrationActiveKey(ownerId)) === migrationId) {
      this.storage.removeItem(this.migrationActiveKey(ownerId));
    }
  }

  enqueueMigrationSnapshot(snapshot: Record<string, string>, migrationId: string) {
    for (const key of SYNCABLE_STORAGE_KEYS) {
      const value = snapshot[key];
      if (value !== undefined) this.commitSyncableWrite(key, value, `migration:${migrationId}:${key}`);
    }
    // The journaled queue now holds the upload. Re-queuing later could overwrite newer local edits.
    this.completeMigration(this.requireOwner(), migrationId);
  }

  private commitSyncableWrite(key: SyncableStorageKey, value: string | null, operationId: string = crypto.randomUUID()) {
    const ownerId = this.requireOwner();
    const queue = this.getPendingOperations();
    const previousOperation = queue.find((item) => item.operationId === operationId);
    if (previousOperation && previousOperation.recordId === key && previousOperation.value === value) return;
    const createdAt = Math.max(Date.now(), ...queue.map((item) => item.createdAt + 1));
    const operation: PendingStorageOperation = {
      operationId,
      recordId: key,
      value,
      baseRevision: this.getRevision(key),
      attempts: 0,
      nextAttemptAt: 0,
      createdAt,
      state: "pending",
    };
    const superseded = queue.filter((item) => item.recordId === key && item.state === "pending");
    const supersededIds = new Set(superseded.map((item) => item.operationId));
    const retainedQueue = queue.filter((item) => !supersededIds.has(item.operationId));
    const earliestPending = superseded[0];
    operation.baseRevision = earliestPending?.baseRevision ?? operation.baseRevision;
    operation.createdAt = Math.max(Date.now(), ...retainedQueue.map((item) => item.createdAt + 1));
    const queueBytes = retainedQueue.reduce((total, item) => total + new TextEncoder().encode(JSON.stringify(item)).byteLength, 0);
    const operationValue = JSON.stringify(operation);
    if (queueBytes + new TextEncoder().encode(operationValue).byteLength > MAX_QUEUE_BYTES) {
      const error = new Error("Sync is paused because the pending-change queue reached its local storage limit. Export a backup or retry after syncing.");
      event(error.message);
      throw error;
    }
    const physicalKey = this.accountDataKey(ownerId, key);
    this.commitJournal({
      physicalKey,
      previousValue: this.storage.getItem(physicalKey),
      nextValue: value,
      metadataChanges: [
        ...superseded.map((item) => {
          const archiveKey = this.localConflictKey(ownerId, item.operationId);
          return {
            key: archiveKey,
            previousValue: this.storage.getItem(archiveKey),
            nextValue: JSON.stringify({
              recordId: item.recordId,
              revision: item.baseRevision,
              value: item.value,
              deleted: item.value === null,
              archivedAt: Date.now(),
              operationId: item.operationId,
            }),
          };
        }),
        ...superseded.map((item) => ({
          key: this.queueKey(ownerId, item.operationId),
          previousValue: this.storage.getItem(this.queueKey(ownerId, item.operationId)),
          nextValue: null,
        })),
        {
          key: this.queueKey(ownerId, operationId),
          previousValue: this.storage.getItem(this.queueKey(ownerId, operationId)),
          nextValue: operationValue,
        },
      ],
    }, operationId);
    if (operationId.startsWith("migration:")) {
      this.completeMigrationIfDrained(ownerId, operationId.slice("migration:".length).split(":")[0]);
    }
  }

  private commitJournal(journal: Journal, journalId: string) {
    const ownerId = this.requireOwner();
    const journalKey = this.journalKey(ownerId, journalId);
    const stored = JSON.stringify({ ...journal, writtenAt: Date.now() });
    try {
      this.storage.setItem(journalKey, stored);
    } catch (error) {
      event("Your change could not be saved locally. Free browser storage and try again.");
      throw error;
    }
    try {
      this.applyJournal(journalKey, journal);
      if (journal.physicalKey.startsWith(ACCOUNT_DATA_PREFIX)) {
        this.broadcastWorkspaceDataChanged();
      }
    } catch (error) {
      try {
        if (this.storage.getItem(journal.physicalKey) === journal.nextValue) {
          if (journal.previousValue === null) this.storage.removeItem(journal.physicalKey);
          else this.storage.setItem(journal.physicalKey, journal.previousValue);
        }
        for (const change of journal.metadataChanges) {
          if (this.storage.getItem(change.key) !== change.nextValue) continue;
          if (change.previousValue === null) this.storage.removeItem(change.key);
          else this.storage.setItem(change.key, change.previousValue);
        }
        this.storage.removeItem(journalKey);
      } catch {
        event("A local change is awaiting recovery after a storage interruption. Reload before continuing.");
      }
      throw error;
    }
  }

  private applyJournal(journalKey: string, journal: Journal) {
    if (journal.nextValue === null) this.storage.removeItem(journal.physicalKey);
    else this.storage.setItem(journal.physicalKey, journal.nextValue);
    for (const change of journal.metadataChanges) {
      if (change.nextValue === null) this.storage.removeItem(change.key);
      else this.storage.setItem(change.key, change.nextValue);
    }
    this.storage.removeItem(journalKey);
  }

  private recover(ownerId: string) {
    const prefix = this.journalPrefix(ownerId);
    const pending: { key: string; journal: Journal }[] = [];
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const raw = this.storage.getItem(key);
      if (raw) pending.push({ key, journal: JSON.parse(raw) as Journal });
    }
    pending.sort((left, right) => left.journal.writtenAt - right.journal.writtenAt || left.key.localeCompare(right.key));
    for (const { key, journal } of pending) {
      try {
        this.applyJournal(key, journal);
      } catch (error) {
        event("A local sync change could not be recovered. The account workspace remains closed to protect its data.");
        throw error;
      }
    }
  }

  private writeMetadata(key: string, value: string, errorMessage = "Sync metadata could not be saved locally. No remote change was acknowledged.") {
    try {
      this.storage.setItem(key, value);
    } catch (error) {
      event(errorMessage);
      throw error;
    }
  }

  private requireOwner() {
    if (!this.ownerId) throw new Error("Select a verified account workspace first.");
    return this.ownerId;
  }

  private physicalKey(key: string) {
    return this.ownerId && isSyncableKey(key) ? this.accountDataKey(this.ownerId, key) : key;
  }

  private accountDataKey(ownerId: string, key: string) {
    return `${ACCOUNT_DATA_PREFIX}${encodedOwner(ownerId)}:${encodeURIComponent(key)}`;
  }

  private queuePrefix(ownerId: string) {
    return `${QUEUE_PREFIX}${encodedOwner(ownerId)}:`;
  }

  private queueKey(ownerId: string, operationId: string) {
    return `${this.queuePrefix(ownerId)}${encodeURIComponent(operationId)}`;
  }

  private journalPrefix(ownerId: string) {
    return `${JOURNAL_PREFIX}${encodedOwner(ownerId)}:`;
  }

  private journalKey(ownerId: string, journalId: string) {
    return `${this.journalPrefix(ownerId)}${encodeURIComponent(journalId)}`;
  }

  private revisionKey(ownerId: string, key: string) {
    return `${REVISION_PREFIX}${encodedOwner(ownerId)}:${encodeURIComponent(key)}`;
  }

  private migrationBackupKey(ownerId: string, migrationId: string) {
    return `${MIGRATION_BACKUP_PREFIX}${encodedOwner(ownerId)}:${encodeURIComponent(migrationId)}`;
  }

  private migrationActiveKey(ownerId: string) {
    return `Mousi9ti_sync_migration_active_v1:${encodedOwner(ownerId)}`;
  }

  private migrationLatestKey(ownerId: string) {
    return `Mousi9ti_sync_migration_latest_v1:${encodedOwner(ownerId)}`;
  }

  private localConflictKey(ownerId: string, operationId: string) {
    return `Mousi9ti_sync_conflict_v1:${encodedOwner(ownerId)}:pending:${encodeURIComponent(operationId)}`;
  }

  private completeMigrationIfDrained(ownerId: string, migrationId: string) {
    const stillPending = this.getPendingOperations().some((operation) =>
      operation.operationId.startsWith(`migration:${migrationId}:`),
    );
    if (!stillPending) this.completeMigration(ownerId, migrationId);
  }

  private notifyWorkspaceChanged() {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("mousi9ti:workspace-changed"));
  }

  private bindWorkspaceNotifications(ownerId: string) {
    this.unbindWorkspaceNotifications();
    if (typeof window === "undefined") return;
    const prefix = `${ACCOUNT_DATA_PREFIX}${encodedOwner(ownerId)}:`;
    if (typeof BroadcastChannel !== "undefined") {
      this.workspaceChannel = new BroadcastChannel(`mousi9ti-workspace-${ownerId}`);
      this.workspaceChannel.onmessage = (message) => {
        if (message.data?.type === "data-changed" && typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("mousi9ti:remote-data-changed"));
        }
      };
    } else if (typeof window !== "undefined") {
      this.workspaceStorageHandler = (storageEvent) => {
        if (storageEvent.key?.startsWith(prefix)) {
          window.dispatchEvent(new CustomEvent("mousi9ti:remote-data-changed"));
        }
      };
      window.addEventListener("storage", this.workspaceStorageHandler);
    }
  }

  private unbindWorkspaceNotifications() {
    this.workspaceChannel?.close();
    this.workspaceChannel = undefined;
    if (this.workspaceStorageHandler && typeof window !== "undefined") {
      window.removeEventListener("storage", this.workspaceStorageHandler);
    }
    this.workspaceStorageHandler = undefined;
  }

  private broadcastWorkspaceDataChanged() {
    this.workspaceChannel?.postMessage({ type: "data-changed" });
  }

  private visibleKeys() {
    const keys = new Set<string>();
    for (let index = 0; index < this.storage.length; index += 1) {
      const key = this.storage.key(index);
      if (!key) continue;
      if (key.startsWith(ACCOUNT_DATA_PREFIX)) {
        const [ownerId, encodedKey] = key.slice(ACCOUNT_DATA_PREFIX.length).split(":");
        if (this.ownerId && decodeURIComponent(ownerId) === this.ownerId) keys.add(decodeURIComponent(encodedKey));
      } else if (
        !SYNC_METADATA_PREFIXES.some((prefix) => key.startsWith(prefix)) &&
        (!this.ownerId || !isSyncableKey(key))
      ) {
        keys.add(key);
      }
    }
    return [...keys];
  }
}

function createFallbackStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(String(key), String(value)); },
  };
}

const fallbackStorage = createFallbackStorage();
const dynamicStorage: Storage = {
  get length() { return currentStorage().length; },
  clear: () => currentStorage().clear(),
  getItem: (key) => currentStorage().getItem(key),
  key: (index) => currentStorage().key(index),
  removeItem: (key) => currentStorage().removeItem(key),
  setItem: (key, value) => currentStorage().setItem(key, value),
};

function currentStorage(): Storage {
  if (typeof window !== "undefined") return window.localStorage;
  if (typeof globalThis.localStorage !== "undefined") return globalThis.localStorage;
  return fallbackStorage;
}

export const appStorage = new LocalFirstStorage(dynamicStorage);