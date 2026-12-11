import type { SyncableStorageKey } from "./localFirstStorage";

export const SYNC_COLLECTION_LABELS: Record<SyncableStorageKey, string> = {
  Mousi9ti_settings_v1: "Settings",
  Mousi9ti_timer_preferences_v1: "Timer preferences",
  Mousi9ti_dashboard_layout_v1: "Legacy dashboard layout",
  Mousi9ti_dashboard_layout_v2: "Dashboard layout",
  Mousi9ti_sessions_v1: "Practice sessions",
  Mousi9ti_streak_v1: "Practice streak",
  fretmaster_streak_v1: "Legacy practice streak",
  Mousi9ti_task_activities_v1: "Task activity history",
  Mousi9ti_practice_activities_v1: "Practice activity history",
  Mousi9ti_task_time_attributions_v1: "Task time records",
  Mousi9ti_chord_selections_v1: "Chord selections",
  Mousi9ti_custom_chords_v1: "Custom chords",
  Mousi9ti_saved_progressions: "Saved progressions",
  mous9iti_tasks: "Practice tasks",
  mous9iti_weekly_schedule: "Weekly schedule",
  mous9iti_custom_tags: "Custom task tags",
};

export function collectionLabel(key: string) {
  return SYNC_COLLECTION_LABELS[key as SyncableStorageKey] ?? key;
}

export function humanizeFieldName(name: string) {
  const words = name
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : name;
}
