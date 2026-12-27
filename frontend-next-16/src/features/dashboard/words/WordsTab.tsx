"use client";

/**
 * Words (?tab=words): every word Hanabira knows about you - the inventory
 * workbench that used to be the /my-knowledge page (its URL 308s here, with
 * ?status/?source/?q carried over). The tiles filter the list; the list,
 * the word dossier, bulk edits, Add words, Anki import, CSV export and Head
 * start are the tools. The study language comes from the dashboard's chip
 * (a ?lang= deep link switches it); ?word= opens that word's dossier
 * (wordDossierHref). The vocabulary map lives on Progress.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import AnkiImportModal from "@/components/AnkiImportModal";
import HeadStartPanel from "@/components/knowledge/HeadStartPanel";
import { writeWordStatus } from "@/features/familiarity/statusWrites";
import type { StudyLang } from "@/lib/studyLang";
import { LEX_STATE_META, TIER_META } from "@/features/knowledge/stateStyles";
import type { LexState } from "@/features/knowledge/lexemeStates";
import { encounterHref, getLexemeEncounters, topEncounters, type LexemeEncounterRow } from "@/features/knowledge/lexemeEncounters";
import { lookupGlosses } from "@/features/readiness/lookup";
import type { PanelProps } from "../shell/types";
import { useDashboardSession } from "../shared/session";
import { useStudyLang } from "../shared/useStudyLang";
import {
  AcademicCapIcon,
  ArrowDownTrayIcon,
  BookOpenIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DocumentArrowUpIcon,
  EyeIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  QuestionMarkCircleIcon,
  ShareIcon,
  SpeakerWaveIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

/* ─── Types ──────────────────────────────────────────────── */

type Lang = "jp";
type StatusFilter = "all" | "known" | "learning" | "seen" | "unknown";
type SourceFilter = "all" | "parser" | "srs" | "mined" | "import";

interface InventoryRow {
  word: string;
  reading: string | null;
  status: "known" | "learning" | "seen" | "unknown";
  declared: "known" | "seen" | "unknown" | null;
  sources: string[];
  srsStage: number | null;
  jlpt: string | null;
  updatedAt: string | null;
  /** An SRS card of this word is due now (absent from older servers). */
  due?: boolean;
  /** A card the learner keeps failing (absent from older servers). */
  leech?: boolean;
}

interface InventoryStats {
  known: number;
  learning: number;
  seen: number;
  unknown: number;
  sources: { parser: number; srs: number; mined: number; import: number };
  jlptProgress: Record<string, { known: number; total: number }> | null;
}

interface InventoryResponse {
  rows: InventoryRow[];
  total: number;
  page: number;
  pageSize: number;
  stats: InventoryStats;
}

interface LexemeProfile {
  word: string;
  state: number;
  leech: boolean;
  userDeclared: string | null;
  evidence: {
    srs: { stage: number | null; lapses: number; nextReview: string | null; deck: string | null } | null;
    flips: number;
    encounters: { total: number; sources: number; lastAt: string | null } | null;
    mined: { count: number; sentence: string | null } | null;
    production: { correct: number; wrong: number } | null;
    firstSeen: string | null;
  };
  enrichment: { jlpt: string | null; audio: string };
}

/* ─── Constants ──────────────────────────────────────────── */

const PAGE_SIZE = 50;

/** The one tier palette (stateStyles): a word reads the same colour here as in every reader. */
const STATUS_META: Record<InventoryRow["status"], { chip: string; text: string }> = {
  known: TIER_META.known,
  learning: TIER_META.learning,
  seen: TIER_META.seen,
  // A declared "unknown" is the absence of knowledge - neutral, not an alarm.
  unknown: TIER_META.new,
};
const STATUS_BADGE: Record<InventoryRow["status"], string> = {
  known: STATUS_META.known.chip,
  learning: STATUS_META.learning.chip,
  seen: STATUS_META.seen.chip,
  unknown: STATUS_META.unknown.chip,
};

/** Row flag dots: the same colours as WordStateDot's leech / due rings in the readers. */
const LEECH_DOT = "bg-red-400 dark:bg-[#bf616a]";
const DUE_DOT = "bg-indigo-400 dark:bg-[#88c0d0]";

/** A declared "seen" counts as Learning everywhere, so the control says so. */
const DECLARE_LABEL: Record<"known" | "seen" | "unknown", string> = {
  known: "Known",
  seen: "Learning",
  unknown: "Unknown",
};

/** The study language of each inventory code. */
const STUDY_LANG_OF: Record<Lang, StudyLang> = { jp: "ja" };

/** Per-language bits of the workbench (never a lang ternary). */
const LANG_UI: Record<
  Lang,
  {
    /** The headword, in its script. */
    head: (word: string, className: string) => React.ReactNode;
    /** The reading under or beside a word. */
    reading: (reading: string, className: string) => React.ReactNode;
    /** The word's audio clip, or "" when there is none. */
    audio: (word: string, reading: string | null) => Promise<string>;
    headStart: boolean;
    searchPlaceholder: string;
    addPlaceholder: string;
  }
> = {
  jp: {
    head: (word, className) => <span lang="ja" className={className}>{word}</span>,
    reading: (reading, className) => <span lang="ja" className={className}>{reading}</span>,
    audio: async (word) => `/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`,
    headStart: true,
    searchPlaceholder: "Search words or readings…",
    addPlaceholder: "食べ物 学校 勉強 …\nOne per line, or separated by spaces/commas",
  },
};

/** Fallback names for an untitled place (encounterHref routes each by its
 *  content id: theater, monogatari and (older) poetry readings all log
 *  source "reading"). */
const PLACE_LABEL: Record<string, string> = {
  video: "A video",
  book: "A book",
  reading: "A reading",
  manga: "A manga",
  subtitle: "A show",
};

const SOURCE_LABELS: Record<string, string> = {
  parser: "Parser",
  srs: "SRS",
  mined: "Mined",
  import: "Anki",
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : null;

const timeAgo = (iso: string | null): string | null => {
  if (!iso) return null;
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  if (seconds < 3600) return "just now";
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 86400 * 30) return `${Math.floor(seconds / 86400)}d ago`;
  if (seconds < 86400 * 365) return `${Math.floor(seconds / (86400 * 30))}mo ago`;
  return `${Math.floor(seconds / (86400 * 365))}y ago`;
};

const JLPT_LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;

/* ─── Page ───────────────────────────────────────────────── */

/** The inventory API's language codes. */
const INVENTORY_LANG: Record<StudyLang, Lang> = { ja: "jp", };

export default function WordsTab({ anchor }: PanelProps) {
  void anchor;
  const { lang: studyLang } = useStudyLang();
  const lang = INVENTORY_LANG[studyLang];
  return <WordsWorkbench key={lang} lang={lang} />;
}

function WordsWorkbench({ lang }: { lang: Lang }) {
  const { idToken } = useDashboardSession();
  const { showToast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tokens = { idToken };

  const initial = useRef({
    status: (["known", "learning", "seen", "unknown"].includes(searchParams.get("status") || "")
      ? searchParams.get("status")
      : "all") as StatusFilter,
    source: (["parser", "srs", "mined", "import"].includes(searchParams.get("source") || "")
      ? searchParams.get("source")
      : "all") as SourceFilter,
    q: searchParams.get("q") || searchParams.get("word") || "",
    // ?word= (wordDossierHref): open that word's dossier once signed in.
    word: searchParams.get("word") || "",
  }).current;
  const ui = LANG_UI[lang];
  const studyLang = STUDY_LANG_OF[lang];

  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initial.status);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>(initial.source);
  const [sort, setSort] = useState<"recent" | "alpha">("recent");
  const [searchInput, setSearchInput] = useState(initial.q);
  const [query, setQuery] = useState(initial.q);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  // Keep filters in the URL so views are bookmarkable / deep-linkable (tab and hash kept)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const put = (key: string, value: string | null) => value ? params.set(key, value) : params.delete(key);
    put("status", statusFilter !== "all" ? statusFilter : null);
    put("source", sourceFilter !== "all" ? sourceFilter : null);
    put("q", query || null);
    const next = `${pathname}?${params.toString()}${window.location.hash}`;
    if (next !== `${pathname}${window.location.search}${window.location.hash}`) router.replace(next, { scroll: false });
  }, [statusFilter, sourceFilter, query, pathname, router]);

  const [data, setData] = useState<InventoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mutating, setMutating] = useState(false);

  const [detailWord, setDetailWord] = useState<string | null>(null);
  const [profile, setProfile] = useState<LexemeProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  // The dossier's quiet extras: a short gloss (and reading, for audio) and the
  // top places the word was met. Both optional; neither blocks the panel.
  const [detailGloss, setDetailGloss] = useState<{ word: string; gloss?: string; reading?: string } | null>(null);
  const [places, setPlaces] = useState<{ word: string; rows: LexemeEncounterRow[] } | null>(null);

  const [showAnkiModal, setShowAnkiModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addText, setAddText] = useState("");
  const [addStatus, setAddStatus] = useState<"known" | "seen">("known");

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchInventory = useCallback(async () => {
    if (!tokens.idToken) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        lang,
        status: statusFilter,
        source: sourceFilter,
        sort,
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      if (query) params.set("q", query);
      const res = await makeAuthenticatedRequest(
        "GET",
        `/f-api/v1/word-inventory?${params.toString()}`,
        tokens.idToken
      );
      if (res && Array.isArray(res.rows)) {
        setData(res);
      }
    } catch (error) {
      console.error("Error fetching word inventory:", error);
    } finally {
      setLoading(false);
    }
  }, [tokens.idToken, lang, statusFilter, sourceFilter, sort, page, query]);

  useEffect(() => {
    fetchInventory();
  }, [fetchInventory]);

  // Clear selection when the visible set changes
  useEffect(() => {
    setSelected(new Set());
  }, [lang, statusFilter, sourceFilter, page, query]);

  /* ─── Mutations ────────────────────────────────────────── */

  const setStatuses = useCallback(
    async (words: string[], status: "known" | "seen" | "unknown" | "clear", source = "manage") => {
      if (!tokens.idToken || words.length === 0 || mutating) return;
      setMutating(true);
      try {
        const res = await writeWordStatus({
          idToken: tokens.idToken,
          words,
          status,
          lang,
          source,
        });
        if (words.length > 1) {
          showToast({
            type: "success",
            message: status === "clear" ? "Statuses cleared" : `Marked ${words.length} words as ${DECLARE_LABEL[status].toLowerCase()}`,
            description: res?.rejected ? `${res.rejected} invalid entries were skipped.` : undefined,
          });
        }
        setSelected(new Set());
        await fetchInventory();
        if (detailWord && words.includes(detailWord)) {
          fetchProfile(detailWord);
        }
      } catch (error) {
        console.error("Error updating statuses:", error);
        showToast({ type: "error", message: "Failed to update word status" });
      } finally {
        setMutating(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tokens.idToken, lang, mutating, fetchInventory, detailWord, showToast]
  );

  /* ─── Word dossier ─────────────────────────────────────── */

  const fetchProfile = useCallback(
    async (word: string) => {
      if (!tokens.idToken) return;
      setProfileLoading(true);
      try {
        const res = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/lexeme-profile/${encodeURIComponent(word)}?lang=${lang}`,
          tokens.idToken
        );
        setProfile(res);
      } catch (error) {
        console.error("Error fetching lexeme profile:", error);
        setProfile(null);
      } finally {
        setProfileLoading(false);
      }
    },
    [tokens.idToken, lang]
  );

  const openDetail = (word: string) => {
    setDetailWord(word);
    setProfile(null);
    fetchProfile(word);
    lookupGlosses([word], studyLang)
      .then((g) => setDetailGloss({ word, ...g[word] }))
      .catch(() => {});
    if (tokens.idToken) {
      getLexemeEncounters(word, tokens.idToken, studyLang)
        .then((rows) => setPlaces({ word, rows: topEncounters(rows.filter((r) => encounterHref(r, studyLang))) }))
        .catch(() => {});
    }
  };

  // ?word= opens its dossier as soon as there is a session to read it with.
  const openedLinked = useRef(false);
  useEffect(() => {
    if (openedLinked.current || !initial.word || !tokens.idToken) return;
    openedLinked.current = true;
    openDetail(initial.word);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokens.idToken]);

  // Closing drops the deep link, so a reload shows the list, not the dossier again.
  const closeDetail = () => {
    setDetailWord(null);
    const params = new URLSearchParams(window.location.search);
    if (!params.has("word") && !params.has("lang")) return;
    params.delete("word");
    params.delete("lang");
    router.replace(`${pathname}?${params.toString()}${window.location.hash}`, { scroll: false });
  };

  const playAudio = async (word: string, reading: string | null) => {
    const url = await ui.audio(word, reading);
    if (!url) return;
    new Audio(url).play().catch(() => {
      /* no audio sample for this word */
    });
  };

  /* ─── CSV export ───────────────────────────────────────── */

  const handleExportCsv = async () => {
    if (!tokens.idToken || exporting) return;
    setExporting(true);
    try {
      const res = await axios.get(`/f-api/v1/word-inventory/export?lang=${lang}`, {
        headers: { Authorization: `Bearer ${tokens.idToken}` },
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `hanabira-words-${lang}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      showToast({ type: "error", message: "Failed to export CSV" });
    } finally {
      setExporting(false);
    }
  };

  /* ─── Add words ────────────────────────────────────────── */

  const handleAddWords = async () => {
    const words = addText
      .split(/[\n,、,;\s　]+/)
      .map((w) => w.trim())
      .filter(Boolean);
    if (words.length === 0) return;
    await setStatuses(words, addStatus, "bulk_add");
    setShowAddModal(false);
    setAddText("");
  };

  /* ─── Selection helpers ────────────────────────────────── */

  const rows = data?.rows || [];
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.word));
  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.word)));
  };
  const toggleOne = (word: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(word)) next.delete(word);
      else next.add(word);
      return next;
    });
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const stats = data?.stats;
  const detailRow = detailWord ? data?.rows.find((r) => r.word === detailWord) : undefined;

  /* ─── Render ───────────────────────────────────────────── */

  return (
    <div>
      <div className="space-y-4 sm:space-y-6">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
            Every word Hanabira knows about you - review it, correct it, or import more.
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
            >
              <PlusIcon className="w-4 h-4 mr-1" />
              Add words
            </button>
            <button
              onClick={() => setShowAnkiModal(true)}
              className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] transition-colors"
            >
              <DocumentArrowUpIcon className="w-4 h-4 mr-1.5" />
              Import from Anki
            </button>
          </div>
        </div>

        {/* Stat tiles */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          {([
            ["Known", stats?.known, STATUS_META.known.chip, "known", CheckCircleIcon, STATUS_META.known.text],
            ["Learning", stats?.learning, STATUS_META.learning.chip, "learning", AcademicCapIcon, STATUS_META.learning.text],
            ["Seen", stats?.seen, STATUS_META.seen.chip, "seen", EyeIcon, STATUS_META.seen.text],
            ["Marked unknown", stats?.unknown, STATUS_META.unknown.chip, "unknown", QuestionMarkCircleIcon, STATUS_META.unknown.text],
          ] as const).map(([label, value, tint, filter, Icon, iconColor]) => (
            <button
              key={label}
              onClick={() => {
                setStatusFilter(statusFilter === filter ? "all" : (filter as StatusFilter));
                setPage(1);
              }}
              title={statusFilter === filter ? "Clear filter" : `Show only ${label.toLowerCase()} words`}
              className={`${tint} p-3 rounded-lg text-left transition-all ${
                statusFilter === filter ? "ring-2 ring-indigo-500 dark:ring-[#88c0d0]" : "hover:opacity-80"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
                  {value != null ? value.toLocaleString() : "–"}
                </div>
                <Icon className={`w-5 h-5 ${iconColor}`} />
              </div>
              <div className="font-semibold text-gray-700 dark:text-[#d8dee9]">{label}</div>
            </button>
          ))}
        </div>

        {/* Head start - bulk-declare a starting level (§7). Lives with the word
            list because it seeds that inventory; Progress only reports on it.
            Linked from the /comprehensible empty state and /start via
            ?tab=words#head-start. */}
        {ui.headStart && <HeadStartPanel onCommitted={fetchInventory} />}

        {/* JLPT coverage */}
        {stats?.jlptProgress && lang === "jp" && (
          <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
            <div className="px-4 py-4 sm:px-6">
              <h3 className="text-sm font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-3 flex items-center">
                <ChartBarIcon className="w-4 h-4 mr-1.5" />
                JLPT vocabulary coverage
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                {JLPT_LEVELS.map((level) => {
                  const p = stats.jlptProgress![level];
                  if (!p) return null;
                  const pct = p.total > 0 ? Math.min(100, Math.round((p.known / p.total) * 100)) : 0;
                  return (
                    <div key={level}>
                      <div className="flex items-baseline justify-between mb-1">
                        <span className="text-xs font-semibold text-gray-700 dark:text-[#eceff4]">{level}</span>
                        <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
                          {p.known.toLocaleString()}
                          <span className="opacity-60"> / {p.total.toLocaleString()}</span>
                        </span>
                      </div>
                      <div
                        className="h-2 rounded-full bg-gray-100 dark:bg-[#434c5e] overflow-hidden"
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`JLPT ${level}: ${pct}% known`}
                      >
                        <div
                          className="h-full rounded-full bg-indigo-500 dark:bg-[#88c0d0] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Source chips */}
        {stats && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-gray-500 dark:text-[#81a1c1] mr-1">Sources:</span>
            {(["parser", "srs", "mined", "import"] as const).map((s) => (
              <button
                key={s}
                onClick={() => {
                  setSourceFilter(sourceFilter === s ? "all" : s);
                  setPage(1);
                }}
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-medium border transition-colors ${
                  sourceFilter === s
                    ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                    : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                }`}
              >
                {SOURCE_LABELS[s]}: {(stats.sources[s] ?? 0).toLocaleString()}
              </button>
            ))}
          </div>
        )}

        {/* Word list card */}
        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          {/* Card header: search + filters */}
          <div className="px-4 py-4 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative rounded-md shadow-sm flex-1">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <MagnifyingGlassIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
                </div>
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={ui.searchPlaceholder}
                  className="block w-full rounded-md py-2 pl-10 pr-8 border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0] text-sm"
                />
                {searchInput && (
                  <button
                    onClick={() => setSearchInput("")}
                    aria-label="Clear search"
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                  >
                    <XMarkIcon className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as "recent" | "alpha")}
                  aria-label="Sort order"
                  className="px-2 py-1.5 rounded-md border text-xs transition-colors bg-white dark:bg-[#2e3440] border-gray-300 dark:border-[#4c566a] dark:text-[#eceff4] focus:border-blue-500 dark:focus:border-[#88c0d0] focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-[#88c0d0]/20"
                >
                  <option value="recent">Recently updated</option>
                  <option value="alpha">Alphabetical</option>
                </select>
                <button
                  onClick={handleExportCsv}
                  disabled={exporting || !data?.total}
                  title="Download your full word inventory as CSV"
                  className={`inline-flex items-center px-2.5 py-1.5 border rounded-md text-xs transition-colors ${
                    exporting || !data?.total
                      ? "border-gray-200 dark:border-[#4c566a] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                      : "border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                  }`}
                >
                  <ArrowDownTrayIcon className="w-4 h-4 mr-1" />
                  {exporting ? "Exporting…" : "CSV"}
                </button>
              </div>
            </div>

            {/* Status filter chips */}
            <div className="flex flex-wrap gap-1.5">
              {(["all", "known", "learning", "seen", "unknown"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setStatusFilter(s);
                    setPage(1);
                  }}
                  className={`px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors ${
                    statusFilter === s
                      ? "bg-indigo-600 dark:bg-[#5e81ac] border-indigo-600 dark:border-[#5e81ac] text-white"
                      : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-indigo-400 dark:hover:border-[#5e81ac]"
                  }`}
                >
                  {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
                </button>
              ))}
              {loading && (
                <span className="text-xs text-blue-500 dark:text-[#88c0d0] self-center ml-1">Loading…</span>
              )}
            </div>

            {/* Bulk action bar */}
            {selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 bg-indigo-50 dark:bg-[#5e81ac]/30 rounded-md px-3 py-2">
                <span className="text-xs font-medium text-gray-700 dark:text-[#eceff4]">
                  {selected.size} selected
                </span>
                {(["known", "seen", "unknown"] as const).map((s) => (
                  <button
                    key={s}
                    disabled={mutating}
                    onClick={() => setStatuses(Array.from(selected), s)}
                    className="px-2.5 py-1 text-xs font-medium rounded bg-white dark:bg-[#434c5e] border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                  >
                    Mark {DECLARE_LABEL[s].toLowerCase()}
                  </button>
                ))}
                <button
                  disabled={mutating}
                  onClick={() => setStatuses(Array.from(selected), "clear")}
                  className="px-2.5 py-1 text-xs font-medium rounded bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a] hover:bg-red-100 dark:hover:bg-[#bf616a]/30 transition-colors"
                >
                  Clear status
                </button>
                <button
                  onClick={() => setSelected(new Set())}
                  className="ml-auto text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                >
                  Deselect all
                </button>
              </div>
            )}
          </div>

          {/* Rows */}
          {loading && !data ? (
            <ul className="divide-y divide-gray-200 dark:divide-[#4c566a]">
              {Array.from({ length: 8 }, (_, i) => (
                <li key={i} className="px-4 py-3 sm:px-6 flex items-center gap-3 animate-pulse">
                  <div className="w-4 h-4 rounded bg-gray-200 dark:bg-[#4c566a]" />
                  <div className="h-5 rounded bg-gray-200 dark:bg-[#4c566a]" style={{ width: `${60 + (i % 4) * 25}px` }} />
                  <div className="h-3 w-16 rounded bg-gray-100 dark:bg-[#434c5e]" />
                  <div className="ml-auto h-5 w-24 rounded bg-gray-100 dark:bg-[#434c5e]" />
                </li>
              ))}
            </ul>
          ) : rows.length === 0 && !loading ? (
            <div className="px-4 py-12 text-center">
              <p className="text-gray-500 dark:text-[#81a1c1] italic mb-3">
                {query || statusFilter !== "all" || sourceFilter !== "all"
                  ? "No words match these filters."
                  : "Hanabira doesn't know any of your words yet."}
              </p>
              {!query && statusFilter === "all" && sourceFilter === "all" && (
                <button
                  onClick={() => setShowAnkiModal(true)}
                  className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                >
                  <DocumentArrowUpIcon className="w-4 h-4 mr-1.5" />
                  Import your Anki deck to get started
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Select-all row */}
              <div className="px-4 py-2 sm:px-6 flex items-center gap-3 bg-gray-50 dark:bg-[#2e3440] border-b border-gray-200 dark:border-[#4c566a]">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Select all words on this page"
                  className="rounded text-indigo-600 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                />
                <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
                  {data?.total.toLocaleString()} words
                  {statusFilter !== "all" ? ` · ${statusFilter}` : ""}
                  {sourceFilter !== "all" ? ` · via ${SOURCE_LABELS[sourceFilter]}` : ""}
                </span>
              </div>

              <ul className="divide-y divide-gray-200 dark:divide-[#4c566a]">
                {rows.map((row) => (
                  <li
                    key={row.word}
                    className={`px-4 py-3 sm:px-6 flex items-center gap-3 hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors ${
                      selected.has(row.word) ? "bg-indigo-50 dark:bg-[#5e81ac]/30" : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(row.word)}
                      onChange={() => toggleOne(row.word)}
                      aria-label={`Select ${row.word}`}
                      className="rounded text-indigo-600 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] flex-shrink-0"
                    />
                    <button
                      onClick={() => openDetail(row.word)}
                      className="flex items-baseline gap-2 min-w-0 flex-1 text-left"
                    >
                      {ui.head(row.word, "text-lg font-medium text-gray-900 dark:text-[#eceff4] truncate")}
                      {row.reading &&
                        ui.reading(row.reading, "text-xs text-gray-500 dark:text-[#81a1c1] truncate hidden sm:inline")}
                    </button>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {row.updatedAt && (
                        <span className="hidden lg:inline text-xs text-gray-400 dark:text-[#81a1c1] mr-1">
                          {timeAgo(row.updatedAt)}
                        </span>
                      )}
                      {row.jlpt && (
                        <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-gray-700 dark:text-[#d8dee9]">
                          N{row.jlpt.replace("N", "")}
                        </span>
                      )}
                      {row.srsStage != null && (
                        <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-purple-50 dark:bg-[#b48ead]/30 text-gray-700 dark:text-[#d8dee9]">
                          SRS {row.srsStage}
                        </span>
                      )}
                      {/* Leech (red) or due (indigo): the slot is always there, so badges line up */}
                      <span
                        className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                          row.leech ? LEECH_DOT : row.due ? DUE_DOT : ""
                        }`}
                        role={row.leech || row.due ? "img" : undefined}
                        aria-hidden={row.leech || row.due ? undefined : true}
                        aria-label={row.leech ? "Leech" : row.due ? "Due for review" : undefined}
                        title={row.leech ? "Leech - a card you keep missing" : row.due ? "Due for review" : undefined}
                      />
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${STATUS_BADGE[row.status]}`}
                      >
                        {row.status}
                      </span>
                      <button
                        onClick={() => playAudio(row.word, row.reading)}
                        aria-label={`Play audio for ${row.word}`}
                        className="hidden sm:inline-flex text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
                      >
                        <SpeakerWaveIcon className="w-4 h-4" />
                      </button>

                      {/* Quick status actions */}
                      <div className="flex items-center rounded-md border border-gray-200 dark:border-[#4c566a] overflow-hidden">
                        <button
                          disabled={mutating}
                          onClick={() => setStatuses([row.word], "known")}
                          title="Mark known"
                          className={`px-1.5 py-1 text-xs transition-colors ${
                            row.declared === "known"
                              ? `${STATUS_META.known.chip} font-semibold`
                              : "text-gray-500 dark:text-[#81a1c1] hover:bg-gray-100 dark:hover:bg-[#4c566a]"
                          }`}
                        >
                          K
                        </button>
                        <button
                          disabled={mutating}
                          onClick={() => setStatuses([row.word], "seen")}
                          title="Mark learning"
                          className={`px-1.5 py-1 text-xs border-l border-gray-200 dark:border-[#4c566a] transition-colors ${
                            row.declared === "seen"
                              ? `${STATUS_META.learning.chip} font-semibold`
                              : "text-gray-500 dark:text-[#81a1c1] hover:bg-gray-100 dark:hover:bg-[#4c566a]"
                          }`}
                        >
                          L
                        </button>
                        <button
                          disabled={mutating || !row.declared}
                          onClick={() => setStatuses([row.word], "clear")}
                          title={row.declared ? "Clear declared status" : "No declared status to clear"}
                          className={`px-1.5 py-1 text-xs border-l border-gray-200 dark:border-[#4c566a] transition-colors ${
                            row.declared
                              ? "text-gray-500 dark:text-[#81a1c1] hover:bg-red-50 dark:hover:bg-[#bf616a]/20 hover:text-red-600 dark:hover:text-[#bf616a]"
                              : "text-gray-300 dark:text-[#4c566a] cursor-not-allowed"
                          }`}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Pagination */}
              <div className="px-4 py-3 sm:px-6 border-t border-gray-200 dark:border-[#4c566a] flex items-center justify-between">
                <button
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className={`inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm bg-white dark:bg-[#434c5e] transition-colors ${
                    page <= 1
                      ? "text-gray-300 dark:text-[#4c566a] cursor-not-allowed"
                      : "text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                  }`}
                >
                  <ChevronLeftIcon className="w-4 h-4 mr-1" />
                  Prev
                </button>
                <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
                  Page {page} of {totalPages}
                </span>
                <button
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => p + 1)}
                  className={`inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm bg-white dark:bg-[#434c5e] transition-colors ${
                    page >= totalPages
                      ? "text-gray-300 dark:text-[#4c566a] cursor-not-allowed"
                      : "text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                  }`}
                >
                  Next
                  <ChevronRightIcon className="w-4 h-4 ml-1" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ─── Word dossier slide-over ─────────────────────────── */}
      {detailWord && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/40 dark:bg-black/60"
            onClick={closeDetail}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 right-0 w-full sm:max-w-md bg-white dark:bg-[#3b4252] shadow-xl overflow-y-auto">
            <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center sticky top-0 bg-white dark:bg-[#3b4252]">
              <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
                <BookOpenIcon className="w-5 h-5 mr-2" />
                Word dossier
                {profileLoading && (
                  <span className="ml-2 text-sm text-blue-500 dark:text-[#88c0d0]">Loading…</span>
                )}
              </h3>
              <button
                onClick={closeDetail}
                aria-label="Close"
                className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4">
              {/* Hero */}
              <div className="flex flex-col items-center justify-center bg-gray-50 dark:bg-[#2e3440] rounded-lg p-6">
                {ui.head(detailWord, "text-5xl font-bold dark:text-[#eceff4]")}
                {/* The gloss slot is reserved so the chips below never jump */}
                <p className="mt-1 mb-3 min-h-[1.25rem] max-w-full truncate text-sm text-gray-500 dark:text-[#81a1c1]">
                  {detailGloss?.word === detailWord ? detailGloss.gloss : ""}
                </p>
                <div className="flex items-center gap-2">
                  {profile && (
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${
                        LEX_STATE_META[Math.max(0, Math.min(5, profile.state)) as LexState].chip
                      }`}
                    >
                      {LEX_STATE_META[Math.max(0, Math.min(5, profile.state)) as LexState].label}
                    </span>
                  )}
                  {profile?.enrichment.jlpt && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-gray-700 dark:text-[#d8dee9]">
                      JLPT {profile.enrichment.jlpt}
                    </span>
                  )}
                  {profile?.leech && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]">
                      Leech
                    </span>
                  )}
                  <button
                    onClick={() =>
                      playAudio(detailWord, detailRow?.reading ?? (detailGloss?.word === detailWord ? detailGloss.reading ?? null : null))
                    }
                    aria-label="Play audio"
                    className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                  >
                    <SpeakerWaveIcon className="w-5 h-5" />
                  </button>
                </div>
                {/* Only offered when the graph actually holds this word. The
                    graph is built from declared + mined vocabulary, so a word
                    known only from an SRS deck has no node to
                    focus and the link would dead-end on an empty map. */}
                {lang === "jp" && detailRow?.sources.some((src) => src === "parser" || src === "import" || src === "mined") && (
                  <Link
                    href={`/knowledge-map?focus=${encodeURIComponent(detailWord)}`}
                    className="mt-3 inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                  >
                    <ShareIcon className="w-4 h-4" />
                    See in vocabulary map →
                  </Link>
                )}
              </div>

              {/* Declared status controls */}
              <div className="rounded-md p-4 bg-gray-50 dark:bg-[#2e3440]">
                <h4 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-2">
                  Your declared status
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {(["known", "seen", "unknown"] as const).map((s) => (
                    <button
                      key={s}
                      disabled={mutating}
                      onClick={() => setStatuses([detailWord], s)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                        profile?.userDeclared === s
                          ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                          : "bg-white dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                      }`}
                    >
                      {DECLARE_LABEL[s]}
                    </button>
                  ))}
                  {profile?.userDeclared && (
                    <button
                      disabled={mutating}
                      onClick={() => setStatuses([detailWord], "clear")}
                      className="px-2.5 py-1 rounded-full text-xs font-medium bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a] hover:bg-red-100 dark:hover:bg-[#bf616a]/30 transition-colors"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1]">
                  Declared statuses override what Hanabira infers from your reviews and reading.
                </p>
              </div>

              {/* Evidence */}
              {profile && (
                <div className="rounded-md p-4 bg-blue-50 dark:bg-[#5e81ac]/30">
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-[#eceff4] mb-2">
                    What Hanabira has seen
                  </h4>
                  <ul className="space-y-1.5 text-sm text-gray-700 dark:text-[#d8dee9]">
                    {profile.evidence.srs && (
                      <li className="flex items-center justify-between">
                        <span>SRS reviews</span>
                        <span className="text-xs">
                          stage {profile.evidence.srs.stage ?? "–"}
                          {profile.evidence.srs.lapses > 0 && ` · ${profile.evidence.srs.lapses} lapses`}
                          {profile.evidence.srs.nextReview &&
                            ` · next ${fmtDate(profile.evidence.srs.nextReview)}`}
                        </span>
                      </li>
                    )}
                    {profile.evidence.encounters && (
                      <li className="flex items-center justify-between">
                        <span>Encounters while reading/watching</span>
                        <span className="text-xs">
                          {profile.evidence.encounters.total}×
                          {profile.evidence.encounters.lastAt &&
                            ` · last ${fmtDate(profile.evidence.encounters.lastAt)}`}
                        </span>
                      </li>
                    )}
                    {places?.word === detailWord &&
                      places.rows.map((row) => (
                        <li key={`${row.source}:${row.contentId}`} className="flex items-center justify-between gap-3 pl-3 text-xs">
                          <Link
                            href={encounterHref(row, studyLang) ?? "#"}
                            className="min-w-0 truncate text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                          >
                            {row.contentTitle || PLACE_LABEL[row.source] || "A place you met it"}
                          </Link>
                          <span className="shrink-0 text-gray-500 dark:text-[#81a1c1]">{row.count}×</span>
                        </li>
                      ))}
                    {profile.evidence.flips > 0 && (
                      <li className="flex items-center justify-between">
                        <span>Days practiced</span>
                        <span className="text-xs">{profile.evidence.flips}</span>
                      </li>
                    )}
                    {profile.evidence.production && (
                      <li className="flex items-center justify-between">
                        <span>Produced from memory</span>
                        <span className="text-xs">
                          {profile.evidence.production.correct}✓ / {profile.evidence.production.wrong}✗
                        </span>
                      </li>
                    )}
                    {profile.evidence.mined && (
                      <li>
                        <div className="flex items-center justify-between">
                          <span>Mined sentences</span>
                          <span className="text-xs">{profile.evidence.mined.count}</span>
                        </div>
                        {profile.evidence.mined.sentence && (
                          <blockquote className="mt-1 border-l-2 border-gray-300 dark:border-[#4c566a] pl-3 text-xs text-gray-600 dark:text-[#d8dee9]">
                            {profile.evidence.mined.sentence}
                          </blockquote>
                        )}
                      </li>
                    )}
                    {profile.evidence.firstSeen && (
                      <li className="flex items-center justify-between">
                        <span>First seen</span>
                        <span className="text-xs">{fmtDate(profile.evidence.firstSeen)}</span>
                      </li>
                    )}
                  </ul>
                  {!profile.evidence.srs &&
                    !profile.evidence.encounters &&
                    !profile.evidence.mined &&
                    !profile.evidence.production &&
                    profile.evidence.flips === 0 && (
                      <p className="text-xs text-gray-500 dark:text-[#81a1c1] italic">
                        No activity recorded yet - only a declared status.
                      </p>
                    )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── Add words modal ─────────────────────────────────── */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity"
            onClick={() => setShowAddModal(false)}
            aria-hidden="true"
          />
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="relative bg-white dark:bg-[#3b4252] shadow-xl rounded-lg overflow-hidden sm:max-w-lg w-full">
              <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
                <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
                  <PlusIcon className="w-5 h-5 mr-2" />
                  Add words
                </h3>
                <button
                  onClick={() => setShowAddModal(false)}
                  aria-label="Close"
                  className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                >
                  <XMarkIcon className="w-5 h-5" />
                </button>
              </div>
              <div className="px-4 py-5 sm:p-6 space-y-3">
                <textarea
                  value={addText}
                  onChange={(e) => setAddText(e.target.value)}
                  rows={5}
                  placeholder={ui.addPlaceholder}
                  className="block w-full rounded-md py-2 px-3 border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0] text-sm"
                />
                <div className="flex items-center gap-3 text-sm text-gray-700 dark:text-[#d8dee9]">
                  <span>Mark as:</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="add-status"
                      checked={addStatus === "known"}
                      onChange={() => setAddStatus("known")}
                      className="text-indigo-600 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                    />
                    Known
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="add-status"
                      checked={addStatus === "seen"}
                      onChange={() => setAddStatus("seen")}
                      className="text-indigo-600 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                    />
                    Learning
                  </label>
                </div>
              </div>
              <div className="bg-gray-50 dark:bg-[#2e3440] px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse gap-2">
                <button
                  onClick={handleAddWords}
                  disabled={mutating || !addText.trim()}
                  className={`w-full sm:w-auto inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded shadow-sm ${
                    mutating || !addText.trim()
                      ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                      : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                  }`}
                >
                  {mutating ? "Adding…" : "Add words"}
                </button>
                <button
                  onClick={() => setShowAddModal(false)}
                  className="mt-2 sm:mt-0 w-full sm:w-auto inline-flex items-center justify-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Anki import ─────────────────────────────────────── */}
      <AnkiImportModal
        open={showAnkiModal}
        onClose={() => setShowAnkiModal(false)}
        onImported={fetchInventory}
        defaultLang={lang}
      />
    </div>
  );
}
