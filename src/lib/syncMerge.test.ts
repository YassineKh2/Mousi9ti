import { describe, expect, it } from "vitest";
import { planMerge, resolveMerge, UnresolvedMergeError } from "./syncMerge";

const live = (value: unknown) => ({ value: JSON.stringify(value), deleted: false });

describe("sync merge", () => {
  it("merges settings per field and asks about every differing setting", () => {
    const account = { Mousi9ti_settings_v1: live({ theme: "dark", bpm: 80, hasSeenTour: false }) };
    const device = { Mousi9ti_settings_v1: JSON.stringify({ theme: "light", bpm: 80, hasSeenTour: true, metronome: true }) };

    const plan = planMerge(account, device);
    expect(plan.conflicts.map((conflict) => conflict.id)).toEqual(["Mousi9ti_settings_v1|field|theme", "Mousi9ti_settings_v1|field|hasSeenTour"]);
    expect(plan.conflicts[0]).toMatchObject({ accountPreview: '"dark"', devicePreview: '"light"', label: "Settings · Theme" });
    expect(() => resolveMerge(account, device, {})).toThrow(UnresolvedMergeError);

    const result = resolveMerge(account, device, { "Mousi9ti_settings_v1|field|theme": "device", "Mousi9ti_settings_v1|field|hasSeenTour": "device" });
    expect(JSON.parse(result.values.Mousi9ti_settings_v1!)).toEqual({ theme: "light", bpm: 80, hasSeenTour: true, metronome: true });
    expect(result.changedKeys).toEqual(["Mousi9ti_settings_v1"]);
  });

  it("unions items by id and raises one conflict per changed item", () => {
    const account = { mous9iti_tasks: live([{ id: "a", text: "Scales", minutes: 5 }, { id: "b", text: "Chords" }]) };
    const device = { mous9iti_tasks: JSON.stringify([{ id: "c", text: "Arpeggios" }, { id: "a", text: "Scales", minutes: 10 }]) };

    const plan = planMerge(account, device);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0]).toMatchObject({
      id: "mous9iti_tasks|item|a",
      label: "Practice tasks · Scales",
      accountPreview: "Minutes: 5",
      devicePreview: "Minutes: 10",
    });

    const keepAccount = resolveMerge(account, device, { "mous9iti_tasks|item|a": "account" });
    expect(JSON.parse(keepAccount.values.mous9iti_tasks!).map((task: { id: string }) => task.id)).toEqual(["a", "b", "c"]);
    expect(JSON.parse(keepAccount.values.mous9iti_tasks!)[0].minutes).toBe(5);
  });

  it("falls back to a whole-collection conflict instead of dropping malformed data", () => {
    const account = { mous9iti_tasks: live([{ id: "a" }, { id: "a" }]) };
    const device = { mous9iti_tasks: "not json" };
    const plan = planMerge(account, device);
    expect(plan.conflicts).toEqual([expect.objectContaining({
      id: "mous9iti_tasks|whole",
      accountPreview: "2 entries",
      devicePreview: "Unreadable saved data (8 characters)",
    })]);
    expect(resolveMerge(account, device, { "mous9iti_tasks|whole": "device" }).values.mous9iti_tasks).toBe("not json");
  });

  it("asks before reviving a collection deleted from the account", () => {
    const account = { Mousi9ti_saved_progressions: { value: null, deleted: true } };
    const device = { Mousi9ti_saved_progressions: JSON.stringify([{ id: "p" }]) };
    expect(planMerge(account, device).conflicts[0]).toMatchObject({ id: "Mousi9ti_saved_progressions|deleted" });
    const kept = resolveMerge(account, device, { "Mousi9ti_saved_progressions|deleted": "account" });
    expect(kept.values.Mousi9ti_saved_progressions).toBeNull();
    expect(kept.changedKeys).toEqual([]);
  });

  it("keeps account-only collections and takes device-only collections", () => {
    const result = resolveMerge(
      { mous9iti_tasks: live([{ id: "a" }]) },
      { Mousi9ti_custom_chords_v1: JSON.stringify([{ id: "chord" }]) },
      {},
    );
    expect(result.changedKeys).toEqual(["Mousi9ti_custom_chords_v1"]);
    expect(result.values.mous9iti_tasks).toBe(JSON.stringify([{ id: "a" }]));
  });

  it("merges schedule days and tags by their natural keys", () => {
    const account = {
      mous9iti_weekly_schedule: live([{ day: "Monday", name: "Speed" }]),
      mous9iti_custom_tags: live(["Warmup", { name: "Theory", category: "general" }]),
    };
    const device = {
      mous9iti_weekly_schedule: JSON.stringify([{ day: "Monday", name: "Theory" }, { day: "Friday", name: "Songs" }]),
      mous9iti_custom_tags: JSON.stringify([{ name: "warmup", category: "general" }, { name: "Theory", category: "technique" }, "Songs"]),
    };
    const plan = planMerge(account, device);
    expect(plan.conflicts.map((conflict) => conflict.id)).toEqual([
      "mous9iti_weekly_schedule|day|Monday",
      "mous9iti_custom_tags|tag|warmup",
      "mous9iti_custom_tags|tag|theory",
    ]);
    const result = resolveMerge(account, device, Object.fromEntries(plan.conflicts.map((conflict) => [conflict.id, "account" as const])));
    expect(JSON.parse(result.values.mous9iti_weekly_schedule!).map((day: { day: string }) => day.day)).toEqual(["Monday", "Friday"]);
    expect(JSON.parse(result.values.mous9iti_custom_tags!)).toEqual(["Warmup", { name: "Theory", category: "general" }, "Songs"]);
  });

  it("does not merge tags past the saved-tag limit", () => {
    const tags = (prefix: string) => Array.from({ length: 10 }, (_, index) => `${prefix}${index}`);
    const plan = planMerge({ mous9iti_custom_tags: live(tags("a")) }, { mous9iti_custom_tags: JSON.stringify(tags("b")) });
    expect(plan.conflicts.map((conflict) => conflict.id)).toEqual(["mous9iti_custom_tags|whole"]);
  });

  it("ignores streak visit bookkeeping but asks when streak progress differs", () => {
    const streak = { currentStreak: 3, longestStreak: 5, graceDaysUsed: 0, history: [{ date: "2025-01-01", practiced: true }] };
    const same = planMerge(
      { Mousi9ti_streak_v1: live({ ...streak, lastVisitDate: "2025-01-02" }) },
      { Mousi9ti_streak_v1: JSON.stringify({ ...streak, lastVisitDate: "2025-01-04" }) },
    );
    expect(same.conflicts).toEqual([]);
    expect(JSON.parse(same.values.Mousi9ti_streak_v1!).lastVisitDate).toBe("2025-01-04");

    const different = planMerge(
      { Mousi9ti_streak_v1: live({ ...streak, lastVisitDate: "2025-01-02" }) },
      { Mousi9ti_streak_v1: JSON.stringify({ ...streak, currentStreak: 9, lastVisitDate: "2025-01-02" }) },
    );
    expect(different.conflicts[0]).toMatchObject({ id: "Mousi9ti_streak_v1|whole", accountPreview: "Current streak: 3", devicePreview: "Current streak: 9" });
    expect(planMerge(
      { Mousi9ti_streak_v1: live({ ...streak, lastVisitDate: "2025-01-02" }) },
      { Mousi9ti_streak_v1: JSON.stringify({ ...streak, lastVisitDate: "2025-01-04", graceDaysUsed: 1 }) },
    ).conflicts).toHaveLength(1);
  });

  it("reports no change when both sides hold equivalent JSON", () => {
    const result = resolveMerge(
      { Mousi9ti_settings_v1: { value: '{"a":1,"b":2}', deleted: false } },
      { Mousi9ti_settings_v1: '{"b":2,"a":1}' },
      {},
    );
    expect(result.conflicts).toEqual([]);
    expect(result.changedKeys).toEqual([]);
  });
});
