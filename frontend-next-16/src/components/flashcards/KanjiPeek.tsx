"use client";

import { useEffect, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/solid";
import StrokeOrder from "@/components/StrokeOrder";
import { useKnownKanji, stageName } from "@/features/coverage/useKnownKanji";
import { kanjiStage } from "@/features/coverage/knownKanji";

interface KanjiInfo {
  literal?: string;
  readings?: { type: string; value: string }[];
  meanings?: string[];
  stroke_count?: string | number;
  grade?: string | number;
  jlpt_level?: string | number;
  frequency?: string | number;
}

/**
 * Single-kanji peek shown *inside* the review modal, so tapping a kanji chip
 * on a vocabulary card answers "what is this character?" without navigating
 * away and ending the SRS session. The full kanji page stays one click away
 * (new tab, so the session survives that too).
 */
export default function KanjiPeek({
  character,
  onClose,
}: {
  character: string;
  onClose: () => void;
}) {
  const [info, setInfo] = useState<KanjiInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const kk = useKnownKanji();

  useEffect(() => {
    let cancelled = false;
    setInfo(null);
    setFailed(false);
    fetch(`/d-api/v1/kanji/${encodeURIComponent(character)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => !cancelled && setInfo(data))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [character]);

  const reading = (type: string) =>
    (info?.readings ?? []).filter((r) => r.type === type).map((r) => r.value).join("、");
  const on = reading("ja_on");
  const kun = reading("ja_kun");

  // the kanji flashcards' stage
  const stage = kanjiStage(kk, character);
  const status = kk?.known.has(character)
    ? (stage >= 5 ? stageName(stage) : "Known")
    : kk?.learning.has(character)
      ? (stage >= 1 ? "Apprentice" : "Learning")
      : null;

  const stats: [string, string][] = [
    ["Strokes", String(info?.stroke_count ?? "")],
    ["Grade", String(info?.grade ?? "")],
    ["JLPT", info?.jlpt_level ? `N${info.jlpt_level}` : ""],
    ["Frequency", String(info?.frequency ?? "")],
  ];
  const tints = [
    "bg-blue-50 dark:bg-[#5e81ac]/30",
    "bg-green-50 dark:bg-[#a3be8c]/30",
    "bg-purple-50 dark:bg-[#b48ead]/30",
    "bg-yellow-50 dark:bg-[#ebcb8b]/30",
  ];

  return (
    <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl dark:border-[#4c566a] dark:bg-[#3b4252]">
      <div className="flex items-start justify-between border-b border-gray-200 px-4 py-3 dark:border-[#4c566a]">
        <div className="flex items-center gap-3">
          <span className="font-jp text-4xl font-bold leading-none text-gray-900 dark:text-[#eceff4]" lang="ja">
            {character}
          </span>
          {status && (
            <span
              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-medium ${
                kk?.known.has(character)
                  ? "bg-green-50 text-green-700 dark:bg-[#a3be8c]/30 dark:text-[#a3be8c]"
                  : "bg-yellow-50 text-yellow-800 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]"
              }`}
              title="Your status portal-wide - flashcards and drawing practice"
            >
              {status}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:bg-[#4c566a] dark:hover:text-[#88c0d0]"
          aria-label="Close kanji details"
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-3 px-4 py-4">
        {failed ? (
          <p className="text-sm italic text-gray-500 dark:text-[#81a1c1]">
            No dictionary entry for this character.
          </p>
        ) : !info ? (
          <p className="text-sm text-blue-500 dark:text-[#88c0d0]">Loading…</p>
        ) : (
          <>
            {info.meanings && info.meanings.length > 0 && (
              <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
                {info.meanings.slice(0, 6).join(", ")}
              </p>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {on && (
                <div className="rounded-md bg-orange-50 p-2 dark:bg-[#d08770]/30">
                  <div className="text-xs font-semibold text-orange-700 dark:text-[#d08770]">On&apos;yomi</div>
                  <div className="font-jp text-sm text-gray-700 dark:text-[#d8dee9]" lang="ja">{on}</div>
                </div>
              )}
              {kun && (
                <div className="rounded-md bg-green-50 p-2 dark:bg-[#a3be8c]/30">
                  <div className="text-xs font-semibold text-green-700 dark:text-[#a3be8c]">Kun&apos;yomi</div>
                  <div className="font-jp text-sm text-gray-700 dark:text-[#d8dee9]" lang="ja">{kun}</div>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {stats
                .filter(([, value]) => value)
                .map(([label, value], i) => (
                  <div key={label} className={`rounded p-2 ${tints[i % tints.length]}`}>
                    <span className="font-semibold text-gray-900 dark:text-[#eceff4]">{label}:</span>{" "}
                    <span className="dark:text-[#d8dee9]">{value}</span>
                  </div>
                ))}
            </div>
            <div className="flex items-center justify-center">
              <StrokeOrder character={character} size={110} />
            </div>
          </>
        )}

        {/* New tab: even the deep dive must not end the review session. */}
        <a
          href={`/kanji/${encodeURIComponent(character)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-center text-sm text-indigo-600 transition-colors hover:text-indigo-800 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]"
        >
          Full kanji page →
        </a>
      </div>
    </div>
  );
}
