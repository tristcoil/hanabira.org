"use client";

import { useEffect, useRef } from "react";

interface ContextMenuPosition {
  x: number;
  y: number;
  word: string;
  nodeStatus: string;
}

interface NodeContextMenuProps {
  position: ContextMenuPosition | null;
  onClose: () => void;
  onViewDetails: (word: string) => void;
  onChangeStatus: (word: string, status: string) => void;
  /** Omitted where there is no relations page. */
  onExploreRelations?: (word: string) => void;
  /* Absent on views where a neighbourhood makes no sense (nothing to leave to) */
  onShowNeighbourhood?: (word: string) => void;
}

const STATUS_OPTIONS = [
  { status: "known",   label: "Mark as Known",   dot: "bg-emerald-400", icon: "M5 13l4 4L19 7" },
  { status: "seen",    label: "Mark as Seen",    dot: "bg-amber-400",   icon: "M15 12a3 3 0 11-6 0 3 3 0 016 0z" },
  { status: "unknown", label: "Mark as New",     dot: "bg-gray-400",    icon: "M12 6v6m0 0v6m0-6h6m-6 0H6" },
];

export default function NodeContextMenu({
  position,
  onClose,
  onViewDetails,
  onChangeStatus,
  onExploreRelations,
  onShowNeighbourhood,
}: NodeContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!position) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    // Defer so the opening click doesn't immediately close it
    const timeout = setTimeout(() => {
      document.addEventListener("mousedown", handler);
    }, 10);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener("mousedown", handler);
    };
  }, [position, onClose]);

  // Close on Escape
  useEffect(() => {
    if (!position) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [position, onClose]);

  if (!position) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(position.word).catch(() => {});
    onClose();
  };

  // Clamp menu position to keep it within the viewport
  const menuWidth = 220;
  const menuHeight = onShowNeighbourhood ? 316 : 280;
  const clampedX = Math.min(position.x, window.innerWidth - menuWidth - 8);
  const clampedY = Math.min(position.y, window.innerHeight - menuHeight - 8);

  return (
    <div
      ref={menuRef}
      className="fixed z-50 min-w-[200px] py-1.5 rounded-xl bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-2xl"
      style={{ left: Math.max(8, clampedX), top: Math.max(8, clampedY) }}
    >
      {/* Word header */}
      <div className="px-3 py-2 border-b border-gray-100 dark:border-[#4c566a]">
        <div className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
          {position.word}
        </div>
      </div>

      {/* Actions */}
      <div className="py-1">
        <button
          onClick={() => { onViewDetails(position.word); onClose(); }}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
        >
          <svg className="w-3.5 h-3.5 text-gray-400 dark:text-[#81a1c1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          View Details
        </button>

        {onShowNeighbourhood && (
          <button
            onClick={() => { onShowNeighbourhood(position.word); onClose(); }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
          >
            <svg className="w-3.5 h-3.5 text-gray-400 dark:text-[#81a1c1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 100-4 2 2 0 000 4zm0 0v12m0 0a2 2 0 100 4 2 2 0 000-4zm16-6a2 2 0 11-4 0 2 2 0 014 0zm-2 0H8" />
            </svg>
            Show Neighbourhood
          </button>
        )}

        {onExploreRelations && (
        <button
          onClick={() => { onExploreRelations(position.word); onClose(); }}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
        >
          <svg className="w-3.5 h-3.5 text-gray-400 dark:text-[#81a1c1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
          Explore Relations
        </button>
        )}

        <button
          onClick={handleCopy}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
        >
          <svg className="w-3.5 h-3.5 text-gray-400 dark:text-[#81a1c1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
          Copy Word
        </button>
      </div>

      {/* Status change section */}
      <div className="border-t border-gray-100 dark:border-[#4c566a] py-1">
        <div className="px-3 py-1">
          <span className="text-[10px] font-semibold text-gray-400 dark:text-[#81a1c1] uppercase tracking-wider">
            Change Status
          </span>
        </div>
        {STATUS_OPTIONS.map((opt) => {
          const isActive = position.nodeStatus === opt.status;
          return (
            <button
              key={opt.status}
              disabled={isActive}
              onClick={() => { onChangeStatus(position.word, opt.status); onClose(); }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs transition-colors ${
                isActive
                  ? "text-gray-400 dark:text-[#4c566a] cursor-default"
                  : "text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e]"
              }`}
            >
              <span className={`w-2.5 h-2.5 rounded-full ${opt.dot} ${isActive ? "opacity-40" : ""}`} />
              {opt.label}
              {isActive && (
                <span className="ml-auto text-[10px] text-gray-400 dark:text-[#81a1c1]">current</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
