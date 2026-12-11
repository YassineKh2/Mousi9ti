import {
  appStorage,
  PendingStorageOperation,
  SyncableStorageKey,
} from "./localFirstStorage";
import { getRateLimitMessage } from "./accountErrors";

const REQUEST_TIMEOUT_MS = 20_000;

export async function withRequestTimeout<T>(request: Promise<T>): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("Sync request timed out")), REQUEST_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

export interface RemoteSyncRecord {
  recordId: SyncableStorageKey;
  revision: number;
  sequence: number;
  value: string | null;
  deleted: boolean;
  operationId: string;
  updatedAt: number;
}

export interface SyncTransport {
  hasConflicts?: () => Promise<boolean>;
  page(afterSequence: number): Promise<{
    records: RemoteSyncRecord[];
    nextSequence: number;
    hasMore: boolean;
  }>;
  apply(operation: PendingStorageOperation): Promise<{
    revision: number;
    conflict: boolean;
    duplicate: boolean;
  }>;
}

export type SyncStatus =
  | "local-only"
  | "paused"
  | "offline-pending"
  | "syncing"
  | "synced"
  | "conflict"
  | "error"
  | "unsupported";

type LockManagerLike = {
  request<T>(
    name: string,
    options: { ifAvailable: true },
    callback: (lock: unknown | null) => Promise<T>,
  ): Promise<T | null>;
};

export class SyncEngine {
  private running = false;
  private timer: number | undefined;
  private readonly ownerId: string;
  private readonly lockManager?: LockManagerLike;
  private status: SyncStatus = "paused";
  private onStatus: (
    status: SyncStatus,
    pendingCount: number,
    errorMessage?: string,
  ) => void;

  constructor(options: {
    ownerId: string;
    transport: SyncTransport;
    lockManager?: LockManagerLike;
    onStatus?: (status: SyncStatus, pendingCount: number, errorMessage?: string) => void;
  }) {
    this.ownerId = options.ownerId;
    this.transport = options.transport;
    this.lockManager = options.lockManager ??
      (typeof navigator !== "undefined" && "locks" in navigator
        ? navigator.locks as unknown as LockManagerLike
        : undefined);
    this.onStatus = options.onStatus ?? (() => {});
  }

  private readonly transport: SyncTransport;

  start() {
    if (this.running) return Promise.resolve();
    this.running = true;
    window.addEventListener("online", this.handleOnline);
    this.timer = window.setInterval(() => void this.syncOnce(), 15_000);
    return this.syncOnce();
  }

  pause() {
    this.stopWorker();
    appStorage.setSyncEnabled(false);
    this.publish("paused");
  }

  stop() {
    this.stopWorker();
    this.publish("local-only");
  }

  async syncOnce() {
    if (!this.running) return;
    if (!navigator.onLine) {
      this.publish(appStorage.getPendingOperations().length ? "offline-pending" : "paused");
      return;
    }
    if (!this.lockManager) {
      this.publish("unsupported");
      return;
    }
    try {
      await this.lockManager.request(
        `mousi9ti-sync-${this.ownerId}`,
        { ifAvailable: true },
        async (lock) => {
          if (!lock || !this.running) return;
          await this.runLockedSync();
        },
      );
    } catch (error) {
      this.publish("error", error);
    }
  }

  private async runLockedSync() {
    if (!this.isCurrent()) return;
    this.publish("syncing");
    let remoteChanged = await this.pullRemote();
    let hadConflict = false;
    try {
      while (this.running) {
        const operation = appStorage.getPendingOperations()[0];
        if (!operation) break;
        if (operation.nextAttemptAt > Date.now()) break;
        const attempts = operation.attempts + 1;
        appStorage.setOperationState(operation.operationId, "inFlight", attempts);
        try {
          const result = await withRequestTimeout(this.transport.apply(operation));
          if (!this.isCurrent()) return;
          appStorage.acknowledge(operation.operationId, result.revision);
          if (result.conflict) appStorage.resetPullCursor();
          hadConflict ||= result.conflict;
        } catch (error) {
          const backoff = Math.min(300_000, 1_000 * 2 ** Math.min(attempts, 8));
          appStorage.deferOperation(
            operation.operationId,
            attempts,
            Date.now() + backoff + Math.floor(Math.random() * Math.min(backoff / 4, 5_000)),
          );
          throw error;
        }
      }
      remoteChanged = (await this.pullRemote()) || remoteChanged;
      if (remoteChanged) {
        appStorage.notifyLocalDataChanged();
      }
      if (this.running) {
        const pending = appStorage.getPendingOperations();
        if (this.transport.hasConflicts) {
          const hasConflicts = await withRequestTimeout(this.transport.hasConflicts());
          if (!this.isCurrent()) return;
          hadConflict ||= hasConflicts;
        }
        this.publish(
          hadConflict ? "conflict" : pending.length > 0 ? "error" : "synced",
        );
      }
    } catch (error) {
      this.publish("error", error);
    }
  }

  private async pullRemote() {
    let remoteChanged = false;
    const localPending = new Set(
      appStorage.getPendingOperations().map((operation) => operation.recordId),
    );
    let cursor = appStorage.getPullCursor();
    let hasMore = true;
    while (hasMore && this.running) {
      const page = await withRequestTimeout(this.transport.page(cursor));
      if (!this.isCurrent()) return remoteChanged;
      for (const record of page.records) {
        if (
          localPending.has(record.recordId) ||
          appStorage.getPendingOperations().some((operation) => operation.recordId === record.recordId)
        ) continue;
        const current = appStorage.getItem(record.recordId);
        const next = record.deleted ? null : record.value;
        if (current !== next || appStorage.getRevision(record.recordId) !== record.revision) {
          appStorage.applyRemote(record.recordId, next, record.revision, false);
          remoteChanged = true;
        }
      }
      hasMore = page.hasMore;
      if (page.nextSequence < cursor || (hasMore && page.nextSequence === cursor)) {
        throw new Error("Remote sync cursor did not advance");
      }
      appStorage.setPullCursor(page.nextSequence);
      cursor = page.nextSequence;
    }
    return remoteChanged;
  }

  private readonly handleOnline = () => { void this.syncOnce(); };

  private stopWorker() {
    this.running = false;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    window.removeEventListener("online", this.handleOnline);
  }

  private publish(status: SyncStatus, error?: unknown) {
    if (appStorage.activeOwnerId !== this.ownerId) return;
    if (!this.running && status !== "paused" && status !== "local-only") return;
    if (status === "synced") {
      try {
        appStorage.markSynced();
      } catch {
        status = "error";
      }
    }
    this.status = status;
    this.onStatus(
      status,
      appStorage.getPendingOperations().length,
      status === "error"
        ? getRateLimitMessage(error) ?? "Sync could not complete. Local changes remain saved and will retry automatically."
        : undefined,
    );
  }

  private isCurrent() {
    return this.running && appStorage.activeOwnerId === this.ownerId;
  }

  get currentStatus() { return this.status; }
}