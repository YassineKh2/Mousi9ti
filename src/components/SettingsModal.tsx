import React, { useEffect, useId, useRef, useState } from "react";
import {
  AudioLines,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Database,
  DatabaseBackup,
  Download,
  FileUp,
  Github,
  Guitar,
  Layers,
  LifeBuoy,
  ListTodo,
  Moon,
  Music2,
  Newspaper,
  Paintbrush,
  Palette,
  Piano,
  Plus,
  RotateCcw,
  Ruler,
  Sliders,
  Sparkles,
  Sun,
  Tag,
  Tags,
  Timer,
  Trash2,
  TriangleAlert,
  Upload,
  UserRound,
  Volume1,
  Volume2,
  VolumeX,
  Workflow,
  X,
  type LucideProps,
} from "lucide-react";
import { AccountPanel } from "./account/AccountPanel";
import type { AccountFlow } from "../lib/pageRoutes";
import {
  AppSettings,
  PracticeInstrument,
  TaskCompletionBehavior,
} from "../types";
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
import { ToggleSwitchIndicator } from "./ToggleSwitch";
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

type IconType = React.ComponentType<LucideProps>;
type SettingsTabId = "general" | "tasks" | "instrument" | "data" | "account";

const SETTINGS_TABS: {
  id: SettingsTabId;
  label: string;
  description: string;
  icon: IconType;
}[] = [
  {
    id: "general",
    label: "General",
    description: "Theme, sound, metronome and timer behavior.",
    icon: Sliders,
  },
  {
    id: "tasks",
    label: "Tasks",
    description: "Task defaults, practice flow, suggestions and tags.",
    icon: ListTodo,
  },
  {
    id: "instrument",
    label: "Instrument",
    description: "Available instruments, sizing and fretboard design.",
    icon: Guitar,
  },
  {
    id: "data",
    label: "Data",
    description: "Back up, restore or clear what this browser has saved.",
    icon: Database,
  },
  {
    id: "account",
    label: "Account",
    description: "Sign in and sync your practice across devices.",
    icon: UserRound,
  },
];

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const INSET_FOCUS_RING =
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary";
// The arbitrary text color sidesteps the light theme's global
// `.bg-primary.text-on-primary:hover` override, which makes selected text unreadable.
const SELECTED_FILL =
  "bg-primary text-[color:var(--color-on-primary)] shadow-sm";
const FIELD =
  "rounded-lg border border-outline-variant/40 bg-surface-container-low px-3 py-2.5 font-mono text-base text-on-surface outline-none transition-colors placeholder:text-on-surface-variant/70 focus:border-primary focus:ring-2 focus:ring-primary/25 sm:text-xs";
const BUTTON = `inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg px-4 py-2 font-mono text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`;
const SECONDARY_BUTTON = `${BUTTON} border border-outline-variant/40 bg-surface-container-high text-on-surface hover:border-primary/50 hover:text-primary`;
const DANGER_BUTTON = `${BUTTON} border border-error/40 bg-error/10 text-error hover:border-error/70 hover:bg-error/20`;

const INSTRUMENT_ICONS: Record<PracticeInstrument, IconType> = {
  guitar: Guitar,
  bass: BassIcon,
  piano: Piano,
};
const INSTRUMENT_LABELS: Record<PracticeInstrument, string> = {
  guitar: "Guitar",
  bass: "Bass",
  piano: "Piano",
};

const THEME_OPTIONS = [
  {
    id: "dark",
    label: "Dark",
    icon: Moon,
    frame: "bg-[#131313]",
    rail: "bg-[#0e0e0e]",
    card: "bg-[#201f1f]",
    line: "bg-[#424754]",
    accent: "bg-[#adc6ff]",
  },
  {
    id: "light",
    label: "Light",
    icon: Sun,
    frame: "bg-[#dce1e0]",
    rail: "bg-[#d5dcda]",
    card: "bg-[#edf0ed]",
    line: "bg-[#a4b3ad]",
    accent: "bg-[#204e94]",
  },
] as const;

const METRONOME_SOUNDS = [
  { value: "click", label: "Click" },
  { value: "woodblock", label: "Woodblock" },
  { value: "tick", label: "Tick" },
  { value: "beep", label: "Beep" },
] as const;

const COMPLETION_OPTIONS = [
  {
    value: "stop",
    title: "Stop",
    description: "End the session after the last task.",
  },
  {
    value: "continue",
    title: "Continue",
    description: "Keep the session running.",
  },
  {
    value: "ask",
    title: "Ask every time",
    description: "Choose whether to stop or continue.",
  },
] as const;

const AUTO_ADVANCE_DELAYS = [
  { value: 0, label: "Immediately" },
  { value: 3, label: "3 seconds" },
  { value: 5, label: "5 seconds" },
  { value: 10, label: "10 seconds" },
  { value: 15, label: "15 seconds" },
  { value: 30, label: "30 seconds" },
];

const NOTE_SIZES = [
  { value: "small", label: "Small", dot: "h-2 w-2" },
  { value: "medium", label: "Medium", dot: "h-2.5 w-2.5" },
  { value: "large", label: "Large", dot: "h-3.5 w-3.5" },
  { value: "xlarge", label: "X-Large", dot: "h-4.5 w-4.5" },
] as const;

const FRET_COUNTS = [12, 15, 21, 22, 24].map((count) => ({
  value: count,
  label: String(count),
  ariaLabel: `${count} frets`,
}));

const COLOR_MODES = [
  { value: "default", label: "Default" },
  { value: "colorblind", label: "Colorblind", ariaLabel: "Colorblind-safe" },
  { value: "monochrome", label: "Monochrome" },
] as const;

const MARKER_SHAPES = [
  {
    value: "round",
    label: "Rounded",
    icon: (
      <span aria-hidden="true" className="h-3 w-3 rounded-full bg-current" />
    ),
  },
  {
    value: "square",
    label: "Square",
    icon: (
      <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-current" />
    ),
  },
] as const;

const TAG_COLOR_PREVIEWS = {
  gray: ["bg-zinc-400", "bg-zinc-500", "bg-zinc-600"],
  colored: ["bg-violet-400", "bg-teal-400", "bg-rose-400"],
};

interface SettingsCardProps {
  id: string;
  title: string;
  icon: IconType;
  tone?: "default" | "danger";
  children: React.ReactNode;
}

function SettingsCard({
  id,
  title,
  icon: Icon,
  tone = "default",
  children,
}: SettingsCardProps) {
  const danger = tone === "danger";
  return (
    <section
      aria-labelledby={id}
      className={`overflow-hidden rounded-xl border bg-surface-container shadow-sm ${danger ? "border-error/30" : "border-outline-variant/30"}`}
    >
      <header
        className={`flex items-center gap-2.5 border-b px-4 py-3 ${danger ? "border-error/20 bg-error/5" : "border-outline-variant/20"}`}
      >
        <Icon
          size={15}
          aria-hidden="true"
          className={`shrink-0 ${danger ? "text-error" : "text-primary"}`}
        />
        <h3
          id={id}
          className={`min-w-0 flex-1 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] ${danger ? "text-error" : "text-on-surface"}`}
        >
          {title}
        </h3>
      </header>
      <div className="divide-y divide-outline-variant/20">{children}</div>
    </section>
  );
}

interface SettingRowProps {
  title: React.ReactNode;
  titleId?: string;
  description?: React.ReactNode;
  layout?: "inline" | "stacked";
  children?: React.ReactNode;
}

function SettingRow({
  title,
  titleId,
  description,
  layout = "inline",
  children,
}: SettingRowProps) {
  return (
    <div
      className={`flex flex-col gap-3 px-4 py-4 ${layout === "inline" ? "sm:flex-row sm:items-center sm:justify-between sm:gap-6" : ""}`}
    >
      <div className="min-w-0">
        <h4
          id={titleId}
          className="font-mono text-xs font-semibold text-on-surface"
        >
          {title}
        </h4>
        {description && (
          <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
            {description}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

interface SwitchRowProps {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children?: React.ReactNode;
}

function SwitchRow({
  title,
  description,
  checked,
  onChange,
  children,
}: SwitchRowProps) {
  const id = useId();
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-description` : undefined}
        onClick={() => onChange(!checked)}
        className={`flex w-full items-center justify-between gap-4 px-4 py-4 text-left transition-colors hover:bg-on-surface/[0.04] ${INSET_FOCUS_RING}`}
      >
        <span className="min-w-0">
          <span
            id={`${id}-title`}
            className="block font-mono text-xs font-semibold text-on-surface"
          >
            {title}
          </span>
          {description && (
            <span
              id={`${id}-description`}
              className="mt-1 block text-xs leading-relaxed text-on-surface-variant"
            >
              {description}
            </span>
          )}
        </span>
        <ToggleSwitchIndicator checked={checked} />
      </button>
      {children}
    </div>
  );
}

interface SegmentOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  ariaLabel?: string;
}

interface SegmentedProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className = "auto-cols-fr grid-flow-col",
}: SegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`grid gap-1 rounded-lg border border-outline-variant/30 bg-surface-container-low p-1 ${className}`}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={selected}
            aria-label={option.ariaLabel}
            onClick={() => onChange(option.value)}
            className={`flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-mono text-xs transition-colors sm:min-h-9 ${FOCUS_RING} ${selected ? `${SELECTED_FILL} font-semibold` : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"}`}
          >
            {option.icon}
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function RadioDot({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${selected ? "border-primary" : "border-outline-variant"}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full bg-primary transition-transform ${selected ? "scale-100" : "scale-0"}`}
      />
    </span>
  );
}

interface OptionCardsProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; title: string; description: string }[];
  onChange: (value: T) => void;
}

function OptionCards<T extends string>({
  label,
  value,
  options,
  onChange,
}: OptionCardsProps<T>) {
  return (
    <div role="group" aria-label={label} className="grid gap-2 sm:grid-cols-3">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors ${FOCUS_RING} ${selected ? "border-primary/60 bg-primary/10" : "border-outline-variant/30 bg-surface-container-low hover:border-outline-variant hover:bg-surface-container-high"}`}
          >
            <RadioDot selected={selected} />
            <span className="min-w-0">
              <span
                className={`block font-mono text-xs font-semibold ${selected ? "text-primary" : "text-on-surface"}`}
              >
                {option.title}
              </span>
              <span className="mt-1 block text-[11px] leading-snug text-on-surface-variant">
                {option.description}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface LinkRowProps {
  icon: IconType;
  title: string;
  description: string;
  onClick: () => void;
}

function LinkRow({ icon: Icon, title, description, onClick }: LinkRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-on-surface/[0.04] ${INSET_FOCUS_RING}`}
    >
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary"
      >
        <Icon size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-mono text-xs font-semibold text-on-surface">
          {title}
        </span>
        <span className="mt-0.5 block text-xs leading-relaxed text-on-surface-variant">
          {description}
        </span>
      </span>
      <ChevronRight
        size={16}
        aria-hidden="true"
        className="shrink-0 text-on-surface-variant transition-transform group-hover:translate-x-0.5 group-hover:text-on-surface"
      />
    </button>
  );
}

function SelectField({
  className = "",
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={`relative ${className}`}>
      <select
        {...props}
        className={`${FIELD} w-full cursor-pointer appearance-none pr-9`}
      >
        {children}
      </select>
      <ChevronDown
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
      />
    </div>
  );
}

const tagChipClass = (selected: boolean) =>
  `min-h-8 rounded-full border px-3 py-1 font-mono text-[11px] capitalize transition-colors ${FOCUS_RING} ${
    selected
      ? "border-primary/50 bg-primary/15 font-semibold text-primary"
      : "border-outline-variant/30 text-on-surface-variant hover:border-outline-variant hover:text-on-surface"
  }`;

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
  const [activeTab, setActiveTab] = useState<SettingsTabId>("general");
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
  const dialogRef = useRef<HTMLElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const backdropPressRef = useRef(false);
  const onCloseRef = useRef(onClose);

  const tabs = SETTINGS_TABS.filter(
    (tab) => tab.id !== "account" || accountUiEnabled,
  );
  const activeTabMeta = tabs.find((tab) => tab.id === activeTab) ?? tabs[0];
  const volumePercent = Math.round(settings.soundVolume * 100);
  const VolumeIcon =
    settings.soundVolume === 0
      ? VolumeX
      : settings.soundVolume < 0.5
        ? Volume1
        : Volume2;
  const markerRounding =
    settings.fretboardMarkerShape === "square"
      ? "rounded-[3px]"
      : "rounded-full";
  const fretboardThemes = [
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
      bgClass: "bg-[#252525] bg-gradient-to-b from-[#2a2a2a] to-[#202020]",
      borderClass: "border-[#404040]",
      stringClass: "bg-outline-variant",
    },
    {
      id: "maple",
      label: "Maple",
      bgClass: "bg-[#e8d5b5] bg-gradient-to-b from-[#ebd9bb] to-[#dfcbad]",
      borderClass: "border-black/20",
      stringClass: "bg-black/60",
    },
    {
      id: "rosewood",
      label: "Rosewood",
      bgClass: "bg-[#4a2618] bg-gradient-to-b from-[#4f291a] to-[#402114]",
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
  ] as const;

  useEffect(() => {
    onCloseRef.current = onClose;
  });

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
    if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0;
  }, [activeTab, isOpen]);

  // Modal behavior: lock page scroll, move focus inside, trap Tab, close on Escape.
  useEffect(() => {
    if (!isOpen) return;

    const previousFocus = document.activeElement;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    dialogRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      const dialog = dialogRef.current;
      if (event.key !== "Tab" || !dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter(
        (element) =>
          element.tabIndex >= 0 && element.getClientRects().length > 0,
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      root.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  const selectTab = (id: SettingsTabId) => {
    if (id === "tasks") setCustomTags(getSavedCustomTagEntries());
    setActiveTab(id);
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const lastIndex = tabs.length - 1;
    let nextIndex: number;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        nextIndex = index === lastIndex ? 0 : index + 1;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        nextIndex = index === 0 ? lastIndex : index - 1;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = lastIndex;
        break;
      default:
        return;
    }
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    selectTab(nextTab.id);
    document.getElementById(`settings-tab-${nextTab.id}`)?.focus();
  };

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
          `Restore the FULL Mousi9ti backup exported ${dateLabel}? This replaces the current workspace data, including stats, chords, practice data, tasks, progressions, settings, and preferences. If this device shows your signed-in account's data, syncable changes are also sent to your account and your other synced devices (if sync is paused or you're offline, when it resumes). Continue?`,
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
        `Import ${categoryNames} from the backup exported ${dateLabel}? The selected categories will replace their current data. Other categories will remain unchanged. If this device shows your signed-in account's data, syncable changes are also sent to your account and your other synced devices (if sync is paused or you're offline, when it resumes). Continue?`,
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
    <div
      className="settings-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4 md:p-6"
      onPointerDown={(event) => {
        backdropPressRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (backdropPressRef.current && event.target === event.currentTarget) {
          onClose();
        }
        backdropPressRef.current = false;
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        tabIndex={-1}
        className="settings-dialog-enter relative flex h-[calc(100dvh-0.75rem)] w-full flex-col overflow-hidden rounded-t-2xl border border-b-0 border-outline-variant/40 bg-surface shadow-2xl outline-none sm:h-[min(48rem,calc(100dvh-2rem))] sm:max-w-2xl sm:rounded-2xl sm:border-b md:h-[min(46rem,calc(100dvh-3rem))] md:max-w-4xl md:flex-row"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className={`absolute right-3 top-3.5 z-10 flex h-10 w-10 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-on-surface/5 hover:text-on-surface sm:right-4 md:right-5 md:top-5 ${FOCUS_RING}`}
        >
          <X size={18} aria-hidden="true" />
        </button>

        <aside className="flex shrink-0 flex-col border-b border-outline-variant/30 bg-surface-container-lowest md:w-60 md:border-b-0 md:border-r lg:w-64">
          <div className="flex items-center gap-3 py-4 pl-4 pr-16 sm:pl-5 md:px-5 md:pb-6 md:pt-6">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary"
            >
              <Sliders size={17} />
            </span>
            <div className="min-w-0">
              <h2
                id="settings-dialog-title"
                className="truncate font-mono text-sm font-bold uppercase tracking-[0.18em] text-on-surface md:text-xs md:tracking-[0.16em]"
              >
                Studio Settings
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-on-surface-variant">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-tertiary"
                />
                Saved automatically
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Settings categories"
            className="mx-4 mb-3 grid auto-cols-fr grid-flow-col gap-1 rounded-lg border border-outline-variant/30 bg-surface-container-low p-1 sm:mx-5 md:mx-3 md:mb-0 md:flex md:flex-col md:rounded-none md:border-0 md:bg-transparent md:p-0"
          >
            {tabs.map(({ id, label, icon: Icon }, index) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  id={`settings-tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`settings-panel-${id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectTab(id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  className={`flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-md px-0.5 py-1.5 font-mono text-[10px] transition-colors sm:min-h-10 sm:flex-row sm:gap-2 sm:text-xs md:min-h-11 md:justify-start md:gap-3.5 md:rounded md:border-l-2 md:px-4 md:uppercase md:tracking-wider ${FOCUS_RING} ${
                    selected
                      ? `${SELECTED_FILL} font-semibold md:border-primary md:bg-primary-container md:text-on-primary-container`
                      : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface md:border-transparent md:hover:bg-surface-container-low"
                  }`}
                >
                  <Icon size={16} aria-hidden="true" className="shrink-0" />
                  <span className="max-w-full truncate">{label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-auto hidden border-t border-outline-variant/30 px-5 py-4 md:block">
            <a
              href="https://github.com/YassineKh2/Mousi9ti"
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-2 rounded font-mono text-[11px] text-on-surface-variant transition-colors hover:text-primary ${FOCUS_RING}`}
            >
              <Github size={14} aria-hidden="true" />
              GitHub Repository
            </a>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-variant/60">
              Mousi9ti · v{APP_VERSION}
            </p>
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="hidden shrink-0 border-b border-outline-variant/20 py-6 pl-8 pr-20 md:block">
            <p className="font-mono text-lg font-bold text-on-surface">
              {activeTabMeta.label}
            </p>
            <p className="mt-1 text-sm text-on-surface-variant">
              {activeTabMeta.description}
            </p>
          </div>

          <div
            ref={scrollAreaRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 sm:px-5 sm:pt-5 md:px-8 md:pb-8 md:pt-6"
          >
            {/* General */}
            <div
              role="tabpanel"
              id="settings-panel-general"
              aria-labelledby="settings-tab-general"
              hidden={activeTab !== "general"}
              className="settings-panel-enter space-y-4"
            >
              <SettingsCard
                id="settings-appearance-heading"
                title="Appearance"
                icon={Palette}
              >
                <SettingRow
                  title="App Theme"
                  description="Switch between dark and light mode."
                  layout="stacked"
                >
                  <div
                    role="group"
                    aria-label="App theme"
                    className="grid grid-cols-2 gap-3"
                  >
                    {THEME_OPTIONS.map((option) => {
                      const selected = settings.theme === option.id;
                      const Icon = option.icon;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => onUpdateSettings({ theme: option.id })}
                          className={`overflow-hidden rounded-lg border text-left transition-colors ${FOCUS_RING} ${selected ? "border-primary ring-1 ring-primary" : "border-outline-variant/30 hover:border-outline-variant"}`}
                        >
                          <span
                            aria-hidden="true"
                            className={`flex h-16 gap-1.5 p-2 ${option.frame}`}
                          >
                            <span className={`w-5 rounded-sm ${option.rail}`} />
                            <span className="flex flex-1 flex-col gap-1.5">
                              <span
                                className={`h-1.5 w-1/2 rounded-full ${option.line}`}
                              />
                              <span
                                className={`flex flex-1 items-end gap-1 rounded-sm p-1.5 ${option.card}`}
                              >
                                <span
                                  className={`h-1.5 w-1/3 rounded-full ${option.accent}`}
                                />
                                <span
                                  className={`h-1.5 w-1/5 rounded-full ${option.line}`}
                                />
                              </span>
                            </span>
                          </span>
                          <span
                            className={`flex items-center justify-between gap-2 border-t px-3 py-2.5 ${selected ? "border-primary/30 bg-primary/10" : "border-outline-variant/20 bg-surface-container-low"}`}
                          >
                            <span
                              className={`flex items-center gap-2 font-mono text-xs ${selected ? "font-semibold text-primary" : "text-on-surface"}`}
                            >
                              <Icon size={14} aria-hidden="true" />
                              {option.label}
                            </span>
                            <RadioDot selected={selected} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </SettingRow>
              </SettingsCard>

              <SettingsCard
                id="settings-sound-heading"
                title="Sound & Metronome"
                icon={AudioLines}
              >
                <SettingRow
                  title="Master Volume"
                  description="Overall loudness of every sound in the studio."
                  layout="stacked"
                >
                  <div className="flex items-center gap-3">
                    <VolumeIcon
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-on-surface-variant"
                    />
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={settings.soundVolume}
                      aria-label="Master volume"
                      aria-valuetext={`${volumePercent}%`}
                      onChange={(event) =>
                        onUpdateSettings({
                          soundVolume: parseFloat(event.target.value),
                        })
                      }
                      style={
                        {
                          "--settings-range-fill": `${volumePercent}%`,
                        } as React.CSSProperties
                      }
                      className="settings-range min-w-0 flex-1"
                    />
                    <span className="w-11 shrink-0 text-right font-mono text-xs font-bold tabular-nums text-primary">
                      {volumePercent}%
                    </span>
                  </div>
                </SettingRow>
                <SettingRow
                  title="Default Metronome Sound"
                  description="The click used whenever the metronome plays."
                  layout="stacked"
                >
                  <Segmented
                    label="Default metronome sound"
                    value={settings.metronomeSound}
                    options={METRONOME_SOUNDS}
                    onChange={(metronomeSound) =>
                      onUpdateSettings({ metronomeSound })
                    }
                    className="grid-cols-2 sm:grid-cols-4"
                  />
                </SettingRow>
                <SwitchRow
                  title="First-beat Accent"
                  description="Accent the first beat of each metronome bar."
                  checked={settings.metronomeAccentEnabled}
                  onChange={(checked) =>
                    onUpdateSettings({ metronomeAccentEnabled: checked })
                  }
                />
              </SettingsCard>

              <SettingsCard
                id="settings-timer-heading"
                title="Timer"
                icon={Timer}
              >
                <SwitchRow
                  title="Sync Practice Timer"
                  description="Start the practice tracker with the timer, and pause it when the timer is paused, stopped, or finished."
                  checked={settings.syncPracticeTimerWithTimer}
                  onChange={(checked) =>
                    onUpdateSettings({ syncPracticeTimerWithTimer: checked })
                  }
                />
                <SwitchRow
                  title="Stop Metronome When Timer Ends"
                  description="Stop playback automatically when a timed practice finishes."
                  checked={settings.stopMetronomeOnTimerEnd}
                  onChange={(checked) =>
                    onUpdateSettings({ stopMetronomeOnTimerEnd: checked })
                  }
                />
                <SwitchRow
                  title="Desktop Timer Notifications"
                  description="Show a notification when a timer finishes. Browser permission is required."
                  checked={settings.timerNotificationsEnabled}
                  onChange={() => void toggleTimerNotifications()}
                >
                  {notificationError && (
                    <p
                      role="status"
                      className="-mt-1 flex items-start gap-2 px-4 pb-4 text-xs text-error"
                    >
                      <TriangleAlert
                        size={14}
                        aria-hidden="true"
                        className="mt-px shrink-0"
                      />
                      {notificationError}
                    </p>
                  )}
                </SwitchRow>
              </SettingsCard>

              <SettingsCard
                id="settings-help-heading"
                title="Help & Updates"
                icon={LifeBuoy}
              >
                <LinkRow
                  icon={RotateCcw}
                  title="Restart Tour"
                  description="Start the introductory walkthrough again."
                  onClick={() => {
                    onClose();
                    onRestartTour();
                  }}
                />
                {canOpenReleaseAnnouncement && onOpenReleaseAnnouncement && (
                  <LinkRow
                    icon={Sparkles}
                    title="Latest Update"
                    description="Revisit the highlights of the newest release."
                    onClick={onOpenReleaseAnnouncement}
                  />
                )}
                <LinkRow
                  icon={Newspaper}
                  title="Patch Notes"
                  description="Read about the latest features and changes."
                  onClick={onOpenUpdates}
                />
              </SettingsCard>
            </div>

            {/* Tasks */}
            <div
              role="tabpanel"
              id="settings-panel-tasks"
              aria-labelledby="settings-tab-tasks"
              hidden={activeTab !== "tasks"}
              className="settings-panel-enter space-y-4"
            >
              <SettingsCard
                id="settings-new-tasks-heading"
                title="New Tasks"
                icon={CalendarClock}
              >
                <SettingRow
                  title="Default Task Duration"
                  titleId="task-default-duration-heading"
                  description="Applied to new tasks, you can still change each task."
                >
                  <SelectField
                    value={settings.taskDefaultDuration}
                    onChange={(event) =>
                      onUpdateSettings({
                        taskDefaultDuration: event.target.value as
                          | "forever"
                          | "week"
                          | "month"
                          | "year"
                          | "custom",
                      })
                    }
                    aria-label="Default duration for new tasks"
                    className="w-full shrink-0 sm:w-48"
                  >
                    <option value="forever">No limit</option>
                    <option value="week">This week</option>
                    <option value="month">This month</option>
                    <option value="year">This year</option>
                    <option value="custom">Custom duration</option>
                  </SelectField>
                </SettingRow>
                {settings.taskDefaultDuration === "custom" && (
                  <div className="flex flex-col gap-3 bg-surface-container-low/60 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <label
                      htmlFor="task-default-custom-duration"
                      className="font-mono text-xs font-semibold text-on-surface"
                    >
                      Custom Duration
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="task-default-custom-duration"
                        type="number"
                        inputMode="numeric"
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
                            onUpdateSettings({
                              taskDefaultCustomDuration: duration,
                            });
                          }
                        }}
                        onBlur={() =>
                          setCustomDurationDraft(
                            String(settings.taskDefaultCustomDuration),
                          )
                        }
                        className={`${FIELD} w-20 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
                      />
                      <SelectField
                        value={settings.taskDefaultCustomUnit}
                        onChange={(event) =>
                          onUpdateSettings({
                            taskDefaultCustomUnit: event.target.value as
                              | "weeks"
                              | "months"
                              | "years",
                          })
                        }
                        aria-label="Custom task duration unit"
                        className="w-32"
                      >
                        {settings.taskDefaultCustomUnit === "days" && (
                          <option value="days" hidden disabled>
                            days (legacy)
                          </option>
                        )}
                        <option value="weeks">weeks</option>
                        <option value="months">months</option>
                        <option value="years">years</option>
                      </SelectField>
                      <span className="font-mono text-xs text-on-surface-variant">
                        from creation
                      </span>
                    </div>
                  </div>
                )}
              </SettingsCard>

              <SettingsCard
                id="settings-practice-flow-heading"
                title="Practice Flow"
                icon={Workflow}
              >
                <SwitchRow
                  title="Auto-advance Timed Tasks"
                  description="Start the next task automatically when its timer ends."
                  checked={autoAdvanceTimedTasks}
                  onChange={onToggleAutoAdvanceTimedTasks}
                >
                  {autoAdvanceTimedTasks && (
                    <div className="mx-4 mb-4 flex flex-col gap-2 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <label
                        htmlFor="settings-auto-advance-delay"
                        className="font-mono text-xs text-on-surface-variant"
                      >
                        Wait before next task
                      </label>
                      <SelectField
                        id="settings-auto-advance-delay"
                        value={autoAdvanceDelaySeconds}
                        onChange={(event) =>
                          onChangeAutoAdvanceDelaySeconds(
                            Number(event.target.value),
                          )
                        }
                        aria-label="Delay before advancing to the next task"
                        className="w-full sm:w-44"
                      >
                        {AUTO_ADVANCE_DELAYS.map((delay) => (
                          <option key={delay.value} value={delay.value}>
                            {delay.label}
                          </option>
                        ))}
                      </SelectField>
                    </div>
                  )}
                </SwitchRow>
                <SwitchRow
                  title="Automatic Task Setup"
                  description="Automatically configure the dashboard from the active task (scale, tempo, duration)."
                  checked={autoConfigureDashboardFromTask}
                  onChange={onToggleAutoConfigureDashboardFromTask}
                />
                <SettingRow
                  title="Daily Task Completion"
                  titleId="daily-task-completion-heading"
                  description="Choose what happens to the Practice Tracker after the last task."
                  layout="stacked"
                >
                  <OptionCards
                    label="Daily task completion behavior"
                    value={completionBehavior}
                    options={COMPLETION_OPTIONS}
                    onChange={onUpdateCompletionBehavior}
                  />
                </SettingRow>
              </SettingsCard>

              <SettingsCard
                id="settings-suggestions-heading"
                title="Suggestions & Tags"
                icon={Tags}
              >
                <SettingRow
                  title="Task Instrument Suggestions"
                  titleId="task-instrument-suggestions-heading"
                  description="Choose which instrument's techniques and exercises appear in task suggestions."
                  layout="stacked"
                >
                  <Segmented
                    label="Task instrument suggestions"
                    value={settings.taskInstrumentFilter}
                    options={[
                      {
                        value: "guitar",
                        label: "Guitar",
                        icon: <Guitar size={14} aria-hidden="true" />,
                      },
                      {
                        value: "piano",
                        label: "Piano",
                        icon: <Piano size={14} aria-hidden="true" />,
                      },
                      {
                        value: "both",
                        label: "Both",
                        icon: <Layers size={14} aria-hidden="true" />,
                      },
                    ]}
                    onChange={(taskInstrumentFilter) =>
                      onUpdateSettings({ taskInstrumentFilter })
                    }
                  />
                </SettingRow>
                <SettingRow
                  title="Daily Task Tag Colors"
                  titleId="task-tag-colors-heading"
                  description="Show every task tag in the simple gray style or in full color."
                  layout="stacked"
                >
                  <Segmented
                    label="Daily task tag colors"
                    value={settings.taskTagsColored ? "colored" : "gray"}
                    options={(["gray", "colored"] as const).map((style) => ({
                      value: style,
                      label: style === "gray" ? "Gray" : "Colored",
                      icon: (
                        <span aria-hidden="true" className="flex gap-0.5">
                          {TAG_COLOR_PREVIEWS[style].map((color) => (
                            <span
                              key={color}
                              className={`h-2 w-2 rounded-full ${color}`}
                            />
                          ))}
                        </span>
                      ),
                    }))}
                    onChange={(style) =>
                      onUpdateSettings({ taskTagsColored: style === "colored" })
                    }
                  />
                </SettingRow>
              </SettingsCard>

              <details
                aria-labelledby="custom-task-tags-heading"
                className="group overflow-hidden rounded-xl border border-outline-variant/30 bg-surface-container shadow-sm"
              >
                <summary
                  className={`flex cursor-pointer list-none items-center gap-2.5 px-4 py-3 transition-colors hover:bg-on-surface/[0.04] [&::-webkit-details-marker]:hidden ${INSET_FOCUS_RING}`}
                >
                  <Tag
                    size={15}
                    aria-hidden="true"
                    className="shrink-0 text-primary"
                  />
                  <h3
                    id="custom-task-tags-heading"
                    className="min-w-0 flex-1 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-on-surface"
                  >
                    Custom Tags
                  </h3>
                  <span className="rounded-full border border-outline-variant/30 bg-surface-container-high px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-on-surface-variant">
                    {customTags.length}
                  </span>
                  <span className="flex items-center gap-1 font-mono text-[11px] text-on-surface-variant">
                    <span className="group-open:hidden">Manage</span>
                    <span className="hidden group-open:inline">Hide</span>
                    <ChevronDown
                      size={14}
                      aria-hidden="true"
                      className="transition-transform group-open:rotate-180"
                    />
                  </span>
                </summary>
                <div className="space-y-4 border-t border-outline-variant/20 px-4 py-4">
                  <p className="text-xs leading-relaxed text-on-surface-variant">
                    Create tags for your practice tasks, organize them, or
                    remove them from suggestions.
                  </p>
                  <form
                    onSubmit={createCustomTag}
                    className="space-y-3 rounded-lg border border-outline-variant/30 bg-surface-container-low p-3"
                  >
                    <label
                      htmlFor="new-custom-task-tag"
                      className="block font-mono text-xs font-semibold text-on-surface"
                    >
                      New tag
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="new-custom-task-tag"
                        value={newCustomTag}
                        onChange={(event) =>
                          setNewCustomTag(event.target.value)
                        }
                        placeholder="e.g. Sight reading"
                        maxLength={48}
                        enterKeyHint="done"
                        className={`${FIELD} min-w-0 flex-1 bg-surface-container`}
                      />
                      <button
                        type="submit"
                        disabled={!newCustomTag.trim()}
                        className={`${BUTTON} ${SELECTED_FILL} hover:opacity-90`}
                      >
                        <Plus size={14} aria-hidden="true" />
                        Add tag
                      </button>
                    </div>
                    <div
                      role="group"
                      aria-label="Category for the new tag"
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      <span className="mr-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
                        Category
                      </span>
                      {CUSTOM_TAG_CATEGORIES.map((category) => (
                        <button
                          key={category}
                          type="button"
                          aria-pressed={newCustomTagCategory === category}
                          onClick={() => setNewCustomTagCategory(category)}
                          className={tagChipClass(
                            newCustomTagCategory === category,
                          )}
                        >
                          {category}
                        </button>
                      ))}
                    </div>
                  </form>
                  {customTags.length > 0 ? (
                    <ul className="space-y-2" aria-label="Saved custom tags">
                      {customTags.map((tag) => (
                        <li
                          key={tag.name}
                          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2.5 rounded-lg border border-outline-variant/25 bg-surface-container-low p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
                        >
                          <span className="min-w-0 wrap-break-word font-mono text-sm font-medium text-on-surface">
                            {tag.name}
                          </span>
                          <div
                            role="group"
                            aria-label={`Category for ${tag.name}`}
                            className="col-span-2 row-start-2 flex flex-wrap items-center gap-1.5 sm:col-span-1 sm:col-start-2 sm:row-start-1"
                          >
                            {CUSTOM_TAG_CATEGORIES.map((category) => (
                              <button
                                key={category}
                                type="button"
                                aria-label={`${category} category for ${tag.name}`}
                                aria-pressed={tag.category === category}
                                onClick={() =>
                                  setCustomTags(
                                    setSavedCustomTagCategory(
                                      tag.name,
                                      category,
                                    ),
                                  )
                                }
                                className={tagChipClass(
                                  tag.category === category,
                                )}
                              >
                                {category}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              removeSavedCustomTag(tag.name);
                              setCustomTags(getSavedCustomTagEntries());
                            }}
                            aria-label={`Remove ${tag.name} from saved task tags`}
                            title={`Remove ${tag.name}`}
                            className={`col-start-2 row-start-1 flex h-9 w-9 items-center justify-center justify-self-end rounded-lg text-on-surface-variant transition-colors hover:bg-error/15 hover:text-error sm:col-start-3 ${FOCUS_RING}`}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-outline-variant/40 px-4 py-6 text-center">
                      <Tag
                        size={18}
                        aria-hidden="true"
                        className="text-on-surface-variant"
                      />
                      <p className="font-mono text-[11px] text-on-surface-variant">
                        No custom tags saved yet.
                      </p>
                    </div>
                  )}
                </div>
              </details>
            </div>

            {/* Instrument */}
            <div
              role="tabpanel"
              id="settings-panel-instrument"
              aria-labelledby="settings-tab-instrument"
              hidden={activeTab !== "instrument"}
              className="settings-panel-enter space-y-4"
            >
              <SettingsCard
                id="settings-instruments-heading"
                title="Instruments"
                icon={Music2}
              >
                <div className="space-y-4 px-4 py-4">
                  <fieldset className="min-w-0">
                    <legend className="font-mono text-xs font-semibold text-on-surface">
                      Available Instruments
                    </legend>
                    <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                      Choose which instruments appear across the app.
                    </p>
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
                      {INSTRUMENT_ORDER.map((instrument) => {
                        const selected =
                          enabledInstruments.includes(instrument);
                        const locked =
                          selected && enabledInstruments.length === 1;
                        const Icon = INSTRUMENT_ICONS[instrument];
                        return (
                          <label
                            key={instrument}
                            title={
                              locked
                                ? "Keep at least one instrument enabled"
                                : undefined
                            }
                            className={`relative flex min-h-24 min-w-0 select-none flex-col items-center justify-center gap-2 rounded-xl border px-2 pb-3 pt-4 font-mono text-xs transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${locked ? "cursor-not-allowed" : "cursor-pointer"} ${selected ? "border-primary/60 bg-primary/10 text-primary" : "border-outline-variant/30 bg-surface-container-low text-on-surface-variant hover:border-outline-variant hover:text-on-surface"}`}
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              disabled={locked}
                              onChange={(event) => {
                                const next = INSTRUMENT_ORDER.filter(
                                  (candidate) =>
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
                              className="sr-only"
                            />
                            <span
                              aria-hidden="true"
                              className={`absolute right-2 top-2 flex h-4.5 w-4.5 items-center justify-center rounded-[5px] border transition-colors ${selected ? "border-primary bg-primary text-[color:var(--color-on-primary)]" : "border-outline-variant bg-surface-container"}`}
                            >
                              {selected && <Check size={12} strokeWidth={3} />}
                            </span>
                            <Icon
                              size={24}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span className="font-semibold capitalize">
                              {instrument}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    {enabledInstruments.length === 1 && (
                      <p className="mt-2 text-[11px] text-on-surface-variant">
                        At least one instrument must stay enabled.
                      </p>
                    )}
                  </fieldset>

                  <div className="space-y-3 border-t border-outline-variant/20 pt-4">
                    <div>
                      <h4 className="font-mono text-xs font-semibold text-on-surface">
                        Default Instrument
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                        Used as the starting instrument across the app, to
                        display its tasks and attribute new practice
                        statistics.
                      </p>
                    </div>
                    <div
                      role="group"
                      aria-label="Default instrument"
                      className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg border border-outline-variant/30 bg-surface-container-low p-1"
                    >
                      {enabledInstruments.map((instrument) => {
                        const selected =
                          settings.defaultInstrument === instrument;
                        const Icon = INSTRUMENT_ICONS[instrument];
                        return (
                          <button
                            key={instrument}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              onUpdateSettings({
                                defaultInstrument: instrument,
                              })
                            }
                            className={`flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 font-mono text-xs transition-colors sm:min-h-9 ${FOCUS_RING} ${selected ? `${SELECTED_FILL} font-semibold` : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"}`}
                          >
                            <Icon size={14} aria-hidden="true" />
                            <span>{INSTRUMENT_LABELS[instrument]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </SettingsCard>

              <SettingsCard
                id="settings-instrument-layout-heading"
                title="Size & Layout"
                icon={Ruler}
              >
                <SettingRow
                  title="Instrument Size"
                  description="Size of the notes on the fretboard and the keys on the piano."
                  layout="stacked"
                >
                  <div
                    role="group"
                    aria-label="Instrument size"
                    className="grid grid-cols-4 gap-1 rounded-lg border border-outline-variant/30 bg-surface-container-low p-1"
                  >
                    {NOTE_SIZES.map((size) => {
                      const selected =
                        (settings.fretboardNoteSize || "medium") ===
                        size.value;
                      return (
                        <button
                          key={size.value}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            onUpdateSettings({ fretboardNoteSize: size.value })
                          }
                          className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1.5 rounded-md px-1 py-2 font-mono text-[11px] transition-colors ${FOCUS_RING} ${selected ? `${SELECTED_FILL} font-semibold` : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"}`}
                        >
                          <span
                            aria-hidden="true"
                            className="flex h-5 items-center justify-center"
                          >
                            <span
                              className={`${size.dot} ${markerRounding} bg-current`}
                            />
                          </span>
                          <span className="max-w-full truncate">
                            {size.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </SettingRow>
                <SettingRow
                  title="Default Guitar Tuning"
                  description="Starting tuning for guitar fretboards."
                >
                  <SelectField
                    value={settings.defaultTuning}
                    onChange={(event) =>
                      onUpdateSettings({ defaultTuning: event.target.value })
                    }
                    aria-label="Default guitar tuning"
                    className="w-full shrink-0 sm:w-64"
                  >
                    {GUITAR_TUNINGS.map((tuning) => (
                      <option key={tuning.name} value={tuning.name}>
                        {tuning.name} ({tuning.strings.join(" ")})
                      </option>
                    ))}
                  </SelectField>
                </SettingRow>
                <SettingRow
                  title="Fretboard Length"
                  description="Number of frets shown on the fretboard."
                  layout="stacked"
                >
                  <Segmented
                    label="Fretboard length"
                    value={settings.fretCount}
                    options={FRET_COUNTS}
                    onChange={(fretCount) => onUpdateSettings({ fretCount })}
                  />
                </SettingRow>
              </SettingsCard>

              <SettingsCard
                id="settings-fretboard-design-heading"
                title="Fretboard Design"
                icon={Paintbrush}
              >
                <SettingRow
                  title="Visual Theme"
                  description="Pick a wood finish or a high-contrast style."
                  layout="stacked"
                >
                  <div
                    role="group"
                    aria-label="Fretboard visual theme"
                    className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-3 lg:grid-cols-5"
                  >
                    {fretboardThemes.map((theme) => {
                      const selected = settings.fretboardTheme === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            onUpdateSettings({ fretboardTheme: theme.id })
                          }
                          className={`flex min-w-0 flex-col gap-2 rounded-lg border p-2 text-left transition-colors ${FOCUS_RING} ${selected ? "border-primary bg-primary/10 ring-1 ring-primary" : "border-outline-variant/30 bg-surface-container-low hover:border-outline-variant"}`}
                        >
                          <span
                            aria-hidden="true"
                            className={`relative flex h-10 w-full flex-col justify-evenly overflow-hidden rounded border shadow-inner ${theme.bgClass} ${theme.borderClass}`}
                          >
                            <span className="absolute inset-0 flex items-center justify-center opacity-50">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${theme.id === "high-contrast" ? "bg-white" : "bg-current"} ${theme.id === "maple" ? "text-black/30" : "text-white/30"}`}
                              />
                            </span>
                            {[0, 1, 2, 3].map((string) => (
                              <span
                                key={string}
                                className={`h-px w-full opacity-80 ${theme.stringClass}`}
                              />
                            ))}
                          </span>
                          <span
                            className={`flex items-center justify-between gap-1 font-mono text-[11px] leading-tight ${selected ? "font-semibold text-primary" : "text-on-surface-variant"}`}
                          >
                            <span className="min-w-0">{theme.label}</span>
                            {selected && (
                              <Check
                                size={12}
                                strokeWidth={3}
                                aria-hidden="true"
                                className="shrink-0"
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </SettingRow>
                <SettingRow
                  title="Color Vision Mode"
                  description="Enhance visual accessibility using shapes and contrast."
                  layout="stacked"
                >
                  <Segmented
                    label="Color vision mode"
                    value={settings.fretboardColorMode}
                    options={COLOR_MODES}
                    onChange={(fretboardColorMode) =>
                      onUpdateSettings({ fretboardColorMode })
                    }
                  />
                </SettingRow>
                <SettingRow
                  title="Note Marker Shape"
                  description="Shape is kept uniform across all sizes."
                  layout="stacked"
                >
                  <Segmented
                    label="Note marker shape"
                    value={settings.fretboardMarkerShape || "round"}
                    options={MARKER_SHAPES}
                    onChange={(fretboardMarkerShape) =>
                      onUpdateSettings({ fretboardMarkerShape })
                    }
                    className="grid-cols-2"
                  />
                </SettingRow>
                <SwitchRow
                  title="Color Every Guitar Note"
                  description="Give each of the 12 pitches its own color on the fretboard."
                  checked={settings.fretboardNotesColored}
                  onChange={(checked) =>
                    onUpdateSettings({ fretboardNotesColored: checked })
                  }
                />
                <SwitchRow
                  title="Minimal Details"
                  description="Hide fret inlays, clean background, thinner lines."
                  checked={settings.fretboardMinimalDetails}
                  onChange={(checked) =>
                    onUpdateSettings({ fretboardMinimalDetails: checked })
                  }
                />
              </SettingsCard>
            </div>

            {/* Data */}
            <div
              role="tabpanel"
              id="settings-panel-data"
              aria-labelledby="settings-tab-data"
              hidden={activeTab !== "data"}
              className="settings-panel-enter space-y-4"
            >
              <p className="rounded-lg border border-outline-variant/30 px-4 py-3 text-xs leading-relaxed text-on-surface-variant">
                Changes affect the data this device is showing. When you are
                signed in and this device shows your account&apos;s data (sync
                is on by default after setup), syncable changes also go to your account and
                your other synced devices. If sync is paused or you are offline,
                they are sent when it resumes; other devices update when they
                next connect. If this device shows its own data instead, your
                account is not changed. Downloaded backup files are never
                changed.
                Recovery is not guaranteed; export a backup before replacing or
                deleting data.
              </p>
              <SettingsCard
                id="settings-backup-heading"
                title="Backup & Restore"
                icon={DatabaseBackup}
              >
                <SettingRow
                  title="Export Full Backup"
                  description="Downloads a JSON file containing every saved data category."
                >
                  <button
                    type="button"
                    onClick={onExportData}
                    className={`${SECONDARY_BUTTON} w-full sm:w-auto`}
                  >
                    <Download size={14} aria-hidden="true" />
                    Export Backup
                  </button>
                </SettingRow>
                <SettingRow
                  title="Import Full Backup"
                  description="Replaces all current app data with the chosen backup."
                >
                  <button
                    type="button"
                    onClick={() => chooseImportFile("full")}
                    className={`${SECONDARY_BUTTON} w-full sm:w-auto`}
                  >
                    <Upload size={14} aria-hidden="true" />
                    Import Backup
                  </button>
                </SettingRow>
                <SettingRow
                  title="Import Selected Parts"
                  description="Choose categories to replace while keeping other data intact."
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowSelectiveImport((visible) => !visible);
                      setImportError("");
                    }}
                    aria-expanded={showSelectiveImport}
                    className={`${SECONDARY_BUTTON} w-full sm:w-auto`}
                  >
                    <FileUp size={14} aria-hidden="true" />
                    {showSelectiveImport
                      ? "Hide Categories"
                      : "Choose Categories"}
                  </button>
                </SettingRow>
                {showSelectiveImport && (
                  <div className="space-y-3 bg-surface-container-low/60 px-4 py-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <h4 className="font-mono text-xs font-semibold text-on-surface">
                          Choose data to import
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                          Selected categories replace their current data.
                          Everything else stays unchanged.
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 font-mono text-[11px]">
                        <span className="tabular-nums text-on-surface-variant">
                          {selectedImportCategories.length} of{" "}
                          {BACKUP_CATEGORIES.length} selected
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedImportCategories([...BACKUP_CATEGORIES])
                          }
                          className={`rounded font-semibold text-primary transition-colors hover:text-on-surface ${FOCUS_RING}`}
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedImportCategories([])}
                          className={`rounded text-on-surface-variant transition-colors hover:text-on-surface ${FOCUS_RING}`}
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {BACKUP_CATEGORIES.map((category) => {
                        const checked =
                          selectedImportCategories.includes(category);
                        return (
                          <label
                            key={category}
                            className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${checked ? "border-primary/50 bg-primary/10" : "border-outline-variant/30 bg-surface-container hover:border-outline-variant/60"}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              aria-describedby={`backup-category-${category}`}
                              onChange={(event) =>
                                setSelectedImportCategories((selected) =>
                                  event.target.checked
                                    ? [...selected, category]
                                    : selected.filter(
                                        (item) => item !== category,
                                      ),
                                )
                              }
                              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                            />
                            <span className="min-w-0">
                              <span className="block font-mono text-xs font-semibold text-on-surface">
                                {BACKUP_CATEGORY_LABELS[category]}
                              </span>
                              <span
                                id={`backup-category-${category}`}
                                className="mt-1 block text-[11px] leading-relaxed text-on-surface-variant"
                              >
                                {BACKUP_CATEGORY_DESCRIPTIONS[category]}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    <div className="flex flex-col gap-3 border-t border-outline-variant/20 pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-[11px] text-on-surface-variant">
                        You will review the replacement scope before import.
                      </span>
                      <button
                        type="button"
                        onClick={() => chooseImportFile("selected")}
                        disabled={selectedImportCategories.length === 0}
                        className={`${BUTTON} w-full border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 sm:w-auto`}
                      >
                        <FileUp size={14} aria-hidden="true" />
                        Choose Backup File
                      </button>
                    </div>
                  </div>
                )}
                {importError && (
                  <p
                    role="alert"
                    className="flex items-start gap-2 px-4 py-3 text-xs text-error"
                  >
                    <TriangleAlert
                      size={14}
                      aria-hidden="true"
                      className="mt-px shrink-0"
                    />
                    {importError}
                  </p>
                )}
              </SettingsCard>

              <input
                ref={importFileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImportFile}
                aria-label="Choose a Mousi9ti backup file"
              />

              <SettingsCard
                id="settings-danger-zone-heading"
                title="Danger Zone"
                icon={TriangleAlert}
                tone="danger"
              >
                <SettingRow
                  title="Delete Stats Data"
                  titleId="delete-stats-heading"
                  description="Removes session and activity history, streaks, and saved task time totals. Tasks and saved chords stay. An active session continues and can create new stats."
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Delete saved statistics from this workspace? This removes session history, streak history, task and practice activity logs, and saved task time records. Your tasks, settings, and saved chords stay. Any active session continues and may create new statistics. If this device shows your signed-in account's data, syncable changes are also sent to your account and your other synced devices (if sync is paused or you're offline, when it resumes). Continue?",
                        )
                      ) {
                        onClearStatsData();
                      }
                    }}
                    className={`${DANGER_BUTTON} w-full sm:w-auto`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Delete Stats
                  </button>
                </SettingRow>
                <SettingRow
                  title="Delete Saved Chords"
                  titleId="delete-saved-chords-heading"
                  description="Removes custom guitar and piano chords, saved chord selections, and saved builder progressions. Tasks and stats stay."
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Delete all saved chord data from this workspace? This removes custom guitar and piano chords, saved chord selections, and saved builder progressions. Your tasks, statistics, and settings stay. If this device shows your signed-in account's data, these changes are also sent to your account and your other synced devices (if sync is paused or you're offline, when it resumes). Continue?",
                        )
                      ) {
                        onClearSavedChords();
                      }
                    }}
                    className={`${DANGER_BUTTON} w-full sm:w-auto`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Delete Saved Chords
                  </button>
                </SettingRow>
                <SettingRow
                  title="Delete All Data"
                  titleId="delete-all-data-heading"
                  description="Removes tasks, settings, statistics, and saved chord data from the current workspace."
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Delete ALL Mousi9ti data from this workspace? This removes app data including practice tasks, settings, preferences, statistics, custom chords, saved chord selections, and saved progressions. If this device shows your signed-in account's data, syncable changes are also sent to your account and your other synced devices (if sync is paused or you're offline, when it resumes). Continue?",
                        )
                      ) {
                        onClearData();
                      }
                    }}
                    className={`${DANGER_BUTTON} w-full sm:w-auto`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Delete All Data
                  </button>
                </SettingRow>
              </SettingsCard>
            </div>

            {/* Account */}
            {accountUiEnabled && (
              <div
                role="tabpanel"
                id="settings-panel-account"
                aria-labelledby="settings-tab-account"
                hidden={activeTab !== "account"}
                className="settings-panel-enter"
              >
                {activeTab === "account" && (
                  <div className="rounded-xl border border-outline-variant/30 bg-surface-container p-4 shadow-sm sm:p-5">
                    <AccountPanel onOpenAuthPage={onOpenAuthPage} />
                  </div>
                )}
              </div>
            )}

            <footer className="mt-8 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-variant/70 md:hidden">
              <span>Mousi9ti · v{APP_VERSION}</span>
              <span aria-hidden="true">·</span>
              <a
                href="https://github.com/YassineKh2/Mousi9ti"
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 rounded text-on-surface-variant transition-colors hover:text-primary ${FOCUS_RING}`}
              >
                <Github size={12} aria-hidden="true" />
                GitHub
              </a>
            </footer>
          </div>
        </div>
      </section>
    </div>
  );
};
