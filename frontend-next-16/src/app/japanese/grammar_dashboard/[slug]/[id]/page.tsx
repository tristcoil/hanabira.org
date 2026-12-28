"use client";

import { useEffect, useMemo, useState, use } from "react";
import {
  ArrowDownTrayIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  ArrowTopRightOnSquareIcon,
  ChevronDownIcon,
  MagnifyingGlassIcon,
  SpeakerWaveIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import axios from "axios";

import ContentBreadcrumb from "@/components/content/ContentBreadcrumb";
import LessonPager from "@/components/content/LessonPager";
import SeriesHeader from "@/components/content/SeriesHeader";
import SeriesNotFound from "@/components/content/SeriesNotFound";
import StudyLessonActions from "@/components/content/StudyLessonActions";
import { findLesson, grammarSeriesByParam } from "@/data/courseCatalog";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import type { GrammarPointStatus } from "@/features/knowledge/grammarStatus";
import {
  deckCaptionLead,
  deckCountsOf,
  duePart,
  isCarded,
  knownPart,
  JA_GRAMMAR_REVIEW_HREF,
} from "@/features/grammarpoint/grammarCaption";

import "./GrammarCard.css";

type GrammarCardProps = {
  _id: any;
  title: string;
  short_explanation: string;
  long_explanation: string;
  formation: string;
  p_tag: string;
  s_tag: any;
  examples: {
    jp: string;
    romaji: string;
    en: string;
    grammar_audio: string;
  }[];
};

type DisplayOptions = {
  showFurigana: boolean;
  showRomaji: boolean;
  furiganaMap: Record<string, string>;
};

// Same slug as the grammar lists and the sitemap ("/" becomes "-"), or
// titles like 〜たり/〜たりする link to a dead URL.
const grammarPointHref = (title: string) => `/japanese/grammarpoint/${encodeURIComponent(title.replace(/\//g, "-"))}`;

// Printable PDF grammar book per JLPT level (in /public/downloads/pdf/).
const GRAMMAR_PDFS: Record<string, { label: string; count: number; file: string }> = {
  JLPT_N5: { label: "N5", count: 136, file: "hanabira_jlpt_n5_grammar.pdf" },
  JLPT_N4: { label: "N4", count: 124, file: "hanabira_jlpt_n4_grammar.pdf" },
  JLPT_N3: { label: "N3", count: 132, file: "hanabira_jlpt_n3_grammar.pdf" },
  JLPT_N2: { label: "N2", count: 191, file: "hanabira_jlpt_n2_grammar.pdf" },
  JLPT_N1: { label: "N1", count: 245, file: "hanabira_jlpt_n1_grammar.pdf" },
};

const GrammarDashboard = (
  props: {
    params: Promise<{ slug: string; id: string }>;
  }
) => {
  const params = use(props.params);
  const p_dashboardId = params.slug;
  const s_dashboardId = params.id;

  const series = grammarSeriesByParam(p_dashboardId);
  const found = series ? findLesson(series, s_dashboardId) : undefined;

  const [grammarCardData, setGrammarCardData] = useState<GrammarCardProps[]>(
    []
  );
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    async function fetchData() {
      // Client-side fetch: always relative - the Next rewrite
      // routes /e-api. The old REACT_APP_HOST_IP branch built
      // http://express-db/... (no :8000), unreachable from a browser.
      const apiUrl = `/e-api/v1/grammars?p_tag=${p_dashboardId}&s_tag=${s_dashboardId}`;

      try {
        const response = await axios.get<{ grammars: GrammarCardProps[] }>(apiUrl);
        setGrammarCardData(response.data.grammars || []);
        setError(null);
      } catch (err) {
        setError(err as Error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [p_dashboardId, s_dashboardId]);

  const [showFurigana, setShowFurigana] = useState(true);
  const [showRomaji, setShowRomaji] = useState(false);
  const [furiganaMap, setFuriganaMap] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState("");
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  // The learner's grammar deck: one request for the page (none signed out).
  const grammar = useGrammarStatus("ja");
  const lessonTitles = useMemo(() => grammarCardData.map((g) => g.title), [grammarCardData]);
  const deck = useMemo(() => deckCountsOf(lessonTitles, grammar.get), [lessonTitles, grammar.get]);
  const deckLead = deckCaptionLead(deck, lessonTitles.length);
  const allCarded = lessonTitles.length > 0 && deck.cards === lessonTitles.length;

  // Fetch furigana for all example sentences when grammar data loads
  useEffect(() => {
    if (grammarCardData.length === 0) return;

    const sentences: string[] = [];
    grammarCardData.forEach((card) => {
      card.examples.forEach((ex) => {
        if (!sentences.includes(ex.jp)) sentences.push(ex.jp);
      });
    });
    if (sentences.length === 0) return;

    Promise.all(
      sentences.map((text) =>
        axios
          .post<{ furigana: string }>("/d-api/v1/convert/furigana", { text })
          .then((res) => ({ text, furigana: res.data.furigana }))
          .catch(() => ({ text, furigana: text }))
      )
    ).then((results) => {
      const map: Record<string, string> = {};
      results.forEach((r) => {
        map[r.text] = r.furigana;
      });
      setFuriganaMap(map);
    });
  }, [grammarCardData]);

  const displayOptions: DisplayOptions = { showFurigana, showRomaji, furiganaMap };

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return grammarCardData;
    return grammarCardData.filter((g) =>
      g.title.toLowerCase().includes(q)
    );
  }, [grammarCardData, filter]);

  const allOpen =
    filtered.length > 0 && filtered.every((g) => openMap[g.title]);
  const setAll = (open: boolean) => {
    const next: Record<string, boolean> = { ...openMap };
    filtered.forEach((g) => {
      next[g.title] = open;
    });
    setOpenMap(next);
  };

  const gpdf = GRAMMAR_PDFS[p_dashboardId];

  if (!series || !found) return <SeriesNotFound group="Grammar" />;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] text-gray-800 dark:text-[#d8dee9] transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <ContentBreadcrumb
          items={[
            { label: "Content", href: "/content" },
            { label: series.title, href: series.href },
            { label: found.lesson.title },
          ]}
        />

        <SeriesHeader series={series} lesson={found.lesson} />
        <StudyLessonActions series={series} lesson={found.lesson} inDeck={allCarded} />

        {/* Free PDF grammar book - full-level download */}
        {gpdf && (
          <a
            href={`/downloads/pdf/${gpdf.file}`}
            download
            className="group flex items-center justify-between gap-4 rounded-xl border border-indigo-200 dark:border-[#5e81ac]/40 bg-gradient-to-r from-indigo-50 to-white dark:from-[#5e81ac]/15 dark:to-[#3b4252] px-4 py-3 sm:px-5 sm:py-4 shadow-sm hover:shadow-md transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex-shrink-0 flex items-center justify-center w-10 h-10 rounded-lg bg-indigo-100 dark:bg-[#5e81ac]/30 text-indigo-600 dark:text-[#88c0d0]">
                <ArrowDownTrayIcon className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
                  Free JLPT {gpdf.label} Grammar Book{" "}
                  <span className="hidden sm:inline font-normal text-gray-400 dark:text-[#81a1c1]">
                    (PDF)
                  </span>
                </p>
                <p className="text-xs text-gray-500 dark:text-[#81a1c1] truncate">
                  All {gpdf.count} grammar points · furigana examples · table of contents
                </p>
              </div>
            </div>
            <span className="flex-shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 dark:bg-[#5e81ac] px-3 py-2 text-sm font-semibold text-white group-hover:bg-indigo-700 dark:group-hover:bg-[#81a1c1] transition-colors">
              <ArrowDownTrayIcon className="w-4 h-4" />
              Download
            </span>
          </a>
        )}

        {/* Toolbar: display toggles, filter, expand/collapse all */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <span className="text-xs font-medium text-gray-500 dark:text-[#81a1c1]">Furigana</span>
            <button
              aria-label={`Toggle furigana ${showFurigana ? 'off' : 'on'}`}
              onClick={() => setShowFurigana((v) => !v)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                showFurigana ? 'bg-indigo-500 dark:bg-[#5e81ac]' : 'bg-gray-300 dark:bg-[#4c566a]'
              }`}
            >
              <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                showFurigana ? 'translate-x-4' : 'translate-x-0.5'
              }`} />
            </button>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <span className="text-xs font-medium text-gray-500 dark:text-[#81a1c1]">Romaji</span>
            <button
              aria-label={`Toggle romaji ${showRomaji ? 'off' : 'on'}`}
              onClick={() => setShowRomaji((v) => !v)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                showRomaji ? 'bg-indigo-500 dark:bg-[#5e81ac]' : 'bg-gray-300 dark:bg-[#4c566a]'
              }`}
            >
              <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                showRomaji ? 'translate-x-4' : 'translate-x-0.5'
              }`} />
            </button>
          </label>

          <div className="relative flex-1 min-w-[180px] max-w-xs rounded-md shadow-sm">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <MagnifyingGlassIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
            </span>
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter grammar points…"
              className="block w-full rounded-md py-1.5 pl-10 pr-8 text-sm border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
            />
            {filter && (
              <button
                onClick={() => setFilter("")}
                aria-label="Clear filter"
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
              >
                <XMarkIcon className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            onClick={() => setAll(!allOpen)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-xs text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
          >
            {allOpen ? (
              <ArrowsPointingInIcon className="w-4 h-4" />
            ) : (
              <ArrowsPointingOutIcon className="w-4 h-4" />
            )}
            {allOpen ? "Collapse all" : "Expand all"}
          </button>
        </div>

        {!loading && !error && (
          <p className="text-xs text-gray-400 dark:text-[#81a1c1] -mt-2">
            {filtered.length} of {grammarCardData.length} grammar point
            {grammarCardData.length !== 1 ? "s" : ""}
            {deckLead && (
              <>
                {" · "}
                {deckLead}
                {knownPart(deck)}
                {duePart(deck) && (
                  <>
                    {" · "}
                    <Link
                      href={JA_GRAMMAR_REVIEW_HREF}
                      className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                    >
                      {duePart(deck)}
                    </Link>
                  </>
                )}
              </>
            )}
          </p>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="animate-pulse text-sm text-gray-500 dark:text-[#81a1c1]">Loading grammar points…</div>
          </div>
        ) : error ? (
          <div className="bg-red-50 dark:bg-[#bf616a]/20 border border-red-200 dark:border-[#bf616a]/40 rounded-lg p-6 text-center">
            <p className="text-red-600 dark:text-[#bf616a] text-sm">Failed to load data. Please try again later.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((grammarPoint, index) => (
              <AccordionGrammarCard
                key={grammarPoint.title}
                {...grammarPoint}
                number={grammarCardData.indexOf(grammarPoint) + 1}
                point={isCarded(grammar.get(grammarPoint.title)) ? grammar.get(grammarPoint.title)! : null}
                isOpen={Boolean(openMap[grammarPoint.title])}
                onToggle={() =>
                  setOpenMap((m) => ({
                    ...m,
                    [grammarPoint.title]: !m[grammarPoint.title],
                  }))
                }
                displayOptions={displayOptions}
              />
            ))}
            {filtered.length === 0 && (
              <p className="text-gray-500 dark:text-[#81a1c1] italic py-6 text-center">
                No grammar points match “{filter}”.
              </p>
            )}
          </div>
        )}

        <LessonPager series={series} index={found.index} />
      </div>
    </div>
  );
};

export default GrammarDashboard;

const GrammarCard: React.FC<GrammarCardProps & { displayOptions: DisplayOptions }> = ({ displayOptions, ...props }) => {
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audio) {
        audio.pause();
      }
    };
  }, [audio]);

  const handlePlayAudio = (audioSrc: string) => {
    if (audio) {
      audio.pause();
    }
    const newAudio = new Audio(audioSrc);
    newAudio.play();
    setAudio(newAudio);
  };

  return (
    <div className="grammar-card">
      <div className="grammar-card__title">{props.title}</div>
      <div className="grammar-card__grid">
        <div>
          <p className="font-semibold text-xs uppercase tracking-wider text-gray-500 dark:text-[#81a1c1] mb-1">Short explanation</p>
          <div className="grammar-card__explanation">
            {props.short_explanation}
          </div>
        </div>

        <div>
          <p className="font-semibold text-xs uppercase tracking-wider text-gray-500 dark:text-[#81a1c1] mb-1">Formation</p>
          <div className="grammar-card__formation">{props.formation}</div>
        </div>

        <div>
          <p className="font-semibold text-xs uppercase tracking-wider text-gray-500 dark:text-[#81a1c1] mb-2">Examples</p>
          <div className="grammar-card__examples">
            {props.examples.map((example, index) => (
              <div key={index} className="grammar-card__example">
                <div className="grammar-card__example-jp">
                  <button
                    onClick={() => handlePlayAudio(example.grammar_audio)}
                    className="grammar-card__audio-btn"
                    aria-label="Play audio"
                  >
                    <SpeakerWaveIcon className="w-4 h-4" />
                  </button>
                  {displayOptions.showFurigana && displayOptions.furiganaMap[example.jp] ? (
                    <span dangerouslySetInnerHTML={{ __html: displayOptions.furiganaMap[example.jp] }} />
                  ) : (
                    example.jp
                  )}
                </div>
                {displayOptions.showRomaji && (
                  <div className="grammar-card__example-romaji">
                    {example.romaji}
                  </div>
                )}
                <div className="grammar-card__example-en">{example.en}</div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="font-semibold text-xs uppercase tracking-wider text-gray-500 dark:text-[#81a1c1] mb-1">Detailed explanation</p>
          <div className="grammar-card__explanation">{props.long_explanation}</div>
        </div>
      </div>

      <div className="w-full px-5 pb-4 text-right">
        <Link
          href={grammarPointHref(props.title)}
          className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
        >
          Open full page with quiz →
        </Link>
      </div>
    </div>
  );
};

const AccordionGrammarCard: React.FC<
  GrammarCardProps & {
    displayOptions: DisplayOptions;
    number: number;
    /** The learner's card for this point (null: none, or signed out). */
    point: GrammarPointStatus | null;
    isOpen: boolean;
    onToggle: () => void;
  }
> = ({ displayOptions, number, point, isOpen, onToggle, ...props }) => {
  return (
    <div className="rounded-lg overflow-hidden bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-sm">
      <div className="flex items-center">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="flex-1 flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors min-w-0"
        >
          <span className="flex-shrink-0 w-7 text-xs font-semibold text-gray-400 dark:text-[#81a1c1] tabular-nums">
            {String(number).padStart(2, "0")}
          </span>
          <GrammarStateDot title={props.title} lang="ja" point={point} />
          <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4] truncate">
            {props.title}
          </span>
          <ChevronDownIcon
            className={`ml-auto w-4 h-4 flex-shrink-0 text-gray-400 dark:text-[#81a1c1] transition-transform duration-200 ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        </button>
        <Link
          href={grammarPointHref(props.title)}
          aria-label={`Open ${props.title} page`}
          className="px-3 py-3 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors border-l border-gray-100 dark:border-[#4c566a]"
        >
          <ArrowTopRightOnSquareIcon className="w-4 h-4" />
        </Link>
      </div>
      {isOpen && (
        <div className="border-t border-gray-200 dark:border-[#4c566a]">
          <GrammarCard {...props} displayOptions={displayOptions} />
        </div>
      )}
    </div>
  );
};
