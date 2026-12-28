"use client";

import { memo } from "react";
import { Handle, Position } from "@xyflow/react";

// Status → border + dot color
const STATUS_STYLES: Record<string, { border: string; dot: string; label: string }> = {
  known:   { border: "border-emerald-400 dark:border-emerald-500", dot: "bg-emerald-400", label: "Known" },
  seen:    { border: "border-amber-400 dark:border-amber-500",     dot: "bg-amber-400",   label: "Seen" },
  unknown: { border: "border-gray-300 dark:border-[#4c566a]",      dot: "bg-gray-400",    label: "New" },
};

// JLPT → subtle background tint
const JLPT_STYLES: Record<string, { bg: string; badge: string }> = {
  N5: { bg: "bg-sky-50 dark:bg-[#5e81ac]/15",     badge: "bg-sky-100 text-sky-700 dark:bg-[#5e81ac]/40 dark:text-[#88c0d0]" },
  N4: { bg: "bg-emerald-50 dark:bg-[#a3be8c]/15",  badge: "bg-emerald-100 text-emerald-700 dark:bg-[#a3be8c]/40 dark:text-[#a3be8c]" },
  N3: { bg: "bg-amber-50 dark:bg-[#ebcb8b]/15",    badge: "bg-amber-100 text-amber-700 dark:bg-[#ebcb8b]/40 dark:text-[#ebcb8b]" },
  N2: { bg: "bg-orange-50 dark:bg-[#d08770]/15",   badge: "bg-orange-100 text-orange-700 dark:bg-[#d08770]/40 dark:text-[#d08770]" },
  N1: { bg: "bg-rose-50 dark:bg-[#bf616a]/15",     badge: "bg-rose-100 text-rose-700 dark:bg-[#bf616a]/40 dark:text-[#bf616a]" },
};

interface KnowledgeNodeData {
  word: string;
  reading: string;
  meaning: string;
  status: "unknown" | "seen" | "known";
  jlptLevel: string | null;
  connectionCount: number;
  sentenceCount: number;
  isSelected?: boolean;
  isNew?: boolean;
}

function KnowledgeNode({ data }: { data: KnowledgeNodeData }) {
  const statusStyle = STATUS_STYLES[data.status] || STATUS_STYLES.unknown;
  const jlptStyle = data.jlptLevel ? JLPT_STYLES[data.jlptLevel] : null;

  return (
    <div
      className={`
        px-3 py-2.5 rounded-xl shadow-md border-2 transition-all min-w-[120px] max-w-[180px]
        ${statusStyle.border}
        ${jlptStyle ? jlptStyle.bg : "bg-white dark:bg-[#3b4252]"}
        ${data.isSelected ? "ring-2 ring-offset-1 ring-indigo-500 dark:ring-[#88c0d0] shadow-lg scale-105" : ""}
        ${data.isNew ? "animate-pulse-glow" : ""}
        hover:shadow-lg cursor-pointer
      `}
    >
      {/* Word (large) */}
      <div className="text-center">
        <div className="text-lg font-bold text-gray-900 dark:text-[#eceff4] leading-tight">
          {data.word}
        </div>

        {/* Reading (small) */}
        {data.reading && (
          <div className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5">
            {data.reading}
          </div>
        )}

        {/* Meaning (truncated) */}
        {data.meaning && (
          <div className="text-xs text-gray-600 dark:text-[#d8dee9] mt-0.5 truncate">
            {data.meaning}
          </div>
        )}

        {/* Mined indicator */}
        {data.sentenceCount > 0 && (
          <div className="flex items-center justify-center gap-0.5 mt-0.5">
            <svg className="w-2.5 h-2.5 text-[#a3be8c]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <span className="text-[10px] text-[#a3be8c] dark:text-[#a3be8c]">
              {data.sentenceCount} {data.sentenceCount === 1 ? "sentence" : "sentences"}
            </span>
          </div>
        )}
      </div>

      {/* Bottom row: status dot + JLPT badge + connections */}
      <div className="flex items-center justify-between mt-1.5 gap-1">
        <div className="flex items-center gap-1">
          <span className={`w-2 h-2 rounded-full ${statusStyle.dot}`} />
          <span className="text-[10px] text-gray-500 dark:text-[#81a1c1]">
            {statusStyle.label}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {data.jlptLevel && jlptStyle && (
            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-md ${jlptStyle.badge}`}>
              {data.jlptLevel}
            </span>
          )}
          {data.isNew && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-600 dark:bg-[#b48ead]/30 dark:text-[#b48ead]">
              NEW
            </span>
          )}
          {data.connectionCount > 0 && (
            <span className="text-[10px] text-gray-400 dark:text-[#81a1c1]">
              {/* Link icon */}
              <svg className="w-2.5 h-2.5 inline mr-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              {data.connectionCount}
            </span>
          )}
        </div>
      </div>

      <Handle
        type="target"
        position={Position.Top}
        className="!w-2 !h-2 !bg-[#88c0d0] !border-0 !-top-1"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-2 !h-2 !bg-[#88c0d0] !border-0 !-bottom-1"
      />
    </div>
  );
}

export default memo(KnowledgeNode);
