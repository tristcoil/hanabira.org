'use client';

import React, { useState, useRef, useEffect } from 'react';
import ParseStatusBadge from './ParseStatusBadge';
import {
  InformationCircleIcon,
  QuestionMarkCircleIcon,
  PlayCircleIcon,
  ListBulletIcon,
  ArrowsPointingOutIcon,
  DocumentTextIcon,
  PlayIcon,
  BookOpenIcon,
  MusicalNoteIcon,
  PencilIcon,
  CheckCircleIcon,
  CommandLineIcon,
  MoonIcon,
  SunIcon,
} from '@heroicons/react/24/outline';

interface AppHeaderProps {
  mode: 'text' | 'video';
  onModeChange: (mode: 'text' | 'video') => void;
  inputMode: 'book' | 'lyrics' | 'youtube';
  onInputModeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  wordDetailsDisplay: 'modal' | 'sidebar';
  onWordDetailsDisplayChange: (display: 'modal' | 'sidebar') => void;
  onShowDisclaimer?: () => void;
  onShowSubtitleInfo?: () => void;
  onShowExamples?: () => void;
  fontSize?: 'small' | 'medium' | 'large' | 'xlarge';
  onIncreaseFontSize?: () => void;
  onDecreaseFontSize?: () => void;
  onResetFontSize?: () => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  toolsUseDraft?: boolean;
  onToggleToolsUseDraft?: (v: boolean) => void;
  isParsing?: boolean;
  parseError?: string | null;
  onRetryParse?: () => void;
  onShowShortcuts?: () => void;
}

const AppHeader: React.FC<AppHeaderProps> = ({
  mode,
  onModeChange,
  inputMode,
  onInputModeChange,
  wordDetailsDisplay,
  onWordDetailsDisplayChange,
  onShowDisclaimer,
  onShowSubtitleInfo,
  onShowExamples,
  fontSize = 'medium',
  onIncreaseFontSize,
  onDecreaseFontSize,
  onResetFontSize,
  darkMode = false,
  onToggleDarkMode,
  toolsUseDraft = true,
  onToggleToolsUseDraft,
  isParsing = false,
  parseError = null,
  onRetryParse,
  onShowShortcuts,
}) => {
  const [helpOpen, setHelpOpen] = useState(false);
  const helpRef = useRef<HTMLDivElement>(null);

  // Close help dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (helpRef.current && !helpRef.current.contains(e.target as Node)) setHelpOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const hasHelpItems = onShowDisclaimer || onShowSubtitleInfo || onShowExamples || onShowShortcuts;

  return (
    <header className="bg-white dark:bg-nord1 border-b border-gray-200 dark:border-nord2 sticky top-0 z-50 shadow-sm">
      <div className="max-w-full mx-auto px-2 sm:px-4 lg:px-6">
        <div className="flex items-center justify-between h-12 gap-2">

          {/* LEFT: Logo + Parse Status */}
          <div className="flex items-center gap-2 flex-shrink-0 min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-gray-900 dark:text-nord6 whitespace-nowrap">
              Immersion Portal
            </h1>
            <div className="hidden lg:block">
              <ParseStatusBadge isParsing={isParsing} parseError={parseError} onRetry={onRetryParse} />
            </div>
          </div>

          {/* CENTER: Primary mode switch - visually dominant */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Text/Video Mode Toggle - primary control */}
            <div className="flex rounded-lg border border-gray-300 dark:border-nord3 overflow-hidden shadow-sm">
              <button
                type="button"
                onClick={() => onModeChange('text')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium transition-all ${
                  mode === 'text'
                    ? 'bg-[#5e81ac] text-white'
                    : 'bg-white dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord3'
                }`}
              >
                <DocumentTextIcon className="h-4 w-4" aria-hidden="true" />
                <span>Text</span>
              </button>
              <button
                type="button"
                onClick={() => onModeChange('video')}
                className={`relative flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium transition-all border-l border-gray-300 dark:border-nord3 ${
                  mode === 'video'
                    ? 'bg-[#5e81ac] text-white'
                    : 'bg-white dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord3'
                }`}
                title="Switch to Video mode"
              >
                <PlayIcon className="h-4 w-4" aria-hidden="true" />
                <span>Video</span>
              </button>
            </div>

            {/* Format Toggle - only shown in text mode */}
            {mode === 'text' && (
              <div className="hidden sm:flex rounded-lg border border-gray-200 dark:border-nord3 overflow-hidden">
                <button
                  type="button"
                  onClick={() => onInputModeChange({ target: { value: 'book' } } as any)}
                  className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium transition-all ${
                    inputMode === 'book'
                      ? 'bg-indigo-50 dark:bg-[#5e81ac]/20 text-indigo-600 dark:text-[#88c0d0]'
                      : 'bg-white dark:bg-nord2 text-gray-500 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord3'
                  }`}
                  title="Book format"
                >
                  <BookOpenIcon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Book</span>
                </button>
                <button
                  type="button"
                  onClick={() => onInputModeChange({ target: { value: 'lyrics' } } as any)}
                  className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium transition-all border-l border-gray-200 dark:border-nord3 ${
                    inputMode === 'lyrics'
                      ? 'bg-indigo-50 dark:bg-[#5e81ac]/20 text-indigo-600 dark:text-[#88c0d0]'
                      : 'bg-white dark:bg-nord2 text-gray-500 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord3'
                  }`}
                  title="Lyrics format"
                >
                  <MusicalNoteIcon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Lyrics</span>
                </button>
              </div>
            )}
          </div>

          {/* RIGHT: Secondary controls */}
          <div className="flex items-center gap-1 flex-shrink-0">

            {/* Word Details Display Toggle - text mode only (video mode has it in
                the player settings, next to every other player preference) */}
            {mode !== 'video' && <button
              type="button"
              onClick={() => onWordDetailsDisplayChange(wordDetailsDisplay === 'modal' ? 'sidebar' : 'modal')}
              className="flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium text-gray-600 dark:text-nord4 hover:text-gray-900 dark:hover:text-nord6 hover:bg-gray-100 dark:hover:bg-nord2 transition-all border border-gray-200 dark:border-nord3 bg-white dark:bg-nord1"
              title={`Switch to ${wordDetailsDisplay === 'modal' ? 'sidebar' : 'modal'} view (Ctrl+B)`}
            >
              {wordDetailsDisplay === 'modal' ? (
                <ListBulletIcon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ArrowsPointingOutIcon className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden lg:inline ml-0.5">{wordDetailsDisplay === 'modal' ? 'Sidebar' : 'Modal'}</span>
            </button>}

            {/* Inline draft/commit toggle - only in text mode */}
            {onToggleToolsUseDraft && mode === 'text' && (
              <div
                className="hidden sm:flex rounded-lg border border-gray-200 dark:border-nord3 overflow-hidden"
                title={toolsUseDraft ? 'AI tools analyze text as you type' : 'AI tools analyze text after you submit'}
              >
                <button
                  type="button"
                  onClick={() => onToggleToolsUseDraft(true)}
                  className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium transition-all ${
                    toolsUseDraft
                      ? 'bg-indigo-50 dark:bg-[#5e81ac]/20 text-indigo-600 dark:text-[#88c0d0]'
                      : 'bg-white dark:bg-nord2 text-gray-500 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord3'
                  }`}
                  title="AI tools analyze as you type"
                >
                  <PencilIcon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Live</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleToolsUseDraft(false)}
                  className={`flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium transition-all border-l border-gray-200 dark:border-nord3 ${
                    !toolsUseDraft
                      ? 'bg-indigo-50 dark:bg-[#5e81ac]/20 text-indigo-600 dark:text-[#88c0d0]'
                      : 'bg-white dark:bg-nord2 text-gray-500 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord3'
                  }`}
                  title="AI tools analyze after submit"
                >
                  <CheckCircleIcon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Submit</span>
                </button>
              </div>
            )}

            {/* Help menu - collapses Info, Subtitle Help, Examples, Shortcuts */}
            {hasHelpItems && (
              <div className="relative" ref={helpRef}>
                <button
                  type="button"
                  onClick={() => setHelpOpen(o => !o)}
                  className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium transition-all border border-gray-200 dark:border-nord3 bg-white dark:bg-nord1 ${
                    helpOpen
                      ? 'text-gray-900 dark:text-nord6 bg-gray-100 dark:bg-nord2'
                      : 'text-gray-600 dark:text-nord4 hover:text-gray-900 dark:hover:text-nord6 hover:bg-gray-100 dark:hover:bg-nord2'
                  }`}
                  title="Help & Info"
                  aria-label="Help and info"
                >
                  <QuestionMarkCircleIcon className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline ml-0.5">Help</span>
                </button>
                {helpOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-52 bg-white dark:bg-nord1 rounded-lg shadow-lg border border-gray-200 dark:border-nord3 z-50 py-1">
                    {onShowShortcuts && (
                      <button
                        type="button"
                        onClick={() => { onShowShortcuts(); setHelpOpen(false); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-700 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord2 transition-colors"
                      >
                        <CommandLineIcon className="h-4 w-4 text-gray-400 dark:text-nord4/60" />
                        Keyboard shortcuts
                      </button>
                    )}
                    {onShowExamples && (
                      <button
                        type="button"
                        onClick={() => { onShowExamples(); setHelpOpen(false); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-700 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord2 transition-colors"
                      >
                        <PlayCircleIcon className="h-4 w-4 text-gray-400 dark:text-nord4/60" />
                        Example videos
                      </button>
                    )}
                    {onShowSubtitleInfo && (
                      <button
                        type="button"
                        onClick={() => { onShowSubtitleInfo(); setHelpOpen(false); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-700 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord2 transition-colors"
                      >
                        <QuestionMarkCircleIcon className="h-4 w-4 text-gray-400 dark:text-nord4/60" />
                        Getting subtitles
                      </button>
                    )}
                    {onShowDisclaimer && (
                      <>
                        {(onShowShortcuts || onShowExamples || onShowSubtitleInfo) && (
                          <div className="my-1 border-t border-gray-100 dark:border-nord3" />
                        )}
                        <button
                          type="button"
                          onClick={() => { onShowDisclaimer(); setHelpOpen(false); }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-700 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord2 transition-colors"
                        >
                          <InformationCircleIcon className="h-4 w-4 text-gray-400 dark:text-nord4/60" />
                          Disclaimer
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Dark mode toggle */}
            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium text-gray-600 dark:text-nord4 hover:text-gray-900 dark:hover:text-nord6 hover:bg-gray-100 dark:hover:bg-nord2 transition-all border border-gray-200 dark:border-nord3 bg-white dark:bg-nord1"
                title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {darkMode ? (
                  <SunIcon className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <MoonIcon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}

            {/* Login button - only when not logged in */}
          </div>

        </div>
      </div>
    </header>
  );
};

export default AppHeader;
