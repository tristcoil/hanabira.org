/**
 * ShortcutsHelpModal Component
 * 
 * Displays all available keyboard shortcuts.
 * Opens with "?" key, shows organized list of shortcuts.
 */

'use client';

import React from 'react';
import { KeyboardShortcut, getModifierKey } from '@/hooks/useKeyboardShortcuts';
import { XMarkIcon, CommandLineIcon, LightBulbIcon } from '@heroicons/react/24/outline';

interface ShortcutsHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  shortcuts: KeyboardShortcut[];
}

export default function ShortcutsHelpModal({
  isOpen,
  onClose,
  shortcuts,
}: ShortcutsHelpModalProps) {
  if (!isOpen) return null;

  const modifier = getModifierKey();

  // Group shortcuts by category
  const toolShortcuts = shortcuts.filter(s => s.key >= '1' && s.key <= '9');
  const navigationShortcuts = shortcuts.filter(s => ['b', 'escape'].includes(s.key.toLowerCase()));
  const otherShortcuts = shortcuts.filter(s => !toolShortcuts.includes(s) && !navigationShortcuts.includes(s));

  const renderShortcutKey = (shortcut: KeyboardShortcut) => {
    const parts: string[] = [];
    if (shortcut.ctrl) parts.push(modifier);
    if (shortcut.alt) parts.push('Alt');
    if (shortcut.shift) parts.push('Shift');
    parts.push(shortcut.key.toUpperCase());

    return (
      <div className="flex gap-1">
        {parts.map((part, i) => (
          <React.Fragment key={i}>
            <kbd className="keyboard-key">{part}</kbd>
            {i < parts.length - 1 && <span className="text-gray-400">+</span>}
          </React.Fragment>
        ))}
      </div>
    );
  };

  const ShortcutGroup = ({ title, items }: { title: string; items: KeyboardShortcut[] }) => {
    if (items.length === 0) return null;
    
    return (
      <div className="mb-6">
        <h3 className="text-sm font-semibold text-gray-700 mb-3">{title}</h3>
        <div className="space-y-2">
          {items.map((shortcut, index) => (
            <div key={index} className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-sm text-gray-600">{shortcut.description}</span>
              {renderShortcutKey(shortcut)}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Backdrop */}
      <div className="shortcuts-modal-backdrop" onClick={onClose} />

      {/* Modal */}
      <div className="shortcuts-modal">
        <div className="shortcuts-modal-header">
          <h2 className="shortcuts-modal-title flex items-center gap-2">
            <CommandLineIcon className="h-5 w-5" />
            Keyboard Shortcuts
          </h2>
          <button onClick={onClose} className="shortcuts-modal-close" aria-label="Close">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="shortcuts-modal-content">
          <ShortcutGroup title="Analysis Tools" items={toolShortcuts} />
          <ShortcutGroup title="Navigation" items={navigationShortcuts} />
          <ShortcutGroup title="Other" items={otherShortcuts} />

          <div className="shortcuts-modal-footer">
            <p className="text-xs text-gray-500 flex items-center gap-1.5">
              <LightBulbIcon className="h-4 w-4" />
              Tip: Press <kbd className="keyboard-key">?</kbd> anytime to view this help
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
