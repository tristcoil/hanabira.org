"use client";

import React from "react";

interface KnowledgeFilterBarProps {
  jlptLevel: string | null;
  setJlptLevel: (v: string | null) => void;
  /** Hide the JLPT level filter. */
  hideJlpt?: boolean;
  statusFilter: string | null;
  setStatusFilter: (v: string | null) => void;
}

const JLPT_LEVELS = ["N5", "N4", "N3", "N2", "N1"];

const STATUS_OPTIONS = [
  { value: "known",   label: "Known",   dot: "bg-emerald-400" },
  { value: "seen",    label: "Seen",    dot: "bg-amber-400" },
  { value: "unknown", label: "New",     dot: "bg-gray-400" },
];

function FilterPill({ 
  active, onClick, children 
}: { 
  active: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`
        px-2.5 py-1 rounded-lg text-xs font-medium transition-all
        ${active
          ? "bg-[#5e81ac] text-white dark:bg-[#5e81ac] dark:text-[#eceff4] shadow-sm"
          : "bg-gray-100 text-gray-600 dark:bg-[#434c5e] dark:text-[#d8dee9] hover:bg-gray-200 dark:hover:bg-[#4c566a]"
        }
      `}
    >
      {children}
    </button>
  );
}

export default function KnowledgeFilterBar({
  jlptLevel, setJlptLevel,
  statusFilter, setStatusFilter,
  hideJlpt = false,
}: KnowledgeFilterBarProps) {
  return (
    <div className="rounded-lg px-3 py-1.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {/* JLPT Level */}
        {!hideJlpt && (<>
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-gray-500 dark:text-[#81a1c1] mr-1">JLPT</span>
          <FilterPill active={!jlptLevel} onClick={() => setJlptLevel(null)}>
            All
          </FilterPill>
          {JLPT_LEVELS.map((level) => (
            <FilterPill
              key={level}
              active={jlptLevel === level}
              onClick={() => setJlptLevel(jlptLevel === level ? null : level)}
            >
              {level}
            </FilterPill>
          ))}
        </div>

        {/* Divider */}
        <div className="hidden sm:block w-px h-6 bg-gray-200 dark:bg-[#4c566a]" />
        </>)}

        {/* Status */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-gray-500 dark:text-[#81a1c1] mr-1">Status</span>
          <FilterPill active={!statusFilter} onClick={() => setStatusFilter(null)}>
            All
          </FilterPill>
          {STATUS_OPTIONS.map((opt) => (
            <FilterPill
              key={opt.value}
              active={statusFilter === opt.value}
              onClick={() => setStatusFilter(statusFilter === opt.value ? null : opt.value)}
            >
              <span className="flex items-center gap-1">
                <span className={`w-1.5 h-1.5 rounded-full ${opt.dot}`} />
                {opt.label}
              </span>
            </FilterPill>
          ))}
        </div>
      </div>
    </div>
  );
}
