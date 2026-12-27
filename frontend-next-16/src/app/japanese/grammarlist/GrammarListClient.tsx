'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import Link from 'next/link';
import GrammarStateDot from '@/components/knowledge/GrammarStateDot';
import { useGrammarStatus } from '@/features/knowledge/useGrammarStatus';
import { readLocalLearnedGrammar, setLocalLearnedGrammar } from '@/features/knowledge/grammarStatus';
import {
  deckCaptionLead,
  duePart,
  isCarded,
  knownPart,
  JA_GRAMMAR_REVIEW_HREF,
} from '@/features/grammarpoint/grammarCaption';

interface GrammarLevel {
  id: string;
  label: string;
  description: string;
  color: string;
  titles: string[];
}

interface Comparison {
  slug: string;
  a: { term: string; meaning: string };
  b: { term: string; meaning: string };
}

interface GrammarListClientProps {
  levels: GrammarLevel[];
  comparisons: Comparison[];
  /** 'compare' or a level id ('JLPT_N3') from ?tab= / ?level=. */
  initialTab?: string;
}

const COMPARE_TAB = 'compare';

// Storage keys ("studied" ticks live in the shared guest store,
// features/knowledge/grammarStatus readLocalLearnedGrammar, which folds in
// the old 'grammar-studied' key once)
const STORAGE_KEYS = {
  FAVORITES: 'grammar-favorites',
  RECENT: 'grammar-recent',
};

const encodeTitle = (title: string) => {
  return encodeURIComponent(title.replace(/\//g, "-"));
};

// Parse title to separate main text from romanization in brackets
const parseTitle = (title: string) => {
  const match = title.match(/^(.+?)\s*(\([^)]+\))\s*$/);
  if (match) {
    return { main: match[1].trim(), romanization: match[2] };
  }
  return { main: title, romanization: null };
};

const getLevelColorClasses = (color: string, isActive: boolean) => {
  const colors: Record<string, { bg: string; text: string; border: string; hover: string; activeBg: string }> = {
    emerald: {
      bg: 'bg-emerald-50 dark:bg-emerald-900/20',
      text: 'text-emerald-700 dark:text-emerald-400',
      border: 'border-emerald-200 dark:border-emerald-800',
      hover: 'hover:bg-emerald-100 dark:hover:bg-emerald-900/40',
      activeBg: 'bg-emerald-500 dark:bg-emerald-600 text-white',
    },
    sky: {
      bg: 'bg-sky-50 dark:bg-sky-900/20',
      text: 'text-sky-700 dark:text-sky-400',
      border: 'border-sky-200 dark:border-sky-800',
      hover: 'hover:bg-sky-100 dark:hover:bg-sky-900/40',
      activeBg: 'bg-sky-500 dark:bg-sky-600 text-white',
    },
    violet: {
      bg: 'bg-violet-50 dark:bg-violet-900/20',
      text: 'text-violet-700 dark:text-violet-400',
      border: 'border-violet-200 dark:border-violet-800',
      hover: 'hover:bg-violet-100 dark:hover:bg-violet-900/40',
      activeBg: 'bg-violet-500 dark:bg-violet-600 text-white',
    },
    amber: {
      bg: 'bg-amber-50 dark:bg-amber-900/20',
      text: 'text-amber-700 dark:text-amber-400',
      border: 'border-amber-200 dark:border-amber-800',
      hover: 'hover:bg-amber-100 dark:hover:bg-amber-900/40',
      activeBg: 'bg-amber-500 dark:bg-amber-600 text-white',
    },
    rose: {
      bg: 'bg-rose-50 dark:bg-rose-900/20',
      text: 'text-rose-700 dark:text-rose-400',
      border: 'border-rose-200 dark:border-rose-800',
      hover: 'hover:bg-rose-100 dark:hover:bg-rose-900/40',
      activeBg: 'bg-rose-500 dark:bg-rose-600 text-white',
    },
  };
  return colors[color] || colors.violet;
};

const getCardColorClasses = (color: string) => {
  const colors: Record<string, string> = {
    emerald: 'hover:border-emerald-400 dark:hover:border-emerald-500 hover:shadow-emerald-100 dark:hover:shadow-emerald-900/20',
    sky: 'hover:border-sky-400 dark:hover:border-sky-500 hover:shadow-sky-100 dark:hover:shadow-sky-900/20',
    violet: 'hover:border-violet-400 dark:hover:border-violet-500 hover:shadow-violet-100 dark:hover:shadow-violet-900/20',
    amber: 'hover:border-amber-400 dark:hover:border-amber-500 hover:shadow-amber-100 dark:hover:shadow-amber-900/20',
    rose: 'hover:border-rose-400 dark:hover:border-rose-500 hover:shadow-rose-100 dark:hover:shadow-rose-900/20',
  };
  return colors[color] || colors.violet;
};

export default function GrammarListClient({ levels, comparisons, initialTab }: GrammarListClientProps) {
  const [activeTab, setActiveTab] = useState<string>(initialTab ?? 'JLPT_N3');
  const isCompare = activeTab === COMPARE_TAB;
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy] = useState<'default' | 'alphabetical' | 'studied'>('default');
  const [filterBy, setFilterBy] = useState<'all' | 'studied' | 'unstudied' | 'favorites'>('all');
  const [hoveredTitle, setHoveredTitle] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<Record<string, string>>({});
  
  // Progress tracking state
  const [studiedItems, setStudiedItems] = useState<Set<string>>(new Set());
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>([]);
  // One grammar-status request for the whole list; signed out it makes none.
  const grammar = useGrammarStatus('ja');

  // Load from localStorage on mount
  useEffect(() => {
    try {
      setStudiedItems(readLocalLearnedGrammar());
      const storedFavorites = localStorage.getItem(STORAGE_KEYS.FAVORITES);
      const storedRecent = localStorage.getItem(STORAGE_KEYS.RECENT);
      
      if (storedFavorites) setFavorites(new Set(JSON.parse(storedFavorites)));
      if (storedRecent) setRecentlyViewed(JSON.parse(storedRecent));
    } catch (e) {
      console.error('Error loading from localStorage:', e);
    }
  }, []);

  // Save to localStorage
  const saveToStorage = useCallback((key: string, data: Set<string> | string[]) => {
    try {
      const value = data instanceof Set ? Array.from(data) : data;
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.error('Error saving to localStorage:', e);
    }
  }, []);

  // Toggle studied status
  const toggleStudied = useCallback((title: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setStudiedItems(prev => setLocalLearnedGrammar(title, !prev.has(title)));
  }, []);

  // Toggle favorite
  const toggleFavorite = useCallback((title: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setFavorites(prev => {
      const newSet = new Set(prev);
      if (newSet.has(title)) {
        newSet.delete(title);
      } else {
        newSet.add(title);
      }
      saveToStorage(STORAGE_KEYS.FAVORITES, newSet);
      return newSet;
    });
  }, [saveToStorage]);

  // Add to recently viewed
  const addToRecent = useCallback((title: string) => {
    setRecentlyViewed(prev => {
      const filtered = prev.filter(t => t !== title);
      const newRecent = [title, ...filtered].slice(0, 8);
      saveToStorage(STORAGE_KEYS.RECENT, newRecent);
      return newRecent;
    });
  }, [saveToStorage]);

  // Fetch preview on hover
  const fetchPreview = useCallback(async (title: string) => {
    if (previewData[title]) return;
    
    try {
      const apiUrl = '/e-api/v1/grammar-details';
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.grammar?.short_explanation) {
          setPreviewData(prev => ({ ...prev, [title]: data.grammar.short_explanation }));
        }
      }
    } catch (e) {
      console.error('Error fetching preview:', e);
    }
  }, [previewData]);

  const activeLevel = levels.find(l => l.id === activeTab) || levels[2];

  // Dots only for points with a card ("practiced" quiz-only points stay empty).
  const cardOf = useCallback((title: string) => {
    const p = grammar.get(title);
    return isCarded(p) ? p : null;
  }, [grammar]);
  const levelDeck = grammar.status?.counts.byLevel[activeLevel.label];
  const levelDeckCounts = levelDeck
    ? { cards: levelDeck.cards ?? 0, known: levelDeck.known, due: levelDeck.due ?? 0 }
    : null;
  const levelCaptionLead = levelDeckCounts ? deckCaptionLead(levelDeckCounts) : null;

  // Calculate progress for each level
  const levelProgress = useMemo(() => {
    return levels.reduce((acc, level) => {
      const studied = level.titles.filter(t => studiedItems.has(t)).length;
      acc[level.id] = { studied, total: level.titles.length };
      return acc;
    }, {} as Record<string, { studied: number; total: number }>);
  }, [levels, studiedItems]);

  // Filter and sort titles
  const filteredTitles = useMemo(() => {
    let titles = [...activeLevel.titles];
    
    // Apply search filter
    if (searchTerm.trim()) {
      const search = searchTerm.toLowerCase();
      titles = titles.filter(title => title.toLowerCase().includes(search));
    }
    
    // Apply status filter
    if (filterBy === 'studied') {
      titles = titles.filter(t => studiedItems.has(t));
    } else if (filterBy === 'unstudied') {
      titles = titles.filter(t => !studiedItems.has(t));
    } else if (filterBy === 'favorites') {
      titles = titles.filter(t => favorites.has(t));
    }
    
    // Apply sorting
    if (sortBy === 'alphabetical') {
      titles.sort((a, b) => a.localeCompare(b, 'ja'));
    } else if (sortBy === 'studied') {
      titles.sort((a, b) => {
        const aStudied = studiedItems.has(a) ? 1 : 0;
        const bStudied = studiedItems.has(b) ? 1 : 0;
        return bStudied - aStudied;
      });
    }
    
    return titles;
  }, [activeLevel.titles, searchTerm, filterBy, sortBy, studiedItems, favorites]);

  const totalGrammarPoints = levels.reduce((acc, l) => acc + l.titles.length, 0);
  const totalStudied = Array.from(studiedItems).length;
  const totalFavorites = Array.from(favorites).length;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* Header */}
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg border-b border-gray-200 dark:border-[#4c566a]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-[#eceff4] flex items-center gap-3">
                <svg className="w-8 h-8 text-violet-500 dark:text-[#88c0d0]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
                Japanese Grammar
              </h1>
              <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
                {totalGrammarPoints} patterns • {totalStudied} studied • {totalFavorites} favorited
              </p>
            </div>
            
            {/* Progress stats */}
            <div className="flex flex-wrap gap-2">
              {levels.map((level) => {
                const colors = getLevelColorClasses(level.color, false);
                const progress = levelProgress[level.id];
                const percentage = progress ? Math.round((progress.studied / progress.total) * 100) : 0;
                return (
                  <div
                    key={level.id}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium ${colors.bg} ${colors.text} ${colors.border} border relative overflow-hidden`}
                  >
                    <span className="relative z-10">{level.label}: {progress?.studied || 0}/{progress?.total || 0}</span>
                    {percentage > 0 && (
                      <div 
                        className={`absolute inset-0 ${colors.bg} opacity-50`}
                        style={{ width: `${percentage}%` }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Recently Viewed Section */}
        {recentlyViewed.length > 0 && (
          <div className="bg-white dark:bg-[#3b4252] rounded-xl shadow-sm dark:shadow-lg border border-gray-200 dark:border-[#4c566a] p-4 mb-6">
            <div className="flex items-center gap-2 mb-3">
              <svg className="w-5 h-5 text-gray-400 dark:text-[#81a1c1]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="text-sm font-medium text-gray-700 dark:text-[#d8dee9]">Recently Viewed</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {recentlyViewed.map((title) => {
                const { main } = parseTitle(title);
                return (
                  <Link
                    key={title}
                    href={`/japanese/grammarpoint/${encodeTitle(title)}`}
                    className="px-3 py-1.5 bg-gray-100 dark:bg-[#2e3440] text-sm text-gray-700 dark:text-[#d8dee9] rounded-lg hover:bg-gray-200 dark:hover:bg-[#434c5e] transition-colors"
                  >
                    {main}
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab Navigation with Progress */}
        <div className="bg-white dark:bg-[#3b4252] rounded-xl shadow-sm dark:shadow-lg border border-gray-200 dark:border-[#4c566a] p-1.5 mb-6">
          <div className="flex flex-wrap gap-1.5">
            {levels.map((level) => {
              const isActive = activeTab === level.id;
              const colors = getLevelColorClasses(level.color, isActive);
              const progress = levelProgress[level.id];
              const percentage = progress ? Math.round((progress.studied / progress.total) * 100) : 0;
              
              return (
                <button
                  key={level.id}
                  onClick={() => {
                    setActiveTab(level.id);
                    setSearchTerm('');
                    setFilterBy('all');
                    window.history.replaceState(null, '', window.location.pathname);
                  }}
                  className={`flex-1 min-w-[80px] px-3 py-2 rounded-md font-medium transition-all duration-200 relative overflow-hidden ${
                    isActive
                      ? colors.activeBg
                      : `${colors.bg} ${colors.text} ${colors.hover}`
                  }`}
                >
                  <div className="text-center relative z-10">
                    <div className="text-sm font-bold">{level.label}</div>
                    <div className={`text-[10px] ${isActive ? 'text-white/80' : 'opacity-70'}`}>
                      {percentage}% complete
                    </div>
                  </div>
                  {/* Progress bar */}
                  {!isActive && percentage > 0 && (
                    <div 
                      className="absolute bottom-0 left-0 h-1 bg-current opacity-40 transition-all"
                      style={{ width: `${percentage}%` }}
                    />
                  )}
                </button>
              );
            })}
            <button
              onClick={() => {
                setActiveTab(COMPARE_TAB);
                setSearchTerm('');
                setFilterBy('all');
                window.history.replaceState(null, '', '?tab=compare');
              }}
              className={`flex-1 min-w-[80px] px-3 py-2 rounded-md font-medium transition-all duration-200 ${
                isCompare
                  ? 'bg-indigo-600 dark:bg-[#5e81ac] text-white'
                  : 'bg-gray-50 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#4c566a]'
              }`}
            >
              <div className="text-center">
                <div className="text-sm font-bold">Compare</div>
                <div className={`text-[10px] ${isCompare ? 'text-white/80' : 'opacity-70'}`}>
                  {comparisons.length} look-alikes
                </div>
              </div>
            </button>
          </div>
        </div>

        {isCompare && (
          <section aria-label="Grammar comparisons">
            <p className="mb-4 text-sm text-gray-500 dark:text-[#81a1c1]">
              The look-alike patterns learners mix up, side by side with examples.
            </p>
            <ul className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg divide-y divide-gray-200 dark:divide-[#4c566a] border border-gray-200 dark:border-[#4c566a]">
              {comparisons.map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/japanese/grammar-compare/${c.slug}`}
                    className="flex items-center gap-4 px-4 sm:px-5 py-3.5 hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
                  >
                    <span className="shrink-0 w-44 sm:w-60 text-base font-medium text-gray-900 dark:text-[#eceff4]" lang="ja">
                      {c.a.term} <span className="text-gray-400 dark:text-[#81a1c1]">vs</span> {c.b.term}
                    </span>
                    <span className="min-w-0 flex-1 text-sm text-gray-500 dark:text-[#81a1c1] line-clamp-2">
                      {c.a.meaning.split(' / ')[0]} · {c.b.meaning.split(' / ')[0]}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!isCompare && (<>
        {/* Free PDF grammar book - download for the active level */}
        {activeLevel.id.startsWith('JLPT_') && (
          <a
            href={`/downloads/pdf/hanabira_${activeLevel.id.toLowerCase()}_grammar.pdf`}
            download
            className="group flex items-center justify-between gap-4 mb-6 bg-white dark:bg-[#3b4252] rounded-xl shadow-sm dark:shadow-lg border border-gray-200 dark:border-[#4c566a] p-4 hover:shadow-md hover:border-violet-300 dark:hover:border-[#5e81ac] transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex-shrink-0 flex items-center justify-center w-11 h-11 rounded-lg bg-violet-100 dark:bg-[#5e81ac]/30 text-violet-600 dark:text-[#88c0d0]">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
                  Download the JLPT {activeLevel.label} Grammar Book
                  <span className="ml-1.5 font-normal text-gray-400 dark:text-[#81a1c1]">- free PDF</span>
                </p>
                <p className="text-xs text-gray-500 dark:text-[#81a1c1] truncate">
                  All {activeLevel.titles.length} {activeLevel.label} grammar points · furigana examples · clickable table of contents
                </p>
              </div>
            </div>
            <span className="flex-shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-violet-600 dark:bg-[#5e81ac] px-4 py-2.5 text-sm font-semibold text-white group-hover:bg-violet-700 dark:group-hover:bg-[#81a1c1] transition-colors">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Download
            </span>
          </a>
        )}

        {/* Search and Controls */}
        <div className="bg-white dark:bg-[#3b4252] rounded-xl shadow-sm dark:shadow-lg border border-gray-200 dark:border-[#4c566a] p-4 mb-6">
          <div className="flex flex-col gap-4">
            {/* Top row: Search and view toggle */}
            <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
              {/* Search */}
              <div className="relative flex-1 w-full sm:max-w-md">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <svg className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <input
                  type="text"
                  placeholder={`Search ${activeLevel.label} grammar...`}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="block w-full pl-10 pr-10 py-2.5 border border-gray-300 dark:border-[#4c566a] rounded-lg bg-gray-50 dark:bg-[#2e3440] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-2 focus:ring-violet-500 dark:focus:ring-[#88c0d0] focus:border-transparent transition-all"
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                    aria-label="Clear search"
                    title="Clear search"
                  >
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>

              {/* View toggle */}
              <div className="flex items-center gap-4">
                <span className="text-sm text-gray-500 dark:text-[#81a1c1]">
                  {filteredTitles.length} {filteredTitles.length === 1 ? 'pattern' : 'patterns'}
                </span>
                
                <div className="flex items-center bg-gray-100 dark:bg-[#2e3440] rounded-lg p-1">
                  <button
                    onClick={() => setViewMode('grid')}
                    className={`p-2 rounded-md transition-colors ${
                      viewMode === 'grid'
                        ? 'bg-white dark:bg-[#434c5e] text-violet-600 dark:text-[#88c0d0] shadow-sm'
                        : 'text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]'
                    }`}
                    aria-label="Grid view"
                    title="Grid view"
                  >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                    </svg>
                  </button>
                  <button
                    onClick={() => setViewMode('list')}
                    className={`p-2 rounded-md transition-colors ${
                      viewMode === 'list'
                        ? 'bg-white dark:bg-[#434c5e] text-violet-600 dark:text-[#88c0d0] shadow-sm'
                        : 'text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]'
                    }`}
                    aria-label="List view"
                    title="List view"
                  >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom row: Filters and Sort */}
            <div className="flex flex-wrap items-center gap-3 border-t border-gray-200 dark:border-[#4c566a] pt-4">
              {/* Filter buttons */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500 dark:text-[#81a1c1]">Filter:</span>
                {[
                  { id: 'all', label: 'All' },
                  { id: 'unstudied', label: 'Unstudied' },
                  { id: 'studied', label: 'Studied' },
                  { id: 'favorites', label: '★ Favorites' },
                ].map((filter) => (
                  <button
                    key={filter.id}
                    onClick={() => setFilterBy(filter.id as typeof filterBy)}
                    className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                      filterBy === filter.id
                        ? 'bg-violet-500 dark:bg-[#5e81ac] text-white'
                        : 'bg-gray-100 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-200 dark:hover:bg-[#434c5e]'
                    }`}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>

              {/* Divider */}
              <div className="hidden sm:block w-px h-6 bg-gray-200 dark:bg-[#4c566a]" />

              {/* Sort dropdown */}
              <div className="flex items-center gap-2">
                <label htmlFor="sort-select" className="text-xs text-gray-500 dark:text-[#81a1c1]">Sort:</label>
                <select
                  id="sort-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="px-2.5 py-1 text-xs rounded-md bg-gray-100 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9] border-0 focus:ring-2 focus:ring-violet-500 dark:focus:ring-[#88c0d0]"
                  title="Sort grammar points"
                >
                  <option value="default">Default order</option>
                  <option value="alphabetical">Alphabetical</option>
                  <option value="studied">Studied first</option>
                </select>
              </div>

              {/* Your reviews at this level (signed in, once anything is carded) */}
              {levelDeckCounts && levelCaptionLead && (
                <p className="sm:ml-auto text-xs text-gray-500 dark:text-[#81a1c1]">
                  {levelCaptionLead}
                  {knownPart(levelDeckCounts)}
                  {duePart(levelDeckCounts) && (
                    <>
                      {' · '}
                      <Link
                        href={JA_GRAMMAR_REVIEW_HREF}
                        className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                      >
                        {duePart(levelDeckCounts)}
                      </Link>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Grammar Cards */}
        <div className="bg-white dark:bg-[#3b4252] rounded-xl shadow-sm dark:shadow-lg border border-gray-200 dark:border-[#4c566a] p-6">
          {filteredTitles.length === 0 ? (
            <div className="text-center py-12">
              <svg className="mx-auto h-12 w-12 text-gray-400 dark:text-[#81a1c1]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <h3 className="mt-4 text-lg font-medium text-gray-900 dark:text-[#eceff4]">No results found</h3>
              <p className="mt-2 text-gray-500 dark:text-[#81a1c1]">
                {filterBy === 'favorites' ? 'No favorited grammar points yet.' : 
                 filterBy === 'studied' ? 'No studied grammar points yet.' :
                 filterBy === 'unstudied' ? 'All grammar points have been studied!' :
                 'Try adjusting your search term or browse another level.'}
              </p>
              <button
                onClick={() => { setSearchTerm(''); setFilterBy('all'); }}
                className="mt-4 px-4 py-2 bg-violet-500 dark:bg-[#5e81ac] text-white rounded-lg hover:bg-violet-600 dark:hover:bg-[#81a1c1] transition-colors"
              >
                Clear filters
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2">
              {filteredTitles.map((title, index) => {
                const { main, romanization } = parseTitle(title);
                const isStudied = studiedItems.has(title);
                const isFavorite = favorites.has(title);
                const isHovered = hoveredTitle === title;
                
                return (
                  <div
                    key={title}
                    className="relative"
                    onMouseEnter={() => {
                      setHoveredTitle(title);
                      fetchPreview(title);
                    }}
                    onMouseLeave={() => setHoveredTitle(null)}
                  >
                    <Link
                      href={`/japanese/grammarpoint/${encodeTitle(title)}`}
                      onClick={() => addToRecent(title)}
                      className={`group relative block p-2.5 bg-gray-50 dark:bg-[#2e3440] border rounded-lg transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 ${
                        isStudied 
                          ? 'border-green-300 dark:border-green-700 bg-green-50/50 dark:bg-green-900/10' 
                          : 'border-gray-200 dark:border-[#4c566a]'
                      } ${getCardColorClasses(activeLevel.color)}`}
                    >
                      {/* Favorite & Studied indicators */}
                      <div className="absolute top-1 right-1 flex items-center gap-1">
                        <GrammarStateDot title={title} lang="ja" point={cardOf(title)} />
                        {isFavorite && (
                          <span className="text-amber-400 text-xs">★</span>
                        )}
                        {isStudied && (
                          <svg className="w-3.5 h-3.5 text-green-500" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        )}
                      </div>
                      
                      <div className="flex items-start justify-between gap-1 pr-6">
                        <div className="flex-1 min-w-0">
                          <span className="text-gray-800 dark:text-[#eceff4] font-medium text-sm leading-snug group-hover:text-violet-600 dark:group-hover:text-[#88c0d0] transition-colors">
                            {main}
                          </span>
                          {romanization && (
                            <div className="text-xs text-gray-400 dark:text-[#81a1c1] mt-0.5 truncate">
                              {romanization}
                            </div>
                          )}
                        </div>
                      </div>
                      
                      {/* Bottom row with level badge and actions */}
                      <div className="mt-2 flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium ${getLevelColorClasses(activeLevel.color, false).bg} ${getLevelColorClasses(activeLevel.color, false).text}`}>
                            {activeLevel.label}
                          </span>
                          <span className="text-[10px] text-gray-400 dark:text-[#81a1c1]">
                            #{activeLevel.titles.indexOf(title) + 1}
                          </span>
                        </div>
                        
                        {/* Action buttons */}
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => toggleFavorite(title, e)}
                            className={`p-1 rounded transition-colors ${isFavorite ? 'text-amber-400' : 'text-gray-400 hover:text-amber-400'}`}
                            title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                          >
                            <svg className="w-3.5 h-3.5" fill={isFavorite ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                            </svg>
                          </button>
                          <button
                            onClick={(e) => toggleStudied(title, e)}
                            className={`p-1 rounded transition-colors ${isStudied ? 'text-green-500' : 'text-gray-400 hover:text-green-500'}`}
                            title={isStudied ? 'Mark as not studied' : 'Mark as studied'}
                          >
                            <svg className="w-3.5 h-3.5" fill={isStudied ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </Link>
                    
                    {/* Hover Preview Tooltip */}
                    {isHovered && previewData[title] && (
                      <div className="absolute z-50 left-0 right-0 top-full mt-1 p-3 bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] rounded-lg shadow-xl text-xs text-gray-600 dark:text-[#d8dee9] max-w-xs">
                        <div className="font-medium text-gray-800 dark:text-[#eceff4] mb-1">{main}</div>
                        <p className="line-clamp-3">{previewData[title]}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
              {filteredTitles.map((title, index) => {
                const { main, romanization } = parseTitle(title);
                const isStudied = studiedItems.has(title);
                const isFavorite = favorites.has(title);
                
                return (
                  <div
                    key={title}
                    className="group flex items-center justify-between py-2.5 px-3 -mx-3 hover:bg-gray-50 dark:hover:bg-[#434c5e] rounded-lg transition-colors"
                  >
                    <Link
                      href={`/japanese/grammarpoint/${encodeTitle(title)}`}
                      onClick={() => addToRecent(title)}
                      className="flex items-center gap-3 flex-1 min-w-0"
                    >
                      <span className="text-xs text-gray-400 dark:text-[#81a1c1] font-mono w-6">
                        {String(activeLevel.titles.indexOf(title) + 1).padStart(2, '0')}
                      </span>
                      <GrammarStateDot title={title} lang="ja" point={cardOf(title)} />
                      
                      {/* Status indicators */}
                      <div className="flex items-center gap-1 w-8">
                        {isFavorite && <span className="text-amber-400 text-sm">★</span>}
                        {isStudied && (
                          <svg className="w-4 h-4 text-green-500" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        )}
                      </div>
                      
                      <div className="min-w-0">
                        <span className={`text-sm font-medium transition-colors ${isStudied ? 'text-green-700 dark:text-green-400' : 'text-gray-800 dark:text-[#eceff4]'} group-hover:text-violet-600 dark:group-hover:text-[#88c0d0]`}>
                          {main}
                        </span>
                        {romanization && (
                          <span className="ml-2 text-xs text-gray-400 dark:text-[#81a1c1]">
                            {romanization}
                          </span>
                        )}
                      </div>
                    </Link>
                    
                    <div className="flex items-center gap-2">
                      {/* Action buttons */}
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={(e) => toggleFavorite(title, e)}
                          className={`p-1.5 rounded transition-colors ${isFavorite ? 'text-amber-400' : 'text-gray-400 hover:text-amber-400'}`}
                          title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                        >
                          <svg className="w-4 h-4" fill={isFavorite ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                          </svg>
                        </button>
                        <button
                          onClick={(e) => toggleStudied(title, e)}
                          className={`p-1.5 rounded transition-colors ${isStudied ? 'text-green-500' : 'text-gray-400 hover:text-green-500'}`}
                          title={isStudied ? 'Mark as not studied' : 'Mark as studied'}
                        >
                          <svg className="w-4 h-4" fill={isStudied ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        </button>
                      </div>
                      
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium ${getLevelColorClasses(activeLevel.color, false).bg} ${getLevelColorClasses(activeLevel.color, false).text}`}>
                        {activeLevel.label}
                      </span>
                      <svg className="w-4 h-4 text-gray-400 dark:text-[#81a1c1] group-hover:text-violet-500 dark:group-hover:text-[#88c0d0] transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        </>)}

        {/* Level Quick Jump */}
        <div className="mt-6 bg-white dark:bg-[#3b4252] rounded-xl shadow-sm dark:shadow-lg border border-gray-200 dark:border-[#4c566a] p-4">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-[#81a1c1]">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              Quick jump to level:
            </div>
            <div className="flex flex-wrap gap-2">
              {levels.map((level) => {
                const isActive = activeTab === level.id;
                const colors = getLevelColorClasses(level.color, false);
                const progress = levelProgress[level.id];
                
                return (
                  <button
                    key={level.id}
                    onClick={() => {
                      setActiveTab(level.id);
                      setSearchTerm('');
                      setFilterBy('all');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    disabled={isActive}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                      isActive
                        ? 'bg-gray-200 dark:bg-[#4c566a] text-gray-500 dark:text-[#81a1c1] cursor-not-allowed'
                        : `${colors.bg} ${colors.text} ${colors.hover} border ${colors.border}`
                    }`}
                  >
                    {level.label} ({progress?.studied || 0}/{progress?.total || 0})
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-[#3b4252] border-t border-gray-200 dark:border-[#4c566a] mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <p className="text-center text-sm text-gray-500 dark:text-[#81a1c1]">
            © {new Date().getFullYear()} Hanabira - Japanese Learning Platform
          </p>
        </div>
      </footer>
    </div>
  );
}
