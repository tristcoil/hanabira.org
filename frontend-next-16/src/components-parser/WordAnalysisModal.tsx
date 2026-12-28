'use client';

import React, { useEffect, useRef } from 'react';
import { useParserStore } from '@/features/parser/store';
import WordAnalysisContent from './WordAnalysisContent';
import { lockPageScroll } from '@/lib/scrollLock';

interface WordAnalysisModalProps {
  isOpen: boolean;
  onClose: () => void;
  clickedWordDetails?: any;
  clickedWordSentence?: any;
  userId?: string;
  urls?: {
    userVocabUrl: string;
    simpleVocabUrl: string;
    deeplUrl: string;
    convertHiraganaUrl: string;
    storeVocabUrl: string;
    gptTranslateUrl: string;
    extractKanjiUrl: string;
    kanjiUrl: string;
    radicalUrl: string;
    gptGrammarUrl: string;
  };
  onRecentWordClick?: (word: string, dictionary: string, furigana: string) => void;
}

const WordAnalysisModal: React.FC<WordAnalysisModalProps> = ({
  isOpen,
  onClose,
  clickedWordDetails,
  clickedWordSentence,
  userId,
  urls,
  onRecentWordClick,
}) => {
  const storeDetails = useParserStore(s => s.clickedWordDetails);
  const effectiveWord = (clickedWordDetails ?? storeDetails)?.original ?? null;
  const modalRef = useRef<HTMLDivElement>(null);

  // Close on ESC & lock body scroll
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    let unlock: (() => void) | undefined;
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      unlock = lockPageScroll();
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      unlock?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    // z-[75]: above the full-screen subtitle stage (z-[60])
    <div className="fixed inset-0 z-[75] overflow-y-auto" onClick={onClose}>
      <div className="flex min-h-full items-center justify-center p-2 sm:p-4">
        {/* Backdrop */}
        <div className="fixed inset-0 bg-black bg-opacity-30 dark:bg-opacity-60 transition-opacity" />

        {/* Modal panel */}
        <div
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-label={effectiveWord ? `Word: ${effectiveWord}` : 'Word analysis'}
          className="relative bg-white dark:bg-nord0 rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex-shrink-0 flex items-center justify-between p-3 sm:p-4 border-b border-gray-200 dark:border-nord3 bg-white dark:bg-nord0">
            <h2 className="text-lg sm:text-xl font-bold text-gray-900 dark:text-nord4">
              {effectiveWord || 'Word Analysis'}
            </h2>
            <button
              onClick={onClose}
              className="text-gray-400 dark:text-nord4 hover:text-gray-600 dark:hover:text-nord6 transition-colors p-1 rounded-full hover:bg-gray-200 dark:hover:bg-nord3"
              aria-label="Close modal"
            >
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Shared tabbed content */}
          <WordAnalysisContent
            resetKey={isOpen}
            advancedLayout="subtabs"
            tabBarVariant="inline"
            className="flex-1 min-h-0 relative"
            clickedWordDetails={clickedWordDetails}
            clickedWordSentence={clickedWordSentence}
            userId={userId}
            urls={urls}
            onRecentWordClick={onRecentWordClick}
          />

        </div>
      </div>
    </div>
  );
};

export default WordAnalysisModal;
