"use client";

import React, { useEffect, useState } from "react";
import { Transition } from "@headlessui/react";
import { XMarkIcon } from "@heroicons/react/24/outline";

/* ────────────────────────────────────────────────────────────
 * ToolsDrawer
 * ───────────
 * Right slide-over housing the immersion page's secondary
 * surfaces (AI tools, insights, settings) so the default view
 * stays minimal. Same interaction pattern as the Progress
 * slide-over: backdrop click / Escape / ✕ to close.
 * Content is supplied per tab by the parent so state stays
 * where it already lives (YouTubeComponent).
 * ──────────────────────────────────────────────────────────── */

export type ToolsDrawerTab = {
  id: string;
  label: string;
  icon?: React.ReactNode;
  content: React.ReactNode;
};

interface ToolsDrawerProps {
  open: boolean;
  onClose: () => void;
  tabs: ToolsDrawerTab[];
  title?: string;
}

const TAB_STORAGE_KEY = "toolsDrawerTab";

const ToolsDrawer: React.FC<ToolsDrawerProps> = ({ open, onClose, tabs, title = "Tools & Insights" }) => {
  const [activeTabId, setActiveTabId] = useState<string>(() => {
    try {
      const saved = typeof window !== "undefined" ? window.localStorage.getItem(TAB_STORAGE_KEY) : null;
      return saved ?? tabs[0]?.id ?? "";
    } catch {
      return tabs[0]?.id ?? "";
    }
  });

  // Fall back to the first tab if the persisted one doesn't exist (e.g. KO
  // mode hides JA-only tabs).
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  const selectTab = (id: string) => {
    setActiveTabId(id);
    try { window.localStorage.setItem(TAB_STORAGE_KEY, id); } catch {}
  };

  // Close on Escape while open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <Transition show={open}>
      {/* Backdrop */}
      <Transition.Child
        as="div"
        enter="transition-opacity duration-200 ease-out"
        enterFrom="opacity-0"
        enterTo="opacity-100"
        leave="transition-opacity duration-150 ease-in"
        leaveFrom="opacity-100"
        leaveTo="opacity-0"
        className="fixed inset-0 bg-black/30 dark:bg-black/50 z-[60]"
        onClick={onClose}
      />
      {/* Slide-over panel */}
      <Transition.Child
        as="div"
        enter="transition-transform duration-300 ease-out"
        enterFrom="translate-x-full"
        enterTo="translate-x-0"
        leave="transition-transform duration-200 ease-in"
        leaveFrom="translate-x-0"
        leaveTo="translate-x-full"
        className="fixed inset-y-0 right-0 z-[70] w-full sm:w-[480px] lg:w-[640px] bg-white dark:bg-nord1 shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-nord1 border-b border-gray-200 dark:border-nord3">
          <h2 className="text-sm font-semibold text-gray-800 dark:text-nord6">{title}</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-nord2 transition-colors text-gray-500 dark:text-nord4"
            aria-label="Close tools panel"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Tab bar */}
        <div className="flex items-center gap-1 px-3 pt-2 border-b border-gray-200 dark:border-nord3 bg-white dark:bg-nord1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => selectTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-t-lg text-xs font-medium border-b-2 -mb-px transition-colors ${
                activeTab?.id === tab.id
                  ? "border-[#5e81ac] dark:border-[#88c0d0] text-[#5e81ac] dark:text-[#88c0d0]"
                  : "border-transparent text-gray-500 dark:text-nord4 hover:text-gray-700 dark:hover:text-nord6"
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">{activeTab?.content}</div>
      </Transition.Child>
    </Transition>
  );
};

export default ToolsDrawer;
