"use client";

// Setup ("lobby") building blocks shared by the kanji and vocab quizzes.
// Bonsai layout: one hero card (focus item, mastery, Start), compact chip
// rows instead of labelled control blocks, and everything else in
// disclosures that remember whether the learner left them open.

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BoltIcon,
  ChevronDownIcon,
  Cog6ToothIcon,
  FireIcon,
  PlayIcon,
  QuestionMarkCircleIcon,
  TrophyIcon,
} from "@heroicons/react/24/solid";
import type { QuizStoreApi } from "./useQuizStore";

// ---- Settings (shared by every quiz page: one key, one shape) -------------

const SETTINGS_KEY = "hanabira_quiz_settings_v1";

export interface QuizSettings {
  sfxEnabled: boolean;
  autoAdvance: boolean;
}

const DEFAULT_SETTINGS: QuizSettings = { sfxEnabled: true, autoAdvance: true };

export function useQuizSettings() {
  const [settings, setSettings] = useState<QuizSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
    } catch {
      /* ignore */
    }
  }, []);
  const update = useCallback((patch: Partial<QuizSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);
  return [settings, update] as const;
}

const ToggleRow: React.FC<{ label: string; desc: string; on: boolean; onToggle: () => void }> = ({
  label,
  desc,
  on,
  onToggle,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    onClick={onToggle}
    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors text-left"
  >
    <span>
      <span className="block text-sm font-medium text-gray-800 dark:text-[#eceff4]">{label}</span>
      <span className="block text-xs text-gray-400 dark:text-[#81a1c1]">{desc}</span>
    </span>
    <span
      aria-hidden
      className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full transition-colors ${
        on ? "bg-indigo-600 dark:bg-[#5e81ac]" : "bg-gray-200 dark:bg-[#4c566a]"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${on ? "translate-x-4" : ""}`}
      />
    </span>
  </button>
);

// ---- Header ---------------------------------------------------------------

const iconBtn = (active: boolean) =>
  `inline-flex items-center justify-center w-10 h-10 rounded-lg transition-colors ${
    active
      ? "bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-600 dark:text-[#88c0d0]"
      : "text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] hover:bg-gray-50 dark:hover:bg-[#434c5e]"
  }`;

export const QuizHeader: React.FC<{
  title: string;
  /** Source of the header stats; `stats` overrides it (pages with their own XP, e.g. the dojo). */
  store?: QuizStoreApi;
  stats?: { xp: number; streak: number; best: number };
  /** Hidden mid-session: the session HUD carries the live numbers. */
  showStats?: boolean;
  /** Replaces the built-in sound/auto-advance toggles. */
  settingsContent?: React.ReactNode;
  settings?: QuizSettings;
  onSettings?: (patch: Partial<QuizSettings>) => void;
  help: React.ReactNode;
}> = ({ title, store, stats, showStats = true, settingsContent, settings, onSettings, help }) => {
  const [open, setOpen] = useState<"help" | "settings" | null>(null);
  const toggle = (p: "help" | "settings") => setOpen((v) => v === p ? null : p);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const st = store?.mounted ? store.stats : null;
  const s = stats
    ? { totalXP: stats.xp, dailyStreak: stats.streak, bestStreak: stats.best }
    : st
      ? { totalXP: st.totalXP, dailyStreak: st.dailyStreak, bestStreak: st.bestStreak }
      : null;
  return (
    <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg sticky top-0 z-40">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
        <h1 className="text-lg sm:text-2xl font-bold text-gray-900 dark:text-[#eceff4] truncate min-w-0">{title}</h1>
        <div className="flex items-center gap-1 flex-shrink-0">
          {showStats && (
          <div className="flex items-center gap-3 mr-1 text-sm font-semibold text-gray-700 dark:text-[#d8dee9] tabular-nums">
            <span className="flex items-center gap-1" title="Total XP">
              <BoltIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />
              {s?.totalXP ?? 0}
            </span>
            <span className="flex items-center gap-1" title="Day streak">
              <FireIcon className="w-4 h-4 text-orange-500 dark:text-[#d08770]" />
              {s?.dailyStreak ?? 0}
            </span>
            <span className="hidden sm:flex items-center gap-1" title="Best combo">
              <TrophyIcon className="w-4 h-4 text-amber-500 dark:text-[#ebcb8b]" />
              {s?.bestStreak ?? 0}
            </span>
          </div>
          )}
          {(["help", "settings"] as const).map((p) => (
            <div key={p} className="relative">
              <button
                type="button"
                onClick={() => toggle(p)}
                aria-haspopup="dialog"
                className={iconBtn(open === p)}
                aria-label={p === "help" ? "How to play" : "Settings"}
                aria-expanded={open === p}
                title={p === "help" ? "How to play" : "Settings"}
              >
                {p === "help" ? <QuestionMarkCircleIcon className="w-5 h-5" /> : <Cog6ToothIcon className="w-5 h-5" />}
              </button>
              {open === p && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setOpen(null)} aria-hidden="true" />
                  <div
                    className={`absolute right-0 mt-2 max-w-[calc(100vw-2rem)] z-50 rounded-2xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] shadow-xl ${
                      p === "help" ? "w-80 p-4 text-sm text-gray-600 dark:text-[#d8dee9] space-y-2" : "w-72 p-2"
                    }`}
                  >
                    {p === "help" ? (
                      help
                    ) : settingsContent ? (
                      settingsContent
                    ) : settings && onSettings ? (
                      <>
                        <ToggleRow
                          label="Sound effects"
                          desc="Feedback chimes"
                          on={settings.sfxEnabled}
                          onToggle={() => onSettings({ sfxEnabled: !settings.sfxEnabled })}
                        />
                        <ToggleRow
                          label="Auto-advance"
                          desc="Next question after a correct answer"
                          on={settings.autoAdvance}
                          onToggle={() => onSettings({ autoAdvance: !settings.autoAdvance })}
                        />
                      </>
                    ) : null}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </header>
  );
};

// ---- Hero card -------------------------------------------------------------

export const LobbyHero: React.FC<{
  /** The item Start is about - shown large, the card's one living accent. */
  focus?: { glyph: string; caption: string; label: string; href?: string };
  title: string;
  mastered: number;
  total: number;
  /** Chip rows. */
  children: React.ReactNode;
  startLabel: string;
  onStart: () => void;
  disabled?: boolean;
  loading?: boolean;
  error?: string | null;
  /** Re-runs a failed load; shown as a link beside the error. */
  onRetry?: () => void;
  /** A quiet secondary entry under Start (e.g. the mock exam). */
  footer?: React.ReactNode;
}> = ({ focus, title, mastered, total, children, startLabel, onStart, disabled, loading, error, onRetry, footer }) => {
  const pct = total ? Math.round((mastered / total) * 100) : 0;
  const Glyph = focus?.href ? "a" : "div";
  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] p-4 sm:p-6">
      <div className="flex items-center gap-4">
        {focus && (
          <Glyph
            {...(focus.href ? { href: focus.href, target: "_blank", rel: "noopener noreferrer", title: "Study it" } : {})}
            className="group flex-shrink-0 w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center transition-colors hover:bg-indigo-50 dark:hover:bg-[#434c5e]"
          >
            <span
              lang="ja"
              className={`font-bold text-gray-900 dark:text-[#eceff4] leading-none ${
                [...focus.glyph].length === 1 ? "text-5xl sm:text-6xl" : [...focus.glyph].length <= 3 ? "text-2xl sm:text-3xl" : "text-lg sm:text-xl"
              }`}
            >
              {focus.glyph}
            </span>
          </Glyph>
        )}
        <div className="min-w-0 flex-1">
          {focus && (
            <p className="text-xs text-gray-400 dark:text-[#81a1c1] truncate">
              {focus.label} · <span className="text-gray-600 dark:text-[#d8dee9]">{focus.caption}</span>
            </p>
          )}
          <p className="mt-0.5 text-lg font-medium text-gray-900 dark:text-[#eceff4] truncate">{title}</p>
          {total > 0 && (
          <div className="mt-2 flex items-center gap-2">
            <div className="flex-1 h-1.5 bg-gray-100 dark:bg-[#2e3440] rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-500 dark:bg-[#88c0d0] rounded-full transition-all duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="text-xs text-gray-500 dark:text-[#81a1c1] flex-shrink-0">
              {mastered}/{total} mastered
            </span>
          </div>
          )}
        </div>
      </div>

      <div className="mt-5 space-y-2.5">{children}</div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-[#bf616a]">
          {error}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="ml-2 font-medium text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
            >
              Retry
            </button>
          )}
        </p>
      )}

      <button
        type="button"
        onClick={onStart}
        disabled={disabled || loading}
        className={`mt-5 w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-medium text-sm transition-all ${
          disabled || loading
            ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
            : "bg-indigo-600 dark:bg-[#5e81ac] text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] shadow-md hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
        }`}
      >
        <PlayIcon className="w-4 h-4" />
        {loading ? "Preparing questions…" : disabled && !error ? "Loading…" : startLabel}
      </button>
      {footer && <div className="mt-3 flex justify-center">{footer}</div>}
    </div>
  );
};

// ---- Chips -----------------------------------------------------------------

/** One horizontal row: wraps on wide screens, scrolls sideways on phones. */
export const ChipRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  // A chosen chip past the phone's edge would be invisible - scroll it in.
  useEffect(() => {
    const row = ref.current;
    const active = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !active || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = Math.max(0, active.offsetLeft - row.clientWidth / 2 + active.offsetWidth / 2);
  });
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className="-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-1.5 overflow-x-auto sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,#000_85%,transparent)] sm:[mask-image:none]"
    >
      {children}
    </div>
  );
};

export const Chip: React.FC<{
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
  disabled?: boolean;
}> = ({ active, onClick, children, title, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    disabled={disabled}
    aria-pressed={active}
    className={`flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium border transition-colors whitespace-nowrap ${
      disabled
        ? "border-gray-100 dark:border-[#3b4252] text-gray-300 dark:text-[#4c566a] cursor-not-allowed"
        : active
          ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-indigo-400 dark:border-[#5e81ac] text-indigo-700 dark:text-[#88c0d0]"
          : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#5e81ac]"
    }`}
  >
    {children}
  </button>
);

export interface ModeOption<T extends string> {
  id: T;
  label: string;
  jp: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  disabledReason?: string | null;
}

/**
 * Mode chips + the selected mode's one-line description. The first
 * `primary` modes show; the rest sit behind "More" (the selected one always
 * shows). Unavailable modes are named in a line, not left as dead chips.
 */
export function ModeChips<T extends string>({
  options,
  value,
  onChange,
  primary = 5,
}: {
  options: ModeOption<T>[];
  value: T;
  onChange: (id: T) => void;
  primary?: number;
}) {
  const [more, setMore] = useState(false);
  const available = options.filter((o) => !o.disabledReason);
  const unavailable = options.filter((o) => o.disabledReason);
  const shown = more ? available : available.filter((o, i) => i < primary || o.id === value);
  const hidden = available.length - shown.length;
  const selected = options.find((o) => o.id === value);
  return (
    <div>
      <ChipRow label="Question type">
        {shown.map((m) => {
          const Icon = m.icon;
          return (
            <Chip key={m.id} active={m.id === value} onClick={() => onChange(m.id)} title={m.desc}>
              <Icon className="w-4 h-4" />
              {m.label}
            </Chip>
          );
        })}
        {hidden > 0 && (
          <Chip active={false} onClick={() => setMore(true)} title="More question types">
            More
            <span className="text-xs opacity-60">+{hidden}</span>
          </Chip>
        )}
      </ChipRow>
      {selected && (
        <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1]">
          <span lang="ja" className="text-indigo-600 dark:text-[#88c0d0] mr-1.5">
            {selected.jp}
          </span>
          {selected.desc}
        </p>
      )}
      {unavailable.length > 0 && (
        <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">
          Not for this set: {unavailable.map((u) => `${u.label} (${u.disabledReason})`).join(" · ")}
        </p>
      )}
    </div>
  );
}

/**
 * The grid of all word sets, opened from a "Words 1-100 ▾" chip and shown
 * under its chip row - nineteen N3 batches as chips would be a wall.
 */
export function SetGrid({
  options,
  value,
  active,
  onChange,
}: {
  /** `meta`: a quiet line under the label (e.g. "62/100" known); when any
   *  option has it, every option reserves the line so nothing shifts. */
  options: { id: number; label: string; meta?: React.ReactNode }[];
  value: number;
  /** Whether a set (rather than Smart Mix etc.) is the current source. */
  active: boolean;
  onChange: (id: number) => void;
}) {
  const withMeta = options.some((o) => o.meta !== undefined);
  return (
    <div role="listbox" aria-label="Word sets" className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 rounded-xl bg-gray-50 dark:bg-[#2e3440] p-2">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="option"
          aria-selected={active && o.id === value}
          onClick={() => onChange(o.id)}
          className={`px-2 py-2 rounded-lg text-sm tabular-nums transition-colors ${
            active && o.id === value
              ? "bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0] font-medium"
              : "bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#d8dee9] hover:bg-indigo-50 dark:hover:bg-[#434c5e]"
          }`}
        >
          {o.label}
          {withMeta && (
            <span className="block h-3.5 text-[10px] leading-[0.875rem] text-gray-400 dark:text-[#81a1c1]">{o.meta}</span>
          )}
        </button>
      ))}
    </div>
  );
}

// ---- Disclosure ------------------------------------------------------------

/** A collapsed card section; the open state is remembered per `id`. */
export const Disclosure: React.FC<{
  id: string;
  title: React.ReactNode;
  meta?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}> = ({ id, title, meta, icon: Icon, children }) => {
  const key = `quizDisclosure:${id}`;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      setOpen(localStorage.getItem(key) === "1");
    } catch {
      /* ignore */
    }
  }, [key]);
  const toggle = () =>
    setOpen((v) => {
      try {
        localStorage.setItem(key, v ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !v;
    });
  return (
    <section className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] overflow-hidden">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 sm:px-6 text-left hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0 text-sm font-medium text-gray-700 dark:text-[#d8dee9]">
          {Icon && <Icon className="w-4 h-4 flex-shrink-0 text-gray-400 dark:text-[#81a1c1]" />}
          <span className="truncate">{title}</span>
        </span>
        <span className="flex items-center gap-2 flex-shrink-0">
          {meta && <span className="text-xs text-gray-400 dark:text-[#81a1c1]">{meta}</span>}
          <ChevronDownIcon
            className={`w-4 h-4 text-gray-400 dark:text-[#81a1c1] transition-transform ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>
      {open && <div className="border-t border-gray-100 dark:border-[#4c566a]">{children}</div>}
    </section>
  );
};
