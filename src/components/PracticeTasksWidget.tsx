import { appStorage } from "../lib/localFirstStorage";
import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Activity,
  Music,
  Hash,
  Clock,
  ImageIcon,
  Command,
  Edit2,
  X,
  Check,
  Search,
  Tag,
  Sliders,
  Compass,
  Zap,
  Target,
  Gauge,
  Sparkles,
  CalendarDays,
  ChevronLeft,
  Play,
  Pause,
  Guitar,
  Piano,
  LoaderCircle,
} from "lucide-react";
import { BassIcon } from "./BassIcon";
import { ALL_ROOT_NOTES, GUITAR_TUNINGS } from "../data/musicTheory";
import { CHORD_TYPES_CATALOG } from "../data/chordsData";
import { SCALES_DATABASE } from "../data/musicTheory";
import {
  searchChords,
  searchScales,
  parseChordInput,
  parseScaleInput,
} from "../utils/musicSearch";
import {
  COMMON_PRACTICE_KEYS,
  COMMON_TECHNIQUES,
  COMMON_EXERCISES,
  getTaskTechniqueSuggestions,
  getTaskExerciseSuggestions,
  getMentionSuggestions as getCategorizedMentionSuggestions,
  formatDurationLabel,
  getDurationSuggestions,
  MAX_TIMER_DURATION_MINUTES,
  parseDurationMinutes,
} from "../utils/taskMentions";
import {
  AppSettings,
  PracticeTask,
  PracticeInstrument,
  TaskCompletionBehavior,
  UserTimerPreferences,
} from "../types";
import {
  getTaskDurationSeconds,
  purgeTaskActivities,
  setTaskCompletion,
} from "../lib/storage";
import { useSettingsContext } from "../contexts/SettingsContext";
import { TaskDeleteDialog } from "./TaskDeleteDialog";
import {
  deleteTaskFromSchedule,
  getTaskDateKey,
  withTaskCreationDate,
} from "../lib/taskDates";
import { ToggleSwitchIndicator } from "./ToggleSwitch";
import {
  CUSTOM_TASK_TAGS_CHANGED_EVENT,
  getSavedCustomTagEntries,
  getSavedCustomTags,
  rememberCustomTags,
} from "../lib/customTaskTags";

export type { PracticeTask } from "../types";

const MENTION_REGEX =
  /(@(custom|tuning|key|technique|bpm|exercise|metronome|scale|chord|timer|time|random)(?:\(([^)]*)\))?)/gi;
const TASK_ONBOARDING_VIDEO_PATHS = {
  dark: [
    "/videos/tasks/dark/Step 1.webm",
    "/videos/tasks/dark/step 2.webm",
    "/videos/tasks/dark/step 3.webm",
    "/videos/tasks/dark/step 4.webm",
    "/videos/tasks/dark/step 5.webm",
    "/videos/tasks/dark/step 6.webm",
    "/videos/tasks/dark/step 7.webm",
  ],
  light: [
    "/videos/tasks/light/step 1 light.webm",
    "/videos/tasks/light/step 2 light.webm",
    "/videos/tasks/light/step 3 light.webm",
    "/videos/tasks/light/step 4 light.webm",
    "/videos/tasks/light/step 5 light.webm",
    "/videos/tasks/light/step 6 light.webm",
    "/videos/tasks/light/step 7 light.webm",
  ],
} as const;
const TASK_TAG_COLOR_CLASSES: Record<string, string> = {
  scale:
    "bg-primary/15 text-primary border border-primary/30 hover:bg-primary/20",
  chord:
    "bg-violet-500/20 text-violet-300 border border-violet-500/40 hover:bg-violet-500/25",
  timer:
    "bg-orange-500/20 text-orange-300 border border-orange-500/40 hover:bg-orange-500/25",
  time: "bg-orange-500/20 text-orange-300 border border-orange-500/40 hover:bg-orange-500/25",
  custom:
    "bg-teal-500/20 text-teal-300 border border-teal-500/40 hover:bg-teal-500/25",
  tuning:
    "bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/25",
  key: "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/25",
  technique:
    "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25",
  bpm: "bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/25",
  exercise:
    "bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 hover:bg-indigo-500/25",
  metronome:
    "bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/25",
  random:
    "bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/25",
};
const BPM_PRESETS = [
  "60",
  "80",
  "100",
  "120",
  "130",
  "140",
  "160",
  "180",
  "200",
];
const TIME_SIGNATURES = [
  "2/4",
  "3/4",
  "4/4",
  "5/4",
  "6/8",
  "7/8",
  "9/8",
  "12/8",
];

// Configuration parsing for rendering
const parseParams = (tool: string, params: string) => {
  const parts = params ? params.split(",").map((p) => p.trim()) : [];
  if (tool === "metronome") {
    const rawBpm = parts[0] ? parts[0].replace(/bpm/gi, "").trim() : "";
    const parsedBpm = parseInt(rawBpm, 10);
    return {
      bpm: !isNaN(parsedBpm) && parsedBpm > 0 ? parsedBpm : 120,
      signature: parts[1] || "4/4",
    };
  } else if (tool === "scale") {
    const parsed = parseScaleInput(params);
    return {
      root: parsed.root,
      type: parsed.scaleId,
      label: parsed.label,
      position: parsed.position,
      boxKey: parsed.boxKey,
    };
  } else if (tool === "chord") {
    const parsed = parseChordInput(params);
    return { root: parsed.root, type: parsed.type, label: parsed.label };
  } else if (tool === "timer" || tool === "time") {
    return {
      minutes: Math.min(
        parseDurationMinutes(params) ?? 5,
        MAX_TIMER_DURATION_MINUTES,
      ),
    };
  } else if (tool === "custom") {
    return { text: params?.trim() || "Custom" };
  } else if (tool === "tuning") {
    return { tuning: params?.trim() || "E Standard" };
  } else if (tool === "key") {
    return { key: params?.trim() || "C Major" };
  } else if (tool === "technique") {
    return { technique: params?.trim() || "Alternate Picking" };
  } else if (tool === "bpm") {
    const rawBpm = (parts[0] || "").replace(/bpm/gi, "").trim();
    const parsedBpm = parseInt(rawBpm, 10);
    return {
      bpm: !isNaN(parsedBpm) && parsedBpm > 0 ? parsedBpm : 120,
      signature: parts[1] || "4/4",
    };
  } else if (tool === "exercise") {
    return { exercise: params?.trim() || "Spider Drill" };
  } else if (tool === "random") {
    const values = parts.map((value) => value.toLowerCase());
    const hasInterval = [
      "1s",
      "2s",
      "5s",
      "10s",
      "15s",
      "20s",
      "30s",
      "60s",
    ].includes(values[1]);
    return {
      accidentalMode: ["both", "sharps", "flats", "naturals"].includes(
        values[0],
      )
        ? values[0]
        : "both",
      autoAdvance: hasInterval,
      interval: ["1s", "2s", "5s", "10s", "15s", "20s", "30s", "60s"].includes(
        values[1],
      )
        ? values[1]
        : "5s",
    };
  }
  return {};
};

interface ActiveDropdown {
  taskId: string;
  matchIndex: number;
  tool: string;
  params: string;
  triggerEl?: HTMLElement;
  rect: DOMRect;
}

interface MentionContext {
  type: "tool" | "param";
  query: string;
  startIndex: number;
  tool?: string;
  paramIndex?: number;
}

const getMentionContext = (
  text: string,
  cursor: number,
): MentionContext | null => {
  const textBefore = text.slice(0, cursor);
  const atIndex = textBefore.lastIndexOf("@");
  if (atIndex === -1) return null;

  const textSinceAt = textBefore.slice(atIndex);
  if (textSinceAt.includes(" ") && !textSinceAt.includes("(")) return null;
  if (textSinceAt.includes(")")) return null;

  if (!textSinceAt.includes("(")) {
    return {
      type: "tool",
      query: textSinceAt.slice(1).toLowerCase(),
      startIndex: atIndex,
    };
  }

  const toolMatch = textSinceAt.match(/^@([a-zA-Z]+)\(/);
  if (!toolMatch) return null;

  const tool = toolMatch[1].toLowerCase();
  const paramsString = textSinceAt.slice(toolMatch[0].length);

  // Single-param search and custom free-text tools
  if (
    [
      "scale",
      "chord",
      "custom",
      "tuning",
      "key",
      "technique",
      "bpm",
      "exercise",
    ].includes(tool)
  ) {
    return {
      type: "param",
      tool,
      paramIndex: 0,
      query: paramsString.trim(),
      startIndex: atIndex,
    };
  }

  const params = paramsString.split(",");
  const paramIndex = params.length - 1;
  const query = params[paramIndex].trim().toLowerCase();

  return { type: "param", tool, paramIndex, query, startIndex: atIndex };
};

const getMentionSuggestions = (
  ctx: MentionContext | null,
): { label: string; value: string; subLabel?: string }[] => {
  if (!ctx) return [];
  const savedCustomTags = getSavedCustomTagEntries();
  if (ctx.type === "tool") {
    const tools = [
      {
        name: "custom",
        label: "@custom",
        subLabel: "Custom note (type anything)",
      },
      {
        name: "key",
        label: "@key",
        subLabel: "Musical key (A Minor, C Major...)",
      },
      { name: "bpm", label: "@bpm", subLabel: "Target tempo BPM" },
      {
        name: "exercise",
        label: "@exercise",
        subLabel: "Practice drill / routine",
      },
      { name: "scale", label: "@scale", subLabel: "Scale & position" },
      { name: "chord", label: "@chord", subLabel: "Chord voicing" },
      {
        name: "metronome",
        label: "@metronome",
        subLabel: "Metronome BPM & signature",
      },
      { name: "timer", label: "@timer", subLabel: "Practice timer (minutes)" },
      {
        name: "technique",
        label: "@technique",
        subLabel: "Technique (Legato, Picking...)",
      },
      {
        name: "tuning",
        label: "@tuning",
        subLabel: "Guitar tuning (Drop D, DADGAD...)",
      },
      { name: "random", label: "@random", subLabel: "Random note settings" },
    ];
    return tools
      .filter((t) => t.name.startsWith(ctx.query))
      .map((t) => ({ label: t.label, value: t.name, subLabel: t.subLabel }));
  } else if (ctx.type === "param" && ctx.tool) {
    if (ctx.tool === "custom") {
      const generalTags = savedCustomTags
        .filter((tag) => tag.category === "general")
        .map((tag) => tag.name);
      const list: { label: string; value: string; subLabel?: string }[] = [];
      const query = ctx.query.trim();
      if (
        query &&
        !savedCustomTags.some(
          (tag) => tag.name.toLowerCase() === query.toLowerCase(),
        )
      ) {
        list.push({
          label: `"${query}"`,
          value: query,
          subLabel: "New custom tag",
        });
      }
      generalTags
        .filter(
          (tag) => !query || tag.toLowerCase().includes(query.toLowerCase()),
        )
        .forEach((tag) => {
          if (tag.toLowerCase() !== query.toLowerCase()) {
            list.push({
              label: tag,
              value: tag,
              subLabel: "Recent custom tag",
            });
          }
        });
      return list.slice(0, 7);
    } else if (ctx.tool === "tuning") {
      return GUITAR_TUNINGS.filter(
        (t) =>
          !ctx.query ||
          t.name.toLowerCase().includes(ctx.query.toLowerCase()) ||
          t.strings.join(" ").toLowerCase().includes(ctx.query.toLowerCase()),
      )
        .map((t) => ({
          label: t.name,
          value: t.name,
          subLabel: t.strings.join(" "),
        }))
        .slice(0, 7);
    } else if (ctx.tool === "key") {
      return COMMON_PRACTICE_KEYS.filter(
        (k) => !ctx.query || k.toLowerCase().includes(ctx.query.toLowerCase()),
      )
        .map((k) => ({ label: k, value: k, subLabel: "Key" }))
        .slice(0, 7);
    } else if (ctx.tool === "technique") {
      const recommendations = [
        ...savedCustomTags
          .filter((tag) => tag.category === "technique")
          .map((tag) => tag.name),
        ...COMMON_TECHNIQUES,
      ].filter(
        (tag, index, tags) =>
          tags.findIndex(
            (candidate) => candidate.toLowerCase() === tag.toLowerCase(),
          ) === index,
      );
      const list: { label: string; value: string; subLabel?: string }[] = [];
      if (
        ctx.query.trim() &&
        !recommendations.some(
          (tag) => tag.toLowerCase() === ctx.query.toLowerCase(),
        )
      ) {
        list.push({
          label: `"${ctx.query.trim()}"`,
          value: ctx.query.trim(),
          subLabel: "Custom technique",
        });
      }
      recommendations
        .filter(
          (t) =>
            !ctx.query || t.toLowerCase().includes(ctx.query.toLowerCase()),
        )
        .forEach((t) =>
          list.push({ label: t, value: t, subLabel: "Technique" }),
        );
      return list.slice(0, 7);
    } else if (ctx.tool === "bpm") {
      const baseList = [...BPM_PRESETS];
      const numMatch = ctx.query.match(/\d+/);
      if (numMatch) {
        const strVal = parseInt(numMatch[0], 10).toString();
        if (!baseList.includes(strVal)) baseList.unshift(strVal);
      }
      return baseList
        .filter(
          (b) =>
            !ctx.query ||
            b.startsWith(ctx.query) ||
            (numMatch && b === parseInt(numMatch[0], 10).toString()),
        )
        .map((b) => ({ label: `${b} BPM`, value: b, subLabel: "Tempo" }))
        .slice(0, 7);
    } else if (ctx.tool === "exercise") {
      const recommendations = [
        ...savedCustomTags
          .filter((tag) => tag.category === "exercise")
          .map((tag) => tag.name),
        ...COMMON_EXERCISES,
      ].filter(
        (tag, index, tags) =>
          tags.findIndex(
            (candidate) => candidate.toLowerCase() === tag.toLowerCase(),
          ) === index,
      );
      const list: { label: string; value: string; subLabel?: string }[] = [];
      if (
        ctx.query.trim() &&
        !recommendations.some(
          (tag) => tag.toLowerCase() === ctx.query.toLowerCase(),
        )
      ) {
        list.push({
          label: `"${ctx.query.trim()}"`,
          value: ctx.query.trim(),
          subLabel: "Custom drill",
        });
      }
      recommendations
        .filter(
          (e) =>
            !ctx.query || e.toLowerCase().includes(ctx.query.toLowerCase()),
        )
        .forEach((e) =>
          list.push({ label: e, value: e, subLabel: "Exercise" }),
        );
      return list.slice(0, 7);
    } else if (ctx.tool === "scale") {
      const results = searchScales(ctx.query, 6);
      return results.map((s) => ({
        label: s.displayTitle,
        value: s.formattedValue,
        subLabel: s.position ? `Pos ${s.position}` : "Scale",
      }));
    } else if (ctx.tool === "chord") {
      const results = searchChords(ctx.query, 6);
      return results.map((c) => ({
        label: `${c.displayTitle} (${c.shortDisplay})`,
        value: c.formattedValue,
        subLabel: "Chord",
      }));
    } else if (ctx.tool === "metronome") {
      if (ctx.paramIndex === 0) {
        const baseList = [...BPM_PRESETS];
        const numMatch = ctx.query.match(/\d+/);
        if (numMatch) {
          const strVal = parseInt(numMatch[0], 10).toString();
          if (!baseList.includes(strVal)) baseList.unshift(strVal);
        }
        return baseList
          .filter(
            (b) =>
              ctx.query === "" ||
              b.startsWith(ctx.query) ||
              (numMatch && b === parseInt(numMatch[0], 10).toString()),
          )
          .map((b) => ({ label: `${b} BPM`, value: b, subLabel: "Tempo" }));
      }
      if (ctx.paramIndex === 1) {
        const baseList = ["4/4", "3/4", "6/8"];
        const sigMatch = ctx.query.match(/\d+\/\d+/);
        if (sigMatch) {
          if (!baseList.includes(sigMatch[0])) baseList.unshift(sigMatch[0]);
        }
        return baseList
          .filter(
            (s) =>
              ctx.query === "" ||
              s.startsWith(ctx.query) ||
              (sigMatch && s === sigMatch[0]),
          )
          .map((s) => ({
            label: `Signature: ${s}`,
            value: s,
            subLabel: "Time sig",
          }));
      }
    } else if (ctx.tool === "timer" || ctx.tool === "time") {
      if (ctx.paramIndex === 0) {
        return getDurationSuggestions(ctx.query);
      }
    } else if (ctx.tool === "random") {
      if (ctx.paramIndex === 0) {
        return ["both", "sharps", "flats", "naturals"]
          .filter((mode) => !ctx.query || mode.startsWith(ctx.query))
          .map((mode) => ({
            label: mode[0].toUpperCase() + mode.slice(1),
            value: mode,
            subLabel: "Accidental mode",
          }));
      }
      if (ctx.paramIndex === 1) {
        return ["1s", "2s", "5s", "10s", "15s", "20s", "30s", "60s"]
          .filter((interval) => !ctx.query || interval.startsWith(ctx.query))
          .map((interval) => ({
            label: interval,
            value: interval,
            subLabel: "Auto-advance interval",
          }));
      }
      if (ctx.paramIndex === 2) {
        return [];
      }
    }
  }
  return [];
};

const getDashboardMentionSuggestions = (
  ctx: MentionContext | null,
  instrument: AppSettings["taskInstrumentFilter"],
) => {
  if (
    ctx?.type === "param" &&
    ["custom", "exercise", "technique"].includes(ctx.tool || "")
  ) {
    return getCategorizedMentionSuggestions(ctx, instrument);
  }
  return getMentionSuggestions(ctx);
};

const applyMentionSuggestion = (
  currentText: string,
  currentCursor: number,
  ctx: MentionContext,
  val: string,
): { newText: string; newCursor: number } => {
  const beforeAt = currentText.slice(0, ctx.startIndex);

  if (ctx.type === "tool") {
    const afterCursor = currentText.slice(ctx.startIndex);
    let replaceLen = afterCursor.search(/[\s\(]/);
    if (replaceLen === -1) replaceLen = afterCursor.length;

    const newPrefix = beforeAt + "@" + val + "(";
    const newText = newPrefix + afterCursor.slice(replaceLen);
    return { newText, newCursor: newPrefix.length };
  } else if (ctx.type === "param" && ctx.tool) {
    if (
      [
        "scale",
        "chord",
        "custom",
        "tuning",
        "key",
        "technique",
        "bpm",
        "exercise",
      ].includes(ctx.tool)
    ) {
      // Single parameter tools: replace content between '(' and ')' or cursor
      const openParenIndex = currentText.lastIndexOf("(", currentCursor);
      const beforeParen = currentText.slice(0, openParenIndex + 1);
      const afterCursor = currentText.slice(currentCursor);
      let cutIndex = afterCursor.indexOf(")");
      if (cutIndex !== -1) {
        cutIndex = cutIndex + 1;
      } else {
        cutIndex = 0;
      }
      const newPrefix = beforeParen + val + ") ";
      const newText =
        newPrefix + afterCursor.slice(cutIndex).replace(/^\s+/, "");
      return { newText, newCursor: newPrefix.length };
    }

    const beforeParam = currentText.slice(0, currentCursor - ctx.query.length);
    let isLast = false;
    if (ctx.tool === "metronome" && ctx.paramIndex === 1) isLast = true;
    if (ctx.tool === "timer" && ctx.paramIndex === 0) isLast = true;
    if (ctx.tool === "random" && ctx.paramIndex === 1) isLast = true;

    const suffix = isLast ? ") " : ",";

    const afterCursor = currentText.slice(currentCursor);
    const nextParen = afterCursor.indexOf(")");
    const nextComma = afterCursor.indexOf(",");
    let cutIndex = afterCursor.length;

    if (nextComma !== -1 && nextParen !== -1)
      cutIndex = Math.min(nextComma, nextParen);
    else if (nextComma !== -1) cutIndex = nextComma;
    else if (nextParen !== -1) cutIndex = nextParen;

    if (isLast && afterCursor[cutIndex] === ")") cutIndex++;

    const newPrefix = beforeParam + val + suffix;
    const newText = newPrefix + afterCursor.slice(cutIndex).replace(/^\s+/, "");
    return { newText, newCursor: newPrefix.length };
  }

  return { newText: currentText, newCursor: currentCursor };
};

const renderHighlights = (text: string) => {
  const parts = text.split(
    /(@(?:custom|tuning|key|technique|bpm|exercise|metronome|scale|chord|timer|time|random)(?:\([^)]*\)?)?)/gi,
  );
  return parts.map((part, i) => {
    if (
      /^@(?:custom|tuning|key|technique|bpm|exercise|metronome|scale|chord|timer|time|random)/i.test(
        part,
      )
    ) {
      return (
        <span key={i} className="bg-primary/20 text-transparent rounded px-0.5">
          {part}
        </span>
      );
    }
    return (
      <span key={i} className="text-transparent">
        {part}
      </span>
    );
  });
};

export interface InlineTaskRowEditorProps {
  initialText: string;
  onSave: (text: string) => void;
  onCancel: () => void;
}

export const InlineTaskRowEditor: React.FC<InlineTaskRowEditorProps> = ({
  initialText,
  onSave,
  onCancel,
}) => {
  const { taskInstrumentFilter } = useSettingsContext();
  const [text, setText] = useState(initialText);
  const [cursor, setCursor] = useState(initialText.length);
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const [customTags, setCustomTags] = useState(getSavedCustomTags);
  const inputRef = useRef<HTMLInputElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.setSelectionRange(initialText.length, initialText.length);
  }, [initialText]);

  useEffect(() => {
    const refreshTags = () => setCustomTags(getSavedCustomTags());
    window.addEventListener(CUSTOM_TASK_TAGS_CHANGED_EVENT, refreshTags);
    return () =>
      window.removeEventListener(CUSTOM_TASK_TAGS_CHANGED_EVENT, refreshTags);
  }, []);

  useEffect(() => {
    setSuggestionIndex(0);
  }, [text, cursor]);

  const ctx = getMentionContext(text, cursor);
  const suggestions = getDashboardMentionSuggestions(ctx, taskInstrumentFilter);
  const safeSuggestionIndex = Math.max(
    0,
    Math.min(suggestionIndex, suggestions.length - 1),
  );

  const applySuggestion = (val: string) => {
    if (!ctx) return;
    if (ctx.tool === "custom")
      setCustomTags(rememberCustomTags(`@custom(${val})`));
    const { newText, newCursor } = applyMentionSuggestion(
      text,
      cursor,
      ctx,
      val,
    );
    setText(newText);
    setCursor(newCursor);
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(newCursor, newCursor);
      }
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSuggestionIndex((prev) =>
          Math.min(prev + 1, suggestions.length - 1),
        );
        return;
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSuggestionIndex((prev) => Math.max(prev - 1, 0));
        return;
      } else if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        applySuggestion(suggestions[safeSuggestionIndex].value);
        return;
      }
    }

    if (e.key === "Enter") {
      e.preventDefault();
      if (text.trim()) {
        setCustomTags(rememberCustomTags(text));
        onSave(text.trim());
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLInputElement>) => {
    if (backdropRef.current) {
      backdropRef.current.scrollLeft = e.currentTarget.scrollLeft;
    }
  };

  return (
    <div className="flex items-center gap-2 p-1.5 rounded-lg bg-surface-container-high border border-primary/40 shadow-inner relative my-1">
      <div className="relative flex-1 bg-surface-container-lowest border border-outline-variant/60 rounded focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/50 transition-all flex items-center overflow-hidden">
        <div
          ref={backdropRef}
          className="absolute inset-0 px-2.5 py-1.5 font-mono text-xs sm:text-sm whitespace-pre overflow-hidden pointer-events-none text-transparent"
        >
          {renderHighlights(text)}
        </div>
        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setCursor(e.target.selectionStart || 0);
          }}
          onSelect={(e) => setCursor(e.currentTarget.selectionStart || 0)}
          onScroll={handleScroll}
          onKeyUp={(e) => setCursor(e.currentTarget.selectionStart || 0)}
          onMouseUp={(e) => setCursor(e.currentTarget.selectionStart || 0)}
          onKeyDown={handleKeyDown}
          className="w-full bg-transparent px-2.5 py-1.5 font-mono text-xs sm:text-sm text-on-surface outline-none caret-primary relative z-10"
          autoComplete="off"
          spellCheck="false"
        />
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            if (!text.trim()) return;
            setCustomTags(rememberCustomTags(text));
            onSave(text.trim());
          }}
          disabled={!text.trim()}
          className="text-primary hover:bg-primary/20 p-1.5 rounded transition-colors focus:outline-none disabled:opacity-40"
          title="Save changes"
          aria-label="Save changes"
        >
          <Check size={16} />
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-on-surface-variant hover:text-error hover:bg-error/10 p-1.5 rounded transition-colors focus:outline-none"
          title="Cancel"
          aria-label="Cancel editing"
        >
          <X size={16} />
        </button>
      </div>

      {suggestions.length > 0 && (
        <div
          className="absolute top-[calc(100%+4px)] left-0 w-72 max-h-48 overflow-y-auto bg-surface-container-high border border-outline-variant/40 rounded-lg shadow-2xl z-[80] py-1 custom-scrollbar overscroll-contain"
          onWheel={(e) => e.stopPropagation()}
        >
          {suggestions.map((s, i) => (
            <button
              key={i}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                applySuggestion(s.value);
              }}
              className={`w-full text-left px-3 py-1.5 text-xs font-mono flex items-center justify-between gap-2 transition-colors ${i === safeSuggestionIndex ? "bg-surface-container-highest text-primary font-semibold" : "text-on-surface hover:bg-surface-container-highest hover:text-primary"}`}
              ref={(el) => {
                if (el && i === safeSuggestionIndex) {
                  el.scrollIntoView({ block: "nearest" });
                }
              }}
            >
              <div className="flex items-center gap-1.5 truncate">
                <Command
                  size={11}
                  className={
                    i === safeSuggestionIndex
                      ? "opacity-100 text-primary"
                      : "opacity-40"
                  }
                />
                <span className="truncate">{s.label}</span>
              </div>
              {s.subLabel && (
                <span
                  className={`text-[10px] shrink-0 font-normal ${i === safeSuggestionIndex ? "text-primary/80" : "text-on-surface-variant"}`}
                >
                  {s.subLabel}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

interface PracticeTasksWidgetProps {
  startupLayout?: "widget" | "routine";
  onOpenRoutine?: () => void;
  onDismissTour?: () => void;
  onFinishDailyTasksOnboarding?: (
    quickStartInstrument: PracticeInstrument | null,
  ) => void;
  onQuickStartTasks: (
    instrument: PracticeInstrument,
    tasks: PracticeTask[],
  ) => void;
  tasks?: PracticeTask[];
  activeTaskId?: string | null;
  timerStatus?: "idle" | "running" | "paused" | "finished";
  timerPreferences?: UserTimerPreferences;
  onStartDailyTasks?: () => void;
  isDailyRoutineActive?: boolean;
  isSessionActive?: boolean;
  onPauseDailyTasks?: () => void;
  onResumeDailyTasks?: () => void;
  onMakeTaskActive?: (taskId: string | null) => void;
  onToggleTask?: (taskId: string) => void;
  onUpdateTimerPreferences?: (
    preferences: Partial<UserTimerPreferences>,
  ) => void;
  onTasksChange?: (tasks: PracticeTask[]) => void;
  onDeleteTask?: (taskId: string, scope: "day" | "everywhere") => void;
  onSetTaskManualDuration?: (taskId: string, minutes: number) => void;
}

const TaskOnboardingVideo: React.FC<{
  src: string;
  title: string;
  description: string;
}> = ({ src, title, description }) => {
  const [isLoading, setIsLoading] = useState(false);
  const loadingTimeoutRef = useRef<number | null>(null);

  const clearLoadingTimeout = () => {
    if (loadingTimeoutRef.current !== null) {
      window.clearTimeout(loadingTimeoutRef.current);
      loadingTimeoutRef.current = null;
    }
  };

  useEffect(() => clearLoadingTimeout, []);

  const handleWaiting = () => {
    clearLoadingTimeout();
    loadingTimeoutRef.current = window.setTimeout(() => {
      setIsLoading(true);
      loadingTimeoutRef.current = null;
    }, 300);
  };

  const handleReady = () => {
    clearLoadingTimeout();
    setIsLoading(false);
  };

  return (
    <div className="relative">
      <video
        className="block w-full aspect-video rounded-lg object-cover"
        src={src}
        autoPlay
        muted
        loop
        playsInline
        preload="none"
        title={title}
        aria-label={description}
        onWaiting={handleWaiting}
        onCanPlay={handleReady}
        onError={handleReady}
      />
      {isLoading && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg bg-black/20"
        >
          <LoaderCircle
            size={18}
            className="animate-spin text-white"
            aria-hidden="true"
          />
          <span className="sr-only">Loading task video…</span>
        </div>
      )}
    </div>
  );
};

export const getSavedPracticeTasks = (): PracticeTask[] => {
  const saved = appStorage.getItem("mous9iti_tasks");
  if (!saved) return [];

  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    const tasks = parsed.map((task: PracticeTask) =>
      withTaskCreationDate(task),
    );
    appStorage.setItem("mous9iti_tasks", JSON.stringify(tasks));
    return tasks;
  } catch (error) {
    console.error("Failed to parse tasks", error);
    return [];
  }
};

export const PracticeTasksWidget: React.FC<PracticeTasksWidgetProps> = ({
  startupLayout = "widget",
  onOpenRoutine,
  onDismissTour,
  onFinishDailyTasksOnboarding,
  onQuickStartTasks,
  tasks: controlledTasks,
  activeTaskId,
  timerStatus,
  timerPreferences,
  onStartDailyTasks,
  isDailyRoutineActive,
  isSessionActive,
  onPauseDailyTasks,
  onResumeDailyTasks,
  onMakeTaskActive,
  onToggleTask: onToggleControlledTask,
  onUpdateTimerPreferences,
  onTasksChange,
  onDeleteTask,
  onSetTaskManualDuration,
}) => {
  const settings = useSettingsContext();
  const [localTasks, setLocalTasks] = useState<PracticeTask[]>(
    getSavedPracticeTasks,
  );
  const tasks = controlledTasks ?? localTasks;
  const setTasks = (
    next: PracticeTask[] | ((current: PracticeTask[]) => PracticeTask[]),
  ) => {
    const updated = typeof next === "function" ? next(tasks) : next;
    if (controlledTasks) onTasksChange?.(updated);
    else setLocalTasks(updated);
  };
  const [newTaskText, setNewTaskText] = useState("");
  const [cursor, setCursor] = useState(0);
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const [customTags, setCustomTags] = useState(getSavedCustomTags);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [pendingDeleteTask, setPendingDeleteTask] =
    useState<PracticeTask | null>(null);
  const [activeDropdown, setActiveDropdown] = useState<ActiveDropdown | null>(
    null,
  );
  const [onboardingStep, setOnboardingStep] = useState<number | null>(null);
  const [onboardingCompletionBehavior, setOnboardingCompletionBehavior] =
    useState<TaskCompletionBehavior>("ask");
  const [onboardingAutoTaskSetup, setOnboardingAutoTaskSetup] = useState(false);
  const [onboardingAutoAdvanceTimedTasks, setOnboardingAutoAdvanceTimedTasks] =
    useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!controlledTasks)
      appStorage.setItem("mous9iti_tasks", JSON.stringify(tasks));
  }, [tasks]);

  useEffect(() => {
    const refreshTags = () => setCustomTags(getSavedCustomTags());
    window.addEventListener(CUSTOM_TASK_TAGS_CHANGED_EVENT, refreshTags);
    return () =>
      window.removeEventListener(CUSTOM_TASK_TAGS_CHANGED_EVENT, refreshTags);
  }, []);

  useEffect(() => {
    setSuggestionIndex(0);
  }, [newTaskText, cursor]);

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim()) return;
    setCustomTags(rememberCustomTags(newTaskText));
    const createdAt = Date.now();
    setTasks([
      ...tasks,
      {
        id: createdAt.toString(),
        createdAt,
        text: newTaskText.trim(),
        completed: false,
      },
    ]);
    setNewTaskText("");
    setCursor(0);
  };

  const toggleTask = (id: string) => {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    if (onToggleControlledTask) {
      onToggleControlledTask(id);
      return;
    }
    const nextCompleted = !task.completed;
    setTaskCompletion(task, nextCompleted);
    setTasks(
      tasks.map((t) => (t.id === id ? { ...t, completed: nextCompleted } : t)),
    );
  };
  const deleteTask = (scope: "day" | "everywhere") => {
    if (!pendingDeleteTask) return;
    const id = pendingDeleteTask.id;
    if (editingTaskId === id) setEditingTaskId(null);
    purgeTaskActivities(id);
    if (onDeleteTask) onDeleteTask(id, scope);
    else setTasks(tasks.filter((task) => task.id !== id));
    setPendingDeleteTask(null);
  };

  const startEditTask = (id: string) => {
    setActiveDropdown(null);
    setEditingTaskId(id);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewTaskText(e.target.value);
    setCursor(e.target.selectionStart || 0);
  };

  const handleInputSelect = (e: React.SyntheticEvent<HTMLInputElement>) => {
    setCursor(e.currentTarget.selectionStart || 0);
  };

  const handleScroll = (e: React.UIEvent<HTMLInputElement>) => {
    if (backdropRef.current) {
      backdropRef.current.scrollLeft = e.currentTarget.scrollLeft;
    }
  };

  const ctx = getMentionContext(newTaskText, cursor);
  const suggestions = getDashboardMentionSuggestions(
    ctx,
    settings.taskInstrumentFilter,
  );
  const safeSuggestionIndex = Math.max(
    0,
    Math.min(suggestionIndex, suggestions.length - 1),
  );

  const applySuggestion = (val: string) => {
    if (!ctx) return;
    if (ctx.tool === "custom")
      setCustomTags(rememberCustomTags(`@custom(${val})`));
    const { newText, newCursor } = applyMentionSuggestion(
      newTaskText,
      cursor,
      ctx,
      val,
    );
    setNewTaskText(newText);
    setCursor(newCursor);
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(newCursor, newCursor);
      }
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSuggestionIndex((prev) =>
          Math.min(prev + 1, suggestions.length - 1),
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSuggestionIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        applySuggestion(suggestions[safeSuggestionIndex].value);
      }
    }
  };

  const renderTaskText = (task: PracticeTask) => {
    const parts = [];
    let lastIndex = 0;
    let match;
    MENTION_REGEX.lastIndex = 0;

    while ((match = MENTION_REGEX.exec(task.text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(
          <span key={`text-${lastIndex}`}>
            {task.text.slice(lastIndex, match.index)}
          </span>,
        );
      }

      const tool = match[2].toLowerCase();
      const params = match[3] || "";
      const currentMatchIndex = match.index;

      let Icon = Activity;
      const badgeClass = settings.taskTagsColored
        ? TASK_TAG_COLOR_CLASSES[tool] || TASK_TAG_COLOR_CLASSES.custom
        : "border border-outline-variant/40 bg-surface-container-high text-on-surface-variant";

      if (tool === "scale") {
        Icon = Music;
      } else if (tool === "chord") {
        Icon = Hash;
      } else if (tool === "timer" || tool === "time") {
        Icon = Clock;
      } else if (tool === "custom") {
        Icon = Tag;
      } else if (tool === "tuning") {
        Icon = Sliders;
      } else if (tool === "key") {
        Icon = Compass;
      } else if (tool === "technique") {
        Icon = Zap;
      } else if (tool === "bpm") {
        Icon = Gauge;
      } else if (tool === "exercise") {
        Icon = Target;
      }

      let label = tool;
      const p = parseParams(tool, params);
      if (tool === "metronome") label = `${p.bpm} BPM · ${p.signature}`;
      else if (tool === "scale") label = p.label || `${p.root} ${p.type}`;
      else if (tool === "chord") label = p.label || `${p.root} ${p.type}`;
      else if (tool === "timer" || tool === "time") {
        label = formatDurationLabel(p.minutes);
      } else if (tool === "custom") label = p.text || "Custom";
      else if (tool === "tuning") label = p.tuning || "Tuning";
      else if (tool === "key") label = p.key || "Key";
      else if (tool === "technique") label = p.technique || "Technique";
      else if (tool === "bpm") label = `${p.bpm} BPM · ${p.signature}`;
      else if (tool === "exercise") label = p.exercise || "Exercise";
      else if (tool === "random") {
        const modeLabels: Record<string, string> = {
          both: "all notes",
          sharps: "sharp notes",
          flats: "flat notes",
          naturals: "natural notes",
        };
        label = `random (${modeLabels[p.accidentalMode] || "all notes"})${p.autoAdvance ? ` · auto advance for ${p.interval}` : ""}`;
      }

      parts.push(
        <button
          key={`mention-${currentMatchIndex}`}
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setActiveDropdown({
              taskId: task.id,
              matchIndex: currentMatchIndex,
              tool,
              params,
              triggerEl: e.currentTarget,
              rect: e.currentTarget.getBoundingClientRect(),
            });
          }}
          className={`inline-flex max-w-full min-w-0 items-center gap-1 whitespace-normal break-words px-1.5 py-0.5 mx-0.5 rounded text-[11px] font-mono font-bold align-middle shadow-sm cursor-pointer transition-colors ${badgeClass} ${settings.taskTagsColored ? `task-tag-badge--${tool}` : ""} ${task.completed ? "line-through" : ""}`}
        >
          <Icon size={12} className="shrink-0" />
          <span className="min-w-0 break-words">{label}</span>
        </button>,
      );

      lastIndex = MENTION_REGEX.lastIndex;
    }

    if (lastIndex < task.text.length) {
      parts.push(
        <span key={`text-${lastIndex}`}>{task.text.slice(lastIndex)}</span>,
      );
    }

    return parts;
  };

  const updateMention = (newParams: string, closeDropdown: boolean = false) => {
    if (!activeDropdown) return;
    setTasks(
      tasks.map((t) => {
        if (t.id !== activeDropdown.taskId) return t;
        MENTION_REGEX.lastIndex = 0;
        let m;
        let newText = t.text;
        while ((m = MENTION_REGEX.exec(t.text)) !== null) {
          if (m.index === activeDropdown.matchIndex) {
            const before = t.text.slice(0, m.index);
            const after = t.text.slice(m.index + m[0].length);
            newText = before + `@${activeDropdown.tool}(${newParams})` + after;
            break;
          }
        }
        return { ...t, text: newText };
      }),
    );
    if (closeDropdown) {
      setActiveDropdown(null);
    } else {
      setActiveDropdown((prev) =>
        prev ? { ...prev, params: newParams } : null,
      );
    }
  };

  const completedCount = tasks.filter((t) => t.completed).length;
  const progress =
    tasks.length === 0 ? 0 : Math.round((completedCount / tasks.length) * 100);

  const finishOnboarding = (
    quickStartInstrument: PracticeInstrument | null = null,
    notifyParentOnFinish = true,
  ) => {
    onUpdateTimerPreferences?.({
      completionBehavior: onboardingCompletionBehavior,
      autoAdvanceTimedTasks: onboardingAutoAdvanceTimedTasks,
      autoConfigureDashboardFromTask: onboardingAutoTaskSetup,
      hasSeenDailyTasksOnboarding: true,
      hasSeenAutoConfigOnboarding: true,
      hasSeenTaskTimerOnboarding: true,
    });
    setOnboardingStep(null);
    if (notifyParentOnFinish) {
      onFinishDailyTasksOnboarding?.(quickStartInstrument);
    }
  };

  if (tasks.length === 0 && !timerPreferences?.hasSeenDailyTasksOnboarding) {
    const steps: {
      title: string;
      description: string;
      icon: React.ReactNode;
      gifPlaceholder: string;
      trackingDetails?: string[];
      control?:
        | "completion"
        | "automatic-setup"
        | "auto-advance"
        | "quick-start";
    }[] = [
      {
        title: "Your daily tasks",
        description:
          "A daily task is one practice goal for today, such as working on a scale or learning a chord change. You can add, edit or remove goals whenever your plans change.",
        icon: <Target size={20} />,
        gifPlaceholder: "Adding and organizing daily tasks",
      },
      {
        title: "Set task time limits",
        description:
          "Tasks have no time limit by default. You can add or edit a task's limit at any time, the change takes effect from the selected date, while earlier dates stay unchanged.",
        icon: <Clock size={20} />,
        gifPlaceholder: "Setting or editing a task time limit",
      },
      {
        title: "Track your time",
        description:
          "Start your day by pressing Start on your task list. Your practice session begins automatically by default, and your time is recorded as you work.",
        icon: <Clock size={20} />,
        gifPlaceholder: "Starting a task session and tracking time",
        trackingDetails: [
          "Your active task records its practice time.",
          "Switch your active task when you move to another exercise, and time follows your focus.",
          "Task time is recorded while your session runs.",
        ],
      },
      {
        title: "Automatic and manual time",
        description:
          "Automatic tracking gives you a useful record without stopping to take notes. You can also edit a task's recorded duration manually whenever you need to correct it or add time.",
        icon: <Sliders size={20} />,
        gifPlaceholder: "Automatic tracking and manual time adjustments",
      },
      {
        title: "Choose what happens at the end",
        description:
          "After you complete the last task, the Practice Tracker can stop, keep running, or ask what you want to do. Choose the behavior that feels right, you can change it later in Settings.",
        icon: <CheckCircle2 size={20} />,
        gifPlaceholder: "Choosing what happens after the last task",
        control: "completion",
      },
      {
        title: "Automatic Task Setup",
        description:
          "When this is on, details in your active task, such as a scale, tempo, or duration, can update the matching dashboard controls for you. It never creates or changes your task list. You can switch it any time in Settings.",
        icon: <Sparkles size={20} />,
        gifPlaceholder: "Task details updating dashboard controls",
        control: "automatic-setup",
      },
      {
        title: "Auto-advance timed tasks",
        description:
          "Turn this on to move to the next task automatically after a timer ends. You can change this any time in Settings under Tasks. The toast shows what is next and lets you go sooner.",
        icon: <Clock size={20} />,
        gifPlaceholder: "Auto-advancing to the next timed task",
        control: "auto-advance",
      },
      {
        title: "Quick start your practice",
        description:
          "Would you like a few ready-made tasks? Choose guitar, piano, or bass to set it as your default instrument and add matching practice goals. The suggested times are flexible; adjust or remove any task to fit your level. Choose “No thanks” to keep your current defaults and start without adding any tasks.",
        icon: <Target size={20} />,
        gifPlaceholder: "Choosing a guitar, piano, or bass practice plan",
        control: "quick-start",
      },
    ];
    const currentStep = steps[onboardingStep ?? -1];
    const onboardingVideoSrc =
      onboardingStep !== null && onboardingStep < 7
        ? TASK_ONBOARDING_VIDEO_PATHS[settings.theme][onboardingStep]
        : undefined;

    const quickStart = (instrument: PracticeInstrument) => {
      const taskTexts: Record<PracticeInstrument, string[]> = {
        guitar: [
          "Warm up with the Spider Drill @exercise(Spider Drill) @time(5)",
          "Practice the A minor pentatonic scale @scale(A minor pentatonic) @time(10)",
          "Practice smooth G major to C major chord changes @chord(G major) @chord(C major) @time(10)",
        ],
        piano: [
          "Warm up with a relaxed five-finger pattern, hands separately, aiming for even tone @time(5)",
          "Practice the C major scale one octave, hands separately then together if comfortable @scale(C major) @time(10)",
          "Practice a short passage from your current piece slowly; focus on accurate notes and steady rhythm @time(15)",
        ],
        bass: [
          "Warm up with a relaxed chromatic pattern, one finger per fret @time(5)",
          "Practice the E minor pentatonic scale across the neck @scale(E minor pentatonic) @time(10)",
          "Play a steady root-and-fifth groove with a metronome, keeping notes even @bpm(80) @time(10)",
        ],
      };
      const tasks = taskTexts[instrument];
      const createdAt = Date.now();
      onQuickStartTasks(
        instrument,
        tasks.map((text, index) => ({
          id: `${createdAt}-${index}`,
          createdAt,
          text,
          completed: false,
        })),
      );
      finishOnboarding(instrument);
    };

    return (
      <div
        className={
          startupLayout === "routine"
            ? "font-mono relative"
            : "daily-practice-widget-startup font-mono bg-surface-container border border-outline-variant/30 rounded-lg p-5 flex min-h-80 flex-col shadow-xl relative"
        }
      >
        {startupLayout === "widget" && (
          <div className="flex items-center gap-2 border-b border-outline-variant/10 pb-3">
            <Target size={16} className="text-primary" />
            <span className="font-mono text-xs font-semibold text-on-surface">
              Daily Practice Goals
            </span>
          </div>
        )}
        <div className="flex flex-1 flex-col items-center justify-center px-3 py-7 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <CalendarDays size={21} />
          </div>
          <h3 className="text-base font-semibold text-on-surface">
            {startupLayout === "routine"
              ? "Set up your practice tasks"
              : "Make today yours"}
          </h3>
          <p className="mt-2 max-w-xs text-sm leading-relaxed text-on-surface-variant">
            {startupLayout === "routine"
              ? "Click Start tasks to complete your task setup and add your practice goals."
              : "Daily tasks help you choose a few practice goals and keep track of your progress."}
          </p>
          <button
            type="button"
            onClick={() => {
              onDismissTour?.();
              setOnboardingCompletionBehavior(
                timerPreferences?.completionBehavior ?? "ask",
              );
              setOnboardingAutoTaskSetup(
                timerPreferences?.autoConfigureDashboardFromTask ?? false,
              );
              setOnboardingAutoAdvanceTimedTasks(
                timerPreferences?.autoAdvanceTimedTasks ?? false,
              );
              setOnboardingStep(0);
            }}
            className="mt-5 inline-flex items-center gap-2 rounded bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-container hover:text-on-primary-container"
          >
            {startupLayout === "routine" ? "Start tasks" : "Get started"}{" "}
            <Play size={14} fill="currentColor" />
          </button>
        </div>

        {onboardingStep !== null && currentStep && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setOnboardingStep(null);
                window.dispatchEvent(new Event("mousi9ti-task-setup-cancel"));
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="daily-task-onboarding-title"
              className="max-h-[calc(100dvh-2rem)] w-full max-w-2xl overflow-y-auto rounded-lg border border-outline-variant/30 bg-surface p-5 shadow-2xl"
            >
              <div className="mb-5 flex items-center justify-between">
                <span className="font-mono text-xs text-on-surface-variant">
                  Step {onboardingStep + 1} of {steps.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOnboardingStep(null);
                    window.dispatchEvent(
                      new Event("mousi9ti-task-setup-cancel"),
                    );
                  }}
                  className="rounded p-1 text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                  aria-label="Close onboarding"
                >
                  <X size={18} />
                </button>
              </div>
              {currentStep && (
                <div className="px-2 pb-2 pt-2">
                  <div className="mb-5 flex items-center gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                      {currentStep.icon}
                    </div>
                    <h2
                      id="daily-task-onboarding-title"
                      className="font-mono text-2xl font-semibold text-on-surface"
                    >
                      {currentStep.title}
                    </h2>
                  </div>

                  <p className="text-sm leading-7 text-on-surface-variant">
                    {currentStep.description}
                  </p>

                  {currentStep.trackingDetails && (
                    <div className="mt-6">
                      <h3 className="font-mono text-sm font-semibold text-on-surface">
                        How tracking works
                      </h3>
                      <div className="mt-3 space-y-2.5">
                        {currentStep.trackingDetails.map((detail) => (
                          <div
                            key={detail}
                            className="flex gap-3 text-sm leading-6 text-on-surface-variant"
                          >
                            <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                            <p>{detail}</p>
                          </div>
                        ))}
                      </div>
                      <div className="mt-6 border-l-2 border-primary/40 pl-4">
                        <h3 className="font-mono text-sm font-semibold text-on-surface">
                          Practice without tasks
                        </h3>
                        <p className="mt-1.5 text-sm leading-6 text-on-surface-variant">
                          Start the Practice Timer on its own to track your
                          overall practice session, even when you are not
                          working through a task.
                        </p>
                      </div>
                    </div>
                  )}

                  {currentStep.control !== "quick-start" && (
                    <div className="mt-6 rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-low p-2">
                      {onboardingVideoSrc ? (
                        <TaskOnboardingVideo
                          key={onboardingVideoSrc}
                          src={onboardingVideoSrc}
                          title={`Daily task onboarding: ${currentStep.title}`}
                          description={`Onboarding demo: ${currentStep.gifPlaceholder}`}
                        />
                      ) : (
                        <div
                          role="img"
                          aria-label={`GIF placeholder: ${currentStep.gifPlaceholder}`}
                          className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-outline-variant/20 bg-surface-container px-6 text-center"
                        >
                          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-primary">
                            <ImageIcon size={25} strokeWidth={1.7} />
                          </div>
                          <span className="mt-4 rounded-md border border-outline-variant/30 bg-surface-container-low px-2.5 py-1 text-[11px] font-medium uppercase text-on-surface-variant">
                            GIF
                          </span>
                          <p className="mt-3 text-sm text-on-surface-variant">
                            {currentStep.gifPlaceholder}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {currentStep.control === "completion" && (
                    <label className="mt-5 block">
                      <span className="mb-2 block text-xs font-semibold text-on-surface">
                        Daily Task Completion
                      </span>
                      <select
                        value={onboardingCompletionBehavior}
                        onChange={(event) =>
                          setOnboardingCompletionBehavior(
                            event.target.value as TaskCompletionBehavior,
                          )
                        }
                        className="w-full rounded border border-outline-variant/30 bg-surface-container px-3 py-2 text-sm text-on-surface outline-none focus:border-primary"
                      >
                        <option value="stop">Stop the tracker</option>
                        <option value="continue">
                          Keep the tracker running
                        </option>
                        <option value="ask">Ask me each time</option>
                      </select>
                    </label>
                  )}
                  {currentStep.control === "automatic-setup" && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={onboardingAutoTaskSetup}
                      aria-label="Automatic Task Setup"
                      onClick={() =>
                        setOnboardingAutoTaskSetup((enabled) => !enabled)
                      }
                      className="mt-5 flex w-full items-center justify-between gap-4 rounded border border-outline-variant/30 bg-surface-container p-3 text-left transition-colors hover:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <span>
                        <span className="block text-sm font-semibold text-on-surface">
                          Automatic Task Setup
                        </span>
                        <span className="mt-1 block text-xs text-on-surface-variant">
                          Update dashboard controls from the active task
                        </span>
                      </span>
                      <ToggleSwitchIndicator
                        checked={onboardingAutoTaskSetup}
                      />
                    </button>
                  )}
                  {currentStep.control === "auto-advance" && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={onboardingAutoAdvanceTimedTasks}
                      aria-label="Auto-advance timed tasks"
                      onClick={() =>
                        setOnboardingAutoAdvanceTimedTasks(
                          (enabled) => !enabled,
                        )
                      }
                      className="mt-5 flex w-full items-center justify-between gap-4 rounded border border-outline-variant/30 bg-surface-container p-3 text-left transition-colors hover:bg-surface-container-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <span>
                        <span className="block text-sm font-semibold text-on-surface">
                          Auto-advance timed tasks
                        </span>
                        <span className="mt-1 block text-xs text-on-surface-variant">
                          Start the next task automatically when its timer ends
                        </span>
                      </span>
                      <ToggleSwitchIndicator
                        checked={onboardingAutoAdvanceTimedTasks}
                      />
                    </button>
                  )}
                  {currentStep.control === "quick-start" && (
                    <div className="mt-6 grid gap-3 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => quickStart("guitar")}
                        className="flex items-center justify-center gap-2 rounded-lg border border-outline-variant/30 bg-surface-container px-4 py-4 text-sm font-semibold text-on-surface transition-colors hover:border-primary hover:bg-primary/10"
                      >
                        <Guitar size={18} className="text-primary" />
                        Start with guitar
                      </button>
                      <button
                        type="button"
                        onClick={() => quickStart("piano")}
                        className="flex items-center justify-center gap-2 rounded-lg border border-outline-variant/30 bg-surface-container px-4 py-4 text-sm font-semibold text-on-surface transition-colors hover:border-primary hover:bg-primary/10"
                      >
                        <Piano size={18} className="text-primary" />
                        Start with piano
                      </button>
                      <button
                        type="button"
                        onClick={() => quickStart("bass")}
                        className="flex items-center justify-center gap-2 rounded-lg border border-outline-variant/30 bg-surface-container px-4 py-4 text-sm font-semibold text-on-surface transition-colors hover:border-primary hover:bg-primary/10"
                      >
                        <BassIcon size={18} className="text-primary" />
                        Start with bass
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div className="mt-6 flex items-center justify-between border-t border-outline-variant/20 pt-4">
                <button
                  type="button"
                  onClick={() =>
                    setOnboardingStep((step) => Math.max(0, (step ?? 0) - 1))
                  }
                  disabled={onboardingStep === 0}
                  className="inline-flex items-center gap-1 rounded px-3 py-2 text-sm text-on-surface-variant hover:bg-surface-container disabled:invisible"
                >
                  <ChevronLeft size={16} /> Back
                </button>
                {onboardingStep === steps.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      finishOnboarding(null, false);
                      window.dispatchEvent(
                        new Event("mousi9ti-task-setup-cancel"),
                      );
                    }}
                    className="rounded px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                  >
                    No thanks
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setOnboardingStep((step) => (step ?? 0) + 1)}
                    className="inline-flex items-center gap-1 rounded bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-container hover:text-on-primary-container"
                  >
                    Next <Play size={13} fill="currentColor" />
                  </button>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="daily-practice-widget font-mono bg-surface-container border border-outline-variant/30 rounded-lg p-5 flex min-h-0 w-full min-w-0 flex-col shadow-xl relative group">
      <div className="daily-practice-widget__header flex items-center justify-between gap-2 pb-3 border-b border-outline-variant/10 shrink-0">
        <div className="flex min-w-0 items-center gap-2">
          <Target size={16} className="shrink-0 text-primary" />
          <span className="daily-practice-widget__title font-mono text-xs font-semibold tracking-[0.2em] text-on-surface uppercase">
            Daily Practice Goals
          </span>
        </div>
        <div className="daily-practice-widget__actions flex shrink-0 items-center gap-2">
          <span className="text-xs font-bold text-primary">{progress}%</span>
          {onStartDailyTasks && !isDailyRoutineActive && (
            <button
              type="button"
              onClick={onStartDailyTasks}
              className="rounded p-1 text-primary transition-colors hover:bg-primary/10 hover:text-primary-container"
              title="Start daily session"
              aria-label="Start daily session"
            >
              <Play size={15} fill="currentColor" />
            </button>
          )}
          {isDailyRoutineActive &&
            (onPauseDailyTasks || onResumeDailyTasks) && (
              <button
                type="button"
                onClick={
                  isSessionActive ? onPauseDailyTasks : onResumeDailyTasks
                }
                className="rounded p-1 text-primary transition-colors hover:bg-primary/10"
                title={
                  isSessionActive
                    ? "Pause daily session"
                    : "Resume daily session"
                }
                aria-label={
                  isSessionActive
                    ? "Pause daily session"
                    : "Resume daily session"
                }
              >
                {isSessionActive ? (
                  <Pause size={15} fill="currentColor" />
                ) : (
                  <Play size={15} fill="currentColor" />
                )}
              </button>
            )}
          {onOpenRoutine && (
            <button
              type="button"
              onClick={onOpenRoutine}
              className="rounded p-1 text-on-surface-variant transition-colors hover:bg-primary/10 hover:text-primary"
              title="Open weekly routine"
              aria-label="Open weekly routine"
            >
              <CalendarDays size={15} />
            </button>
          )}
        </div>
      </div>

      <div className="w-full h-1.5 bg-surface-container-highest rounded-full my-3 overflow-hidden shrink-0">
        <div
          className="h-full bg-primary transition-all duration-500 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {activeTaskId &&
        timerPreferences &&
        !timerPreferences.autoConfigureDashboardFromTask &&
        !timerPreferences.hasSeenAutoConfigOnboarding &&
        onUpdateTimerPreferences && (
          <div className="mb-2 flex items-start gap-2 rounded border border-primary/30 bg-primary/5 p-2 text-[11px] text-on-surface-variant shrink-0">
            <Sparkles size={13} className="mt-0.5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <span className="block text-on-surface">
                Want the dashboard to auto-set scale, tempo and duration from
                your active task?
              </span>
              <div className="mt-1 flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateTimerPreferences({
                      autoConfigureDashboardFromTask: true,
                      hasSeenAutoConfigOnboarding: true,
                    })
                  }
                  className="font-mono font-semibold text-primary hover:underline"
                >
                  Enable
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateTimerPreferences({
                      hasSeenAutoConfigOnboarding: true,
                    })
                  }
                  className="font-mono text-on-surface-variant hover:underline"
                >
                  Not now
                </button>
              </div>
            </div>
          </div>
        )}

      <div className="flex-1 overflow-y-auto pr-2 space-y-2 my-2 custom-scrollbar min-h-0 min-w-0">
        {tasks.length === 0 ? (
          <p className="font-mono text-xs text-on-surface-variant text-center mt-4">
            No tasks set. Add a goal below!
          </p>
        ) : (
          tasks.map((task) => {
            if (editingTaskId === task.id) {
              return (
                <InlineTaskRowEditor
                  key={task.id}
                  initialText={task.text}
                  onSave={(updatedText) => {
                    setTasks(
                      tasks.map((t) =>
                        t.id === task.id ? { ...t, text: updatedText } : t,
                      ),
                    );
                    setEditingTaskId(null);
                  }}
                  onCancel={() => setEditingTaskId(null)}
                />
              );
            }

            return (
              <div
                key={task.id}
                className={`daily-practice-widget__task-row group/task flex min-w-0 items-start gap-2 rounded border p-2 transition-colors ${task.id === activeTaskId ? "border-primary/50 bg-primary/10" : task.completed ? "border-transparent bg-surface-container-low opacity-60" : "border-transparent hover:bg-surface-container-low"}`}
              >
                <button
                  type="button"
                  onClick={() => toggleTask(task.id)}
                  className="mt-0.5 text-primary focus:outline-none flex-shrink-0"
                >
                  {task.completed ? (
                    <CheckCircle2 size={16} />
                  ) : (
                    <Circle size={16} className="text-outline-variant" />
                  )}
                </button>
                <div
                  onClick={() => toggleTask(task.id)}
                  className={`daily-practice-widget__task-text min-w-0 flex-1 cursor-pointer break-words text-sm leading-relaxed ${task.completed ? "line-through text-on-surface-variant" : "text-on-surface"}`}
                >
                  {renderTaskText(task)}
                </div>
                {!task.completed &&
                  onMakeTaskActive &&
                  task.id !== activeTaskId && (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onMakeTaskActive(
                          task.id === activeTaskId ? null : task.id,
                        );
                      }}
                      className="shrink-0 appearance-none border-0 bg-transparent p-1.5 sm:p-1 text-on-surface-variant opacity-100 sm:opacity-0 transition-opacity sm:group-hover/task:opacity-100 hover:bg-transparent hover:text-primary focus-visible:opacity-100 touch-manipulation"
                      aria-label="Make task active"
                    >
                      <Target size={14} className="sm:hidden" />
                      <Target size={13} className="hidden sm:block" />
                    </button>
                  )}
                <div className="daily-practice-widget__task-actions opacity-100 sm:opacity-0 sm:group-hover/task:opacity-100 flex shrink-0 items-center gap-1 transition-opacity">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      startEditTask(task.id);
                    }}
                    className="text-primary hover:bg-primary/10 p-1.5 sm:p-1 rounded transition-colors focus:outline-none focus:opacity-100 touch-manipulation"
                    aria-label="Edit task"
                    title="Edit task inline"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setPendingDeleteTask(task);
                    }}
                    className="text-error hover:bg-error/10 p-1.5 sm:p-1 rounded transition-colors focus:outline-none focus:opacity-100 touch-manipulation"
                    aria-label="Delete task"
                    title="Delete task"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={addTask}
        className="daily-practice-widget__form mt-3 pt-3 border-t border-outline-variant/10 shrink-0 flex min-w-0 flex-col relative overflow-visible"
      >
        {suggestions.length > 0 && (
          <div
            className="daily-practice-widget__suggestions absolute bottom-[calc(100%+8px)] left-0 w-full max-w-80 max-h-52 overflow-y-auto bg-surface-container-high border border-outline-variant/30 rounded-lg shadow-xl z-50 dropdown-menu-enter py-1 custom-scrollbar overscroll-contain"
            onWheel={(e) => e.stopPropagation()}
          >
            {suggestions.map((s, i) => (
              <button
                key={i}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applySuggestion(s.value);
                }}
                className={`w-full text-left px-3.5 py-1.5 text-xs font-mono flex items-center justify-between gap-2 transition-colors ${i === safeSuggestionIndex ? "bg-surface-container-highest text-primary font-semibold" : "text-on-surface hover:bg-surface-container-highest hover:text-primary"}`}
                ref={(el) => {
                  if (el && i === safeSuggestionIndex) {
                    el.scrollIntoView({ block: "nearest" });
                  }
                }}
              >
                <div className="flex items-center gap-2 truncate">
                  <Command
                    size={11}
                    className={
                      i === safeSuggestionIndex
                        ? "opacity-100 text-primary"
                        : "opacity-40"
                    }
                  />
                  <span className="truncate">{s.label}</span>
                </div>
                {s.subLabel && (
                  <span
                    className={`text-[10px] shrink-0 font-normal ${i === safeSuggestionIndex ? "text-primary/80" : "text-on-surface-variant"}`}
                  >
                    {s.subLabel}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        <div className="flex min-w-0 gap-2">
          <div className="relative flex-1 bg-surface-container-lowest border border-outline-variant/50 rounded focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/50 transition-all flex items-center overflow-hidden">
            <div
              ref={backdropRef}
              className="absolute inset-0 px-3 py-2 font-mono text-sm whitespace-pre overflow-hidden pointer-events-none text-transparent"
            >
              {renderHighlights(newTaskText)}
            </div>
            <input
              ref={inputRef}
              type="text"
              value={newTaskText}
              onChange={handleInputChange}
              onSelect={handleInputSelect}
              onScroll={handleScroll}
              onKeyUp={handleInputSelect}
              onMouseUp={handleInputSelect}
              onKeyDown={handleKeyDown}
              placeholder="e.g. Warm up @exercise(Spider Drill) in @tuning(Drop D)..."
              className="w-full min-w-0 bg-transparent px-3 py-2 font-mono text-sm text-on-surface outline-none caret-primary relative z-10"
              autoComplete="off"
              spellCheck="false"
            />
          </div>
          <button
            type="submit"
            disabled={!newTaskText.trim() || suggestions.length > 0}
            className="bg-primary text-on-primary px-3 rounded disabled:opacity-50 hover:bg-primary-container hover:text-on-primary-container transition-colors shrink-0 flex items-center justify-center"
          >
            <Plus size={18} />
          </button>
        </div>
        <div className="daily-practice-widget__hint text-[9px] text-on-surface-variant font-mono mt-2 uppercase tracking-wider text-center flex items-center justify-center gap-2">
          <span>
            Type <strong className="text-primary">@</strong> for tags (custom,
            tuning, scale, chord, bpm, timer...)
          </span>
        </div>
      </form>

      {activeDropdown && (
        <DropdownEditor
          active={activeDropdown}
          onClose={() => setActiveDropdown(null)}
          onSave={updateMention}
        />
      )}
      {pendingDeleteTask && (
        <TaskDeleteDialog
          taskName={pendingDeleteTask.text}
          onConfirm={deleteTask}
          onCancel={() => setPendingDeleteTask(null)}
        />
      )}
    </div>
  );
};

export const DropdownEditor: React.FC<{
  active: ActiveDropdown;
  onClose: () => void;
  onSave: (params: string, closeDropdown?: boolean) => void;
}> = ({ active, onClose, onSave }) => {
  const { taskInstrumentFilter } = useSettingsContext();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const initial = parseParams(active.tool, active.params);

  // Custom text state
  const [customText, setCustomText] = useState(active.params || "");
  const [savedCustomTagEntries, setSavedCustomTagEntries] = useState(
    getSavedCustomTagEntries,
  );
  const savedCustomTags = savedCustomTagEntries
    .filter((tag) => tag.category === "general")
    .map((tag) => tag.name);
  const exerciseRecommendations = [
    ...savedCustomTagEntries
      .filter((tag) => tag.category === "exercise")
      .map((tag) => tag.name),
    ...getTaskExerciseSuggestions(taskInstrumentFilter),
  ].filter(
    (tag, index, tags) =>
      tags.findIndex(
        (candidate) => candidate.toLowerCase() === tag.toLowerCase(),
      ) === index,
  );
  const techniqueRecommendations = [
    ...savedCustomTagEntries
      .filter((tag) => tag.category === "technique")
      .map((tag) => tag.name),
    ...getTaskTechniqueSuggestions(taskInstrumentFilter),
  ].filter(
    (tag, index, tags) =>
      tags.findIndex(
        (candidate) => candidate.toLowerCase() === tag.toLowerCase(),
      ) === index,
  );
  const matchingCustomTags = savedCustomTags.filter((tag) =>
    tag.toLowerCase().includes(customText.trim().toLowerCase()),
  );
  const canCreateCustomTag =
    customText.trim().length > 0 &&
    !savedCustomTags.some(
      (tag) => tag.toLowerCase() === customText.trim().toLowerCase(),
    );

  useEffect(() => {
    const refreshTags = () =>
      setSavedCustomTagEntries(getSavedCustomTagEntries());
    window.addEventListener(CUSTOM_TASK_TAGS_CHANGED_EVENT, refreshTags);
    return () =>
      window.removeEventListener(CUSTOM_TASK_TAGS_CHANGED_EVENT, refreshTags);
  }, []);

  const createCustomTag = () => {
    const name = customText.trim();
    if (!name) return;
    rememberCustomTags(`@custom(${name})`);
    setSavedCustomTagEntries(getSavedCustomTagEntries());
    setCustomText(name);
    onSave(name, true);
  };

  // Tuning search
  const [tuningQuery, setTuningQuery] = useState("");

  // Key search
  const [keyQuery, setKeyQuery] = useState("");

  // Technique state
  const [techniqueText, setTechniqueText] = useState(
    active.params || "Alternate Picking",
  );

  // Exercise state
  const [exerciseText, setExerciseText] = useState(
    active.params || "Spider Drill",
  );

  // BPM only state
  const [bpmOnlyStr, setBpmOnlyStr] = useState(
    initial.bpm ? String(initial.bpm) : "120",
  );

  // Metronome & timer state
  const [bpmStr, setBpmStr] = useState(
    initial.bpm ? String(initial.bpm) : "120",
  );
  const [signature, setSignature] = useState(initial.signature || "4/4");
  const [minutesStr, setMinutesStr] = useState(active.params || "5");
  const [randomMode, setRandomMode] = useState(
    initial.accidentalMode || "both",
  );
  const [randomInterval, setRandomInterval] = useState(
    initial.autoAdvance ? initial.interval : "",
  );

  const initialDisplay =
    initial.label ||
    (active.tool === "chord"
      ? `${initial.root || "C"} ${initial.type || "major"}`
      : `${initial.root || "C"} ${initial.type || "major"}`);
  const [searchQuery, setSearchQuery] = useState(initialDisplay);
  const [selectedValue, setSelectedValue] = useState(
    active.params || (active.tool === "chord" ? "c minor" : "c major"),
  );
  const [selectedDisplay, setSelectedDisplay] = useState(initialDisplay);

  const chordResults = searchChords(searchQuery, 5);
  const scaleResults = searchScales(searchQuery, 8);

  const saveTempo = (newBpm: string, newSig: string) => {
    const cleanBpm = parseInt(newBpm, 10);
    if (!isNaN(cleanBpm) && cleanBpm > 0) {
      onSave(`${cleanBpm},${newSig || "4/4"}`, false);
    }
  };

  const saveTimer = (newMin: string) => {
    const durationMinutes = parseDurationMinutes(newMin);
    if (durationMinutes !== undefined) {
      onSave(
        durationMinutes > MAX_TIMER_DURATION_MINUTES
          ? String(MAX_TIMER_DURATION_MINUTES)
          : newMin.trim(),
        false,
      );
    }
  };

  const DROPDOWN_WIDTH = 320;

  // Dynamic position tracking to anchor dropdown firmly to the clicked element and prevent moving up/down
  const [coords, setCoords] = useState<{ top: number; left: number }>(() => {
    const left = Math.min(
      Math.max(8, active.rect.left),
      Math.max(
        8,
        window.innerWidth -
          Math.min(DROPDOWN_WIDTH, window.innerWidth - 16) -
          8,
      ),
    );
    const top = active.rect.bottom + 4;
    return { top, left };
  });

  const updatePosition = useCallback(() => {
    const el = active.triggerEl;
    if (!el || !el.isConnected) {
      onClose();
      return;
    }

    const rect = el.getBoundingClientRect();

    // Check if the trigger button has scrolled outside of its scrollable parent
    const scrollParent = el.closest(".overflow-y-auto");
    if (scrollParent) {
      const parentRect = scrollParent.getBoundingClientRect();
      if (rect.bottom < parentRect.top || rect.top > parentRect.bottom) {
        onClose();
        return;
      }
    }

    // Check if the trigger button has scrolled outside the window viewport
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      onClose();
      return;
    }

    const estimatedHeight = dropdownRef.current
      ? dropdownRef.current.offsetHeight
      : 340;
    const spaceBelow = window.innerHeight - rect.bottom;
    const showAbove =
      spaceBelow < estimatedHeight && rect.top > estimatedHeight;

    const top = showAbove
      ? Math.max(8, rect.top - estimatedHeight - 4)
      : rect.bottom + 4;
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(
        8,
        window.innerWidth -
          Math.min(DROPDOWN_WIDTH, window.innerWidth - 16) -
          8,
      ),
    );

    setCoords({ top, left });
  }, [active.triggerEl, onClose]);

  useEffect(() => {
    updatePosition();

    const handleScroll = (e: Event) => {
      // If the scroll happened inside the dropdown itself, don't close or reposition
      if (
        dropdownRef.current &&
        dropdownRef.current.contains(e.target as Node)
      ) {
        return;
      }
      // If the task list or window scrolls, update position immediately to stay locked
      updatePosition();
    };

    window.addEventListener("scroll", handleScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", updatePosition, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll, { capture: true });
      window.removeEventListener("resize", updatePosition);
    };
  }, [updatePosition]);

  return (
    <>
      <div className="fixed inset-0 z-90" onClick={onClose} onWheel={onClose} />
      <div
        ref={dropdownRef}
        className="fixed z-100 w-[min(320px,calc(100vw-16px))] bg-surface-container-high border border-outline-variant/30 rounded-lg shadow-2xl p-4 flex flex-col gap-3 dropdown-menu-enter overscroll-contain"
        style={{ top: coords.top, left: coords.left }}
        onWheel={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-2 border-b border-outline-variant/10">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-on-surface capitalize font-mono">
              @{active.tool}
            </span>
          </div>
          <button
            onClick={onClose}
            className="text-on-surface-variant hover:text-on-surface p-0.5 rounded transition-colors"
            title="Close"
          >
            <X size={14} />
          </button>
        </div>

        <div className="flex flex-col gap-2">
          {/* Custom text mention editor */}
          {active.tool === "custom" && (
            <div className="flex flex-col gap-3 font-mono">
              <label
                className="text-xs font-semibold text-on-surface"
                htmlFor="custom-tag-search"
              >
                Find or create a tag
              </label>
              <div className="flex gap-2">
                <input
                  id="custom-tag-search"
                  type="text"
                  value={customText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomText(val);
                    onSave(val, false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (canCreateCustomTag) createCustomTag();
                      else if (customText.trim())
                        onSave(customText.trim(), true);
                    }
                  }}
                  placeholder="Search or type a new tag"
                  className="min-w-0 flex-1 rounded-md border border-outline-variant/50 bg-surface-container-lowest px-3 py-2 text-sm text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary/40"
                  autoFocus
                />
                {canCreateCustomTag && (
                  <button
                    type="button"
                    onClick={createCustomTag}
                    className="flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-container"
                  >
                    <Plus size={14} />
                    Add
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-semibold uppercase text-on-surface-variant">
                  Saved tags{" "}
                  <span className="font-normal">
                    ({savedCustomTags.length})
                  </span>
                </span>
                <div className="flex max-h-48 flex-col gap-1 overflow-y-auto custom-scrollbar">
                  {matchingCustomTags.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setCustomText(preset);
                        onSave(preset, true);
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-md border border-outline-variant/20 bg-surface-container-low px-3 py-2 text-left text-sm text-on-surface transition-colors hover:border-primary/50 hover:bg-primary/10"
                    >
                      <span className="min-w-0 truncate">{preset}</span>
                      <span className="shrink-0 text-[10px] text-on-surface-variant">
                        Select
                      </span>
                    </button>
                  ))}
                  {matchingCustomTags.length === 0 && !canCreateCustomTag && (
                    <p className="rounded-md border border-dashed border-outline-variant/30 px-3 py-4 text-center text-xs text-on-surface-variant">
                      No saved tags yet. Type a name above to add one.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tuning mention editor */}
          {active.tool === "tuning" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                Guitar Tuning
              </label>
              <div className="relative">
                <Search
                  size={12}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-on-surface-variant"
                />
                <input
                  type="text"
                  value={tuningQuery}
                  onChange={(e) => setTuningQuery(e.target.value)}
                  placeholder="Search tuning (e.g. Drop D)..."
                  className="w-full bg-surface-container-lowest pl-6 pr-2 py-1.5 rounded text-xs text-on-surface border border-outline-variant/50 focus:border-primary outline-none font-mono"
                  autoFocus
                />
              </div>
              <div
                className="flex flex-col gap-1 max-h-[140px] overflow-y-auto border border-outline-variant/20 rounded p-1 bg-surface-container-lowest overscroll-contain custom-scrollbar"
                onWheel={(e) => e.stopPropagation()}
              >
                {GUITAR_TUNINGS.filter(
                  (t) =>
                    !tuningQuery ||
                    t.name.toLowerCase().includes(tuningQuery.toLowerCase()) ||
                    t.strings
                      .join(" ")
                      .toLowerCase()
                      .includes(tuningQuery.toLowerCase()),
                ).map((t) => {
                  const isSelected =
                    active.params?.toLowerCase() === t.name.toLowerCase();
                  return (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() => onSave(t.name, true)}
                      className={`text-left px-2 py-1 rounded text-xs font-mono flex items-center justify-between transition-colors ${
                        isSelected
                          ? "bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40"
                          : "text-on-surface hover:bg-surface-container-high"
                      }`}
                    >
                      <span className="truncate">{t.name}</span>
                      <span className="text-[10px] text-on-surface-variant shrink-0 font-normal">
                        {t.strings.join(" ")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Key mention editor */}
          {active.tool === "key" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                Musical Key
              </label>
              <div className="relative">
                <Search
                  size={12}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-on-surface-variant"
                />
                <input
                  type="text"
                  value={keyQuery}
                  onChange={(e) => {
                    setKeyQuery(e.target.value);
                    if (e.target.value.trim())
                      onSave(e.target.value.trim(), false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const first = COMMON_PRACTICE_KEYS.find((k) =>
                        k.toLowerCase().includes(keyQuery.toLowerCase()),
                      );
                      if (first) onSave(first, true);
                      else if (keyQuery.trim()) onSave(keyQuery.trim(), true);
                    }
                  }}
                  placeholder="Search key (e.g. A Minor)..."
                  className="w-full bg-surface-container-lowest pl-6 pr-2 py-1.5 rounded text-xs text-on-surface border border-outline-variant/50 focus:border-primary outline-none font-mono"
                  autoFocus
                />
              </div>
              <div
                className="flex flex-col gap-1 max-h-[140px] overflow-y-auto border border-outline-variant/20 rounded p-1 bg-surface-container-lowest overscroll-contain custom-scrollbar"
                onWheel={(e) => e.stopPropagation()}
              >
                {COMMON_PRACTICE_KEYS.filter(
                  (k) =>
                    !keyQuery ||
                    k.toLowerCase().includes(keyQuery.toLowerCase()),
                ).map((k) => {
                  const isSelected =
                    active.params?.toLowerCase() === k.toLowerCase();
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => onSave(k, true)}
                      className={`text-left px-2 py-1 rounded text-xs font-mono transition-colors ${
                        isSelected
                          ? "bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40"
                          : "text-on-surface hover:bg-surface-container-high"
                      }`}
                    >
                      {k}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Technique mention editor */}
          {active.tool === "technique" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                Technique
              </label>
              <input
                type="text"
                value={techniqueText}
                onChange={(e) => {
                  setTechniqueText(e.target.value);
                  if (e.target.value.trim())
                    onSave(e.target.value.trim(), false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onSave(techniqueText.trim() || "Alternate Picking", true);
                  }
                }}
                placeholder="Type or pick technique..."
                className="w-full bg-surface-container-lowest px-2 py-1.5 rounded text-xs text-on-surface border border-outline-variant/50 focus:border-primary outline-none font-mono"
                autoFocus
              />
              <div
                className="flex flex-col gap-1 max-h-[140px] overflow-y-auto border border-outline-variant/20 rounded p-1 bg-surface-container-lowest overscroll-contain custom-scrollbar"
                onWheel={(e) => e.stopPropagation()}
              >
                {techniqueRecommendations.map((tech) => {
                  const isSelected =
                    techniqueText.toLowerCase() === tech.toLowerCase();
                  return (
                    <button
                      key={tech}
                      type="button"
                      onClick={() => {
                        setTechniqueText(tech);
                        onSave(tech, true);
                      }}
                      className={`text-left px-2 py-1 rounded text-xs font-mono transition-colors ${
                        isSelected
                          ? "bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40"
                          : "text-on-surface hover:bg-surface-container-high"
                      }`}
                    >
                      {tech}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Random-note mention editor */}
          {active.tool === "random" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                Note Selection
              </label>
              <div className="grid grid-cols-2 gap-1">
                {[
                  ["both", "All notes"],
                  ["naturals", "Natural notes"],
                  ["sharps", "Sharp notes"],
                  ["flats", "Flat notes"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setRandomMode(value);
                      onSave(
                        randomInterval ? `${value},${randomInterval}` : value,
                        false,
                      );
                    }}
                    className={`rounded px-2 py-1 text-left text-xs font-mono transition-colors ${
                      randomMode === value
                        ? "bg-primary text-on-primary font-bold"
                        : "bg-surface-container-highest text-on-surface hover:bg-sky-500/20 hover:text-sky-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="mt-1 text-[9px] text-on-surface-variant uppercase font-mono font-bold tracking-wider">
                Auto Advance
              </span>
              <div className="grid grid-cols-4 gap-1">
                {["1s", "2s", "5s", "10s", "15s", "20s", "30s", "60s"].map(
                  (interval) => (
                    <button
                      key={interval}
                      type="button"
                      onClick={() => {
                        setRandomInterval(interval);
                        onSave(`${randomMode},${interval}`, true);
                      }}
                      className={`rounded px-1 py-1 text-xs font-mono transition-colors ${
                        randomInterval === interval
                          ? "bg-primary text-on-primary font-bold"
                          : "bg-surface-container-highest text-on-surface hover:bg-sky-500/20 hover:text-sky-300"
                      }`}
                    >
                      {interval}
                    </button>
                  ),
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setRandomInterval("");
                  onSave(randomMode, true);
                }}
                className={`rounded px-2 py-1 text-xs font-mono transition-colors ${
                  !randomInterval
                    ? "bg-primary text-on-primary font-bold"
                    : "bg-surface-container-highest text-on-surface hover:bg-sky-500/20 hover:text-sky-300"
                }`}
              >
                Manual advance
              </button>
            </div>
          )}

          {/* Dedicated BPM mention editor */}
          {active.tool === "bpm" && (
            <div className="flex flex-col gap-2 font-mono">
              <label className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                Target BPM
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={bpmOnlyStr}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, "");
                  setBpmOnlyStr(val);
                  if (val && parseInt(val, 10) > 0) {
                    saveTempo(val, signature);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onSave(`${bpmOnlyStr.trim() || "120"},${signature}`, true);
                  }
                }}
                placeholder="e.g. 120"
                className="bg-surface-container-lowest px-2 py-1.5 rounded text-sm text-on-surface border border-outline-variant/50 focus:border-primary outline-none font-mono"
                autoFocus
              />
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                  Time Signature
                </label>
                <select
                  value={signature}
                  onChange={(e) => {
                    const value = e.target.value;
                    setSignature(value);
                    saveTempo(bpmOnlyStr, value);
                  }}
                  className="bg-surface-container-lowest px-2 py-1.5 rounded text-sm text-on-surface border border-outline-variant/50 focus:border-primary outline-none font-mono"
                >
                  {!TIME_SIGNATURES.includes(signature) && (
                    <option value={signature}>{signature} (custom)</option>
                  )}
                  {TIME_SIGNATURES.map((timeSignature) => (
                    <option key={timeSignature} value={timeSignature}>
                      {timeSignature}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[9px] text-on-surface-variant uppercase font-mono font-bold tracking-wider">
                  Quick Tempos:
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {BPM_PRESETS.map((bpm) => (
                    <button
                      key={bpm}
                      type="button"
                      onClick={() => {
                        setBpmOnlyStr(bpm);
                        onSave(`${bpm},${signature}`, true);
                      }}
                      className="px-1 py-1 rounded text-xs font-mono bg-surface-container-highest text-on-surface hover:bg-rose-500/20 hover:text-rose-300 transition-colors text-center"
                    >
                      {bpm}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Exercise / Drill mention editor */}
          {active.tool === "exercise" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                Exercise / Routine
              </label>
              <input
                type="text"
                value={exerciseText}
                onChange={(e) => {
                  setExerciseText(e.target.value);
                  if (e.target.value.trim())
                    onSave(e.target.value.trim(), false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onSave(exerciseText.trim() || "Spider Drill", true);
                  }
                }}
                placeholder="Type or select drill..."
                className="w-full bg-surface-container-lowest px-2 py-1.5 rounded text-xs text-on-surface border border-outline-variant/50 focus:border-primary outline-none font-mono"
                autoFocus
              />
              <div
                className="flex flex-col gap-1 max-h-[140px] overflow-y-auto border border-outline-variant/20 rounded p-1 bg-surface-container-lowest overscroll-contain custom-scrollbar"
                onWheel={(e) => e.stopPropagation()}
              >
                {exerciseRecommendations.map((ex) => {
                  const isSelected =
                    exerciseText.toLowerCase() === ex.toLowerCase();
                  return (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => {
                        setExerciseText(ex);
                        onSave(ex, true);
                      }}
                      className={`text-left px-2 py-1 rounded text-xs font-mono transition-colors ${
                        isSelected
                          ? "bg-indigo-500/20 text-indigo-300 font-bold border border-indigo-500/40"
                          : "text-on-surface hover:bg-surface-container-high"
                      }`}
                    >
                      {ex}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {active.tool === "metronome" && (
            <>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                  BPM
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={bpmStr}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, "");
                    setBpmStr(val);
                    if (val) {
                      saveTempo(val, signature);
                    }
                  }}
                  onBlur={() => {
                    if (!bpmStr.trim() || parseInt(bpmStr, 10) <= 0) {
                      setBpmStr("120");
                      saveTempo("120", signature);
                    }
                  }}
                  placeholder="e.g. 105"
                  className="bg-surface-container-lowest px-2 py-1.5 rounded text-sm text-on-surface border border-outline-variant/50 focus:border-primary outline-none font-mono"
                  autoFocus
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                  Time Signature
                </label>
                <select
                  value={signature}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSignature(val);
                    saveTempo(bpmStr, val);
                  }}
                  className="bg-surface-container-lowest px-2 py-1.5 rounded text-sm text-on-surface border border-outline-variant/50 focus:border-primary outline-none font-mono"
                >
                  {!TIME_SIGNATURES.includes(signature) && (
                    <option value={signature}>{signature} (custom)</option>
                  )}
                  {TIME_SIGNATURES.map((timeSignature) => (
                    <option key={timeSignature} value={timeSignature}>
                      {timeSignature}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[9px] text-on-surface-variant uppercase font-mono font-bold tracking-wider">
                  Quick Tempos:
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {BPM_PRESETS.map((bpm) => (
                    <button
                      key={bpm}
                      type="button"
                      onClick={() => {
                        setBpmStr(bpm);
                        onSave(`${bpm},${signature}`, true);
                      }}
                      className="px-1 py-1 rounded text-xs font-mono bg-surface-container-highest text-on-surface hover:bg-rose-500/20 hover:text-rose-300 transition-colors text-center"
                    >
                      {bpm}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {(active.tool === "scale" || active.tool === "chord") && (
            <div className="flex flex-col gap-1.5">
              <label className="font-mono text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                {active.tool === "chord" ? "Search Chord" : "Search Scale"}
              </label>
              <div className="relative">
                <Search
                  size={12}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-on-surface-variant"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchQuery(val);
                    const topResults =
                      active.tool === "chord"
                        ? searchChords(val, 1)
                        : searchScales(val, 1);
                    if (topResults.length > 0 && val.trim().length >= 2) {
                      setSelectedValue(topResults[0].formattedValue);
                      setSelectedDisplay(topResults[0].displayTitle);
                      onSave(topResults[0].formattedValue, false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const top =
                        active.tool === "chord"
                          ? chordResults[0]
                          : scaleResults[0];
                      if (top) {
                        setSelectedValue(top.formattedValue);
                        setSelectedDisplay(top.displayTitle);
                        onSave(top.formattedValue, true);
                      }
                    }
                  }}
                  placeholder={
                    active.tool === "chord"
                      ? "e.g. Cm, G# dim..."
                      : "e.g. C major (type , for pos 1, 2...)"
                  }
                  className="w-full bg-surface-container-lowest pl-6 pr-2 py-1.5 rounded text-xs text-on-surface border border-outline-variant/50 focus:border-primary outline-none font-mono"
                  autoFocus
                />
              </div>

              <div
                className="flex flex-col gap-1 max-h-[140px] overflow-y-auto border border-outline-variant/20 rounded p-1 bg-surface-container-lowest overscroll-contain custom-scrollbar"
                onWheel={(e) => e.stopPropagation()}
              >
                {active.tool === "chord"
                  ? chordResults.map((c) => (
                      <button
                        key={`${c.root}-${c.type}`}
                        type="button"
                        onClick={() => {
                          setSelectedValue(c.formattedValue);
                          setSelectedDisplay(c.displayTitle);
                          setSearchQuery(c.displayTitle);
                          onSave(c.formattedValue, true);
                        }}
                        className={`text-left px-2 py-1 rounded text-xs font-mono flex items-center justify-between transition-colors ${
                          selectedValue.toLowerCase() ===
                          c.formattedValue.toLowerCase()
                            ? "bg-primary text-on-primary font-bold"
                            : "text-on-surface hover:bg-surface-container-high"
                        }`}
                      >
                        <span className="truncate">{c.displayTitle}</span>
                        <span
                          className={`text-[10px] ml-1 shrink-0 ${selectedValue.toLowerCase() === c.formattedValue.toLowerCase() ? "text-on-primary/80" : "text-on-surface-variant"}`}
                        >
                          {c.shortDisplay}
                        </span>
                      </button>
                    ))
                  : scaleResults.map((s) => {
                      const isSelected =
                        selectedValue.toLowerCase() ===
                        s.formattedValue.toLowerCase();
                      return (
                        <button
                          key={`${s.root}-${s.scaleId}-${s.position || "full"}`}
                          type="button"
                          onClick={() => {
                            setSelectedValue(s.formattedValue);
                            setSelectedDisplay(s.displayTitle);
                            setSearchQuery(s.displayTitle);
                            onSave(s.formattedValue, true);
                          }}
                          className={`text-left px-2 py-1 rounded text-xs font-mono flex items-center justify-between transition-colors ${
                            isSelected
                              ? "bg-primary text-on-primary font-bold"
                              : "text-on-surface hover:bg-surface-container-high"
                          }`}
                        >
                          <span className="truncate">{s.displayTitle}</span>
                          {s.position ? (
                            <span
                              className={`text-[9px] px-1 py-0.2 rounded font-mono ml-1 shrink-0 ${
                                isSelected
                                  ? "bg-black/25 text-on-primary"
                                  : "bg-primary/15 text-primary"
                              }`}
                            >
                              Pos {s.position}
                            </span>
                          ) : s.displayTitle.includes("(Full Scale)") ? (
                            <span
                              className={`text-[9px] px-1 py-0.2 rounded font-mono ml-1 shrink-0 ${
                                isSelected
                                  ? "bg-black/25 text-on-primary/90"
                                  : "bg-surface-container-highest text-on-surface-variant"
                              }`}
                            >
                              Full
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
              </div>
            </div>
          )}

          {(active.tool === "timer" || active.tool === "time") && (
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">
                Duration
              </label>
              <input
                type="text"
                value={minutesStr}
                onChange={(e) => {
                  const val = e.target.value;
                  setMinutesStr(val);
                  if (val) {
                    saveTimer(val);
                  }
                }}
                onBlur={() => {
                  const durationMinutes = parseDurationMinutes(minutesStr);
                  if (durationMinutes === undefined) {
                    setMinutesStr("5");
                    saveTimer("5");
                  } else if (durationMinutes > MAX_TIMER_DURATION_MINUTES) {
                    setMinutesStr(String(MAX_TIMER_DURATION_MINUTES));
                    saveTimer(String(MAX_TIMER_DURATION_MINUTES));
                  }
                }}
                placeholder="Up to 180 minutes"
                className="bg-surface-container-lowest px-2 py-1.5 rounded text-sm text-on-surface border border-outline-variant/50 focus:border-primary outline-none font-mono"
                autoFocus
              />
              <span className="text-[10px] text-on-surface-variant font-mono">
                Maximum: 180 minutes
              </span>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
