"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { lockPageScroll } from "@/lib/scrollLock";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { useDossier } from "@/components/knowledge/DossierProvider";
import WordStateDot from "@/components/knowledge/WordStateDot";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { grammarLessonHref } from "@/components-parser/LineGrammar";
import { addGapWords } from "@/components/coverage/addGapWords";
import { recordCoveragePlan } from "@/features/coverage/itemCoverage";
import { useToast } from "@/components/ui/ToastProvider";
import {
  ArrowTopRightOnSquareIcon, BookOpenIcon, CheckCircleIcon,
  ChevronRightIcon, ClipboardDocumentIcon, FilmIcon,
  MagnifyingGlassIcon, PlusIcon, SparklesIcon, XMarkIcon,
} from "@heroicons/react/24/outline";

type WordGap = { word: string; count: number; gainPct: number; warming: boolean };
type GrammarGap = { title: string; level: string; count: number; explanation: string };
type Item = {
  id: string;
  title: string;
  year?: number;
  kind: "movie" | "episode";
  episode?: string;
  audioLanguage: "ja" | "other" | "unknown";
  watchUrl?: string;
  posterUrl?: string;
  backdropUrl?: string;
  overview?: string;
  runtimeMinutes?: number;
  genres?: string[];
  metadataSource?: string;
  metadataUrl?: string;
  subtitleLines: number;
  grammarStatus: string;
  coveragePct: number;
  warmingPct: number;
  unknownWords: number;
  targetPct: number;
  wordsToTarget: WordGap[];
  targetReachableWith100: boolean;
  grammarGaps: GrammarGap[];
};

type FormatFilter = "all" | "movie" | "episode";
type SortOrder = "fit" | "easiest" | "hardest";

function fitLabel(pct: number) {
  if (pct >= 90) return "Ready to watch";
  if (pct >= 75) return "Within reach";
  return "A future goal";
}

function fitColor(pct: number) {
  if (pct >= 90) return "text-emerald-700 dark:text-emerald-300";
  if (pct >= 75) return "text-indigo-700 dark:text-[#a8c5e3]";
  return "text-amber-700 dark:text-amber-300";
}

function Poster({ src, title, className = "" }: { src?: string; title: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <div className={`relative aspect-[2/3] shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-[#dce6ee] via-[#e9e6f1] to-[#f6e7de] ring-1 ring-slate-900/5 dark:from-[#4c566a] dark:via-[#434c5e] dark:to-[#3b4252] ${className}`}>
      {src && !failed ? (
        /* Exact media artwork can come from TMDB, AniList, or an operator supplied URL. */
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={`${title} poster`} width={500} height={750} loading="lazy" decoding="async" onError={() => setFailed(true)} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-2 text-center text-slate-500 dark:text-[#d8dee9]">
          <FilmIcon className="h-8 w-8 opacity-60" aria-hidden="true" />
          <span className="line-clamp-3 text-xs font-medium leading-4">{title}</span>
        </div>
      )}
    </div>
  );
}

function TitleCard({ item, onOpen }: { item: Item; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="group flex min-h-[204px] w-full gap-4 rounded-2xl border border-slate-200/90 bg-white p-3 text-left shadow-sm transition-colors hover:border-indigo-300 hover:bg-[#fdfdff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-[#4c566a] dark:bg-[#3b4252] dark:hover:border-[#88c0d0] sm:p-4">
      <Poster src={item.posterUrl} title={item.title} className="w-[112px] sm:w-[124px]" />
      <div className="flex min-w-0 flex-1 flex-col py-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-[#aebcca]">{item.kind === "movie" ? "Film" : "Episode"}{item.year ? `  ·  ${item.year}` : ""}</p>
            <h2 className="mt-1 line-clamp-2 text-base font-semibold leading-snug text-slate-900 dark:text-[#eceff4] sm:text-lg">{item.title}</h2>
          </div>
          <ChevronRightIcon className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </div>
        {item.episode && <p className="mt-1 truncate text-xs text-slate-500 dark:text-[#aebcca]">{item.episode}</p>}
        <p className="mt-2 line-clamp-2 min-h-8 text-xs leading-4 text-slate-600 dark:text-[#d8dee9]">
          {item.overview || (item.audioLanguage === "ja" ? "Japanese audio with Japanese subtitle analysis." : "Japanese subtitle reading practice.")}
        </p>
        <div className="mt-auto pt-3">
          <div className="flex items-end justify-between gap-2">
            <div><span className={`text-2xl font-semibold tabular-nums ${fitColor(item.coveragePct)}`}>{item.coveragePct}%</span><span className="ml-1.5 text-xs text-slate-500 dark:text-[#aebcca]">vocabulary known</span></div>
            <span className={`hidden text-xs font-medium sm:inline ${fitColor(item.coveragePct)}`}>{fitLabel(item.coveragePct)}</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-[#2e3440]"><div className="h-full rounded-full bg-indigo-400 dark:bg-[#88c0d0]" style={{ width: `${Math.max(0, Math.min(100, item.coveragePct))}%` }} /></div>
          <p className="mt-2 text-xs text-slate-500 dark:text-[#aebcca]">{item.audioLanguage === "ja" ? "Japanese audio" : item.audioLanguage === "other" ? "Japanese subtitles" : "Audio unverified"} · {item.unknownWords.toLocaleString()} useful words to explore</p>
        </div>
      </div>
    </button>
  );
}

/** The words a learner can still add: not already learning or known. */
function untrackedWords(words: readonly string[], tierOf: (word: string) => string | undefined): string[] {
  return words.filter((word) => {
    const tier = tierOf(word);
    return tier !== "learning" && tier !== "known";
  });
}

/** The muted tag after a word: tracked words say so instead of reading as new. */
const TRACKED_TAG: Record<string, string> = { learning: "in reviews", known: "known" };

function DetailPanel({ item, idToken, onClose }: { item: Item; idToken: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(0);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const { open: openDossier } = useDossier();
  const { showToast } = useToast();
  const gapWords = useMemo(() => item.wordsToTarget.map((gap) => gap.word), [item.wordsToTarget]);
  const wordStates = useLexemeStates(gapWords, "ja", { flags: true });
  const tierOf = (word: string) => wordStates.get(word)?.tier;
  // Until the states are in, nothing counts as new (no number that changes).
  const newWords = wordStates.ready ? untrackedWords(gapWords, tierOf) : [];
  useEffect(() => {
    const unlock = lockPageScroll();
    closeButtonRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { unlock(); window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  /** Add the untracked words to reviews (coverage_gap deck, s_tag = item id)
   *  and remember the plan, so the learner hears when the film opens up.
   *  addGapWords ends in notifyWordStatusWritten: the dots update in place. */
  async function addNewWords() {
    const words = newWords;
    if (!words.length || adding) return;
    setAdding(true);
    try {
      const res = await addGapWords(words, { lang: "ja", itemId: item.id, itemTitle: item.title, idToken });
      if (res.login) {
        showToast({ type: "info", message: "Not ready yet", description: "Please try again in a moment." });
        return;
      }
      if (res.added.length) {
        setAdded((n) => n + res.added.length);
        const addedSet = new Set(res.added);
        const gain = item.wordsToTarget.filter((gap) => addedSet.has(gap.word)).reduce((sum, gap) => sum + gap.gainPct, 0);
        void recordCoveragePlan(idToken, {
          contentType: "subtitle",
          contentId: `sublib:${item.id}`,
          label: item.title,
          words: res.added,
          pctAtPlan: item.coveragePct,
          projectedPct: Math.min(100, Math.round((item.coveragePct + gain) * 10) / 10),
          lang: "ja",
        });
      }
      showToast(res.added.length
        ? { type: "success", message: `${res.added.length} word${res.added.length === 1 ? "" : "s"} added to your reviews`, description: `Learn them and ${item.title} gets easier to follow.` }
        : { type: "error", message: "Could not add the words", description: "Please try again." });
    } finally {
      setAdding(false);
    }
  }

  async function copyWords() {
    try {
      await navigator.clipboard.writeText(item.wordsToTarget.map((word) => word.word).join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { setCopied(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#17212f]/60 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="film-title" className="h-full w-full max-w-2xl overflow-y-auto bg-[#f8f9fc] shadow-2xl dark:bg-[#2e3440]">
        <div className="relative h-48 overflow-hidden bg-gradient-to-br from-[#d7e3ee] via-[#e5e0f0] to-[#f5e6de] dark:from-[#4c566a] dark:to-[#3b4252] sm:h-56">
          {item.backdropUrl && !backdropFailed && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.backdropUrl} alt="" width={780} height={439} onError={() => setBackdropFailed(true)} className="absolute inset-0 h-full w-full object-cover" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900/70 via-slate-900/10 to-transparent" />
          <button ref={closeButtonRef} type="button" onClick={onClose} aria-label="Close title details" className="absolute right-5 top-5 rounded-full bg-white/90 p-2 text-slate-800 shadow-sm hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"><XMarkIcon className="h-5 w-5" /></button>
        </div>
        <div className="relative px-5 pb-12 dark:text-[#eceff4] sm:px-8">
          <div className="-mt-20 flex items-end gap-5 sm:-mt-24">
            <Poster src={item.posterUrl} title={item.title} className="w-28 shadow-lg sm:w-36" />
            <div className="min-w-0 pb-2"><p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-indigo-600 dark:text-[#88c0d0]">{item.kind === "movie" ? "Film" : "Episode"} readiness</p><h2 id="film-title" className="mt-1 text-2xl font-semibold leading-tight sm:text-3xl">{item.title}</h2><p className="mt-2 text-sm text-slate-500 dark:text-[#aebcca]">{[item.year, item.runtimeMinutes ? `${item.runtimeMinutes} min` : null, item.episode].filter(Boolean).join(" · ")}</p></div>
          </div>
          {!!item.genres?.length && <div className="mt-5 flex flex-wrap gap-2">{item.genres.map((genre) => <span key={genre} className="rounded-full bg-white px-2.5 py-1 text-xs text-slate-600 ring-1 ring-slate-200 dark:bg-[#3b4252] dark:text-[#d8dee9] dark:ring-[#4c566a]">{genre}</span>)}</div>}
          {item.overview && <p className="mt-5 text-sm leading-6 text-slate-600 dark:text-[#d8dee9]">{item.overview}</p>}

          <div className="mt-7 rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm dark:border-[#4c566a] dark:bg-[#3b4252]">
            <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#aebcca]">Your content vocabulary coverage</p><p className={`mt-1 text-4xl font-semibold tabular-nums ${fitColor(item.coveragePct)}`}>{item.coveragePct}%</p></div><span className={`rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold dark:bg-[#5e81ac]/30 ${fitColor(item.coveragePct)}`}>{fitLabel(item.coveragePct)}</span></div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-[#2e3440]"><div className="h-full rounded-full bg-indigo-400 dark:bg-[#88c0d0]" style={{ width: `${Math.max(0, Math.min(100, item.coveragePct))}%` }} /></div>
            <p className="mt-3 text-xs leading-5 text-slate-500 dark:text-[#aebcca]">{item.warmingPct > 0 ? `${item.warmingPct}% more uses words you have seen. ` : ""}Measured from content words across {item.subtitleLines.toLocaleString()} Japanese subtitle lines. Particles, helper verbs and identified character names are excluded. Listening can be harder than reading.</p>
          </div>

          <section className="mt-9" aria-labelledby="words-heading">
            <div className="flex items-start gap-2"><SparklesIcon className="mt-0.5 h-5 w-5 text-indigo-500" aria-hidden="true" /><div><h3 id="words-heading" className="text-lg font-semibold">Useful words to learn</h3><p className="mt-1 text-sm text-slate-500 dark:text-[#aebcca]">Frequent content words you have not learned yet, ordered by their effect on vocabulary coverage.</p></div></div>
            {item.coveragePct >= item.targetPct ? (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-200"><CheckCircleIcon className="h-5 w-5" /> Your known words already reach the {item.targetPct}% target.</p>
            ) : (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-[#4c566a] dark:bg-[#3b4252]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><p className="font-semibold">{item.targetReachableWith100 ? `${item.wordsToTarget.length} useful words to reach about ${item.targetPct}%` : "Your top 100 useful words"}</p><p className="mt-0.5 text-xs text-slate-500 dark:text-[#aebcca]">Ordered by how often each appears</p></div>
                  <div className="flex items-center gap-2">
                    {!wordStates.ready ? null : newWords.length > 0 ? (
                      <button type="button" onClick={addNewWords} disabled={adding} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${adding ? "cursor-not-allowed bg-gray-100 text-gray-400 dark:bg-[#434c5e] dark:text-[#81a1c1]" : "bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1]"}`}>
                        <PlusIcon className="h-4 w-4" />{adding ? "Adding…" : `Add the ${newWords.length} new word${newWords.length === 1 ? "" : "s"} to reviews`}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#81a1c1]"><CheckCircleIcon className="h-4 w-4" />{added > 0 ? `${added} added to your reviews` : "All in your reviews"}</span>
                    )}
                    <button type="button" onClick={copyWords} aria-label={copied ? "Copied" : "Copy list"} title={copied ? "Copied" : "Copy list"} className="rounded-lg border border-slate-200 p-2 text-slate-400 transition-colors hover:bg-slate-50 hover:text-slate-600 dark:border-[#4c566a] dark:text-[#81a1c1] dark:hover:bg-[#434c5e] dark:hover:text-[#88c0d0]">{copied ? <CheckCircleIcon className="h-4 w-4" /> : <ClipboardDocumentIcon className="h-4 w-4" />}</button>
                  </div>
                </div>
                <div className="mt-4 max-h-72 overflow-y-auto rounded-lg border border-slate-100 dark:border-[#4c566a]"><table className="w-full text-sm"><thead className="sticky top-0 bg-[#f8f9fc] text-left text-xs text-slate-500 dark:bg-[#434c5e] dark:text-[#d8dee9]"><tr><th className="px-3 py-2 font-medium">Word</th><th className="px-3 py-2 font-medium">Uses</th><th className="px-3 py-2 font-medium">Coverage gain</th></tr></thead><tbody>{item.wordsToTarget.map((gap) => {
                  const state = wordStates.get(gap.word);
                  const tag = state ? TRACKED_TAG[state.tier] : undefined;
                  const seen = !tag && (gap.warming || state?.tier === "seen");
                  return (
                    <tr key={gap.word} className="border-t border-slate-100 dark:border-[#4c566a]">
                      <td className="px-3 py-2 font-medium">
                        <span className="inline-flex items-center gap-2">
                          {state ? <WordStateDot word={gap.word} lang="ja" state={state} dossier /> : <span className="inline-block h-1.5 w-1.5 shrink-0" aria-hidden="true" />}
                          <button type="button" onClick={() => openDossier(gap.word, "ja")} className={`rounded text-left transition-colors hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:hover:text-[#88c0d0] dark:focus:ring-[#88c0d0] ${tag ? "text-slate-500 dark:text-[#81a1c1]" : ""}`}>{gap.word}</button>
                          {tag && <span className="text-xs font-normal text-slate-400 dark:text-[#81a1c1]">{tag}</span>}
                          {seen && <span className="text-xs font-normal text-indigo-500 dark:text-[#88c0d0]">seen</span>}
                        </span>
                      </td>
                      <td className="px-3 py-2 tabular-nums">{gap.count}</td>
                      <td className="px-3 py-2 tabular-nums text-indigo-700 dark:text-[#88c0d0]">+{gap.gainPct}%</td>
                    </tr>
                  );
                })}</tbody></table></div>
              </div>
            )}
          </section>

          <section className="mt-9" aria-labelledby="grammar-heading">
            <div className="flex items-start gap-2"><BookOpenIcon className="mt-0.5 h-5 w-5 text-indigo-500" aria-hidden="true" /><div><h3 id="grammar-heading" className="text-lg font-semibold">Grammar to review</h3><p className="mt-1 text-sm text-slate-500 dark:text-[#aebcca]">Likely pattern matches from the subtitles, compared with your grammar deck.</p></div></div>
            {item.grammarStatus !== "estimated" ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 dark:border-[#4c566a] dark:bg-[#3b4252]">Grammar analysis is not available for this title yet.</p> : item.grammarGaps.length ? <ul className="mt-4 space-y-2">{item.grammarGaps.map((gap) => <li key={gap.title} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#4c566a] dark:bg-[#3b4252]"><div className="flex flex-wrap items-start justify-between gap-2"><span className="inline-flex items-center gap-2"><GrammarStateDot title={gap.title} lang="ja" /><Link href={grammarLessonHref(gap.title, "ja")} className="font-medium transition-colors hover:text-indigo-600 dark:hover:text-[#88c0d0]">{gap.title}</Link></span><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-[#434c5e] dark:text-[#d8dee9]">{gap.level.replace("JLPT_", "")} · ~{gap.count} matches</span></div>{gap.explanation && <p className="mt-1 text-sm leading-5 text-slate-600 dark:text-[#d8dee9]">{gap.explanation}</p>}</li>)}</ul> : <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 dark:border-[#4c566a] dark:bg-[#3b4252]">No likely gaps found in your grammar deck.</p>}
            <p className="mt-2 text-xs text-slate-500 dark:text-[#aebcca]">Pattern detection is approximate and can include false positives.</p>
          </section>

          <div className="mt-9 flex flex-wrap items-center gap-4 border-t border-slate-200 pt-6 dark:border-[#4c566a]">
            {item.watchUrl && <a href={item.watchUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">Where to watch <ArrowTopRightOnSquareIcon className="h-4 w-4" /></a>}
            {item.metadataUrl && <a href={item.metadataUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-slate-500 underline-offset-2 hover:underline dark:text-[#aebcca]">Artwork and details: {item.metadataSource}</a>}
          </div>
          <p className="mt-5 text-xs leading-5 text-slate-500 dark:text-[#aebcca]">Availability and subtitle options depend on your region and streaming account.</p>
        </div>
      </section>
    </div>
  );
}

export default function SubtitleLibraryClient() {
  const { user } = useUser();
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const [items, setItems] = useState<Item[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState<FormatFilter>("all");
  const [japaneseAudio, setJapaneseAudio] = useState(false);
  const [sort, setSort] = useState<SortOrder>("fit");
  const openerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    getTokens(setTokens).catch(() => { setError("Could not load this. Please try again."); setLoading(false); });
  }, [user]);

  useEffect(() => {
    if (!tokens.idToken) return;
    let active = true;
    setLoading(true);
    makeAuthenticatedRequest("GET", "/f-api/v1/subtitle-library", tokens.idToken)
      .then((data) => { if (active) { setItems(data.items || []); setError(""); } })
      .catch(() => { if (active) setError("The movie library could not be loaded. Please try again."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tokens.idToken]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const rows = items.filter((item) =>
      (!needle || `${item.title} ${item.year || ""} ${item.episode || ""} ${(item.genres || []).join(" ")}`.toLocaleLowerCase().includes(needle)) &&
      (format === "all" || item.kind === format) &&
      (!japaneseAudio || item.audioLanguage === "ja")
    );
    rows.sort((a, b) => sort === "easiest" ? b.coveragePct - a.coveragePct : sort === "hardest" ? a.coveragePct - b.coveragePct : Math.abs(a.coveragePct - 90) - Math.abs(b.coveragePct - 90));
    return rows;
  }, [items, query, format, japaneseAudio, sort]);
  const detail = items.find((item) => item.id === selected);
  const readyCount = items.filter((item) => item.coveragePct >= 90).length;
  const closeDetail = () => { setSelected(null); window.requestAnimationFrame(() => openerRef.current?.focus()); };

  return (
    <main className="min-h-screen bg-[#f7f8fb] text-slate-900 dark:bg-[#2e3440] dark:text-[#eceff4]">
      <div className="mx-auto max-w-7xl px-4 pb-20 pt-10 sm:px-6 lg:px-8">
        <header className="mb-8">
          <Link href="/comprehensible" className="text-sm font-medium text-indigo-600 hover:underline dark:text-[#88c0d0]">← Ready for you</Link>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-2xl"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600 dark:text-[#88c0d0]">Japanese immersion · Film & TV</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Find your next watch</h1><p className="mt-3 text-sm leading-6 text-slate-600 dark:text-[#d8dee9]">Movies and episodes matched to the vocabulary you know. See what is enjoyable now and which useful words could open up the next title.</p></div>
            <div className="flex min-w-40 items-center gap-3 rounded-2xl border border-indigo-100 bg-white px-5 py-3 shadow-sm dark:border-[#4c566a] dark:bg-[#3b4252]"><div className="rounded-lg bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-300"><CheckCircleIcon className="h-5 w-5" /></div><div><p className="text-lg font-semibold leading-5 tabular-nums">{!loading ? readyCount : "-"}</p><p className="mt-0.5 text-xs text-slate-500 dark:text-[#aebcca]">ready to watch</p></div></div>
          </div>
        </header>

        <>
            <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#4c566a] dark:bg-[#3b4252]">
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
                <label className="relative block"><MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search films, episodes or genres" aria-label="Search films, episodes or genres" className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-[#4c566a] dark:bg-[#434c5e]" /></label>
                <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#aebcca]">Sort by <select value={sort} onChange={(event) => setSort(event.target.value as SortOrder)} aria-label="Sort titles" className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4]"><option value="fit">Closest to 90%</option><option value="easiest">Easiest first</option><option value="hardest">Hardest first</option></select></label>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {(["all", "movie", "episode"] as const).map((value) => <button key={value} type="button" onClick={() => setFormat(value)} aria-pressed={format === value} className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${format === value ? "bg-indigo-100 text-indigo-800 dark:bg-[#5e81ac]/40 dark:text-[#eceff4]" : "bg-slate-50 text-slate-600 hover:bg-slate-100 dark:bg-[#434c5e] dark:text-[#d8dee9]"}`}>{value === "all" ? "All titles" : value === "movie" ? "Films" : "Episodes"}</button>)}
                <span className="mx-1 hidden h-5 w-px bg-slate-200 dark:bg-[#4c566a] sm:block" />
                <button type="button" onClick={() => setJapaneseAudio((value) => !value)} aria-pressed={japaneseAudio} className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${japaneseAudio ? "bg-indigo-100 text-indigo-800 dark:bg-[#5e81ac]/40 dark:text-[#eceff4]" : "bg-slate-50 text-slate-600 hover:bg-slate-100 dark:bg-[#434c5e] dark:text-[#d8dee9]"}`}>Japanese audio only</button>
                {(query || format !== "all" || japaneseAudio) && <button type="button" onClick={() => { setQuery(""); setFormat("all"); setJapaneseAudio(false); }} className="ml-auto inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-indigo-600 hover:underline dark:text-[#88c0d0]"><XMarkIcon className="h-3.5 w-3.5" /> Clear filters</button>}
              </div>
            </div>
            <div aria-live="polite" className="mb-4 flex min-h-6 items-center justify-between text-sm text-slate-500 dark:text-[#aebcca]"><span>{loading ? "Matching titles to your vocabulary…" : `${visible.length} ${visible.length === 1 ? "title" : "titles"}`}</span><span className="hidden sm:inline">Scores reflect content word coverage</span></div>
            <div className="min-h-[34rem]">
              {error ? <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">{error}</div> : loading ? (
                <div className="grid gap-4 lg:grid-cols-2" aria-label="Loading titles">{Array.from({ length: 4 }, (_, index) => <div key={index} className="flex h-[204px] gap-4 rounded-2xl border border-slate-200 bg-white p-3 dark:border-[#4c566a] dark:bg-[#3b4252] sm:h-[218px] sm:p-4"><div className="aspect-[2/3] h-full animate-pulse rounded-xl bg-slate-200 dark:bg-[#434c5e]" /><div className="flex-1 space-y-3 pt-2"><div className="h-3 w-1/3 animate-pulse rounded bg-slate-200 dark:bg-[#434c5e]" /><div className="h-5 w-3/4 animate-pulse rounded bg-slate-200 dark:bg-[#434c5e]" /><div className="mt-9 h-2 w-full animate-pulse rounded bg-slate-200 dark:bg-[#434c5e]" /></div></div>)}</div>
              ) : visible.length === 0 ? (
                <div className="flex min-h-[28rem] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-[#4c566a] dark:bg-[#3b4252]"><FilmIcon className="h-9 w-9 text-indigo-300" /><h2 className="mt-3 text-lg font-semibold">{items.length ? "No titles match those filters" : "Your film library is taking shape"}</h2><p className="mt-2 max-w-sm text-sm text-slate-500 dark:text-[#aebcca]">{items.length ? "Try another title or clear the filters." : "Analyzed films and episodes will appear here as they are added."}</p></div>
              ) : <div className="grid gap-4 lg:grid-cols-2">{visible.map((item) => <TitleCard key={item.id} item={item} onOpen={() => { openerRef.current = document.activeElement as HTMLButtonElement; setSelected(item.id); }} />)}</div>}
            </div>
            {items.some((item) => item.metadataSource === "TMDB") && <div className="mt-8 flex items-center gap-3 text-xs text-slate-500 dark:text-[#aebcca]">
              <a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer" aria-label="The Movie Database">
                {/* Approved TMDB logo, kept at its original colors and proportions. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/img/attribution/tmdb.svg" alt="TMDB" width={32} height={23} />
              </a>
              <div><p>This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.</p><a href="https://commons.wikimedia.org/wiki/File:Tmdb.new.logo.svg" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Logo by Travis Bell · CC BY-SA 4.0</a></div>
            </div>}
          </>
      </div>
      {detail && <DetailPanel key={detail.id} item={detail} idToken={tokens.idToken} onClose={closeDetail} />}
    </main>
  );
}
