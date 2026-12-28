"use client";

/**
 * Season check - "will I understand this show?" (docs/WATCH_READINESS.md).
 *
 * Kimchi Reader answers that question with a catalogue of Netflix shows
 * ranked from subtitles it gathered. Gathering other people's subtitles is not
 * something we do, so this answers it the other way round, which is also the
 * more useful way: the learner brings the subtitle files of the show they
 * actually want to watch - a season, a folder, a zip, a film - and gets their
 * own coverage, episode by episode, plus the words that close the gap across
 * the whole show, one click from their reviews. Files are read in the
 * browser; the server splits the dialogue into words and keeps none of it.
 *
 * Bonsai: before files, the drop zone is the page. After, the show's
 * percentage and the plan's one button are the hero; the episode strip is the
 * second voice; the word list waits behind a disclosure.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import {
  AcademicCapIcon,
  ArrowDownTrayIcon,
  ArrowTrendingUpIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ListBulletIcon,
  LockClosedIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { useToast } from "@/components/ui/ToastProvider";
import { JapaneseFlagIcon } from "@/components/ui/FlagIcons";
import { computeCoverage } from "@/features/coverage/coverage";
import { fetchReach } from "@/features/coverage/gap";
import {
  displayDelta,
  recordCoveragePlan,
  recordItemCoverage,
  type CoverageBaseline,
} from "@/features/coverage/itemCoverage";
import { getKnownWords, type KnownWords } from "@/features/coverage/knownWords";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { getPersonalIdealPct } from "@/features/knowledge/comprehensibility";
import {
  approxWords,
  BAND_LABEL,
  BAND_TINT,
  difficultySentence,
  fetchDifficulty,
  type DifficultyProfile,
} from "@/features/readiness/difficulty";
import { lookupGlosses, type WordGloss } from "@/features/readiness/lookup";
import {
  deleteShow,
  getShow,
  listShows,
  saveShow,
  showIdFor,
  type SavedShow,
} from "@/features/readiness/savedShows";
import {
  buildSeason,
  detectLang,
  episodeCoverage,
  findExample,
  planCandidates,
  planSeason,
  SEASON_BATCH,
  seasonPairs,
  showNameFrom,
  type MeasuredEpisode,
  type SeasonPlan,
  type SeasonPlanWord,
} from "@/features/readiness/season";
import { readEpisodes, type EpisodeText } from "@/features/readiness/subtitleFiles";
import { knownWordsFor, tokenizeDialogue } from "@/features/readiness/tokenize";
import { API_LANG, LANG_NAME, STUDY_LANGS, type StudyLang } from "@/lib/studyLang";
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";
import EpisodeStrip from "./EpisodeStrip";
import ShowShelf from "./ShowShelf";
import WordPlanList from "./WordPlanList";

/** How the mining endpoint spells each language - cards carry jp / ko / zh. */
const CARD_LANG: Record<StudyLang, "jp"> = { ja: "jp", };

const FLAG: Record<StudyLang, React.ReactNode> = {
  ja: <JapaneseFlagIcon size={20} />,
};

const TOKENIZE_CONCURRENCY = 2;
const ADD_CONCURRENCY = 3;
/** Below this many known words, the percentage mostly measures the import gap. */
const THIN_PROFILE = 50;

const EMPTY_KW: KnownWords = {
  known: new Set(),
  learning: new Set(),
  seen: new Set(),
  heat: {},
  jlptCoverage: null,
  generatedAt: 0,
};

const ACCEPT = ".srt,.vtt,.ass,.ssa,.ttml,.dfxp,.xml,.txt,.zip";

type Phase =
  | { step: "idle" }
  | { step: "reading" }
  | { step: "measuring"; done: number; total: number }
  | { step: "ready" }
  | { step: "error"; message: string; askLang?: boolean };

interface Show {
  id: string;
  name: string;
  lang: StudyLang;
  episodes: MeasuredEpisode[];
  /** Dialogue lines per episode, same order as `episodes`. */
  lines: string[][];
  skipped: number;
}

/** The learner's vocabulary for one language. Null when there is none. */
async function loadKnownWords(lang: StudyLang): Promise<KnownWords | null> {
  try {
    const token = pickBestToken(await fetchTokensCached());
    return token ? knownWordsFor(await getKnownWords(token, API_LANG[lang]), lang) : null;
  } catch {
    return null;
  }
}

/** Files from a drop, walking dropped folders. Entries must be taken while
 *  the drop event is live, so the caller collects them synchronously. */
async function collectFiles(entries: FileSystemEntry[], fallback: File[]): Promise<File[]> {
  if (entries.length === 0) return fallback;
  const out: File[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      out.push(await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)));
      return;
    }
    if (!entry.isDirectory) return;
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (batch.length === 0) break;
      for (const child of batch) await walk(child);
    }
  };
  try {
    for (const entry of entries) await walk(entry);
  } catch {
    return fallback;
  }
  return out;
}

function cardPayload(
  w: SeasonPlanWord,
  gloss: WordGloss | undefined,
  example: string | undefined,
  show: Show,
  episodeLabel: string | null
) {
  const reading = gloss?.reading ?? "";
  const lang = CARD_LANG[show.lang];
  return {
    p_tag: "sentence_mining",
    // Its own deck on the flashcards page ("Subtitle files").
    s_tag: "subtitles",
    lang,
    vocabulary_original: w.word,
    vocabulary_simplified: reading,
    vocabulary_english: gloss?.gloss ?? "",
    vocabulary_audio: show.lang === "ja" ? `/audio/jitendex_audio/v_${w.word}.mp3` : "",
    word_type: "",
    notes: `From ${show.name}${episodeLabel ? ` (${episodeLabel})` : ""}`,
    // No `difficulty`: an existing card keeps its review state untouched.
    sentences: example
      ? [{
          key: `${w.word}_${lang}`,
          sentence_original: example,
          sentence_english: "",
          sentence_simplified: "",
          sentence_romaji: "",
          sentence_audio: "",
          sentence_picture: "",
        }]
      : [],
    ...({}),
  };
}

export default function SeasonCheckClient() {
  useUser();
  const { showToast } = useToast();
  const targetPct = useMemo(() => getPersonalIdealPct(), []);

  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  const [show, setShow] = useState<Show | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const [kw, setKw] = useState<KnownWords | null>(null);
  const [kwReady, setKwReady] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [plan, setPlan] = useState<SeasonPlan | null>(null);
  const [difficulty, setDifficulty] = useState<DifficultyProfile | null>(null);
  const [epDifficulty, setEpDifficulty] = useState<(DifficultyProfile | null)[]>([]);
  const [glosses, setGlosses] = useState<Record<string, WordGloss>>({});
  const glossesRef = useRef(glosses);
  glossesRef.current = glosses;
  const [listOpen, setListOpen] = useState(false);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [baseline, setBaseline] = useState<CoverageBaseline | null>(null);
  const [shows, setShows] = useState<SavedShow[]>([]);
  const [shelfPct, setShelfPct] = useState<Record<string, number>>({});
  const savedFor = useRef<string | null>(null);

  /** A vocabulary worth measuring against - otherwise the page shows difficulty. */
  const personal = kw !== null;

  const refreshShelf = useCallback(() => {
    listShows().then(setShows);
  }, []);

  const resetShowState = useCallback(() => {
    setSelected(null);
    setPlan(null);
    setDifficulty(null);
    setEpDifficulty([]);
    setGlosses({});
    setListOpen(false);
    setAdded(new Set());
    setBaseline(null);
  }, []);

  const openSaved = useCallback(
    (saved: SavedShow) => {
      resetShowState();
      savedFor.current = saved.id;
      setShow({ id: saved.id, name: saved.name, lang: saved.lang, episodes: saved.episodes, lines: saved.lines, skipped: 0 });
      setPhase({ step: "ready" });
      window.history.replaceState(null, "", `?show=${encodeURIComponent(saved.id)}`);
    },
    [resetShowState]
  );

  // The shelf, and ?show=<id> deep links from "Almost ready" and plan pushes.
  useEffect(() => {
    refreshShelf();
    const id = new URLSearchParams(window.location.search).get("show");
    if (id) getShow(id).then((saved) => saved && openSaved(saved));
  }, [refreshShelf, openSaved]);

  const measure = useCallback(
    async (episodes: EpisodeText[], lang: StudyLang, name: string, skipped: number) => {
      setPhase({ step: "measuring", done: 0, total: episodes.length });
      const measured: (MeasuredEpisode | null)[] = episodes.map(() => null);
      let done = 0;
      let failed = 0;
      let next = 0;
      const worker = async () => {
        while (next < episodes.length) {
          const i = next++;
          try {
            const freq = await tokenizeDialogue(episodes[i].lines, lang);
            if (freq.totalTokens > 0) {
              const { name: epName, label, episode } = episodes[i];
              measured[i] = { name: epName, label, episode, words: freq.words, totalTokens: freq.totalTokens };
            } else {
              failed += 1;
            }
          } catch {
            failed += 1;
          }
          done += 1;
          setPhase({ step: "measuring", done, total: episodes.length });
        }
      };
      await Promise.all(Array.from({ length: TOKENIZE_CONCURRENCY }, worker));

      const kept = measured.flatMap((m, i) => m ? [i] : []);
      if (kept.length === 0) {
        setPhase({
          step: "error",
          message: "Our word splitter could not read these just now. Please try again in a moment.",
        });
        return;
      }
      resetShowState();
      savedFor.current = null;
      setShow({
        id: showIdFor(episodes.map((e) => e.name), lang),
        name,
        lang,
        episodes: kept.map((i) => measured[i] as MeasuredEpisode),
        lines: kept.map((i) => episodes[i].lines),
        skipped: skipped + failed,
      });
      setPhase({ step: "ready" });
    },
    [resetShowState]
  );

  const handleFiles = useCallback(
    async (files: File[], forcedLang: StudyLang | null = null) => {
      if (files.length === 0) return;
      setPhase({ step: "reading" });
      setPendingFiles(null);
      let read: { episodes: EpisodeText[]; skipped: number };
      try {
        read = await readEpisodes(files, forcedLang);
      } catch {
        setPhase({ step: "error", message: "Those files could not be opened." });
        return;
      }
      if (read.episodes.length === 0) {
        setPhase({
          step: "error",
          message: "No dialogue found. Subtitle files end in .srt, .vtt, .ass or .ttml - or drop a .zip of them.",
        });
        return;
      }
      const lang =
        forcedLang ?? detectLang(read.episodes.slice(0, 3).flatMap((e) => e.lines).join("\n"));
      if (!lang) {
        setPendingFiles(files);
        setPhase({ step: "error", message: "Which language are these subtitles in?", askLang: true });
        return;
      }
      const zip = files.find((f) => f.name.toLowerCase().endsWith(".zip"));
      await measure(read.episodes, lang, showNameFrom(zip?.name ?? read.episodes[0].name), read.skipped);
    },
    [measure]
  );

  const remeasure = (lang: StudyLang) => {
    if (!show || lang === show.lang) return;
    const episodes = show.episodes.map((ep, i) => ({
      name: ep.name,
      label: ep.label,
      episode: ep.episode,
      lines: show.lines[i],
    }));
    void measure(episodes, lang, show.name, show.skipped);
  };

  const backToDropZone = () => {
    setShow(null);
    resetShowState();
    setPhase({ step: "idle" });
    window.history.replaceState(null, "", window.location.pathname);
    refreshShelf();
  };

  // ── the learner's vocabulary for this show's language ────────────────────
  useEffect(() => {
    if (!show) return;
    let cancelled = false;
    setKwReady(false);
    loadKnownWords(show.lang).then((loaded) => {
      if (cancelled) return;
      setKw(loaded);
      setKwReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [show]);

  // The whole show, or the episode the learner tapped.
  const view = useMemo(() => {
    if (!show) return null;
    if (selected === null) return { season: buildSeason(show.episodes), lines: show.lines, label: null as string | null };
    return {
      season: buildSeason([show.episodes[selected]]),
      lines: [show.lines[selected]],
      label: show.episodes[selected].label,
    };
  }, [show, selected]);

  // ── plan (needs corpus reach first) ──────────────────────────────────────
  useEffect(() => {
    if (!show || !view || !kwReady) return;
    let cancelled = false;
    setPlan(null);
    const knowledge = personal && kw ? kw : EMPTY_KW;
    (async () => {
      const candidates = planCandidates(view.season, knowledge, show.lang);
      const reachData = await fetchReach(candidates.map((w) => w.word), API_LANG[show.lang]);
      if (cancelled) return;
      setPlan(planSeason(view.season, knowledge, show.lang, targetPct, reachData?.reach, reachData?.corpusDocs));
    })();
    return () => {
      cancelled = true;
    };
  }, [show, view, kw, kwReady, personal, targetPct]);

  // ── account-free difficulty for the current view ─────────────────────────
  useEffect(() => {
    if (!show || !view) return;
    let cancelled = false;
    setDifficulty(null);
    fetchDifficulty(seasonPairs(view.season), show.lang).then((d) => {
      if (!cancelled) setDifficulty(d);
    });
    return () => {
      cancelled = true;
    };
  }, [show, view]);

  // Episode tiles show difficulty when there is no vocabulary to measure.
  useEffect(() => {
    if (!show || !kwReady || personal || show.episodes.length < 2) {
      setEpDifficulty([]);
      return;
    }
    let cancelled = false;
    const out: (DifficultyProfile | null)[] = show.episodes.map(() => null);
    setEpDifficulty([...out]);
    let next = 0;
    const worker = async () => {
      while (next < show.episodes.length && !cancelled) {
        const i = next++;
        out[i] = await fetchDifficulty(show.episodes[i].words, show.lang);
        if (!cancelled) setEpDifficulty([...out]);
      }
    };
    void Promise.all([worker(), worker(), worker()]);
    return () => {
      cancelled = true;
    };
  }, [show, kwReady, personal]);

  // ── remember the show, and its first measurement ─────────────────────────
  useEffect(() => {
    if (!show || !kwReady || savedFor.current === show.id) return;
    // Wait for the whole-show plan so the first measurement is the show's.
    if (personal && (!plan || selected !== null)) return;
    savedFor.current = show.id;
    void saveShow({
      id: show.id,
      name: show.name,
      lang: show.lang,
      savedAt: Date.now(),
      firstPct: personal && plan ? plan.currentPct : null,
      episodes: show.episodes,
      lines: show.lines,
    }).then(refreshShelf);
  }, [show, kwReady, personal, plan, selected, refreshShelf]);

  // Per-item history: "↑6 since last time", and the "Almost ready" shelf.
  useEffect(() => {
    if (!show || !plan || selected !== null || !personal) return;
    let cancelled = false;
    recordItemCoverage({
      contentType: "subtitle",
      contentId: `sub:${show.id}`,
      label: show.name,
      pct: plan.currentPct,
      seenPct: plan.seenPct,
      uniqueTotal: show.episodes.reduce((n, ep) => n + ep.words.length, 0),
    }).then((b) => {
      if (!cancelled) setBaseline(b);
    });
    return () => {
      cancelled = true;
    };
  }, [show, plan, selected, personal]);

  // Shelf rows re-measured against today's vocabulary.
  useEffect(() => {
    if (phase.step !== "idle" || shows.length === 0) return;
    let cancelled = false;
    (async () => {
      const byLang: Partial<Record<StudyLang, KnownWords | null>> = {};
      for (const lang of new Set(shows.map((s) => s.lang))) byLang[lang] = await loadKnownWords(lang);
      const out: Record<string, number> = {};
      for (const s of shows) {
        const k = byLang[s.lang];
        if (!k) continue;
        const season = buildSeason(s.episodes);
        out[s.id] = computeCoverage(seasonPairs(season), season.totalTokens, k).tokenPct;
      }
      if (!cancelled) setShelfPct(out);
    })();
    return () => {
      cancelled = true;
    };
  }, [phase.step, shows]);

  // ── words: examples from the show's own lines, glosses on demand ─────────
  const examples = useMemo(() => {
    const out: Record<string, string | undefined> = {};
    if (!plan || !view || !show) return out;
    for (const w of plan.words) out[w.word] = findExample(w.word, view.lines, show.lang);
    return out;
  }, [plan, view, show]);

  const ensureGlosses = useCallback(
    async (words: string[]): Promise<Record<string, WordGloss>> => {
      if (!show) return glossesRef.current;
      const missing = words.filter((w) => !(w in glossesRef.current));
      if (missing.length === 0) return glossesRef.current;
      const fetched = await lookupGlosses(missing, show.lang);
      // Misses are recorded too, so a word with no entry is not looked up again.
      const merged = { ...glossesRef.current, ...Object.fromEntries(missing.map((w) => [w, fetched[w] ?? {}])) };
      glossesRef.current = merged;
      setGlosses(merged);
      return merged;
    },
    [show]
  );

  useEffect(() => {
    if (listOpen && plan) void ensureGlosses(plan.words.map((w) => w.word));
  }, [listOpen, plan, ensureGlosses]);

  // ── actions ──────────────────────────────────────────────────────────────
  const remaining = plan ? plan.words.filter((w) => !added.has(w.word)) : [];
  const nextBatch = remaining.slice(0, SEASON_BATCH);

  const addBatch = useCallback(async () => {
    if (!show || !plan || !view || nextBatch.length === 0) return;
    const token = pickBestToken(await fetchTokensCached());
    if (!token) {
      showToast({
        type: "error",
        message: "Could not add the words",
        description: "Please try again.",
        duration: 10000,
      });
      return;
    }
    setAdding(true);
    try {
      const g = await ensureGlosses(nextBatch.map((w) => w.word));
      const ok: string[] = [];
      let next = 0;
      const worker = async () => {
        while (next < nextBatch.length) {
          const w = nextBatch[next++];
          try {
            await makeAuthenticatedRequest(
              "POST",
              "/f-api/v1/store-vocabulary-data",
              token,
              cardPayload(w, g[w.word], examples[w.word], show, view.label)
            );
            ok.push(w.word);
          } catch {
            /* one bad word must not abort the batch */
          }
        }
      };
      await Promise.all(Array.from({ length: ADD_CONCURRENCY }, worker));

      if (ok.length > 0) {
        notifyWordStatusWritten();
        const nowAdded = new Set([...added, ...ok]);
        setAdded(nowAdded);
        const projected = nextBatch[nextBatch.length - 1].cumulativePct;
        // The nightly completion job reads Japanese knowledge only.
        if (show.lang === "ja" && selected === null) {
          void recordCoveragePlan(token, {
            contentType: "subtitle",
            contentId: `sub:${show.id}`,
            label: show.name,
            words: plan.words.filter((w) => nowAdded.has(w.word)).map((w) => w.word),
            pctAtPlan: plan.currentPct,
            projectedPct: projected,
          });
        }
        showToast({
          type: "success",
          message: `${ok.length} word${ok.length === 1 ? "" : "s"} added to your reviews`,
          description: personal
            ? `Learn them and ${view.label ?? show.name} goes to about ${Math.round(projected)}%.`
            : "They are in the Subtitle files deck in Flashcards.",
          duration: 7000,
        });
      } else {
        showToast({
          type: "error",
          message: "Could not add these words",
          description: "Please try again in a moment.",
          duration: 10000,
        });
      }
    } finally {
      setAdding(false);
    }
  }, [show, plan, view, nextBatch, added, examples, selected, personal, ensureGlosses, showToast]);

  const exportTsv = async () => {
    if (!plan || !show) return;
    const g = await ensureGlosses(plan.words.map((w) => w.word));
    const clean = (s?: string) => (s ?? "").replace(/[\t\r\n]+/g, " ");
    const readingOf = (word: string) => {
      const r = g[word]?.reading;
      return r;
    };
    const rows = [
      ["word", "reading", "meaning", "episodes", "times said", "example"].join("\t"),
      ...plan.words.map((w) =>
        [w.word, readingOf(w.word), g[w.word]?.gloss, String(w.episodes), String(w.count), examples[w.word]]
          .map(clean)
          .join("\t")
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/tab-separated-values;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${show.name} - words.tsv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    // Entries die with the event - take them now, walk them afterwards.
    const entries = Array.from(e.dataTransfer.items ?? [])
      .map((item) => item.webkitGetAsEntry?.())
      .filter((entry): entry is FileSystemEntry => Boolean(entry));
    const fallback = Array.from(e.dataTransfer.files);
    void collectFiles(entries, fallback).then((files) => handleFiles(files));
  };

  // ── render ───────────────────────────────────────────────────────────────
  const episodePcts = useMemo(
    () => show && personal && kw ? show.episodes.map((ep) => episodeCoverage(ep, kw)) : null,
    [show, personal, kw]
  );

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">Will I understand this show?</h1>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-[#81a1c1]">
            Drop its subtitle files. See how much you follow, episode by episode, and the words that close the gap.
          </p>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {phase.step === "idle" && (
          <>
            <label
              htmlFor="season-files"
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`block cursor-pointer rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
                dragging
                  ? "border-indigo-400 dark:border-[#88c0d0] bg-indigo-50 dark:bg-[#5e81ac]/30"
                  : "border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] hover:border-indigo-400 dark:hover:border-[#5e81ac]"
              }`}
            >
              <span lang="ja" className="block text-7xl sm:text-8xl font-bold text-gray-200 dark:text-[#4c566a] select-none">
                字幕
              </span>
              <span className="mt-4 block text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                Drop a season of subtitles
              </span>
              <span className="mt-1 block text-sm text-gray-600 dark:text-[#d8dee9]">
                or <span className="text-indigo-600 dark:text-[#88c0d0]">choose files</span> - a folder or a .zip works too
              </span>
              <span className="mt-4 block text-xs text-gray-400 dark:text-[#81a1c1]">
                SRT · VTT · ASS · TTML · ZIP - Japanese
              </span>
              <input
                id="season-files"
                type="file"
                multiple
                accept={ACCEPT}
                className="sr-only"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  void handleFiles(files);
                }}
              />
            </label>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-gray-400 dark:text-[#81a1c1]">
              <LockClosedIcon className="w-3.5 h-3.5" />
              Read in your browser. Our word splitter keeps nothing - only words you add to your reviews are saved.
            </p>
            <ShowShelf
              shows={shows}
              nowPct={shelfPct}
              onOpen={openSaved}
              onDelete={(id) => {
                void deleteShow(id).then(refreshShelf);
              }}
            />
          </>
        )}

        {(phase.step === "reading" || phase.step === "measuring") && (
          <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg px-4 py-6 sm:p-8">
            <p className="text-sm text-blue-500 dark:text-[#88c0d0]">
              {phase.step === "reading"
                ? "Reading your files…"
                : `Measuring episode ${Math.min(phase.done + 1, phase.total)} of ${phase.total}…`}
            </p>
            <div className="mt-3 h-1.5 rounded-full bg-gray-100 dark:bg-[#434c5e] overflow-hidden">
              <div
                className="h-full bg-indigo-500 dark:bg-[#88c0d0] transition-all"
                style={{ width: `${phase.step === "measuring" ? (phase.done / Math.max(1, phase.total)) * 100 : 5}%` }}
              />
            </div>
          </div>
        )}

        {phase.step === "error" && (
          <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg px-4 py-6 sm:p-8 text-center">
            <p className="text-sm text-gray-700 dark:text-[#d8dee9]">{phase.message}</p>
            {phase.askLang && pendingFiles && (
              <div className="mt-4 flex justify-center gap-2">
                {STUDY_LANGS.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => void handleFiles(pendingFiles, lang)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                  >
                    {FLAG[lang]}
                    {LANG_NAME[lang]}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={backToDropZone}
              className="mt-4 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
            >
              Try other files
            </button>
          </div>
        )}

        {phase.step === "ready" && show && view && (
          <>
            {/* ── the hero: one number, one button ── */}
            <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
              <div className="px-4 py-4 sm:px-6 flex items-center justify-between gap-3 border-b border-gray-200 dark:border-[#4c566a]">
                <div className="min-w-0">
                  <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] truncate">{show.name}</h2>
                  <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
                    {show.episodes.length} episode{show.episodes.length === 1 ? "" : "s"}
                    {show.skipped > 0 && ` · ${show.skipped} file${show.skipped === 1 ? "" : "s"} skipped`}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="inline-flex rounded-md border border-gray-200 dark:border-[#4c566a] overflow-hidden" role="group" aria-label="Subtitle language">
                    {STUDY_LANGS.map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => remeasure(lang)}
                        aria-pressed={show.lang === lang}
                        aria-label={`Measure as ${LANG_NAME[lang]}`}
                        className={`px-2 py-1 transition-colors ${
                          show.lang === lang
                            ? "bg-indigo-50 dark:bg-[#5e81ac]/30"
                            : "bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] opacity-50"
                        }`}
                      >
                        {FLAG[lang]}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={backToDropZone}
                    aria-label="Check another show"
                    title="Check another show"
                    className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
                  >
                    <XMarkIcon className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="px-4 py-8 sm:p-10 flex flex-col items-center text-center bg-gray-50 dark:bg-[#2e3440]">
                {!kwReady || !plan ? (
                  <p className="text-sm text-blue-500 dark:text-[#88c0d0]">Measuring against your vocabulary…</p>
                ) : personal ? (
                  <PersonalHero
                    plan={plan}
                    scope={view.label ?? "this show"}
                    delta={selected === null ? displayDelta(plan.currentPct, baseline) : null}
                    thinProfile={(kw?.known.size ?? 0) < THIN_PROFILE}
                    nextBatch={nextBatch}
                    addedCount={added.size}
                    adding={adding}
                    onAdd={addBatch}
                    studyHref={`/japanese/flashcards?lang=${show.lang}`}
                  />
                ) : (
                  <DifficultyHero difficulty={difficulty} scope={view.label ?? "this show"} uniqueWords={view.season.words.length} />
                )}
                {personal && difficulty && (
                  <p className="mt-5 flex items-center gap-2 text-xs text-gray-500 dark:text-[#81a1c1]">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-md font-medium ${BAND_TINT[difficulty.band]}`}>
                      {BAND_LABEL[difficulty.band]}
                    </span>
                    {difficultySentence(difficulty)}
                  </p>
                )}
              </div>
            </div>

            {/* ── second voice: episodes ── */}
            {show.episodes.length > 1 && (
              <section className="mt-6">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9]">
                    {personal ? "Episode by episode" : "Words needed, episode by episode"}
                  </h3>
                  {selected !== null && (
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                    >
                      Whole show
                    </button>
                  )}
                </div>
                <EpisodeStrip
                  labels={show.episodes.map((ep) => ep.label)}
                  pcts={episodePcts}
                  difficulties={epDifficulty}
                  targetPct={targetPct}
                  selected={selected}
                  onSelect={setSelected}
                />
              </section>
            )}

            {/* ── deferred: the word list ── */}
            {plan && plan.words.length > 0 && (
              <section className="mt-6 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setListOpen((v) => !v)}
                  aria-expanded={listOpen}
                  className="w-full px-4 py-4 sm:px-6 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
                >
                  <span className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
                    <ListBulletIcon className="w-5 h-5 mr-2" />
                    {personal ? "The words that close the gap" : "The words it leans on"}
                    <span className="ml-2 text-sm font-normal text-gray-500 dark:text-[#81a1c1]">{plan.words.length}</span>
                  </span>
                  {listOpen ? (
                    <ChevronDownIcon className="w-5 h-5 text-gray-400 dark:text-[#81a1c1]" />
                  ) : (
                    <ChevronRightIcon className="w-5 h-5 text-gray-400 dark:text-[#81a1c1]" />
                  )}
                </button>
                {listOpen && (
                  <>
                    <div className="border-t border-gray-200 dark:border-[#4c566a]">
                      <WordPlanList
                        words={plan.words}
                        lang={show.lang}
                        episodeCount={view.season.episodes.length}
                        glosses={glosses}
                        examples={examples}
                        added={added}
                        milestones={personal}
                      />
                    </div>
                    <div className="px-4 py-3 sm:px-6 border-t border-gray-200 dark:border-[#4c566a] flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => void exportTsv()}
                        className="inline-flex items-center gap-1.5 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                      >
                        <ArrowDownTrayIcon className="w-4 h-4" />
                        Download the list (opens in Anki or a spreadsheet)
                      </button>
                    </div>
                  </>
                )}
              </section>
            )}

            <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-gray-400 dark:text-[#81a1c1]">
              <LockClosedIcon className="w-3.5 h-3.5" />
              Read in your browser. Our word splitter keeps nothing - only words you add to your reviews are saved.
            </p>
          </>
        )}
      </main>
    </div>
  );
}

function PersonalHero({
  plan,
  scope,
  delta,
  thinProfile,
  nextBatch,
  addedCount,
  adding,
  onAdd,
  studyHref,
}: {
  plan: SeasonPlan;
  scope: string;
  delta: number | null;
  thinProfile: boolean;
  nextBatch: SeasonPlanWord[];
  addedCount: number;
  adding: boolean;
  onAdd: () => void;
  studyHref: string;
}) {
  const current = Math.round(plan.currentPct);
  const toTarget = plan.wordsToTarget;
  const best = plan.words.length ? Math.round(plan.words[plan.words.length - 1].cumulativePct) : current;
  const afterBatch = nextBatch.length ? Math.round(nextBatch[nextBatch.length - 1].cumulativePct) : null;
  return (
    <>
      <div className="flex items-baseline gap-3">
        <span className="text-6xl font-bold text-gray-900 dark:text-[#eceff4] tabular-nums">{current}%</span>
        {delta !== null && (
          <span className="text-sm font-medium text-green-700 dark:text-[#a3be8c]">↑{delta} since last time</span>
        )}
      </div>
      <p className="mt-2 text-sm text-gray-700 dark:text-[#d8dee9]">of {scope} you already understand</p>
      <p className="mt-1 text-sm text-gray-700 dark:text-[#d8dee9]">
        {toTarget === 0 ? (
          <>Past your {Math.round(plan.targetPct)}% sweet spot - press play.</>
        ) : toTarget !== null ? (
          <>
            Learn <span className="font-semibold text-gray-900 dark:text-[#eceff4]">{toTarget} words</span> and you
            follow {Math.round(plan.targetPct)}%, your sweet spot.
          </>
        ) : (
          <>
            Your {Math.round(plan.targetPct)}% sweet spot is further than {plan.words.length} words - they lift you to {best}%.
          </>
        )}
      </p>
      {thinProfile && (
        <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1] italic">
          Most of what you know is not on Hanabira yet -{" "}
          <Link href="/user-dashboard?tab=words#head-start" className="not-italic text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
            bring your level in
          </Link>{" "}
          for a real number.
        </p>
      )}

      {nextBatch.length > 0 && (
        <button
          type="button"
          onClick={onAdd}
          disabled={adding}
          className={`mt-6 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
            adding
              ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
              : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
          }`}
        >
          {adding ? (
            "Adding…"
          ) : (
            <>
              {addedCount > 0 ? `Add the next ${nextBatch.length}` : `Add ${nextBatch.length} words to my reviews`}
              {afterBatch !== null && (
                <span className="inline-flex items-center gap-1 opacity-80">
                  <ArrowTrendingUpIcon className="w-4 h-4" />
                  {afterBatch}%
                </span>
              )}
            </>
          )}
        </button>
      )}
      {addedCount > 0 && (
        <p className="mt-3 flex items-center gap-2 text-sm text-green-700 dark:text-[#a3be8c]">
          <CheckCircleIcon className="w-4 h-4" />
          {addedCount} in your reviews
          <Link
            href={studyHref}
            className="inline-flex items-center gap-1 text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
          >
            <AcademicCapIcon className="w-4 h-4" />
            Study them now
          </Link>
        </p>
      )}
    </>
  );
}

function DifficultyHero({
  difficulty,
  scope,
  uniqueWords,
}: {
  difficulty: DifficultyProfile | null;
  scope: string;
  uniqueWords: number;
}) {
  return (
    <>
      {difficulty ? (
        <>
          <span className="text-6xl font-bold text-gray-900 dark:text-[#eceff4] tabular-nums">
            {approxWords(difficulty.wordsFor["95"])}
          </span>
          <p className="mt-2 text-sm text-gray-700 dark:text-[#d8dee9]">
            {difficulty.wordsFor["95"] === null
              ? `common words are not enough to follow ${scope}`
              : `of the most common words cover 95% of ${scope}`}
          </p>
          <span className={`mt-3 inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${BAND_TINT[difficulty.band]}`}>
            {BAND_LABEL[difficulty.band]}
          </span>
        </>
      ) : (
        <>
          <span className="text-6xl font-bold text-gray-900 dark:text-[#eceff4] tabular-nums">
            {uniqueWords.toLocaleString()}
          </span>
          <p className="mt-2 text-sm text-gray-700 dark:text-[#d8dee9]">different words in {scope}</p>
        </>
      )}
    </>
  );
}
