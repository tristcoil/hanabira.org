"use client";

import { memo } from "react";
import { Handle, Position } from "@xyflow/react";
import type { StudyLang } from "@/lib/studyLang";
import type { GrammarPointStatus } from "@/features/knowledge/grammarStatus";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";

// Difficulty → border + dot color
const DIFFICULTY_STYLES: Record<string, { border: string; dot: string; label: string }> = {
  easy:    { border: "border-emerald-400 dark:border-emerald-500", dot: "bg-emerald-400", label: "Easy" },
  medium:  { border: "border-amber-400 dark:border-amber-500",    dot: "bg-amber-400",   label: "Medium" },
  hard:    { border: "border-rose-400 dark:border-rose-500",       dot: "bg-rose-400",    label: "Hard" },
  unknown: { border: "border-gray-300 dark:border-[#4c566a]",     dot: "bg-gray-400",    label: "New" },
};

// JLPT → subtle background tint
const JLPT_STYLES: Record<string, { bg: string; badge: string }> = {
  N5: { bg: "bg-sky-50 dark:bg-[#5e81ac]/15",     badge: "bg-sky-100 text-sky-700 dark:bg-[#5e81ac]/40 dark:text-[#88c0d0]" },
  N4: { bg: "bg-emerald-50 dark:bg-[#a3be8c]/15",  badge: "bg-emerald-100 text-emerald-700 dark:bg-[#a3be8c]/40 dark:text-[#a3be8c]" },
  N3: { bg: "bg-amber-50 dark:bg-[#ebcb8b]/15",    badge: "bg-amber-100 text-amber-700 dark:bg-[#ebcb8b]/40 dark:text-[#ebcb8b]" },
  N2: { bg: "bg-orange-50 dark:bg-[#d08770]/15",   badge: "bg-orange-100 text-orange-700 dark:bg-[#d08770]/40 dark:text-[#d08770]" },
  N1: { bg: "bg-rose-50 dark:bg-[#bf616a]/15",     badge: "bg-rose-100 text-rose-700 dark:bg-[#bf616a]/40 dark:text-[#bf616a]" },
};

interface GrammarNodeData {
  jpPattern: string;
  title: string;
  shortExplanation: string;
  difficulty: string;
  jlptLevel: string | null;
  semanticCategories: string[];
  formationFamilies: string[];
  hasUserData?: boolean;
  /** The point's SRS state in the map's language; null = no card and no practice. */
  srsPoint?: GrammarPointStatus | null;
  srsLang?: StudyLang;
  isSelected?: boolean;
  isConnected?: boolean;
  dimmedBySelection?: boolean;
  isCrossLevel?: boolean;
}

function GrammarNode({ data }: { data: GrammarNodeData }) {
  const diffStyle = DIFFICULTY_STYLES[data.difficulty] || DIFFICULTY_STYLES.unknown;
  const jlptStyle = data.jlptLevel ? JLPT_STYLES[data.jlptLevel] : null;
  const noUserData = data.hasUserData === false;
  const dimmedBySelection = data.dimmedBySelection === true;
  const isCrossLevel = data.isCrossLevel === true;

  return (
    <div
      className={`
        relative px-3 py-2.5 rounded-xl min-w-[140px] max-w-[220px]
        transition-opacity duration-150
        ${isCrossLevel ? "border-2 border-dashed border-[#d08770] dark:border-[#d08770]" : `border-2 ${noUserData && !data.isSelected && !data.isConnected ? "border-gray-200 dark:border-[#4c566a]" : diffStyle.border}`}
        ${jlptStyle ? jlptStyle.bg : "bg-white dark:bg-[#3b4252]"}
        ${data.isSelected ? "ring-2 ring-offset-1 ring-indigo-500 dark:ring-[#88c0d0] shadow-lg" : "shadow-sm"}
        ${data.isConnected && !data.isSelected ? "ring-1 ring-[#88c0d0]/50" : ""}
        ${dimmedBySelection ? "opacity-20" : noUserData && !isCrossLevel ? "opacity-50" : "opacity-100"}
        hover:opacity-100 cursor-pointer
      `}
    >
      {/* SRS state - the shared grammar dot (due = accent ring, leech = red ring) */}
      {data.srsPoint && data.srsLang && (
        <GrammarStateDot
          title={data.title}
          lang={data.srsLang}
          point={data.srsPoint}
          className="absolute top-1.5 right-1.5"
        />
      )}

      {/* Japanese pattern (large) */}
      <div className="text-center">
        <div className="text-base font-bold text-gray-900 dark:text-[#eceff4] leading-tight">
          {data.jpPattern || data.title}
        </div>

        {/* Short explanation */}
        {data.shortExplanation && (
          <div className="text-[11px] text-gray-600 dark:text-[#d8dee9] mt-0.5 line-clamp-2 leading-tight">
            {data.shortExplanation}
          </div>
        )}

        {/* Semantic category badges */}
        {data.semanticCategories.length > 0 && (
          <div className="flex flex-wrap justify-center gap-0.5 mt-1">
            {data.semanticCategories.slice(0, 2).map((cat) => (
              <span
                key={cat}
                className="text-[9px] px-1.5 py-0.5 rounded-full bg-[#5e81ac]/15 text-[#5e81ac] dark:bg-[#5e81ac]/30 dark:text-[#88c0d0] font-medium"
              >
                {cat}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Bottom row: difficulty dot + JLPT badge */}
      <div className="flex items-center justify-between mt-1.5 gap-1">
        <div className="flex items-center gap-1">
          <span className={`w-2 h-2 rounded-full ${diffStyle.dot}`} />
          <span className="text-[10px] text-gray-500 dark:text-[#81a1c1]">
            {diffStyle.label}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {data.jlptLevel && jlptStyle && (
            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-md ${jlptStyle.badge}`}>
              {data.jlptLevel}
            </span>
          )}
          {data.formationFamilies.length > 0 && (
            <span className="text-[9px] text-gray-400 dark:text-[#81a1c1]">
              {data.formationFamilies[0]}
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

function areEqual(prev: { data: GrammarNodeData }, next: { data: GrammarNodeData }) {
  const p = prev.data;
  const n = next.data;
  return (
    p.isSelected === n.isSelected &&
    p.isConnected === n.isConnected &&
    p.dimmedBySelection === n.dimmedBySelection &&
    p.isCrossLevel === n.isCrossLevel &&
    p.difficulty === n.difficulty &&
    p.hasUserData === n.hasUserData &&
    p.srsPoint?.s === n.srsPoint?.s &&
    p.srsPoint?.due === n.srsPoint?.due &&
    p.srsPoint?.leech === n.srsPoint?.leech &&
    p.srsPoint?.weak === n.srsPoint?.weak &&
    p.jpPattern === n.jpPattern &&
    p.title === n.title &&
    p.jlptLevel === n.jlptLevel
  );
}

export default memo(GrammarNode, areEqual);
