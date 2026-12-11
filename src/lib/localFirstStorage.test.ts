import assert from "node:assert/strict";
import { it } from "node:test";
import { LocalFirstStorage } from "./localFirstStorage";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(String(key), String(value)); }
}

class FailingStorage extends MemoryStorage {
  failPrefix: string | null = null;
  override setItem(key: string, value: string) {
    if (this.failPrefix && key.startsWith(this.failPrefix)) throw new DOMException("Quota exceeded", "QuotaExceededError");
    super.setItem(key, value);
  }
}

it("keeps guest keys and values unchanged while account caches are isolated", () => {
  const backing = new MemoryStorage();
  const store = new LocalFirstStorage(backing);
  store.setItem("mous9iti_tasks", '[{"id":"guest"}]');

  store.activateAccountWorkspace("users:A", false);
  assert.equal(store.getItem("mous9iti_tasks"), null);
  store.setItem("mous9iti_tasks", '[{"id":"account-a"}]');
  assert.equal(store.getPendingOperations()[0].value, '[{"id":"account-a"}]');

  store.activateAccountWorkspace("users:B", false);
  assert.equal(store.getItem("mous9iti_tasks"), null);
  store.setItem("mous9iti_tasks", '[{"id":"account-b"}]');

  store.activateGuestWorkspace();
  assert.equal(store.getItem("mous9iti_tasks"), '[{"id":"guest"}]');
  store.activateAccountWorkspace("users:A", false);
  assert.equal(store.getItem("mous9iti_tasks"), '[{"id":"account-a"}]');
});

it("persists payload operations and deletion tombstones in the owner queue", () => {
  const store = new LocalFirstStorage(new MemoryStorage());
  store.activateAccountWorkspace("users:A", true);
  store.setItem("mous9iti_tasks", '[{"id":"a"}]');
  const [write] = store.getPendingOperations();
  assert.equal(write.recordId, "mous9iti_tasks");
  assert.equal(write.value, '[{"id":"a"}]');
  assert.equal(write.baseRevision, 0);

  store.removeItem("mous9iti_tasks");
  const [tombstone] = store.getPendingOperations();
  assert.equal(tombstone.value, null);
  assert.notEqual(tombstone.operationId, write.operationId);
});

it("acknowledges idempotently and records the server revision", () => {
  const store = new LocalFirstStorage(new MemoryStorage());
  store.activateAccountWorkspace("users:A", true);
  store.setItem("Mousi9ti_settings_v1", '{"theme":"dark"}');
  const [operation] = store.getPendingOperations();

  store.acknowledge(operation.operationId, 4);
  store.acknowledge(operation.operationId, 4);
  assert.deepEqual(store.getPendingOperations(), []);
  assert.equal(store.getRevision("Mousi9ti_settings_v1"), 4);
});

it("replays a prepared local journal for the matching verified account", () => {
  const backing = new MemoryStorage();
  const owner = "users:A";
  const encodedOwner = encodeURIComponent(owner);
  const logicalKey = "mous9iti_tasks";
  const physicalKey = `Mousi9ti_account_data_v1:${encodedOwner}:${encodeURIComponent(logicalKey)}`;
  const journalKey = `Mousi9ti_sync_journal_v1:${encodedOwner}:recovery`;
  const queueKey = `Mousi9ti_sync_queue_v1:${encodedOwner}:operation-recovered`;
  const operation = {
    operationId: "operation-recovered",
    recordId: logicalKey,
    value: '[{"id":"recovered"}]',
    baseRevision: 0,
    attempts: 0,
    nextAttemptAt: 0,
    createdAt: 1,
    state: "pending",
  };
  backing.setItem(journalKey, JSON.stringify({
    physicalKey,
    previousValue: null,
    nextValue: operation.value,
    metadataChanges: [{ key: queueKey, previousValue: null, nextValue: JSON.stringify(operation) }],
    writtenAt: 1,
  }));

  const store = new LocalFirstStorage(backing);
  store.activateAccountWorkspace(owner, true);
  assert.equal(store.getItem(logicalKey), operation.value);
  assert.equal(store.getPendingOperations()[0].operationId, operation.operationId);
  assert.equal(backing.getItem(journalKey), null);
});

it("compacts repeated unsent writes to the newest recoverable snapshot", () => {
  const store = new LocalFirstStorage(new MemoryStorage());
  store.activateAccountWorkspace("users:A", true);
  store.setItem("Mousi9ti_settings_v1", '{"theme":"dark"}');
  const first = store.getPendingOperations()[0];
  store.setItem("Mousi9ti_settings_v1", '{"theme":"light"}');
  const [latest] = store.getPendingOperations();
  assert.equal(store.getPendingOperations().length, 1);
  assert.notEqual(latest.operationId, first.operationId);
  assert.equal(latest.value, '{"theme":"light"}');
  assert.deepEqual(store.getLocalConflicts("users:A").map((conflict) => conflict.value), ['{"theme":"dark"}']);
});

it("keeps the previous local value and queue when journal or queue writes hit quota", () => {
  const backing = new FailingStorage();
  const store = new LocalFirstStorage(backing);
  store.activateAccountWorkspace("users:A", true);
  store.setItem("Mousi9ti_settings_v1", '{"theme":"dark"}');
  const before = store.getPendingOperations();

  backing.failPrefix = "Mousi9ti_sync_journal_v1:";
  assert.throws(() => store.setItem("Mousi9ti_settings_v1", '{"theme":"light"}'));
  assert.equal(store.getItem("Mousi9ti_settings_v1"), '{"theme":"dark"}');
  assert.deepEqual(store.getPendingOperations(), before);

  backing.failPrefix = "Mousi9ti_sync_queue_v1:";
  assert.throws(() => store.setItem("Mousi9ti_timer_preferences_v1", "{}"));
  assert.equal(store.getItem("Mousi9ti_timer_preferences_v1"), null);
  assert.deepEqual(store.getPendingOperations(), before);
});

it("retains operations written by separate tab adapters sharing browser storage", () => {
  const backing = new MemoryStorage();
  const firstTab = new LocalFirstStorage(backing);
  const secondTab = new LocalFirstStorage(backing);
  firstTab.activateAccountWorkspace("users:A", true);
  secondTab.activateAccountWorkspace("users:A", true);
  firstTab.setItem("Mousi9ti_settings_v1", '{"theme":"dark"}');
  secondTab.setItem("Mousi9ti_sessions_v1", '[{"id":"session"}]');
  expectPending(firstTab, ["Mousi9ti_settings_v1", "Mousi9ti_sessions_v1"]);
});

it("does not switch to an account workspace when the opt-in metadata cannot persist", () => {
  const backing = new FailingStorage();
  const store = new LocalFirstStorage(backing);
  store.setItem("mous9iti_tasks", '[{"id":"guest"}]');
  backing.failPrefix = "Mousi9ti_sync_enabled_v1:";
  assert.throws(() => store.selectVerifiedAccountWorkspace("users:A", true));
  assert.equal(store.activeOwnerId, null);
  assert.equal(store.getItem("mous9iti_tasks"), '[{"id":"guest"}]');
});

it("falls back to guest rather than retaining the previous account after recovery failure", () => {
  const backing = new MemoryStorage();
  const store = new LocalFirstStorage(backing);
  store.setItem("mous9iti_tasks", '[{"id":"guest"}]');
  store.activateAccountWorkspace("users:A", false);
  store.setItem("mous9iti_tasks", '[{"id":"account-a"}]');
  backing.setItem("Mousi9ti_sync_journal_v1:users%3AB:damaged", "{");

  assert.throws(() => store.activateAccountWorkspace("users:B", false));
  assert.equal(store.activeOwnerId, null);
  assert.equal(store.getItem("mous9iti_tasks"), '[{"id":"guest"}]');
});

it("keeps account caches and pending work when clearing the guest workspace", () => {
  const backing = new MemoryStorage();
  const store = new LocalFirstStorage(backing);
  store.setItem("mous9iti_tasks", '[{"id":"guest"}]');
  store.activateAccountWorkspace("users:A", true);
  store.setItem("mous9iti_tasks", '[{"id":"account-a"}]');
  const accountQueue = store.getPendingOperations();

  store.activateGuestWorkspace();
  store.clear();
  assert.equal(store.getItem("mous9iti_tasks"), null);
  store.activateAccountWorkspace("users:A", true);
  assert.equal(store.getItem("mous9iti_tasks"), '[{"id":"account-a"}]');
  assert.deepEqual(store.getPendingOperations(), accountQueue);
});

it("restores the explicitly selected local workspace after a browser app restart", () => {
  const backing = new MemoryStorage();
  const firstLoad = new LocalFirstStorage(backing);
  firstLoad.setItem("mous9iti_tasks", '[{"id":"guest"}]');
  firstLoad.selectVerifiedAccountWorkspace("users:A", false);
  firstLoad.setItem("mous9iti_tasks", '[{"id":"account-a"}]');

  const restartedApp = new LocalFirstStorage(backing);
  assert.equal(restartedApp.activateOfflineAccountWorkspace("users:A"), true);
  assert.equal(restartedApp.isSyncEnabled, false);
  assert.equal(restartedApp.getItem("mous9iti_tasks"), '[{"id":"account-a"}]');
  restartedApp.activateGuestWorkspace();
  assert.equal(restartedApp.getItem("mous9iti_tasks"), '[{"id":"guest"}]');
});

it("turns sync on by default and keeps a pause for the account on this device", () => {
  const backing = new MemoryStorage();
  const store = new LocalFirstStorage(backing);
  assert.equal(store.getSyncPreference("users:A"), true);
  store.selectVerifiedAccountWorkspace("users:A", true);
  store.setSyncEnabled(false);
  store.suspendSync();
  store.clearSelectedAccountWorkspace();

  const nextVisit = new LocalFirstStorage(backing);
  assert.equal(nextVisit.getSyncPreference("users:A"), false);
  assert.equal(nextVisit.getSyncPreference("users:B"), true);
});

it("tracks whether each account was set up on this device, including workspaces from before tracking", () => {
  const backing = new MemoryStorage();
  const store = new LocalFirstStorage(backing);
  assert.equal(store.getDeviceSyncSetup("users:A"), null);

  store.selectVerifiedAccountWorkspace("users:A", false);
  assert.equal(store.getDeviceSyncSetup("users:A"), "complete");

  store.returnToGuestWorkspace();
  assert.equal(store.activeOwnerId, null);
  assert.equal(store.getDeviceSyncSetup("users:A"), "guest");

  store.setDeviceSyncSetup("users:A", "complete");
  assert.equal(new LocalFirstStorage(backing).getDeviceSyncSetup("users:A"), "complete");
});

it("reads and protects unsent changes of an account that is not shown", () => {
  const backing = new MemoryStorage();
  const store = new LocalFirstStorage(backing);
  store.setItem("mous9iti_tasks", '[{"id":"guest"}]');
  store.selectVerifiedAccountWorkspace("users:A", false);
  store.setItem("mous9iti_tasks", '[{"id":"unsent"}]');
  store.clearSelectedAccountWorkspace();

  assert.equal(store.getPendingOperationsForOwner("users:A").length, 1);
  assert.equal(store.getPendingOperationsForOwner("users:B").length, 0);
  assert.throws(() => store.discardUnsyncedAccountCache("users:A"));
  store.activateAccountWorkspace("users:A", false);
  assert.equal(store.getItem("mous9iti_tasks"), '[{"id":"unsent"}]');
});

it("removes a downloaded account copy without unsent changes and keeps guest data", () => {
  const backing = new MemoryStorage();
  const store = new LocalFirstStorage(backing);
  store.setItem("mous9iti_tasks", '[{"id":"guest"}]');
  store.selectVerifiedAccountWorkspace("users:A", false);
  store.applyRemote("mous9iti_tasks", '[{"id":"account"}]', 2, false);

  store.discardUnsyncedAccountCache("users:A");
  assert.equal(store.activeOwnerId, null);
  assert.equal(store.hasLocalAccountWorkspace("users:A"), false);
  assert.equal(store.getItem("mous9iti_tasks"), '[{"id":"guest"}]');
});

function expectPending(store: LocalFirstStorage, recordIds: string[]) {
  assert.deepEqual(store.getPendingOperations().map((operation) => operation.recordId).sort(), recordIds.sort());
}