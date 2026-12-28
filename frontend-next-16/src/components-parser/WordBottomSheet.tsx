'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParserStore } from '@/features/parser/store';
import { miningContext } from '@/features/parser/miningContext';
import WordAnalysisContent, { type TabId } from './WordAnalysisContent';
import { lockPageScroll } from '@/lib/scrollLock';
import { tapWordUnder } from './SubtitleWord';

interface WordBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onRecentWordClick?: (word: string, dictionary: string, furigana: string) => void;
  /**
   * Show the tapped sentence (word highlighted) as the sheet header. The
   * immersion page opts in: on a phone the sheet covers the subtitle line,
   * so without it the learner loses the context they tapped from.
   */
  sentenceContext?: boolean;
  /** Render at every width. The immersion page also uses the sheet for
      phones held sideways, which are wider than md. */
  alwaysVisible?: boolean;
  /** Meaning first (video immersion): word, reading and meaning open the
      sheet instead of a flip card that hides the meaning. */
  answerFirst?: boolean;
}

/** Plain text of a stored sentence: a token array or a string. */
function sentenceText(s: unknown): string {
  if (!s) return '';
  if (typeof s === 'string') return s;
  if (Array.isArray(s)) {
    return s
      .map((t) => (typeof t === 'string' ? t : Array.isArray(t) ? sentenceText(t) : (t?.original ?? t?.word ?? '')))
      .join('');
  }
  return '';
}

/** The tapped sentence with the tapped word marked - the sheet's header. */
function SheetSentence() {
  const jaSentence = useParserStore(s => s.clickedWordSentence);
  const jaWord = useParserStore(s => s.clickedWordDetails?.original);
  const targetLanguage = useParserStore(s => s.targetLanguage);
  const clickedLine = useParserStore(s => s.clickedLine);
  const selectionFromTap = useParserStore(s => s.selectionFromTap);
  const sentence = sentenceText(jaSentence);
  // Show exactly the sentence the card saves (useMineCard): the whole cue the
  // word was tapped in - Quick hands over only its MeCab sub-sentence, and
  // Precise / AI hand over a rewritten one.
  const text = miningContext(sentence, clickedLine, selectionFromTap).cardSentence;
  const word = jaWord || '';
  if (!text.trim()) return null;
  const at = word ? text.indexOf(word) : -1;
  return (
    <p className="py-2 text-sm leading-snug text-gray-600 dark:text-[#d8dee9] line-clamp-2 subtitle-cjk" lang={targetLanguage}>
      {at < 0 ? text : (
        <>
          {text.slice(0, at)}
          <mark className="rounded px-0.5 bg-indigo-50 dark:bg-[#5e81ac]/30 text-gray-900 dark:text-[#eceff4] font-medium">{word}</mark>
          {text.slice(at + word.length)}
        </>
      )}
    </p>
  );
}

/**
 * Phone word card: slides up from the bottom so the video stays visible and
 * playing while the student reads the translation. Tap the handle to expand
 * to near-full height, swipe down on the header (or tap the backdrop / ✕)
 * to dismiss. Reuses the same store-driven WordAnalysisContent as the
 * desktop modal/sidebar.
 */
const WordBottomSheet: React.FC<WordBottomSheetProps> = ({
  isOpen,
  onClose,
  onRecentWordClick,
  sentenceContext = false,
  alwaysVisible = false,
  answerFirst = false,
}) => {
  const storeDetails = useParserStore(s => s.clickedWordDetails);
  const [expanded, setExpanded] = useState(false);
  const touchStartY = useRef<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  // A manual collapse switches auto-grow off for the rest of the session with
  // this word - the sheet must never fight the learner for its own height.
  const userCollapsedRef = useRef(false);

  const title = storeDetails?.original ?? 'Word';

  // Reset to half height each time a new word opens the sheet
  useEffect(() => {
    if (isOpen) {
      setExpanded(false);
      userCollapsedRef.current = false;
    }
  }, [isOpen]);

  // Grow to full height when a tab the learner opened genuinely does not
  // fit (measured by WordAnalysisContent) - the drag handle alone never
  // taught anyone that. Never for the tab the sheet opens on: its dictionary
  // data arrives after the sheet is up, and growing then made the sheet jump
  // under the learner's thumb. That tab scrolls inside the sheet instead.
  const handleContentOverflow = useCallback((overflows: boolean, tab: TabId) => {
    if (overflows && tab !== 'details' && !userCollapsedRef.current) setExpanded(true);
  }, []);

  const collapse = () => {
    userCollapsedRef.current = true;
    setExpanded(false);
  };

  // Close on ESC, keep Tab inside the sheet, lock background scroll.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea, summary, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    let unlock: (() => void) | undefined;
    if (isOpen) {
      restoreFocusRef.current = document.activeElement as HTMLElement | null;
      window.addEventListener('keydown', handleKeyDown);
      unlock = lockPageScroll();
      // Move focus into the dialog so assistive tech and keyboards land here
      // rather than behind the overlay. preventScroll: focusing must never
      // move the page behind the sheet (iOS scrolls to a focused element).
      panelRef.current?.focus({ preventScroll: true });
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      unlock?.();
      if (isOpen) restoreFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen, onClose]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const deltaY = e.changedTouches[0].clientY - touchStartY.current;
    touchStartY.current = null;
    if (deltaY > 60) {
      // Swipe down: collapse first if expanded, otherwise close
      if (expanded) collapse();
      else onClose();
    } else if (deltaY < -40) {
      setExpanded(true);
    }
  };

  if (!isOpen) return null;

  return (
    // z-[75]: above the immersion page's full-screen stage (z-[60]).
    <div className={`fixed inset-0 z-[75] ${alwaysVisible ? '' : 'md:hidden'}`} role="dialog" aria-modal="true">
      {/* Backdrop - light enough that the video above stays watchable. A tap
          on a subtitle word showing through it looks that word up instead. */}
      <div
        className="absolute inset-0 bg-black/25 dark:bg-black/40"
        onClick={(e) => { if (!tapWordUnder(e.clientX, e.clientY)) onClose(); }}
        aria-hidden="true"
      />

      {/* Sheet - portrait: a bottom sheet with a FIXED height. It used to size
          itself to its content, so it opened small and then climbed twice
          (layout, then the dictionary response) - the "jumping" card. A fixed
          height means it lands once and stays put; content scrolls inside.
          Landscape: a right-hand side panel, because a 55%-tall sheet on a
          375px-tall screen left the content area 32px high. dvh (not vh) so
          mobile browser toolbars do not make it taller than intended;
          safe-area padding keeps the last line clear of the home indicator. */}
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`absolute inset-x-0 bottom-0 flex flex-col rounded-t-2xl bg-white dark:bg-nord0 border-t border-gray-200 dark:border-nord3 shadow-2xl outline-none transition-[height] duration-200 pb-[env(safe-area-inset-bottom)]
          landscape:inset-y-0 landscape:left-auto landscape:right-0 landscape:bottom-auto landscape:h-full landscape:w-[min(400px,60vw)] landscape:max-h-none landscape:rounded-t-none landscape:rounded-l-2xl landscape:border-t-0 landscape:border-l landscape:pb-0 landscape:pr-[env(safe-area-inset-right)] ${
          // Tablets: a shorter collapsed sheet leaves the whole pinned video visible
          expanded ? 'h-[92dvh]' : 'h-[62dvh] md:h-[55dvh]'
        }`}
      >
        {/* Shared tabbed word content (details / examples / kanji / radicals …) */}
        {/* Close, drag affordance and the status control share ONE 44px row:
            on a phone a header that only carries a ✕ is a row of wasted
            height. Swipe handlers ride the same row. */}
        <WordAnalysisContent
          resetKey={isOpen}
          advancedLayout="subtabs"
          tabBarVariant="inline"
          tabBarPosition="bottom"
          className="flex-1 min-h-0 relative"
          cardHeightClass="h-[4.5rem] landscape:h-14"
          answerFirst={answerFirst ? 'word' : undefined}
          onContentOverflow={handleContentOverflow}
          onRecentWordClick={onRecentWordClick}
          headerLead={sentenceContext ? <SheetSentence /> : undefined}
          headerRowProps={{
            onTouchStart: handleTouchStart,
            onTouchEnd: handleTouchEnd,
            className: 'flex-shrink-0 pt-2.5 landscape:pt-1.5',
          }}
          headerAccessory={
            <>
              {/* Pure affordance for the swipe gesture - the row beneath it is
                  the status control, so it must not swallow taps. */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 w-10 h-1 rounded-full bg-gray-300 dark:bg-nord3 landscape:hidden"
              />
              {/* Keyboard/AT route to the height toggle that the swipe gesture
                  gives touch users; visible once focused. */}
              <button
                onClick={() => (expanded ? collapse() : setExpanded(true))}
                className="sr-only focus:not-sr-only focus:relative focus:px-2 focus:py-1 focus:text-xs focus:rounded focus:bg-white dark:focus:bg-nord2 focus:text-gray-700 dark:focus:text-nord4 focus:ring-2 focus:ring-[#88c0d0]"
                title={title}
              >
                {expanded ? 'Collapse word details' : 'Expand word details'}
              </button>
              <button
                onClick={onClose}
                className="flex-shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-gray-400 dark:text-nord4 hover:text-gray-600 dark:hover:text-nord6 hover:bg-gray-100 dark:hover:bg-nord2 transition-colors"
                aria-label="Close word details"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </>
          }
        />
      </div>
    </div>
  );
};

export default WordBottomSheet;
