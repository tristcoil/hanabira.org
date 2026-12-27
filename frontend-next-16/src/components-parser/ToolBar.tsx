'use client';

import React, { useState, useEffect } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { useParserStore } from '@/features/parser/store';
import { lockPageScroll } from '@/lib/scrollLock';

interface Tool {
  id: string;
  label: string;
  icon: React.ReactNode;
  component: React.ReactNode;
  onActivate?: () => void;
}

interface ToolBarProps {
  tools: Tool[];
  activeToolId?: string | null;
  onToolChange?: (toolId: string | null) => void;
}

// Short display labels for the icon grid tiles
const SHORT_LABELS: Record<string, string> = {
  'Summary (JA)': 'Sum JA',
  'Summary (EN)': 'Sum EN',
  'Summary (KO)': 'Sum KO',
  'Key Phrases': 'Phrases',
  'Grammar': 'Grammar',
  'Idioms': 'Idioms',
  'Difficulty': 'Level',
  'Vocab List': 'Vocab',
  'Comprehension': 'Q & A',
  'Culture': 'Culture',
  'Style': 'Style',
  'Sentiment': 'Feel',
  'Translation': 'Trans.',
  'Side by Side': 'SbS',
  'Furigana': 'Furig.',
  'Kuroshiro': 'Kuro',
};

const ToolBar: React.FC<ToolBarProps> = ({ tools, activeToolId, onToolChange }) => {
  const [internalActiveTool, setInternalActiveTool] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const storeActiveToolId = useParserStore((s) => s.activeToolId);
  const storeSetActiveTool = useParserStore((s) => s.setActiveTool);

  const activeTool = activeToolId !== undefined ? activeToolId : (storeActiveToolId ?? internalActiveTool);
  const setActiveTool = onToolChange !== undefined ? onToolChange : (storeSetActiveTool ?? setInternalActiveTool);

  // Close on ESC
  useEffect(() => {
    if (!modalOpen) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') closeModal(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [modalOpen]);

  // Lock page scroll while modal is open
  useEffect(() => {
    if (!modalOpen) return;
    return lockPageScroll();
  }, [modalOpen]);

  const openTool = (toolId: string) => {
    setActiveTool(toolId);
    setModalOpen(true);
    const tool = tools.find(t => t.id === toolId);
    if (tool?.onActivate) tool.onActivate();
  };

  const closeModal = () => {
    setModalOpen(false);
    setActiveTool(null);
  };

  const activeToolData = tools.find(t => t.id === activeTool);

  return (
    <>
      {/* Horizontal scroll strip - single row, phone-native, touch-friendly */}
      <div className="bg-white dark:bg-nord1 border border-gray-200 dark:border-nord3 rounded-lg shadow-sm mb-4 overflow-hidden">
        <div className="relative">
          <div className="toolbar-scroll flex overflow-x-auto p-2 gap-1">
            {tools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => openTool(tool.id)}
                title={tool.label}
                className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl text-gray-500 dark:text-nord4/70 hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/20 active:bg-indigo-100 dark:active:bg-[#5e81ac]/30 hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors shrink-0 w-14"
              >
                <span className="w-[22px] h-[22px] shrink-0">{tool.icon}</span>
                <span className="text-[11px] leading-tight text-center font-medium w-full px-0.5 truncate">
                  {SHORT_LABELS[tool.label] ?? tool.label}
                </span>
              </button>
            ))}
          </div>
          {/* Right-edge fade - visual hint that row is scrollable */}
          <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-white dark:from-nord1 to-transparent" />
        </div>
      </div>

      {/* Modal - slide-up sheet on mobile, centered dialog on desktop */}
      {modalOpen && activeToolData && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={activeToolData.label}>
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/50 dark:bg-black/70 backdrop-blur-sm"
            onClick={closeModal}
          />

          {/* Sheet / Dialog */}
          <div className="relative w-full sm:w-auto sm:min-w-[560px] sm:max-w-2xl bg-white dark:bg-nord1 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92dvh] sm:max-h-[80vh]">
            {/* Drag handle (mobile only) */}
            <div className="sm:hidden flex justify-center pt-3 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-gray-200 dark:bg-nord3" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-nord3 shrink-0">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 text-indigo-500 dark:text-[#88c0d0] shrink-0">
                  {activeToolData.icon}
                </span>
                <h2 className="font-semibold text-sm sm:text-base text-gray-800 dark:text-nord4">
                  {activeToolData.label}
                </h2>
              </div>
              <button
                onClick={closeModal}
                aria-label="Close"
                className="p-1.5 rounded-lg text-gray-400 dark:text-nord3 hover:text-gray-600 dark:hover:text-nord4 hover:bg-gray-100 dark:hover:bg-nord2 transition-colors"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable content */}
            <div className="overflow-y-auto overscroll-contain p-4 sm:p-6 flex-1">
              {activeToolData.component}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ToolBar;
