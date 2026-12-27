"use client";

import { useState } from "react";
import type { MapComplexity } from "@/components/MapComplexityToggle";

const EDGE_TYPES = [
  { key: "shared_kanji",   label: "Shared Kanji",   color: "#5e81ac", tier: "basic" as const },
  { key: "compound",       label: "Compound",        color: "#81a1c1", tier: "basic" as const },
  { key: "synonym",        label: "Synonym",         color: "#a3be8c", tier: "standard" as const },
  { key: "antonym",        label: "Antonym",         color: "#bf616a", tier: "standard" as const },
  { key: "shared_reading", label: "Shared Reading",  color: "#88c0d0", tier: "standard" as const },
];

const TIER_ORDER: Record<string, number> = { basic: 0, standard: 1 };

const STATUS_ITEMS = [
  { label: "Known",  dot: "bg-emerald-400" },
  { label: "Seen",   dot: "bg-amber-400" },
  { label: "New",    dot: "bg-gray-400" },
];

interface EdgeLegendProps {
  lang?: "jp";
  complexity: MapComplexity;
  activeEdgeTypes?: Set<string>;
  onToggleEdgeType?: (key: string) => void;
}

export default function EdgeLegend({ lang = "jp", complexity, activeEdgeTypes, onToggleEdgeType }: EdgeLegendProps) {
  const [isOpen, setIsOpen] = useState(false);
  const visibleEdges = EDGE_TYPES.filter((e) => TIER_ORDER[e.tier] <= TIER_ORDER[complexity]);
  const isInteractive = Boolean(activeEdgeTypes && onToggleEdgeType);
  const activeCount = activeEdgeTypes ? visibleEdges.filter((e) => activeEdgeTypes.has(e.key)).length : visibleEdges.length;

  return (
    <div className="absolute bottom-4 left-4 z-10">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-md text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
      >
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
        </svg>
        Legend
        {isInteractive && (
          <span className="text-[10px] text-gray-400 dark:text-[#81a1c1]">
            {activeCount}/{visibleEdges.length}
          </span>
        )}
        <svg
          className={`w-3 h-3 transition-transform ${isOpen ? "rotate-180" : ""}`}
          fill="none" stroke="currentColor" viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
        </svg>
      </button>

      {isOpen && (
        <div className="mt-2 p-3 rounded-xl bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-lg min-w-[210px]">
          {/* Edge types - clickable toggles */}
          <div className="mb-3">
            <div className="flex items-center justify-between mb-1.5">
              <h4 className="text-[10px] font-semibold text-gray-400 dark:text-[#81a1c1] uppercase tracking-wider">
                Connections
              </h4>
              {isInteractive && (
                <button
                  onClick={() => {
                    if (!onToggleEdgeType) return;
                    const allOn = visibleEdges.every((e) => activeEdgeTypes!.has(e.key));
                    if (allOn) {
                      // Turn off all except basic two
                      visibleEdges.forEach((e) => {
                        if (e.key !== "shared_kanji" && e.key !== "compound" && activeEdgeTypes!.has(e.key)) {
                          onToggleEdgeType(e.key);
                        }
                      });
                    } else {
                      visibleEdges.forEach((e) => {
                        if (!activeEdgeTypes!.has(e.key)) onToggleEdgeType(e.key);
                      });
                    }
                  }}
                  className="text-[10px] text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
                >
                  {visibleEdges.every((e) => activeEdgeTypes!.has(e.key)) ? "Show fewer" : "Show all"}
                </button>
              )}
            </div>
            {isInteractive && (
              <p className="text-[10px] text-gray-400 dark:text-[#81a1c1] mb-2 italic">
                Click to toggle edge types
              </p>
            )}
            <div className="space-y-0.5">
              {visibleEdges.map((edge) => {
                const isActive = activeEdgeTypes ? activeEdgeTypes.has(edge.key) : true;
                return (
                  <button
                    key={edge.key}
                    onClick={() => onToggleEdgeType?.(edge.key)}
                    className={`flex items-center gap-2 w-full px-1.5 py-1 rounded-md transition-all text-left ${
                      isInteractive ? "hover:bg-gray-50 dark:hover:bg-[#434c5e] cursor-pointer" : "cursor-default"
                    } ${isActive ? "" : "opacity-30"}`}
                  >
                    <div
                      className={`w-5 h-0.5 rounded-full transition-opacity ${isActive ? "" : "opacity-30"}`}
                      style={{ backgroundColor: edge.color }}
                    />
                    <span className={`text-[11px] transition-colors ${
                      isActive
                        ? "text-gray-700 dark:text-[#d8dee9]"
                        : "text-gray-400 dark:text-[#81a1c1] line-through"
                    }`}>
                      {edge.label}
                    </span>
                    {isInteractive && (
                      <span className="ml-auto">
                        {isActive ? (
                          <svg className="w-3 h-3 text-[#a3be8c]" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        ) : (
                          <div className="w-3 h-3 rounded border border-gray-300 dark:border-[#4c566a]" />
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Divider */}
          <div className="border-t border-gray-100 dark:border-[#4c566a] my-2" />

          {/* Node statuses */}
          <div>
            <h4 className="text-[10px] font-semibold text-gray-400 dark:text-[#81a1c1] uppercase tracking-wider mb-1.5">
              Word Status
            </h4>
            <div className="space-y-1.5">
              {STATUS_ITEMS.map((item) => (
                <div key={item.label} className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full border-2 ${item.dot} border-current`} style={{ borderColor: "transparent" }} />
                  <span className="text-[11px] text-gray-700 dark:text-[#d8dee9]">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
