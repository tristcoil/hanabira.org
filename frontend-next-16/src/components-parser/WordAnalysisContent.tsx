'use client';

/**
 * WordAnalysisContent - shared tabbed-content for word analysis.
 * Rendered inside both WordAnalysisModal and WordAnalysisSidebar.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  BookOpenIcon,
  PencilSquareIcon,
  AcademicCapIcon,
  WrenchScrewdriverIcon,
  ClockIcon,
  CheckCircleIcon,
  QuestionMarkCircleIcon,
  EyeIcon,
  BookmarkIcon,
  InformationCircleIcon,
} from '@heroicons/react/24/outline';
import WordDetailsSidebar from './WordDetailsSidebar';
import WordHistoryLine from '@/components/knowledge/WordHistoryLine';
import { useDossier } from '@/components/knowledge/DossierProvider';
import type { StudyLang } from '@/lib/studyLang';
import MiniFlipCard from '@/features/familiarity/MiniFlipCard';
import MineForm from './MineForm';
import WordFormInsight from './WordFormInsight';
import KanjiDisplay from './KanjiDisplay';
import RadicalInfo from './RadicalInfo';
import GrammarExplanation from './GrammarExplanation';
import RecentWords from './RecentWords';

import { useParserStore } from '@/features/parser/store';
import * as parserCfg from '@/features/parser/config';
import { useMineCard } from '@/features/parser/useMineCard';
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid';

// ---------- types ---------- //

export type TabId = 'details' | 'flashcard' | 'grammar' | 'advanced' | 'recent';

export interface WordAnalysisContentProps {
  /** When true the active tab resets to 'details' */
  resetKey?: string | number | boolean;
  /** Layout hint - controls how the Advanced tab renders kanji/radicals */
  advancedLayout?: 'subtabs' | 'stacked';
  /** Extra class applied to the outer wrapper */
  className?: string;
  /** Tab-bar styling variant */
  tabBarVariant?: 'inline' | 'css';
  /**
   * Where the tab bar sits. Phones use 'bottom': it becomes a stable home row
   * at the thumb end of the sheet instead of shifting with the content above.
   */
  tabBarPosition?: 'top' | 'bottom';
  /** Flip-card height - phone sheets pass a shorter card (see MiniFlipCard). */
  cardHeightClass?: string;
  /**
   * Meaning first (the video immersion hosts): the flip card that repeats the
   * word gives way to an answer block - 'word' shows word + reading + meaning
   * (phone sheet, whose header is the sentence), 'meaning' only the meaning
   * (side panel, whose header already shows the word). The Dict tab then
   * skips its own copy of the meaning.
   */
  answerFirst?: 'word' | 'meaning';
  /**
   * Rendered at the right of the status row. The phone sheet passes its close
   * button and drag affordance here so those share the status row's 44px
   * instead of costing a whole row of their own; when set, the status row
   * also moves above the flip card to act as the sheet's header.
   */
  headerAccessory?: React.ReactNode;
  /** Spread onto the status row - the sheet attaches its swipe handlers. */
  headerRowProps?: React.HTMLAttributes<HTMLDivElement>;
  /**
   * Leading content of the sheet header (the immersion page passes the
   * tapped sentence). When set, the header row carries this + the accessory
   * and the status control moves under the word card - the word comes first.
   */
  headerLead?: React.ReactNode;
  /**
   * Fires when the active tab's content stops/starts fitting its scroll area.
   * The phone sheet uses it to grow itself instead of leaving the learner to
   * scroll a 170px window (or to discover an unlabelled drag handle).
   */
  onContentOverflow?: (overflows: boolean, tab: TabId) => void;
  // --- data (all optional; falls back to store / config) ---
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

// ---------- component ---------- //

const WordAnalysisContent: React.FC<WordAnalysisContentProps> = ({
  resetKey,
  advancedLayout = 'subtabs',
  className = '',
  tabBarVariant = 'inline',
  tabBarPosition = 'top',
  cardHeightClass,
  answerFirst,
  headerAccessory,
  headerRowProps,
  headerLead,
  onContentOverflow,
  clickedWordDetails,
  clickedWordSentence,
  userId,
  urls,
  onRecentWordClick,
}) => {
  // ---- store ---- //
  const storeDetails = useParserStore(s => s.clickedWordDetails);
  const storeSentence = useParserStore(s => s.clickedWordSentence);
  const storeUserId = useParserStore(s => s.userId);
  const targetLanguage = useParserStore(s => s.targetLanguage);
  const updateWordStatus = useParserStore(s => s.updateWordStatus);
  const details = clickedWordDetails ?? storeDetails;
  const sentence = clickedWordSentence ?? storeSentence;
  const effectiveUserId = userId ?? storeUserId;

  const effectiveUrls = urls ?? {
    userVocabUrl: parserCfg.userVocabUrl,
    simpleVocabUrl: parserCfg.simpleVocabUrl,
    deeplUrl: parserCfg.deeplUrl,
    convertHiraganaUrl: parserCfg.convertHiraganaUrl,
    storeVocabUrl: parserCfg.storeVocabUrl,
    gptTranslateUrl: parserCfg.gptTranslateUrl,
    extractKanjiUrl: parserCfg.extractKanjiUrl,
    kanjiUrl: parserCfg.kanjiUrl,
    radicalUrl: parserCfg.radicalUrl,
    gptGrammarUrl: parserCfg.gptGrammarUrl,
  };

  const word = details?.original ?? null;

  // ---- local state ---- //
  const [activeTab, setActiveTab] = useState<TabId>('details');
  const miningInSheet = !!headerLead && activeTab === 'flashcard';
  // One-tap Save (status row): the same card the Mine tab saves, with the
  // prefilled English and no notes - the Mine tab stays for editing.
  const quickMine = useMineCard(targetLanguage);
  const [savedWord, setSavedWord] = useState<string | null>(null);
  const quickSave = quickMine.word
    ? async () => {
        const word = quickMine.word;
        const ok = await quickMine.save({
          translation: quickMine.defaultTranslation,
          notes: '',
          onUndo: () => setSavedWord((w) => (w === word ? null : w)),
        });
        if (ok) setSavedWord(word);
      }
    : undefined;
  const quickSaveState: 'idle' | 'saving' | 'saved' = quickMine.saving ? 'saving' : savedWord && savedWord === quickMine.word ? 'saved' : 'idle';
  const [advancedTab, setAdvancedTab] = useState<'kanji' | 'radicals'>('kanji');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Reset to first tab when a new word is selected
  useEffect(() => {
    setActiveTab('details');
  }, [resetKey]);

  // Report whether the active tab overflows its scroll area. Measured rather
  // than assumed: content height varies with the word, the gloss length and
  // whether the dictionary-data disclosure is open.
  const scrollRef = useRef<HTMLDivElement>(null);
  const reportOverflow = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !onContentOverflow) return;
    onContentOverflow(el.scrollHeight > el.clientHeight + 2, activeTab);
  }, [onContentOverflow, activeTab]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !onContentOverflow) return;
    reportOverflow();
    const ro = new ResizeObserver(reportOverflow);
    ro.observe(el);
    Array.from(el.children).forEach(child => ro.observe(child));
    return () => ro.disconnect();
  }, [activeTab, resetKey, reportOverflow, onContentOverflow]);

  // ---- helpers ---- //
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 1600);
  };

  const markStatus = async (status: 'known' | 'unknown' | 'seen') => {
    const label = status === 'known' ? 'Marked Known' : status === 'unknown' ? 'Marked Unknown' : 'Marked Seen';
    try {
      const current = useParserStore.getState().clickedWordDetails as any;
      if (current) {
        useParserStore.setState({ clickedWordDetails: { ...current, status } });
      }
    } catch {}
    try {
      await updateWordStatus(status);
      showToast(label);
    } catch {
      showToast('Update failed');
    }
  };

  // ---- tab definitions ---- //
  const tabs: { id: TabId; label: string; Icon: React.ElementType }[] = [
        { id: 'details', label: 'Dict', Icon: BookOpenIcon },
        { id: 'flashcard', label: 'Mine', Icon: PencilSquareIcon },
        { id: 'grammar', label: 'Grammar', Icon: AcademicCapIcon },
        { id: 'advanced', label: 'Adv', Icon: WrenchScrewdriverIcon },
        { id: 'recent', label: 'Recent', Icon: ClockIcon },
      ];

  const handleRecentClick = (wordItem: { word: string; dictionary: string; furigana: string }) => {
    if (onRecentWordClick) {
      onRecentWordClick(wordItem.word, wordItem.dictionary, wordItem.furigana);
      setActiveTab('details');
    }
  };

  const tabBar =
    tabBarVariant === 'inline' ? (
      <InlineTabBar
        tabs={tabs}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        position={tabBarPosition}
      />
    ) : (
      <CssTabBar tabs={tabs} activeTab={activeTab} setActiveTab={setActiveTab} />
    );

  // The word's history under the status row: one muted line, one tap to the
  // dossier, keyed by dictionary form. Signed-in only - guests keep the card as it was.
  const historyWord: Record<StudyLang, string | null> = {
    // MeCab spells an unknown base form '*': fall back to the surface.
    ja: (details?.dictionary && details.dictionary !== '*' ? details.dictionary : details?.original) || null,
  };
  const historyKey = historyWord[targetLanguage];
  const historyRow = effectiveUserId && historyKey ? (
    <WordHistoryRow key={`${targetLanguage}:${historyKey}`} word={historyKey} lang={targetLanguage} />
  ) : null;

  const statusRow = (
    <StatusButtons
      markStatus={markStatus}
      status={details?.status}
      accessory={headerAccessory}
      rowProps={headerRowProps}
      onSave={quickSave}
      saveState={quickSaveState}
    />
  );

  // ---- render ---- //
  return (
    <div className={`flex flex-col ${className}`}>
      {/* Toast */}
      {toastMsg && (
        <div className="absolute top-2 right-2 z-10 bg-black dark:bg-nord3 bg-opacity-70 dark:bg-opacity-90 text-white text-xs px-3 py-1.5 rounded">
          {toastMsg}
        </div>
      )}

      {/* Status row. With a headerAccessory it doubles as the sheet header and
          sits above the card; otherwise it keeps its place under the card.
          A headerLead takes the header over (sentence + close), and the
          status row returns under the card. */}
      {headerLead ? (
        <div
          {...headerRowProps}
          className={`relative flex items-center gap-2 pl-3 pr-1 border-b border-gray-200 dark:border-nord3 ${headerRowProps?.className ?? ''}`}
        >
          <div className="flex-1 min-w-0">{headerLead}</div>
          {headerAccessory}
        </div>
      ) : headerAccessory && statusRow}
      {!headerLead && headerAccessory && historyRow}

      {/* Flip-It-Anywhere: your quick_vocab card for the tapped word. In the
          phone sheet the Mine tab folds it (and the status row) away so the
          form fits the half-height sheet instead of pushing it full-screen. */}
      {!miningInSheet && details?.original && (
        <MiniFlipCard
          key={details.dictionary || details.original}
          word={details.original}
          dictionary={details.dictionary}
          furigana={details.furigana}
          declaredKnown={details?.status === 'known'}
          onMarkKnown={() => markStatus('known')}
          heightClass={cardHeightClass}
          variant={answerFirst ? 'answer' : 'flip'}
          showWord={answerFirst !== 'meaning'}
        />
      )}
      

      {headerLead ? (
        !miningInSheet && (
          <>
            <StatusButtons
              markStatus={markStatus}
              status={details?.status}
              onSave={quickSave}
              saveState={quickSaveState}
            />
            {historyRow}
          </>
        )
      ) : !headerAccessory && (
        <>
          {statusRow}
          {historyRow}
        </>
      )}

      {tabBarPosition === 'top' && tabBar}

      {/* Tab content */}
      <div
        ref={scrollRef}
        className={tabBarVariant === 'inline'
          ? 'flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 bg-white dark:bg-nord1'
          : 'word-analysis-sidebar-content'
        }
      >
        {activeTab === 'details' && (
          (
            <>
              {/* AI engine: the gloss it gave for this word in this line */}
              {details?.gloss && (
                <div className="mb-3 rounded-md bg-blue-50 dark:bg-[#5e81ac]/30 px-3 py-2 text-sm text-gray-700 dark:text-[#d8dee9]">
                  <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400 dark:text-[#81a1c1]">In this line</span>
                  {details.gloss}
                </div>
              )}
              {/* Conjugation / compound / alternative reading - any engine */}
              {details?.original && <WordFormInsight word={details.original} />}
              <WordDetailsSidebar
                compact
                hideMeaning={!!answerFirst}
                clickedWordDetails={details}
                userId={effectiveUserId}
                url0={effectiveUrls.userVocabUrl}
                url1={effectiveUrls.simpleVocabUrl}
              />
            </>
          )
        )}

        {activeTab === 'flashcard' && (
          // One mining form for every engine and both languages; in the phone
          // sheet the header already shows the sentence.
          <MineForm lang={targetLanguage} compact={!!headerLead} />
        )}

        {activeTab === 'grammar' && (
          <GrammarExplanation
            word={word}
            sentence={sentence}
            url={effectiveUrls.gptGrammarUrl}
          />
        )}

        {activeTab === 'advanced' && (
          advancedLayout === 'subtabs' ? (
            <AdvancedSubtabs
              word={word}
              advancedTab={advancedTab}
              setAdvancedTab={setAdvancedTab}
              urls={effectiveUrls}
            />
          ) : (
            <AdvancedStacked word={word} urls={effectiveUrls} />
          )
        )}

        {activeTab === 'recent' && (
          <div className="p-3 sm:p-4">
            {(
              <RecentWords onWordClick={handleRecentClick} />
            )}
          </div>
        )}

      </div>

      {tabBarPosition === 'bottom' && tabBar}
    </div>
  );
};

export default React.memo(WordAnalysisContent);

// ========================================================================== //
// Sub-components (internal helpers)
// ========================================================================== //

/**
 * One muted history line ("Learning · stage 3 · due tomorrow · met 14×")
 * and an icon-only door to the dossier. Its height is reserved (min-h), so
 * the line arriving shifts nothing in the phone sheet.
 */
function WordHistoryRow({ word, lang }: { word: string; lang: StudyLang }) {
  const { open } = useDossier();
  return (
    <div className="flex items-center gap-1 min-h-[1.75rem] pl-3 pr-1.5 border-b border-gray-200 dark:border-nord3 bg-gray-50 dark:bg-nord1">
      <WordHistoryLine word={word} lang={lang} className="flex-1 min-w-0" />
      <button
        type="button"
        onClick={() => open(word, lang)}
        aria-label="Why does Hanabira think this?"
        title="Why does Hanabira think this?"
        className="shrink-0 p-1 rounded text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]"
      >
        <InformationCircleIcon className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Known / Unknown / Seen as one segmented control that shows the word's
 * current status. This is the ONLY status control in the panel - the
 * dictionary tab's own footer row is suppressed in compact mode, so a
 * learner never sees the same three buttons twice.
 */
function StatusButtons({
  markStatus,
  status,
  accessory,
  rowProps,
  onSave,
  saveState = 'idle',
}: {
  markStatus: (s: 'known' | 'unknown' | 'seen') => void;
  status?: string;
  accessory?: React.ReactNode;
  rowProps?: React.HTMLAttributes<HTMLDivElement>;
  /** One-tap mining - saves the card without opening the Mine tab. */
  onSave?: () => void;
  saveState?: 'idle' | 'saving' | 'saved';
}) {
  const segments: {
    id: 'known' | 'unknown' | 'seen';
    label: string;
    Icon: React.ElementType;
    active: string;
    idle: string;
  }[] = [
    {
      id: 'known',
      label: 'Known',
      Icon: CheckCircleIcon,
      active: 'bg-green-100 dark:bg-[#a3be8c]/20 text-green-700 dark:text-[#a3be8c]',
      idle: 'text-gray-500 dark:text-[#81a1c1] hover:text-green-700 dark:hover:text-[#a3be8c] hover:bg-green-50 dark:hover:bg-[#a3be8c]/10',
    },
    {
      id: 'unknown',
      label: 'Unknown',
      Icon: QuestionMarkCircleIcon,
      active: 'bg-amber-100 dark:bg-[#ebcb8b]/20 text-amber-700 dark:text-[#ebcb8b]',
      idle: 'text-gray-500 dark:text-[#81a1c1] hover:text-amber-700 dark:hover:text-[#ebcb8b] hover:bg-amber-50 dark:hover:bg-[#ebcb8b]/10',
    },
    {
      id: 'seen',
      label: 'Seen',
      Icon: EyeIcon,
      active: 'bg-blue-100 dark:bg-[#5e81ac]/20 text-blue-700 dark:text-[#88c0d0]',
      idle: 'text-gray-500 dark:text-[#81a1c1] hover:text-blue-700 dark:hover:text-[#88c0d0] hover:bg-blue-50 dark:hover:bg-[#5e81ac]/10',
    },
  ];

  return (
    <div
      {...rowProps}
      className={`relative flex items-center gap-2 px-2 py-1.5 border-b border-gray-200 dark:border-nord3 bg-gray-50 dark:bg-nord1 ${rowProps?.className ?? ''}`}
    >
      <div
        role="group"
        aria-label="Word status"
        className="flex-1 min-w-0 flex items-stretch rounded-md border border-gray-200 dark:border-nord3 bg-white dark:bg-nord2 overflow-hidden divide-x divide-gray-200 dark:divide-nord3"
      >
        {segments.map(({ id, label, Icon, active, idle }) => (
          <button
            key={id}
            type="button"
            onClick={() => markStatus(id)}
            aria-pressed={status === id}
            title={`Mark as ${label}`}
            className={`flex-1 min-h-[36px] md:min-h-0 md:py-1.5 text-[11px] font-medium transition-colors inline-flex items-center justify-center gap-1 ${
              status === id ? active : idle
            }`}
          >
            <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </button>
        ))}
        {onSave && (
          <button
            type="button"
            onClick={onSave}
            disabled={saveState === 'saving'}
            title="Save this word + sentence as a flashcard"
            className={`flex-1 min-h-[36px] md:min-h-0 md:py-1.5 text-[11px] font-semibold transition-colors inline-flex items-center justify-center gap-1 disabled:cursor-wait ${
              saveState === 'saved'
                ? 'bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0]'
                : 'text-indigo-600 dark:text-[#88c0d0] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/20'
            }`}
          >
            {saveState === 'saved'
              ? <BookmarkSolidIcon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              : <BookmarkIcon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />}
            <span className="truncate">{saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : 'Save'}</span>
          </button>
        )}
      </div>
      {accessory}
    </div>
  );
}

/** Inline Tailwind tab bar (used by Modal) */
function InlineTabBar({
  tabs,
  activeTab,
  setActiveTab,
  position = 'top',
}: {
  tabs: { id: TabId; label: string; Icon: React.ElementType }[];
  activeTab: TabId;
  setActiveTab: (t: TabId) => void;
  position?: 'top' | 'bottom';
}) {
  return (
    <div
      className={`flex-shrink-0 flex bg-gray-50 dark:bg-nord1 overflow-x-auto ${
        position === 'bottom'
          ? 'border-t border-gray-200 dark:border-nord3'
          : 'border-b border-gray-200 dark:border-nord3'
      }`}
    >
      {tabs.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => setActiveTab(id)}
          className={`flex-1 min-h-[44px] md:min-h-0 px-2 sm:px-3 py-2 text-[10px] sm:text-xs font-medium transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1 ${
            activeTab === id
              ? 'text-indigo-600 dark:text-[#88c0d0] border-b-2 border-indigo-600 dark:border-[#88c0d0]'
              : 'text-gray-600 dark:text-nord4 hover:text-gray-900 dark:hover:text-nord6'
          }`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

/** CSS-class-based tab bar (used by Sidebar) */
function CssTabBar({
  tabs,
  activeTab,
  setActiveTab,
}: {
  tabs: { id: TabId; label: string; Icon: React.ElementType }[];
  activeTab: TabId;
  setActiveTab: (t: TabId) => void;
}) {
  return (
    <div className="word-analysis-sidebar-tabs">
      {tabs.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className={`word-analysis-sidebar-tab ${activeTab === id ? 'active' : ''}`}
          onClick={() => setActiveTab(id)}
        >
          <Icon className="h-4 w-4 inline-block mr-1" />
          <span className="hidden sm:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}

/** Advanced tab with sub-tabs (kanji / radicals) - used by Modal */
function AdvancedSubtabs({
  word,
  advancedTab,
  setAdvancedTab,
  urls,
}: {
  word: string | null;
  advancedTab: 'kanji' | 'radicals';
  setAdvancedTab: (t: 'kanji' | 'radicals') => void;
  urls: { extractKanjiUrl: string; kanjiUrl: string; radicalUrl: string };
}) {
  return (
    <div>
      <div className="flex space-x-2 mb-4 overflow-x-auto pb-2">
        <button
          type="button"
          onClick={() => setAdvancedTab('kanji')}
          className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap ${
            advancedTab === 'kanji'
              ? 'bg-purple-600 dark:bg-purple-700 text-white'
              : 'bg-gray-100 dark:bg-nord2 text-gray-700 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
          }`}
        >
          Kanji
        </button>
        <button
          type="button"
          onClick={() => setAdvancedTab('radicals')}
          className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap ${
            advancedTab === 'radicals'
              ? 'bg-purple-600 dark:bg-purple-700 text-white'
              : 'bg-gray-100 dark:bg-nord2 text-gray-700 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
          }`}
        >
          Radicals
        </button>
      </div>
      {advancedTab === 'kanji' && (
        <KanjiDisplay word={word || ''} url0={urls.extractKanjiUrl} url1={urls.kanjiUrl} />
      )}
      {advancedTab === 'radicals' && (
        <RadicalInfo word={word || ''} url={urls.radicalUrl} />
      )}
    </div>
  );
}

/** Advanced tab with kanji + radicals stacked - used by Sidebar */
function AdvancedStacked({
  word,
  urls,
}: {
  word: string | null;
  urls: { extractKanjiUrl: string; kanjiUrl: string; radicalUrl: string };
}) {
  return (
    <div className="word-analysis-sidebar-tab-panel">
      {word && (
        <div className="mb-6">
          <h3 className="text-lg font-semibold mb-3">Kanji Breakdown</h3>
          <KanjiDisplay word={word} url0={urls.extractKanjiUrl} url1={urls.kanjiUrl} />
        </div>
      )}
      {word && (
        <div className="mb-6">
          <h3 className="text-lg font-semibold mb-3">Radical Information</h3>
          <RadicalInfo word={word} url={urls.radicalUrl} />
        </div>
      )}
    </div>
  );
}
