import Link from "next/link";
import type { ReactNode } from "react";

/** A named part the meaning story is built from: 言 "speech" in 語. */
export interface StoryPart {
  c: string;
  n: string;
  /** link target when the part has its own page */
  href?: string;
}

interface Props {
  /** the meaning story */
  meaning: string;
  /** the reading story; its sound anchor "(ゴ)" is set in the accent colour */
  reading?: string;
  parts?: StoryPart[];
  className?: string;
  /** a screen-reader "Mnemonic" heading, for pages navigated by headings */
  srHeading?: boolean;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The meaning story with each part's name in the weight of a heading, so
 *  "In a speech contest your mouth fires off five answers" reads as the
 *  three pieces of 語. No lookbehind: older Safari throws on it. */
function withPartNames(story: string, parts: StoryPart[]): ReactNode[] {
  const names = [...new Set(parts.map((p) => p.n).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!names.length) return [story];
  const re = new RegExp(`(^|[^A-Za-z])(${names.map(escapeRe).join("|")})(?:s|es)?(?![A-Za-z])`, "gi");
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of story.matchAll(re)) {
    const start = (m.index ?? 0) + m[1].length;
    const end = (m.index ?? 0) + m[0].length;
    if (start > last) out.push(story.slice(last, start));
    out.push(
      <span key={start} className="font-semibold text-gray-900 dark:text-[#eceff4]">
        {story.slice(start, end)}
      </span>,
    );
    last = end;
  }
  if (last < story.length) out.push(story.slice(last));
  return out;
}

/** The sound anchor in the accent colour: "(ゴ)" in most stories, bare in
 *  one in twelve ("a cry of メイ", "- くち."). Kana only ever appears in a
 *  reading story as its anchor. */
function withSoundAnchor(story: string): ReactNode[] {
  return story.split(/(\([ァ-ヶぁ-ゖー・]+\)|[ァ-ヶぁ-ゖー・]+)/).map((part, i) =>
    i % 2 ? (
      <span key={i} lang="ja" className="font-medium text-indigo-700 dark:text-[#88c0d0]">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/**
 * The hand-written mnemonic for a kanji: the parts it is built from,
 * a story that uses their names, and a story for the reading. Shared by the
 * kanji pages and the kanji flashcards so the same story reads the same way
 * wherever a learner meets the kanji.
 */
export default function KanjiMnemonic({ meaning, reading, parts = [], className = "", srHeading = false }: Props) {
  return (
    <section aria-label="Mnemonic" className={`rounded-lg bg-indigo-50 dark:bg-[#5e81ac]/30 p-4 ${className}`}>
      {srHeading && <h2 className="sr-only">Mnemonic</h2>}
      {parts.length > 0 && (
        <p className="mb-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-gray-600 dark:text-[#d8dee9]">
          {parts.map((p, i) => (
            <span key={`${p.c}${i}`} className="inline-flex items-center gap-1.5">
              {i > 0 && (
                <span className="text-gray-400 dark:text-[#81a1c1]" aria-hidden="true">
                  +
                </span>
              )}
              {p.href ? (
                <Link
                  href={p.href}
                  lang="ja"
                  className="font-jp text-base text-gray-900 dark:text-[#eceff4] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                >
                  {p.c}
                </Link>
              ) : (
                <span lang="ja" className="font-jp text-base text-gray-900 dark:text-[#eceff4]">
                  {p.c}
                </span>
              )}
              <span>{p.n}</span>
            </span>
          ))}
        </p>
      )}
      <dl className="space-y-3 text-sm">
        <div>
          <dt className="text-xs font-semibold text-indigo-700 dark:text-[#88c0d0]">Remember the meaning</dt>
          <dd className="mt-0.5 text-gray-800 dark:text-[#eceff4]">{withPartNames(meaning, parts)}</dd>
        </div>
        {reading && (
          <div>
            <dt className="text-xs font-semibold text-indigo-700 dark:text-[#88c0d0]">Remember the reading</dt>
            <dd className="mt-0.5 text-gray-800 dark:text-[#eceff4]">{withSoundAnchor(reading)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
