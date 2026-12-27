// ClosedFlashcard.tsx

import React from 'react';
import { ChevronRightIcon } from '@heroicons/react/20/solid';

interface ClosedFlashcardProps {
  p_tag: string;
  s_tag?: string;
  /** Optional category chip - omit where the section title already says it. */
  badgeText?: string;
  badgeColor?: string; // Tailwind CSS classes for badge background and text
  description: string;
  openModal: () => void;
  buttonText?: string;
  iconNode?: React.ReactNode;
  /** Optional due-count badge, shown when > 0. */
  dueCount?: number;
  /** Optional never-studied count - calm info chip, shown when > 0. */
  newCount?: number;
  /** Media backdrop images (mining decks) - up to 3 rendered as a mosaic. */
  thumbs?: string[];
  /** Recently added words shown as small chips under the title. */
  recentWords?: string[];
  /** BCP-47 language of recentWords (ja default). */
  wordsLang?: string;
  /** Big glyph watermark behind the tile content (static decks). */
  watermark?: string;
  /** Render a media header strip; `fallbackTint` gradient shows when no thumbs. */
  mediaHeader?: boolean;
  fallbackTint?: string;
  /** A secondary action (e.g. export) in the tile's bottom-right corner. It is
   *  rendered beside the tile button, never inside it (no nested buttons), and
   *  the tile lifts as one piece with it. */
  accessory?: React.ReactNode;
}

/**
 * One closed deck tile. The whole tile is the button - the former inner
 * "Study Cards" button is now a quiet trailing affordance so a grid of
 * decks doesn't read as a wall of identical primary buttons.
 */
const ClosedFlashcard: React.FC<ClosedFlashcardProps> = ({
  p_tag,
  s_tag = '',
  badgeText,
  badgeColor = 'bg-blue-50 text-blue-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]',
  description,
  openModal,
  buttonText = 'Study',
  iconNode,
  dueCount,
  newCount,
  thumbs = [],
  recentWords = [],
  wordsLang = 'ja',
  watermark,
  mediaHeader = false,
  fallbackTint = 'from-indigo-50 to-purple-50 dark:from-[#5e81ac]/30 dark:to-[#b48ead]/30',
  accessory,
}) => {
  const shownThumbs = thumbs.slice(0, 3);
  const dueBadge =
    typeof dueCount === 'number' && dueCount > 0 ? (
      <span className="inline-flex items-center rounded-md bg-yellow-50 px-2 py-0.5 text-xs font-medium text-yellow-700 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]">
        {dueCount} due
      </span>
    ) : null;
  const newBadge =
    typeof newCount === 'number' && newCount > 0 ? (
      <span
        className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]"
        title="Never studied - ready to learn whenever you like"
      >
        {newCount} new
      </span>
    ) : null;

  // With an accessory the wrapper carries the lift, so tile and action move together.
  const lift = accessory ? 'group-hover/tile:shadow-xl' : 'hover:-translate-y-1 hover:shadow-xl';

  const tile = (
    <button
      type="button"
      onClick={openModal}
      aria-label={`Study ${p_tag} flashcards`}
      className={`group relative flex h-full w-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-lg transition-all ${lift} focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:border-[#4c566a] dark:bg-[#3b4252] dark:focus:ring-[#88c0d0] dark:focus:ring-offset-[#2e3440]`}
    >
      {mediaHeader && (
        <div
          className={`relative h-24 w-full flex-shrink-0 overflow-hidden bg-gradient-to-br sm:h-28 ${fallbackTint}`}
        >
          {shownThumbs.length > 0 ? (
            <div className="flex h-full w-full">
              {shownThumbs.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={src}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  className="h-full min-w-0 flex-1 object-cover transition-transform group-hover:scale-105"
                />
              ))}
            </div>
          ) : (
            iconNode && (
              <span className="absolute inset-0 flex items-center justify-center text-gray-400/60 dark:text-[#eceff4]/20 [&>*]:h-10 [&>*]:w-10">
                {iconNode}
              </span>
            )
          )}
          {shownThumbs.length > 0 && (
            <div
              className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent"
              aria-hidden="true"
            />
          )}
          {dueBadge && (
            <span className="absolute right-2 top-2 inline-flex items-center rounded-md bg-[#ebcb8b]/90 px-2 py-0.5 text-xs font-medium text-gray-900">
              {dueCount} due
            </span>
          )}
        </div>
      )}

      <div className="relative flex w-full flex-1 flex-col p-4">
        {watermark && (
          <span
            aria-hidden="true"
            className="font-jp pointer-events-none absolute -bottom-5 -right-2 select-none text-7xl font-bold leading-none text-gray-100 dark:text-[#434c5e]"
          >
            {watermark}
          </span>
        )}

        {/* Badges wrap under a short title rather than truncating it ("L…"). */}
        <div className="relative mb-1 flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <h3 className="flex min-w-[5rem] max-w-full items-center gap-1.5 text-base font-semibold text-gray-900 dark:text-[#eceff4]">
            {iconNode && (
              <span className="h-5 w-5 flex-shrink-0 text-gray-400 dark:text-[#81a1c1]">
                {iconNode}
              </span>
            )}
            <span className="truncate">{p_tag}</span>
          </h3>
          <div className="flex flex-shrink-0 items-center gap-1">
            {!mediaHeader && dueBadge}
            {newBadge}
            {badgeText && (
              <span
                className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-medium ${badgeColor}`}
                aria-label={`Category: ${badgeText}`}
              >
                {badgeText}
              </span>
            )}
          </div>
        </div>

        {/* Always rendered: mining decks fill this in asynchronously with a
            card count - reserving the line avoids a pop-in shift. */}
        <p className="relative mb-2 min-h-[1.25rem] truncate text-xs text-gray-500 dark:text-[#81a1c1] sm:text-sm">
          {s_tag || ' '}
        </p>

        {recentWords.length > 0 ? (
          <div className="relative mb-3 flex flex-wrap gap-1">
            {recentWords.map((w) => (
              <span
                key={w}
                lang={wordsLang}
                className="font-jp inline-flex items-center rounded bg-gray-50 px-1.5 py-0.5 text-xs text-gray-700 dark:bg-[#2e3440] dark:text-[#d8dee9]"
              >
                {w}
              </span>
            ))}
          </div>
        ) : (
          <p className="relative mb-3 line-clamp-2 text-xs leading-relaxed text-gray-600 dark:text-[#d8dee9]">
            {description}
          </p>
        )}

        <span className="relative mt-auto inline-flex items-center text-sm font-medium text-indigo-600 transition-colors group-hover:text-indigo-800 dark:text-[#88c0d0] dark:group-hover:text-[#5e81ac]">
          {buttonText}
          <ChevronRightIcon
            className="ml-0.5 h-4 w-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </div>
    </button>
  );

  if (!accessory) return tile;
  return (
    <div className="group/tile relative h-full w-full transition-transform hover:-translate-y-1">
      {tile}
      <div className="absolute bottom-3 right-3">{accessory}</div>
    </div>
  );
};

export default ClosedFlashcard;
