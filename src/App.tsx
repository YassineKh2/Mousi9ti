import { appStorage } from "./lib/localFirstStorage";
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useRef,
  Suspense,
  lazy,
} from "react";
import confetti from "canvas-confetti";
import { SkipForward } from "lucide-react";
import { NotFoundPage } from "./components/NotFoundPage";
import {
  AppSettings,
  Exercise,
  NoteName,
  PracticeInstrument,
  PracticeTask,
  Session,
  StreakData,
  UserTimerPreferences,
} from "./types";
import {
  getSavedSettings,
  getSavedSessions,
  getSavedStreak,
  getSavedTaskActivities,
  getSavedTaskAttributions,
  getSavedTimerPreferences,
  getTodayDateString,
  clearSavedChordSelections,
  clearSavedStatsData,
  recordPracticeActivity,
  recordTaskActivity,
  replaceTaskAttributionsForSession,
  saveTaskAttribution,
  saveSession,
  saveSettings,
  saveTimerPreferences,
  setTaskCompletion,
} from "./lib/storage";
import { audioEngine } from "./lib/audio";
import { useTimer } from "./lib/useTimer";
import {
  decideTimerSessionSync,
  TimerSessionSyncState,
} from "./lib/timerSessionSync";
import {
  Navigation,
  ActiveTab,
  GlobalSearchResult,
} from "./components/Navigation";
import { SettingsModal } from "./components/SettingsModal";
import { AccountAuthPage } from "./pages/AccountAuthPage";
import { ReleaseNotesModal } from "./components/ReleaseNotesModal";
import { APP_VERSION } from "./lib/version";
import {
  RELEASES,
} from "./data/releaseNotes";
import {
  getReleaseAnnouncementStatus,
  markReleaseAnnouncementSeen,
} from "./lib/releaseAnnouncement";
const DashboardPage = lazy(() =>
  import("./pages/DashboardPage").then((module) => ({
    default: module.DashboardPage,
  })),
);
const ScalesPage = lazy(() =>
  import("./pages/ScalesPage").then((module) => ({
    default: module.ScalesPage,
  })),
);
const ChordsPage = lazy(() =>
  import("./pages/ChordsPage").then((module) => ({
    default: module.ChordsPage,
  })),
);
const BuilderPage = lazy(() =>
  import("./pages/BuilderPage").then((module) => ({
    default: module.BuilderPage,
  })),
);
const ExercisesPage = lazy(() =>
  import("./pages/ExercisesPage").then((module) => ({
    default: module.ExercisesPage,
  })),
);
const ToolsPage = lazy(() =>
  import("./pages/ToolsPage").then((module) => ({
    default: module.ToolsPage,
  })),
);
const StatsPage = lazy(() =>
  import("./pages/StatsPage").then((module) => ({
    default: module.StatsPage,
  })),
);
const RoutinePage = lazy(() =>
  import("./pages/RoutinePage").then((module) => ({
    default: module.RoutinePage,
  })),
);
const PatchNotesPage = lazy(() =>
  import("./pages/PatchNotesPage").then((module) => ({
    default: module.PatchNotesPage,
  })),
);
import { ALL_ROOT_NOTES, SCALES_DATABASE } from "./data/musicTheory";
import { searchBaseScales, searchChords } from "./utils/musicSearch";
import {
  CHORD_TYPES_CATALOG,
  clearCustomChords,
  getCustomChords,
} from "./data/chordsData";
import { GlobalSessionToast } from "./components/GlobalSessionToast";
import { SoundfontLoadingToast } from "./components/SoundfontLoadingToast";
import { SettingsContext } from "./contexts/SettingsContext";
import {
  PracticeInstrumentProvider,
  usePracticeInstrument,
} from "./contexts/PracticeInstrumentContext";
import { normalizeInstrument } from "./lib/instruments";
const TourOverlay = lazy(() =>
  import("./components/TourOverlay").then((module) => ({
    default: module.TourOverlay,
  })),
);
import { getSavedPracticeTasks } from "./components/PracticeTasksWidget";
import {
  deleteTaskFromSchedule,
  getTaskDateKey,
  isTaskActiveAt,
  getTasksForDate,
} from "./lib/taskDates";
import { SessionReviewModal } from "./components/SessionReviewModal";
import { TaskCompletionModal } from "./components/TaskCompletionModal";
import { parseTaskConfiguration } from "./lib/taskAutoConfig";
import {
  AppBackup,
  BackupCategory,
  downloadAppBackup,
  restoreAppBackup,
} from "./lib/appBackup";
import {
  getPageRouteForTab,
  getPageRouteForTool,
  getAccountRouteForFlow,
  resolvePageRoute,
  type AccountFlow,
  type ToolRoute,
} from "./lib/pageRoutes";
import { buildScaleUrl } from "./lib/scaleRoutes";
import { buildChordUrl } from "./lib/chordRoutes";

const getPracticeTasksForDate = (date: Date): PracticeTask[] => {
  const savedSchedule = appStorage.getItem("mous9iti_weekly_schedule");
  if (savedSchedule) {
    try {
      const schedule: { day: string; tasks: PracticeTask[] }[] =
        JSON.parse(savedSchedule);
      const weekdayCodes = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
      const daySchedule = Array.isArray(schedule)
        ? schedule.find((day) => day.day === weekdayCodes[date.getDay()])
        : undefined;
      if (daySchedule) {
        return getTasksForDate(
          daySchedule.tasks,
          date,
          getSavedTaskActivities(),
        ).filter((task) => isTaskActiveAt(task, Date.now()));
      }
    } catch (error) {
      console.error("Failed to load routine tasks for the current date", error);
    }
  }

  return getSavedPracticeTasks().filter((task) =>
    isTaskActiveAt(task, Date.now()),
  );
};

export function App() {
  return (
    <PracticeInstrumentProvider>
      <PracticeApp />
    </PracticeInstrumentProvider>
  );
}

function PracticeApp() {
  const { activeInstrument, setActiveInstrument } = usePracticeInstrument();
  const [loadingSoundfontLabels, setLoadingSoundfontLabels] = useState<
    string[]
  >([]);
  useLayoutEffect(() => {
    document.documentElement.dataset.appReady = "true";
  }, []);
  useEffect(
    () => audioEngine.onSoundfontLoadingChange(setLoadingSoundfontLabels),
    [],
  );

  type PendingChordTarget = {
    chordType: string;
    root: NoteName;
    customChordId?: string;
  };

  // Onboarding tour
  const [isTourOpen, setIsTourOpen] = useState<boolean>(false);
  // Kept in App so it survives TourOverlay unmount/remount — no reload needed to resume
  const [tourStep, setTourStep] = useState<number>(() => {
    const n = Number.parseInt(
      appStorage.getItem("Mousi9ti_tour_step") ?? "0",
      10,
    );
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });

  const handleCloseTour = () => {
    appStorage.setItem("Mousi9ti_tour_done", "true");
    setIsTourOpen(false);
  };

  const handleTourStepChange = (step: number) => {
    setTourStep(step);
    appStorage.setItem("Mousi9ti_tour_step", String(step));
  };

  const handleRestartTour = () => {
    appStorage.removeItem("Mousi9ti_tour_done");
    appStorage.setItem("Mousi9ti_tour_step", "0");
    setTourStep(0);
    setIsTourOpen(true);
    setIsSettingsOpen(false);
  };

  // Navigation
  const [route, setRoute] = useState(() =>
    resolvePageRoute(window.location.pathname, window.location.search),
  );
  const activeTab: ActiveTab = route?.tab ?? "dashboard";
  useEffect(() => {
    if (
      route?.tab === "dashboard" &&
      !route.accountFlow &&
      appStorage.getItem("Mousi9ti_tour_done") !== "true"
    ) {
      setIsTourOpen(true);
    }
  }, [route]);

  const [toolsInitialTool, setToolsInitialTool] = useState<ToolRoute | null>(
    () => route?.tool ?? null,
  );
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(
    () => appStorage.getItem("Mousi9ti_sidebar_collapsed") === "true",
  );
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [pendingChordSearch, setPendingChordSearch] =
    useState<PendingChordTarget | null>(null);
  const [pendingExerciseSearch, setPendingExerciseSearch] = useState<
    string | null
  >(null);

  const setActiveTab = useCallback((tab: ActiveTab) => {
    const nextRoute = getPageRouteForTab(tab);
    if (window.location.pathname !== nextRoute.path) {
      window.history.pushState({}, "", nextRoute.path);
      setRoute(nextRoute);
      setToolsInitialTool(tab === "tools" ? "timer" : null);
    }
  }, []);

  const navigateAccountFlow = useCallback((flow: AccountFlow) => {
    const nextRoute = getAccountRouteForFlow(flow);
    if (window.location.pathname !== nextRoute.path) {
      window.history.pushState({}, "", nextRoute.path);
    }
    setRoute(nextRoute);
    setToolsInitialTool(null);
    setIsSettingsOpen(false);
  }, []);

  const returnToStudio = useCallback(() => {
    setIsSettingsOpen(false);
    setActiveTab("dashboard");
  }, [setActiveTab]);

  const handleToolRouteChange = useCallback((tool: ToolRoute) => {
      const nextRoute = getPageRouteForTool(tool);
      const nextPath = nextRoute.path;
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, "", nextPath);
      }
      setRoute(nextRoute);
      setToolsInitialTool(tool);
    }, []);

  const handleScaleRouteChange = useCallback(
    (
      root: NoteName,
      scaleId: string,
      boxKey: string | null,
      instrumentView: "guitar" | "piano" | "bass" | "both",
      pianoFocusRange: "all" | "octave4" | "octave3" | "octave34",
      bassPosition: number | null = null,
    ) => {
      const nextUrl = buildScaleUrl(
        root,
        scaleId,
        boxKey,
        instrumentView,
        pianoFocusRange,
        bassPosition,
      );
      const [nextPath, nextSearch] = nextUrl.split("?");
      const nextRoute = resolvePageRoute(nextPath, `?${nextSearch}`);
      if (!nextRoute) return;
      if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
        window.history.pushState({}, "", nextUrl);
      }
      setRoute(nextRoute);
    },
    [],
  );

  const handleChordRouteChange = useCallback(
    (
      root: NoteName,
      chordType: string,
      instrumentView: "guitar" | "piano" | "bass" | "both",
    ) => {
      const nextUrl = buildChordUrl(root, chordType, instrumentView);
      const [nextPath, nextSearch] = nextUrl.split("?");
      const nextRoute = resolvePageRoute(
        nextPath,
        nextSearch ? `?${nextSearch}` : "",
      );
      if (!nextRoute) return;
      if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
        window.history.pushState({}, "", nextUrl);
      }
      setRoute(nextRoute);
    },
    [],
  );

  useEffect(() => {
    const handlePopState = () => {
      const nextRoute = resolvePageRoute(
        window.location.pathname,
        window.location.search,
      );
      setRoute(nextRoute);
      setToolsInitialTool(
        nextRoute?.tool ?? (nextRoute?.tab === "tools" ? "timer" : null),
      );
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [route?.path]);

  useEffect(() => {
    if (!route) {
      document.title = "Page Not Found | Mousi9ti";
      const canonical = document.head.querySelector('link[rel="canonical"]');
      canonical?.remove();
      const ogUrl = document.head.querySelector('meta[property="og:url"]');
      ogUrl?.remove();
      const robots = document.head.querySelector('meta[name="robots"]');
      robots?.setAttribute("content", "noindex, follow");
      return;
    }

    const pageMeta = route;
    const canonicalUrl = `https://mousi9ti.com${route.path}`;

    if (window.location.pathname !== route.path) {
      window.history.replaceState(
        window.history.state,
        "",
        `${route.path}${window.location.search}`,
      );
    }

    document.title = pageMeta.title;

    const setMeta = (selector: string, value: string) => {
      const target = document.head.querySelector(
        selector,
      ) as HTMLMetaElement | null;
      if (target) {
        target.setAttribute("content", value);
      }
    };

    setMeta('meta[name="description"]', pageMeta.description);
    setMeta(
      'meta[name="robots"]',
      route.indexable
        ? "index, follow, max-image-preview:large"
        : "noindex, follow",
    );
    setMeta('meta[property="og:title"]', pageMeta.title);
    setMeta('meta[property="og:description"]', pageMeta.description);
    setMeta('meta[name="twitter:title"]', pageMeta.title);
    setMeta('meta[name="twitter:description"]', pageMeta.description);

    const canonical = document.head.querySelector(
      'link[rel="canonical"]',
    ) as HTMLLinkElement | null;
    if (canonical) {
      canonical.href = canonicalUrl;
    }

    const ogUrl = document.head.querySelector(
      'meta[property="og:url"]',
    ) as HTMLMetaElement | null;
    if (ogUrl) {
      ogUrl.setAttribute("content", canonicalUrl);
    }
  }, [route]);

  // Settings & Theme
  const [settings, setSettings] = useState<AppSettings>(() =>
    getSavedSettings(),
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [settingsStartTab, setSettingsStartTab] = useState<"general" | "account">("general");
  const [isReleaseNotesModalOpen, setIsReleaseNotesModalOpen] = useState(false);
  const currentRelease = RELEASES.find(
    (release) => release.version === APP_VERSION,
  );
  const [releaseAnnouncementStatus, setReleaseAnnouncementStatus] = useState(
    () => getReleaseAnnouncementStatus(appStorage, APP_VERSION),
  );

  useEffect(() => {
    // New users start on the current release so future updates are announced to them.
    if (!releaseAnnouncementStatus.isReturningUser) {
      markReleaseAnnouncementSeen(appStorage, APP_VERSION);
      return;
    }
    if (!currentRelease || !releaseAnnouncementStatus.canOpen) return;
    if (!markReleaseAnnouncementSeen(appStorage, APP_VERSION)) return;

    setReleaseAnnouncementStatus(
      getReleaseAnnouncementStatus(appStorage, APP_VERSION),
    );
    setIsReleaseNotesModalOpen(true);
  }, [
    currentRelease,
    releaseAnnouncementStatus.canOpen,
    releaseAnnouncementStatus.isReturningUser,
  ]);

  const dismissReleaseNotesModal = useCallback(() => {
    markReleaseAnnouncementSeen(appStorage, APP_VERSION);
    setReleaseAnnouncementStatus(
      getReleaseAnnouncementStatus(appStorage, APP_VERSION),
    );
    setIsReleaseNotesModalOpen(false);
  }, []);

  const openReleaseNotesManually = useCallback(() => {
    setIsSettingsOpen(false);
    setIsReleaseNotesModalOpen(true);
  }, []);

  const openReleaseNotesFromModal = useCallback(() => {
    dismissReleaseNotesModal();
    setActiveTab("updates");
  }, [dismissReleaseNotesModal, setActiveTab]);

  // Practice & Sessions State
  const [sessions, setSessions] = useState<Session[]>(() => getSavedSessions());
  const [streak, setStreak] = useState<StreakData>(() => getSavedStreak());
  const [practiceTasks, setPracticeTasks] = useState<PracticeTask[]>(() => {
    return getPracticeTasksForDate(new Date());
  });
  const scopedPracticeTasks = practiceTasks.filter(
    (task) => normalizeInstrument(task.instrument) === activeInstrument,
  );
  const updateScopedPracticeTasks = (
    tasks: PracticeTask[],
    instrument = activeInstrument,
  ) => {
    setPracticeTasks((current) => [
      ...current.filter(
        (task) => normalizeInstrument(task.instrument) !== instrument,
      ),
      ...tasks.map((task) => ({ ...task, instrument })),
    ]);
  };
  const quickStartTasks = (
    instrument: PracticeInstrument,
    tasks: PracticeTask[],
  ) => {
    setActiveInstrument(instrument);
    const updatedSettings = { ...settings, defaultInstrument: instrument };
    setSettings(updatedSettings);
    saveSettings(updatedSettings);
    setPracticeTasks((current) => {
      const existingIds = new Set(current.map((task) => task.id));
      return [
        ...current,
        ...tasks
          .filter((task) => !existingIds.has(task.id))
          .map((task) => ({ ...task, instrument })),
      ];
    });
  };
  const [quickStartInstrument, setQuickStartInstrument] = useState<
    PracticeInstrument | "none" | null
  >(null);
  const practiceTasksRef = useRef(practiceTasks);
  practiceTasksRef.current = practiceTasks;
  const [activeTaskId, setActiveTaskId] = useState<string | null>(() =>
    appStorage.getItem("Mousi9ti_active_task_id"),
  );
  const activeTaskIdRef = useRef(activeTaskId);
  activeTaskIdRef.current = activeTaskId;
  const [isDailyRoutineActive, setIsDailyRoutineActive] = useState(false);
  const [timerPreferences, setTimerPreferences] =
    useState<UserTimerPreferences>(() => getSavedTimerPreferences());
  const autoAdvanceTimedTasksRef = useRef(
    timerPreferences.autoAdvanceTimedTasks,
  );
  autoAdvanceTimedTasksRef.current = timerPreferences.autoAdvanceTimedTasks;
  const [timedTaskAdvanceToast, setTimedTaskAdvanceToast] = useState<{
    taskId: string;
    nextTaskName: string;
  } | null>(null);
  const [sessionReview, setSessionReview] = useState<{
    pendingSession: Session;
    practiceSessionId: string;
    globalDurationSeconds: number;
    tasks: PracticeTask[];
    attributedSeconds: Record<string, number>;
  } | null>(null);
  const committedSessionIdsRef = useRef(new Set<string>());
  const [showTaskCompletionModal, setShowTaskCompletionModal] = useState(false);

  // Initialize timer state from local storage
  const [isSessionActive, setIsSessionActive] = useState<boolean>(() => {
    return appStorage.getItem("Mousi9ti_session_is_active") === "true";
  });
  const [activeSessionDuration, setActiveSessionDuration] = useState<number>(
    () => {
      const acc = parseInt(
        appStorage.getItem("Mousi9ti_session_accumulated") || "0",
        10,
      );
      const isActive =
        appStorage.getItem("Mousi9ti_session_is_active") === "true";
      const startStr = appStorage.getItem("Mousi9ti_session_start_time");

      if (isActive && startStr) {
        const elapsed = Math.floor(
          (Date.now() - parseInt(startStr, 10)) / 1000,
        );
        return acc + (elapsed > 0 ? elapsed : 0);
      }
      return acc;
    },
  );
  const [currentSessionBpms, setCurrentSessionBpms] = useState<number[]>([]);
  const sessionInstrumentRef = useRef<PracticeInstrument | null>(
    appStorage.getItem("Mousi9ti_session_instrument") === null
      ? null
      : normalizeInstrument(
          appStorage.getItem("Mousi9ti_session_instrument"),
        ),
  );
  const previousInstrumentRef = useRef(activeInstrument);

  // Metronome State
  const [metronomeBpm, setMetronomeBpm] = useState<number>(120);
  const [metronomeIsPlaying, setMetronomeIsPlaying] = useState<boolean>(false);
  const [metronomeBarCycleMode, setMetronomeBarCycleMode] =
    useState<boolean>(false);
  const previousActiveTaskIdRef = useRef<string | null>(activeTaskId);

  // Practice Timer
  const timer = useTimer();
  const metronomeStartedAtRef = useRef<number | null>(null);
  const metronomeInstrumentRef = useRef(activeInstrument);
  const timerInstrumentRef = useRef(activeInstrument);
  const wasMetronomePlayingBeforePauseRef = useRef<boolean>(false);
  const taskSegmentRef = useRef<{
    taskId: string;
    startedAt: number;
    sessionId: string;
    instrument: PracticeInstrument;
  } | null>(null);
  const timedTaskIdRef = useRef<string | null>(null);
  const timedTaskAdvanceTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    appStorage.setItem("mous9iti_tasks", JSON.stringify(practiceTasks));
  }, [practiceTasks]);

  useEffect(() => {
    const now = Date.now();
    const nextMidnight = new Date();
    nextMidnight.setHours(24, 0, 0, 0);
    const scheduledTasks = getTasksForDate(
      (() => {
        try {
          const schedule = JSON.parse(
            appStorage.getItem("mous9iti_weekly_schedule") || "[]",
          ) as { day: string; tasks: PracticeTask[] }[];
          const codes = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
          return Array.isArray(schedule)
            ? (schedule.find((day) => day.day === codes[new Date().getDay()])
                ?.tasks ?? practiceTasks)
            : practiceTasks;
        } catch (error) {
          console.error("Failed to check routine task date boundaries", error);
          return practiceTasks;
        }
      })(),
      new Date(),
      getSavedTaskActivities(),
    );
    const nextBoundary = [
      nextMidnight.getTime(),
      ...scheduledTasks.flatMap((task) => [task.startsAt, task.expiresAt]),
    ]
      .filter(
        (boundary): boundary is number =>
          Number.isFinite(boundary) && boundary! > now,
      )
      .reduce((earliest, boundary) => Math.min(earliest, boundary), Infinity);

    const timeout = window.setTimeout(
      () => {
        setPracticeTasks(getPracticeTasksForDate(new Date()));
      },
      Math.min(Math.max(0, nextBoundary - now), 2_147_483_647),
    );

    return () => window.clearTimeout(timeout);
  }, [practiceTasks]);

  useEffect(() => {
    if (
      activeTaskId &&
      !practiceTasks.some((task) => task.id === activeTaskId)
    ) {
      makeTaskActive(null);
    }
  }, [activeTaskId, practiceTasks]);

  useEffect(() => {
    if (previousActiveTaskIdRef.current === activeTaskId) return;
    previousActiveTaskIdRef.current = activeTaskId;

    const activeTask = practiceTasks.find((task) => task.id === activeTaskId);
    const config = activeTask
      ? parseTaskConfiguration(activeTask.text)
      : undefined;
    if (!config?.startMetronome && audioEngine.isRunning()) {
      audioEngine.stopMetronome();
    }
  }, [activeTaskId, practiceTasks]);

  const flushTaskAttribution = useCallback((endedAt: number) => {
    const segment = taskSegmentRef.current;
    if (!segment) return;
    const task = practiceTasksRef.current.find(
      (item) => item.id === segment.taskId,
    );
    const durationSeconds = Math.max(
      0,
      Math.floor((endedAt - segment.startedAt) / 1000),
    );
    if (
      durationSeconds > 0 &&
      task &&
      normalizeInstrument(task.instrument) === segment.instrument &&
      segment.instrument === sessionInstrumentRef.current
    ) {
      saveTaskAttribution({
        id: `${segment.sessionId}-${segment.taskId}-${segment.startedAt}`,
        sessionId: segment.sessionId,
        taskId: segment.taskId,
        instrument: segment.instrument,
        durationSeconds,
        startedAt: segment.startedAt,
        endedAt,
        source: "automatic",
        createdAt: segment.startedAt,
        updatedAt: endedAt,
      });
      setPracticeTasks((current) =>
        current.map((task) =>
          task.id === segment.taskId
            ? {
                ...task,
                attributedDurationSeconds:
                  (task.attributedDurationSeconds || 0) + durationSeconds,
              }
            : task,
        ),
      );
    }
    taskSegmentRef.current = null;
    appStorage.removeItem("Mousi9ti_task_active_segment");
  }, []);

  useEffect(() => {
    const now = Date.now();
    const savedSegment = appStorage.getItem("Mousi9ti_task_active_segment");
    if (savedSegment && !taskSegmentRef.current) {
      try {
        const parsed = JSON.parse(savedSegment);
        if (
          typeof parsed.taskId === "string" &&
          typeof parsed.sessionId === "string" &&
          Number.isFinite(parsed.startedAt)
        ) {
          taskSegmentRef.current = {
            ...parsed,
            instrument: normalizeInstrument(parsed.instrument),
          };
        } else {
          appStorage.removeItem("Mousi9ti_task_active_segment");
        }
      } catch {
        appStorage.removeItem("Mousi9ti_task_active_segment");
      }
    }

    const task = practiceTasks.find((item) => item.id === activeTaskId);
    if (
      !isSessionActive ||
      !task ||
      normalizeInstrument(task.instrument) !== sessionInstrumentRef.current
    ) {
      flushTaskAttribution(now);
      return;
    }

    if (taskSegmentRef.current?.taskId === task.id) return;
    flushTaskAttribution(now);
    const sessionId =
      appStorage.getItem("Mousi9ti_task_session_id") || `task-session-${now}`;
    appStorage.setItem("Mousi9ti_task_session_id", sessionId);
    taskSegmentRef.current = {
      taskId: task.id,
      startedAt: now,
      sessionId,
      instrument: normalizeInstrument(task.instrument),
    };
    appStorage.setItem(
      "Mousi9ti_task_active_segment",
      JSON.stringify(taskSegmentRef.current),
    );
  }, [activeTaskId, flushTaskAttribution, isSessionActive, practiceTasks]);

  useEffect(() => {
    return () => flushTaskAttribution(Date.now());
  }, [flushTaskAttribution]);

  const updateTimerPreferences = (partial: Partial<UserTimerPreferences>) => {
    const updated = { ...timerPreferences, ...partial };
    setTimerPreferences(updated);
    saveTimerPreferences(updated);
  };

  const startDailyTasks = () => {
    if (!canPracticeInstrument(activeInstrument)) return;
    setIsDailyRoutineActive(true);
    const firstIncomplete = scopedPracticeTasks.find((task) => !task.completed);
    if (timerPreferences.autoActivateFirstTask && firstIncomplete) {
      setActiveTaskId(firstIncomplete.id);
      appStorage.setItem("Mousi9ti_active_task_id", firstIncomplete.id);
    }
    if (timerPreferences.autoStartTimerWithDailyTasks) {
      if (!isSessionActive) handleToggleSession();
    }
  };

  const makeTaskActive = (taskId: string | null) => {
    if (taskId !== timedTaskIdRef.current) {
      if (timedTaskAdvanceTimeoutRef.current !== null) {
        window.clearTimeout(timedTaskAdvanceTimeoutRef.current);
        timedTaskAdvanceTimeoutRef.current = null;
      }
      setTimedTaskAdvanceToast(null);
      timedTaskIdRef.current = null;
    }
    const task = practiceTasks.find((item) => item.id === taskId);
    if (taskId && !task) return;
    if (task?.completed) return;
    if (task) {
      if (
        normalizeInstrument(task.instrument) !== activeInstrument ||
        !canPracticeInstrument(normalizeInstrument(task.instrument))
      )
        return;
      flushTaskAttribution(Date.now());
      recordTaskActivity(task, "started");
      setStreak(getSavedStreak());
    }
    setActiveTaskId(taskId);
    if (taskId) appStorage.setItem("Mousi9ti_active_task_id", taskId);
    else appStorage.removeItem("Mousi9ti_active_task_id");
  };

  const togglePracticeTask = (taskId: string) => {
    const task = practiceTasks.find((item) => item.id === taskId);
    if (!task) return;
    const completed = !task.completed;
    setTaskCompletion(task, completed);
    setStreak(getSavedStreak());
    setPracticeTasks((current) =>
      current.map((item) =>
        item.id === taskId
          ? {
              ...item,
              completed,
              completedByDate: {
                ...item.completedByDate,
                [getTaskDateKey(new Date())]: completed,
              },
            }
          : item,
      ),
    );
    if (completed && activeTaskId === taskId) {
      const next = practiceTasks.find(
        (item) =>
          item.id !== taskId &&
          !item.completed &&
          normalizeInstrument(item.instrument) ===
            normalizeInstrument(task.instrument),
      );
      makeTaskActive(next?.id || null);
      if (!next && isSessionActive) {
        if (timerPreferences.completionBehavior === "stop") {
          handleEndSession();
        } else if (timerPreferences.completionBehavior === "ask") {
          setShowTaskCompletionModal(true);
        }
      }
    }
  };

  const deletePracticeTask = (taskId: string, scope: "day" | "everywhere") => {
    const today = new Date();
    setPracticeTasks((tasks) => tasks.filter((task) => task.id !== taskId));

    const savedSchedule = appStorage.getItem("mous9iti_weekly_schedule");
    if (!savedSchedule) return;
    try {
      const schedule: { tasks: PracticeTask[] }[] = JSON.parse(savedSchedule);
      if (!Array.isArray(schedule)) {
        throw new Error("Saved routine schedule is not an array");
      }
      appStorage.setItem(
        "mous9iti_weekly_schedule",
        JSON.stringify(deleteTaskFromSchedule(schedule, taskId, today, scope)),
      );
    } catch (error) {
      console.error("Failed to delete task from routine schedule", error);
    }
  };
  const togglePracticeTaskRef = useRef(togglePracticeTask);
  togglePracticeTaskRef.current = togglePracticeTask;

  const finishTimedTask = (taskId: string) => {
    if (timedTaskAdvanceTimeoutRef.current !== null) {
      window.clearTimeout(timedTaskAdvanceTimeoutRef.current);
      timedTaskAdvanceTimeoutRef.current = null;
    }
    setTimedTaskAdvanceToast(null);
    const timedTask = practiceTasksRef.current.find(
      (task) => task.id === taskId,
    );
    if (
      activeTaskIdRef.current !== taskId ||
      !timedTask ||
      timedTask.completed
    ) {
      return;
    }
    timer.reset();
    togglePracticeTaskRef.current(taskId);
  };

  const handleTaskCompletionChoice = (
    behavior: UserTimerPreferences["completionBehavior"],
  ) => {
    updateTimerPreferences({ completionBehavior: behavior });
    setShowTaskCompletionModal(false);
    if (behavior === "stop" && isSessionActive) handleEndSession();
  };

  const setTaskManualDuration = (taskId: string, minutes: number) => {
    const task = practiceTasks.find((item) => item.id === taskId);
    if (!task || !canPracticeInstrument(normalizeInstrument(task.instrument)))
      return;
    const now = Date.now();
    const sessionId =
      (sessionInstrumentRef.current &&
        appStorage.getItem("Mousi9ti_task_session_id")) ||
      `manual-task-session-${normalizeInstrument(task.instrument)}-${now}`;
    saveTaskAttribution({
      id: `manual-${sessionId}-${taskId}`,
      sessionId,
      taskId,
      instrument: normalizeInstrument(task.instrument),
      durationSeconds: Math.max(0, minutes * 60),
      startedAt: now,
      endedAt: now,
      source: "manual",
      createdAt: now,
      updatedAt: now,
    });
    setPracticeTasks((current) =>
      current.map((task) =>
        task.id === taskId
          ? {
              ...task,
              manuallyConfirmedDurationSeconds: Math.max(0, minutes * 60),
            }
          : task,
      ),
    );
  };

  const saveReviewedTaskDurations = (durations: Record<string, number>) => {
    if (!sessionReview) return;
    const reviewedDurations = Object.fromEntries(
      Object.entries(durations).filter(([taskId]) =>
        sessionReview.tasks.some(
          (task) =>
            task.id === taskId &&
            normalizeInstrument(task.instrument) ===
              sessionReview.pendingSession.instrument,
        ),
      ),
    );
    const now = Date.now();
    const sessionId =
      appStorage.getItem("Mousi9ti_task_session_id") ||
      `reviewed-task-session-${now}`;
    replaceTaskAttributionsForSession(
      sessionId,
      Object.entries(reviewedDurations).map(([taskId, seconds]) => ({
        id: `reviewed-${sessionId}-${taskId}`,
        sessionId,
        practiceSessionId: sessionReview?.practiceSessionId,
        instrument: sessionReview.pendingSession.instrument,
        taskId,
        durationSeconds: Math.max(0, seconds),
        startedAt: now,
        endedAt: now,
        source: "manual",
        createdAt: now,
        updatedAt: now,
      })),
    );
    setPracticeTasks((current) =>
      current.map((task) =>
        Object.prototype.hasOwnProperty.call(reviewedDurations, task.id)
          ? {
              ...task,
              manuallyConfirmedDurationSeconds: Math.max(
                0,
                reviewedDurations[task.id],
              ),
            }
          : task,
      ),
    );
    appStorage.removeItem("Mousi9ti_task_session_id");
  };

  const openSessionReview = useCallback(
    (pendingSession: Session) => {
      const sessionId = appStorage.getItem("Mousi9ti_task_session_id");
      const sessionAttributions = getSavedTaskAttributions().filter(
        (attribution) =>
          Boolean(sessionId) &&
          attribution.sessionId === sessionId &&
          attribution.instrument === pendingSession.instrument &&
          attribution.source === "automatic",
      );
      const attributedSeconds = sessionAttributions.reduce<
        Record<string, number>
      >((totals, attribution) => {
        totals[attribution.taskId] =
          (totals[attribution.taskId] || 0) + attribution.durationSeconds;
        return totals;
      }, {});
      setSessionReview({
        pendingSession,
        practiceSessionId: pendingSession.id,
        globalDurationSeconds: pendingSession.durationSeconds,
        tasks: practiceTasks.filter(
          (task) =>
            normalizeInstrument(task.instrument) === pendingSession.instrument,
        ),
        attributedSeconds,
      });
    },
    [practiceTasks],
  );

  useEffect(() => {
    timer.setOnComplete(() => {
      const durationSeconds = timer.duration;
      const timedTaskId = timedTaskIdRef.current;
      timedTaskIdRef.current = null;
      if (
        timerPreferences.autoAdvanceTimedTasks &&
        timedTaskId &&
        timedTaskId === activeTaskId
      ) {
        const nextTask = practiceTasksRef.current.find(
          (task) =>
            task.id !== timedTaskId &&
            !task.completed &&
            normalizeInstrument(task.instrument) === timerInstrumentRef.current,
        );
        const advanceDelaySeconds = timerPreferences.autoAdvanceDelaySeconds;
        if (!nextTask) {
          finishTimedTask(timedTaskId);
        } else {
          setTimedTaskAdvanceToast(
            advanceDelaySeconds > 0
              ? { taskId: timedTaskId, nextTaskName: nextTask.text }
              : null,
          );
          timedTaskAdvanceTimeoutRef.current = window.setTimeout(() => {
            if (autoAdvanceTimedTasksRef.current) finishTimedTask(timedTaskId);
          }, advanceDelaySeconds * 1000);
        }
      }
      flushTaskAttribution(Date.now());
      if (durationSeconds > 0) {
        recordPracticeActivity({
          instrument: timerInstrumentRef.current,
          source: "timer",
          sourceId: "global-timer",
          startTime: Date.now() - durationSeconds * 1000,
          endTime: Date.now(),
          durationSeconds,
          area: "Timer",
          tags: ["timer"],
          status: "completed",
        });
      }
      if ("vibrate" in navigator) {
        navigator.vibrate([200, 450, 200, 450, 200]);
      }

      if (settings.stopMetronomeOnTimerEnd && audioEngine.isRunning()) {
        audioEngine.stopMetronome();
      }

      audioEngine.playTimerCompletionSound(3, 0.65);

      if (
        settings.timerNotificationsEnabled &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        new Notification("Practice Timer Finished!", {
          body: "Your practice session is complete.",
          icon: "/favicon.ico",
        });
      }
    });
  }, [
    flushTaskAttribution,
    activeTaskId,
    practiceTasks,
    settings.stopMetronomeOnTimerEnd,
    settings.timerNotificationsEnabled,
    timerPreferences.autoAdvanceTimedTasks,
    timerPreferences.autoAdvanceDelaySeconds,
    timer,
    togglePracticeTask,
  ]);

  useEffect(() => {
    if (
      (timer.status !== "finished" ||
        !timerPreferences.autoAdvanceTimedTasks) &&
      timedTaskAdvanceTimeoutRef.current !== null
    ) {
      window.clearTimeout(timedTaskAdvanceTimeoutRef.current);
      timedTaskAdvanceTimeoutRef.current = null;
      setTimedTaskAdvanceToast(null);
    }
  }, [timer.status, timerPreferences.autoAdvanceTimedTasks]);

  useEffect(() => {
    const unsubscribe = audioEngine.onMetronomeStateChange(
      (playing: boolean) => {
        setMetronomeIsPlaying(playing);
        if (playing) {
          if (!metronomeStartedAtRef.current) {
            metronomeInstrumentRef.current = activeInstrument;
          }
          metronomeStartedAtRef.current ||= Date.now();
        } else if (metronomeStartedAtRef.current) {
          const startTime = metronomeStartedAtRef.current;
          const durationSeconds = Math.floor((Date.now() - startTime) / 1000);
          if (durationSeconds >= 30 && !isSessionActive) {
            recordPracticeActivity({
              instrument: metronomeInstrumentRef.current,
              source: "metronome",
              sourceId: "global-metronome",
              startTime,
              endTime: Date.now(),
              durationSeconds,
              area: "Rhythm",
              tags: ["metronome", "bpm"],
              bpm: audioEngine.getMetronomeState().bpm,
              status: "completed",
            });
          }
          metronomeStartedAtRef.current = null;
        }
      },
    );

    setMetronomeIsPlaying(audioEngine.isRunning());
    return () => unsubscribe();
  }, [isSessionActive, activeInstrument]);

  // Sync Master Volume & Theme to engine and HTML element
  useEffect(() => {
    audioEngine.setVolume(settings.soundVolume);
    if (settings.theme === "light") {
      document.documentElement.classList.add("light");
    } else {
      document.documentElement.classList.remove("light");
    }
  }, [settings]);

  // Prevent closing page if there is an active session
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      // If session is active or has unlogged time, warn the user
      if (isSessionActive || activeSessionDuration > 0) {
        e.preventDefault();
        e.returnValue =
          "You have an active practice session. Are you sure you want to leave without logging it?";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isSessionActive, activeSessionDuration]);

  // Live session timer interval
  useEffect(() => {
    let interval: number | null = null;

    if (isSessionActive) {
      interval = window.setInterval(() => {
        const acc = parseInt(
          appStorage.getItem("Mousi9ti_session_accumulated") || "0",
          10,
        );
        const startStr = appStorage.getItem("Mousi9ti_session_start_time");
        if (startStr) {
          const elapsed = Math.floor(
            (Date.now() - parseInt(startStr, 10)) / 1000,
          );
          setActiveSessionDuration(acc + (elapsed > 0 ? elapsed : 0));
        }
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isSessionActive]);

  const handlePauseSession = () => {
    if (!isSessionActive) return;
    flushTaskAttribution(Date.now());
    const accumulated = Number(
      appStorage.getItem("Mousi9ti_session_accumulated") || "0",
    );
    const startedAt = Number(
      appStorage.getItem("Mousi9ti_session_start_time") || Date.now(),
    );
    const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
    const pausedDuration = accumulated + elapsed;

    appStorage.setItem("Mousi9ti_session_is_active", "false");
    appStorage.removeItem("Mousi9ti_session_start_time");
    appStorage.setItem(
      "Mousi9ti_session_accumulated",
      pausedDuration.toString(),
    );
    setActiveSessionDuration(pausedDuration);
    setIsSessionActive(false);
  };

  const canPracticeInstrument = (instrument: PracticeInstrument) => {
    if (
      sessionInstrumentRef.current &&
      sessionInstrumentRef.current !== instrument
    ) {
      window.alert(
        `Save the paused ${sessionInstrumentRef.current} session before starting ${instrument} practice.`,
      );
      return false;
    }
    return true;
  };

  const handleResumeSession = () => {
    if (!canPracticeInstrument(activeInstrument) || sessionReview) return false;
    if (isSessionActive) return true;
    if (!sessionInstrumentRef.current) {
      sessionInstrumentRef.current = activeInstrument;
      appStorage.setItem("Mousi9ti_session_instrument", activeInstrument);
    }
    appStorage.setItem("Mousi9ti_session_is_active", "true");
    appStorage.setItem("Mousi9ti_session_start_time", Date.now().toString());
    setIsSessionActive(true);
    return true;
  };

  const handleToggleSession = () => {
    if (isSessionActive) handlePauseSession();
    else handleResumeSession();
  };

  const timerSyncStateRef = useRef<TimerSessionSyncState | null>(null);
  const taskManagedTimerRef = useRef(false);

  useEffect(() => {
    const previousState = timerSyncStateRef.current;
    const taskSystemActive =
      practiceTasks.some((task) => task.id === activeTaskId) ||
      isDailyRoutineActive;
    const currentState: TimerSessionSyncState = {
      status: timer.status,
      enabled: settings.syncPracticeTimerWithTimer,
      taskSystemActive,
    };
    const decision = decideTimerSessionSync({
      current: currentState,
      previous: previousState,
      taskManagedTimer: taskManagedTimerRef.current,
    });
    timerSyncStateRef.current = currentState;
    taskManagedTimerRef.current = decision.taskManagedTimer;

    if (decision.action === "resume") {
      handleResumeSession();
    } else if (decision.action === "pause") {
      handlePauseSession();
    }
  }, [
    timer.status,
    settings.syncPracticeTimerWithTimer,
    activeTaskId,
    isDailyRoutineActive,
    practiceTasks,
    handlePauseSession,
    handleResumeSession,
  ]);

  // Pausing the daily routine also pauses the practice timer and stops the metronome,
  // remembering its state so resuming brings both back exactly as they were.
  const handlePauseDailyTasks = () => {
    handlePauseSession();
    window.dispatchEvent(new Event("random-drill-pause"));
    if (timer.status === "running") {
      timer.pause();
    }
    wasMetronomePlayingBeforePauseRef.current = audioEngine.isRunning();
    if (audioEngine.isRunning()) {
      audioEngine.stopMetronome();
    }
  };

  const handleResumeDailyTasks = () => {
    if (!handleResumeSession()) return;
    window.dispatchEvent(new Event("random-drill-resume"));
    if (timer.status === "paused") {
      timer.resume();
    }
    if (wasMetronomePlayingBeforePauseRef.current) {
      const engineState = audioEngine.getMetronomeState();
      audioEngine.startMetronome(
        engineState.bpm,
        engineState.timeSignature,
        engineState.subdivision,
        engineState.soundType,
      );
    }
    wasMetronomePlayingBeforePauseRef.current = false;
  };

  useEffect(() => {
    if (
      previousInstrumentRef.current === activeInstrument &&
      (!isSessionActive || sessionInstrumentRef.current === activeInstrument)
    )
      return;
    previousInstrumentRef.current = activeInstrument;
    handlePauseDailyTasks();
    timer.reset();
    makeTaskActive(null);
    setIsDailyRoutineActive(false);
    wasMetronomePlayingBeforePauseRef.current = false;
  }, [activeInstrument]);

  useEffect(() => {
    if (timer.status === "running") {
      if (!canPracticeInstrument(activeInstrument)) {
        timer.reset();
        return;
      }
      timerInstrumentRef.current = activeInstrument;
    }
  }, [timer.status, activeInstrument]);

  // End and Log Practice Session
  const handleEndSession = useCallback(() => {
    const now = Date.now();
    const accumulated = Number(
      appStorage.getItem("Mousi9ti_session_accumulated") || "0",
    );
    const startedAt = Number(
      appStorage.getItem("Mousi9ti_session_start_time") || now,
    );
    const durationSeconds = isSessionActive
      ? accumulated + Math.max(0, Math.floor((now - startedAt) / 1000))
      : activeSessionDuration;
    flushTaskAttribution(now);
    timer.reset();
    if (durationSeconds === 0) {
      setIsDailyRoutineActive(false);
      // Nothing to log, just clean up
      appStorage.removeItem("Mousi9ti_session_is_active");
      appStorage.removeItem("Mousi9ti_session_start_time");
      appStorage.removeItem("Mousi9ti_session_accumulated");
      appStorage.removeItem("Mousi9ti_session_instrument");
      appStorage.removeItem("Mousi9ti_task_session_id");
      sessionInstrumentRef.current = null;
      setIsSessionActive(false);
      setActiveSessionDuration(0);
      setCurrentSessionBpms([]);
      return;
    }

    const today = getTodayDateString();
    flushTaskAttribution(Date.now());
    const highestBpm =
      currentSessionBpms.length > 0
        ? Math.max(...currentSessionBpms)
        : metronomeBpm;

    const newSession: Session = {
      id: `session-${Date.now()}`,
      instrument: sessionInstrumentRef.current ?? activeInstrument,
      date: today,
      startTime: Date.now() - durationSeconds * 1000,
      endTime: Date.now(),
      durationSeconds,
      bpmsUsed:
        currentSessionBpms.length > 0 ? currentSessionBpms : [metronomeBpm],
      highestBpm,
      scalesPracticed: [],
      exercisesOpened: [],
      focus: "General practice",
      completed: true,
    };

    openSessionReview(newSession);
    appStorage.setItem("Mousi9ti_session_is_active", "false");
    appStorage.removeItem("Mousi9ti_session_start_time");
    appStorage.setItem(
      "Mousi9ti_session_accumulated",
      durationSeconds.toString(),
    );
    setActiveSessionDuration(durationSeconds);
    setIsSessionActive(false);
  }, [
    activeSessionDuration,
    activeInstrument,
    isSessionActive,
    currentSessionBpms,
    flushTaskAttribution,
    metronomeBpm,
    openSessionReview,
    timer,
  ]);

  // Log BPM to session tracker
  const handleLogBpm = (bpm: number) => {
    setCurrentSessionBpms((prev) => [...prev, bpm]);
  };

  // Switch to exercise practice directly with suggested tempo
  const handleStartExercisePractice = (exercise: Exercise) => {
    setMetronomeBpm(exercise.suggestedBpm);
    setActiveTab("dashboard");
    if (!isSessionActive) {
      handleResumeSession();
    }
  };

  // Update Settings
  const handleUpdateSettings = (newPartial: Partial<AppSettings>) => {
    const updated = { ...settings, ...newPartial };
    setSettings(updated);
    saveSettings(updated);
    if (newPartial.defaultInstrument !== undefined) {
      setActiveInstrument(normalizeInstrument(updated.defaultInstrument));
    }
  };

  // Export JSON data
  const handleExportData = () => {
    downloadAppBackup();
  };

  const handleImportFullData = (_backup: AppBackup) => {
    restoreAppBackup(_backup);
    window.location.reload();
  };

  const handleImportSelectedData = (
    backup: AppBackup,
    categories: BackupCategory[],
  ) => {
    restoreAppBackup(backup, categories);
    window.location.reload();
  };

  // Clear data
  const handleClearData = () => {
    appStorage.clear();
    window.location.reload();
  };

  const handleClearStatsData = () => {
    clearSavedStatsData();
    setSessions([]);
    setStreak({
      currentStreak: 0,
      longestStreak: 0,
      lastVisitDate: getTodayDateString(),
      graceDaysUsed: 0,
      history: [],
    });
    setPracticeTasks((tasks) =>
      tasks.map(
        ({
          attributedDurationSeconds,
          manuallyConfirmedDurationSeconds,
          ...task
        }) => task,
      ),
    );
    appStorage.removeItem("Mousi9ti_task_active_segment");
    taskSegmentRef.current = null;
    if (isSessionActive && activeTaskId) {
      const startedAt = Date.now();
      const sessionId =
        appStorage.getItem("Mousi9ti_task_session_id") ||
        `task-session-${startedAt}`;
      const task = practiceTasks.find((item) => item.id === activeTaskId);
      if (
        task &&
        normalizeInstrument(task.instrument) === sessionInstrumentRef.current
      ) {
        taskSegmentRef.current = {
          taskId: activeTaskId,
          startedAt,
          sessionId,
          instrument: normalizeInstrument(task.instrument),
        };
        appStorage.setItem(
          "Mousi9ti_task_active_segment",
          JSON.stringify(taskSegmentRef.current),
        );
      }
    }
    setSessionReview(null);
  };

  const handleClearSavedChords = () => {
    clearCustomChords();
    clearSavedChordSelections();
    appStorage.removeItem("Mousi9ti_saved_progressions");
    window.dispatchEvent(new Event("mousi9ti-saved-progressions-cleared"));
  };

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger when typing in inputs
      if (
        ["INPUT", "TEXTAREA", "SELECT"].includes(
          (e.target as HTMLElement).tagName,
        )
      ) {
        return;
      }

      if (e.code === "Space" && activeTab === "dashboard") {
        e.preventDefault();
        // Toggle metronome directly
        if (audioEngine.isRunning()) {
          audioEngine.stopMetronome();
        } else {
          const engineState = audioEngine.getMetronomeState();
          audioEngine.startMetronome(
            metronomeBpm,
            engineState.timeSignature,
            engineState.subdivision,
            engineState.soundType,
          );
        }
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        window.dispatchEvent(new Event("random-drill-next-note"));
      } else if (e.key === "1") {
        setActiveTab("dashboard");
      } else if (e.key === "2") {
        setActiveTab("scales");
      } else if (e.key === "3") {
        setActiveTab("chords");
      } else if (e.key === "4") {
        setActiveTab("exercises");
      } else if (e.key === "5") {
        setActiveTab("tools");
      } else if (e.key === "6") {
        setActiveTab("stats");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab, metronomeBpm]);

  const parseRootQuery = (raw: string) => {
    const compact = raw
      .toLowerCase()
      .replace(/[\u266d\u266f]/g, "")
      .replace(/[^a-z0-9#b\s]/g, " ")
      .replace(/\s+/g, "")
      .trim();

    if (!compact) return null;

    const candidateRoots = [...ALL_ROOT_NOTES]
      .map((note) => note.toLowerCase())
      .sort((a, b) => b.length - a.length);

    for (const candidate of candidateRoots) {
      if (!compact.startsWith(candidate)) continue;

      const root = ALL_ROOT_NOTES.find(
        (note) => note.toLowerCase() === candidate,
      );
      if (!root) continue;

      return {
        root,
        rest: compact.slice(candidate.length),
      };
    }

    return null;
  };

  const normalizeSearchQuality = (query: string) => {
    const compact = query.toLowerCase().replace(/\s+/g, "");
    if (!compact) return "";

    const aliasMap: Record<string, string> = {
      m: "minor",
      min: "minor",
      minor: "minor",
      major: "major",
      maj: "major",
      ionian: "major",
      aeolian: "minor",
      naturalminor: "minor",
      harmonicminor: "minor",
      melodicminor: "minor",
      pentatonicminor: "minor",
      minor7: "min7",
      m7: "min7",
      major7: "maj7",
      maj7: "maj7",
      dom: "7",
      dominant: "7",
      seven: "7",
      "7": "7",
    };

    return aliasMap[compact] ?? compact;
  };

  const searchResults = React.useMemo<GlobalSearchResult[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const parsed = parseRootQuery(q);
    const strippedChordQuery = normalizeSearchQuality(
      (parsed?.rest ?? q).replace(/\bchords?\b/g, "").trim(),
    );

    const tabCatalog: GlobalSearchResult[] = [
      {
        id: "tab-dashboard",
        label: "Dashboard",
        subtitle: "Metronome, drills, session",
        tab: "dashboard",
        kind: "tab",
      },
      {
        id: "tab-scales",
        label: "Scales",
        subtitle: "Scale explorer and playback",
        tab: "scales",
        kind: "tab",
      },
      {
        id: "tab-chords",
        label: "Chords",
        subtitle: "Chord explorer and notation",
        tab: "chords",
        kind: "tab",
      },
      {
        id: "tab-builder",
        label: "Builder",
        subtitle: "Progression and arrangement builder",
        tab: "builder",
        kind: "tab",
      },
      {
        id: "tab-routine",
        label: "Routine",
        subtitle: "Plan and track your practice routine",
        tab: "routine",
        kind: "tab",
      },
      // Hidden until further improvement
      // {
      //   id: "tab-exercises",
      //   label: "Exercises",
      //   subtitle: "Technique and theory drills",
      //   tab: "exercises",
      //   kind: "tab",
      // },
      {
        id: "tab-tools",
        label: "Tools",
        subtitle: "Timer, metronome, circle, tuner, ear trainer",
        tab: "tools",
        kind: "tab",
      },
      {
        id: "tab-stats",
        label: "Stats",
        subtitle: "Practice analytics",
        tab: "stats",
        kind: "tab",
      },
    ];

    const tabResults: GlobalSearchResult[] = tabCatalog.filter((r) =>
      `${r.label} ${r.subtitle}`.toLowerCase().includes(q),
    );

    const scaleResults: GlobalSearchResult[] = searchBaseScales(q, 8)
      .filter((s) => s.score >= 10)
      .map((s) => ({
        id: `scale-${s.root}-${s.scaleId}`,
        label: `${s.root} ${s.name}`,
        subtitle: `${s.category} • ${SCALES_DATABASE.find((d) => d.id === s.scaleId)?.formula ?? ""}`,
        tab: "scales" as const,
        kind: "scale" as const,
        payload: { scaleId: s.scaleId, root: s.root },
      }));

    const chordResults: GlobalSearchResult[] = searchChords(q, 8)
      .filter((c) => c.score >= 10)
      .map((c) => ({
        id: `chord-${c.root}-${c.type}`,
        label: `${c.root}${c.symbol || ""}`,
        subtitle: `${c.name} • ${CHORD_TYPES_CATALOG.find((t) => t.type === c.type)?.formula ?? ""}`,
        tab: "chords" as const,
        kind: "chord" as const,
        payload: { chordType: c.type, root: c.root },
      }));

    const customChordResults: GlobalSearchResult[] = getCustomChords()
      .filter((chord) => {
        const chordName = chord.pianoVoicing?.name || chord.voicing.name;
        const haystack =
          `${chord.root} ${chordName} ${chord.chordType}`.toLowerCase();
        return parsed?.root
          ? chord.root === parsed.root &&
              haystack.includes(strippedChordQuery || chord.root.toLowerCase())
          : haystack.includes(q);
      })
      .slice(0, 8)
      .map((chord) => {
        const chordName = chord.pianoVoicing?.name || chord.voicing.name;
        return {
          id: `custom-chord-${chord.id}`,
          label: `${chord.root} ${chordName}`,
          subtitle: chord.pianoVoicing
            ? "Saved piano chord"
            : "Saved guitar chord",
          tab: "chords",
          kind: "chord",
          payload: {
            chordType: chord.chordType,
            root: chord.root,
            customChordId: chord.id,
          },
        };
      });

    return [
      ...tabResults,
      ...scaleResults,
      ...customChordResults,
      ...chordResults,
    ].slice(0, 12);
  }, [searchQuery]);

  const handleSelectSearchResult = (result: GlobalSearchResult) => {
    if (
      result.kind === "scale" &&
      result.payload?.scaleId &&
      result.payload?.root
    ) {
      handleScaleRouteChange(
        result.payload.root as NoteName,
        result.payload.scaleId,
        null,
        route?.scaleTarget?.instrumentView ?? settings.defaultInstrument,
        route?.scaleTarget?.pianoFocusRange ?? "octave4",
      );
    } else {
      setActiveTab(result.tab);
    }
    if (
      result.kind === "chord" &&
      result.payload?.chordType &&
      result.payload?.root
    ) {
      setPendingChordSearch({
        chordType: result.payload.chordType,
        root: result.payload.root as NoteName,
        customChordId: result.payload.customChordId,
      });
    }
    if (result.kind === "exercise" && result.payload?.exerciseId) {
      setPendingExerciseSearch(result.payload.exerciseId);
    }

    setSearchQuery("");
  };

  const skeletonBlock = (className: string) => (
    <div className={`rounded-md bg-on-surface/10 ${className}`} />
  );
  const skeletonPanel = (className: string) => (
    <div className={`space-y-3 ${className}`}>
      {skeletonBlock("h-3 w-1/3")}
      {skeletonBlock("h-3 w-2/3")}
      {skeletonBlock("h-16 w-full")}
    </div>
  );
  const skeletonToolbar = (
    <div className="flex flex-wrap items-center gap-3">
      {skeletonBlock("h-9 w-28 rounded-lg")}
      {skeletonBlock("h-9 w-24 rounded-lg")}
      {skeletonBlock("h-9 w-20 rounded-lg")}
    </div>
  );
  const skeletonTitle = skeletonBlock("h-7 w-40 sm:w-56");
  const pageSkeletons: Record<ActiveTab, React.ReactNode> = {
    dashboard: (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          {skeletonTitle}
          {skeletonToolbar}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {skeletonPanel("h-52")}
          {skeletonPanel("h-52")}
          {skeletonPanel("h-52")}
          {skeletonPanel("h-64 md:col-span-2")}
          {skeletonPanel("h-64")}
        </div>
      </div>
    ),
    scales: (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {skeletonTitle}
          {skeletonToolbar}
        </div>
        {skeletonPanel("h-48")}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {skeletonPanel("h-72")}
          {skeletonPanel("h-72")}
        </div>
      </div>
    ),
    chords: (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {skeletonTitle}
          {skeletonToolbar}
        </div>
        {skeletonBlock("h-11 w-full rounded-lg")}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
          {skeletonPanel("h-64")}
          <div className="space-y-4">
            {skeletonPanel("h-56")}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {skeletonPanel("h-48")}
              {skeletonPanel("h-48")}
            </div>
          </div>
        </div>
      </div>
    ),
    builder: (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {skeletonTitle}
          {skeletonToolbar}
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
          {skeletonPanel("min-h-[26rem]")}
          {skeletonPanel("min-h-[26rem]")}
        </div>
      </div>
    ),
    exercises: (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {skeletonTitle}
          {skeletonToolbar}
        </div>
        {skeletonBlock("h-10 w-full rounded-lg")}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.2fr)]">
          {skeletonPanel("h-[30rem]")}
          {skeletonPanel("h-[30rem]")}
        </div>
      </div>
    ),
    routine: (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {skeletonTitle}
          {skeletonToolbar}
        </div>
        {skeletonPanel("h-24")}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          {Array.from({ length: 7 }, (_, index) => (
            <React.Fragment key={index}>{skeletonPanel("h-28")}</React.Fragment>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {skeletonPanel("h-80")}
          {skeletonPanel("h-80")}
        </div>
      </div>
    ),
    tools: (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {skeletonTitle}
          {skeletonToolbar}
        </div>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 5 }, (_, index) => (
            <React.Fragment key={index}>
              {skeletonBlock("h-9 w-24 rounded-lg")}
            </React.Fragment>
          ))}
        </div>
        {skeletonPanel("min-h-[32rem]")}
      </div>
    ),
    stats: (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {skeletonTitle}
          {skeletonToolbar}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <React.Fragment key={index}>{skeletonPanel("h-28")}</React.Fragment>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {skeletonPanel("h-72")}
          {skeletonPanel("h-72")}
          {skeletonPanel("h-80 lg:col-span-2")}
        </div>
        {skeletonPanel("h-64")}
      </div>
    ),
    updates: (
      <div className="space-y-5">
        {skeletonTitle}
        {skeletonPanel("h-64")}
      </div>
    ),
  };
  const pageFallback = (
    <div aria-busy="true" className="min-h-[40vh]">
      <span className="sr-only">Loading workspace…</span>
      <div aria-hidden="true" className="animate-pulse">
        {pageSkeletons[activeTab]}
      </div>
    </div>
  );

  if (!route) {
    return <NotFoundPage />;
  }

  if (route.accountFlow) {
    return (
      <SettingsContext.Provider value={settings}>
        <AccountAuthPage
          flow={route.accountFlow}
          onFlowChange={navigateAccountFlow}
          onBackToStudio={returnToStudio}
        />
      </SettingsContext.Provider>
    );
  }

  return (
    <SettingsContext.Provider value={settings}>
      <div className="min-h-screen bg-background text-on-background flex flex-col antialiased selection:bg-primary/30 selection:text-on-surface">
        {/* Navigation Layout */}
        <Navigation
          theme={settings.theme}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={() => {
            setIsSidebarCollapsed((collapsed) => {
              const nextCollapsed = !collapsed;
              appStorage.setItem(
                "Mousi9ti_sidebar_collapsed",
                String(nextCollapsed),
              );
              return nextCollapsed;
            });
          }}
          onOpenSettings={(tab) => {
            setSettingsStartTab(tab ?? "general");
            setIsSettingsOpen(true);
          }}
          onOpenAccountPage={() => navigateAccountFlow("signIn")}
          streakDays={streak.currentStreak}
          graceActive={streak.graceDaysUsed > 0}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchResults={searchResults}
          onSelectSearchResult={handleSelectSearchResult}
        />

        {/* Main Content Area */}
        <main
          aria-label="Mousi9ti music practice workspace"
          className={`flex-1 ${isSidebarCollapsed ? "lg:pl-20" : "lg:pl-72"} pt-4 pb-20 lg:pb-0 px-4 lg:px-8 max-w-[1600px] w-full mx-auto transition-[padding] duration-200`}
        >
          {activeTab !== "updates" && (
            <div className="sr-only">
              <h1>{route?.h1 ?? "Page Not Found"}</h1>
              <p>
                {route?.description ?? "The requested page could not be found."}
              </p>
            </div>
          )}
          <Suspense fallback={pageFallback}>
            {activeTab === "dashboard" && (
              <DashboardPage
                metronomeBpm={metronomeBpm}
                onBpmChange={setMetronomeBpm}
                streak={streak}
                activeSessionDuration={activeSessionDuration}
                isSessionActive={isSessionActive}
                onToggleSession={handleToggleSession}
                onPauseSession={handlePauseSession}
                onResumeSession={handleResumeSession}
                onEndSession={handleEndSession}
                onLogBpm={handleLogBpm}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                timer={timer}
                metronomeIsPlaying={metronomeIsPlaying}
                onMetronomePlayingChange={setMetronomeIsPlaying}
                metronomeBarCycleMode={metronomeBarCycleMode}
                onBarCycleModeChange={setMetronomeBarCycleMode}
                onOpenRoutine={() => setActiveTab("routine")}
                onDismissTour={() => {
                  window.dispatchEvent(new Event("mousi9ti-task-setup-start"));
                }}
                onFinishDailyTasksOnboarding={(instrument) => {
                  setQuickStartInstrument(instrument ?? "none");
                  setActiveTab("routine");
                  window.dispatchEvent(new Event("mousi9ti-task-setup-ready"));
                }}
                onQuickStartTasks={quickStartTasks}
                practiceTasks={scopedPracticeTasks}
                activeTaskId={
                  scopedPracticeTasks.some((task) => task.id === activeTaskId)
                    ? activeTaskId
                    : null
                }
                timerPreferences={timerPreferences}
                onStartDailyTasks={startDailyTasks}
                isDailyRoutineActive={isDailyRoutineActive}
                onPauseDailyTasks={handlePauseDailyTasks}
                onResumeDailyTasks={handleResumeDailyTasks}
                onMakeTaskActive={makeTaskActive}
                onTogglePracticeTask={togglePracticeTask}
                onPracticeTasksChange={updateScopedPracticeTasks}
                onDeletePracticeTask={deletePracticeTask}
                onSetTaskManualDuration={setTaskManualDuration}
                onUpdateTimerPreferences={updateTimerPreferences}
                onTaskTimerStarted={(taskId) => {
                  const task = scopedPracticeTasks.find(
                    (item) => item.id === taskId,
                  );
                  if (!task || !canPracticeInstrument(activeInstrument)) {
                    timer.reset();
                    return;
                  }
                  timerInstrumentRef.current = activeInstrument;
                  timedTaskIdRef.current = taskId;
                }}
              />
            )}

            {activeTab === "scales" && (
              <ScalesPage
                initialScaleTarget={route.scaleTarget}
                onScaleRouteChange={handleScaleRouteChange}
                settings={settings}
              />
            )}

            {activeTab === "chords" && (
              <ChordsPage
                initialChordTarget={route.chordTarget ?? pendingChordSearch}
                onInitialChordHandled={() => setPendingChordSearch(null)}
                onChordRouteChange={handleChordRouteChange}
                onOpenCustomChord={() => {
                  handleToolRouteChange("custom-chord");
                }}
                settings={settings}
              />
            )}

            {activeTab === "builder" && <BuilderPage settings={settings} />}

            {activeTab === "exercises" && (
              <ExercisesPage
                onStartExercisePractice={handleStartExercisePractice}
                initialExerciseId={pendingExerciseSearch}
                onInitialExerciseHandled={() => setPendingExerciseSearch(null)}
              />
            )}

            {activeTab === "routine" && (
              <RoutinePage
                timer={timer}
                streak={streak}
                practiceTasks={practiceTasks}
                onPracticeTasksChange={setPracticeTasks}
                quickStartInstrument={quickStartInstrument}
                onQuickStartSetupHandled={() => setQuickStartInstrument(null)}
                activeSessionDuration={activeSessionDuration}
                isSessionActive={isSessionActive}
                onToggleSession={handleToggleSession}
                onEndSession={handleEndSession}
                timerPreferences={timerPreferences}
                onUpdateTimerPreferences={updateTimerPreferences}
                onQuickStartTasks={quickStartTasks}
              />
            )}

            {activeTab === "tools" && (
              <ToolsPage
                metronomeBpm={metronomeBpm}
                onBpmChange={setMetronomeBpm}
                onLogBpm={handleLogBpm}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                timer={timer}
                metronomeIsPlaying={metronomeIsPlaying}
                onMetronomePlayingChange={setMetronomeIsPlaying}
                metronomeBarCycleMode={metronomeBarCycleMode}
                onBarCycleModeChange={setMetronomeBarCycleMode}
                initialTool={toolsInitialTool}
                onInitialToolHandled={() => setToolsInitialTool(null)}
                onToolRouteChange={handleToolRouteChange}
              />
            )}

            {activeTab === "stats" && (
              <StatsPage sessions={sessions} streak={streak} />
            )}

            {activeTab === "updates" && <PatchNotesPage />}
          </Suspense>
        </main>

        {timedTaskAdvanceToast && (
          <div
            key={timedTaskAdvanceToast.taskId}
            role="status"
            aria-live="polite"
            className="fixed bottom-20 right-4 z-[105] flex w-[calc(100vw-2rem)] max-w-lg items-start gap-2.5 overflow-hidden rounded-lg border border-primary/30 bg-primary/10 px-4 pb-4 pt-3 text-xs text-on-surface shadow-lg backdrop-blur-md animate-in fade-in slide-in-from-bottom-1 duration-200 lg:bottom-6 lg:right-6"
          >
            <SkipForward size={15} className="mt-0.5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="font-mono">
                Auto-passing to{" "}
                <span className="break-words font-semibold">
                  {timedTaskAdvanceToast.nextTaskName}
                </span>
                .
              </p>
            </div>
            <button
              type="button"
              onClick={() => finishTimedTask(timedTaskAdvanceToast.taskId)}
              className="flex shrink-0 items-center gap-1 rounded border border-primary/40 px-2 py-1 font-mono text-[11px] font-semibold text-primary transition-colors hover:bg-primary/10"
            >
              <SkipForward size={13} />
              Go now
            </button>
            <div className="absolute inset-x-0 bottom-0 h-1 bg-primary/10">
              <div
                className="h-full origin-left bg-primary"
                style={{
                  animation: `timed-task-advance-drain ${timerPreferences.autoAdvanceDelaySeconds}s linear forwards`,
                }}
              />
            </div>
          </div>
        )}

        {/* Settings Modal */}
        <SettingsModal
          isOpen={isSettingsOpen}
          initialTab={settingsStartTab}
          onClose={() => setIsSettingsOpen(false)}
          canOpenReleaseAnnouncement={
            releaseAnnouncementStatus.canOpen && Boolean(currentRelease)
          }
          onOpenReleaseAnnouncement={openReleaseNotesManually}
          onOpenUpdates={() => {
            setIsSettingsOpen(false);
            setActiveTab("updates");
          }}
          onOpenAuthPage={navigateAccountFlow}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onExportData={handleExportData}
          onImportFullData={handleImportFullData}
          onImportSelectedData={handleImportSelectedData}
          onClearData={handleClearData}
          onClearStatsData={handleClearStatsData}
          onClearSavedChords={handleClearSavedChords}
          onRestartTour={handleRestartTour}
          completionBehavior={timerPreferences.completionBehavior}
          onUpdateCompletionBehavior={(behavior) =>
            updateTimerPreferences({ completionBehavior: behavior })
          }
          autoAdvanceTimedTasks={timerPreferences.autoAdvanceTimedTasks}
          onToggleAutoAdvanceTimedTasks={(enabled) =>
            updateTimerPreferences({ autoAdvanceTimedTasks: enabled })
          }
          autoAdvanceDelaySeconds={timerPreferences.autoAdvanceDelaySeconds}
          onChangeAutoAdvanceDelaySeconds={(seconds) =>
            updateTimerPreferences({ autoAdvanceDelaySeconds: seconds })
          }
          autoConfigureDashboardFromTask={
            timerPreferences.autoConfigureDashboardFromTask
          }
          onToggleAutoConfigureDashboardFromTask={(enabled) =>
            updateTimerPreferences({ autoConfigureDashboardFromTask: enabled })
          }
        />

        {isReleaseNotesModalOpen &&
          currentRelease &&
          !isTourOpen &&
          !isSettingsOpen && (
            <ReleaseNotesModal
              release={currentRelease}
              onClose={dismissReleaseNotesModal}
              onOpenReleaseNotes={openReleaseNotesFromModal}
            />
          )}

        {sessionReview && (
          <SessionReviewModal
            isOpen
            globalDurationSeconds={sessionReview.globalDurationSeconds}
            tasks={sessionReview.tasks}
            attributedSeconds={sessionReview.attributedSeconds}
            onClose={() => setSessionReview(null)}
            onSave={(durations) => {
              const sessionId = sessionReview.pendingSession.id;
              if (committedSessionIdsRef.current.has(sessionId)) return;
              committedSessionIdsRef.current.add(sessionId);
              saveSession(sessionReview.pendingSession);
              saveReviewedTaskDurations(durations);
              setSessions(getSavedSessions());
              setStreak(getSavedStreak());
              setIsDailyRoutineActive(false);
              appStorage.removeItem("Mousi9ti_session_is_active");
              appStorage.removeItem("Mousi9ti_session_start_time");
              appStorage.removeItem("Mousi9ti_session_accumulated");
              appStorage.removeItem("Mousi9ti_session_instrument");
              appStorage.removeItem("Mousi9ti_active_task_id");
              sessionInstrumentRef.current = null;
              setActiveTaskId(null);
              setIsSessionActive(false);
              setActiveSessionDuration(0);
              setCurrentSessionBpms([]);
              setSessionReview(null);
              confetti({
                particleCount: 80,
                spread: 70,
                origin: { y: 0.6 },
              });
            }}
          />
        )}

        <TaskCompletionModal
          isOpen={showTaskCompletionModal}
          onChoose={handleTaskCompletionChoice}
          onClose={() => setShowTaskCompletionModal(false)}
        />

        {/* Onboarding Tour */}
        {isTourOpen && (
          <Suspense fallback={null}>
            <TourOverlay
              onClose={handleCloseTour}
              onTabChange={setActiveTab}
              initialStep={tourStep}
              onStepChange={handleTourStepChange}
            />
          </Suspense>
        )}

        {/* Global Persistent Timer Toast */}
        {activeTab !== "dashboard" && activeTab !== "routine" && (
          <GlobalSessionToast
            activeSessionDuration={activeSessionDuration}
            isSessionActive={isSessionActive}
            onToggleSession={handleToggleSession}
            onPauseSession={handlePauseSession}
            onResumeSession={handleResumeSession}
            onEndSession={handleEndSession}
          />
        )}
        <SoundfontLoadingToast instruments={loadingSoundfontLabels} />
      </div>
    </SettingsContext.Provider>
  );
}

export default App;
