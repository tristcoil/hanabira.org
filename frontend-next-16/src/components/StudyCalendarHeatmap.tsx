"use client";

/**
 * The study calendar (Progress › Your streak › Days). Keys are UTC days, the
 * same days the server credits (progress/localDate.ts), so today's study
 * lights today's cell in every timezone. The newest week sits at the right
 * edge: 20 weeks on phones, 26 from sm up, never a sideways scroll. Days the
 * streak kept without study (a repair, a freeze, a vacation) are marked by
 * shape as well as colour, the legend lists only states that occur, and an
 * "Earlier years" picker shows any past year as two half-year grids.
 * Tapping a day (or moving with the arrow keys) names it in a caption.
 */

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  DAY_STATE_LABEL,
  addDays,
  dayState,
  formatDay,
  recentWeeks,
  weeksBetween,
  yearOf,
  type DayState,
  type StreakMarks,
} from "@/features/dashboard/progress/localDate";

interface StudyCalendarHeatmapProps {
  marks: StreakMarks;
  /** UTC day key of today. */
  today: string;
}

const RECENT_WEEKS = 26;
/** Columns hidden below sm, so 20 weeks stay tappable at 320px. */
const PHONE_HIDDEN = 6;
const DAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];

/** One grid: week columns (Mondays) showing only the days in from..to. */
interface Grid {
  key: string;
  columns: string[];
  from: string;
  to: string;
  phoneHidden: number;
  caption?: string;
}

type Look = "active" | "saved" | "vacation" | "empty";

const LOOK: Record<DayState, Look> = {
  active: "active",
  repaired: "saved",
  frozen: "saved",
  vacation: "vacation",
  pending: "empty",
  missed: "empty",
  before: "empty",
  planned: "empty",
  future: "empty",
};

// Nord is too soft to tell three fills apart (dataviz check), so state is also shape:
// a filled cell, a ring with a dot, a dotted ring.
const CELL: Record<Look, string> = {
  active: "bg-green-500 dark:bg-[#a3be8c]",
  saved: "bg-gray-100 dark:bg-[#434c5e] ring-2 ring-inset ring-blue-500 dark:ring-[#88c0d0]",
  vacation: "bg-gray-100 dark:bg-[#434c5e] border-2 border-dotted border-yellow-600 dark:border-[#ebcb8b]",
  empty: "bg-gray-100 dark:bg-[#434c5e]",
};

const LEGEND: { look: Exclude<Look, "empty">; label: string }[] = [
  { look: "active", label: "Active" },
  { look: "saved", label: "Saved" },
  { look: "vacation", label: "Vacation" },
];

function Swatch({ look }: { look: Look }) {
  return (
    <span className={`relative inline-block h-3 w-3 rounded-[3px] ${CELL[look]}`} aria-hidden="true">
      {look === "saved" && <span className="absolute inset-0 m-auto h-1 w-1 rounded-full bg-blue-500 dark:bg-[#88c0d0]" />}
    </span>
  );
}

const monthOf = (key: string) => formatDay(key, "short").split(" ")[0];

/** Month names over the columns where a month starts, never closer than 3 columns. */
function monthLabels(columns: string[], from: string, to: string): (string | null)[] {
  const labels: (string | null)[] = columns.map(() => null);
  let last = -Infinity;
  columns.forEach((monday, c) => {
    for (let i = 0; i < 7; i++) {
      const day = addDays(monday, i);
      if (day < from || day > to || !day.endsWith("-01")) continue;
      if (c - last >= 3) {
        labels[c] = monthOf(day);
        last = c;
      }
      return;
    }
  });
  // the first column names its month when the next label is far enough away
  const firstLabel = labels.findIndex((l) => l !== null);
  if (columns.length && (firstLabel === -1 || firstLabel >= 3) && labels[0] === null) {
    const firstDay = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(columns[0], i)).find((d) => d >= from && d <= to);
    if (firstDay) labels[0] = monthOf(firstDay);
  }
  return labels;
}

function LabelRow({ columns, from, to, className }: { columns: string[]; from: string; to: string; className: string }) {
  const labels = monthLabels(columns, from, to);
  return (
    <div className={`gap-[2px] ${className}`} aria-hidden="true">
      <div className="w-7 shrink-0" />
      {columns.map((monday, c) => (
        <div key={monday} className="relative h-4 min-w-0 flex-1">
          {labels[c] && (
            <span className="absolute left-0 top-0 whitespace-nowrap text-xs leading-none text-gray-500 dark:text-[#81a1c1]">{labels[c]}</span>
          )}
        </div>
      ))}
    </div>
  );
}

export default function StudyCalendarHeatmap({ marks, today }: StudyCalendarHeatmapProps) {
  const [year, setYear] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const recent = useMemo(() => recentWeeks(today, RECENT_WEEKS), [today]);
  const firstYear = marks.first ? yearOf(marks.first) : null;
  const years = useMemo(() => {
    if (!marks.first || marks.first >= recent[0] || firstYear === null) return [];
    const out: number[] = [];
    for (let y = yearOf(today); y >= firstYear; y--) out.push(y);
    return out;
  }, [marks.first, recent, today, firstYear]);

  const grids: Grid[] = useMemo(() => {
    if (year === null) return [{ key: "recent", columns: recent, from: recent[0], to: today, phoneHidden: PHONE_HIDDEN }];
    const halves = [
      { from: `${year}-01-01`, to: `${year}-06-30`, caption: `January to June ${year}` },
      { from: `${year}-07-01`, to: `${year}-12-31`, caption: `July to December ${year}` },
    ];
    return halves
      .filter((h) => h.from <= today)
      .map((h) => {
        const to = h.to > today ? today : h.to;
        return { key: h.from, columns: weeksBetween(h.from, to), from: h.from, to, phoneHidden: 0, caption: h.caption };
      });
  }, [year, recent, today]);

  // what the visible days hold: the legend lists only these, and the summary counts them
  const { present, activeDays } = useMemo(() => {
    const looks = new Set<Look>();
    let active = 0;
    for (const grid of grids) {
      for (const monday of grid.columns) {
        for (let i = 0; i < 7; i++) {
          const day = addDays(monday, i);
          if (day < grid.from || day > grid.to) continue;
          const look = LOOK[dayState(day, marks, today)];
          looks.add(look);
          if (look === "active") active += 1;
        }
      }
    }
    return { present: looks, activeDays: active };
  }, [grids, marks, today]);

  const inView = (day: string) => grids.some((g) => day >= g.from && day <= g.to);
  const focusDay = selected && inView(selected) ? selected : grids[grids.length - 1].to;

  const moveTo = (day: string) => {
    const button = gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`);
    // hidden columns (phones) and days outside the view cannot take focus
    if (!button || button.offsetParent === null) return;
    button.focus();
    setSelected(day);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, day: string) => {
    const step: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
    if (event.key in step) {
      event.preventDefault();
      moveTo(addDays(day, step[event.key]));
    } else if (event.key === "Escape") {
      setSelected(null);
    }
  };

  const selectedState = selected && inView(selected) ? dayState(selected, marks, today) : null;
  const viewName = year === null ? "the last 26 weeks" : String(year);

  return (
    <div>
      {years.length > 0 && (
        <div className="mb-2 flex justify-end">
          <label className="sr-only" htmlFor="calendar-year">
            Show
          </label>
          <select
            id="calendar-year"
            value={year ?? ""}
            onChange={(e) => {
              setYear(e.target.value ? Number(e.target.value) : null);
              setSelected(null);
            }}
            className="h-10 rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-700 transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-[#4c566a] dark:bg-[#2e3440] dark:text-[#eceff4] dark:focus:border-[#88c0d0] dark:focus:ring-[#88c0d0]/20"
          >
            <option value="">Recent weeks</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      )}

      <p className="sr-only">
        {activeDays} active {activeDays === 1 ? "day" : "days"} in {viewName}.
      </p>

      <div ref={gridRef} role="group" aria-label={`Study calendar, ${viewName}`} className="space-y-4">
        {grids.map((grid) => (
          <div key={grid.key}>
            {grid.caption && <p className="mb-1 text-xs font-medium text-gray-600 dark:text-[#d8dee9]">{grid.caption}</p>}
            {grid.phoneHidden > 0 ? (
              <>
                <LabelRow columns={grid.columns.slice(grid.phoneHidden)} from={grid.from} to={grid.to} className="mb-1 flex sm:hidden" />
                <LabelRow columns={grid.columns} from={grid.from} to={grid.to} className="mb-1 hidden sm:flex" />
              </>
            ) : (
              <LabelRow columns={grid.columns} from={grid.from} to={grid.to} className="mb-1 flex" />
            )}
            <div className="flex gap-[2px]">
              <div className="grid w-7 shrink-0 grid-rows-7 gap-[2px]" aria-hidden="true">
                {DAY_LABELS.map((label, i) => (
                  <span key={i} className="flex items-center text-xs leading-none text-gray-500 dark:text-[#81a1c1]">
                    {label}
                  </span>
                ))}
              </div>
              {grid.columns.map((monday, c) => (
                <div key={monday} className={`${c < grid.phoneHidden ? "hidden sm:grid" : "grid"} min-w-0 flex-1 grid-rows-7 gap-[2px]`}>
                  {Array.from({ length: 7 }, (_, i) => {
                    const day = addDays(monday, i);
                    if (day < grid.from || day > grid.to) return <span key={day} className="aspect-square w-full" aria-hidden="true" />;
                    const state = dayState(day, marks, today);
                    const look = LOOK[state];
                    const isSelected = day === selected;
                    return (
                      <button
                        key={day}
                        type="button"
                        data-day={day}
                        tabIndex={day === focusDay ? 0 : -1}
                        aria-label={`${formatDay(day)}, ${DAY_STATE_LABEL[state]}`}
                        onClick={() => setSelected(day)}
                        onFocus={() => setSelected(day)}
                        onKeyDown={(e) => onKeyDown(e, day)}
                        className={`relative aspect-square w-full rounded-[3px] focus:outline-none ${CELL[look]} ${
                          isSelected
                            ? "outline outline-2 outline-offset-1 outline-gray-900 dark:outline-[#eceff4]"
                            : day === today
                              ? "outline outline-1 outline-offset-1 outline-indigo-400 dark:outline-[#88c0d0]"
                              : ""
                        }`}
                      >
                        {look === "saved" && (
                          <span className="absolute inset-0 m-auto h-1 w-1 rounded-full bg-blue-500 dark:bg-[#88c0d0]" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        {LEGEND.filter((item) => present.has(item.look)).map((item) => (
          <span key={item.look} className="inline-flex items-center gap-1.5 text-xs text-gray-600 dark:text-[#d8dee9]">
            <Swatch look={item.look} />
            {item.label}
          </span>
        ))}
      </div>
      <p aria-live="polite" className="mt-1 min-h-[1rem] text-xs text-gray-700 dark:text-[#d8dee9]">
        {selected && selectedState ? `${formatDay(selected, "long")} · ${DAY_STATE_LABEL[selectedState]}` : ""}
      </p>
    </div>
  );
}
