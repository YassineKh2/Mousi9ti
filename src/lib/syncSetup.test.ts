import { describe, expect, it } from "vitest";
import { DEFAULT_BASS_WEEKLY_SCHEDULE, DEFAULT_PIANO_WEEKLY_SCHEDULE, DEFAULT_WEEKLY_SCHEDULE } from "../data/routineTemplates";
import { LocalFirstStorage } from "./localFirstStorage";
import { DEFAULT_DASHBOARD_LAYOUT } from "./storage";
import type { RemoteSyncRecord } from "./syncEngine";
import { planMerge, resolveMerge } from "./syncMerge";
import {
  fetchRemoteWorkspace,
  guestMergeSnapshot,
  installRemoteWorkspace,
  setupChanges,
} from "./syncSetup";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(String(key), String(value)); }
}

const OWNER = "users:A";
const emptySchedule = (template: typeof DEFAULT_WEEKLY_SCHEDULE) =>
  JSON.stringify(template.map((day) => ({ ...day, tasks: [] })));

const record = (recordId: RemoteSyncRecord["recordId"], value: string | null, revision: number, sequence: number): RemoteSyncRecord => ({
  recordId, value, revision, sequence, deleted: value === null, operationId: `op-${sequence}`, updatedAt: sequence,
});

describe("first-visit defaults", () => {
  it("counts every saved value, including empty tasks and generated defaults, as device data", () => {
    const store = new LocalFirstStorage(new MemoryStorage());
    expect(guestMergeSnapshot(store)).toEqual({});
    store.setItem("mous9iti_tasks", "[]");
    store.setItem("Mousi9ti_dashboard_layout_v2", JSON.stringify(DEFAULT_DASHBOARD_LAYOUT));
    for (const template of [DEFAULT_WEEKLY_SCHEDULE, DEFAULT_PIANO_WEEKLY_SCHEDULE, DEFAULT_BASS_WEEKLY_SCHEDULE]) {
      store.setItem("mous9iti_weekly_schedule", emptySchedule(template));
      expect(guestMergeSnapshot(store)).toEqual({
        mous9iti_tasks: "[]",
        Mousi9ti_dashboard_layout_v2: JSON.stringify(DEFAULT_DASHBOARD_LAYOUT),
        mous9iti_weekly_schedule: emptySchedule(template),
      });
    }
  });
});

describe("sync setup storage steps", () => {
  it("reads every page and keeps the newest version of a record that moved", async () => {
    const pages = [
      { records: [record("mous9iti_tasks", '["old"]', 1, 1), record("Mousi9ti_settings_v1", "{}", 1, 2)], nextSequence: 2, hasMore: true },
      { records: [record("mous9iti_tasks", '["new"]', 2, 3)], nextSequence: 3, hasMore: false },
    ];
    const remote = await fetchRemoteWorkspace(async (after) => pages[after === 0 ? 0 : 1]);
    expect(remote.cursor).toBe(3);
    expect(remote.records.map((item) => [item.recordId, item.value])).toEqual([
      ["Mousi9ti_settings_v1", "{}"],
      ["mous9iti_tasks", '["new"]'],
    ]);
  });

  it("refuses a page cursor that does not move forward", async () => {
    await expect(fetchRemoteWorkspace(async () => ({ records: [], nextSequence: 0, hasMore: true }))).rejects.toThrow("incomplete");
  });

  it("downloads the account without changing guest data or queuing uploads", () => {
    const store = new LocalFirstStorage(new MemoryStorage());
    store.setItem("mous9iti_tasks", '[{"id":"guest"}]');
    installRemoteWorkspace(store, OWNER, { records: [record("mous9iti_tasks", '[{"id":"account"}]', 3, 7)], cursor: 7 });

    expect(store.activeOwnerId).toBe(OWNER);
    expect(store.getItem("mous9iti_tasks")).toBe('[{"id":"account"}]');
    expect(store.getRevision("mous9iti_tasks")).toBe(3);
    expect(store.getPullCursor()).toBe(7);
    expect(store.getPendingOperations()).toEqual([]);
    expect(store.getGuestStorageSnapshot()).toEqual({ mous9iti_tasks: '[{"id":"guest"}]' });
  });

  it("never replaces an account copy that still has unsent changes", () => {
    const store = new LocalFirstStorage(new MemoryStorage());
    store.selectVerifiedAccountWorkspace(OWNER, false);
    store.setItem("mous9iti_tasks", '[{"id":"unsent"}]');
    store.activateGuestWorkspace();

    expect(() => installRemoteWorkspace(store, OWNER, { records: [], cursor: 0 })).toThrow("unsent changes");
    store.activateAccountWorkspace(OWNER, false);
    expect(store.getItem("mous9iti_tasks")).toBe('[{"id":"unsent"}]');
  });

  it("uploads only the keys a merge changed", () => {
    const account = {
      Mousi9ti_settings_v1: { value: '{"theme":"dark"}', deleted: false },
      mous9iti_tasks: { value: '[{"id":"a","text":"Scales"}]', deleted: false },
    };
    const device = { Mousi9ti_settings_v1: '{"theme":"light"}', mous9iti_tasks: '[{"id":"a","text":"Scales"}]' };
    const [conflict] = planMerge(account, device).conflicts;

    expect(setupChanges(resolveMerge(account, device, { [conflict.id]: "account" }))).toEqual([]);

    expect(setupChanges(resolveMerge(account, device, { [conflict.id]: "device" }))).toEqual([
      { recordId: "Mousi9ti_settings_v1", value: '{"theme":"light"}' },
    ]);
  });

  it("enforces byte limits before starting an atomic upload", () => {
    const upload = (values: Parameters<typeof resolveMerge>[1]) => setupChanges(resolveMerge({}, values, {}));
    expect(upload({ mous9iti_tasks: "x".repeat(700_000) })).toHaveLength(1);
    expect(() => upload({ mous9iti_tasks: "x".repeat(700_001) })).toThrow("700,000 bytes");
    expect(() => upload({ mous9iti_tasks: "\u00e9".repeat(350_001) })).toThrow("700,000 bytes");
    expect(() => upload({
      mous9iti_tasks: "x".repeat(700_000),
      Mousi9ti_settings_v1: "x".repeat(700_000),
      Mousi9ti_sessions_v1: "x".repeat(700_000),
    })).toThrow("2 MiB");
  });
});
