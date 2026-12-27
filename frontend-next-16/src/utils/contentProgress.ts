// Anonymous, device-local progress for the /content course tree.
// Completed lessons + the last visited lesson live in localStorage; components
// listen for the custom event below to stay in sync within a tab.

import type { Series } from "@/data/courseCatalog";

const KEY = "hanabira_content_progress_v1";
export const PROGRESS_EVENT = "hanabira-content-progress";

export type LastVisited = {
  seriesId: string;
  lessonHref: string;
  lessonTitle: string;
  seriesTitle: string;
  at: number;
};

type ProgressState = {
  completed: Record<string, true>; // key = lesson href (unique across the tree)
  lastVisited?: LastVisited;
};

const read = (): ProgressState => {
  if (typeof window === "undefined") return { completed: {} };
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object" && parsed.completed)
      return parsed as ProgressState;
  } catch {
    /* corrupted state - start fresh */
  }
  return { completed: {} };
};

const write = (state: ProgressState) => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(PROGRESS_EVENT));
  } catch {
    /* storage full / private mode - progress is best-effort */
  }
};

export const isLessonCompleted = (href: string): boolean =>
  Boolean(read().completed[href]);

export const toggleLessonCompleted = (href: string): boolean => {
  const state = read();
  if (state.completed[href]) delete state.completed[href];
  else state.completed[href] = true;
  write(state);
  return Boolean(state.completed[href]);
};

export const markLessonVisited = (visit: Omit<LastVisited, "at">) => {
  const state = read();
  state.lastVisited = { ...visit, at: Date.now() };
  write(state);
};

export const getLastVisited = (): LastVisited | undefined => read().lastVisited;

export const seriesProgress = (
  series: Series
): { done: number; total: number } => {
  const completed = read().completed;
  const done = series.lessons.filter((l) => completed[l.href]).length;
  return { done, total: series.lessons.length };
};

export const completedCount = (): number =>
  Object.keys(read().completed).length;
