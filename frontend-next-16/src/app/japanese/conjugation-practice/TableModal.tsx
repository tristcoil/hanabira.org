"use client";

import { useRef } from "react";
import { SpeakerWaveIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { AnyFormId, Word, conjugateWord, formGlossWord, formsOf, typeLabel, wordGroup } from "./drill";
import { FormText, Furigana, GROUP_ACCENT, ICON_BTN, useDialog } from "./ui";

interface Props {
  word: Word;
  currentForm: AnyFormId;
  furigana: boolean;
  onClose: () => void;
  onPlay: () => void;
}

/** Every form of the word, the question's form highlighted. Bottom sheet on phones. */
export default function TableModal({ word, currentForm, furigana, onClose, onPlay }: Props) {
  const accent = GROUP_ACCENT[wordGroup(word)];
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, onClose);
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Conjugation table for ${word.kanji}`}
    >
      <div className="absolute inset-0 bg-black/40 dark:bg-black/60" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        className="conj-pop relative w-full sm:max-w-lg max-h-[85vh] overflow-y-auto bg-white dark:bg-[#3b4252] rounded-t-2xl sm:rounded-2xl border border-gray-200 dark:border-[#4c566a] shadow-xl p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <div lang="ja" className="conj-verb flex items-center gap-1 text-3xl font-semibold text-gray-900 dark:text-[#eceff4]">
              <span className="conj-word">
                <Furigana kanji={word.kanji} kana={word.kana} show={furigana} />
              </span>
              <button type="button" onClick={onPlay} title="Listen to pronunciation" aria-label="Listen to pronunciation" className={ICON_BTN}>
                <SpeakerWaveIcon className="w-5 h-5" />
              </button>
            </div>
            <div className={`text-sm mt-1 flex items-center gap-1.5 ${accent.text}`}>
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${accent.dot}`} />
              <span className="truncate">
                {word.meaning} · {typeLabel(word)}
              </span>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close conjugation table" data-autofocus className={ICON_BTN}>
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
        <div className="divide-y divide-gray-100 dark:divide-[#434c5e]">
          {formsOf(word).map((f) => {
            const c = conjugateWord(word, f.id);
            const isCurrent = f.id === currentForm;
            return (
              <div
                key={f.id}
                className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-3 py-2.5 px-2 rounded-lg ${
                  isCurrent ? "bg-indigo-50 dark:bg-[#5e81ac]/30" : ""
                }`}
              >
                <span className="flex flex-col min-w-0 sm:flex-1">
                  <span className="text-sm text-gray-600 dark:text-[#d8dee9] truncate">
                    {f.label} <span lang="ja" className="opacity-70">{f.jp}</span>
                  </span>
                  <span className="text-xs text-gray-500 dark:text-[#81a1c1] truncate">{formGlossWord(word, f.id)}</span>
                </span>
                <span lang="ja" className="conj-option flex flex-col sm:items-end sm:text-right shrink-0">
                  <span className="text-lg text-gray-900 dark:text-[#eceff4] whitespace-nowrap">
                    <FormText c={c} show={furigana} />
                    {!furigana && c.kanji !== c.kana && (
                      <span className="ml-2 text-sm text-gray-500 dark:text-[#81a1c1]">{c.kana}</span>
                    )}
                  </span>
                  {c.alt && c.alt.length > 0 && (
                    <span className="text-xs text-gray-500 dark:text-[#81a1c1]">also {c.alt.map((a) => a.kanji).join("・")}</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
