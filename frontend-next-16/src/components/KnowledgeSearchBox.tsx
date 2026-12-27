"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";

interface SearchResult {
  id: string;
  word: string;
  reading: string;
  meaning: string;
  status: string;
  jlptLevel: string | null;
}

interface KnowledgeSearchBoxProps {
  /** All nodes in the graph (unfiltered raw data) */
  nodes: SearchResult[];
  /** Called when user selects a word - parent should focus/zoom to it */
  onSelect: (word: string) => void;
}

export default function KnowledgeSearchBox({ nodes, onSelect }: KnowledgeSearchBoxProps) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    if (query.trim().length === 0) return [];
    const q = query.toLowerCase();
    return nodes.filter((n) =>
      n.word.includes(q) ||
      (n.reading && n.reading.toLowerCase().includes(q)) ||
      (n.meaning && n.meaning.toLowerCase().includes(q))
    ).slice(0, 20);
  }, [query, nodes]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query]);

  const handleSelect = useCallback((word: string) => {
    onSelect(word);
    setQuery("");
    setIsOpen(false);
    inputRef.current?.blur();
  }, [onSelect]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIdx((prev) => Math.min(prev + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIdx((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter" && results.length > 0) {
      e.preventDefault();
      handleSelect(results[highlightIdx].word);
    } else if (e.key === "Escape") {
      setIsOpen(false);
      inputRef.current?.blur();
    }
  }, [results, highlightIdx, handleSelect]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (listRef.current) {
      const el = listRef.current.children[highlightIdx] as HTMLElement;
      if (el) el.scrollIntoView({ block: "nearest" });
    }
  }, [highlightIdx]);

  const STATUS_DOT: Record<string, string> = {
    known: "bg-emerald-400",
    seen: "bg-amber-400",
    unknown: "bg-gray-400",
  };

  const JLPT_BADGE: Record<string, string> = {
    N5: "text-sky-600 dark:text-[#88c0d0]",
    N4: "text-emerald-600 dark:text-[#a3be8c]",
    N3: "text-amber-600 dark:text-[#ebcb8b]",
    N2: "text-orange-600 dark:text-[#d08770]",
    N1: "text-rose-600 dark:text-[#bf616a]",
  };

  return (
    <div className="relative">
      <div className="relative">
        <div className="pointer-events-none absolute inset-y-0 left-0 pl-3 flex items-center">
          <svg className="w-3.5 h-3.5 text-gray-400 dark:text-[#81a1c1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onBlur={() => {
            // Small delay so click on result registers
            setTimeout(() => setIsOpen(false), 200);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search words…"
          className="w-48 lg:w-56 pl-9 pr-3 py-2 rounded-xl text-xs bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-sm text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-[#88c0d0]/40 focus:border-[#88c0d0] transition-all"
        />
        {query && (
          <button
            onClick={() => { setQuery(""); setIsOpen(false); }}
            title="Clear search"
            className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
          >
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {/* Dropdown */}
      {isOpen && results.length > 0 && (
        <div
          ref={listRef}
          className="absolute top-full mt-1 left-0 w-72 max-h-60 overflow-y-auto rounded-xl bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-xl z-50"
        >
          {results.map((r, i) => (
            <button
              key={r.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSelect(r.word)}
              className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors ${
                i === highlightIdx
                  ? "bg-[#5e81ac]/10 dark:bg-[#5e81ac]/20"
                  : "hover:bg-gray-50 dark:hover:bg-[#434c5e]"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${STATUS_DOT[r.status] || STATUS_DOT.unknown}`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">{r.word}</span>
                  {r.reading && (
                    <span className="text-xs text-gray-400 dark:text-[#81a1c1]">{r.reading}</span>
                  )}
                </div>
                {r.meaning && (
                  <div className="text-xs text-gray-500 dark:text-[#81a1c1] truncate">{r.meaning}</div>
                )}
              </div>
              {r.jlptLevel && (
                <span className={`text-[10px] font-semibold flex-shrink-0 ${JLPT_BADGE[r.jlptLevel] || ""}`}>
                  {r.jlptLevel}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* No results message */}
      {isOpen && query.trim().length > 0 && results.length === 0 && (
        <div className="absolute top-full mt-1 left-0 w-72 rounded-xl bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-xl z-50 p-3">
          <div className="text-xs text-gray-500 dark:text-[#81a1c1] text-center">
            No matching words found
          </div>
        </div>
      )}
    </div>
  );
}
