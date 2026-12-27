"use client";

// Detail panels shared by both verb wheels: a verb's te-form at work in five
// everyday patterns, and every form the engine knows, one tap from anywhere.

import { useMemo, useState } from "react";
import { ChevronDownIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { playAudio } from "@/components/scripts/audio";
import { FORMS, conjugate, formGloss, type Verb } from "@/app/japanese/conjugation-practice/conjugation";
import { clipTexts } from "./clips";
import { TE_USES, clipFor, teUse } from "./wheel";

let available: Set<string> | null = null;
/** Clips exist for the forms the wheels ship with (see clips.ts). */
export const hasClip = (kana: string) => (available ??= new Set(clipTexts())).has(kana);

export function Play({ kana, label, size = "w-4 h-4", fallback }: { kana: string; label?: string; size?: string; fallback?: string }) {
  const [playing, setPlaying] = useState(false);
  const src = hasClip(kana) ? clipFor(kana) : fallback;
  if (!src) return <span className="w-6 shrink-0" aria-hidden="true" />;
  return (
    <button
      type="button"
      onClick={() => playAudio(src, undefined, setPlaying)}
      aria-label={`Play ${label ?? kana}`}
      className={`p-1 rounded-md transition-colors shrink-0 ${
        playing ? "text-indigo-600 dark:text-[#88c0d0]" : "text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
      }`}
    >
      <SpeakerWaveIcon className={size} />
    </button>
  );
}

/** Dictionary-form audio from d-api for verbs outside the shipped clips. */
export const dictAudio = (v: Verb) => `/d-api/v1/audio/v_${encodeURIComponent(v.kanji)}.mp3`;

export function TeUses({ verb }: { verb: Verb }) {
  return (
    <div className="mt-6">
      <p className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">
        What the te-form does <span lang="ja">- {conjugate(verb, "te").kanji}…</span>
      </p>
      <ul className="mt-2 divide-y divide-gray-200 dark:divide-[#4c566a] border-y border-gray-200 dark:border-[#4c566a]">
        {TE_USES.map((u, i) => {
          const f = teUse(verb, i);
          return (
            <li key={u.suffix} className="flex items-center gap-3 py-2">
              <span lang="ja" className="text-base text-gray-900 dark:text-[#eceff4] shrink-0">
                {f.kanji.slice(0, -u.suffix.length)}
                <span className="text-indigo-600 dark:text-[#88c0d0]">{u.suffix}</span>
              </span>
              <span className="text-sm font-serif italic text-gray-500 dark:text-[#81a1c1] flex-1 min-w-0 truncate">{u.en}</span>
              <Play kana={f.kana} label={f.kanji} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function EveryForm({ verb, open: startOpen = false }: { verb: Verb; open?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const rows = useMemo(
    () => FORMS.filter((f) => !verb.skip?.includes(f.id)).map((f) => ({ f, c: conjugate(verb, f.id) })),
    [verb]
  );
  return (
    <div className="mt-6 rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white/70 dark:bg-[#3b4252]/70">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-[#eceff4]"
      >
        <span>
          Every form of <span lang="ja">{verb.kanji}</span>
          <span className="ml-2 text-xs font-normal text-gray-400 dark:text-[#81a1c1]">{rows.length}</span>
        </span>
        <ChevronDownIcon className={`w-4 h-4 text-gray-400 dark:text-[#81a1c1] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="px-4 pb-3 divide-y divide-gray-100 dark:divide-[#4c566a]">
          {rows.map(({ f, c }) => (
            <li key={f.id} className="flex items-center gap-3 py-1.5">
              <span className="w-28 shrink-0 text-xs text-gray-500 dark:text-[#81a1c1]">{f.label}</span>
              <span lang="ja" className="text-base text-gray-900 dark:text-[#eceff4] shrink-0">
                {c.kanji}
              </span>
              <span lang="ja" className="text-xs text-gray-400 dark:text-[#81a1c1] shrink-0 hidden sm:inline">
                {c.kana}
              </span>
              <span className="text-xs font-serif italic text-gray-500 dark:text-[#81a1c1] truncate flex-1 min-w-0 hidden md:inline">{formGloss(f.id, verb.meaning)}</span>
              <Play kana={c.kana} label={c.kanji} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
