"use client";

import React from "react";

/* ────────────────────────────────────────────────────────────
 * KeyboardHelpPanel
 * ─────────────────
 * Extracted from YouTubeComponent (~55 lines).
 * Shows a collapsible grid of keyboard shortcuts for video
 * playback and navigation.
 * ──────────────────────────────────────────────────────────── */

interface KeyboardHelpPanelProps {
  show: boolean;
}

const SHORTCUTS: { label: string; keys: string[] }[] = [
  { label: "Play/Pause", keys: ["Space"] },
  { label: "Previous subtitle", keys: ["↑", "←"] },
  { label: "Next subtitle", keys: ["↓", "→"] },
  { label: "Skip back 5s", keys: ["Shift + ←"] },
  { label: "Skip forward 5s", keys: ["Shift + →"] },
  { label: "Repeat subtitle", keys: ["R"] },
  { label: "Replay line slowly (0.75×)", keys: ["Shift + R"] },
  { label: "Full screen with subtitles", keys: ["F"] },
  { label: "Save line as a card", keys: ["S"] },
  { label: "Speed down / up", keys: ["[", "]"] },
  { label: "Auto-pause at end of line", keys: ["P"] },
];

const KeyboardHelpPanel: React.FC<KeyboardHelpPanelProps> = ({ show }) => {
  return (
    <div
      aria-hidden={!show}
      className={`mx-2 sm:mx-4 my-2 bg-white dark:bg-nord1 rounded-lg shadow-sm border border-gray-200 dark:border-nord3 p-4 transition-all duration-300 ease-in-out overflow-hidden ${
        show ? "opacity-100 max-h-[600px]" : "opacity-0 max-h-0 py-0 my-0 border-0"
      }`}
    >
      <h3 className="text-sm font-bold text-gray-800 dark:text-nord6 mb-3">Keyboard Shortcuts</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        {SHORTCUTS.map(({ label, keys }) => (
          <div key={label} className="flex items-center justify-between p-2 bg-gray-50 dark:bg-nord2 rounded">
            <span className="text-gray-600 dark:text-nord4">{label}</span>
            <div className="flex gap-1">
              {keys.map((k) => (
                <kbd
                  key={k}
                  className="px-2 py-1 bg-white dark:bg-nord3 border border-gray-300 dark:border-nord4 rounded font-mono text-gray-800 dark:text-nord6"
                >
                  {k}
                </kbd>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default React.memo(KeyboardHelpPanel);
