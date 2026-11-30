import React, { useEffect, useRef, useState } from "react";
import {
  X,
  Volume2,
  Moon,
  Sun,
  Download,
  Trash2,
  Sliders,
  Guitar,
  Piano,
  RotateCcw,
  ListTodo,
  Database,
  Upload,
  FileUp,
  Github,
  Plus,
  ChevronDown,
  Newspaper,
  UserRound,
} from "lucide-react";
import { AccountPanel } from "./account/AccountPanel";
import type { AccountFlow } from "../lib/pageRoutes";
import { AppSettings, TaskCompletionBehavior } from "../types";
import { GUITAR_TUNINGS } from "../data/musicTheory";
import { APP_VERSION } from "../lib/version";
import {
  CUSTOM_TASK_TAGS_CHANGED_EVENT,
  CUSTOM_TAG_CATEGORIES,
  getSavedCustomTagEntries,
  rememberCustomTags,
  removeSavedCustomTag,
  setSavedCustomTagCategory,
  CustomTagCategory,
} from "../lib/customTaskTags";
import {
  AppBackup,
  BACKUP_CATEGORIES,
  BACKUP_CATEGORY_DESCRIPTIONS,
  BACKUP_CATEGORY_LABELS,
  BackupCategory,
  readAppBackupFile,
} from "../lib/appBackup";
import { ToggleSwitch } from "./ToggleSwitch";
import { BassIcon } from "./BassIcon";
import {
  getEnabledInstruments,
  INSTRUMENT_ORDER,
} from "../lib/instrumentDisplay";

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: "general" | "account";
  onClose: () => void;
  canOpenReleaseAnnouncement?: boolean;
  onOpenReleaseAnnouncement?: () => void;
  onOpenUpdates: () => void;
  onOpenAuthPage?: (flow: AccountFlow) => void;
  settings: AppSettings;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  onExportData: () => void;
  onImportFullData: (backup: AppBackup) => void;
  onImportSelectedData: (
    backup: AppBackup,
    categories: BackupCategory[],
  ) => void;
  onClearData: () => void;
  onClearStatsData: () => void;
  onClearSavedChords: () => void;
  onRestartTour: () => void;
  completionBehavior: TaskCompletionBehavior;
  onUpdateCompletionBehavior: (behavior: TaskCompletionBehavior) => void;
  autoAdvanceTimedTasks: boolean;
  onToggleAutoAdvanceTimedTasks: (enabled: boolean) => void;
  autoAdvanceDelaySeconds: number;
  onChangeAutoAdvanceDelaySeconds: (seconds: number) => void;
  autoConfigureDashboardFromTask: boolean;
  onToggleAutoConfigureDashboardFromTask: (enabled: boolean) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  initialTab = "general",
  onClose,
  canOpenReleaseAnnouncement = false,
  onOpenReleaseAnnouncement,
  onOpenUpdates,
  onOpenAuthPage = () => {},
  settings,
  onUpdateSettings,
  onExportData,
  onImportFullData,
  onImportSelectedData,
  onClearData,
  onClearStatsData,
  onClearSavedChords,
  onRestartTour,
  completionBehavior,
  onUpdateCompletionBehavior,
  autoAdvanceTimedTasks,
  onToggleAutoAdvanceTimedTasks,
  autoAdvanceDelaySeconds,
  onChangeAutoAdvanceDelaySeconds,
  autoConfigureDashboardFromTask,
  onToggleAutoConfigureDashboardFromTask,
}) => {
  const [activeTab, setActiveTab] = useState("general");
  const accountUiEnabled = import.meta.env?.VITE_ACCOUNTS_ENABLED === "true";
  const enabledInstruments = getEnabledInstruments(settings);
  const [customDurationDraft, setCustomDurationDraft] = useState(
    String(settings.taskDefaultCustomDuration),
  );
  const [customTags, setCustomTags] = useState(getSavedCustomTagEntries);
  const [newCustomTag, setNewCustomTag] = useState("");
  const [newCustomTagCategory, setNewCustomTagCategory] =
    useState<CustomTagCategory>("general");
  const [showSelectiveImport, setShowSelectiveImport] = useState(false);
  const [selectedImportCategories, setSelectedImportCategories] = useState<
    BackupCategory[]
  >([]);
  const [importError, setImportError] = useState("");
  const [notificationError, setNotificationError] = useState("");
  const importFileRef = useRef<HTMLInputElement>(null);
  const importModeRef = useRef<"full" | "selected" | null>(null);

  useEffect(() => {
    if (isOpen) setActiveTab(accountUiEnabled ? initialTab : "general");
  }, [accountUiEnabled, initialTab, isOpen]);

  useEffect(() => {
    setCustomDurationDraft(String(settings.taskDefaultCustomDuration));
  }, [settings.taskDefaultCustomDuration, isOpen]);

  useEffect(() => {
    const refreshTags = () => setCustomTags(getSavedCustomTagEntries());
    window.addEventListener(CUSTOM_TASK_TAGS_CHANGED_EVENT, refreshTags);
    return () =>
      window.removeEventListener(CUSTOM_TASK_TAGS_CHANGED_EVENT, refreshTags);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isOpen, onClose]);

  const createCustomTag = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newCustomTag.trim();
    if (!name) return;
    rememberCustomTags(`@custom(${name})`);
    setCustomTags(setSavedCustomTagCategory(name, newCustomTagCategory));
    setNewCustomTag("");
  };

  const chooseImportFile = (mode: "full" | "selected") => {
    setImportError("");
    importModeRef.current = mode;
    importFileRef.current?.click();
  };

  const toggleTimerNotifications = async () => {
    if (settings.timerNotificationsEnabled) {
      onUpdateSettings({ timerNotificationsEnabled: false });
      setNotificationError("");
      return;
    }

    if (!("Notification" in window)) {
      setNotificationError("Desktop notifications are not supported here.");
      return;
    }

    const permission =
      Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;

    if (permission === "granted") {
      onUpdateSettings({ timerNotificationsEnabled: true });
      setNotificationError("");
    } else {
      setNotificationError(
        permission === "denied"
          ? "Notifications are blocked in your browser settings."
          : "Notification permission was not granted.",
      );
    }
  };

  const handleImportFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    const mode = importModeRef.current;
    event.target.value = "";
    if (!file || !mode) return;

    try {
      const backup = await readAppBackupFile(file);
      const exportedAt = new Date(backup.exportedAt);
      const dateLabel = Number.isNaN(exportedAt.getTime())
        ? backup.exportedAt
        : exportedAt.toLocaleString();

      if (mode === "full") {
        const confirmed = window.confirm(
          `Restore the FULL Mousi9ti backup exported ${dateLabel}? This replaces all current app data in this browser with the backup, including stats, chords, practice data, tasks, progressions, settings, and preferences. Current data will be permanently overwritten. Continue?`,
        );
        if (confirmed) onImportFullData(backup);
        return;
      }

      if (selectedImportCategories.length === 0) {
        setImportError("Select at least one data category to import.");
        return;
      }

      const categoryNames = selectedImportCategories
        .map((category) => BACKUP_CATEGORY_LABELS[category])
        .join(", ");
      const confirmed = window.confirm(
        `Import ${categoryNames} from the backup exported ${dateLabel}? The selected categories will replace their current data. Other categories will remain unchanged. Continue?`,
      );
      if (confirmed) onImportSelectedData(backup, selectedImportCategories);
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : "Could not read this backup.",
      );
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="flex h-[85vh] max-h-[calc(100dvh-2rem)] min-h-0 w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-outline-variant/30 bg-surface shadow-2xl animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant/30">
          <div className="flex items-center gap-2.5">
            <Sliders size={18} className="text-primary" />
            <h2 className="font-mono text-sm font-bold tracking-wider text-on-surface uppercase">
              Studio Configuration
            </h2>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-on-surface/5 flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Settings categories"
          className={`grid border-b border-outline-variant/30 bg-surface-container/40 px-3 sm:px-6 ${accountUiEnabled ? "grid-cols-2 sm:grid-cols-5" : "grid-cols-1 sm:grid-cols-4"}`}
        >
          {[
            { id: "general", label: "General", Icon: Sliders },
            { id: "tasks", label: "Tasks", Icon: ListTodo },
            {
              id: "instrument",
              label: "Instrument",
              compactLabel: "Gear",
              Icon: Guitar,
            },
            { id: "data", label: "Data", Icon: Database },
            ...(accountUiEnabled ? [{ id: "account", label: "Account", Icon: UserRound }] : []),
          ].map(({ id, label, compactLabel, Icon }) => (
            <button
              key={id}
              id={`settings-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              aria-controls="settings-tab-panel"
              onClick={() => {
                if (id === "tasks") setCustomTags(getSavedCustomTagEntries());
                setActiveTab(id);
              }}
              className={`flex min-h-10 items-center justify-start gap-2 border-b-2 px-3 text-[11px] font-mono transition-colors sm:min-h-12 sm:justify-center sm:gap-2 sm:px-2 sm:text-xs ${
                activeTab === id
                  ? "border-primary text-primary"
                  : "border-transparent text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <Icon size={15} className="hidden sm:block" />
              <span className="sm:hidden">{compactLabel || label}</span>
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        {/* Modal Body */}
        <div
          id="settings-tab-panel"
          role="tabpanel"
          aria-labelledby={`settings-tab-${activeTab}`}
          className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5 sm:p-6"
        >
          {activeTab === "account" && accountUiEnabled && <AccountPanel onOpenAuthPage={onOpenAuthPage} />}
          <span
            className={
              activeTab === "general"
                ? "font-mono text-xs font-semibold text-on-surface-variant block uppercase tracking-wider"
                : "hidden"
            }
          >
            General
          </span>

          {/* Theme Toggle */}
          <div
            className={
              activeTab === "general"
                ? "flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-outline-variant/20"
                : "hidden"
            }
          >
            <div>
              <span className="font-mono text-xs font-semibold text-on-surface block">
                App Theme
              </span>
              <span className="text-[11px] text-on-surface-variant">
                Switch between dark and light mode
              </span>
            </div>

            <div className="flex items-center self-start sm:self-auto gap-1 bg-surface-container p-1 rounded-lg border border-outline-variant/30 shrink-0">
              <button
                onClick={() => onUpdateSettings({ theme: "dark" })}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono transition-all ${
                  settings.theme === "dark"
                    ? "bg-primary text-on-primary font-bold"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <Moon size={13} />
                <span>Dark</span>
              </button>
              <button
                onClick={() => onUpdateSettings({ theme: "light" })}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono transition-all ${
                  settings.theme === "light"
                    ? "bg-primary text-on-primary font-bold"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <Sun size={13} />
                <span>Light</span>
              </button>
            </div>
          </div>

          {/* Master Volume */}
          <div
            className={
              activeTab === "general"
                ? "space-y-2 border-t border-outline-variant/20 pt-4"
                : "hidden"
            }
          >
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-on-surface-variant font-bold flex items-center gap-2">
                <Volume2 size={14} className="text-primary" />
                Master Synthesis Volume
              </span>
              <span className="text-primary font-bold">
                {Math.round(settings.soundVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={settings.soundVolume}
              onChange={(e) =>
                onUpdateSettings({ soundVolume: parseFloat(e.target.value) })
              }
              className="w-full h-1.5 bg-surface-container-highest rounded-lg appearance-none cursor-pointer accent-primary"
            />
          </div>

          <span
            className={
              activeTab === "tasks"
                ? "font-mono text-xs font-semibold text-on-surface-variant block uppercase tracking-wider"
                : "hidden"
            }
          >
            Tasks
          </span>

          <section
            aria-labelledby="task-default-duration-heading"
            className={
              activeTab === "tasks"
                ? "space-y-3  border-outline-variant/20"
                : "hidden"
            }
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3
                  id="task-default-duration-heading"
                  className="font-mono text-xs font-semibold text-on-surface"
                >
                  Default Task Duration
                </h3>
                <p className="mt-1 text-[11px] text-on-surface-variant">
                  Applied to new taks, you can still change each task.
                </p>
              </div>
              <select
                value={settings.taskDefaultDuration}
                onChange={(event) =>
                  onUpdateSettings({
                    taskDefaultDuration: event.target.value as
                      "forever" | "week" | "month" | "year" | "custom",
                  })
                }
                aria-label="Default duration for new tasks"
                className="w-full shrink-0 rounded-md border border-outline-variant/40 bg-surface-container-high px-3 py-2 font-mono text-xs text-on-surface outline-none transition-colors focus:border-primary sm:w-44"
              >
                <option value="forever">No limit</option>
                <option value="week">This week</option>
                <option value="month">This month</option>
                <option value="year">This year</option>
                <option value="custom">Custom duration</option>
              </select>
            </div>
            {settings.taskDefaultDuration === "custom" && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <label
                  htmlFor="task-default-custom-duration"
                  className="font-mono text-xs text-on-surface-variant"
                >
                  Custom duration
                </label>
                <input
                  id="task-default-custom-duration"
                  type="number"
                  min={1}
                  max={999}
                  step={1}
                  value={customDurationDraft}
                  onFocus={(event) => event.currentTarget.select()}
                  onClick={(event) => event.currentTarget.select()}
                  onChange={(event) => {
                    const value = event.target.value;
                    setCustomDurationDraft(value);
                    const duration = Number(value);
                    if (
                      Number.isInteger(duration) &&
                      duration >= 1 &&
                      duration <= 999
                    ) {
                      onUpdateSettings({ taskDefaultCustomDuration: duration });
                    }
                  }}
                  onBlur={() =>
                    setCustomDurationDraft(
                      String(settings.taskDefaultCustomDuration),
                    )
                  }
                  className="w-16 [appearance:textfield] rounded-md border border-outline-variant/40 bg-surface-container-high px-2 py-2 text-center font-mono text-xs text-on-surface outline-none focus:border-primary [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <select
                  value={settings.taskDefaultCustomUnit}
                  onChange={(event) =>
                    onUpdateSettings({
                      taskDefaultCustomUnit: event.target.value as
                        "weeks" | "months" | "years",
                    })
                  }
                  aria-label="Custom task duration unit"
                  className="rounded-md border border-outline-variant/40 bg-surface-container-high px-2 py-2 font-mono text-xs text-on-surface outline-none focus:border-primary"
                >
                  {settings.taskDefaultCustomUnit === "days" && (
                    <option value="days" hidden disabled>
                      days (legacy)
                    </option>
                  )}
                  <option value="weeks">weeks</option>
                  <option value="months">months</option>
                  <option value="years">years</option>
                </select>
                <span className="font-mono text-xs text-on-surface-variant">
                  from creation
                </span>
              </div>
            )}
          </section>

          <div
            className={
              activeTab === "tasks"
                ? "space-y-3 border-t border-outline-variant/20 pt-4"
                : "hidden"
            }
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <span className="font-mono text-xs font-semibold text-on-surface block">
                  Auto-advance Timed Tasks
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  Start the next task automatically when its timer ends.
                </span>
              </div>
              <ToggleSwitch
                checked={autoAdvanceTimedTasks}
                label="Auto-advance Timed Tasks"
                onChange={onToggleAutoAdvanceTimedTasks}
              />
            </div>
            {autoAdvanceTimedTasks && (
              <label className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs text-on-surface-variant">
                  Wait before next task
                </span>
                <select
                  value={autoAdvanceDelaySeconds}
                  onChange={(event) =>
                    onChangeAutoAdvanceDelaySeconds(Number(event.target.value))
                  }
                  aria-label="Delay before advancing to the next task"
                  className="rounded-md border border-outline-variant/40 bg-surface-container-high px-3 py-2 font-mono text-xs text-on-surface outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/40"
                >
                  <option value={0}>Immediately</option>
                  <option value={3}>3 seconds</option>
                  <option value={5}>5 seconds</option>
                  <option value={10}>10 seconds</option>
                  <option value={15}>15 seconds</option>
                  <option value={30}>30 seconds</option>
                </select>
              </label>
            )}
          </div>

          {/* Automatic Task Setup */}
          <div
            className={
              activeTab === "tasks"
                ? "flex items-center justify-between gap-4 border-t border-outline-variant/20 pt-4"
                : "hidden"
            }
          >
            <div>
              <span className="font-mono text-xs font-semibold text-on-surface block">
                Automatic Task Setup
              </span>
              <span className="text-[11px] text-on-surface-variant">
                Automatically configure the dashboard from the active task
                (scale, tempo, duration).
              </span>
            </div>
            <ToggleSwitch
              checked={autoConfigureDashboardFromTask}
              label="Automatic Task Setup"
              onChange={onToggleAutoConfigureDashboardFromTask}
            />
          </div>

          {/* Daily Task Completion */}
          <section
            aria-labelledby="daily-task-completion-heading"
            className={
              activeTab === "tasks"
                ? "flex flex-col gap-3 border-t border-outline-variant/20 pt-4"
                : "hidden"
            }
          >
            <div>
              <h3
                id="daily-task-completion-heading"
                className="font-mono text-xs font-semibold text-on-surface"
              >
                Daily Task Completion
              </h3>
              <p className="mb-2 text-[10px] text-on-surface-variant">
                Choose what happens to the Practice Tracker after the last task.
              </p>
            </div>
            <div
              className="grid grid-cols-3 gap-2"
              role="group"
              aria-label="Daily task completion behavior"
            >
              {(
                [
                  {
                    id: "stop",
                    label: "Stop",
                    description: "End the session after the last task.",
                  },
                  {
                    id: "continue",
                    label: "Continue",
                    description: "Keep the session running.",
                  },
                  {
                    id: "ask",
                    label: "Ask every time",
                    description: "Choose whether to stop or continue.",
                  },
                ] as const
              ).map((behavior) => (
                <button
                  key={behavior.id}
                  type="button"
                  aria-pressed={completionBehavior === behavior.id}
                  onClick={() => onUpdateCompletionBehavior(behavior.id)}
                  className={`flex min-h-20 flex-col items-start justify-center gap-1 rounded border px-2 py-2 text-left transition-all ${
                    completionBehavior === behavior.id
                      ? "bg-primary text-on-primary border-primary font-bold shadow-sm"
                      : "bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-on-surface hover:border-primary/50"
                  }`}
                >
                  <span className="font-mono text-xs">{behavior.label}</span>
                  <span className="font-mono text-[10px] font-normal leading-snug opacity-80">
                    {behavior.description}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Task Instrument Suggestions */}
          <section
            aria-labelledby="task-instrument-suggestions-heading"
            className={
              activeTab === "tasks"
                ? "mt-4 space-y-1.5 border-t border-outline-variant/20 pt-4"
                : "hidden"
            }
          >
            <h3
              id="task-instrument-suggestions-heading"
              className="font-mono text-xs font-semibold text-on-surface"
            >
              Task Instrument Suggestions
            </h3>
            <p className="mb-2 text-[10px] text-on-surface-variant">
              Choose which instrument's techniques and exercises appear in task
              suggestions.
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(["guitar", "piano", "both"] as const).map((instrument) => (
                <button
                  key={instrument}
                  type="button"
                  aria-pressed={settings.taskInstrumentFilter === instrument}
                  onClick={() =>
                    onUpdateSettings({ taskInstrumentFilter: instrument })
                  }
                  className={`rounded border px-1 py-2 font-mono text-[11px] capitalize transition-all ${
                    settings.taskInstrumentFilter === instrument
                      ? "bg-primary text-on-primary border-primary font-bold shadow-sm"
                      : "bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-on-surface hover:border-primary/50"
                  }`}
                >
                  {instrument}
                </button>
              ))}
            </div>
          </section>

          <section
            aria-labelledby="task-tag-colors-heading"
            className={
              activeTab === "tasks"
                ? "space-y-1.5 border-t border-outline-variant/20 pt-4"
                : "hidden"
            }
          >
            <div>
              <h3
                id="task-tag-colors-heading"
                className="font-mono text-xs font-semibold text-on-surface"
              >
                Daily Task Tag Colors
              </h3>
              <p className="mb-2 text-[10px] text-on-surface-variant">
                Show every task tag in the simple gray style or in full color.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={!settings.taskTagsColored}
                onClick={() => onUpdateSettings({ taskTagsColored: false })}
                className={`rounded border px-1 py-2 font-mono text-[11px] transition-all ${
                  !settings.taskTagsColored
                    ? "bg-primary text-on-primary border-primary font-bold shadow-sm"
                    : "bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-on-surface hover:border-primary/50"
                }`}
              >
                Gray
              </button>
              <button
                type="button"
                aria-pressed={settings.taskTagsColored}
                onClick={() => onUpdateSettings({ taskTagsColored: true })}
                className={`rounded border px-1 py-2 font-mono text-[11px] transition-all ${
                  settings.taskTagsColored
                    ? "bg-primary text-on-primary border-primary font-bold shadow-sm"
                    : "bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-on-surface hover:border-primary/50"
                }`}
              >
                Colored
              </button>
            </div>
          </section>

          <details
            aria-labelledby="custom-task-tags-heading"
            className={
              activeTab === "tasks"
                ? "group space-y-4 border-t border-outline-variant/20 pt-4"
                : "hidden"
            }
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
              <span className="font-mono text-sm font-semibold text-on-surface">
                <span id="custom-task-tags-heading">Custom Tags</span>
                <span className="ml-2 font-normal text-on-surface-variant">
                  ({customTags.length})
                </span>
              </span>
              <span className="flex items-center gap-1 font-mono text-xs text-on-surface-variant">
                Manage
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className="transition-transform group-open:rotate-180"
                />
              </span>
            </summary>
            <p className="text-xs text-on-surface-variant">
              Create tags for your practice tasks, organize them, or remove them
              from suggestions.
            </p>
            <form
              onSubmit={createCustomTag}
              className="rounded-lg border border-outline-variant/30 bg-surface-container-low p-3 font-mono"
            >
              <label
                htmlFor="new-custom-task-tag"
                className="mb-2 block text-xs font-semibold text-on-surface"
              >
                New tag
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="new-custom-task-tag"
                  value={newCustomTag}
                  onChange={(event) => setNewCustomTag(event.target.value)}
                  placeholder="e.g. Sight reading"
                  maxLength={48}
                  className="min-w-0 flex-1 rounded-md border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-sm text-on-surface outline-none placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-1 focus:ring-primary/40"
                />
                <button
                  type="submit"
                  disabled={!newCustomTag.trim()}
                  className="flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-container disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Plus size={14} />
                  Add tag
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[10px] font-semibold uppercase text-on-surface-variant">
                  Category
                </span>
                {CUSTOM_TAG_CATEGORIES.map((category) => (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={newCustomTagCategory === category}
                    onClick={() => setNewCustomTagCategory(category)}
                    className={`rounded-md border px-2.5 py-1 text-xs capitalize transition-colors ${
                      newCustomTagCategory === category
                        ? "border-primary/50 bg-primary/15 font-semibold text-primary"
                        : "border-outline-variant/30 text-on-surface-variant hover:border-outline-variant hover:text-on-surface"
                    }`}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </form>
            {customTags.length > 0 ? (
              <ul
                className="space-y-2 font-mono"
                aria-label="Saved custom tags"
              >
                {customTags.map((tag) => (
                  <li
                    key={tag.name}
                    className="flex flex-col gap-3 rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="min-w-0 wrap-break-word font-medium text-on-surface">
                      {tag.name}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CUSTOM_TAG_CATEGORIES.map((category) => (
                        <button
                          key={category}
                          type="button"
                          aria-label={`${category} category for ${tag.name}`}
                          aria-pressed={tag.category === category}
                          onClick={() =>
                            setCustomTags(
                              setSavedCustomTagCategory(tag.name, category),
                            )
                          }
                          className={`rounded-md border px-2 py-1 text-[10px] capitalize transition-colors ${
                            tag.category === category
                              ? "border-primary/50 bg-primary/15 font-semibold text-primary"
                              : "border-outline-variant/25 text-on-surface-variant hover:border-outline-variant hover:text-on-surface"
                          }`}
                        >
                          {category}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          removeSavedCustomTag(tag.name);
                          setCustomTags(getSavedCustomTagEntries());
                        }}
                        aria-label={`Remove ${tag.name} from saved task tags`}
                        title={`Remove ${tag.name}`}
                        className="ml-1 flex h-8 w-8 items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-error/15 hover:text-error"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded border border-dashed border-outline-variant/40 px-3 py-4 text-center font-mono text-[11px] text-on-surface-variant">
                No custom tags saved yet.
              </p>
            )}
          </details>

          <span
            className={
              activeTab === "instrument"
                ? "font-mono text-xs font-semibold text-on-surface-variant block uppercase tracking-wider"
                : "hidden"
            }
          >
            Instrument
          </span>

          <fieldset
            className={
              activeTab === "instrument" ? "min-w-0 space-y-3" : "hidden"
            }
          >
            <legend className="font-mono text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
              Available Instruments
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {INSTRUMENT_ORDER.map((instrument) => {
                const selected = enabledInstruments.includes(instrument);
                const Icon =
                  instrument === "bass"
                    ? BassIcon
                    : instrument === "piano"
                      ? Piano
                      : Guitar;
                return (
                  <label
                    key={instrument}
                    className={`relative flex min-h-20 min-w-0 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border px-2 py-3 font-mono text-xs transition-colors focus-within:ring-2 focus-within:ring-primary/50 ${selected ? "border-primary/50 bg-primary/10 text-primary" : "border-outline-variant/30 bg-surface-container text-on-surface-variant hover:border-outline-variant hover:bg-surface-container-high"}`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      disabled={enabledInstruments.length === 1 && selected}
                      onChange={(event) => {
                        const next = INSTRUMENT_ORDER.filter((candidate) =>
                          candidate === instrument
                            ? event.target.checked
                            : enabledInstruments.includes(candidate),
                        );
                        onUpdateSettings({
                          enabledInstruments: next,
                          ...(!next.includes(settings.defaultInstrument)
                            ? { defaultInstrument: next[0] }
                            : {}),
                        });
                      }}
                      className="absolute right-2 top-2 h-3.5 w-3.5 cursor-pointer accent-primary disabled:cursor-default disabled:opacity-60"
                    />
                    <Icon size={22} strokeWidth={1.75} />
                    <span className="capitalize font-semibold">
                      {instrument}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Default Instrument */}
          <div
            className={
              activeTab === "instrument"
                ? "flex min-w-0 flex-col gap-3 border-t border-outline-variant/20 pt-4"
                : "hidden"
            }
          >
            <div>
              <span className="font-mono text-xs font-semibold text-on-surface block">
                Default Instrument
              </span>
              <span className="text-[11px] text-on-surface-variant">
                Used as the starting instrument across the app, to display its
                tasks and attribute new practice statistics.
              </span>
            </div>

            <div
              role="group"
              aria-label="Default instrument"
              className="flex min-w-0 items-center gap-1 bg-surface-container p-1 rounded-lg border border-outline-variant/30"
            >
              {enabledInstruments.includes("guitar") && (
                <button
                  type="button"
                  aria-pressed={settings.defaultInstrument === "guitar"}
                  onClick={() =>
                    onUpdateSettings({ defaultInstrument: "guitar" })
                  }
                  className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 px-2 py-2 rounded text-xs font-mono transition-colors ${
                    settings.defaultInstrument === "guitar"
                      ? "bg-primary text-on-primary font-bold"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <Guitar size={13} />
                  <span>Guitar</span>
                </button>
              )}
              {enabledInstruments.includes("bass") && (
                <button
                  type="button"
                  aria-pressed={settings.defaultInstrument === "bass"}
                  onClick={() =>
                    onUpdateSettings({ defaultInstrument: "bass" })
                  }
                  className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 px-2 py-2 rounded text-xs font-mono transition-colors ${settings.defaultInstrument === "bass" ? "bg-primary text-on-primary font-bold" : "text-on-surface-variant hover:text-on-surface"}`}
                >
                  <BassIcon size={13} />
                  <span>Bass</span>
                </button>
              )}
              {enabledInstruments.includes("piano") && (
                <button
                  type="button"
                  aria-pressed={settings.defaultInstrument === "piano"}
                  onClick={() =>
                    onUpdateSettings({ defaultInstrument: "piano" })
                  }
                  className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 px-2 py-2 rounded text-xs font-mono transition-colors ${
                    settings.defaultInstrument === "piano"
                      ? "bg-primary text-on-primary font-bold"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <Piano size={13} />
                  <span>Piano</span>
                </button>
              )}
            </div>
          </div>

          {/* Instrument Size */}
          <div
            className={
              activeTab === "instrument"
                ? "space-y-2 pt-2 border-t border-outline-variant/20"
                : "hidden"
            }
          >
            <label className="font-mono text-xs font-semibold text-on-surface block">
              Instrument Size (Notes/Keys)
            </label>
            {(() => {
              const sizes = ["small", "medium", "large", "xlarge"] as const;
              const labels = ["Small", "Medium", "Large", "X-Large"];
              const currentIndex = sizes.indexOf(
                settings.fretboardNoteSize || "medium",
              );

              return (
                <div className="px-1">
                  <input
                    type="range"
                    min="0"
                    max="3"
                    step="1"
                    value={currentIndex >= 0 ? currentIndex : 1}
                    onChange={(e) => {
                      const newIndex = parseInt(e.target.value, 10);
                      onUpdateSettings({
                        fretboardNoteSize: sizes[newIndex],
                      });
                    }}
                    className="w-full h-1.5 bg-surface-container-highest rounded-lg appearance-none cursor-pointer accent-primary"
                  />
                  <div className="flex justify-between mt-2 text-[10px] font-mono text-on-surface-variant px-1">
                    {labels.map((label, idx) => (
                      <span
                        key={label}
                        className={
                          currentIndex === idx ? "text-primary font-bold" : ""
                        }
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Default Guitar Tuning */}
          <div
            className={
              activeTab === "instrument"
                ? "space-y-1.5 pt-2 border-t border-outline-variant/20"
                : "hidden"
            }
          >
            <label className="font-mono text-xs font-semibold text-on-surface block">
              Default Guitar Tuning
            </label>
            <select
              value={settings.defaultTuning}
              onChange={(e) =>
                onUpdateSettings({ defaultTuning: e.target.value })
              }
              className="w-full bg-surface-container border border-outline-variant/30 rounded-lg px-3 py-2 text-xs font-mono text-on-surface focus:outline-none focus:border-primary"
            >
              {GUITAR_TUNINGS.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name} ({t.strings.join(" ")})
                </option>
              ))}
            </select>
          </div>

          {/* Fret Count */}
          <div
            className={
              activeTab === "instrument"
                ? "space-y-1.5 pt-2 border-t border-outline-variant/20"
                : "hidden"
            }
          >
            <label className="font-mono text-xs font-semibold text-on-surface block">
              Fretboard Length
            </label>
            <div className="grid grid-cols-5 gap-2">
              {[12, 15, 21, 22, 24].map((cnt) => (
                <button
                  key={cnt}
                  onClick={() => onUpdateSettings({ fretCount: cnt })}
                  className={`py-2 rounded font-mono text-xs border transition-all ${
                    settings.fretCount === cnt
                      ? "bg-primary text-on-primary border-primary font-bold"
                      : "bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {cnt} Frets
                </button>
              ))}
            </div>
          </div>

          {/* Metronome Sound */}
          <div
            className={
              activeTab === "general"
                ? "space-y-1.5 pt-2 border-t border-outline-variant/20"
                : "hidden"
            }
          >
            <label className="font-mono text-xs font-semibold text-on-surface block">
              Default Metronome Timbre
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(["click", "woodblock", "tick", "beep"] as const).map(
                (sound) => (
                  <button
                    key={sound}
                    onClick={() => onUpdateSettings({ metronomeSound: sound })}
                    className={`py-2 px-1 rounded font-mono text-[11px] uppercase border transition-all ${
                      settings.metronomeSound === sound
                        ? "bg-primary text-on-primary border-primary font-bold"
                        : "bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    {sound}
                  </button>
                ),
              )}
            </div>
          </div>

          <div
            className={
              activeTab === "general"
                ? "flex items-center justify-between gap-4 border-t border-outline-variant/20 pt-4"
                : "hidden"
            }
          >
            <div>
              <span className="font-mono text-xs font-semibold text-on-surface block">
                First-beat accent
              </span>
              <span className="text-[11px] text-on-surface-variant">
                Accent the first beat of each metronome bar.
              </span>
            </div>
            <ToggleSwitch
              checked={settings.metronomeAccentEnabled}
              label="First-beat accent"
              onChange={(checked) =>
                onUpdateSettings({ metronomeAccentEnabled: checked })
              }
            />
          </div>

          <section
            className={
              activeTab === "general"
                ? "flex flex-col gap-4 border-t border-outline-variant/20 pt-4"
                : "hidden"
            }
            aria-label="Timer behavior"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <span className="font-mono text-xs font-semibold text-on-surface block">
                  Sync Practice Timer
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  Start the practice tracker with the timer, and pause it when
                  the timer is paused, stopped, or finished.
                </span>
              </div>
              <ToggleSwitch
                checked={settings.syncPracticeTimerWithTimer}
                label="Sync practice tracker with timer"
                onChange={(checked) =>
                  onUpdateSettings({ syncPracticeTimerWithTimer: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-outline-variant/20 pt-4">
              <div>
                <span className="font-mono text-xs font-semibold text-on-surface block">
                  Stop Metronome When Timer Ends
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  Stop playback automatically when a timed practice finishes.
                </span>
              </div>
              <ToggleSwitch
                checked={settings.stopMetronomeOnTimerEnd}
                label="Stop metronome when timer ends"
                onChange={(checked) =>
                  onUpdateSettings({ stopMetronomeOnTimerEnd: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-outline-variant/20 pt-4">
              <div>
                <span className="font-mono text-xs font-semibold text-on-surface block">
                  Desktop Timer Notifications
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  Show a notification when a timer finishes. Browser permission
                  is required.
                </span>
                {notificationError && (
                  <span
                    className="mt-1 block text-[11px] text-error"
                    role="status"
                  >
                    {notificationError}
                  </span>
                )}
              </div>
              <ToggleSwitch
                checked={settings.timerNotificationsEnabled}
                label="Enable desktop timer notifications"
                onChange={() => void toggleTimerNotifications()}
              />
            </div>

            <div
              className={
                activeTab === "general"
                  ? "flex flex-col gap-3 border-t border-outline-variant/20 pt-4 sm:flex-row sm:items-center sm:justify-between"
                  : "hidden"
              }
            >
              <div>
                <span className="font-mono text-xs font-semibold text-on-surface block">
                  Restart Tour
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  Start the introductory walkthrough again.
                </span>
              </div>
              <button
                onClick={() => {
                  onClose();
                  onRestartTour();
                }}
                className="flex shrink-0 items-center gap-1.5 rounded border border-outline-variant/30 bg-surface-container px-3.5 py-2 font-mono text-xs text-on-surface transition-colors hover:bg-surface-container-high"
              >
                <RotateCcw size={14} />
                Restart Tour
              </button>
            </div>
          </section>

          <div
            className={
              activeTab === "general"
                ? "flex flex-col gap-3 border-t border-outline-variant/20 pt-4 sm:flex-row sm:items-center sm:justify-between"
                : "hidden"
            }
          >
            <div>
              <span className="flex items-center gap-2 font-mono text-xs font-semibold text-on-surface">
                What’s new
              </span>
              <span className="mt-1 block text-[11px] text-on-surface-variant">
                Read about the latest features and changes.
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {canOpenReleaseAnnouncement && onOpenReleaseAnnouncement && (
                <button
                  type="button"
                  onClick={onOpenReleaseAnnouncement}
                  className="flex shrink-0 items-center justify-center gap-1.5 rounded border border-outline-variant/30 bg-surface-container px-3.5 py-2 font-mono text-xs text-on-surface transition-colors hover:bg-surface-container-high"
                >
                  View latest update
                </button>
              )}
              <button
                type="button"
                onClick={onOpenUpdates}
                className="flex shrink-0 items-center justify-center gap-1.5 rounded border border-outline-variant/30 bg-surface-container px-3.5 py-2 font-mono text-xs text-on-surface transition-colors hover:bg-surface-container-high"
              >
                View patch notes
              </button>
            </div>
          </div>

          {/* Fretboard Theme */}
          <div
            className={
              activeTab === "instrument"
                ? "space-y-1.5 pt-4 border-t border-outline-variant/20"
                : "hidden"
            }
          >
            <span className="font-mono text-xs font-semibold text-on-surface-variant block uppercase tracking-wider">
              Fretboard Design
            </span>
            <label className="font-mono text-xs font-semibold text-on-surface block mt-2">
              Visual Theme
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {(
                [
                  {
                    id: "original",
                    label: "Original",
                    bgClass:
                      settings.theme === "dark"
                        ? "bg-[#353534]"
                        : "bg-surface-container-highest/60",
                    borderClass: "border-outline-variant/40",
                    stringClass: "bg-outline-variant",
                  },
                  {
                    id: "ebony",
                    label: "Ebony",
                    bgClass:
                      "bg-[#252525] bg-gradient-to-b from-[#2a2a2a] to-[#202020]",
                    borderClass: "border-[#404040]",
                    stringClass: "bg-outline-variant",
                  },
                  {
                    id: "maple",
                    label: "Maple",
                    bgClass:
                      "bg-[#e8d5b5] bg-gradient-to-b from-[#ebd9bb] to-[#dfcbad]",
                    borderClass: "border-black/20",
                    stringClass: "bg-black/60",
                  },
                  {
                    id: "rosewood",
                    label: "Rosewood",
                    bgClass:
                      "bg-[#4a2618] bg-gradient-to-b from-[#4f291a] to-[#402114]",
                    borderClass: "border-[#d1b09b]/30",
                    stringClass: "bg-[#d1b09b]/60",
                  },
                  {
                    id: "high-contrast",
                    label: "High Contrast",
                    bgClass: "bg-black",
                    borderClass: "border-white",
                    stringClass: "bg-white",
                  },
                ] as const
              ).map((themeOption) => (
                <button
                  key={themeOption.id}
                  onClick={() =>
                    onUpdateSettings({ fretboardTheme: themeOption.id })
                  }
                  className={`flex flex-col items-center gap-2 p-2 rounded-lg border transition-all ${
                    settings.fretboardTheme === themeOption.id
                      ? "bg-primary/5 border-primary shadow-sm ring-1 ring-primary"
                      : "bg-surface border-outline-variant/30 hover:border-primary/50"
                  }`}
                >
                  <div
                    className={`w-full h-10 rounded border ${themeOption.bgClass} ${themeOption.borderClass} relative overflow-hidden flex flex-col justify-evenly shadow-inner`}
                  >
                    {/* Tiny decorative inlays */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-50">
                      <div
                        className={`w-1.5 h-1.5 rounded-full ${themeOption.id === "high-contrast" ? "bg-white" : "bg-current"} ${themeOption.id === "maple" ? "text-black/30" : "text-white/30"}`}
                      ></div>
                    </div>
                    {/* Strings */}
                    <div
                      className={`w-full h-px ${themeOption.stringClass} opacity-80`}
                    ></div>
                    <div
                      className={`w-full h-px ${themeOption.stringClass} opacity-80`}
                    ></div>
                    <div
                      className={`w-full h-px ${themeOption.stringClass} opacity-80`}
                    ></div>
                    <div
                      className={`w-full h-px ${themeOption.stringClass} opacity-80`}
                    ></div>
                  </div>
                </button>
              ))}
            </div>

            {/* Color Vision Mode */}
            <div className="mt-4 space-y-1.5">
              <label className="font-mono text-xs font-semibold text-on-surface block">
                Color Vision Mode
              </label>
              <span className="text-[10px] text-on-surface-variant mb-2 block">
                Enhance visual accessibility using shapes and contrast
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "default", label: "Default" },
                    { id: "colorblind", label: "Colorblind-Safe" },
                    { id: "monochrome", label: "Monochrome" },
                  ] as const
                ).map((modeOption) => (
                  <button
                    key={modeOption.id}
                    onClick={() =>
                      onUpdateSettings({ fretboardColorMode: modeOption.id })
                    }
                    className={`py-2 px-1 rounded font-mono text-[11px] border transition-all ${
                      settings.fretboardColorMode === modeOption.id
                        ? "bg-primary text-on-primary border-primary font-bold shadow-sm"
                        : "bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-on-surface hover:border-primary/50"
                    }`}
                  >
                    {modeOption.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Marker Shape */}
            <div className="mt-4 space-y-1.5">
              <label className="font-mono text-xs font-semibold text-on-surface block">
                Note Marker Shape
              </label>
              <span className="text-[10px] text-on-surface-variant mb-2 block">
                Shape is kept uniform across all sizes
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "round", label: "Rounded" },
                    { id: "square", label: "Square" },
                  ] as const
                ).map((shapeOption) => (
                  <button
                    key={shapeOption.id}
                    onClick={() =>
                      onUpdateSettings({ fretboardMarkerShape: shapeOption.id })
                    }
                    className={`flex items-center justify-center gap-2 py-2 px-1 rounded font-mono text-[11px] border transition-all ${
                      (settings.fretboardMarkerShape || "round") ===
                      shapeOption.id
                        ? "bg-primary text-on-primary border-primary font-bold shadow-sm"
                        : "bg-surface-container border-outline-variant/30 text-on-surface-variant hover:text-on-surface hover:border-primary/50"
                    }`}
                  >
                    <span
                      className={`w-3 h-3 shrink-0 ${shapeOption.id === "square" ? "rounded-[3px]" : "rounded-full"} ${
                        (settings.fretboardMarkerShape || "round") ===
                        shapeOption.id
                          ? "bg-on-primary"
                          : "bg-on-surface-variant"
                      }`}
                    />
                    {shapeOption.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-4">
              <div>
                <span className="font-mono text-xs font-semibold text-on-surface block">
                  Color Every Guitar Note
                </span>
                <span className="text-[10px] text-on-surface-variant">
                  Give each of the 12 pitches its own color on the fretboard
                </span>
              </div>
              <ToggleSwitch
                checked={settings.fretboardNotesColored}
                label="Color every guitar note"
                onChange={(checked) =>
                  onUpdateSettings({ fretboardNotesColored: checked })
                }
              />
            </div>

            <div className="mt-4 flex flex-col gap-3">
              <div className="flex items-center justify-between group">
                <div>
                  <span className="font-mono text-xs font-semibold text-on-surface block group-hover:text-primary transition-colors">
                    Minimal Details
                  </span>
                  <span className="text-[10px] text-on-surface-variant">
                    Hide fret inlays, clean background, thinner lines
                  </span>
                </div>
                <ToggleSwitch
                  checked={settings.fretboardMinimalDetails}
                  label="Minimal Details"
                  onChange={(checked) =>
                    onUpdateSettings({ fretboardMinimalDetails: checked })
                  }
                />
              </div>
            </div>
          </div>
          {/* Backup and Import */}
          <div className={activeTab === "data" ? "space-y-3" : "hidden"}>
            <span className="font-mono text-xs font-semibold text-on-surface-variant uppercase tracking-wider block">
              Backup & Restore
            </span>

            <section className="flex flex-col gap-3  border-outline-variant/20 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-mono text-xs font-semibold text-on-surface">
                  Export Full Backup
                </h3>
                <p className="mt-1 text-[11px] text-on-surface-variant">
                  Downloads a JSON file containing every saved data category.
                </p>
              </div>
              <button
                onClick={onExportData}
                className="flex shrink-0 items-center justify-center gap-1.5 rounded border border-outline-variant/30 bg-surface-container px-3.5 py-2 font-mono text-xs text-on-surface transition-colors hover:bg-surface-container-high"
              >
                <Download size={14} />
                Export Backup
              </button>
            </section>

            <section className="flex flex-col gap-3 border-t border-outline-variant/20 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-mono text-xs font-semibold text-on-surface">
                  Import Full Backup
                </h3>
                <p className="mt-1 text-[11px] text-on-surface-variant">
                  Replaces all current app data with the chosen backup.
                </p>
              </div>
              <button
                onClick={() => chooseImportFile("full")}
                className="flex shrink-0 items-center justify-center gap-1.5 rounded border border-outline-variant/30 bg-surface-container px-3.5 py-2 font-mono text-xs text-on-surface transition-colors hover:bg-surface-container-high"
              >
                <Upload size={14} />
                Import Backup
              </button>
            </section>

            <section className="flex flex-col gap-3 border-t border-outline-variant/20 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-mono text-xs font-semibold text-on-surface">
                  Import Selected Parts
                </h3>
                <p className="mt-1 text-[11px] text-on-surface-variant">
                  Choose categories to replace while keeping other data intact.
                </p>
              </div>
              <button
                onClick={() => {
                  setShowSelectiveImport((visible) => !visible);
                  setImportError("");
                }}
                aria-expanded={showSelectiveImport}
                className="flex shrink-0 items-center justify-center gap-1.5 rounded border border-outline-variant/30 bg-surface-container px-3.5 py-2 font-mono text-xs text-on-surface transition-colors hover:bg-surface-container-high"
              >
                <FileUp size={14} />
                {showSelectiveImport ? "Hide Categories" : "Choose Categories"}
              </button>
            </section>

            <input
              ref={importFileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleImportFile}
              aria-label="Choose a Mousi9ti backup file"
            />

            {showSelectiveImport && (
              <div className="space-y-3 rounded-lg border border-outline-variant/30 bg-surface-container/50 p-3 sm:p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h3 className="font-mono text-xs font-semibold text-on-surface">
                      Choose data to import
                    </h3>
                    <p className="mt-1 text-[11px] text-on-surface-variant">
                      Selected categories replace their current data. Everything
                      else stays unchanged.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[10px]">
                    <span className="text-on-surface-variant">
                      {selectedImportCategories.length} of{" "}
                      {BACKUP_CATEGORIES.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedImportCategories([...BACKUP_CATEGORIES])
                      }
                      className="text-primary transition-colors hover:text-on-surface"
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedImportCategories([])}
                      className="text-on-surface-variant transition-colors hover:text-on-surface"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {BACKUP_CATEGORIES.map((category) => (
                    <label
                      key={category}
                      className={`flex cursor-pointer items-start gap-3 rounded border p-3 transition-colors ${
                        selectedImportCategories.includes(category)
                          ? "border-primary/50 bg-primary/10"
                          : "border-outline-variant/30 bg-surface hover:border-outline-variant/60"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedImportCategories.includes(category)}
                        aria-describedby={`backup-category-${category}`}
                        onChange={(event) =>
                          setSelectedImportCategories((selected) =>
                            event.target.checked
                              ? [...selected, category]
                              : selected.filter((item) => item !== category),
                          )
                        }
                        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                      />
                      <span className="min-w-0">
                        <span className="block font-mono text-xs font-semibold text-on-surface">
                          {BACKUP_CATEGORY_LABELS[category]}
                        </span>
                        <span
                          id={`backup-category-${category}`}
                          className="mt-1 block text-[10px] leading-relaxed text-on-surface-variant"
                        >
                          {BACKUP_CATEGORY_DESCRIPTIONS[category]}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                <div className="flex flex-col gap-2 border-t border-outline-variant/20 pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-[10px] text-on-surface-variant">
                    You will review the replacement scope before import.
                  </span>
                  <button
                    type="button"
                    onClick={() => chooseImportFile("selected")}
                    disabled={selectedImportCategories.length === 0}
                    className="flex items-center justify-center gap-1.5 rounded border border-primary/40 bg-primary/10 px-3.5 py-2 font-mono text-xs text-primary transition-colors hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <FileUp size={14} />
                    Choose Backup File
                  </button>
                </div>
              </div>
            )}

            {importError && (
              <p role="alert" className="text-xs text-error">
                {importError}
              </p>
            )}
          </div>

          <section
            aria-labelledby="delete-stats-heading"
            className={
              activeTab === "data"
                ? "flex flex-col gap-3 border-t border-outline-variant/20 pt-4 sm:flex-row sm:items-center sm:justify-between"
                : "hidden"
            }
          >
            <div>
              <h3
                id="delete-stats-heading"
                className="font-mono text-xs font-semibold text-on-surface"
              >
                Delete Stats Data
              </h3>
              <p className="mt-1 text-[11px] text-on-surface-variant">
                Removes session and activity history, streaks, and saved task
                time totals. Tasks and saved chords stay. An active session
                continues and can create new stats.
              </p>
            </div>
            <button
              onClick={() => {
                if (
                  window.confirm(
                    "Delete saved statistics permanently? This removes session history, streak history, task and practice activity logs, and saved task time records. Your tasks, settings, and saved chords stay. Any active session continues and may create new statistics. EVERYTHING IS PERMANENT for the data being deleted. Continue?",
                  )
                ) {
                  onClearStatsData();
                }
              }}
              className="flex shrink-0 items-center justify-center gap-1.5 rounded border border-error/40 bg-error/10 px-3.5 py-2 font-mono text-xs text-error transition-colors hover:bg-error/20"
            >
              <Trash2 size={14} />
              Delete Stats
            </button>
          </section>

          <section
            aria-labelledby="delete-saved-chords-heading"
            className={
              activeTab === "data"
                ? "flex flex-col gap-3 border-t border-outline-variant/20 pt-4 sm:flex-row sm:items-center sm:justify-between"
                : "hidden"
            }
          >
            <div>
              <h3
                id="delete-saved-chords-heading"
                className="font-mono text-xs font-semibold text-on-surface"
              >
                Delete Saved Chords
              </h3>
              <p className="mt-1 text-[11px] text-on-surface-variant">
                Removes custom guitar and piano chords, saved chord selections,
                and saved builder progressions. Tasks and stats stay.
              </p>
            </div>
            <button
              onClick={() => {
                if (
                  window.confirm(
                    "Delete all saved chord data permanently? This removes custom guitar and piano chords, saved chord selections, and saved builder progressions. Your tasks, statistics, and settings stay. EVERYTHING IS PERMANENT and cannot be recovered. Continue?",
                  )
                ) {
                  onClearSavedChords();
                }
              }}
              className="flex shrink-0 items-center justify-center gap-1.5 rounded border border-error/40 bg-error/10 px-3.5 py-2 font-mono text-xs text-error transition-colors hover:bg-error/20"
            >
              <Trash2 size={14} />
              Delete Saved Chords
            </button>
          </section>

          <section
            aria-labelledby="delete-all-data-heading"
            className={
              activeTab === "data"
                ? "flex flex-col gap-3 border-t border-outline-variant/20 pt-4 sm:flex-row sm:items-center sm:justify-between"
                : "hidden"
            }
          >
            <div>
              <h3
                id="delete-all-data-heading"
                className="font-mono text-xs font-semibold text-on-surface"
              >
                Delete All Data
              </h3>
              <p className="mt-1 text-[11px] text-on-surface-variant">
                Permanently removes tasks, settings, statistics, and all saved
                chord data from this browser.
              </p>
            </div>
            <button
              onClick={() => {
                if (
                  window.confirm(
                    "Delete ALL Mousi9ti data from this browser? This permanently removes all app data, including practice tasks, settings, preferences, statistics, custom chords, saved chord selections, and saved progressions. EVERYTHING IS PERMANENT and cannot be recovered. Continue?",
                  )
                ) {
                  onClearData();
                }
              }}
              className="flex shrink-0 items-center justify-center gap-1.5 rounded border border-error/40 bg-error/10 px-3.5 py-2 font-mono text-xs text-error transition-colors hover:bg-error/20"
            >
              <Trash2 size={14} />
              Delete All Data
            </button>
          </section>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-outline-variant/30 px-5 py-3 sm:px-6">
          <span className="font-mono text-[10px] tracking-widest text-on-surface-variant/50 uppercase">
            Mousi9ti
          </span>
          <a
            href="https://github.com/YassineKh2/Mousi9ti"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 font-mono text-[10px] text-on-surface-variant transition-colors hover:text-primary"
          >
            <Github size={13} />
            GitHub Repository
          </a>
          <span className="font-mono text-[10px] tracking-widest text-on-surface-variant/50">
            v{APP_VERSION}
          </span>
        </div>
      </div>
    </div>
  );
};
