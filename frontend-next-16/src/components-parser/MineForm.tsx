"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import Link from "next/link";
import { PencilIcon, PlayIcon } from "@heroicons/react/24/solid";
import { makeAuthedRequest } from "@/features/parser/auth";
import * as parserCfg from "@/features/parser/config";
import { sanitizeFurigana } from "@/utils/sanitizeFurigana";
import { useToast } from "@/components/ui/ToastProvider";
import { useMineCard } from "@/features/parser/useMineCard";
import type { StudyLang } from "@/lib/studyLang";

interface MineFormProps {
  lang: StudyLang;
  /** The host already shows the sentence (the phone word sheet's header) -
      skip the sentence card and the source footer so the form fits. */
  compact?: boolean;
}

function formatTime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const sec = Math.floor(seconds % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/**
 * The one mining form - every word engine (Quick,
 * Precise, AI) and every host of the word card. Replaces three forms that
 * each saved a different kind of card: YouTube words now always land in the
 * flashcards page's YouTube deck (the same bucket the Chrome extension
 * uses) with the video thumbnail, a link back to the exact moment, and the
 * line's own timing - taken from the tapped line, not re-guessed from the
 * current subtitle.
 */
export default function MineForm({ lang, compact = false }: MineFormProps) {
  const { showToast } = useToast();
  const isJa = lang === "ja";
  const textLang = lang;
  const {
    word, dictForm, reading, cardSentence, startTime, momentUrl,
    meanings, meaningsLoading, defaultTranslation, save, saving,
  } = useMineCard(lang);

  const [wordFurigana, setWordFurigana] = useState("");
  const [sentenceFurigana, setSentenceFurigana] = useState("");
  const [translation, setTranslation] = useState("");
  const [notes, setNotes] = useState("");
  const [translating, setTranslating] = useState<null | "deepl" | "ai">(null);

  // Translation starts from the English subtitle of the same line; DeepL /
  // AI regenerate it on demand.
  useEffect(() => {
    setTranslation(defaultTranslation);
  }, [cardSentence, defaultTranslation]);

  // Furigana (Japanese) for the word row and, when shown, the sentence.
  useEffect(() => {
    setWordFurigana("");
    if (!isJa || !word) return;
    let cancelled = false;
    axios.post("/d-api/v1/convert/furigana", { text: word })
      .then((r) => { if (!cancelled && r.data?.furigana) setWordFurigana(r.data.furigana); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [word, isJa]);
  useEffect(() => {
    setSentenceFurigana("");
    if (!isJa || compact || !cardSentence) return;
    let cancelled = false;
    axios.post("/d-api/v1/convert/furigana", { text: cardSentence })
      .then((r) => { if (!cancelled && r.data?.furigana) setSentenceFurigana(r.data.furigana); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [cardSentence, isJa, compact]);

  const translate = async (engine: "deepl" | "ai") => {
    if (!cardSentence || translating) return;
    setTranslating(engine);
    try {
      const data = engine === "deepl"
        ? await makeAuthedRequest("POST", parserCfg.deeplUrl, { japaneseText: cardSentence })
        : await makeAuthedRequest("POST", parserCfg.gptTranslateUrl, { userPrompt: cardSentence });
      const text = engine === "deepl" ? data?.translatedText : data?.choices?.[0]?.message?.content || data?.text;
      if (typeof text === "string" && text) setTranslation(text);
      else showToast({ type: "error", message: "Translation failed", description: "No translation came back - try again or type your own." });
    } catch {
      showToast({ type: "error", message: "Translation failed", description: "The translation service didn't answer - try again or type your own." });
    } finally {
      setTranslating(null);
    }
  };

  const onSave = async () => {
    if (await save({ translation, notes })) setNotes("");
  };

  if (!word) {
    return <p className="p-3 text-sm italic text-gray-500 dark:text-[#81a1c1]">Tap a word to mine it.</p>;
  }

  const inputCls =
    "w-full rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] text-sm";
  const chipCls =
    "flex-shrink-0 px-2.5 rounded-md border text-xs font-medium border-indigo-200 dark:border-[#5e81ac]/60 text-indigo-600 dark:text-[#88c0d0] bg-white dark:bg-[#434c5e] hover:bg-indigo-50 dark:hover:bg-[#4c566a] disabled:opacity-50 transition-colors";

  return (
    <div className="p-3 space-y-2.5">
      {/* Word | meaning */}
      <div className="flex items-center gap-3 px-3 py-2 rounded-lg border border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440]">
        <div className="flex flex-col items-start flex-shrink-0">
          {wordFurigana ? (
            <span className="text-2xl leading-relaxed text-gray-900 dark:text-[#eceff4]" dangerouslySetInnerHTML={{ __html: sanitizeFurigana(wordFurigana) }} />
          ) : (
            <span className="text-2xl text-gray-900 dark:text-[#eceff4]" lang={textLang}>{word}</span>
          )}
          {dictForm !== word && <span className="text-xs text-gray-400 dark:text-[#81a1c1]">({dictForm})</span>}
        </div>
        <div className="w-px self-stretch bg-gray-200 dark:bg-[#4c566a] flex-shrink-0" />
        <div className="min-w-0 flex-1 text-sm text-gray-700 dark:text-[#d8dee9]">
          {meanings.length > 0
            ? <span className="line-clamp-2">{meanings.join(", ")}</span>
            : <span className="italic text-gray-400 dark:text-[#81a1c1]">{meaningsLoading ? "Looking up…" : "No definition"}</span>}
        </div>
      </div>

      {/* Sentence (skipped when the host already shows it) */}
      {!compact && cardSentence && (
        <div className="px-3 py-2 rounded-lg border border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440] text-base leading-relaxed text-gray-900 dark:text-[#eceff4]" lang={textLang}>
          {sentenceFurigana
            ? <span dangerouslySetInnerHTML={{ __html: sanitizeFurigana(sentenceFurigana) }} />
            : cardSentence}
          {momentUrl && startTime !== null && (
            <a href={momentUrl} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-0.5 text-[10px] text-indigo-600 dark:text-[#88c0d0] hover:underline whitespace-nowrap align-middle">
              <PlayIcon className="h-2.5 w-2.5" />
              {formatTime(startTime)}
            </a>
          )}
        </div>
      )}

      {/* Translation - prefilled from the English subtitle when there is one */}
      <div className="flex gap-1.5">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            value={translation}
            onChange={(e) => setTranslation(e.target.value)}
            className={`${inputCls} pl-3 pr-8 py-2`}
            placeholder={translating ? "Translating…" : "Translation"}
            aria-label="Sentence translation"
          />
          <PencilIcon className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-300 dark:text-[#4c566a] pointer-events-none" />
        </div>
        {isJa && (
          <button type="button" onClick={() => translate("deepl")} disabled={translating !== null} className={chipCls} title="Translate the sentence with DeepL">
            {translating === "deepl" ? "…" : "DeepL"}
          </button>
        )}
        <button type="button" onClick={() => translate("ai")} disabled={translating !== null} className={chipCls} title="Translate the sentence with AI">
          {translating === "ai" ? "…" : "AI"}
        </button>
      </div>

      <input
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        className={`${inputCls} px-3 py-2`}
        placeholder="Notes (optional)"
        aria-label="Notes"
      />

      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        className="w-full flex items-center justify-center px-4 py-2 rounded-md text-sm font-semibold text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] disabled:opacity-60 disabled:cursor-wait transition-colors"
      >
        {saving ? "Saving…" : "Save card"}
      </button>

      <div className="flex gap-4 justify-center text-xs">
        <Link href={isJa ? "/japanese/flashcards" : `/japanese/flashcards?lang=${lang}`} className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
          Flashcards →
        </Link>
        <Link href="/my-vocabulary" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
          My Vocabulary →
        </Link>
      </div>
    </div>
  );
}
