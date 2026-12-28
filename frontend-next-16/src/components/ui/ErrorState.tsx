import React from 'react';
import ActionButton from './ActionButton';

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
  details?: string;
}

export default function ErrorState({ message, onRetry, details }: ErrorStateProps) {
  const [showDetails, setShowDetails] = React.useState(false);

  return (
    <div className="flex flex-col items-center justify-center p-12 text-center" role="alert">
      {/* Error Icon */}
      <div className="mb-4">
        <svg
          className="h-16 w-16 text-red-500 dark:text-red-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
        </svg>
      </div>

      {/* Error Message */}
      <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">
        {message}
      </h3>

      <p className="text-sm text-gray-600 dark:text-gray-400 mb-6 max-w-md">
        Something went wrong while loading the data. Please try again.
      </p>

      {/* Retry Button */}
      {onRetry && (
        <ActionButton variant="primary" onClick={onRetry}>
          Try Again
        </ActionButton>
      )}

      {/* Details Section (Collapsible) */}
      {details && (
        <div className="mt-6 w-full max-w-md">
          <button
            onClick={() => setShowDetails(!showDetails)}
            className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 underline focus:outline-none"
          >
            {showDetails ? 'Hide' : 'Show'} error details
          </button>
          {showDetails && (
            <div className="mt-2 p-3 bg-gray-100 dark:bg-gray-800 rounded text-left">
              <pre className="text-xs text-gray-700 dark:text-gray-300 overflow-auto whitespace-pre-wrap">
                {details}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
