"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  EllipsisHorizontalIcon,
  QuestionMarkCircleIcon,
  ClockIcon,
  StarIcon,
  ShareIcon,
  CommandLineIcon,
  TrashIcon,
  RectangleGroupIcon,
  ListBulletIcon,
  AcademicCapIcon,
} from "@heroicons/react/24/outline";

import { Disclosure, Menu } from "@headlessui/react";

// Add these imports at the top with your existing imports
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";

//import { useSearchParams } from "next/navigation";

import ParseTree from "@/components-parser/ParseTree";
import GrammarBreakdown from "@/components-parser/GrammarBreakdown";
import GrammarExplanationSimple from "@/components-parser/GrammarExplanationSimple";
import { FuriganaProvider, FuriganaText, useFurigana } from "@/components/grammar-quiz/furigana";
import Link from "next/link";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";

const gptGrammarUrl = "/llm-api/v1/grammar";

// /grammar-graph?sentence=%E3%81%93%E3%82%93%E3%81%AB%E3%81%A1%E3%81%AF&language=japanese




// Add this interface with your other interfaces
interface Tokens {
  idToken: string;
  accessToken: string;
}

// Interface for analysis history
interface AnalysisHistory {
  sentence: string;
  language: string;
  timestamp: number;
  parseTree?: any;
}

// Interface for favorites
interface Favorite {
  id: string;
  sentence: string;
  language: string;
  timestamp: number;
}

/** A grammar point's page (the slug spells "/" as "-"; the page resolves it back). */
const grammarPointHref = (title: string) =>
  `/japanese/grammarpoint/${encodeURIComponent(title.replace(/\//g, "-"))}`;

/**
 * The grammar points the pattern matcher (POST /e-api/v1/grammar-patterns,
 * no LLM) finds in an analysed Japanese sentence: one muted chip row, each
 * chip with the learner's state dot and a link to the point. The row's
 * height is reserved from the moment the analysis shows, so nothing shifts.
 */
function GrammarHere({ text, darkMode }: { text: string; darkMode: boolean }) {
  const [titles, setTitles] = useState<string[]>([]);
  const grammar = useGrammarStatus("ja");

  useEffect(() => {
    let cancelled = false;
    setTitles([]);
    fetch("/e-api/v1/grammar-patterns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, maxResults: 20 }),
    })
      .then((res) => res.ok ? res.json() : null)
      .then((d) => {
        if (cancelled || !Array.isArray(d?.patterns)) return;
        const found = d.patterns
          .map((p: { title?: unknown }) => p.title)
          .filter((t: unknown): t is string => typeof t === "string" && t.length > 0);
        setTitles(Array.from(new Set<string>(found)));
      })
      .catch(() => {
        /* matcher unreachable - the row stays empty */
      });
    return () => {
      cancelled = true;
    };
  }, [text]);

  return (
    <div className="mt-3 h-6 flex items-center gap-1.5 overflow-x-auto text-xs">
      {titles.length > 0 && (
        <>
          <span className={`shrink-0 ${darkMode ? 'text-[#81a1c1]' : 'text-slate-500'}`}>Grammar here:</span>
          {titles.map((t) => (
            <Link
              key={t}
              href={grammarPointHref(t)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border whitespace-nowrap transition-colors ${
                darkMode
                  ? 'border-[#4c566a] text-[#d8dee9] hover:bg-[#434c5e]'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <GrammarStateDot title={t} lang="ja" point={grammar.get(t) ?? null} />
              <span lang="ja" className="max-w-[14rem] truncate">{t}</span>
            </Link>
          ))}
        </>
      )}
    </div>
  );
}

const HomePage = () => {
  // State to hold the parse tree data
  const [data, setData] = useState(initialData);
  // The Japanese sentence (and its tree) the "Grammar here" row belongs to
  const [grammarHereFor, setGrammarHereFor] = useState<{ text: string; tree: unknown } | null>(null);
  // State for form inputs
  const [sentence, setSentence] = useState("");
  const [language, setLanguage] = useState(""); // Start with empty string
  const [userId, setUserId] = useState("");
  const [forceRefresh, setForceRefresh] = useState(false);
  // Loading state
  const [loading, setLoading] = useState(false);
  const { showFurigana, setShowFurigana } = useFurigana();
  const isJapanese = language === "Japanese";

  // Metadata state
  const [metadata, setMetadata] = useState(null);

  // New feature states
  const [darkMode, setDarkMode] = useState(false);
  const [history, setHistory] = useState<AnalysisHistory[]>([]);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showFavorites, setShowFavorites] = useState(false);
  const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [activeView, setActiveView] = useState<'tree' | 'breakdown' | 'explanation'>('tree');
  const [hasAnalyzed, setHasAnalyzed] = useState(false);

  // Example sentences for each language
  const exampleSentences = {
    Japanese: "私は雨の日曜日の午後にドゥームメタルを聴くのが好きです。",
    English: "I like listening to doom metal on rainy Sunday afternoons.",
    Czech: "Rád poslouchám doom metal v deštivé nedělní odpoledne.",
  };

  // Load preferences and keep dark mode in sync with the global setting
  useEffect(() => {
    // Sidebar toggles a `dark` class on <html> and mirrors it to localStorage
    const readDark = () =>
      document.documentElement.classList.contains('dark') ||
      localStorage.getItem('darkMode') === 'true';
    setDarkMode(readDark());

    const savedHistory = localStorage.getItem('grammarGraphHistory');
    if (savedHistory) {
      setHistory(JSON.parse(savedHistory));
    }

    const savedFavorites = localStorage.getItem('grammarGraphFavorites');
    if (savedFavorites) {
      setFavorites(JSON.parse(savedFavorites));
    }

    // Check if first visit
    const hasVisited = localStorage.getItem('grammarGraphVisited');
    if (!hasVisited) {
      setShowTutorial(true);
      localStorage.setItem('grammarGraphVisited', 'true');
    }

    // Default to the touch-friendly Breakdown view on small screens
    if (window.matchMedia('(max-width: 1023px)').matches) {
      setActiveView('breakdown');
    }

    // Cross-tab dark mode changes
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'darkMode') {
        setDarkMode(e.newValue === 'true');
      }
    };
    window.addEventListener('storage', handleStorageChange);

    // Same-tab dark mode changes (Sidebar mutates the <html> class)
    const observer = new MutationObserver(() => setDarkMode(readDark()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      observer.disconnect();
    };
  }, []);

  // Save history
  const addToHistory = (sentence: string, language: string, parseTree?: any) => {
    const newEntry: AnalysisHistory = {
      sentence,
      language,
      timestamp: Date.now(),
      parseTree,
    };
    const updatedHistory = [newEntry, ...history].slice(0, 10); // Keep last 10
    setHistory(updatedHistory);
    localStorage.setItem('grammarGraphHistory', JSON.stringify(updatedHistory));
  };

  // Remove a single history entry
  const deleteHistoryItem = (index: number) => {
    const updatedHistory = history.filter((_, i) => i !== index);
    setHistory(updatedHistory);
    localStorage.setItem('grammarGraphHistory', JSON.stringify(updatedHistory));
  };

  // Clear all history entries
  const clearHistory = () => {
    setHistory([]);
    localStorage.setItem('grammarGraphHistory', JSON.stringify([]));
  };

  // Add to favorites
  const toggleFavorite = (sentence: string, language: string) => {
    const existingIndex = favorites.findIndex(f => f.sentence === sentence);
    let updatedFavorites;
    
    if (existingIndex >= 0) {
      updatedFavorites = favorites.filter((_, i) => i !== existingIndex);
    } else {
      const newFavorite: Favorite = {
        id: Date.now().toString(),
        sentence,
        language,
        timestamp: Date.now(),
      };
      updatedFavorites = [newFavorite, ...favorites];
    }
    
    setFavorites(updatedFavorites);
    localStorage.setItem('grammarGraphFavorites', JSON.stringify(updatedFavorites));
  };

  const isFavorited = (sentence: string) => {
    return favorites.some(f => f.sentence === sentence);
  };

  // Share functionality
  const handleShare = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('sentence', sentence);
    url.searchParams.set('language', language.toLowerCase());
    
    navigator.clipboard.writeText(url.toString()).then(() => {
      showToast('Link copied to clipboard!');
    });
  };

  // Calculate complexity metrics
  const calculateComplexity = (parseTree: any) => {
    let nodeCount = 0;
    let particleCount = 0;
    let verbCount = 0;
    
    const traverse = (node: any, depth: number = 0) => {
      if (!node) return;
      
      // Skip the root sentence node (depth 0)
      if (depth > 0 && node.type) {
        if (node.type.toLowerCase().includes('particle')) particleCount++;
        if (node.type.toLowerCase().includes('verb')) verbCount++;
        nodeCount++;
      }
      
      if (node.children) {
        node.children.forEach((child: any) => traverse(child, depth + 1));
      }
    };
    
    traverse(parseTree, 0);
    
    return { nodeCount, particleCount, verbCount };
  };


// Add these inside your HomePage component with the other state variables
const [tokens, setTokens] = useState<Tokens>({
  idToken: '',
  accessToken: '',
});
const [toastMessage, setToastMessage] = useState<string | null>(null);

// Local user (always signed in)
const { user, isLoading: authLoading, error: authError } = useUser();

// Get tokens when user is available
useEffect(() => {
  getTokens(setTokens);
}, [user]);

// Toast message utility function
const showToast = (msg: string) => {
  setToastMessage(msg);
  setTimeout(() => setToastMessage(null), 4000);
};

// Utility: extract plain text content from LLM response (supports full OpenAI wrapper)
const getLLMText = (resp: any): string => {
  if (!resp) return "";
  return (
    resp.text ||
    resp?.choices?.[0]?.message?.content ||
    resp?.message?.content ||
    ""
  );
};

// Utility: parse JSON content from LLM response (handles ```json fences)
const parseLLMJson = (resp: any): any => {
  let raw = getLLMText(resp);
  if (!raw) return undefined;

  raw = raw.trim();
  if (raw.startsWith("```")) {
    raw = raw.replace(/^```json\s*/i, "");
    raw = raw.replace(/^```\s*/i, "");
    raw = raw.replace(/```\s*$/i, "");
  }

  try {
    return JSON.parse(raw);
  } catch {
    const first = raw.indexOf("{");
    const last = raw.lastIndexOf("}");
    if (first !== -1 && last !== -1 && last > first) {
      const slice = raw.slice(first, last + 1);
      try {
        return JSON.parse(slice);
      } catch {}
    }
  }
  return undefined;
};









  // Modify the useEffect to use window.location.search
  useEffect(() => {
    // Check if window is defined (it won't be during SSR)
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const querySentence = params.get("sentence");
      const queryLanguage = params.get("language");

      // Rest of your code remains the same
      // Set language
      let initialLanguage = "Japanese";
      if (queryLanguage) {
        const q =
          queryLanguage.charAt(0).toUpperCase() +
          queryLanguage.slice(1).toLowerCase();
        if (q in exampleSentences) initialLanguage = q;
      }
      setLanguage(initialLanguage);

      // Set sentence
      if (querySentence) {
        setSentence(querySentence);
      } else {
        setSentence(exampleSentences[initialLanguage]);
      }

      // Pre-populate the user ID
      // Pre-populate the user ID, e.g., from local storage or generate a new one
      const savedUserId = localStorage.getItem("userId");
      if (savedUserId) {
        setUserId(savedUserId);
      } else {
        const newUserId = `user-${Math.random().toString(36).substring(2, 15)}`;
        setUserId(newUserId);
        localStorage.setItem("userId", newUserId);
      }
    }
  }, []);

  // Update sentence when language changes, only if it's an example sentence
  useEffect(() => {
    const isExampleSentence =
      Object.values(exampleSentences).includes(sentence);
    if (isExampleSentence) {
      setSentence(exampleSentences[language]);
    }
  }, [language, sentence, exampleSentences]);

  // Keyboard shortcuts (avoid clobbering native browser shortcuts)
  useEffect(() => {
    const handleKeyboard = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      // Ctrl/Cmd + Enter: analyze
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runAnalyzeRef.current();
      }

      // "/": focus the sentence input (when not already in a field)
      if (e.key === '/' && !typing) {
        e.preventDefault();
        document.getElementById('sentence')?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyboard);
    return () => window.removeEventListener('keydown', handleKeyboard);
  }, []);






// Core analyze routine (shared by the form submit and the Ctrl/Cmd+Enter shortcut)
const runAnalyze = async () => {
  if (sentence.length > 100) {
    showToast('Sentence cannot exceed 100 characters.');
    return;
  }


  setLoading(true);
  try {
    if (!tokens.idToken) {
      showToast('Authentication token not available. Please try again.');
      setLoading(false);
      return;
    }

    // Use makeAuthenticatedRequest instead of direct axios
    const resp = await makeAuthenticatedRequest(
      'POST',
      "/llm-api/v1/parse-tree",
      tokens.idToken,
      {
        sentence,
        language,
        userId,
        forceRefresh,
      }
    );

    // Parse the JSON tree from the LLM response wrapper
    const parsedTree = parseLLMJson(resp);
    if (!parsedTree) {
      console.warn('Failed to parse parse-tree JSON from response');
      showToast('Could not parse grammar tree from response');
      return;
    }

    // Update the parse tree with the new data from the backend
    setData(parsedTree);
    setHasAnalyzed(true);
    setGrammarHereFor(language === "Japanese" ? { text: sentence, tree: parsedTree } : null);

    // Add to history
    addToHistory(sentence, language, parsedTree);

    // Update metadata from wrapper
    setMetadata({
      model: resp.model,
      tokensUsed: resp?.usage?.total_tokens,
      callTimestamp: resp?.created ? new Date(resp.created * 1000).toISOString() : undefined,
    });
  } catch (error) {
    console.error("Error fetching new parse tree data:", error);
    showToast('Error occurred during grammar analysis');
  } finally {
    setLoading(false);
  }
};

const handleSubmit = (e: React.FormEvent) => {
  e.preventDefault();
  runAnalyze();
};

// Keep the latest analyze routine available to the keyboard handler
const runAnalyzeRef = useRef<() => void>(() => {});
useEffect(() => {
  runAnalyzeRef.current = runAnalyze;
});

  // Shared style helpers
  const cardCls = darkMode ? 'bg-[#3b4252] border-[#4c566a]' : 'bg-white border-slate-200';
  const inputCls = `p-3 border rounded-xl text-sm focus:ring-2 focus:outline-none transition shadow-sm ${
    darkMode
      ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] placeholder-[#616e88] focus:ring-[#88c0d0] focus:border-[#88c0d0]'
      : 'bg-white border-slate-200 text-slate-800 focus:ring-blue-400 focus:border-blue-400'
  }`;
  const iconBtnCls = `p-2 rounded-lg border transition-colors ${
    darkMode
      ? 'bg-[#3b4252] border-[#4c566a] text-[#d8dee9] hover:bg-[#434c5e] hover:text-[#88c0d0]'
      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-blue-600'
  }`;
  const menuItemsCls = `absolute right-0 mt-2 w-52 origin-top-right rounded-xl border shadow-lg focus:outline-none z-30 overflow-hidden ${
    darkMode ? 'bg-[#3b4252] border-[#4c566a]' : 'bg-white border-slate-200'
  }`;
  const badgeCls = `ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
    darkMode ? 'bg-[#5e81ac] text-[#eceff4]' : 'bg-blue-100 text-blue-700'
  }`;
  const menuRow = (active: boolean) =>
    `flex w-full items-center gap-2.5 px-4 py-2.5 text-sm ${
      active
        ? darkMode
          ? 'bg-[#434c5e] text-[#eceff4]'
          : 'bg-slate-50 text-slate-900'
        : darkMode
          ? 'text-[#d8dee9]'
          : 'text-slate-700'
    }`;





return (
  <>
  <div className={`min-h-screen py-12 px-4 sm:px-6 lg:px-8 transition-colors ${
    darkMode 
      ? 'bg-[#2e3440]' 
      : 'bg-gradient-to-br from-slate-50 via-blue-50 to-cyan-50'
  }`}>
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <svg className={`w-7 h-7 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
          </svg>
          <h1 className={`text-2xl sm:text-3xl font-bold ${
            darkMode
              ? 'text-[#88c0d0]'
              : 'bg-gradient-to-r from-blue-600 to-cyan-600 bg-clip-text text-transparent'
          }`}>
            Grammar Graph
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {/* Help */}
          <button type="button" onClick={() => setShowTutorial(true)} title="How it works" className={iconBtnCls}>
            <QuestionMarkCircleIcon className="w-5 h-5" />
          </button>

          {/* Overflow menu */}
          <Menu as="div" className="relative">
            <Menu.Button className={iconBtnCls} title="More options">
              <EllipsisHorizontalIcon className="w-5 h-5" />
            </Menu.Button>
            <Menu.Items className={menuItemsCls}>
              <Menu.Item>
                {({ active }) => (
                  <button type="button" onClick={() => setShowHistory(true)} className={menuRow(active)}>
                    <ClockIcon className="w-4 h-4 flex-shrink-0" />
                    <span>History</span>
                    {history.length > 0 && <span className={badgeCls}>{history.length}</span>}
                  </button>
                )}
              </Menu.Item>
              <Menu.Item>
                {({ active }) => (
                  <button type="button" onClick={() => setShowFavorites(true)} className={menuRow(active)}>
                    <StarIcon className="w-4 h-4 flex-shrink-0" />
                    <span>Favorites</span>
                    {favorites.length > 0 && <span className={badgeCls}>{favorites.length}</span>}
                  </button>
                )}
              </Menu.Item>
              <Menu.Item>
                {({ active }) => (
                  <button type="button" onClick={handleShare} className={menuRow(active)}>
                    <ShareIcon className="w-4 h-4 flex-shrink-0" />
                    <span>Share link</span>
                  </button>
                )}
              </Menu.Item>
              <Menu.Item>
                {({ active }) => (
                  <button type="button" onClick={() => setShowKeyboardShortcuts(true)} className={menuRow(active)}>
                    <CommandLineIcon className="w-4 h-4 flex-shrink-0" />
                    <span>Shortcuts</span>
                  </button>
                )}
              </Menu.Item>
            </Menu.Items>
          </Menu>
        </div>
      </div>

      <p className={`mb-5 text-sm ${darkMode ? 'text-[#81a1c1]' : 'text-slate-500'}`}>
        Visualize a sentence&apos;s grammar - explore it as a tree, a breakdown, or an AI explanation.
      </p>

      {/* Input bar */}
      <form onSubmit={handleSubmit} className={`rounded-2xl border shadow-sm p-3 sm:p-4 mb-5 ${cardCls}`}>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          {/* Language */}
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Language"
            className={`${inputCls} sm:w-44`}
          >
            <option value="Japanese">🇯🇵 Japanese</option>
            <option value="English">🇬🇧 English</option>
            <option value="Czech">🇨🇿 Czech</option>
          </select>

          {/* Sentence */}
          <div className="relative flex-1">
            <input
              type="text"
              id="sentence"
              value={sentence}
              onChange={(e) => setSentence(e.target.value)}
              maxLength={100}
              placeholder="Type a sentence to analyze…"
              required
              className={`${inputCls} w-full pr-11`}
            />
            <button
              type="button"
              onClick={() => toggleFavorite(sentence, language)}
              title={isFavorited(sentence) ? 'Remove from favorites' : 'Add to favorites'}
              className={`absolute right-3 top-1/2 -translate-y-1/2 transition ${
                darkMode ? 'text-[#616e88] hover:text-[#ebcb8b]' : 'text-slate-400 hover:text-amber-500'
              }`}
            >
              <svg className="w-5 h-5" fill={isFavorited(sentence) ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
              </svg>
            </button>
          </div>

          {/* Analyze */}
          <button
            type="submit"
            disabled={loading}
            className={`px-6 py-3 rounded-xl font-medium text-sm transition-all shadow-sm w-full sm:w-auto flex items-center justify-center gap-2 ${
              loading
                ? darkMode
                  ? 'bg-[#5e81ac] text-[#eceff4] cursor-wait'
                  : 'bg-blue-400 text-white cursor-wait'
                : darkMode
                  ? 'bg-gradient-to-r from-[#5e81ac] to-[#81a1c1] text-[#eceff4] hover:opacity-90'
                  : 'bg-gradient-to-r from-blue-500 to-cyan-500 text-white hover:from-blue-600 hover:to-cyan-600'
            }`}
          >
            {loading ? (
              <>
                <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Analyzing…
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                Analyze
              </>
            )}
          </button>
        </div>

        {/* Secondary row: examples + options */}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={`text-xs font-medium ${darkMode ? 'text-[#616e88]' : 'text-slate-500'}`}>Try:</span>
          {Object.keys(exampleSentences).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => {
                setSentence(exampleSentences[lang]);
                setLanguage(lang);
              }}
              className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                darkMode
                  ? 'border-[#4c566a] text-[#88c0d0] hover:border-[#5e81ac] hover:bg-[#2e3440]'
                  : 'border-slate-200 text-blue-600 hover:border-blue-300 hover:bg-blue-50'
              }`}
            >
              {lang}
            </button>
          ))}
          <label className={`ml-auto flex items-center gap-1.5 text-xs cursor-pointer ${darkMode ? 'text-[#81a1c1]' : 'text-slate-500'}`}>
            <input
              type="checkbox"
              checked={forceRefresh}
              onChange={(e) => setForceRefresh(e.target.checked)}
              className="h-3.5 w-3.5 rounded"
            />
            Force refresh
          </label>
          <span className={`text-xs ${darkMode ? 'text-[#616e88]' : 'text-slate-400'}`}>{sentence.length}/100</span>
        </div>
      </form>

      {/* View tabs */}
      <div className="mb-4 flex items-center gap-2">
        <div className={`inline-flex w-full sm:w-auto p-1 rounded-xl border ${darkMode ? 'bg-[#3b4252] border-[#4c566a]' : 'bg-white border-slate-200'}`}>
          {([
            { id: 'tree', label: 'Tree', Icon: RectangleGroupIcon },
            { id: 'breakdown', label: 'Breakdown', Icon: ListBulletIcon },
            { id: 'explanation', label: 'Explanation', Icon: AcademicCapIcon },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id)}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 sm:px-6 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeView === tab.id
                  ? darkMode
                    ? 'bg-[#5e81ac] text-[#eceff4]'
                    : 'bg-blue-500 text-white shadow-sm'
                  : darkMode
                    ? 'text-[#d8dee9] hover:bg-[#434c5e]'
                    : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <tab.Icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>
        {isJapanese && (
          <button
            type="button"
            onClick={() => setShowFurigana(!showFurigana)}
            aria-pressed={showFurigana}
            aria-label="Furigana"
            title={showFurigana ? 'Hide furigana' : 'Show furigana'}
            className={`flex-shrink-0 h-10 w-10 rounded-xl border text-base font-medium transition-colors ${
              showFurigana
                ? darkMode
                  ? 'bg-[#5e81ac]/30 border-[#5e81ac] text-[#88c0d0]'
                  : 'bg-blue-50 border-blue-400 text-blue-700'
                : darkMode
                  ? 'bg-[#3b4252] border-[#4c566a] text-[#81a1c1] hover:bg-[#434c5e]'
                  : 'bg-white border-slate-200 text-slate-400 hover:bg-slate-50'
            }`}
          >
            ふ
          </button>
        )}
      </div>

      {/* Result area */}
      <div>
        {loading ? (
          <div className={`flex justify-center items-center py-24 rounded-2xl border ${cardCls}`}>
            <div className="flex flex-col items-center">
              <svg className={`h-12 w-12 mb-4 animate-spin ${darkMode ? 'text-[#5e81ac]' : 'text-blue-300'}`} fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              <div className={`font-medium ${darkMode ? 'text-[#d8dee9]' : 'text-slate-500'}`}>Analyzing grammar structure…</div>
            </div>
          </div>
        ) : (
          <>
            {activeView === 'tree' && (
              <>
                {isJapanese && showFurigana && (
                  <p lang="ja" className={`mb-3 rounded-xl border px-4 py-3 text-lg leading-loose ${cardCls} ${darkMode ? 'text-[#eceff4]' : 'text-slate-800'}`}>
                    <FuriganaText text={data.value} />
                  </p>
                )}
                <ParseTree data={data} darkMode={darkMode} japanese={isJapanese} />
              </>
            )}
            {activeView === 'breakdown' && <GrammarBreakdown data={data} darkMode={darkMode} japanese={isJapanese} />}
            {activeView === 'explanation' &&
              (
                <div className={`rounded-2xl border shadow-sm overflow-hidden ${cardCls}`}>
                  <GrammarExplanationSimple
                    sentence={sentence}
                    url={gptGrammarUrl}
                    darkMode={darkMode}
                    autoGenerate={hasAnalyzed}
                  />
                </div>
              )}
          </>
        )}
      </div>

      {/* Meta strip */}
      {!loading && activeView !== 'explanation' && data?.translation && (
        <div className={`mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-slate-500'}`}>
          <span className="italic">&ldquo;{data.translation}&rdquo;</span>
          {(() => {
            const c = calculateComplexity(data);
            return (
              <span className="flex items-center gap-3 ml-auto">
                <span>{c.nodeCount} words</span>
                <span>{c.particleCount} particles</span>
                <span>{c.verbCount} verbs</span>
              </span>
            );
          })()}
        </div>
      )}

      {/* Grammar points in the analysed Japanese sentence (only while its tree is shown) */}
      {!loading && grammarHereFor && grammarHereFor.tree === data && (
        <GrammarHere key={grammarHereFor.text} text={grammarHereFor.text} darkMode={darkMode} />
      )}

      {/* Disclaimer Section */}
      <div className="mt-12 max-w-3xl mx-auto">
        <Disclosure>
          {({ open }) => (
            <>
              <Disclosure.Button className={`flex w-full justify-between items-center rounded-xl backdrop-blur-sm px-6 py-4 text-left font-medium hover:opacity-90 focus:outline-none focus-visible:ring-2 transition-all shadow-sm border ${
                darkMode
                  ? 'bg-[#3b4252] text-[#eceff4] border-[#4c566a] focus-visible:ring-[#88c0d0]'
                  : 'bg-white/60 text-slate-700 hover:bg-white/80 border-slate-200 focus-visible:ring-blue-400'
              }`}>
                <div className="flex items-center gap-2">
                  <svg className={`w-5 h-5 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>Disclaimer & Information</span>
                </div>
                {open ? (
                  <ChevronUpIcon className={`h-5 w-5 transition-transform ${darkMode ? 'text-[#616e88]' : 'text-slate-500'}`} />
                ) : (
                  <ChevronDownIcon className={`h-5 w-5 transition-transform ${darkMode ? 'text-[#616e88]' : 'text-slate-500'}`} />
                )}
              </Disclosure.Button>
              <Disclosure.Panel className={`px-6 pt-4 pb-4 text-sm backdrop-blur-sm rounded-b-xl border border-t-0 mt-[-1px] ${
                darkMode
                  ? 'bg-[#3b4252]/60 text-[#d8dee9] border-[#4c566a]'
                  : 'bg-white/40 text-slate-600 border-slate-200'
              }`}>
                <div className="space-y-3">
                  <p className="flex items-start gap-2">
                    <svg className={`w-5 h-5 mt-0.5 flex-shrink-0 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                    </svg>
                    <span>This tool uses GPT-4o for parse tree creation and grammatical analysis.</span>
                  </p>
                  <p className={`flex items-start gap-2 p-3 rounded-lg border font-medium ${
                    darkMode
                      ? 'text-[#ebcb8b] bg-[#2e3440] border-[#ebcb8b]/30'
                      : 'text-amber-700 bg-amber-50 border-amber-200'
                  }`}>
                    <svg className="w-5 h-5 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <span>
                      DISCLAIMER: This tool uses AI for sentence analysis and may occasionally produce inaccurate results.
                      Please verify important grammatical information with additional sources.
                    </span>
                  </p>
                  <p className={`text-xs flex items-center gap-2 ${darkMode ? 'text-[#616e88]' : 'text-slate-500'}`}>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    The functionality of this tool is inspired by{" "}
                    <a
                      href="https://mirinae.io"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`underline font-medium ${
                        darkMode
                          ? 'text-[#88c0d0] hover:text-[#8fbcbb]'
                          : 'text-blue-600 hover:text-blue-800'
                      }`}
                    >
                      mirinae.io
                    </a>
                  </p>
                </div>
              </Disclosure.Panel>
            </>
          )}
        </Disclosure>
      </div>

      {/* Toast Message */}
      {toastMessage && (
        <div className="fixed inset-x-0 bottom-6 flex justify-center pointer-events-none z-50 animate-fadeIn">
          <div className={`backdrop-blur-sm text-sm font-medium px-6 py-3 rounded-full shadow-xl max-w-md text-center border ${
            darkMode
              ? 'bg-[#3b4252]/95 text-[#eceff4] border-[#4c566a]'
              : 'bg-slate-800/90 text-white border-slate-700'
          }`}>
            <div className="flex items-center gap-2 justify-center">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {toastMessage}
            </div>
          </div>
        </div>
      )}

      {/* History Modal */}
      {showHistory && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowHistory(false)}>
          <div className={`rounded-2xl shadow-2xl max-w-2xl w-full max-h-[80vh] overflow-y-auto ${
            darkMode ? 'bg-[#3b4252]' : 'bg-white'
          }`} onClick={(e) => e.stopPropagation()}>
            <div className={`sticky top-0 border-b p-6 flex items-center justify-between rounded-t-2xl ${
              darkMode
                ? 'bg-[#3b4252] border-[#4c566a]'
                : 'bg-white border-slate-200'
            }`}>
              <div className="flex items-center gap-2">
                <svg className={`w-6 h-6 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <h2 className={`text-2xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-slate-800'}`}>Analysis History</h2>
              </div>
              <div className="flex items-center gap-3">
                {history.length > 0 && (
                  <button
                    onClick={clearHistory}
                    className={`text-xs font-medium flex items-center gap-1 transition-colors ${
                      darkMode ? 'text-[#bf616a] hover:text-[#d08770]' : 'text-red-500 hover:text-red-700'
                    }`}
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
                    Clear all
                  </button>
                )}
                <button onClick={() => setShowHistory(false)} className={darkMode ? 'text-[#616e88] hover:text-[#d8dee9]' : 'text-slate-400 hover:text-slate-600'} title="Close">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="p-6">
              {history.length === 0 ? (
                <p className={`text-center py-8 ${darkMode ? 'text-[#616e88]' : 'text-slate-500'}`}>No analysis history yet</p>
              ) : (
                <div className="space-y-3">
                  {history.map((item, index) => (
                    <div key={index} className={`p-4 rounded-xl border hover:shadow-md transition cursor-pointer ${
                      darkMode
                        ? 'bg-[#2e3440] border-[#5e81ac]/30 hover:border-[#88c0d0]/50'
                        : 'bg-gradient-to-r from-blue-50 to-cyan-50 border-blue-200'
                    }`} onClick={() => {
                      setSentence(item.sentence);
                      setLanguage(item.language);
                      if (item.parseTree) setData(item.parseTree);
                      setShowHistory(false);
                    }}>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <p className={`font-medium ${darkMode ? 'text-[#eceff4]' : 'text-slate-800'}`}>{item.sentence}</p>
                          <p className={`text-sm mt-1 ${darkMode ? 'text-[#d8dee9]' : 'text-slate-600'}`}>{item.language}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <p className={`text-xs ${darkMode ? 'text-[#616e88]' : 'text-slate-500'}`}>{new Date(item.timestamp).toLocaleDateString()}</p>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteHistoryItem(index);
                            }}
                            title="Remove from history"
                            aria-label="Remove from history"
                            className={`p-1 rounded transition-colors ${
                              darkMode ? 'text-[#616e88] hover:text-[#bf616a]' : 'text-slate-400 hover:text-red-500'
                            }`}
                          >
                            <TrashIcon className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Favorites Modal */}
      {showFavorites && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowFavorites(false)}>
          <div className={`rounded-2xl shadow-2xl max-w-2xl w-full max-h-[80vh] overflow-y-auto ${
            darkMode ? 'bg-[#3b4252]' : 'bg-white'
          }`} onClick={(e) => e.stopPropagation()}>
            <div className={`sticky top-0 border-b p-6 flex items-center justify-between rounded-t-2xl ${
              darkMode
                ? 'bg-[#3b4252] border-[#4c566a]'
                : 'bg-white border-slate-200'
            }`}>
              <div className="flex items-center gap-2">
                <svg className={`w-6 h-6 ${darkMode ? 'text-[#ebcb8b]' : 'text-amber-500'}`} fill="currentColor" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                </svg>
                <h2 className={`text-2xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-slate-800'}`}>Favorite Sentences</h2>
              </div>
              <button onClick={() => setShowFavorites(false)} className={darkMode ? 'text-[#616e88] hover:text-[#d8dee9]' : 'text-slate-400 hover:text-slate-600'} title="Close">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-6">
              {favorites.length === 0 ? (
                <p className={`text-center py-8 ${darkMode ? 'text-[#616e88]' : 'text-slate-500'}`}>No favorite sentences yet</p>
              ) : (
                <div className="space-y-3">
                  {favorites.map((item) => (
                    <div key={item.id} className={`p-4 rounded-xl border hover:shadow-md transition ${
                      darkMode
                        ? 'bg-[#2e3440] border-[#ebcb8b]/30 hover:border-[#ebcb8b]/50'
                        : 'bg-gradient-to-r from-amber-50 to-orange-50 border-amber-200'
                    }`}>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 cursor-pointer" onClick={() => {
                          setSentence(item.sentence);
                          setLanguage(item.language);
                          setShowFavorites(false);
                        }}>
                          <p className={`font-medium ${darkMode ? 'text-[#eceff4]' : 'text-slate-800'}`}>{item.sentence}</p>
                          <p className={`text-sm mt-1 ${darkMode ? 'text-[#d8dee9]' : 'text-slate-600'}`}>{item.language}</p>
                        </div>
                        <button onClick={() => toggleFavorite(item.sentence, item.language)} className={darkMode ? 'text-[#ebcb8b] hover:text-[#ebcb8b]/70' : 'text-amber-500 hover:text-amber-700'} title="Remove from favorites">
                          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Modal */}
      {showKeyboardShortcuts && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowKeyboardShortcuts(false)}>
          <div className={`rounded-2xl shadow-2xl max-w-md w-full ${darkMode ? 'bg-[#3b4252]' : 'bg-white'}`} onClick={(e) => e.stopPropagation()}>
            <div className={`p-6 rounded-t-2xl ${
              darkMode
                ? 'bg-gradient-to-r from-[#b48ead] to-[#5e81ac] text-[#eceff4]'
                : 'bg-gradient-to-r from-purple-500 to-indigo-500 text-white'
            }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                  </svg>
                  <h2 className="text-2xl font-bold">Keyboard Shortcuts</h2>
                </div>
                <button onClick={() => setShowKeyboardShortcuts(false)} className="text-white/80 hover:text-white" title="Close">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className={darkMode ? 'text-[#d8dee9]' : 'text-slate-700'}>Analyze sentence</span>
                <kbd className={`px-3 py-1 border rounded-lg font-mono text-sm ${
                  darkMode
                    ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4]'
                    : 'bg-slate-100 border-slate-300'
                }`}>Ctrl / ⌘ + Enter</kbd>
              </div>
              <div className="flex items-center justify-between">
                <span className={darkMode ? 'text-[#d8dee9]' : 'text-slate-700'}>Focus input</span>
                <kbd className={`px-3 py-1 border rounded-lg font-mono text-sm ${
                  darkMode
                    ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4]'
                    : 'bg-slate-100 border-slate-300'
                }`}>/</kbd>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tutorial Modal */}
      {showTutorial && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowTutorial(false)}>
          <div className={`rounded-2xl shadow-2xl max-w-2xl w-full max-h-[80vh] overflow-y-auto ${
            darkMode ? 'bg-[#3b4252]' : 'bg-white'
          }`} onClick={(e) => e.stopPropagation()}>
            <div className={`p-6 rounded-t-2xl ${
              darkMode
                ? 'bg-gradient-to-r from-[#5e81ac] to-[#b48ead] text-[#eceff4]'
                : 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white'
            }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                  </svg>
                  <h2 className="text-2xl font-bold">Welcome to Grammar Graph!</h2>
                </div>
                <button onClick={() => setShowTutorial(false)} className="text-white/80 hover:text-white" title="Close">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="p-6 space-y-6">
              <div className="flex gap-4">
                <div className="flex-shrink-0">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${
                    darkMode
                      ? 'bg-[#5e81ac]/30 text-[#88c0d0]'
                      : 'bg-blue-100 text-blue-600'
                  }`}>1</div>
                </div>
                <div>
                  <h3 className={`font-semibold mb-2 ${darkMode ? 'text-[#eceff4]' : 'text-slate-800'}`}>Enter a Sentence</h3>
                  <p className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-slate-600'}`}>Type or select an example sentence in Japanese to analyze its grammatical structure.</p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="flex-shrink-0">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${
                    darkMode
                      ? 'bg-[#88c0d0]/30 text-[#8fbcbb]'
                      : 'bg-cyan-100 text-cyan-600'
                  }`}>2</div>
                </div>
                <div>
                  <h3 className={`font-semibold mb-2 ${darkMode ? 'text-[#eceff4]' : 'text-slate-800'}`}>Explore the Result</h3>
                  <p className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-slate-600'}`}>Switch between Tree, Breakdown and Explanation. Tap any node to see its details; pinch or scroll to zoom, and use the Fit button to recenter.</p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="flex-shrink-0">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${
                    darkMode
                      ? 'bg-[#a3be8c]/30 text-[#a3be8c]'
                      : 'bg-emerald-100 text-emerald-600'
                  }`}>3</div>
                </div>
                <div>
                  <h3 className={`font-semibold mb-2 ${darkMode ? 'text-[#eceff4]' : 'text-slate-800'}`}>Save & Share</h3>
                  <p className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-slate-600'}`}>Star your favorite sentences, export the tree as an image, or share a link with others.</p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="flex-shrink-0">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${
                    darkMode
                      ? 'bg-[#ebcb8b]/30 text-[#ebcb8b]'
                      : 'bg-amber-100 text-amber-600'
                  }`}>4</div>
                </div>
                <div>
                  <h3 className={`font-semibold mb-2 ${darkMode ? 'text-[#eceff4]' : 'text-slate-800'}`}>Use Keyboard Shortcuts</h3>
                  <p className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-slate-600'}`}>Press <kbd className={`px-2 py-1 border rounded text-xs font-mono ${
                    darkMode
                      ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4]'
                      : 'bg-slate-100 border-slate-300'
                  }`}>Ctrl/⌘ + Enter</kbd> to analyze instantly, or <kbd className={`px-2 py-1 border rounded text-xs font-mono ${
                    darkMode
                      ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4]'
                      : 'bg-slate-100 border-slate-300'
                  }`}>/</kbd> to jump to the input.</p>
                </div>
              </div>
              <div className={`pt-4 border-t ${darkMode ? 'border-[#4c566a]' : 'border-slate-200'}`}>
                <button onClick={() => setShowTutorial(false)} className={`w-full px-6 py-3 rounded-xl transition font-medium shadow-lg ${
                  darkMode
                    ? 'bg-gradient-to-r from-[#5e81ac] to-[#b48ead] text-[#eceff4] hover:from-[#5e81ac]/90 hover:to-[#b48ead]/90'
                    : 'bg-gradient-to-r from-indigo-500 to-purple-500 text-white hover:from-indigo-600 hover:to-purple-600'
                }`}>
                  Got it, lets start!
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  </div>
  </>
);
};






























export default function GrammarGraphPage() {
  return (
    <FuriganaProvider>
      <HomePage />
    </FuriganaProvider>
  );
}

// ----------------------- vars ----------------------- //

const initialData = {
  type: "sentence",
  value: "私は雨の日曜日の午後にドゥームメタルを聴くのが好きです。",
  translation: "I like listening to doom metal on rainy Sunday afternoons.",
  children: [
    {
      type: "noun_phrase",
      value: "私は",
      translation: "I",
      children: [
        { type: "pronoun", value: "私", translation: "I" },
        { type: "particle", value: "は", translation: "topic marker" },
      ],
    },
    {
      type: "noun_phrase",
      value: "雨の日曜日の午後に",
      translation: "on rainy Sunday afternoons",
      children: [
        {
          type: "noun_phrase",
          value: "雨の日曜日",
          translation: "rainy Sunday",
          children: [
            { type: "noun", value: "雨", translation: "rain" },
            { type: "particle", value: "の", translation: "possessive / attributive particle" },
            { type: "noun", value: "日曜日", translation: "Sunday" },
          ],
        },
        { type: "particle", value: "の", translation: "possessive / attributive particle" },
        { type: "noun", value: "午後", translation: "afternoon" },
        { type: "particle", value: "に", translation: "time particle" },
      ],
    },
    {
      type: "verb_phrase",
      value: "ドゥームメタルを聴く",
      translation: "listening to doom metal",
      children: [
        { type: "noun", value: "ドゥームメタル", translation: "doom metal" },
        { type: "particle", value: "を", translation: "object marker" },
        { type: "verb", value: "聴く", translation: "listen" },
      ],
    },
    {
      type: "noun_phrase",
      value: "のが",
      translation: "the act of",
      children: [
        { type: "nominalizer", value: "の", translation: "nominalizer (turns the verb into a noun)" },
        { type: "particle", value: "が", translation: "subject marker (object of 好き)" },
      ],
    },
    {
      type: "verb_phrase",
      value: "好きです",
      translation: "like",
      children: [
        { type: "adjective", value: "好き", translation: "liked, fond of (na-adjective)" },
        { type: "copula", value: "です", translation: "polite copula" },
      ],
    },
  ],
};

// --------------------------------------------------------------- //

