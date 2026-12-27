"use client";

import React, { useEffect, useRef } from "react";

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  // Move focus into the dialog on open and restore it to the trigger on close.
  useEffect(() => {
    if (!isOpen) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => {
      prevFocusRef.current?.focus?.();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const shortcuts = [
    { key: "Space", description: "Flip current card" },
    { key: "← →", description: "Navigate left/right between cards" },
    { key: "↑ ↓", description: "Navigate up/down in grid" },
    { key: "1", description: "Open Kanji Breakdown" },
    { key: "2", description: "Open Word Relations" },
    { key: "3", description: "Open Synonyms" },
    { key: "4", description: "Open Dictionary" },
    { key: "5", description: "Open Collocations" },
    { key: "6", description: "Open Example Sentence" },
    { key: "7", description: "Open Conjugations" },
    { key: "?", description: "Show this help" },
    { key: "Esc", description: "Close modal/dialog" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ks-modal-title"
        className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[var(--bg-card)] rounded-lg shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between p-4 border-b border-[var(--border-color)] bg-[var(--bg-card)]">
          <h2 id="ks-modal-title" className="text-xl font-bold text-[var(--text-primary)]">
            ⌨️ Keyboard Shortcuts
          </h2>
          <button
            ref={closeRef}
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-2xl font-bold"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          <div className="space-y-3">
            {shortcuts.map((shortcut, index) => (
              <div
                key={index}
                className="flex items-center justify-between p-3 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] transition-colors"
              >
                <span className="text-[var(--text-secondary)]">
                  {shortcut.description}
                </span>
                <kbd className="px-3 py-1.5 text-sm font-semibold text-[var(--text-primary)] bg-[var(--bg-card)] border border-[var(--border-color)] rounded-md shadow-sm">
                  {shortcut.key}
                </kbd>
              </div>
            ))}
          </div>

          <div className="mt-6 p-4 rounded-lg bg-[color-mix(in_srgb,var(--accent-secondary)_15%,transparent)] border border-[color-mix(in_srgb,var(--accent-secondary)_40%,transparent)]">
            <p className="text-sm text-[var(--text-secondary)]">
              <strong>💡 Tip:</strong> Number keys 1-7 act on the focused card - click a card or move focus with the arrow keys first.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default KeyboardShortcutsModal;
