/**
 * WordAnalysisSidebar - thin shell wrapping WordAnalysisContent
 * in a slide-in sidebar with pin/unpin support.
 */

import { useEffect } from 'react';
import { useParserStore } from '@/features/parser/store';
import {
  XMarkIcon,
  ViewColumnsIcon,
} from '@heroicons/react/24/outline';
import { ViewColumnsIcon as ViewColumnsIconSolid } from '@heroicons/react/24/solid';
import WordAnalysisContent from './WordAnalysisContent';
import { tapWordUnder } from './SubtitleWord';

interface WordAnalysisSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  isPinned?: boolean;
  /** Docked hosts (EPUB reader) reserve layout space for the pinned sidebar,
      so it stays visible with a placeholder even before any word is clicked.
      Overlay hosts (text parser) leave this off - an empty pinned panel would
      just cover the content. */
  dockWhenPinned?: boolean;
  /** Hosted inside a page column (the desktop video player's right-hand
      column): no backdrop, no pin, fills its container. The video and line
      stay bright and clickable, so the next word is one click away. */
  inline?: boolean;
  /** Meaning first: the word's meaning sits right under the word instead of
      a flip card that repeats the word (immersion: a lookup wants the answer). */
  answerFirst?: boolean;
  onTogglePin?: () => void;
  clickedWordDetails?: {
    original: string;
    dictionary: string;
    furigana: string;
    status: string;
  } | null;
  clickedWordSentence?: any[] | null;
  userId?: string;
  onRecentWordClick?: (word: string, dictionary: string, furigana: string) => void;
}

export default function WordAnalysisSidebar({
  isOpen,
  onClose,
  isPinned = false,
  dockWhenPinned = false,
  inline = false,
  answerFirst = false,
  onTogglePin,
  clickedWordDetails,
  clickedWordSentence,
  userId,
  onRecentWordClick,
}: WordAnalysisSidebarProps) {
  const storeDetails = useParserStore(s => s.clickedWordDetails);
  const details = clickedWordDetails ?? storeDetails;
  const effectiveDetails = details;

  // ESC to close (unless pinned)
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !isPinned) onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleEsc);
      return () => window.removeEventListener('keydown', handleEsc);
    }
  }, [isOpen, onClose, isPinned]);

  const docked = isPinned && dockWhenPinned;

  // Docked hosts keep the pinned column visible with a placeholder before any
  // word is clicked (their layout already reserves the space for it).
  if (docked && !effectiveDetails) {
    return (
      <div className="word-analysis-sidebar pinned">
        <div className="word-analysis-sidebar-header">
          <h2 className="word-analysis-sidebar-title">Word Analysis</h2>
          <div className="word-analysis-sidebar-controls">
            {onTogglePin && (
              <button onClick={onTogglePin} className="word-analysis-sidebar-pin" aria-label="Unpin sidebar" title="Unpin sidebar (let it float)">
                <ViewColumnsIconSolid className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
        <div className="word-analysis-sidebar-placeholder">
          <p>Click on a word to see analysis</p>
        </div>
      </div>
    );
  }

  // Overlay hosts: only render with an open panel AND an actual selection -
  // an empty pinned panel would sit over the content (video/text) with
  // nothing to show. Pinning still means: no backdrop, no ESC dismiss.
  if (!effectiveDetails) return null;
  if (!isOpen && !docked) return null;

  return (
    <>
      {/* Backdrop (hidden when pinned or hosted in a column). A click that
          lands on a subtitle word looks that word up instead of closing. */}
      {!isPinned && !inline && (
        <div
          className="word-analysis-sidebar-backdrop"
          onClick={(e) => { if (!tapWordUnder(e.clientX, e.clientY)) onClose(); }}
        />
      )}

      {/* Sidebar panel */}
      <div className={`word-analysis-sidebar ${inline ? 'inline' : isPinned ? 'pinned' : ''} flex flex-col relative`}>
        {/* Header */}
        <div className="word-analysis-sidebar-header">
          <h2 className="word-analysis-sidebar-title">
            {effectiveDetails.original}
            {effectiveDetails.furigana && (
              <span className="word-analysis-sidebar-furigana">{effectiveDetails.furigana}</span>
            )}
          </h2>
          <div className="word-analysis-sidebar-controls">
            {onTogglePin && !inline && (
              <button
                onClick={onTogglePin}
                className="word-analysis-sidebar-pin"
                aria-label={isPinned ? 'Unpin sidebar' : 'Pin sidebar to the side'}
                title={isPinned ? 'Unpin sidebar (let it float)' : 'Pin sidebar open beside the text'}
              >
                {isPinned ? <ViewColumnsIconSolid className="h-4 w-4" /> : <ViewColumnsIcon className="h-4 w-4" />}
              </button>
            )}
            <button
              onClick={() => {
                if (isPinned && onTogglePin && !inline) onTogglePin();
                onClose();
              }}
              className="word-analysis-sidebar-close"
              aria-label="Close sidebar"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Shared tabbed content */}
        <WordAnalysisContent
          resetKey={`${isOpen}-${effectiveDetails?.original}`}
          advancedLayout="stacked"
          tabBarVariant="css"
          answerFirst={answerFirst ? 'meaning' : undefined}
          className="flex-1 min-h-0 relative"
          clickedWordDetails={clickedWordDetails}
          clickedWordSentence={clickedWordSentence}
          userId={userId}
          onRecentWordClick={onRecentWordClick}
        />
      </div>
    </>
  );
}
