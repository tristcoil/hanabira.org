"use client";

/**
 * The library by difficulty, for visitors without an account
 * (docs/WATCH_READINESS.md).
 *
 * Signed in, /comprehensible ranks everything by personal coverage. Signed
 * out it used to be a sign-in wall. This shows the same library easiest
 * first, by the account-free score from modules/media_difficulty.py ("the
 * ~3,400 most common words cover 95% of this"), so the page answers "what can
 * someone at my level watch?" for everyone - and the personal number is the
 * reason to sign in.
 *
 * Bonsai: the sign-in card and the easiest shelf carry the page; harder bands
 * wait collapsed.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDownIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import {
  approxWords,
  BAND_LABEL,
  BAND_ORDER,
  BAND_TINT,
  type DifficultyBand,
} from "@/features/readiness/difficulty";

export interface DifficultyCatalogEntry {
  title: string;
  channel?: string;
  category?: string;
}

interface LibraryItem {
  type: "video" | "reading";
  id: string;
  title?: string;
  level?: string;
  wordsFor95: number | null;
  band: DifficultyBand;
}

const BAND_BLURB: Record<DifficultyBand, string> = {
  beginner: "Built from the words you meet first",
  elementary: "Everyday words, a little faster",
  intermediate: "Natural speech with a wider vocabulary",
  upper_intermediate: "Real conversations, real range",
  advanced: "Specialised or literary vocabulary",
};

function hrefFor(item: LibraryItem, parserLang: string): string {
  return item.type === "video"
    ? `/text-parser?type=youtube&url=https://www.youtube.com/watch?v=${item.id}&lang=${parserLang}`
    : `/japanese/reading/${item.id}`;
}

function Card({ item, meta, parserLang }: { item: LibraryItem; meta?: DifficultyCatalogEntry; parserLang: string }) {
  const title = meta?.title || item.title || "Untitled";
  const subtitle = item.type === "video" ? meta?.channel || meta?.category || "" : item.level || "Story";
  const href = hrefFor(item, parserLang);
  return (
    <div className="rounded-xl shadow-lg overflow-hidden transition-all hover:shadow-xl hover:-translate-y-1 bg-white dark:bg-[#3b4252] dark:border dark:border-[#4c566a]">
      <Link href={href} className="block">
        <div className="aspect-video w-full overflow-hidden relative group cursor-pointer">
          {item.type === "video" ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={`https://img.youtube.com/vi/${item.id}/hqdefault.jpg`}
              alt={title}
              loading="lazy"
              className="w-full h-full object-cover saturate-[.85] dark:brightness-[.8] opacity-90 transition-all group-hover:opacity-100 group-hover:saturate-100 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gray-50 dark:bg-[#2e3440]">
              <span lang="ja" className="text-5xl font-bold text-gray-300 dark:text-[#4c566a] transition-colors group-hover:text-gray-400 dark:group-hover:text-[#81a1c1]">
                文
              </span>
            </div>
          )}
          <div className={`absolute top-2 right-2 px-2 py-1 rounded-md text-xs font-medium tabular-nums ${BAND_TINT[item.band]}`}>
            {approxWords(item.wordsFor95)} words
          </div>
        </div>
      </Link>
      <div className="p-4">
        <Link href={href}>
          <h3 className="text-base font-semibold mb-1 line-clamp-2 text-gray-900 dark:text-[#eceff4] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors">
            {title}
          </h3>
        </Link>
        {subtitle && <p className="text-xs text-gray-500 dark:text-[#81a1c1] line-clamp-1">{subtitle}</p>}
      </div>
    </div>
  );
}

function BandShelf({
  band,
  items,
  catalog,
  parserLang,
  defaultOpen,
}: {
  band: DifficultyBand;
  items: LibraryItem[];
  catalog: Map<string, DifficultyCatalogEntry>;
  parserLang: string;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="mb-8">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex justify-between items-center p-4 rounded-lg transition-all bg-gray-100 hover:bg-gray-200 dark:bg-[#3b4252] dark:hover:bg-[#434c5e] dark:border dark:border-[#4c566a] mb-4"
      >
        <div className="text-left">
          <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">
            {BAND_LABEL[band]}
            <span className="ml-2 text-sm font-normal text-gray-500 dark:text-[#81a1c1]">{items.length}</span>
          </h2>
          <p className="text-sm text-gray-600 dark:text-[#d8dee9]">{BAND_BLURB[band]}</p>
        </div>
        {open ? (
          <ChevronDownIcon className="w-5 h-5 text-gray-400 dark:text-[#81a1c1]" />
        ) : (
          <ChevronRightIcon className="w-5 h-5 text-gray-400 dark:text-[#81a1c1]" />
        )}
      </button>
      {open && (
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {items.map((item) => (
            <Card
              key={`${item.type}:${item.id}`}
              item={item}
              meta={item.type === "video" ? catalog.get(item.id) : undefined}
              parserLang={parserLang}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default function LibraryByDifficulty({
  lang,
  catalog,
  parserLang,
}: {
  /** f-api spelling of the library language. */
  lang: "jp";
  catalog: Map<string, DifficultyCatalogEntry>;
  parserLang: string;
}) {
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [notReady, setNotReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setNotReady(false);
    fetch(`/f-api/v1/library-difficulty?lang=${lang}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: Array.from(catalog.keys()) }),
    })
      .then((res) => res.ok ? res.json() : null)
      .then((json) => {
        if (cancelled) return;
        if (!json?.ready) {
          setNotReady(true);
          setItems([]);
          return;
        }
        // Only what the page can name: catalogue videos, and readings.
        setItems((json.items as LibraryItem[]).filter((i) => i.type !== "video" || catalog.has(i.id)));
      })
      .catch(() => {
        if (!cancelled) {
          setNotReady(true);
          setItems([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [lang, catalog]);

  const byBand = BAND_ORDER.map((band) => ({ band, items: (items ?? []).filter((i) => i.band === band) })).filter(
    (s) => s.items.length > 0
  );

  if (items !== null && byBand.length === 0) return null;

  return (
    <>

      {items === null && (
        <p className="text-sm text-blue-500 dark:text-[#88c0d0]">Loading the library…</p>
      )}

      {items !== null && byBand.length === 0 && (
        <p className="text-gray-500 dark:text-[#81a1c1] italic">
          {notReady
            ? "The library is still being measured - check back soon, or "
            : "Nothing measured in this language yet - "}
          <Link href="/podcasts" className="not-italic text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
            browse the library
          </Link>
          .
        </p>
      )}

      {byBand.map(({ band, items: bandItems }, i) => (
        <BandShelf
          key={band}
          band={band}
          items={bandItems}
          catalog={catalog}
          parserLang={parserLang}
          defaultOpen={i === 0}
        />
      ))}
    </>
  );
}
