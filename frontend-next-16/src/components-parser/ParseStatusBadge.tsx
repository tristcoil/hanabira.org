'use client';

import React from 'react';
import { useParserStore } from '@/features/parser/store';
import { ExclamationTriangleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';

interface ParseStatusBadgeProps {
  isParsing: boolean;
  parseError?: string | null;
  onRetry?: () => void;
}

export const ParseStatusBadge: React.FC<ParseStatusBadgeProps> = ({ isParsing, parseError, onRetry }) => {
  const darkMode = useParserStore(s => s.darkMode);

  if (!isParsing && !parseError) {
    return null;
  }

  if (isParsing) {
    if (darkMode) {
      return (
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-900 text-blue-100 text-xs sm:text-sm font-medium animate-pulse">
          <div className="w-2 h-2 rounded-full bg-blue-300 animate-bounce"></div>
          <span>Parsing...</span>
        </div>
      );
    }
    return (
      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-100 text-blue-700 text-xs sm:text-sm font-medium animate-pulse">
        <div className="w-2 h-2 rounded-full bg-blue-600 animate-bounce"></div>
        <span>Parsing...</span>
      </div>
    );
  }

  if (darkMode) {
    return (
      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-900 text-red-100 text-xs sm:text-sm font-medium">
        <ExclamationTriangleIcon className="h-4 w-4" />
        <span className="hidden sm:inline">Parse error</span>
        <span className="sm:hidden">Error</span>
        {onRetry && (
          <button
            onClick={onRetry}
            className="ml-2 text-red-300 hover:text-red-100 transition-colors font-semibold"
            aria-label="Retry parse"
          >
            <ArrowPathIcon className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-100 text-red-700 text-xs sm:text-sm font-medium">
      <ExclamationTriangleIcon className="h-4 w-4" />
      <span className="hidden sm:inline">Parse error</span>
      <span className="sm:hidden">Error</span>
      {onRetry && (
        <button
          onClick={onRetry}
          className="ml-2 text-red-600 hover:text-red-800 transition-colors font-semibold"
          aria-label="Retry parse"
        >
          <ArrowPathIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};

export default ParseStatusBadge;
