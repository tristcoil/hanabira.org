"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import { SpeakerWaveIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useKnownKanji, type KnownKanji } from "@/features/coverage/useKnownKanji";
import KanjiKnownDot from "@/features/coverage/KanjiKnownDot";
import AddKanjiButton from "@/features/coverage/AddKanjiButton";
import { kanjiStatusOf } from "@/features/coverage/kanjiState";
import { kanjiJlptLevel } from "@/data/kanjiJlptLevels";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";

export type KanjiRow = {
  kanji: string;
  reading: string;
  word: string;
  wordReading: string;
  meaning: string;
};

type KanjiDetail = {
  literal: string;
  readings: { type: string; value: string }[];
  meanings: string[];
  stroke_count?: string;
  grade?: string;
  jlpt_level?: string;
  frequency?: string;
};

/**
 * Interactive kanji lesson table: every kanji opens a detail modal with
 * kanjidic data and the KanjiVG stroke-order diagram (both from d-api);
 * example words play our vocabulary audio.
 */
/** "12 of 38 kanji known · 5 learning"; null before the plane loads. */
export function kanjiLessonCaption(chars: readonly string[], kk: KnownKanji | null): string | null {
  if (!kk) return null;
  const unique = Array.from(new Set(chars.filter(Boolean)));
  if (unique.length === 0) return null;
  let known = 0;
  let learning = 0;
  for (const c of unique) {
    const st = kanjiStatusOf(kk, c);
    if (st === "known") known += 1;
    else if (st === "learning") learning += 1;
  }
  return `${known} of ${unique.length} kanji known${learning ? ` · ${learning} learning` : ""}`;
}

export default function KanjiLessonTable({ rows }: { rows: KanjiRow[] }) {
  const [selected, setSelected] = useState<KanjiRow | null>(null);
  // Portal-wide kanji knowledge: a corner dot per kanji and one caption.
  const knownKanji = useKnownKanji();
  const { user } = useUser();
  // Example words' states (signed in): one batched read for the table.
  const exampleWords = useMemo(() => rows.map((r) => r.word), [user, rows]);
  const wordStates = useLexemeStates(exampleWords, "ja", { flags: true });
  const caption = kanjiLessonCaption(
    rows.map((r) => r.kanji.charAt(0)),
    knownKanji
  );

  const playWordAudio = (word: string) => {
    new Audio(
      `/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`
    ).play().catch(() => {
      /* no audio clip for this word */
    });
  };

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-200 dark:border-[#4c566a] text-left">
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-[#81a1c1]">
                Kanji
              </th>
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-[#81a1c1]">
                Reading
              </th>
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-[#81a1c1]">
                Example
              </th>
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-[#81a1c1] hidden sm:table-cell">
                Reading
              </th>
              <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-[#81a1c1]">
                Meaning
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-[#4c566a]">
            {rows.map((row) => {
              return (
              <tr
                key={`${row.kanji}-${row.word}`}
                className="transition-colors hover:bg-gray-50 dark:hover:bg-[#434c5e]"
              >
                <td className="px-4 py-2.5">
                  <button
                    onClick={() => setSelected(row)}
                    className="relative text-2xl text-gray-900 dark:text-[#eceff4] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                    aria-label={`Kanji details for ${row.kanji}`}
                  >
                    {row.kanji}
                    <KanjiKnownDot char={row.kanji.charAt(0)} kk={knownKanji} className="top-0.5 -right-1.5" />
                  </button>
                </td>
                <td className="px-4 py-2.5 text-gray-500 dark:text-[#81a1c1]">
                  {row.reading}
                </td>
                <td className="px-4 py-2.5">
                  <span className="inline-flex items-center gap-2">
                  <WordStateDot word={row.word} lang="ja" state={wordStates.get(row.word)} dossier />
                  <button
                    onClick={() => playWordAudio(row.word)}
                    className="inline-flex items-center gap-1.5 text-gray-900 dark:text-[#eceff4] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                    aria-label={`Play audio for ${row.word}`}
                  >
                    <span lang="ja">{row.word}</span>
                    <SpeakerWaveIcon className="w-3.5 h-3.5 text-gray-400 dark:text-[#81a1c1]" />
                  </button>
                  </span>
                </td>
                <td className="px-4 py-2.5 text-gray-500 dark:text-[#81a1c1] hidden sm:table-cell">
                  {row.wordReading}
                </td>
                <td className="px-4 py-2.5 text-gray-700 dark:text-[#d8dee9]">
                  {row.meaning}
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* below the table, so the line arriving never pushes the rows */}
      {caption && (
        <p className="px-4 py-2.5 border-t border-gray-100 dark:border-[#4c566a] text-xs text-gray-500 dark:text-[#81a1c1]">
          {caption}
        </p>
      )}

      {selected && (
        <KanjiModal row={selected} kk={knownKanji} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

function KanjiModal({ row, kk, onClose }: { row: KanjiRow; kk: KnownKanji | null; onClose: () => void }) {
  const [detail, setDetail] = useState<KanjiDetail | null>(null);
  const [svg, setSvg] = useState<string>("");
  const [loading, setLoading] = useState(true);

  // The table lists whole example words for some rows (e.g. 若い); kanjidic
  // and KanjiVG want the single leading character.
  const char = row.kanji.charAt(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetch(`/d-api/v1/kanji/${encodeURIComponent(char)}`)
        .then((r) => r.ok ? r.json() : null)
        .catch(() => null),
      fetch(`/d-api/v1/kvg/${encodeURIComponent(char)}`)
        .then((r) => r.ok ? r.text() : "")
        .catch(() => ""),
    ]).then(([d, s]) => {
      if (cancelled) return;
      setDetail(d);
      const start = s.indexOf("<svg");
      setSvg(start >= 0 ? s.slice(start) : "");
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [char]);

  const onyomi =
    detail?.readings.filter((r) => r.type === "ja_on").map((r) => r.value) ??
    [];
  const kunyomi =
    detail?.readings.filter((r) => r.type === "ja_kun").map((r) => r.value) ??
    [];

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Kanji ${char}`}
    >
      <div
        className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative bg-white dark:bg-[#3b4252] rounded-lg shadow-xl dark:border dark:border-[#4c566a] w-full sm:max-w-2xl overflow-hidden">
          <div className="px-4 py-4 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
            <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
              <span className="text-2xl" lang="ja">
                {char}
              </span>
              {detail?.meanings?.length ? detail.meanings[0] : row.meaning}
              {loading && (
                <span className="text-sm text-blue-500 dark:text-[#88c0d0]">
                  Loading…
                </span>
              )}
            </h3>
            <button
              onClick={onClose}
              aria-label="Close"
              className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>

          <div className="px-4 py-5 sm:p-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
            {/* Stroke order - KanjiVG strokes are black, keep a light panel in both modes */}
            <div className="flex flex-col items-center justify-center bg-gray-50 dark:bg-[#eceff4] rounded-lg p-4">
              {svg ? (
                <div
                  className="w-32 h-32 [&_svg]:w-full [&_svg]:h-full"
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
              ) : (
                <span className="text-8xl font-bold text-gray-900" lang="ja">
                  {char}
                </span>
              )}
              <p className="mt-2 text-xs text-gray-500">Stroke order</p>
            </div>

            <div className="sm:col-span-2 space-y-4">
              {detail?.meanings && detail.meanings.length > 0 && (
                <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
                  {detail.meanings.join(", ")}
                </p>
              )}

              {onyomi.length > 0 && (
                <div className="rounded-md p-3 bg-orange-50 dark:bg-[#d08770]/30">
                  <p className="text-sm font-semibold text-orange-700 dark:text-[#d08770] mb-1">
                    On&apos;yomi
                  </p>
                  <p className="text-sm text-gray-700 dark:text-[#d8dee9]" lang="ja">
                    {onyomi.join("、")}
                  </p>
                </div>
              )}
              {kunyomi.length > 0 && (
                <div className="rounded-md p-3 bg-green-50 dark:bg-[#a3be8c]/30">
                  <p className="text-sm font-semibold text-green-700 dark:text-[#a3be8c] mb-1">
                    Kun&apos;yomi
                  </p>
                  <p className="text-sm text-gray-700 dark:text-[#d8dee9]" lang="ja">
                    {kunyomi.join("、")}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                {detail?.stroke_count && (
                  <div className="bg-blue-50 dark:bg-[#5e81ac]/30 p-2 rounded">
                    <span className="font-semibold dark:text-[#eceff4]">
                      Strokes:
                    </span>{" "}
                    <span className="dark:text-[#d8dee9]">
                      {detail.stroke_count}
                    </span>
                  </div>
                )}
                {detail?.jlpt_level && (
                  <div className="bg-green-50 dark:bg-[#a3be8c]/30 p-2 rounded">
                    <span className="font-semibold dark:text-[#eceff4]">
                      JLPT:
                    </span>{" "}
                    <span className="dark:text-[#d8dee9]">
                      N{detail.jlpt_level}
                    </span>
                  </div>
                )}
                {detail?.grade && (
                  <div className="bg-purple-50 dark:bg-[#b48ead]/30 p-2 rounded">
                    <span className="font-semibold dark:text-[#eceff4]">
                      Grade:
                    </span>{" "}
                    <span className="dark:text-[#d8dee9]">{detail.grade}</span>
                  </div>
                )}
                {detail?.frequency && (
                  <div className="bg-yellow-50 dark:bg-[#ebcb8b]/30 p-2 rounded">
                    <span className="font-semibold dark:text-[#eceff4]">
                      Frequency:
                    </span>{" "}
                    <span className="dark:text-[#d8dee9]">
                      #{detail.frequency}
                    </span>
                  </div>
                )}
              </div>

              <div className="text-sm text-gray-500 dark:text-[#81a1c1]">
                Example:{" "}
                <span className="text-gray-900 dark:text-[#eceff4]" lang="ja">
                  {row.word}
                </span>{" "}
                {row.wordReading} - {row.meaning}
              </div>
            </div>
          </div>

          {/* Footer: the kanji's own page, and its place in the learner's flashcards */}
          {(kanjiJlptLevel(char) !== null || kk) && (
            <div className="bg-gray-50 dark:bg-[#2e3440] px-4 py-3 sm:px-6 flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
              {kk && <AddKanjiButton character={char} status={kanjiStatusOf(kk, char)} variant="link" />}
              {kanjiJlptLevel(char) !== null && (
                <Link
                  href={`/kanji/${encodeURIComponent(char)}`}
                  className="text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                >
                  Open <span lang="ja">{char}</span> page →
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
