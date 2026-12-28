"use client";

// The card dialog: word (always the dictionary form), its reading, meaning, the
// line it came from, and the panel the line sits in - cropped automatically,
// tighter or wider on request, or pasted. Anki users get "Add to Anki" too.

import { useEffect } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { XMarkIcon } from "@heroicons/react/24/outline";
import AnkiExport from "../AnkiExport";
import { useReader } from "./store";
import { grabPanel, saveDraft } from "./mining";

const INPUT =
  "block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-indigo-500 focus:ring-indigo-500 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:placeholder-[#81a1c1] dark:focus:border-[#88c0d0] dark:focus:ring-[#88c0d0]";
const LABEL = "mb-1 block text-xs font-medium text-gray-600 dark:text-[#d8dee9]";

export default function MiningDialog() {
  const draft = useReader((s) => s.mining);
  const set = useReader((s) => s.set);
  const anki = useReader((s) => s.settings.anki);

  // Paste a screenshot anywhere in the dialog.
  useEffect(() => {
    if (!draft) return;
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
      const file = item?.getAsFile();
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const now = useReader.getState().mining;
        if (now) set({ mining: { ...now, image: ev.target?.result as string } });
      };
      reader.readAsDataURL(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [draft, set]);

  if (!draft) return null;
  const patch = (p: Partial<typeof draft>) => set({ mining: { ...draft, ...p, saved: false } });
  const close = () => set({ mining: null });

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Make a card">
      <div className="absolute inset-0 bg-gray-500/75 dark:bg-black/80" onClick={close} aria-hidden="true" />
      <div className="relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-[#3b4252] sm:max-w-md sm:rounded-xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-[#4c566a]">
          <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">Make a card</h2>
          <button type="button" onClick={close} aria-label="Close" className="text-gray-400 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className={LABEL} htmlFor="card-word">Word</label>
              <input id="card-word" lang="ja" value={draft.word} onChange={(e) => patch({ word: e.target.value })} placeholder="守る" className={INPUT} />
            </div>
            <div>
              <label className={LABEL} htmlFor="card-reading">Reading</label>
              <input id="card-reading" lang="ja" value={draft.reading} onChange={(e) => patch({ reading: e.target.value })} placeholder="まもる" className={INPUT} />
            </div>
          </div>
          <div>
            <label className={LABEL} htmlFor="card-meaning">Meaning</label>
            <input id="card-meaning" value={draft.meaning} onChange={(e) => patch({ meaning: e.target.value })} placeholder="to protect" className={INPUT} />
          </div>
          <div>
            <label className={LABEL} htmlFor="card-sentence">Sentence</label>
            <textarea id="card-sentence" lang="ja" rows={2} value={draft.sentence} onChange={(e) => patch({ sentence: e.target.value })} placeholder="The line from the manga" className={`${INPUT} resize-none`} />
            {draft.sentenceTranslation && <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">{draft.sentenceTranslation}</p>}
          </div>
          <div>
            <p className={LABEL}>Panel</p>
            <div className="relative flex min-h-[84px] items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 dark:border-[#4c566a] dark:bg-[#2e3440]">
              {draft.image ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={draft.image} alt="The panel this line comes from" className="max-h-44 w-auto rounded" />
                  <button type="button" aria-label="Remove the picture" onClick={() => patch({ image: null })} className="absolute right-1.5 top-1.5 rounded-full bg-gray-900/70 p-0.5 text-white hover:bg-gray-900">
                    <XMarkIcon className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <p className="px-4 py-3 text-center text-xs text-gray-500 dark:text-[#81a1c1]">
                  {draft.block ? "Cropping the panel…" : "No picture on this card"}
                  <br />
                  <span className="text-[11px]">Or paste a screenshot (Ctrl+V)</span>
                </p>
              )}
            </div>
            {draft.block && (
              <div className="mt-1.5 flex gap-3 text-xs text-gray-500 dark:text-[#81a1c1]">
                <span>From page {(draft.page ?? 0) + 1}</span>
                <button type="button" className="underline hover:text-indigo-600 dark:hover:text-[#88c0d0]" onClick={() => void grabPanel(Math.max(0.15, draft.context / 1.6))}>
                  tighter
                </button>
                <button type="button" className="underline hover:text-indigo-600 dark:hover:text-[#88c0d0]" onClick={() => void grabPanel(Math.min(3, draft.context * 1.6))}>
                  wider
                </button>
              </div>
            )}
          </div>
          <AnkiExport
            enabled={anki}
            note={{
              word: draft.word,
              reading: draft.reading,
              meaning: draft.meaning,
              sentence: draft.sentence,
              sentenceTranslation: draft.sentenceTranslation,
              imageDataUrl: draft.image,
            }}
          />
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-gray-200 bg-gray-50 px-5 py-3 dark:border-[#4c566a] dark:bg-[#2e3440] sm:flex-row sm:justify-end">
          <button type="button" onClick={close} className="inline-flex justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a]">
            {draft.saved ? "Done" : "Cancel"}
          </button>
          <button
            type="button"
            onClick={() => void saveDraft()}
            disabled={draft.saved || !draft.word.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1]"
          >
            {draft.saved ? (<><CheckCircleIcon className="h-4 w-4" /> Saved</>) : "Save card"}
          </button>
        </div>
      </div>
    </div>
  );
}
