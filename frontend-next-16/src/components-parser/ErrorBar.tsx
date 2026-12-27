'use client';

import React from 'react';
import { useParserStore } from '@/features/parser/store';
import { ExclamationTriangleIcon, BoltIcon, ArrowPathIcon, XMarkIcon } from '@heroicons/react/24/outline';

interface ErrorBarProps {
  message: string;
  onDismiss?: () => void;
  onRetry?: () => void;
  type?: 'error' | 'warning';
}

const ErrorBar: React.FC<ErrorBarProps> = ({ message, onDismiss, onRetry, type = 'error' }) => {
  const darkMode = useParserStore(s => s.darkMode);
  
  if (darkMode) {
    // Dark mode styling using Nord palette
    const bgColor = type === 'error' 
      ? 'bg-red-950 border-red-700' 
      : 'bg-yellow-950 border-yellow-700';
    const textColor = type === 'error' ? 'text-red-100' : 'text-yellow-100';
    const iconColor = type === 'error' ? 'text-red-300' : 'text-yellow-300';
    const buttonColor = type === 'error' 
      ? 'bg-red-900 text-red-100 hover:bg-red-800' 
      : 'bg-yellow-900 text-yellow-100 hover:bg-yellow-800';

    return (
      <div className={`border-l-4 ${bgColor} p-3 sm:p-4 mb-4 rounded-r flex items-start justify-between gap-3`}>
        <div className="flex items-start gap-3">
          <span className={`${iconColor} flex-shrink-0`}>
            {type === 'error' ? <ExclamationTriangleIcon className="h-5 w-5" /> : <BoltIcon className="h-5 w-5" />}
          </span>
          <p className={`text-sm sm:text-base ${textColor} font-medium flex-1`}>{message}</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {onRetry && (
            <button
              onClick={onRetry}
              className={`flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 rounded text-xs sm:text-sm font-medium ${buttonColor} transition-colors whitespace-nowrap`}
            >
              <ArrowPathIcon className="h-3 w-3 sm:h-4 sm:w-4" />
              Retry
            </button>
          )}
          {onDismiss && (
            <button
              onClick={onDismiss}
              className={`px-2 py-1 rounded text-xs sm:text-sm ${textColor} hover:opacity-70 transition-opacity`}
              aria-label="Dismiss error"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // Light mode styling (original)
  const bgColor = type === 'error' ? 'bg-red-50 border-red-300' : 'bg-yellow-50 border-yellow-300';
  const textColor = type === 'error' ? 'text-red-800' : 'text-yellow-800';
  const iconColor = type === 'error' ? 'text-red-600' : 'text-yellow-600';
  const buttonColor = type === 'error' 
    ? 'bg-red-100 text-red-700 hover:bg-red-200' 
    : 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200';

  return (
    <div className={`border-l-4 ${bgColor} p-3 sm:p-4 mb-4 rounded-r flex items-start justify-between gap-3`}>
      <div className="flex items-start gap-3">
        <span className={`${iconColor} flex-shrink-0`}>
          {type === 'error' ? <ExclamationTriangleIcon className="h-5 w-5" /> : <BoltIcon className="h-5 w-5" />}
        </span>
        <p className={`text-sm sm:text-base ${textColor} font-medium flex-1`}>{message}</p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        {onRetry && (
          <button
            onClick={onRetry}
            className={`flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 rounded text-xs sm:text-sm font-medium ${buttonColor} transition-colors whitespace-nowrap`}
          >
            <ArrowPathIcon className="h-3 w-3 sm:h-4 sm:w-4" />
            Retry
          </button>
        )}
        {onDismiss && (
          <button
            onClick={onDismiss}
            className={`px-2 py-1 rounded text-xs sm:text-sm ${textColor} hover:opacity-70 transition-opacity`}
            aria-label="Dismiss error"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
};

export default ErrorBar;
