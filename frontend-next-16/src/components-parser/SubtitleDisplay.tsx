'use client';

import React from 'react';
import { LanguageIcon, BookOpenIcon, SparklesIcon, XMarkIcon } from '@heroicons/react/24/outline';
import ReactMarkdown from 'react-markdown';

type GrammarPoint = {
  title: string;
  short_explanation: string;
  jlpt_level?: string;
  matched_patterns?: string[];
};

type SubtitleDisplayProps = {
  variant: 'japanese' | 'english';
  children: React.ReactNode;
  fontScale?: number;
  /** Translation result from parent */
  quickTranslation?: string | null;
  /** Grammar patterns from parent */
  quickGrammarPoints?: GrammarPoint[];
  /** LLM grammar explanation from parent */
  quickLlmGrammar?: string | null;
  /** Callback to clear LLM grammar */
  onClearLlmGrammar?: () => void;
};

/**
 * Minimalist subtitle display component with unified design
 * Displays quick action results passed from parent
 */
const SubtitleDisplay: React.FC<SubtitleDisplayProps> = ({ 
  variant, 
  children, 
  fontScale = 1,
  quickTranslation,
  quickGrammarPoints = [],
  quickLlmGrammar,
  onClearLlmGrammar
}) => {
  const isJapanese = variant === 'japanese';

  // Map discrete fontScale steps (0.6–1.6) to Tailwind text-size classes.
  // Japanese base: fontScale × 1.25rem  →  0.6=xs, 0.8=base, 1.0=xl, 1.2=2xl, 1.4=3xl, 1.6=4xl
  // English base:  fontScale × 1rem     →  0.6=xs, 0.8=sm,   1.0=base,1.2=lg,  1.4=xl,  1.6=2xl
  const key = String(Math.round((fontScale ?? 1) * 10) / 10);
  const jpFontClass: Record<string, string> = { '0.6': 'text-xs', '0.8': 'text-base', '1': 'text-xl', '1.2': 'text-2xl', '1.4': 'text-3xl', '1.6': 'text-4xl' };
  const enFontClass: Record<string, string> = { '0.6': 'text-xs', '0.8': 'text-sm',   '1': 'text-base','1.2': 'text-lg', '1.4': 'text-xl',  '1.6': 'text-2xl' };
  const fontClass = isJapanese ? (jpFontClass[key] ?? 'text-2xl') : (enFontClass[key] ?? 'text-base');

  // Helper for JLPT level colors
  const getLevelColor = (level: string) => {
    const colors: Record<string, string> = {
      'N5': 'bg-green-100 text-green-800 dark:bg-[#a3be8c]/30 dark:text-[#a3be8c]',
      'N4': 'bg-blue-100 text-blue-800 dark:bg-[#88c0d0]/30 dark:text-[#88c0d0]',
      'N3': 'bg-yellow-100 text-yellow-800 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]',
      'N2': 'bg-orange-100 text-orange-800 dark:bg-[#d08770]/30 dark:text-[#d08770]',
      'N1': 'bg-red-100 text-red-800 dark:bg-[#bf616a]/30 dark:text-[#bf616a]',
      'JLPT_N5': 'bg-green-100 text-green-800 dark:bg-[#a3be8c]/30 dark:text-[#a3be8c]',
      'JLPT_N4': 'bg-blue-100 text-blue-800 dark:bg-[#88c0d0]/30 dark:text-[#88c0d0]',
      'JLPT_N3': 'bg-yellow-100 text-yellow-800 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]',
      'JLPT_N2': 'bg-orange-100 text-orange-800 dark:bg-[#d08770]/30 dark:text-[#d08770]',
      'JLPT_N1': 'bg-red-100 text-red-800 dark:bg-[#bf616a]/30 dark:text-[#bf616a]',
    };
    return colors[level] || 'bg-gray-100 text-gray-800 dark:bg-nord3 dark:text-nord4';
  };
  
  // Key the line by its text so React remounts it on change, triggering the
  // subtle enter animation (CSS respects prefers-reduced-motion).
  const lineKey = typeof children === 'string' ? children : undefined;

  return (
    <div className="space-y-1.5">
      {/* Subtitle text box */}
      <div
        className={`
          bg-gray-50 p-1.5 sm:p-2 rounded-lg border border-gray-200
          dark:bg-nord1 dark:border-nord3 dark:text-nord6
          flex items-center justify-center text-center break-words whitespace-pre-wrap
          ${fontClass}
          ${isJapanese ? 'subtitle-cjk min-h-[7rem] leading-relaxed' : 'min-h-[5rem] leading-normal'}
        `}
      >
        <span key={lineKey} className={lineKey ? 'subtitle-line-enter' : undefined}>
          {children || "\u00A0"}
        </span>
      </div>
      
      {/* Inline translation display */}
      {quickTranslation && (
        <div className="mt-2 p-2.5 bg-blue-50/80 dark:bg-[#5e81ac]/15 rounded-lg border border-blue-100 dark:border-[#5e81ac]/30 backdrop-blur-sm">
          <div className="flex items-start gap-2">
            <LanguageIcon className="h-4 w-4 text-[#5e81ac] flex-shrink-0 mt-0.5" />
            <p className="text-sm text-gray-700 dark:text-nord4 leading-relaxed">{quickTranslation}</p>
          </div>
        </div>
      )}
      
      {/* Inline grammar patterns display */}
      {quickGrammarPoints.length > 0 && (
        <div className="mt-2 p-2.5 bg-green-50/80 dark:bg-[#a3be8c]/10 rounded-lg border border-green-100 dark:border-[#a3be8c]/30 backdrop-blur-sm">
          <div className="flex items-start gap-2">
            <BookOpenIcon className="h-4 w-4 text-[#a3be8c] flex-shrink-0 mt-0.5" />
            <div className="flex-1 space-y-2">
              {quickGrammarPoints.map((point, idx) => {
                const rawLevel = point.jlpt_level || '';
                const displayLevel = rawLevel.replace('JLPT_', '');
                return (
                <div key={idx} className="text-sm">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-gray-800 dark:text-nord6">{point.title}</span>
                    {rawLevel && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${getLevelColor(rawLevel)}`}>
                        {displayLevel}
                      </span>
                    )}
                  </div>
                  <p className="text-gray-600 dark:text-nord4 mt-0.5 leading-relaxed">{point.short_explanation}</p>
                </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      
      {/* Inline LLM grammar explanation display */}
      {quickLlmGrammar && (
        <div className="mt-2 p-2.5 bg-purple-50/80 dark:bg-[#b48ead]/10 rounded-lg border border-purple-100 dark:border-[#b48ead]/30 backdrop-blur-sm">
          <div className="flex items-start gap-2">
            <SparklesIcon className="h-4 w-4 text-[#b48ead] flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-medium text-[#b48ead]">AI Grammar Explanation</p>
                {onClearLlmGrammar && (
                  <button
                    onClick={onClearLlmGrammar}
                    className="p-0.5 rounded hover:bg-[#b48ead]/20 text-[#b48ead] transition-colors"
                    title="Close"
                    aria-label="Close grammar explanation"
                  >
                    <XMarkIcon className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="text-sm text-gray-700 dark:text-nord4 leading-relaxed prose prose-sm dark:prose-invert max-w-none prose-headings:text-base prose-headings:font-semibold prose-headings:mt-3 prose-headings:mb-1 prose-p:my-1 prose-ul:my-1 prose-li:my-0.5">
                <ReactMarkdown>{quickLlmGrammar}</ReactMarkdown>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SubtitleDisplay;
