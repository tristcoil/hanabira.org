'use client';

import React, { useState, useEffect } from 'react';
import { useParserStore } from '@/features/parser/store';
import { 
  RocketLaunchIcon, 
  DocumentTextIcon, 
  QuestionMarkCircleIcon, 
  XMarkIcon 
} from '@heroicons/react/24/outline';

interface GettingStartedCardProps {
  onShowHelp?: () => void;
  onLoadExample?: () => void;
}

// One line per reader language (the parser's own targetLanguage).
const INTRO: Record<string, string> = {
  ja: 'Paste Japanese text and click any word to analyze it instantly. Use the tools below for translations, furigana, and more.',
};

const GettingStartedCard: React.FC<GettingStartedCardProps> = ({ onShowHelp, onLoadExample }) => {
  const [isVisible, setIsVisible] = useState(false);
  const darkMode = useParserStore(s => s.darkMode);
  const targetLanguage = useParserStore(s => s.targetLanguage);
  const inputText = useParserStore(s => s.inputText);
  const finalInputUrl = useParserStore(s => s.finalInputUrl);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isDismissed = localStorage.getItem('hideGettingStarted') === 'true';
    // Auto-hide if user already has content loaded - they know how to use it
    const hasContent = !!(inputText?.trim() || finalInputUrl?.trim());
    setIsVisible(!isDismissed && !hasContent);
  }, [inputText, finalInputUrl]);

  const handleDismiss = () => {
    setIsVisible(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem('hideGettingStarted', 'true');
    }
  };

  const handleLoadExample = () => {
    onLoadExample?.();
    handleDismiss();
  };

  if (!isVisible) return null;

  if (darkMode) {
    return (
      <div className="dark bg-nord1 border-l-4 border-blue-400 rounded-r-lg p-4 sm:p-6 mb-6 shadow-sm dark:bg-[#2e3440] dark:border-[#5e81ac]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <RocketLaunchIcon className="h-6 w-6 text-blue-400" />
              <h3 className="text-lg sm:text-xl font-bold text-blue-100">Getting Started</h3>
            </div>
            <p className="text-sm sm:text-base text-blue-200 mb-3 leading-relaxed">
              {INTRO[targetLanguage] ?? INTRO.ja}
            </p>
            <div className="flex flex-wrap gap-2">
              {onLoadExample && (
                <button
                  onClick={handleLoadExample}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-500 text-white text-sm font-medium hover:bg-blue-600 transition-colors shadow-sm"
                >
                  <DocumentTextIcon className="h-4 w-4" />
                  Load Example
                </button>
              )}
              {onShowHelp && (
                <button
                  onClick={onShowHelp}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-900 text-blue-100 text-sm font-medium border border-blue-700 hover:bg-blue-800 transition-colors"
                >
                  <QuestionMarkCircleIcon className="h-4 w-4" />
                  Keyboard Shortcuts
                </button>
              )}
            </div>
          </div>
          <button
            onClick={handleDismiss}
            className="flex-shrink-0 text-blue-300 hover:text-blue-100 transition-colors"
            aria-label="Dismiss getting started"
            title="Don't show this again"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-blue-50 border-l-4 border-blue-600 rounded-r-lg p-4 sm:p-6 mb-6 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <RocketLaunchIcon className="h-6 w-6 text-blue-600" />
            <h3 className="text-lg sm:text-xl font-bold text-blue-900">Getting Started</h3>
          </div>
          <p className="text-sm sm:text-base text-blue-800 mb-3 leading-relaxed">
            {INTRO[targetLanguage] ?? INTRO.ja}
          </p>
          <div className="flex flex-wrap gap-2">
            {onLoadExample && (
              <button
                onClick={onLoadExample}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors shadow-sm"
              >
                <DocumentTextIcon className="h-4 w-4" />
                Load Example
              </button>
            )}
            {onShowHelp && (
              <button
                onClick={onShowHelp}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-blue-600 text-sm font-medium border border-blue-200 hover:bg-blue-50 transition-colors"
              >
                <QuestionMarkCircleIcon className="h-4 w-4" />
                Keyboard Shortcuts
              </button>
            )}
          </div>
        </div>
        <button
          onClick={handleDismiss}
          className="flex-shrink-0 text-blue-400 hover:text-blue-600 transition-colors"
          aria-label="Dismiss getting started"
          title="Don't show this again"
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
};

export default GettingStartedCard;
