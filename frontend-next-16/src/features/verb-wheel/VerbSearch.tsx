"use client";

import { useEffect, useRef, useState } from "react";
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import type { Verb } from "@/app/japanese/conjugation-practice/conjugation";
import { classLabel, loadVerbIndex, rowToVerb, searchVerbs, type IndexRow } from "./lookup";

/** "Look up any verb" - kanji, kana, romaji or English. The index (~190 KB)
 *  loads on first focus, not with the page. */
export default function VerbSearch({ onPick, placeholder }: { onPick: (v: Verb, cls: string) => void; placeholder?: string }) {
  const [rows, setRows] = useState<IndexRow[] | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  const load = () => {
    if (!rows) void loadVerbIndex().then(setRows);
  };
  const hits = rows ? searchVerbs(rows, q) : [];

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (row: IndexRow) => {
    onPick(rowToVerb(row), row[2]);
    setQ("");
    setOpen(false);
  };

  return (
    <div ref={box} className="relative w-full max-w-md">
      <div className="relative rounded-full shadow-sm">
        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
          <MagnifyingGlassIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
        </span>
        <input
          type="search"
          value={q}
          onFocus={() => {
            load();
            setOpen(true);
          }}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, hits.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && hits[active]) {
              e.preventDefault();
              pick(hits[active]);
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder ?? "Look up any verb: 飲む, nomu, drink"}
          aria-label="Look up any verb"
          role="combobox"
          aria-expanded={open && hits.length > 0}
          aria-controls="verb-search-list"
          className="block w-full rounded-full py-2 pl-10 pr-9 text-sm border border-gray-300 dark:border-[#4c566a] bg-white/90 dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-transparent"
        />
        {q && (
          <button type="button" aria-label="Clear" onClick={() => setQ("")} className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]">
            <XMarkIcon className="h-4 w-4" />
          </button>
        )}
      </div>
      {open && q.trim() && (
        <ul
          id="verb-search-list"
          role="listbox"
          className="absolute z-30 mt-1 w-full max-h-80 overflow-y-auto rounded-lg bg-white dark:bg-[#3b4252] shadow-lg dark:border dark:border-[#4c566a] divide-y divide-gray-100 dark:divide-[#4c566a]"
        >
          {!rows && <li className="px-4 py-3 text-sm text-gray-500 dark:text-[#81a1c1]">Loading…</li>}
          {rows && hits.length === 0 && <li className="px-4 py-3 text-sm italic text-gray-500 dark:text-[#81a1c1]">No verb found - try the dictionary form (飲む, not 飲んで)</li>}
          {hits.map((row, i) => (
            <li key={`${row[0]}|${row[1]}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(row)}
                className={`w-full text-left px-4 py-2.5 flex items-baseline gap-3 ${i === active ? "bg-indigo-50 dark:bg-[#5e81ac]/30" : "hover:bg-gray-50 dark:hover:bg-[#434c5e]"}`}
              >
                <span lang="ja" className="text-lg text-gray-900 dark:text-[#eceff4]">
                  {row[4] ? row[1] : row[0]}
                </span>
                <span lang="ja" className="text-xs text-gray-500 dark:text-[#81a1c1]">
                  {row[1]}
                </span>
                <span className="text-sm text-gray-600 dark:text-[#d8dee9] truncate flex-1 min-w-0">{row[3]}</span>
                <span className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-[#81a1c1] shrink-0">{classLabel(row[2])}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
