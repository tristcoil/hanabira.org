"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { useUser } from "@/lib/localUser";
import {
  DocumentTextIcon,
  PlusIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  BookOpenIcon,
  LinkIcon,
  TagIcon,
  XMarkIcon,
  ChevronDownIcon,
  Squares2X2Icon,
  ListBulletIcon,
  ArrowTopRightOnSquareIcon,
  PencilIcon,
} from "@heroicons/react/24/outline";
// §2.5 article coverage chips + encounter sync + reading credit
import {
  textDigest,
  tokenizeArticle,
  summarizeArticleCoverage,
  summarizeArticleKanji,
  sendArticleEncountersOnce,
  sendReadingCreditOnce,
  recordTextCoverage,
  fetchLastTextCoverage,
  type TextCoverageSummary,
} from "./textInsights";
import { fetchLexemeFlags, type LexemeFlags } from "@/features/knowledge/encounterSync";
import { LEECH_CHIP } from "@/features/knowledge/stateStyles";

interface TextDocument {
  _id: string;
  topic: string;
  sourceLink: string;
  actualText: string;
  p_tag: string;
  s_tag: string;
  userId: string;
  lang: string;
  createdAt?: string;
}

type ViewMode = 'grid' | 'list';

const ArticlesLibrary = () => {
  const { user } = useUser();
  const router = useRouter();
  
  // Dark mode state
  const [darkMode, setDarkMode] = useState(false);
  
  // Core state
  const [texts, setTexts] = useState<TextDocument[]>([]);
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // UI state
  const [showAddForm, setShowAddForm] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [editingText, setEditingText] = useState<TextDocument | null>(null);
  const [selectedText, setSelectedText] = useState<TextDocument | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [showEditAdvancedFields, setShowEditAdvancedFields] = useState(false);
  
  // Form state
  const [newText, setNewText] = useState({
    topic: "",
    sourceLink: "",
    actualText: "",
    p_tag: "article",
    s_tag: "general",
    userId: "",
    lang: "ja",
  });


  // Dark mode sync from localStorage
  useEffect(() => {
    const syncDarkMode = () => {
      const savedMode = localStorage.getItem("darkMode");
      setDarkMode(savedMode === "true");
    };

    syncDarkMode();
    window.addEventListener("storage", syncDarkMode);
    const interval = setInterval(syncDarkMode, 500);

    return () => {
      window.removeEventListener("storage", syncDarkMode);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    setNewText((prev) => ({ ...prev, userId: user.sub || "" }));
    getTokens(setTokens);
  }, [user]);

  useEffect(() => {
    if (tokens.idToken && user?.sub) {
      fetchTexts(user.sub);
    }
  }, [tokens, user?.sub]);

  // Each text's last measured "% known" by content digest (signed in): read
  // from the stored measurements, never by re-tokenizing the texts.
  const [lastPct, setLastPct] = useState<Record<string, number>>({});
  const digests = useMemo(() => new Map(texts.map((t) => [t._id, textDigest(t.actualText)])), [texts]);
  const pctOf = (t: TextDocument) => lastPct[digests.get(t._id) ?? ""];
  useEffect(() => {
    if (!tokens.idToken) return;
    let cancelled = false;
    void fetchLastTextCoverage().then((m) => {
      if (!cancelled) setLastPct((cur) => ({ ...m, ...cur }));
    });
    return () => {
      cancelled = true;
    };
  }, [tokens.idToken]);

  // §2.5: coverage/leech/due chips for the article open in the view modal
  const [selectedCoverage, setSelectedCoverage] = useState<TextCoverageSummary | null>(null);
  const [selectedKanjiCov, setSelectedKanjiCov] = useState<{ known: number; total: number } | null>(null);
  const [selectedFlags, setSelectedFlags] = useState<LexemeFlags | null>(null);

  /**
   * §2.5 view modal = "the current text": tokenize once via the shared
   * d-api MeCab helper, then coverage vs. known words (anonymous fallback
   * to the text-parser's local statuses), leech/due flags (logged-in only),
   * and one encounter batch per distinct text per session (digest guard).
   * Japanese only - the tokenizer and lexeme log are jp.
   */
  useEffect(() => {
    setSelectedCoverage(null);
    setSelectedKanjiCov(null);
    setSelectedFlags(null);
    if (!selectedText) return;
    const { actualText, topic } = selectedText;
    let cancelled = false;
    void summarizeArticleKanji(actualText).then((kc) => {
      if (!cancelled && kc) setSelectedKanjiCov(kc);
    });
    (async () => {
      const freq = await tokenizeArticle(actualText);
      if (!freq || cancelled) return;
      const cov = await summarizeArticleCoverage(freq);
      if (cancelled) return;
      if (cov) {
        setSelectedCoverage(cov);
        // Remembered, so the card shows this text's last % without re-measuring.
        void recordTextCoverage(actualText, topic, freq, cov);
        setLastPct((cur) => ({ ...cur, [textDigest(actualText)]: cov.pct }));
      }
      const flags = await fetchLexemeFlags(freq.words.map(([w]) => w));
      if (cancelled) return;
      setSelectedFlags(flags);
      void sendArticleEncountersOnce(actualText, topic, freq);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedText]);

  /**
   * §2.5 reading credit: a ≥500-char article kept open ≥5 minutes with any
   * interaction since load earns today's reading activity credit (the helper
   * enforces the once-per-day guard + token gate). Scroll is captured because
   * the modal body scrolls in an inner div that doesn't bubble to window.
   */
  useEffect(() => {
    if (!selectedText || selectedText.actualText.length < 500) return;
    const loadedAt = Date.now();
    let interactedAt = 0;
    const onInteract = () => {
      interactedAt = Date.now();
    };
    window.addEventListener('scroll', onInteract, true);
    window.addEventListener('click', onInteract);
    window.addEventListener('keydown', onInteract);
    const intervalId = window.setInterval(() => {
      const elapsedMs = Date.now() - loadedAt;
      if (elapsedMs >= 5 * 60_000 && interactedAt > loadedAt) {
        void sendReadingCreditOnce(Math.floor(elapsedMs / 60_000));
      }
    }, 30_000);
    return () => {
      window.removeEventListener('scroll', onInteract, true);
      window.removeEventListener('click', onInteract);
      window.removeEventListener('keydown', onInteract);
      window.clearInterval(intervalId);
    };
  }, [selectedText]);

  const fetchTexts = async (userId: string) => {
    try {
      const data = await makeAuthenticatedRequest(
        "GET",
        `/f-api/v1/japanese-texts/${userId}`,
        tokens.idToken
      );
      setTexts(data);
    } catch (error) {
      console.error("Error fetching texts:", error);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setNewText({ ...newText, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const data = await makeAuthenticatedRequest(
        "POST",
        "/f-api/v1/japanese-texts",
        tokens.idToken,
        newText
      );
      setTexts([...texts, data]);
      setNewText({
        topic: "",
        sourceLink: "",
        actualText: "",
        p_tag: "article",
        s_tag: "general",
        userId: newText.userId,
        lang: "ja",
      });
      setShowAddForm(false);
      // §2.5: a submitted text counts as loaded for reading - fire-and-forget;
      // the per-text session guard inside the helper prevents duplicates.
      void sendArticleEncountersOnce(newText.actualText, newText.topic);
    } catch (error) {
      console.error("Error posting new text:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this article?")) return;
    
    try {
      await makeAuthenticatedRequest(
        "DELETE",
        `/f-api/v1/japanese-texts/${id}`,
        tokens.idToken
      );
      setTexts(texts.filter((text) => text._id !== id));
      if (selectedText && selectedText._id === id) {
        setSelectedText(null);
      }
    } catch (error) {
      console.error("Error deleting text:", error);
    }
  };

  const startEditing = (text: TextDocument) => {
    setEditingText({ ...text });
    setShowEditForm(true);
    setSelectedText(null);
  };

  const handleEditInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    if (!editingText) return;
    setEditingText({ ...editingText, [e.target.name]: e.target.value });
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingText) return;
    
    setIsSubmitting(true);
    try {
      const data = await makeAuthenticatedRequest(
        "PUT",
        `/f-api/v1/japanese-texts/${editingText._id}`,
        tokens.idToken,
        {
          topic: editingText.topic,
          sourceLink: editingText.sourceLink,
          actualText: editingText.actualText,
          p_tag: editingText.p_tag,
          s_tag: editingText.s_tag,
          lang: editingText.lang,
        }
      );
      // Update the texts array with the edited text
      setTexts(texts.map((t) => t._id === editingText._id ? { ...t, ...data } : t));
      setShowEditForm(false);
      setEditingText(null);
    } catch (error) {
      console.error("Error updating text:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const openInReader = (text: TextDocument) => {
    // §2.5: opening in the reader = the text becomes "the current text" -
    // fire-and-forget encounter sync (session guard inside; survives the
    // client-side navigation below).
    void sendArticleEncountersOnce(text.actualText, text.topic);

    // Store the text in sessionStorage for the reader to pick up.
    // contentId (§2.5 follow-up): the same digest sendArticleEncountersOnce
    // guards on, so the text-parser side attributes its encounters to the
    // identical "custom:<digest>" id and shares the one
    // "encSent:custom:<digest>" session guard. Older readers of this payload
    // simply ignore the extra field.
    sessionStorage.setItem('readerText', JSON.stringify({
      text: text.actualText,
      title: text.topic,
      source: text.sourceLink,
      lang: text.lang,
      contentId: `custom:${textDigest(text.actualText)}`,
    }));
    
    router.push(`/text-parser?type=custom_text&lang=ja&source=library`);
  };

  // Filter and search texts
  const filteredTexts = useMemo(() => {
    return texts.filter((text) => {
      // Korean texts from the server build cannot be read here
      if (text.lang === 'ko') return false;
      
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        return (
          text.topic.toLowerCase().includes(query) ||
          text.actualText.toLowerCase().includes(query) ||
          text.p_tag.toLowerCase().includes(query) ||
          text.s_tag.toLowerCase().includes(query)
        );
      }
      
      return true;
    });
  }, [texts, searchQuery]);

  // Stats
  const stats = useMemo(() => {
    return { total: texts.filter(t => t.lang !== 'ko').length };
  }, [texts]);

  const getLanguageLabel = (lang: string) => {
    return '日本語';
  };

  const getLanguageColor = (lang: string) => {
    return 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300';
  };



  return (
    <div className={`min-h-screen ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
      {/* Header */}
      <header className={`sticky top-0 z-40 ${darkMode ? 'bg-[#3b4252] border-b border-[#4c566a]' : 'bg-white border-b border-gray-200'} shadow-sm`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3">
              <BookOpenIcon className={`h-8 w-8 ${darkMode ? 'text-[#88c0d0]' : 'text-gray-700'}`} />
              <div>
                <h1 className={`text-xl font-bold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                  Articles Library
                </h1>
                <p className={`text-sm ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                  {stats.total} articles
                </p>
              </div>
            </div>
            
            <button
              onClick={() => setShowAddForm(true)}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-medium transition-all ${
                darkMode 
                  ? 'bg-[#a3be8c] text-[#2e3440] hover:bg-[#a3be8c]/90' 
                  : 'bg-gray-800 text-white hover:bg-gray-700'
              }`}
            >
              <PlusIcon className="h-5 w-5" />
              Add Article
            </button>
          </div>
        </div>
      </header>

      {/* Toolbar */}
      <div className={`${darkMode ? 'bg-[#3b4252]/50' : 'bg-white/50'} backdrop-blur-sm border-b ${darkMode ? 'border-[#4c566a]' : 'border-gray-200'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <MagnifyingGlassIcon className={`absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-400'}`} />
              <input
                type="text"
                placeholder="Search articles..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`w-full pl-10 pr-4 py-2 rounded-lg border ${
                  darkMode 
                    ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] placeholder-[#81a1c1] focus:border-[#88c0d0]' 
                    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400 focus:border-gray-500'
                } focus:outline-none focus:ring-2 focus:ring-opacity-20 ${darkMode ? 'focus:ring-[#88c0d0]' : 'focus:ring-gray-500'}`}
              />
            </div>
            
            <div className="flex items-center gap-2">
              {/* View Mode Toggle */}
              <div className={`flex rounded-lg border ${darkMode ? 'border-[#4c566a]' : 'border-gray-300'} overflow-hidden`}>
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-2 transition-colors ${
                    viewMode === 'grid'
                      ? darkMode ? 'bg-[#5e81ac] text-[#eceff4]' : 'bg-gray-800 text-white'
                      : darkMode ? 'bg-[#3b4252] text-[#d8dee9] hover:bg-[#434c5e]' : 'bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                  title="Grid view"
                >
                  <Squares2X2Icon className="h-5 w-5" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-2 transition-colors ${
                    viewMode === 'list'
                      ? darkMode ? 'bg-[#5e81ac] text-[#eceff4]' : 'bg-gray-800 text-white'
                      : darkMode ? 'bg-[#3b4252] text-[#d8dee9] hover:bg-[#434c5e]' : 'bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                  title="List view"
                >
                  <ListBulletIcon className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {filteredTexts.length === 0 ? (
          <div className={`text-center py-16 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
            {texts.length === 0 ? (
              <>
                <DocumentTextIcon className="h-16 w-16 mx-auto mb-4 opacity-50" />
                <h3 className={`text-lg font-medium mb-2 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
                  No articles yet
                </h3>
                <p className="mb-4">Start building your reading library by adding your first article</p>
                <button
                  onClick={() => setShowAddForm(true)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium ${
                    darkMode 
                      ? 'bg-[#5e81ac] text-[#eceff4] hover:bg-[#81a1c1]' 
                      : 'bg-gray-800 text-white hover:bg-gray-700'
                  }`}
                >
                  <PlusIcon className="h-5 w-5" />
                  Add Your First Article
                </button>
              </>
            ) : (
              <>
                <MagnifyingGlassIcon className="h-16 w-16 mx-auto mb-4 opacity-50" />
                <h3 className={`text-lg font-medium mb-2 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
                  No matching articles
                </h3>
                <p>Try adjusting your search or filter criteria</p>
              </>
            )}
          </div>
        ) : viewMode === 'grid' ? (
          /* Grid View */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredTexts.map((text) => (
              <ArticleCard
                key={text._id}
                text={text}
                knownPct={pctOf(text)}
                darkMode={darkMode}
                onOpenReader={() => openInReader(text)}
                onView={() => setSelectedText(text)}
                onDelete={() => handleDelete(text._id)}
                getLanguageLabel={getLanguageLabel}
                getLanguageColor={getLanguageColor}
              />
            ))}
          </div>
        ) : (
          /* List View */
          <div className="space-y-3">
            {filteredTexts.map((text) => (
              <ArticleListItem
                key={text._id}
                text={text}
                knownPct={pctOf(text)}
                darkMode={darkMode}
                onOpenReader={() => openInReader(text)}
                onView={() => setSelectedText(text)}
                onDelete={() => handleDelete(text._id)}
                getLanguageLabel={getLanguageLabel}
                getLanguageColor={getLanguageColor}
              />
            ))}
          </div>
        )}
      </main>

      {/* Add Article Modal */}
      {showAddForm && (
        <AddArticleModal
          darkMode={darkMode}
          newText={newText}
          onInputChange={handleInputChange}
          onSubmit={handleSubmit}
          onClose={() => setShowAddForm(false)}
          isSubmitting={isSubmitting}
          showAdvancedFields={showAdvancedFields}
          setShowAdvancedFields={setShowAdvancedFields}
        />
      )}

      {/* View Article Modal */}
      {selectedText && (
        <ViewArticleModal
          text={selectedText}
          darkMode={darkMode}
          coverage={selectedCoverage}
          kanjiCoverage={selectedKanjiCov}
          flags={selectedFlags}
          onClose={() => setSelectedText(null)}
          onOpenReader={() => openInReader(selectedText)}
          onDelete={() => handleDelete(selectedText._id)}
          onEdit={() => startEditing(selectedText)}
          getLanguageLabel={getLanguageLabel}
          getLanguageColor={getLanguageColor}
        />
      )}

      {/* Edit Article Modal */}
      {showEditForm && editingText && (
        <EditArticleModal
          darkMode={darkMode}
          editingText={editingText}
          onInputChange={handleEditInputChange}
          onSubmit={handleUpdate}
          onClose={() => {
            setShowEditForm(false);
            setEditingText(null);
          }}
          isSubmitting={isSubmitting}
          showAdvancedFields={showEditAdvancedFields}
          setShowAdvancedFields={setShowEditAdvancedFields}
        />
      )}
    </div>
  );
};

export default ArticlesLibrary;

// ============ Sub-components ============

interface ArticleCardProps {
  text: TextDocument;
  /** Last measured "% known" of this text, when it has been measured. */
  knownPct?: number;
  darkMode: boolean;
  onOpenReader: () => void;
  onView: () => void;
  onDelete: () => void;
  getLanguageLabel: (lang: string) => string;
  getLanguageColor: (lang: string) => string;
}

const ArticleCard = ({ text, knownPct, darkMode, onOpenReader, onView, onDelete, getLanguageLabel, getLanguageColor }: ArticleCardProps) => {
  const charCount = text.actualText.length;
  
  return (
    <div
      className={`group rounded-xl overflow-hidden transition-all hover:shadow-lg hover:-translate-y-0.5 ${
        darkMode 
          ? 'bg-[#3b4252] border border-[#4c566a] hover:border-[#5e81ac]' 
          : 'bg-white border border-gray-200 hover:border-gray-300'
      }`}
    >
      {/* Card Header */}
      <div className={`p-4 border-b ${darkMode ? 'border-[#4c566a]' : 'border-gray-100'}`}>
        <div className="flex items-start justify-between gap-2 mb-2">
          <h3 
            className={`font-semibold line-clamp-2 cursor-pointer hover:underline ${
              darkMode ? 'text-[#eceff4]' : 'text-gray-900'
            }`}
            onClick={onView}
          >
            {text.topic}
          </h3>
          <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-medium ${getLanguageColor(text.lang)}`}>
            {getLanguageLabel(text.lang)}
          </span>
        </div>
        
        <p className={`text-sm line-clamp-3 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
          {text.actualText}
        </p>
      </div>
      
      {/* Card Meta */}
      <div className={`px-4 py-2 ${darkMode ? 'bg-[#2e3440]/50' : 'bg-gray-50'}`}>
        <div className={`flex items-center gap-3 text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
          <span className="flex items-center gap-1">
            <DocumentTextIcon className="h-3.5 w-3.5" />
            {charCount} chars
          </span>
          <span className="flex items-center gap-1">
            <TagIcon className="h-3.5 w-3.5" />
            {text.p_tag}
          </span>
          {knownPct !== undefined && (
            <span className="ml-auto tabular-nums" title="How much of this text you knew when you last opened it">
              {knownPct}% known
            </span>
          )}
        </div>
      </div>
      
      {/* Card Actions */}
      <div className={`flex border-t ${darkMode ? 'border-[#4c566a]' : 'border-gray-100'}`}>
        <button
          onClick={onOpenReader}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-medium transition-colors ${
            darkMode 
              ? 'text-[#a3be8c] hover:bg-[#a3be8c]/10' 
              : 'text-green-600 hover:bg-green-50'
          }`}
        >
          <BookOpenIcon className="h-4 w-4" />
          Read
        </button>
        <div className={`w-px ${darkMode ? 'bg-[#4c566a]' : 'bg-gray-100'}`} />
        <button
          onClick={onView}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-medium transition-colors ${
            darkMode 
              ? 'text-[#81a1c1] hover:bg-[#81a1c1]/10' 
              : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          <ArrowTopRightOnSquareIcon className="h-4 w-4" />
          View
        </button>
        <div className={`w-px ${darkMode ? 'bg-[#4c566a]' : 'bg-gray-100'}`} />
        <button
          onClick={onDelete}
          aria-label="Delete article"
          className={`px-3 py-2.5 transition-colors ${
            darkMode 
              ? 'text-[#bf616a] hover:bg-[#bf616a]/10' 
              : 'text-red-500 hover:bg-red-50'
          }`}
        >
          <TrashIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

interface ArticleListItemProps {
  text: TextDocument;
  /** Last measured "% known" of this text, when it has been measured. */
  knownPct?: number;
  darkMode: boolean;
  onOpenReader: () => void;
  onView: () => void;
  onDelete: () => void;
  getLanguageLabel: (lang: string) => string;
  getLanguageColor: (lang: string) => string;
}

const ArticleListItem = ({ text, knownPct, darkMode, onOpenReader, onView, onDelete, getLanguageLabel, getLanguageColor }: ArticleListItemProps) => {
  const charCount = text.actualText.length;
  
  return (
    <div
      className={`flex items-center gap-4 p-4 rounded-lg transition-all ${
        darkMode 
          ? 'bg-[#3b4252] border border-[#4c566a] hover:border-[#5e81ac]' 
          : 'bg-white border border-gray-200 hover:border-gray-300'
      }`}
    >
      {/* Language Badge */}
      <span className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-medium ${getLanguageColor(text.lang)}`}>
        {getLanguageLabel(text.lang)}
      </span>
      
      {/* Content */}
      <div className="flex-1 min-w-0">
        <h3 
          className={`font-semibold truncate cursor-pointer hover:underline ${
            darkMode ? 'text-[#eceff4]' : 'text-gray-900'
          }`}
          onClick={onView}
        >
          {text.topic}
        </h3>
        <p className={`text-sm truncate ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
          {charCount} characters • {text.p_tag} / {text.s_tag}
          {knownPct !== undefined && <span className="tabular-nums"> • {knownPct}% known</span>}
        </p>
      </div>
      
      {/* Actions */}
      <div className="flex items-center gap-2">
        <button
          onClick={onOpenReader}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
            darkMode 
              ? 'bg-[#a3be8c]/20 text-[#a3be8c] hover:bg-[#a3be8c]/30' 
              : 'bg-green-100 text-green-700 hover:bg-green-200'
          }`}
        >
          <BookOpenIcon className="h-4 w-4" />
          Read
        </button>
        <button
          onClick={onDelete}
          aria-label="Delete article"
          className={`p-1.5 rounded-lg transition-colors ${
            darkMode 
              ? 'text-[#bf616a] hover:bg-[#bf616a]/10' 
              : 'text-red-500 hover:bg-red-50'
          }`}
        >
          <TrashIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

interface AddArticleModalProps {
  darkMode: boolean;
  newText: {
    topic: string;
    sourceLink: string;
    actualText: string;
    p_tag: string;
    s_tag: string;
    userId: string;
    lang: string;
  };
  onInputChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  isSubmitting: boolean;
  showAdvancedFields: boolean;
  setShowAdvancedFields: (show: boolean) => void;
}

const AddArticleModal = ({ 
  darkMode, 
  newText, 
  onInputChange, 
  onSubmit, 
  onClose, 
  isSubmitting,
  showAdvancedFields,
  setShowAdvancedFields 
}: AddArticleModalProps) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/50 dark:bg-black/70" 
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className={`relative w-full max-w-2xl max-h-[90vh] overflow-auto rounded-xl shadow-2xl ${
        darkMode ? 'bg-[#3b4252]' : 'bg-white'
      }`}>
        {/* Header */}
        <div className={`sticky top-0 flex items-center justify-between p-4 border-b ${
          darkMode ? 'bg-[#3b4252] border-[#4c566a]' : 'bg-white border-gray-200'
        }`}>
          <h2 className={`text-lg font-semibold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
            Add New Article
          </h2>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className={`p-1 rounded-lg transition-colors ${
              darkMode ? 'hover:bg-[#4c566a] text-[#81a1c1]' : 'hover:bg-gray-100 text-gray-500'
            }`}
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        
        {/* Form */}
        <form onSubmit={onSubmit} className="p-4 space-y-4">
          {/* Topic */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Title / Topic
            </label>
            <input
              type="text"
              name="topic"
              value={newText.topic}
              onChange={onInputChange}
              placeholder="Enter article title..."
              required
              className={`w-full px-3 py-2 rounded-lg border ${
                darkMode 
                  ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] placeholder-[#81a1c1] focus:border-[#88c0d0]' 
                  : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400 focus:border-gray-500'
              } focus:outline-none focus:ring-2 focus:ring-opacity-20`}
            />
          </div>
          
          {/* Source Link */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Source Link (optional)
            </label>
            <div className="relative">
              <LinkIcon className={`absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-400'}`} />
              <input
                type="text"
                name="sourceLink"
                value={newText.sourceLink}
                onChange={onInputChange}
                placeholder="https://... (optional)"
                className={`w-full pl-9 pr-3 py-2 rounded-lg border ${
                  darkMode 
                    ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] placeholder-[#81a1c1] focus:border-[#88c0d0]' 
                    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400 focus:border-gray-500'
                } focus:outline-none focus:ring-2 focus:ring-opacity-20`}
              />
            </div>
          </div>
          
          {/* Text Content */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Text Content
            </label>
            <textarea
              name="actualText"
              value={newText.actualText}
              onChange={onInputChange}
              placeholder="ここに日本語のテキストを貼り付けてください..."
              required
              rows={8}
              className={`w-full px-3 py-2 rounded-lg border resize-y ${
                darkMode 
                  ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] placeholder-[#81a1c1] focus:border-[#88c0d0]' 
                  : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400 focus:border-gray-500'
              } focus:outline-none focus:ring-2 focus:ring-opacity-20`}
            />
            <p className={`text-xs mt-1 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
              {newText.actualText.length} characters
            </p>
          </div>
          
          {/* Advanced Fields Toggle */}
          <button
            type="button"
            onClick={() => setShowAdvancedFields(!showAdvancedFields)}
            className={`flex items-center gap-2 text-sm font-medium ${
              darkMode ? 'text-[#88c0d0]' : 'text-gray-600'
            }`}
          >
            <ChevronDownIcon className={`h-4 w-4 transition-transform ${showAdvancedFields ? 'rotate-180' : ''}`} />
            Advanced Options
          </button>
          
          {showAdvancedFields && (
            <div className={`grid grid-cols-2 gap-4 p-4 rounded-lg ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
              <div>
                <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
                  Category Tag
                </label>
                <input
                  type="text"
                  name="p_tag"
                  value={newText.p_tag}
                  onChange={onInputChange}
                  placeholder="e.g. news, blog"
                  className={`w-full px-3 py-2 rounded-lg border ${
                    darkMode 
                      ? 'bg-[#3b4252] border-[#4c566a] text-[#eceff4] focus:border-[#88c0d0]' 
                      : 'bg-white border-gray-300 text-gray-900 focus:border-gray-500'
                  } focus:outline-none`}
                />
              </div>
              <div>
                <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
                  Sub Tag
                </label>
                <input
                  type="text"
                  name="s_tag"
                  value={newText.s_tag}
                  onChange={onInputChange}
                  placeholder="e.g. technology, culture"
                  className={`w-full px-3 py-2 rounded-lg border ${
                    darkMode 
                      ? 'bg-[#3b4252] border-[#4c566a] text-[#eceff4] focus:border-[#88c0d0]' 
                      : 'bg-white border-gray-300 text-gray-900 focus:border-gray-500'
                  } focus:outline-none`}
                />
              </div>
            </div>
          )}
          
          {/* Actions */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                darkMode 
                  ? 'text-[#d8dee9] hover:bg-[#4c566a]' 
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                darkMode 
                  ? 'bg-[#a3be8c] text-[#2e3440] hover:bg-[#a3be8c]/90 disabled:opacity-50' 
                  : 'bg-gray-800 text-white hover:bg-gray-700 disabled:opacity-50'
              }`}
            >
              {isSubmitting ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current"></div>
                  Saving...
                </>
              ) : (
                <>
                  <PlusIcon className="h-4 w-4" />
                  Add Article
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ViewArticleModalProps {
  text: TextDocument;
  darkMode: boolean;
  /** §2.5 chips - null while loading / hidden (anonymous, no data). */
  coverage?: TextCoverageSummary | null;
  kanjiCoverage?: { known: number; total: number } | null;
  flags?: LexemeFlags | null;
  onClose: () => void;
  onOpenReader: () => void;
  onDelete: () => void;
  onEdit: () => void;
  getLanguageLabel: (lang: string) => string;
  getLanguageColor: (lang: string) => string;
}

const ViewArticleModal = ({
  text,
  darkMode,
  coverage,
  kanjiCoverage,
  flags,
  onClose,
  onOpenReader,
  onDelete,
  onEdit,
  getLanguageLabel,
  getLanguageColor
}: ViewArticleModalProps) => {
  // Same thresholds as the video/local-subtitles coverage chips.
  const coverageTint = !coverage ? ''
    : coverage.pct >= 95 ? 'bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]'
    : coverage.pct >= 85 ? 'bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]'
    : coverage.pct >= 70 ? 'bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]'
    : 'bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/50 dark:bg-black/70" 
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className={`relative w-full max-w-3xl max-h-[90vh] overflow-auto rounded-xl shadow-2xl ${
        darkMode ? 'bg-[#3b4252]' : 'bg-white'
      }`}>
        {/* Header */}
        <div className={`sticky top-0 flex items-center justify-between p-4 border-b ${
          darkMode ? 'bg-[#3b4252] border-[#4c566a]' : 'bg-white border-gray-200'
        }`}>
          <div className="flex items-center gap-3">
            <span className={`px-2.5 py-1 rounded-lg text-xs font-medium ${getLanguageColor(text.lang)}`}>
              {getLanguageLabel(text.lang)}
            </span>
            <h2 className={`text-lg font-semibold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
              {text.topic}
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className={`p-1 rounded-lg transition-colors ${
              darkMode ? 'hover:bg-[#4c566a] text-[#81a1c1]' : 'hover:bg-gray-100 text-gray-500'
            }`}
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        
        {/* Content */}
        <div className="p-6">
          {/* §2.5: coverage + leech/due chips for this article */}
          {(coverage || (flags && (flags.leeches.length > 0 || flags.due.length > 0))) && (
            <div className="flex flex-wrap items-center gap-2 mb-4">
              {coverage && (
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums ${coverageTint}`}
                  title="Share of this article's Japanese words you already know"
                >
                  {coverage.pct}% known
                  {(coverage.seenPct ?? 0) >= 1 ? ` · +${coverage.seenPct}% warming up` : ''}
                  {' · '}{coverage.newWords} new word{coverage.newWords !== 1 ? 's' : ''}
                </span>
              )}
              {kanjiCoverage && (
                <span
                  className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]"
                  title="Kanji in this article you can already read - from flashcards and drawing practice"
                >
                  {kanjiCoverage.known}/{kanjiCoverage.total} kanji known
                </span>
              )}
              {flags && flags.leeches.length > 0 && (
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums ${LEECH_CHIP}`}
                  title={`Your tricky words in this article: ${flags.leeches.slice(0, 10).join('、')}`}
                >
                  {flags.leeches.length} leech{flags.leeches.length !== 1 ? 'es' : ''}
                </span>
              )}
              {flags && flags.due.length > 0 && (
                <span
                  className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]"
                  title={`Due for review in this article: ${flags.due.slice(0, 10).join('、')}`}
                >
                  {flags.due.length} due word{flags.due.length !== 1 ? 's' : ''}
                </span>
              )}
            </div>
          )}
          {/* Text */}
          <div className={`p-4 rounded-lg mb-6 ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
            <p className={`whitespace-pre-line leading-relaxed text-lg ${
              darkMode ? 'text-[#eceff4]' : 'text-gray-800'
            }`}>
              {text.actualText}
            </p>
          </div>
          
          {/* Meta */}
          <div className={`grid grid-cols-2 gap-4 text-sm ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
            <div className="flex items-center gap-2">
              <DocumentTextIcon className="h-4 w-4" />
              <span>{text.actualText.length} characters</span>
            </div>
            <div className="flex items-center gap-2">
              <TagIcon className="h-4 w-4" />
              <span>{text.p_tag} / {text.s_tag}</span>
            </div>
            {text.sourceLink && (
              <div className="col-span-2 flex items-center gap-2">
                <LinkIcon className="h-4 w-4" />
                <a 
                  href={text.sourceLink} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className={`underline ${darkMode ? 'text-[#88c0d0] hover:text-[#8fbcbb]' : 'text-blue-600 hover:text-blue-700'}`}
                >
                  {text.sourceLink}
                </a>
              </div>
            )}
          </div>
        </div>
        
        {/* Actions */}
        <div className={`sticky bottom-0 flex items-center justify-between p-4 border-t ${
          darkMode ? 'bg-[#3b4252] border-[#4c566a]' : 'bg-white border-gray-200'
        }`}>
          <div className="flex gap-2">
            <button
              onClick={onDelete}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                darkMode 
                  ? 'text-[#bf616a] hover:bg-[#bf616a]/10' 
                  : 'text-red-600 hover:bg-red-50'
              }`}
            >
              <TrashIcon className="h-4 w-4" />
              Delete
            </button>
            <button
              onClick={onEdit}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                darkMode 
                  ? 'text-[#ebcb8b] hover:bg-[#ebcb8b]/10' 
                  : 'text-amber-600 hover:bg-amber-50'
              }`}
            >
              <PencilIcon className="h-4 w-4" />
              Edit
            </button>
          </div>
          
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                darkMode 
                  ? 'text-[#d8dee9] hover:bg-[#4c566a]' 
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              Close
            </button>
            <button
              onClick={onOpenReader}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                darkMode 
                  ? 'bg-[#a3be8c] text-[#2e3440] hover:bg-[#a3be8c]/90' 
                  : 'bg-gray-800 text-white hover:bg-gray-700'
              }`}
            >
              <BookOpenIcon className="h-4 w-4" />
              Open in Reader
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============ Edit Article Modal ============

interface EditArticleModalProps {
  darkMode: boolean;
  editingText: TextDocument;
  onInputChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  isSubmitting: boolean;
  showAdvancedFields: boolean;
  setShowAdvancedFields: (show: boolean) => void;
}

const EditArticleModal = ({ 
  darkMode, 
  editingText, 
  onInputChange, 
  onSubmit, 
  onClose, 
  isSubmitting,
  showAdvancedFields,
  setShowAdvancedFields 
}: EditArticleModalProps) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/50 dark:bg-black/70" 
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className={`relative w-full max-w-2xl max-h-[90vh] overflow-auto rounded-xl shadow-2xl ${
        darkMode ? 'bg-[#3b4252]' : 'bg-white'
      }`}>
        {/* Header */}
        <div className={`sticky top-0 flex items-center justify-between p-4 border-b ${
          darkMode ? 'bg-[#3b4252] border-[#4c566a]' : 'bg-white border-gray-200'
        }`}>
          <h2 className={`text-lg font-semibold flex items-center gap-2 ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
            <PencilIcon className="h-5 w-5" />
            Edit Article
          </h2>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className={`p-1 rounded-lg transition-colors ${
              darkMode ? 'hover:bg-[#4c566a] text-[#81a1c1]' : 'hover:bg-gray-100 text-gray-500'
            }`}
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        
        {/* Form */}
        <form onSubmit={onSubmit} className="p-4 space-y-4">
          {/* Topic */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Title / Topic
            </label>
            <input
              type="text"
              name="topic"
              value={editingText.topic}
              onChange={onInputChange}
              placeholder="Enter article title..."
              required
              className={`w-full px-3 py-2 rounded-lg border ${
                darkMode 
                  ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] placeholder-[#81a1c1] focus:border-[#88c0d0]' 
                  : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400 focus:border-gray-500'
              } focus:outline-none focus:ring-2 focus:ring-opacity-20`}
            />
          </div>
          
          {/* Source Link */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Source Link (optional)
            </label>
            <div className="relative">
              <LinkIcon className={`absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-400'}`} />
              <input
                type="text"
                name="sourceLink"
                value={editingText.sourceLink}
                onChange={onInputChange}
                placeholder="https://... (optional)"
                className={`w-full pl-9 pr-3 py-2 rounded-lg border ${
                  darkMode 
                    ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] placeholder-[#81a1c1] focus:border-[#88c0d0]' 
                    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400 focus:border-gray-500'
                } focus:outline-none focus:ring-2 focus:ring-opacity-20`}
              />
            </div>
          </div>
          
          {/* Text Content */}
          <div>
            <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
              Text Content
            </label>
            <textarea
              name="actualText"
              value={editingText.actualText}
              onChange={onInputChange}
              placeholder="ここに日本語のテキストを貼り付けてください..."
              required
              rows={8}
              className={`w-full px-3 py-2 rounded-lg border resize-y ${
                darkMode 
                  ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] placeholder-[#81a1c1] focus:border-[#88c0d0]' 
                  : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400 focus:border-gray-500'
              } focus:outline-none focus:ring-2 focus:ring-opacity-20`}
            />
            <p className={`text-xs mt-1 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
              {editingText.actualText.length} characters
            </p>
          </div>
          
          {/* Advanced Fields Toggle */}
          <button
            type="button"
            onClick={() => setShowAdvancedFields(!showAdvancedFields)}
            className={`flex items-center gap-2 text-sm font-medium ${
              darkMode ? 'text-[#88c0d0]' : 'text-gray-600'
            }`}
          >
            <ChevronDownIcon className={`h-4 w-4 transition-transform ${showAdvancedFields ? 'rotate-180' : ''}`} />
            Advanced Options
          </button>
          
          {showAdvancedFields && (
            <div className={`grid grid-cols-2 gap-4 p-4 rounded-lg ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
              <div>
                <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
                  Category Tag
                </label>
                <input
                  type="text"
                  name="p_tag"
                  value={editingText.p_tag}
                  onChange={onInputChange}
                  placeholder="e.g. news, blog"
                  className={`w-full px-3 py-2 rounded-lg border ${
                    darkMode 
                      ? 'bg-[#3b4252] border-[#4c566a] text-[#eceff4] focus:border-[#88c0d0]' 
                      : 'bg-white border-gray-300 text-gray-900 focus:border-gray-500'
                  } focus:outline-none`}
                />
              </div>
              <div>
                <label className={`block text-sm font-medium mb-1.5 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>
                  Sub Tag
                </label>
                <input
                  type="text"
                  name="s_tag"
                  value={editingText.s_tag}
                  onChange={onInputChange}
                  placeholder="e.g. technology, culture"
                  className={`w-full px-3 py-2 rounded-lg border ${
                    darkMode 
                      ? 'bg-[#3b4252] border-[#4c566a] text-[#eceff4] focus:border-[#88c0d0]' 
                      : 'bg-white border-gray-300 text-gray-900 focus:border-gray-500'
                  } focus:outline-none`}
                />
              </div>
            </div>
          )}
          
          {/* Actions */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                darkMode 
                  ? 'text-[#d8dee9] hover:bg-[#4c566a]' 
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                darkMode 
                  ? 'bg-[#ebcb8b] text-[#2e3440] hover:bg-[#ebcb8b]/90 disabled:opacity-50' 
                  : 'bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50'
              }`}
            >
              {isSubmitting ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current"></div>
                  Saving...
                </>
              ) : (
                <>
                  <PencilIcon className="h-4 w-4" />
                  Save Changes
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
