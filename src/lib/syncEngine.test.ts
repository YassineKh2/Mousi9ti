import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appStorage, type PendingStorageOperation } from "./localFirstStorage";
import { SyncEngine, type RemoteSyncRecord, type SyncTransport } from "./syncEngine";

const locks = {
  request: async <T>(
    _name: string,
    _options: { ifAvailable: true },
    callback: (lock: unknown | null) => Promise<T>,
  ): Promise<T> => callback({}),
};

beforeEach(() => {
  localStorage.clear();
  appStorage.activateGuestWorkspace();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("opt-in sync engine", () => {
  it("pulls remote values locally without enqueueing an upload loop", async () => {
    appStorage.selectVerifiedAccountWorkspace("owner-a", true);
    const transport: SyncTransport = {
      page: async () => ({
        records: [{
          recordId: "Mousi9ti_settings_v1",
          revision: 3,
          sequence: 3,
          value: '{"theme":"light"}',
          deleted: false,
          operationId: "remote-op",
          updatedAt: 10,
        }],
        nextSequence: 3,
        hasMore: false,
      }),
      apply: vi.fn(),
    };
    const engine = new SyncEngine({ ownerId: "owner-a", transport, lockManager: locks });
    await engine.start();
    expect(appStorage.getItem("Mousi9ti_settings_v1")).toBe('{"theme":"light"}');
    expect(appStorage.getRevision("Mousi9ti_settings_v1")).toBe(3);
    expect(appStorage.getPendingOperations()).toEqual([]);
    expect(transport.apply).not.toHaveBeenCalled();
    engine.stop();
  });

  it("pushes durable queued values and acknowledges their revision", async () => {
    appStorage.selectVerifiedAccountWorkspace("owner-a", true);
    appStorage.setItem("mous9iti_tasks", '[{"id":"offline-task"}]');
    const transport: SyncTransport = {
      page: async () => ({ records: [], nextSequence: 0, hasMore: false }),
      apply: vi.fn(async (_operation: PendingStorageOperation) => ({
        revision: 1,
        conflict: false,
        duplicate: false,
      })),
    };
    const engine = new SyncEngine({ ownerId: "owner-a", transport, lockManager: locks });
    await engine.start();
    expect(transport.apply).toHaveBeenCalledTimes(1);
    expect(appStorage.getPendingOperations()).toEqual([]);
    expect(appStorage.getRevision("mous9iti_tasks")).toBe(1);
    engine.stop();
  });

  it("does not overwrite locally edited account records during pull", async () => {
    appStorage.selectVerifiedAccountWorkspace("owner-a", true);
    appStorage.setItem("Mousi9ti_settings_v1", '{"theme":"dark"}');
    let remote: RemoteSyncRecord = {
      recordId: "Mousi9ti_settings_v1",
      revision: 5,
      sequence: 5,
      value: '{"theme":"light"}',
      deleted: false,
      operationId: "remote-op",
      updatedAt: 10,
    };
    const transport: SyncTransport = {
      page: async () => ({ records: [remote], nextSequence: remote.sequence, hasMore: false }),
      apply: vi.fn(async (operation) => {
        remote = {
          ...remote,
          revision: 6,
          sequence: 6,
          value: operation.value,
          deleted: operation.value === null,
          operationId: operation.operationId,
        };
        return { revision: 6, conflict: true, duplicate: false };
      }),
    };
    const engine = new SyncEngine({ ownerId: "owner-a", transport, lockManager: locks });
    await engine.start();
    expect(appStorage.getItem("Mousi9ti_settings_v1")).toBe('{"theme":"dark"}');
    expect(transport.apply).toHaveBeenCalledTimes(1);
    expect(engine.currentStatus).toBe("conflict");
    engine.stop();
  });

  it("never connects when Web Locks are unavailable", async () => {
    appStorage.selectVerifiedAccountWorkspace("owner-a", true);
    const transport: SyncTransport = {
      page: vi.fn(async () => ({ records: [], nextSequence: 0, hasMore: false })),
      apply: vi.fn(),
    };
    const engine = new SyncEngine({ ownerId: "owner-a", transport, lockManager: undefined });
    await engine.start();
    expect(engine.currentStatus).toBe("unsupported");
    expect(transport.page).not.toHaveBeenCalled();
    engine.stop();
  });

  it("retains offline edits and pushes them after connectivity returns", async () => {
    appStorage.selectVerifiedAccountWorkspace("owner-a", true);
    appStorage.setItem("mous9iti_tasks", '[{"id":"offline"}]');
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const transport: SyncTransport = {
      page: async () => ({ records: [], nextSequence: 0, hasMore: false }),
      apply: vi.fn(async () => ({ revision: 1, conflict: false, duplicate: false })),
    };
    const engine = new SyncEngine({ ownerId: "owner-a", transport, lockManager: locks });
    await engine.start();
    expect(engine.currentStatus).toBe("offline-pending");
    expect(appStorage.getPendingOperations()).toHaveLength(1);
    expect(transport.apply).not.toHaveBeenCalled();

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    await engine.syncOnce();
    expect(appStorage.getPendingOperations()).toEqual([]);
    expect(transport.apply).toHaveBeenCalledOnce();
    engine.stop();
  });

  it("backs off after failed delivery and retains the operation until an acknowledgement", async () => {
    vi.spyOn(Date, "now").mockReturnValue(10_000);
    appStorage.selectVerifiedAccountWorkspace("owner-a", true);
    appStorage.setItem("mous9iti_tasks", '[{"id":"retry"}]');
    const apply = vi.fn()
      .mockRejectedValueOnce(new Error("temporary network failure"))
      .mockResolvedValueOnce({ revision: 1, conflict: false, duplicate: false });
    const transport: SyncTransport = {
      page: async () => ({ records: [], nextSequence: 0, hasMore: false }),
      apply,
    };
    const engine = new SyncEngine({ ownerId: "owner-a", transport, lockManager: locks });
    await engine.start();
    const [pending] = appStorage.getPendingOperations();
    expect(engine.currentStatus).toBe("error");
    expect(pending.attempts).toBe(1);
    expect(pending.nextAttemptAt).toBeGreaterThan(10_000);

    vi.spyOn(Date, "now").mockReturnValue(pending.nextAttemptAt + 1);
    await engine.syncOnce();
    expect(appStorage.getPendingOperations()).toEqual([]);
    expect(apply).toHaveBeenCalledTimes(2);
    engine.stop();
  });

  it("ignores an in-flight acknowledgement after the active account changes", async () => {
    appStorage.selectVerifiedAccountWorkspace("owner-a", true);
    appStorage.setItem("mous9iti_tasks", '[{"id":"account-a"}]');
    let resolveApply: ((result: { revision: number; conflict: boolean; duplicate: boolean }) => void) | undefined;
    const transport: SyncTransport = {
      page: async () => ({ records: [], nextSequence: 0, hasMore: false }),
      apply: vi.fn(() => new Promise<{ revision: number; conflict: boolean; duplicate: boolean }>(resolve => { resolveApply = resolve; })),
    };
    const engine = new SyncEngine({ ownerId: "owner-a", transport, lockManager: locks });
    const running = engine.start();
    await vi.waitFor(() => expect(transport.apply).toHaveBeenCalledOnce());

    appStorage.selectVerifiedAccountWorkspace("owner-b", false);
    appStorage.setItem("mous9iti_tasks", '[{"id":"account-b"}]');
    engine.stop();
    resolveApply!({ revision: 1, conflict: false, duplicate: false });
    await running;

    expect(appStorage.activeOwnerId).toBe("owner-b");
    expect(appStorage.getItem("mous9iti_tasks")).toBe('[{"id":"account-b"}]');
    expect(appStorage.getPendingOperations()).toHaveLength(1);
    appStorage.activateAccountWorkspace("owner-a", true);
    expect(appStorage.getItem("mous9iti_tasks")).toBe('[{"id":"account-a"}]');
    expect(appStorage.getPendingOperations()).toHaveLength(1);
  });

  it("releases a stalled worker lock on timeout while retaining its durable operation", async () => {
    vi.useFakeTimers();
    appStorage.selectVerifiedAccountWorkspace("owner-a", true);
    appStorage.setItem("mous9iti_tasks", '[{"id":"stalled"}]');
    const transport: SyncTransport = {
      page: async () => ({ records: [], nextSequence: 0, hasMore: false }),
      apply: vi.fn(() => new Promise<never>(() => {})),
    };
    let lockHeld = false;
    const exclusiveLocks = {
      request: async <T>(_name: string, _options: { ifAvailable: true }, callback: (lock: unknown | null) => Promise<T>) => {
        if (lockHeld) return null;
        lockHeld = true;
        try { return await callback({}); }
        finally { lockHeld = false; }
      },
    };
    const engine = new SyncEngine({ ownerId: "owner-a", transport, lockManager: exclusiveLocks });
    const running = engine.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(transport.apply).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(20_001);
    await running;
    expect(engine.currentStatus).toBe("error");
    expect(appStorage.getPendingOperations()).toHaveLength(1);
    engine.stop();
  });

  it("preserves a local edit made while a remote pull is in flight", async () => {
    appStorage.selectVerifiedAccountWorkspace("owner-a", true);
    let remote: RemoteSyncRecord = {
      recordId: "Mousi9ti_settings_v1",
      revision: 1,
      sequence: 1,
      value: '{"theme":"dark"}',
      deleted: false,
      operationId: "remote-one",
      updatedAt: 1,
    };
    let firstPage = true;
    const transport: SyncTransport = {
      page: vi.fn(async (afterSequence) => {
        if (firstPage) {
          firstPage = false;
          appStorage.setItem("Mousi9ti_settings_v1", '{"theme":"light"}');
          return { records: [remote], nextSequence: remote.sequence, hasMore: false };
        }
        return { records: [], nextSequence: Math.max(afterSequence, remote.sequence), hasMore: false };
      }),
      apply: vi.fn(async (operation) => {
        remote = { ...remote, sequence: 2, revision: 2, value: operation.value, deleted: operation.value === null, operationId: operation.operationId };
        return { revision: 2, conflict: false, duplicate: false };
      }),
    };
    const engine = new SyncEngine({ ownerId: "owner-a", transport, lockManager: locks });
    await engine.start();
    expect(appStorage.getItem("Mousi9ti_settings_v1")).toBe('{"theme":"light"}');
    expect(appStorage.getPendingOperations()).toEqual([]);
    expect(transport.apply).toHaveBeenCalledOnce();
    engine.stop();
  });
});