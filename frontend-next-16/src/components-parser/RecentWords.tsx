'use client';

import { useState, useEffect } from 'react';
import { BookOpenIcon, XMarkIcon } from '@heroicons/react/24/outline';

interface WordHistoryItem {
  word: string;
  dictionary: string;
  furigana: string;
  timestamp: number;
}

interface RecentWordsProps {
  onWordClick: (word: WordHistoryItem) => void;
  maxItems?: number;
}

const STORAGE_KEY = 'zen-lingo-word-history';

export default function RecentWords({ onWordClick, maxItems = 15 }: RecentWordsProps) {
  const [history, setHistory] = useState<WordHistoryItem[]>([]);

  useEffect(() => {
    loadHistory();
    
    // Listen for storage changes (when other tabs update)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        loadHistory();
      }
    };
    
    // Listen for custom event (when same tab updates)
    const handleHistoryUpdate = () => {
      loadHistory();
    };
    
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('wordHistoryUpdated', handleHistoryUpdate);
    
    // Also poll every 2 seconds to catch updates
    const interval = setInterval(loadHistory, 2000);
    
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('wordHistoryUpdated', handleHistoryUpdate);
      clearInterval(interval);
    };
  }, []);

  const loadHistory = () => {
    if (typeof window === 'undefined') return;
    
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        setHistory(parsed);
      }
    } catch (error) {
      console.error('Failed to load word history:', error);
    }
  };

  const clearHistory = () => {
    if (typeof window === 'undefined') return;
    
    if (confirm('Clear all recent words history?')) {
      localStorage.removeItem(STORAGE_KEY);
      setHistory([]);
    }
  };

  const removeWord = (index: number) => {
    const newHistory = history.filter((_, i) => i !== index);
    setHistory(newHistory);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newHistory));
    }
  };

  const formatTimestamp = (timestamp: number) => {
    const now = Date.now();
    const diff = now - timestamp;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center">
        <BookOpenIcon className="h-16 w-16 text-gray-400 dark:text-gray-600 mb-4" />
        <h3 className="text-lg font-semibold text-gray-900 dark:text-nord6 mb-2">No Recent Words</h3>
        <p className="text-sm text-gray-600 dark:text-nord4">
          Words you look up will appear here for quick reference.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-nord1 rounded-lg p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-nord6">Recent Words ({history.length})</h3>
        <button 
          onClick={clearHistory} 
          className="text-xs text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 font-medium"
        >
          Clear All
        </button>
      </div>

      <div className="space-y-2">
        {history.slice(0, maxItems).map((item, index) => (
          <div key={index} className="flex items-center gap-2 group">
            <button
              onClick={() => onWordClick(item)}
              className="flex-1 flex items-center justify-between p-2 rounded-md bg-gray-50 dark:bg-nord2 hover:bg-gray-100 dark:hover:bg-nord3 transition-colors text-left"
            >
              <div className="flex flex-col">
                <span className="text-sm font-medium text-gray-900 dark:text-nord6">{item.word}</span>
                {item.furigana && (
                  <span className="text-xs text-gray-500 dark:text-nord4">{item.furigana}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400 dark:text-nord4">{formatTimestamp(item.timestamp)}</span>
              </div>
            </button>
            <button
              onClick={() => removeWord(index)}
              className="p-1.5 text-gray-400 dark:text-nord4 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors opacity-0 group-hover:opacity-100"
              aria-label="Remove"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function addToWordHistory(word: string, dictionary: string, furigana: string) {
  if (typeof window === 'undefined') return;

  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    let history: WordHistoryItem[] = stored ? JSON.parse(stored) : [];

    // Remove duplicate if exists
    history = history.filter(item => item.word !== word);

    // Add to beginning
    history.unshift({
      word,
      dictionary,
      furigana,
      timestamp: Date.now(),
    });

    // Limit to 50 items
    history = history.slice(0, 50);

    localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    
    // Dispatch custom event to notify RecentWords component
    window.dispatchEvent(new CustomEvent('wordHistoryUpdated'));
  } catch (error) {
    console.error('Failed to save word to history:', error);
  }
}
