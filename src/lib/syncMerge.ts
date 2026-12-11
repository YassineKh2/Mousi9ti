import type { SyncableStorageKey } from "./localFirstStorage";
import { SYNC_COLLECTION_LABELS, humanizeFieldName } from "./syncCollections";

export type MergeChoice = "account" | "device";
export type MergeChoices = Record<string, MergeChoice | undefined>;

export interface AccountRecordState {
  value: string | null;
  deleted: boolean;
}

export type AccountMergeSnapshot = Partial<Record<SyncableStorageKey, AccountRecordState>>;
export type DeviceMergeSnapshot = Partial<Record<SyncableStorageKey, string>>;

export type MergeConflictKind = "whole" | "field" | "item" | "day" | "tag" | "deleted";

export interface MergeConflict {
  id: string;
  recordId: SyncableStorageKey;
  kind: MergeConflictKind;
  collection: string;
  label: string;
  accountPreview: string;
  devicePreview: string;
}

export interface MergeResult {
  conflicts: MergeConflict[];
  /** Final value for every collection present on either side; null means absent or deleted. */
  values: Partial<Record<SyncableStorageKey, string | null>>;
  /** Collections whose final value differs from the account's current value. */
  changedKeys: SyncableStorageKey[];
  unresolved: string[];
}

export class UnresolvedMergeError extends Error {
  constructor(readonly conflictIds: string[]) {
    super("Choose a version for every conflict before merging.");
    this.name = "UnresolvedMergeError";
  }
}

const MAX_SAVED_CUSTOM_TAGS = 15;
const MERGE_KEY_ORDER = Object.keys(SYNC_COLLECTION_LABELS) as SyncableStorageKey[];

class ShapeError extends Error {}

interface MergeContext {
  key: SyncableStorageKey;
  collection: string;
  choices: MergeChoices;
  conflicts: MergeConflict[];
  unresolved: string[];
}

type JsonObject = Record<string, unknown>;
type Strategy = (accountRaw: string, deviceRaw: string, context: MergeContext) => string;

function isPlainObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(value: JsonObject, key: string) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, sortValue(value[key])]),
    );
  }
  return value;
}

function equal(left: unknown, right: unknown) {
  return JSON.stringify(sortValue(left)) === JSON.stringify(sortValue(right));
}

function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new ShapeError();
  }
}

function tryParse(raw: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

function truncate(text: string, length: number) {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

function entries(count: number) {
  return `${count} ${count === 1 ? "entry" : "entries"}`;
}

function formatValue(value: unknown): string {
  if (value === undefined) return "Not set";
  if (value === null) return "Empty";
  if (typeof value === "string") return `"${truncate(value, 48)}"`;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return entries(value.length);
  return truncate(JSON.stringify(value), 48);
}

function differingFieldsPreview(source: JsonObject, other: JsonObject) {
  const keys = [...Object.keys(source), ...Object.keys(other).filter((key) => !hasOwn(source, key))];
  const differing = keys.filter((key) => !equal(source[key], other[key]));
  const shown = differing
    .slice(0, 3)
    .map((key) => `${humanizeFieldName(key)}: ${formatValue(source[key])}`);
  if (differing.length > 3) shown.push(`+${differing.length - 3} more`);
  return shown.join(" · ") || "Same content";
}

function summarize(raw: string) {
  const parsed = tryParse(raw);
  if (!parsed.ok) return `Unreadable saved data (${raw.length} characters)`;
  return formatValue(parsed.value);
}

function wholePreviews(accountRaw: string, deviceRaw: string) {
  const account = tryParse(accountRaw);
  const device = tryParse(deviceRaw);
  if (account.ok && device.ok && isPlainObject(account.value) && isPlainObject(device.value)) {
    return {
      accountPreview: differingFieldsPreview(account.value, device.value),
      devicePreview: differingFieldsPreview(device.value, account.value),
    };
  }
  return { accountPreview: summarize(accountRaw), devicePreview: summarize(deviceRaw) };
}

function decide(
  context: MergeContext,
  conflict: Omit<MergeConflict, "recordId" | "collection">,
): MergeChoice {
  context.conflicts.push({ ...conflict, recordId: context.key, collection: context.collection });
  const choice = context.choices[conflict.id];
  if (choice === "account" || choice === "device") return choice;
  context.unresolved.push(conflict.id);
  return "account";
}

const mergeWhole: Strategy = (accountRaw, deviceRaw, context) => {
  const account = tryParse(accountRaw);
  const device = tryParse(deviceRaw);
  if (account.ok && device.ok && equal(account.value, device.value)) return accountRaw;
  const choice = decide(context, {
    id: `${context.key}|whole`,
    kind: "whole",
    label: context.collection,
    ...wholePreviews(accountRaw, deviceRaw),
  });
  return choice === "device" ? deviceRaw : accountRaw;
};

const mergeFields: Strategy = (accountRaw, deviceRaw, context) => {
  const account = parse(accountRaw);
  const device = parse(deviceRaw);
  if (!isPlainObject(account) || !isPlainObject(device)) throw new ShapeError();
  const keys = [...Object.keys(account), ...Object.keys(device).filter((key) => !hasOwn(account, key))];
  const merged = keys.map((field): [string, unknown] => {
    if (!hasOwn(device, field)) return [field, account[field]];
    if (!hasOwn(account, field)) return [field, device[field]];
    const accountValue = account[field];
    const deviceValue = device[field];
    if (equal(accountValue, deviceValue)) return [field, accountValue];
    const choice = decide(context, {
      id: `${context.key}|field|${field}`,
      kind: "field",
      label: `${context.collection} · ${humanizeFieldName(field)}`,
      accountPreview: formatValue(accountValue),
      devicePreview: formatValue(deviceValue),
    });
    return [field, choice === "device" ? deviceValue : accountValue];
  });
  const result = Object.fromEntries(merged);
  return equal(result, account) ? accountRaw : JSON.stringify(result);
};

function itemLabel(item: JsonObject, fallback: string) {
  for (const field of ["text", "name", "title", "taskText", "date"]) {
    const value = item[field];
    if (typeof value === "string" && value.trim()) return truncate(value.trim(), 40);
  }
  return fallback;
}

function keyedStrategy(
  kind: "item" | "day",
  identify: (item: JsonObject) => unknown,
  label: (item: JsonObject, id: string) => string,
): Strategy {
  const readKeyed = (value: unknown) => {
    if (!Array.isArray(value)) throw new ShapeError();
    const byId = new Map<string, JsonObject>();
    for (const item of value) {
      if (!isPlainObject(item)) throw new ShapeError();
      const id = identify(item);
      if (typeof id !== "string" || !id || byId.has(id)) throw new ShapeError();
      byId.set(id, item);
    }
    return { items: value as JsonObject[], byId };
  };
  return (accountRaw, deviceRaw, context) => {
    const account = readKeyed(parse(accountRaw));
    const device = readKeyed(parse(deviceRaw));
    const merged = account.items.map((item) => {
      const id = identify(item) as string;
      const other = device.byId.get(id);
      if (!other || equal(item, other)) return item;
      const choice = decide(context, {
        id: `${context.key}|${kind}|${id}`,
        kind,
        label: `${context.collection} · ${label(item, id)}`,
        accountPreview: differingFieldsPreview(item, other),
        devicePreview: differingFieldsPreview(other, item),
      });
      return choice === "device" ? other : item;
    });
    for (const item of device.items) {
      if (!account.byId.has(identify(item) as string)) merged.push(item);
    }
    return equal(merged, account.items) ? accountRaw : JSON.stringify(merged);
  };
}

const mergeItems = keyedStrategy(
  "item",
  (item) => item.id,
  (item, id) => itemLabel(item, `ID ${truncate(id, 24)}`),
);

const mergeDays = keyedStrategy(
  "day",
  (item) => item.day,
  (item, day) => (typeof item.name === "string" && item.name.trim() ? `${day} (${truncate(item.name.trim(), 30)})` : day),
);

interface NormalizedTag {
  raw: unknown;
  name: string;
  category: string;
}

function readTags(value: unknown) {
  if (!Array.isArray(value)) throw new ShapeError();
  const byName = new Map<string, NormalizedTag>();
  const tags = value.map((raw): NormalizedTag => {
    let tag: NormalizedTag;
    if (typeof raw === "string") tag = { raw, name: raw, category: "general" };
    else if (isPlainObject(raw) && typeof raw.name === "string") {
      tag = { raw, name: raw.name, category: typeof raw.category === "string" ? raw.category : "general" };
    } else throw new ShapeError();
    const id = tag.name.toLowerCase();
    if (byName.has(id)) throw new ShapeError();
    byName.set(id, tag);
    return tag;
  });
  return { tags, byName };
}

const mergeTags: Strategy = (accountRaw, deviceRaw, context) => {
  const account = readTags(parse(accountRaw));
  const device = readTags(parse(deviceRaw));
  const merged = account.tags.map((tag) => {
    const id = tag.name.toLowerCase();
    const other = device.byName.get(id);
    if (!other || (other.name === tag.name && other.category === tag.category)) return tag.raw;
    const choice = decide(context, {
      id: `${context.key}|tag|${id}`,
      kind: "tag",
      label: `${context.collection} · ${truncate(tag.name, 40)}`,
      accountPreview: `${tag.name} (${tag.category})`,
      devicePreview: `${other.name} (${other.category})`,
    });
    return choice === "device" ? other.raw : tag.raw;
  });
  for (const tag of device.tags) {
    if (!account.byName.has(tag.name.toLowerCase())) merged.push(tag.raw);
  }
  // The app only keeps the first 15 saved tags; never drop tags silently during a merge.
  if (merged.length > MAX_SAVED_CUSTOM_TAGS) throw new ShapeError();
  return equal(merged, account.tags.map((tag) => tag.raw)) ? accountRaw : JSON.stringify(merged);
};

const mergeStreak: Strategy = (accountRaw, deviceRaw, context) => {
  const account = parse(accountRaw);
  const device = parse(deviceRaw);
  if (!isPlainObject(account) || !isPlainObject(device)) throw new ShapeError();
  const { lastVisitDate: accountDate, ...accountProgress } = account;
  const { lastVisitDate: deviceDate, ...deviceProgress } = device;
  if (equal(accountProgress, deviceProgress) && typeof accountDate === "string" && typeof deviceDate === "string") {
    return deviceDate > accountDate ? deviceRaw : accountRaw;
  }
  return mergeWhole(accountRaw, deviceRaw, context);
};

const STRATEGIES: Record<SyncableStorageKey, Strategy> = {
  Mousi9ti_settings_v1: mergeFields,
  Mousi9ti_timer_preferences_v1: mergeFields,
  Mousi9ti_dashboard_layout_v1: mergeWhole,
  Mousi9ti_dashboard_layout_v2: mergeWhole,
  Mousi9ti_sessions_v1: mergeItems,
  Mousi9ti_streak_v1: mergeStreak,
  fretmaster_streak_v1: mergeWhole,
  Mousi9ti_task_activities_v1: mergeItems,
  Mousi9ti_practice_activities_v1: mergeItems,
  Mousi9ti_task_time_attributions_v1: mergeItems,
  Mousi9ti_chord_selections_v1: mergeWhole,
  Mousi9ti_custom_chords_v1: mergeItems,
  Mousi9ti_saved_progressions: mergeItems,
  mous9iti_tasks: mergeItems,
  mous9iti_weekly_schedule: mergeDays,
  mous9iti_custom_tags: mergeTags,
};

function merge(
  account: AccountMergeSnapshot,
  device: DeviceMergeSnapshot,
  choices: MergeChoices,
): MergeResult {
  const conflicts: MergeConflict[] = [];
  const unresolved: string[] = [];
  const values: MergeResult["values"] = {};
  const changedKeys: SyncableStorageKey[] = [];
  for (const key of MERGE_KEY_ORDER) {
    const accountState = account[key];
    const deviceValue = device[key];
    if (accountState === undefined && deviceValue === undefined) continue;
    const accountValue = accountState && !accountState.deleted ? accountState.value : null;
    const context: MergeContext = {
      key,
      collection: SYNC_COLLECTION_LABELS[key],
      choices,
      conflicts,
      unresolved,
    };
    let finalValue: string | null;
    if (deviceValue === undefined) {
      finalValue = accountValue;
    } else if (accountState?.deleted) {
      const choice = decide(context, {
        id: `${key}|deleted`,
        kind: "deleted",
        label: context.collection,
        accountPreview: "Deleted from your account",
        devicePreview: summarize(deviceValue),
      });
      finalValue = choice === "device" ? deviceValue : null;
    } else if (accountValue === null) {
      finalValue = deviceValue;
    } else if (accountValue === deviceValue) {
      finalValue = accountValue;
    } else {
      const conflictCount = conflicts.length;
      const unresolvedCount = unresolved.length;
      try {
        finalValue = STRATEGIES[key](accountValue, deviceValue, context);
      } catch (error) {
        if (!(error instanceof ShapeError)) throw error;
        conflicts.length = conflictCount;
        unresolved.length = unresolvedCount;
        const choice = decide(context, {
          id: `${key}|whole`,
          kind: "whole",
          label: context.collection,
          ...wholePreviews(accountValue, deviceValue),
        });
        finalValue = choice === "device" ? deviceValue : accountValue;
      }
    }
    values[key] = finalValue;
    if (finalValue !== accountValue) changedKeys.push(key);
  }
  return { conflicts, values, changedKeys, unresolved };
}

/** Lists conflicts; unresolved conflicts keep the account version in the returned preview values. */
export function planMerge(account: AccountMergeSnapshot, device: DeviceMergeSnapshot) {
  return merge(account, device, {});
}

/** Computes final values. Throws when any conflict has no explicit choice. */
export function resolveMerge(
  account: AccountMergeSnapshot,
  device: DeviceMergeSnapshot,
  choices: MergeChoices,
) {
  const result = merge(account, device, choices);
  if (result.unresolved.length) throw new UnresolvedMergeError(result.unresolved);
  return result;
}
