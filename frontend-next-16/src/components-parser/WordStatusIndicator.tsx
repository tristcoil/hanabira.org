'use client';

import React from 'react';
import { useParserStore } from '@/features/parser/store';

/**
 * Word status badge for visual indication on parsed words.
 * Shows a small dot/indicator based on known/unknown/seen status.
 */
interface WordStatusIndicatorProps {
  status?: 'known' | 'unknown' | 'seen' | null;
  className?: string;
}

export const WordStatusIndicator: React.FC<WordStatusIndicatorProps> = ({ status, className = '' }) => {
  const darkMode = useParserStore(s => s.darkMode);
  
  if (!status) return null;

  if (darkMode) {
    // Dark mode colors
    const statusConfig = {
      known: { color: 'text-green-300', bg: 'bg-green-900', label: 'Known', icon: '✓' },
      unknown: { color: 'text-yellow-300', bg: 'bg-yellow-900', label: 'Unknown', icon: '?' },
      seen: { color: 'text-blue-300', bg: 'bg-blue-900', label: 'Seen', icon: '•' },
    };

    const config = statusConfig[status] || null;
    if (!config) return null;

    return (
      <span
        className={`inline-block w-1.5 h-1.5 rounded-full ${config.bg} ${config.color} ml-0.5 ${className}`}
        title={config.label}
        aria-label={`Word status: ${config.label}`}
      />
    );
  }

  // Light mode colors
  const statusConfig = {
    known: { color: 'text-green-600', bg: 'bg-green-100', label: 'Known', icon: '✓' },
    unknown: { color: 'text-yellow-600', bg: 'bg-yellow-100', label: 'Unknown', icon: '?' },
    seen: { color: 'text-blue-600', bg: 'bg-blue-100', label: 'Seen', icon: '•' },
  };

  const config = statusConfig[status] || null;
  if (!config) return null;

  return (
    <span
      className={`inline-block w-1.5 h-1.5 rounded-full ${config.bg} ${config.color} ml-0.5 ${className}`}
      title={config.label}
      aria-label={`Word status: ${config.label}`}
    />
  );
};

