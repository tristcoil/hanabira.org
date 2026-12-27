"use client";

// Bottom-sheet dictionary card shown when a word in the interactive reading
// text is tapped. Kept as a fixed bottom card (not an anchored tooltip) so it
// works identically on mobile and desktop.

import { useEffect, useRef, useState } from "react";
import {
  XMarkIcon,
  SpeakerWaveIcon,
  PlusIcon,
  CheckIcon,
  RectangleStackIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";
import type { SegToken } from "@/utils/readingSegmentation";
import { knowledgeChip, type HighlightColor, type WordKnowledge } from "@/features/coverage/tokenKnowledge";
import { LEECH_CHIP } from "@/features/knowledge/stateStyles";
import { useDossier } from "@/components/knowledge/DossierProvider";
import { dictKana } from "@/features/reading/dictKana";
import type { StudyLang } from "@/lib/studyLang";
import WordPitch from "@/components/WordPitch";

interface WordLookupPopoverProps {
  token: SegToken | null;
  onClose: () => void;
  // Optional add-to-vocabulary handler; should reject on failure so the button
  // stays retryable. Parent handles auth and toasts.
  onAddWord?: (word: { text: string; reading: string; kana: string }) => Promise<void>;
  // Optional SRS mining handler (sentence-mining deck); same retry contract.
  onMine?: (token: SegToken) => Promise<void>;
  // The word's tier in the user's knowledge - renders the status chip.
  knowledge?: WordKnowledge | null;
  // The page's translator (the class reader passes its Czech-aware tr); English by default.
  tr?: (text: string, vars?: Record<string, string | number>) => string;
  // The word's language - which dossier the state chip opens. Japanese by default.
  lang?: StudyLang;
  // The word is a leech (lapses again and again) - the chip says so.
  leech?: boolean;
  // Optional mark-as-known handler (quiet icon button beside Add); same retry contract.
  onKnown?: (token: SegToken) => Promise<void>;
  // Called once each time the card opens on a word (e.g. useTapReader().onWordOpen).
  onOpen?: (token: SegToken) => void;
  // The state chip's tap; defaults to the word dossier (useDossier().open(dict, lang)).
  onKnowledgeClick?: (token: SegToken) => void;
  // The word's audio clip; null hides the speaker. Default: the d-api Japanese clip.
  audioUrl?: string | null;
  // The reader's new-word colour, so the "New word" chip matches the text tint.
  highlightColor?: HighlightColor;
}

const english = (text: string, vars?: Record<string, string | number>) =>
  Object.entries(vars ?? {}).reduce((out, [k, v]) => out.split(`{${k}}`).join(String(v)), text);

// The chip in a translated screen: "Known" alone is a column heading in the
// class catalog, so the chip asks for its own words there.
const CHIP_KEY: Record<WordKnowledge, string> = { new: "New word", seen: "Seen", learning: "Learning", known: "Known word" };

const posColor = (pos: string): string => {
  const p = pos.toLowerCase();
  if (p.includes("prt")) return "bg-[#88c0d0]/80 text-white";
  if (p.includes("v") || p.includes("aux")) return "bg-[#a3be8c]/80 text-white";
  if (p.includes("adj")) return "bg-[#b48ead]/80 text-white";
  if (p.includes("adv")) return "bg-[#ebcb8b]/80 text-gray-900";
  if (p.includes("n")) return "bg-[#81a1c1]/80 text-white";
  return "bg-gray-400 dark:bg-gray-600 text-white";
};

export default function WordLookupPopover({
  token,
  onClose,
  onAddWord,
  onMine,
  knowledge,
  tr: translateProp,
  lang = "ja",
  leech = false,
  onKnown,
  onOpen,
  onKnowledgeClick,
  audioUrl,
  highlightColor,
}: WordLookupPopoverProps) {
  const tr = translateProp ?? english;
  const dossier = useDossier();
  const [added, setAdded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [markedKnown, setMarkedKnown] = useState(false);
  const [marking, setMarking] = useState(false);
  const [mined, setMined] = useState(false);
  const [mining, setMining] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Fresh state per word.
  useEffect(() => {
    setAdded(false);
    setAdding(false);
    setMarkedKnown(false);
    setMarking(false);
    setMined(false);
    setMining(false);
    setAudioFailed(false);
    audioRef.current?.pause();
    audioRef.current = null;
  }, [token]);

  // Report each opening once (lookup evidence is deduplicated by the host).
  const onOpenRef = useRef(onOpen);
  useEffect(() => {
    onOpenRef.current = onOpen;
  });
  useEffect(() => {
    if (token) onOpenRef.current?.(token);
  }, [token]);

  if (!token) return null;

  // The dictionary form: what audio, saving and the dossier are keyed by.
  const dictWord = token.dict || token.text;
  const clip = audioUrl === undefined ? `/d-api/v1/audio/v_${encodeURIComponent(dictWord)}.mp3` : audioUrl;

  const playAudio = () => {
    if (audioFailed || !clip) return;
    if (!audioRef.current) {
      audioRef.current = new Audio(clip);
      audioRef.current.onerror = () => setAudioFailed(true);
    }
    audioRef.current.currentTime = 0;
    audioRef.current.play().catch(() => setAudioFailed(true));
  };

  const handleAdd = async () => {
    if (!onAddWord || added || adding) return;
    setAdding(true);
    try {
      // Saved under the dictionary form with its own reading - never the
      // inflected surface (食べた is saved as 食べる).
      const kana = dictKana(token);
      await onAddWord({
        text: dictWord,
        reading: kana || dictWord,
        kana,
      });
      setAdded(true);
    } catch {
      // Parent surfaces the error; keep the button retryable.
    } finally {
      setAdding(false);
    }
  };

  const handleKnown = async () => {
    if (!onKnown || markedKnown || marking) return;
    setMarking(true);
    try {
      await onKnown(token);
      setMarkedKnown(true);
    } catch {
      // Parent surfaces the error; keep the button retryable.
    } finally {
      setMarking(false);
    }
  };

  const openKnowledge = () => {
    if (onKnowledgeClick) onKnowledgeClick(token);
    else dossier.open(dictWord, lang);
  };

  const chip = knowledge ? knowledgeChip(knowledge, highlightColor) : null;

  const handleMine = async () => {
    if (!onMine || mined || mining) return;
    setMining(true);
    try {
      await onMine(token);
      setMined(true);
    } catch {
      // Parent surfaces the error; keep the button retryable.
    } finally {
      setMining(false);
    }
  };

  return (
    <>
      {/* Invisible click-catcher: tap anywhere outside to close */}
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />

      <div
        role="dialog"
        aria-label={tr("Dictionary entry for {word}", { word: token.text })}
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md bg-white dark:bg-[#3b4252] rounded-xl shadow-xl border border-gray-200 dark:border-[#4c566a] p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-baseline gap-2 flex-wrap min-w-0">
            <span
              className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]"
              style={{ fontFamily: "Noto Serif JP, serif" }}
            >
              {token.text}
            </span>
            {/* Pitch describes the dictionary form, so it is drawn only when
                the tapped word is one; conjugated words keep the plain kana. */}
            {!token.dict || token.dict === token.text ? (
              <WordPitch
                word={token.text}
                reading={token.kana || token.text}
                className="text-sm text-gray-500 dark:text-[#81a1c1]"
                fallback={token.kana && token.kana !== token.text ? (
                  <span className="text-sm text-gray-500 dark:text-[#81a1c1]">{token.kana}</span>
                ) : null}
              />
            ) : (
              token.kana && token.kana !== token.text && (
                <span className="text-sm text-gray-500 dark:text-[#81a1c1]">
                  {token.kana}
                </span>
              )
            )}
            {knowledge && chip && (
              <button
                type="button"
                onClick={openKnowledge}
                title="Word details"
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium transition-opacity hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${leech ? LEECH_CHIP : chip.tint}`}
              >
                {leech ? "Leech" : translateProp ? tr(CHIP_KEY[knowledge]) : chip.label}
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            {!audioFailed && clip && (
              <button
                onClick={playAudio}
                aria-label={tr("Play word audio")}
                className="p-1.5 rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
              >
                <SpeakerWaveIcon className="h-5 w-5" />
              </button>
            )}
            <button
              onClick={onClose}
              aria-label={tr("Close dictionary card")}
              className="p-1.5 rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        {token.conjText && (
          <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1] italic">
            {token.conjText}
          </p>
        )}

        {token.gloss && token.gloss.length > 0 ? (
          <ul className="mt-2 space-y-1.5">
            {token.gloss.map((g, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                {g.pos && (
                  <span
                    className={`inline-flex flex-shrink-0 items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium ${posColor(g.pos)}`}
                  >
                    {g.pos}
                  </span>
                )}
                <span className="text-gray-700 dark:text-[#d8dee9]">{g.gloss}</span>
              </li>
            ))}
          </ul>
        ) : token.compound ? (
          <p className="mt-2 text-sm text-gray-500 dark:text-[#81a1c1] italic">
            {tr("Compound: {parts}", { parts: token.compound.join(" + ") })}
          </p>
        ) : (
          <p className="mt-2 text-sm text-gray-500 dark:text-[#81a1c1] italic">
            {tr("No definition available")}
          </p>
        )}

        {(onAddWord || onMine || onKnown) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {onAddWord && (
              <button
                type="button"
                disabled={added || adding}
                onClick={handleAdd}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  added
                    ? "bg-[#a3be8c]/20 text-[#5e7d4f] dark:text-[#a3be8c] cursor-default"
                    : "bg-[#5e81ac]/10 text-[#5e81ac] dark:text-[#88c0d0] hover:bg-[#5e81ac]/20 disabled:opacity-60"
                }`}
              >
                {added ? (
                  <>
                    <CheckIcon className="h-3.5 w-3.5" />
                    {tr("Added")}
                  </>
                ) : adding ? (
                  tr("Adding…")
                ) : (
                  <>
                    <PlusIcon className="h-3.5 w-3.5" />
                    {tr("Add to vocabulary")}
                  </>
                )}
              </button>
            )}
            {onKnown && (
              <button
                type="button"
                disabled={markedKnown || marking}
                onClick={handleKnown}
                aria-label="Mark as known"
                title="Mark as known"
                className={`p-1.5 rounded-md transition-colors ${
                  markedKnown
                    ? "text-green-600 dark:text-[#a3be8c] cursor-default"
                    : "text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] disabled:opacity-60"
                }`}
              >
                <CheckCircleIcon className="h-4 w-4" />
              </button>
            )}
            {onMine && (
              <button
                type="button"
                disabled={mined || mining}
                onClick={handleMine}
                title={tr("Save with its sentence to your mining flashcards (SRS)")}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mined
                    ? "bg-[#a3be8c]/20 text-[#5e7d4f] dark:text-[#a3be8c] cursor-default"
                    : "bg-[#a3be8c]/15 text-green-700 dark:text-[#a3be8c] hover:bg-[#a3be8c]/25 disabled:opacity-60"
                }`}
              >
                {mined ? (
                  <>
                    <CheckIcon className="h-3.5 w-3.5" />
                    {tr("Mined")}
                  </>
                ) : mining ? (
                  tr("Mining…")
                ) : (
                  <>
                    <RectangleStackIcon className="h-3.5 w-3.5" />
                    {tr("Mine to SRS")}
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
