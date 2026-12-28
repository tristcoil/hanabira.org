"use client";

import React, { useState } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { FuriganaText } from "@/components/grammar-quiz/furigana";

interface TreeNode {
  type?: string;
  value: string;
  translation?: string;
  children?: TreeNode[];
}

interface GrammarBreakdownProps {
  data: TreeNode;
  darkMode?: boolean;
  /** Japanese sentence: words carry furigana (when the reader has it switched on). */
  japanese?: boolean;
}

// Map a grammatical type to a pastel chip color (Nord palette in dark mode)
const typeChipClasses = (type: string | undefined, darkMode: boolean): string => {
  const t = (type || "").toLowerCase();
  if (t.includes("particle"))
    return darkMode ? "bg-[#b48ead]/20 text-[#b48ead]" : "bg-purple-50 text-purple-700";
  if (t.includes("verb"))
    return darkMode ? "bg-[#a3be8c]/20 text-[#a3be8c]" : "bg-emerald-50 text-emerald-700";
  if (t.includes("adj"))
    return darkMode ? "bg-[#ebcb8b]/20 text-[#ebcb8b]" : "bg-amber-50 text-amber-700";
  if (t.includes("noun") || t.includes("pronoun"))
    return darkMode ? "bg-[#88c0d0]/20 text-[#88c0d0]" : "bg-blue-50 text-blue-700";
  if (t.includes("sentence"))
    return darkMode ? "bg-[#5e81ac]/30 text-[#81a1c1]" : "bg-slate-100 text-slate-600";
  return darkMode ? "bg-[#4c566a]/40 text-[#d8dee9]" : "bg-slate-100 text-slate-600";
};

const prettyType = (type?: string) =>
  (type || "").replace(/_/g, " ");

interface RowProps {
  node: TreeNode;
  depth: number;
  darkMode: boolean;
  japanese: boolean;
}

const BreakdownRow: React.FC<RowProps> = ({ node, depth, darkMode, japanese }) => {
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  // Expand the first two levels by default; collapse deeper branches
  const [open, setOpen] = useState(depth < 2);

  return (
    <div>
      <button
        type="button"
        onClick={() => hasChildren && setOpen((v) => !v)}
        style={{ paddingLeft: `${depth * 16 + 12}px` }}
        className={`group flex w-full items-center gap-2.5 py-2.5 pr-3 text-left rounded-lg transition-colors ${
          hasChildren ? "cursor-pointer" : "cursor-default"
        } ${
          darkMode ? "hover:bg-[#434c5e]" : "hover:bg-slate-50"
        }`}
      >
        {/* Chevron for branches, dot for leaves */}
        {hasChildren ? (
          <ChevronRightIcon
            className={`h-4 w-4 flex-shrink-0 transition-transform ${open ? "rotate-90" : ""} ${
              darkMode ? "text-[#81a1c1]" : "text-slate-400"
            }`}
          />
        ) : (
          <span
            className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${
              darkMode ? "bg-[#4c566a]" : "bg-slate-300"
            }`}
          />
        )}

        {/* Word */}
        <span
          className={`font-medium ${depth === 0 ? "text-base" : "text-sm"} ${
            darkMode ? "text-[#eceff4]" : "text-slate-800"
          }`}
        >
          {japanese ? <FuriganaText text={node.value} /> : node.value}
        </span>

        {/* Type chip */}
        {node.type && (
          <span
            className={`hidden sm:inline-block text-[10px] font-medium uppercase tracking-wide px-1.5 py-0.5 rounded ${typeChipClasses(
              node.type,
              darkMode
            )}`}
          >
            {prettyType(node.type)}
          </span>
        )}

        {/* Translation */}
        {node.translation && (
          <span
            className={`ml-auto pl-2 text-xs italic text-right truncate ${
              darkMode ? "text-[#81a1c1]" : "text-slate-500"
            }`}
          >
            {node.translation}
          </span>
        )}
      </button>

      {open && hasChildren && (
        <div
          className={`ml-[19px] border-l ${
            darkMode ? "border-[#434c5e]" : "border-slate-100"
          }`}
        >
          {node.children!.map((child, idx) => (
            <BreakdownRow key={idx} node={child} depth={depth + 1} darkMode={darkMode} japanese={japanese} />
          ))}
        </div>
      )}
    </div>
  );
};

const GrammarBreakdown: React.FC<GrammarBreakdownProps> = ({ data, darkMode = false, japanese = false }) => {
  return (
    <div
      className={`rounded-2xl border shadow-sm overflow-hidden ${
        darkMode ? "bg-[#3b4252] border-[#4c566a]" : "bg-white border-slate-200"
      }`}
    >
      <div className="p-2 sm:p-3">
        <BreakdownRow node={data} depth={0} darkMode={darkMode} japanese={japanese} />
      </div>
    </div>
  );
};

export default GrammarBreakdown;
