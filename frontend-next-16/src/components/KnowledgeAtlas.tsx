"use client";

import { useMemo, useState } from "react";

export interface District {
  id: string;
  /* "ego" districts are built client-side for a word's neighbourhood -
     they are never returned by the atlas, only passed to the graph view. */
  type: "kanji" | "level" | "ego";
  label: string;
  reading: string;
  total: number;
  known: number;
  seen: number;
  unknown: number;
  preview: string[];
}

type Lens = "finishing" | "untouched" | "done" | "all";

const LENSES: { key: Lens; label: string; hint: string }[] = [
  { key: "finishing", label: "Worth finishing", hint: "Started, not yet complete" },
  { key: "untouched", label: "Untouched", hint: "Nothing known here yet" },
  { key: "done", label: "Finished", hint: "Every word known" },
  { key: "all", label: "All", hint: "Every district" },
];

const PAGE = 48;

function lensOf(d: District): Lens {
  if (d.known === 0) return "untouched";
  if (d.known === d.total) return "done";
  return "finishing";
}

/* ─── One district card. The glyph is the only element that gets visual
       care; counts and readings recede, previews wait for hover. ─── */
function DistrictCard({ d, onOpen }: { d: District; onOpen: (d: District) => void }) {
  const knownPct = (d.known / d.total) * 100;
  const seenPct = (d.seen / d.total) * 100;

  return (
    <button
      onClick={() => onOpen(d)}
      data-district={d.id}
      title={`${d.label} · ${d.known} of ${d.total} known${d.preview.length ? ` · ${d.preview.join(" ")}` : ""}`}
      className="group relative flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
    >
      {d.type === "kanji" ? (
        <span className="text-4xl font-bold leading-none text-gray-900 dark:text-[#eceff4]">
          {d.label}
        </span>
      ) : (
        <span className="flex h-[36px] items-center text-lg font-semibold text-gray-600 dark:text-[#d8dee9]">
          {d.label}
        </span>
      )}

      {/* Completion: known / seen / remaining */}
      <div className="flex w-full h-1 rounded-full overflow-hidden bg-gray-200 dark:bg-[#434c5e]">
        <div className="bg-emerald-400 dark:bg-[#a3be8c]" style={{ width: `${knownPct}%` }} />
        <div className="bg-amber-400 dark:bg-[#ebcb8b]" style={{ width: `${seenPct}%` }} />
      </div>

      <span className="text-[10px] tabular-nums text-gray-400 dark:text-[#81a1c1]">
        {d.known}/{d.total}
      </span>

      {/* Deferred detail: the words behind the glyph, on intent only */}
      {d.preview.length > 0 && (
        <span className="hidden md:block absolute -bottom-1 left-1 right-1 translate-y-full opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none text-[10px] leading-tight text-center text-gray-500 dark:text-[#81a1c1] bg-white/95 dark:bg-[#3b4252]/95 rounded px-1 py-0.5 truncate z-10">
          {d.reading ? `${d.reading} · ` : ""}
          {d.preview.join(" ")}
        </span>
      )}
    </button>
  );
}

interface Props {
  districts: District[];
  totalWords: number;
  onOpenDistrict: (d: District) => void;
}

export default function KnowledgeAtlas({ districts, totalWords, onOpenDistrict }: Props) {
  const [query, setQuery] = useState("");
  const [lens, setLens] = useState<Lens>("finishing");
  const [shown, setShown] = useState(PAGE);

  const counts = useMemo(() => {
    const c: Record<Lens, number> = { finishing: 0, untouched: 0, done: 0, all: districts.length };
    for (const d of districts) c[lensOf(d)] += 1;
    return c;
  }, [districts]);

  /* An empty "Worth finishing" shelf would read as an empty page, so fall
     back to whichever lens actually has districts in it. */
  const effectiveLens: Lens =
    counts[lens] > 0 ? lens : counts.finishing > 0 ? "finishing" : "all";

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return districts.filter((d) => {
      if (effectiveLens !== "all" && lensOf(d) !== effectiveLens) return false;
      if (!q) return true;
      return (
        d.label.toLowerCase().includes(q) ||
        d.reading.toLowerCase().includes(q) ||
        d.preview.some((w) => w.toLowerCase().includes(q))
      );
    });
  }, [districts, effectiveLens, query]);

  const page = visible.slice(0, shown);

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Why the view changed - stated once, quietly */}
        <div className="mb-5">
          <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
            {totalWords.toLocaleString()} words · {districts.length.toLocaleString()} districts
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1] max-w-2xl">
            Your vocabulary is past the point where one graph stays readable. It is
            grouped here by shared kanji - open a district to see it as a map.
          </p>
        </div>

        {/* Controls: lens chips + search */}
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <div className="flex flex-wrap gap-1.5">
            {LENSES.filter((l) => counts[l.key] > 0).map((l) => {
              const active = effectiveLens === l.key;
              return (
                <button
                  key={l.key}
                  onClick={() => { setLens(l.key); setShown(PAGE); }}
                  title={l.hint}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    active
                      ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                      : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                  }`}
                >
                  {l.label}
                  <span className="ml-1.5 text-gray-400 dark:text-[#81a1c1] font-normal">
                    {counts[l.key]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative rounded-md shadow-sm ml-auto">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <svg className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }}
              placeholder="Find a kanji or word…"
              aria-label="Search districts"
              className="block w-44 sm:w-56 rounded-md py-1.5 pl-10 pr-8 text-sm border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="bg-gray-50 dark:bg-[#2e3440] rounded-md p-6 text-center">
            <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
              No district matches “{query}”.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-2 sm:gap-3">
              {page.map((d) => (
                <DistrictCard key={d.id} d={d} onOpen={onOpenDistrict} />
              ))}
            </div>

            {shown < visible.length && (
              <div className="mt-6 flex justify-center">
                <button
                  onClick={() => setShown((s) => s + PAGE)}
                  className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                >
                  Show more
                  <span className="ml-1.5 text-gray-400 dark:text-[#81a1c1]">
                    {visible.length - shown} left
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
