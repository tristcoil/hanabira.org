/**
 * useKeyboardShortcuts Hook
 * 
 * Custom hook for managing keyboard shortcuts throughout the app.
 * Handles key combinations with proper cleanup and accessibility.
 */

'use client';

import { useEffect, useCallback } from 'react';

export interface KeyboardShortcut {
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  action: () => void;
  description: string;
}

interface UseKeyboardShortcutsOptions {
  shortcuts: KeyboardShortcut[];
  enabled?: boolean;
}

export function useKeyboardShortcuts({ shortcuts, enabled = true }: UseKeyboardShortcutsOptions) {
  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!enabled) return;

      // Don't trigger shortcuts when typing in input fields
      const target = event.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable
      ) {
        return;
      }

      for (const shortcut of shortcuts) {
        const keyMatches = event.key.toLowerCase() === shortcut.key.toLowerCase();
        const ctrlMatches = shortcut.ctrl ? event.ctrlKey || event.metaKey : !event.ctrlKey && !event.metaKey;
        // Symbol keys like '?' require Shift just to type the character, so
        // holding Shift must not disqualify the match for them.
        const isSymbolKey = shortcut.key.length === 1 && !/[a-z0-9]/i.test(shortcut.key);
        const shiftMatches = shortcut.shift ? event.shiftKey : isSymbolKey || !event.shiftKey;
        const altMatches = shortcut.alt ? event.altKey : !event.altKey;

        if (keyMatches && ctrlMatches && shiftMatches && altMatches) {
          event.preventDefault();
          shortcut.action();
          break;
        }
      }
    },
    [shortcuts, enabled]
  );

  useEffect(() => {
    if (enabled) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [handleKeyDown, enabled]);
}

/**
 * getShortcutLabel
 * 
 * Formats keyboard shortcut for display (e.g., "Ctrl+1")
 */
export function getShortcutLabel(shortcut: KeyboardShortcut): string {
  const parts: string[] = [];
  
  if (shortcut.ctrl) parts.push('Ctrl');
  if (shortcut.alt) parts.push('Alt');
  if (shortcut.shift) parts.push('Shift');
  parts.push(shortcut.key.toUpperCase());
  
  return parts.join('+');
}

/**
 * isMac
 * 
 * Detect if user is on Mac (for displaying ⌘ instead of Ctrl)
 */
export function isMac(): boolean {
  if (typeof window === 'undefined') return false;
  return navigator.platform.toUpperCase().indexOf('MAC') >= 0;
}

/**
 * getModifierKey
 * 
 * Returns appropriate modifier key symbol based on platform
 */
export function getModifierKey(): string {
  return isMac() ? '⌘' : 'Ctrl';
}
