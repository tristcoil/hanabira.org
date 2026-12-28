"use client";

import Link from "next/link";
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import PageTimer from "@/components/PageTimer";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { useUser } from "@/lib/localUser";
import KanjiBreakdownModal from "@/components/KanjiBreakdownModal";
import SynonymsModal from "@/components/SynonymsModal";
import ConjugationModal from "@/components/ConjugationModal";
import CollocationsModal from "@/components/CollocationsModal";
import KeyboardShortcutsModal from "@/components/KeyboardShortcutsModal";
import ShareCardModal from "@/components/share/ShareCardModal";
import type { ShareCard, JlptLevel } from "@/data/shareCards";
import MiniFlipCard from "@/features/familiarity/MiniFlipCard";
import WildEncountersModal from "./WildEncountersModal";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { getKnownWords } from "@/features/coverage/knownWords";
import { writeWordStatus } from "@/features/familiarity/statusWrites";
import {
  HEAT_ORDER,
  HEAT_STRENGTH_ORDER,
  familiarityTint,
  heatGradientCss,
} from "@/features/familiarity/heat";
import { useToast } from "@/components/ui/ToastProvider";
import { loadWebFont, webFont, type WebFont } from "@/lib/webFonts";
import { jpVocabStore, type VocabStore } from "./vocabStore";
import {
  playWordAudio,
  wordSizeClass,
  bumpGlobalClicks,
  bumpDailyCounter,
  getDailyCounter,
  loadExamplesForSet,
  getBankExample,
  loadLevelWords,
  LevelWord,
  recordSetSize,
  getSetSizes,
  loadVocabMeta,
  getWordMeta,
  onMetaLoaded,
  rankLabel,
  WordMeta,
  fetchFurigana,
  splitAnnotated,
  QV_VOICES,
  setQvVoice,
  useQvVoice,
} from "./helpers";
import { Furi } from "@/components/quiz/Furi";
import PitchAccent, { pitchFromAccentString } from "@/components/PitchAccent";
import { htmlLang, type StudyLang } from "@/lib/studyLang";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useLexemeStates, type WordState } from "@/features/knowledge/useLexemeStates";
import ReviewMode, { ReviewItem } from "./ReviewMode";

// Card faces load at runtime from Google Fonts, one stylesheet when the learner
// picks the face (src/lib/webFonts.ts). They were next/font, which fetched all
// 26 families - about 2,600 unicode-range files - while the image built, and a
// single timeout failed the build. The browser downloads only the slices of
// the characters on screen.
const jp = (family: string, fallback: string): WebFont => webFont(family, [400], fallback);

// Card font picker: single source of truth for the appearance <select>, the 漢
// preview, and each card (via fontStyleFor). Grouped gothic → rounded → mincho →
// brush/handwriting → display. Add new fonts here only.
const CARD_FONTS: Array<{ id: string; label: string; face?: WebFont }> = [
  { id: "default", label: "Default" },
  { id: "zenkaku", label: "Gothic", face: jp("Zen Kaku Gothic New", "sans-serif") },
  { id: "kosugimaru", label: "Maru", face: jp("Kosugi Maru", "sans-serif") },
  { id: "mplusround", label: "M+ Round", face: jp("M PLUS Rounded 1c", "sans-serif") },
  { id: "zenmarugothic", label: "Rounded", face: jp("Zen Maru Gothic", "sans-serif") },
  { id: "mochiypop", label: "Pop", face: jp("Mochiy Pop One", "sans-serif") },
  { id: "pottaone", label: "Chunky", face: jp("Potta One", "sans-serif") },
  { id: "notoserifjp", label: "Serif", face: jp("Noto Serif JP", "serif") },
  { id: "shipporimincho", label: "Mincho", face: jp("Shippori Mincho", "serif") },
  { id: "zenoldmincho", label: "Old Mincho", face: jp("Zen Old Mincho", "serif") },
  { id: "hinamincho", label: "Thin Mincho", face: jp("Hina Mincho", "serif") },
  { id: "sawarabimincho", label: "Sawarabi", face: jp("Sawarabi Mincho", "serif") },
  { id: "newtegomin", label: "Brush Mincho", face: jp("New Tegomin", "serif") },
  { id: "yujimai", label: "Calligraphy", face: jp("Yuji Mai", "serif") },
  { id: "yujisyuku", label: "Brush", face: jp("Yuji Syuku", "serif") },
  { id: "yujiboku", label: "Ink Brush", face: jp("Yuji Boku", "serif") },
  { id: "kleeone", label: "Handwriting", face: jp("Klee One", "serif") },
  { id: "yomogi", label: "Casual", face: jp("Yomogi", "sans-serif") },
  { id: "yuseimagic", label: "Marker", face: jp("Yusei Magic", "sans-serif") },
  { id: "kaiseidecol", label: "Kaisei", face: jp("Kaisei Decol", "serif") },
  { id: "dotgothic16", label: "Pixel", face: jp("DotGothic16", "monospace") },
  { id: "hachimarupop", label: "Playful", face: jp("Hachi Maru Pop", "sans-serif") },
  { id: "reggaeone", label: "Reggae", face: jp("Reggae One", "sans-serif") },
  { id: "rocknroll", label: "Rock", face: jp("RocknRoll One", "sans-serif") },
  { id: "rampartone", label: "3D Block", face: jp("Rampart One", "sans-serif") },
  { id: "delagothic", label: "Heavy", face: jp("Dela Gothic One", "sans-serif") },
  { id: "stick", label: "Stick", face: jp("Stick", "sans-serif") },
];
function fontStyleFor(font: string): React.CSSProperties | undefined {
  return CARD_FONTS.find((f) => f.id === font)?.face?.style;
}

// -----------------------------
// Local-storage keys not owned by vocabStore
// -----------------------------
const HIDE_KNOWN_WORDS_KEY = "hideKnownWords";

// Total words per JLPT level: UNIQUE vocabulary_original counts in
// wordsTanos_openai_JLPT_*.json (the data has duplicates and the last set of
// each level is partial - raw or rounded totals would make 100% unreachable,
// since known-state is keyed by word)
const TOTAL_WORDS = {
  JLPT_N5: 663,
  JLPT_N4: 632,
  JLPT_N3: 1797,
  JLPT_N2: 1831,
  JLPT_N1: 3463
};

/** Progress % against an explicit total (language-agnostic). */
function calculateProgressFor(total: number, knownCount: number): number {
  if (total === 0) return 0;
  return Math.min(100, Math.round((knownCount / total) * 100));
}


// -----------------------------
// Familiarity heat: every card slowly accrues a faint pastel tint that shifts
// HUE and deepens in OPACITY as a word is revisited. Flip counts are expected to
// reach ~1000–2000 over a word's lifetime, so the progression is log-scaled -
// extremely gradual, spread across the whole journey rather than saturating in
// the first few flips. Fresh cards (≤1 flip) stay untinted so the grid isn't
// patchy. The stops are muted "dusty" pastels (cool → warm → lavender), not
// candy colours, so any single card reads as gentle depth, not decoration.
// Familiarity heat ramp - shared with immersion token coloring
// (moved verbatim to features/familiarity/heat.ts).

interface Tokens {
  idToken: string;
  accessToken: string;
}

// -----------------------------
// Home Component
// -----------------------------
// Card actions that open one of the hoisted modals
type CardModalType = "kanji" | "synonyms" | "conjugations" | "collocations" | "wild";

// ---------------------------------------------------------------------------
// Language parametrization: one page, two languages. Switching remounts the
// content (key={lang}) so tab/sync/review state resets cleanly per language.
// ---------------------------------------------------------------------------
type QvLang = StudyLang;

interface QvLangConfig {
  store: VocabStore;
  levels: string[];
  setsByLevel: Record<string, number[]>;
  totalWords: Record<string, number>;
  defaultLevel: string;
  defaultSet: number;
  levelLabel: (level: string) => string;
  /** Compact form for the chip row and search rows ("1–100" / "Set 1"). */
  setChipLabel: (set: number) => string;
  /** Standalone form for prose (toasts): always names the set. */
  setTitle: (set: number) => string;
  wordsUrl: (p_tag: string, s_tag: string | number) => string;
  /** Fallback audio when the item's own clip 404s. */
  audioFallback: (word: string) => string;
  /** lang for /f-api word-inventory + known-words ("jp"). */
  statusLang: "jp";
  /** lang for the save/get-vocabulary blob (undefined = legacy jp doc). */
  blobLang?: string;
  /** localStorage key the dashboard reads for per-level known counts. */
  knownCountsKey: string;
  /** Japanese-only extras (kanji/LLM actions, meta, SRS clone, quiz…). */
  jaExtras: boolean;
  /** Cards show the word's SRS / mining state (learning, known, mastered, leech) from lexeme-status. */
  wordStates: boolean;
}

const QV_LANG_CONFIG: Record<QvLang, QvLangConfig> = {
  ja: {
    store: jpVocabStore,
    levels: ["JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"],
    setsByLevel: {
      JLPT_N5: [100, 200, 300, 400, 500, 600, 700],
      JLPT_N4: [100, 200, 300, 400, 500, 600, 700],
      JLPT_N3: [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900],
      JLPT_N2: [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900],
      JLPT_N1: [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000, 2100, 2200, 2300, 2400, 2500, 2600, 2700, 2800, 2900, 3000, 3100, 3200, 3300, 3400, 3500],
    },
    totalWords: { JLPT_N5: 663, JLPT_N4: 633, JLPT_N3: 1830, JLPT_N2: 1832, JLPT_N1: 3450 },
    defaultLevel: "JLPT_N5",
    defaultSet: 100,
    levelLabel: (l) => l.replace("JLPT_", ""),
    setChipLabel: (set) => `${set - 99}–${set}`,
    setTitle: (set) => `Set ${set - 99}–${set}`,
    wordsUrl: (p, s) => `/e-api/v1/tanos_words?p_tag=${p}&s_tag=${s}`,
    audioFallback: (w) => `/d-api/v1/audio/v_${encodeURIComponent(w)}.mp3`,
    statusLang: "jp",
    blobLang: undefined,
    knownCountsKey: "knownWordCounts",
    jaExtras: true,
    wordStates: true,
  },
};

const NO_WORDS: string[] = [];

const QV_TITLE: Record<QvLang, string> = {
  ja: "Quick JLPT N5–N1 Vocabulary",
};

const QvContext = React.createContext<{ lang: QvLang; cfg: QvLangConfig }>({
  lang: "ja",
  cfg: QV_LANG_CONFIG.ja,
});
const useQv = () => React.useContext(QvContext);

type SyncState = "anon" | "pending" | "syncing" | "synced" | "error";

export default function Home() {
  return <QuickVocabContent lang="ja" />;
}

function QuickVocabContent({ lang }: { lang: QvLang }) {
  const cfg = QV_LANG_CONFIG[lang];
  const store = cfg.store;
  const [globalTotalClicks, setGlobalTotalClicks] = useState<number>(0);
  const { showToast } = useToast();
  // Initialized to match the effective first-visit value the mount effect derives
  // from localStorage (absent key => false) so the pill state never flashes.
  const [hideKnownWords, setHideKnownWords] = useState<boolean>(false);

  // Known counts derived from the vocab store; persisted for other pages that read the key
  const vocabVersion = store.useVocabVersion();
  const knownWordCounts = useMemo(() => store.computeKnownCounts(), [vocabVersion]);

  // Milestone celebrations: crossing a per-level known-count threshold offers
  // the share card once. Celebration state is device-local by design (same
  // pattern as the quest's questDone flags) - syncing it buys nothing.
  // The celebrated stamp is written when the modal CLOSES, not on detection:
  // a modal mounted invisibly (e.g. under the Review overlay) must not burn
  // the once-ever flag before the user actually saw it.
  const [milestoneCards, setMilestoneCards] = useState<ShareCard[] | null>(null);
  const milestoneLevelRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined" || milestoneCards) return;
    try {
      if (lang !== "ja") return; // ko milestones need their own card levels (follow-up)
      const celebrated = JSON.parse(
        localStorage.getItem("qvMilestonesCelebrated") || "{}"
      ) as Record<string, number>;
      for (const [level, count] of Object.entries(knownWordCounts)) {
        const crossed = [50, 100, 250, 500, 1000].filter((m) => count >= m).pop();
        if (!crossed || (celebrated[level] ?? 0) >= crossed) continue;
        milestoneLevelRef.current = level;
        setMilestoneCards([{
          type: "vocab_milestone",
          level: level.replace("JLPT_", "").toLowerCase() as JlptLevel,
          words: crossed,
        }]);
        break; // one celebration at a time
      }
    } catch {
      /* storage unavailable - skip celebrations */
    }
  }, [knownWordCounts, milestoneCards]);

  const closeMilestone = () => {
    const card = milestoneCards?.[0];
    if (card && card.type === "vocab_milestone" && milestoneLevelRef.current) {
      try {
        const celebrated = JSON.parse(
          localStorage.getItem("qvMilestonesCelebrated") || "{}"
        ) as Record<string, number>;
        celebrated[milestoneLevelRef.current] = Math.max(
          celebrated[milestoneLevelRef.current] ?? 0,
          card.words
        );
        localStorage.setItem("qvMilestonesCelebrated", JSON.stringify(celebrated));
      } catch {
        /* storage unavailable */
      }
    }
    milestoneLevelRef.current = null;
    setMilestoneCards(null);
  };
  useEffect(() => {
    if (typeof window !== "undefined" && vocabVersion > 0) {
      // A throw inside an effect would unmount the whole page (no error
      // boundary here) - a full origin must cost the dashboard count, not the page.
      try {
        localStorage.setItem(cfg.knownCountsKey, JSON.stringify(knownWordCounts));
      } catch {
        /* storage full/blocked */
      }
    }
  }, [knownWordCounts, vocabVersion]);

  // One hoisted instance per modal type instead of 4 mounted modals per card
  const [actionModal, setActionModal] = useState<{ word: string; type: CardModalType } | null>(null);

  // Add state for example sentence modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalContent, setModalContent] = useState<{
    word: string;
    sentence: string;
    romaji: string;
    translation: string;
    loading: boolean;
  }>({
    word: "",
    sentence: "",
    romaji: "",
    translation: "",
    loading: false,
  });

  // Bracket-annotated reading for the example sentence (Japanese only).
  // Fetched once per sentence - helpers caches it for the tab, so reopening a
  // card is instant. A failure leaves it null and the sentence renders plain.
  const [exampleFurigana, setExampleFurigana] = useState<string | null>(null);
  useEffect(() => {
    const sentence = modalContent.sentence;
    setExampleFurigana(null);
    if (!cfg.jaExtras || !sentence) return;
    let cancelled = false;
    fetchFurigana(sentence).then((annotated) => {
      if (!cancelled) setExampleFurigana(annotated);
    });
    return () => {
      cancelled = true;
    };
  }, [modalContent.sentence, cfg.jaExtras]);


  const [tokens, setTokens] = useState<Tokens>({
    idToken: "",
    accessToken: "",
  });
  const { user } = useUser();

  const userId = user?.sub || "";





  // Add this at the top of your component
  const [isClient, setIsClient] = useState(false);

  // Add this useEffect to detect client-side rendering
  useEffect(() => {
    setIsClient(true);
  }, []);



  // Add this state variable with the other useState declarations in the Home component
  const [showEnglishOnFront, setShowEnglishOnFront] = useState<boolean>(false);
  const [showActionIcons, setShowActionIcons] = useState<boolean>(true);
  const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState<boolean>(false);
  const [showReadings, setShowReadings] = useState<boolean>(true);
  // Romanisation under the example sentence. null = the learner has never
  // chosen, so the per-language default applies (see `showRomaji` below).
  const [romajiPref, setRomajiPref] = useState<boolean | null>(null);
  const voice = useQvVoice();
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [audioOnBackFlip, setAudioOnBackFlip] = useState<boolean>(false);
  const [appearanceOpen, setAppearanceOpen] = useState<boolean>(false);
  // Off by default: the example sentence carries furigana, and romaji beside
  // it just pulls the eye off the kana.
  const showRomaji = romajiPref ?? !cfg.jaExtras;
  const toggleRomaji = () => {
    const v = !showRomaji;
    setRomajiPref(v);
    localStorage.setItem("quickVocabRomaji", v.toString());
  };
  const [darkTheme, setDarkTheme] = useState<string>("nord");
  const [lightTheme, setLightTheme] = useState<string>("github-light");
  const [isGlobalDarkMode, setIsGlobalDarkMode] = useState<boolean>(true); // Track global dark/light mode

  // Initialize theme mode. The data-theme attribute is scoped to this page's
  // root div (rendered from state) - it used to be set on documentElement,
  // which leaked the page-local theme across SPA navigation.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Clean up the legacy global attribute from older versions of this page
    document.documentElement.removeAttribute('data-theme');

    // Prefer DOM class to decide current mode
    const hasDarkClass = document.documentElement.classList.contains('dark');
    const savedDarkFlag = localStorage.getItem('darkMode');
    setIsGlobalDarkMode(hasDarkClass || savedDarkFlag === 'true');
  }, []);

  // React immediately to same-tab changes to the 'dark' class
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const target = document.documentElement;
    const observer = new MutationObserver(() => {
      setIsGlobalDarkMode(target.classList.contains('dark'));
    });

    observer.observe(target, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Add this useEffect to load the preference on component mount (add this with other useEffects)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const showEnglish = localStorage.getItem("showEnglishOnFront");
      setShowEnglishOnFront(showEnglish === "true");
      
      const showIcons = localStorage.getItem("showActionIcons");
      // Default to true if not set
      setShowActionIcons(showIcons === null ? true : showIcons === "true");

      // Sound on flip - default on
      setAudioEnabled(localStorage.getItem("quickVocabAudio") !== "false");
      // Sound on back flip too - default off (advanced option, additive to the above)
      setAudioOnBackFlip(localStorage.getItem("quickVocabAudioBackFlip") === "true");
      // Readings (furigana) on card - default on
      setShowReadings(localStorage.getItem("quickVocabReadings") !== "false");
      const storedRomaji = localStorage.getItem("quickVocabRomaji");
      setRomajiPref(storedRomaji === null ? null : storedRomaji === "true");
      setAppearanceOpen(localStorage.getItem("quickVocabAppearanceOpen") === "true");

      // Saved theme choices (applied via the data-theme attr on the page root)
      setDarkTheme(localStorage.getItem("darkTheme") || "nord");
      setLightTheme(localStorage.getItem("lightTheme") || "github-light");
    }
  }, []);

  // Listen for changes to global dark mode (when toggled in Sidebar)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const handleStorageChange = (e: StorageEvent) => {
        if (e.key === "darkMode") {
          setIsGlobalDarkMode(e.newValue === "true");
        }
      };

      window.addEventListener("storage", handleStorageChange);
      return () => window.removeEventListener("storage", handleStorageChange);
    }
  }, []);

  // Add this function to toggle the preference
  const toggleShowEnglishOnFront = () => {
    const newValue = !showEnglishOnFront;
    setShowEnglishOnFront(newValue);
    localStorage.setItem("showEnglishOnFront", newValue.toString());
  };

  const toggleShowActionIcons = () => {
    const newValue = !showActionIcons;
    setShowActionIcons(newValue);
    localStorage.setItem("showActionIcons", newValue.toString());
  };

  const toggleAudioEnabled = () => {
    const newValue = !audioEnabled;
    setAudioEnabled(newValue);
    localStorage.setItem("quickVocabAudio", newValue.toString());
  };

  const toggleAudioOnBackFlip = () => {
    const newValue = !audioOnBackFlip;
    setAudioOnBackFlip(newValue);
    localStorage.setItem("quickVocabAudioBackFlip", newValue.toString());
  };

  const changeDarkTheme = (theme: string) => {
    // Only apply if global dark mode is active
    if (!isGlobalDarkMode) return;

    setDarkTheme(theme);
    localStorage.setItem("darkTheme", theme);
  };

  const changeLightTheme = (theme: string) => {
    // Only apply if global light mode is active
    if (isGlobalDarkMode) return;

    setLightTheme(theme);
    localStorage.setItem("lightTheme", theme);
  };




  // Add this with your other state variables in the Home component
  const [kanjiTextSize, setKanjiTextSize] = useState<string>("text-3xl");

  // Add this useEffect to load the font size preference
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedSize = localStorage.getItem("quickVocabKanjiSize");
      setKanjiTextSize(savedSize || "text-3xl");
    }
  }, []);













  // Load hide-known preference on mount (counts are derived from the store)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const hideKnown = localStorage.getItem(HIDE_KNOWN_WORDS_KEY);
      setHideKnownWords(hideKnown === "true");
    }
  }, []);


  // Keyboard shortcuts handler
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Ignore if user is typing in an input field
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }

      // Close any open modal with Escape
      if (event.key === 'Escape') {
        setShowKeyboardShortcuts(false);
        setModalOpen(false);
        setActionModal(null);
        return;
      }

      // Show keyboard shortcuts with '?'
      if (event.key === '?' || (event.shiftKey && event.key === '/')) {
        event.preventDefault();
        setShowKeyboardShortcuts(true);
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);




  // Save hide known words preference to localStorage
  const toggleHideKnownWords = () => {
    const newValue = !hideKnownWords;
    setHideKnownWords(newValue);
    localStorage.setItem(HIDE_KNOWN_WORDS_KEY, newValue.toString());
  };










  // Guards the example modal against a slow response for a previous word
  // overwriting the currently requested one.
  const exampleRequestIdRef = useRef(0);

  const showExample = (word: string) => {
    const requestId = ++exampleRequestIdRef.current;

    // Pregenerated bank first: instant, no API key needed. The
    // LLM endpoint is only a fallback for words the bank doesn't cover.
    const banked = getBankExample(word);
    if (banked) {
      setModalContent({
        word,
        sentence: banked.jp,
        romaji: banked.romaji || "",
        translation: banked.en || "",
        loading: false,
      });
      setModalOpen(true);
      return;
    }


    setModalContent({
      word,
      sentence: "",
      romaji: "",
      translation: "",
      loading: true,
    });
    setModalOpen(true);

    if (!tokens.idToken) {
      setModalContent({
        word,
        sentence: "Authentication token not available. Please try again.",
        romaji: "",
        translation: "",
        loading: false,
      });
      return;
    }

    makeAuthenticatedRequest("POST", "/llm-api/v1/generate-example", tokens.idToken, { word })
      .then((data) => {
        if (exampleRequestIdRef.current !== requestId) return;
        setModalContent({
          word,
          sentence: data.sentence || "No example available.",
          romaji: data.romaji || "",
          translation: data.translation || "",
          loading: false,
        });
      })
      .catch((error) => {
        if (exampleRequestIdRef.current !== requestId) return;
        console.error("Error fetching example:", error);
        setModalContent({
          word,
          sentence: "Error fetching example sentence.",
          romaji: "",
          translation: "",
          loading: false,
        });
      });
  };































  // Function to close the modal
  const closeModal = () => {
    setModalOpen(false);
  };

  // Move focus into the example modal on open and restore it on close. This also
  // keeps an Escape press from bubbling through an open Review overlay (whose
  // keydown handler would otherwise tear down the whole cram session).
  const exampleCloseRef = useRef<HTMLButtonElement | null>(null);
  const examplePrevFocusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!modalOpen) return;
    examplePrevFocusRef.current = document.activeElement as HTMLElement | null;
    exampleCloseRef.current?.focus();
    return () => {
      examplePrevFocusRef.current?.focus?.();
    };
  }, [modalOpen]);

  // One streak/activity credit per page session, fired on the first real flip
  const activityCreditRef = useRef(false);

  useEffect(() => {
    const updateGlobalTotalClicks = () => {
      if (typeof window !== "undefined") {
        const storedGlobalClicks = localStorage.getItem("globalTotalClicks");
        const totalClicks = storedGlobalClicks
          ? parseInt(storedGlobalClicks)
          : 0;
        setGlobalTotalClicks(totalClicks);

        // Flip sessions count toward the daily streak like every other tool
        if (!activityCreditRef.current && tokensRef.current.idToken) {
          activityCreditRef.current = true;
          makeAuthenticatedRequest("POST", "/f-api/v1/track-activity", tokensRef.current.idToken, {
            activityType: "vocabulary",
            count: 1,
          }).catch(() => {});
        }
      }
    };

    // Initial load
    updateGlobalTotalClicks();

    // Listen for the custom 'globalClicksUpdated' event
    window.addEventListener("globalClicksUpdated", updateGlobalTotalClicks);

    // Cleanup the event listener on component unmount
    return () => {
      window.removeEventListener(
        "globalClicksUpdated",
        updateGlobalTotalClicks
      );
    };
  }, []);



  // When the user is available, fetch tokens.
  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  // -----------------------------
  // Auto-sync: merge-load once on login, debounced push on changes.
  // Replaces the manual Save/Load buttons (which could silently clobber
  // local progress) with a status chip.
  // -----------------------------
  const [syncState, setSyncState] = useState<SyncState>("anon");
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;
  const didInitialSyncRef = useRef(false);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushVocabulary = async () => {
    setSyncState("syncing");
    try {
      await makeAuthenticatedRequest("POST", "/f-api/v1/save-vocabulary", tokensRef.current.idToken, {
        vocabularyData: store.getVocabData(),
        ...(cfg.blobLang ? { lang: cfg.blobLang } : {}),
      });
      setSyncState("synced");
      setLastSyncAt(Date.now());
    } catch (error) {
      console.error("Error auto-saving vocabulary data:", error);
      setSyncState("error");
    }
  };

  // Initial merge-load when the token arrives: server entries fill gaps,
  // counters take the max, local newer changes win - nothing is clobbered.
  useEffect(() => {
    if (!tokens.idToken || didInitialSyncRef.current) return;
    didInitialSyncRef.current = true;
    (async () => {
      setSyncState("syncing");
      try {
        let data: { vocabularyData?: Parameters<typeof store.mergeServerData>[0]; totalFlipCount?: number } | null = null;
        try {
          data = await makeAuthenticatedRequest(
            "GET",
            cfg.blobLang ? `/f-api/v1/get-vocabulary?lang=${cfg.blobLang}` : "/f-api/v1/get-vocabulary",
            tokens.idToken
          );
        } catch (error) {
          // 404 = no cloud copy yet (a new learner): the push below creates it.
          if ((error as { statusCode?: number })?.statusCode !== 404) throw error;
        }
        if (data?.vocabularyData) {
          store.mergeServerData(data.vocabularyData);
        }
        if (data?.totalFlipCount !== undefined) {
          const local = parseInt(localStorage.getItem("globalTotalClicks") || "0", 10);
          const max = Math.max(local, data.totalFlipCount);
          // Guarded: a throw here would skip the initial cloud push below
          try {
            localStorage.setItem("globalTotalClicks", max.toString());
          } catch {
            /* storage full/blocked */
          }
          // No globalClicksUpdated dispatch here: that event means "a real
          // flip happened" (it feeds the once-per-session streak credit)
          setGlobalTotalClicks(max);
        }
        await pushVocabulary();
      } catch (error) {
        console.error("Error loading vocabulary data:", error);
        setSyncState("error");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokens.idToken]);

  // Debounced push whenever the store changes while logged in
  useEffect(() => {
    if (!tokens.idToken || !didInitialSyncRef.current || vocabVersion === 0) return;
    setSyncState((s) => s === "syncing" ? s : "pending");
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(pushVocabulary, 15000);
    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vocabVersion, tokens.idToken]);

  // Best-effort push when the tab is hidden with unsaved changes
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden" && syncState === "pending" && tokensRef.current.idToken) {
        store.flush();
        pushVocabulary();
      }
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncState]);

  // Explicit, confirm-guarded full restore for when the user really wants
  // the server copy (the only remaining destructive path).
  const restoreFromCloud = async () => {
    if (!tokensRef.current.idToken) return;
    if (!window.confirm("Replace the progress on this device with your cloud copy?")) return;
    try {
      const data = await makeAuthenticatedRequest(
        "GET",
        cfg.blobLang ? `/f-api/v1/get-vocabulary?lang=${cfg.blobLang}` : "/f-api/v1/get-vocabulary",
        tokensRef.current.idToken
      );
      if (data?.vocabularyData) {
        store.replaceAll(data.vocabularyData);
        if (data.totalFlipCount !== undefined) {
          try {
            localStorage.setItem("globalTotalClicks", data.totalFlipCount.toString());
          } catch {
            /* storage full/blocked - the restore itself succeeded */
          }
          setGlobalTotalClicks(data.totalFlipCount);
        }
        showToast({ type: "success", message: "Progress restored from cloud" });
      }
    } catch (error) {
      console.error("Error restoring vocabulary data:", error);
      showToast({ type: "error", message: "Error restoring progress" });
    }
  };

  // -----------------------------
  // Word-inventory unification: the /my-knowledge inventory is the canonical
  // known-word store. Hydrate known words from it, and report toggles back.
  // -----------------------------
  const [inventoryKnown, setInventoryKnown] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!tokens.idToken) return;
    getKnownWords(tokens.idToken)
      .then((kw) => setInventoryKnown(new Set(kw.known)))
      .catch(() => {});
  }, [tokens.idToken]);

  // "From your media" deck: high-encounter words from the user's videos and
  // books (lexeme encounters, already excludes known/carded words), served
  // with the same flip mechanic via MiniFlipCard. Logged-in only by design.
  const [mediaWords, setMediaWords] = useState<string[]>([]);
  const [mediaTotal, setMediaTotal] = useState(0);
  const [mediaDeckOpen, setMediaDeckOpen] = useState(false);
  useEffect(() => {
    if (!tokens.idToken || lang !== "ja") return;
    makeAuthenticatedRequest("GET", "/f-api/v1/harvest-candidates?limit=20", tokens.idToken)
      .then((res) => {
        const words: string[] = Array.isArray(res?.words)
          ? res.words.map((w: { word?: string }) => w?.word).filter(Boolean)
          : [];
        setMediaTotal(words.length);
        setMediaWords(words.slice(0, 12));
      })
      .catch(() => {
        /* endpoint unavailable → deck stays hidden */
      });
  }, [tokens.idToken]);

  const reportKnownToInventory = (word: string, isKnown: boolean) => {
    setInventoryKnown((prev) => {
      if (!prev) return prev;
      const next = new Set(prev);
      if (isKnown) next.add(word);
      else next.delete(word);
      return next;
    });
    if (!tokensRef.current.idToken) return;
    writeWordStatus({
      idToken: tokensRef.current.idToken,
      words: [word],
      status: isKnown ? "known" : "clear",
      lang: cfg.statusLang,
      source: "quick_vocab",
    }).catch(() => {});
    // Un-know: also push the blob now - the debounced push dies on SPA
    // navigation, and a server blob still carrying isKnown:true would
    // resurrect the word through the known-words union.
    if (!isKnown) void pushVocabulary();
  };

  // Bulk mark/reset a whole set (words already confirmed by the caller)
  const bulkSetKnown = (words: string[], isKnown: boolean, jlptLevel: string, sTag: string) => {
    // Only count words whose state actually flips toward the daily tally
    const changed = words.filter((w) => (store.getCard(w)?.isKnown ?? false) !== isKnown).length;
    store.updateCards(words, { isKnown, jlptLevel, sTag });
    bumpDailyCounter("known", isKnown ? changed : -changed);
    setInventoryKnown((prev) => {
      if (!prev) return prev;
      const next = new Set(prev);
      words.forEach((w) => isKnown ? next.add(w) : next.delete(w));
      return next;
    });
    if (tokensRef.current.idToken) {
      writeWordStatus({
        idToken: tokensRef.current.idToken,
        words,
        status: isKnown ? "known" : "clear",
        lang: cfg.statusLang,
        source: "quick_vocab",
      }).catch(() => {});
      // Same un-know blob-flush rule as the single-word toggle above.
      if (!isKnown) void pushVocabulary();
    }
    showToast({
      type: "success",
      message: isKnown
        ? `Marked ${changed || words.length} word${(changed || words.length) === 1 ? "" : "s"} as known`
        : `Reset ${changed || words.length} word${(changed || words.length) === 1 ? "" : "s"}`,
      description: isKnown ? "Use “Reset set” in the same menu to undo." : undefined,
    });
  };

  // "Study this set in SRS" - the clone endpoint takes the exact same
  // p_tag/s_tag this page browses (same pattern as StudyLessonActions)
  const cloneSetToSRS = async (p_tag: string, s_tag: string) => {
    if (!tokensRef.current.idToken) return;
    try {
      await makeAuthenticatedRequest(
        "POST",
        "/f-api/v1/clone-static-collection-words",
        tokensRef.current.idToken,
        { userId, collection: "words", p_tag, s_tag }
      );
      showToast({
        type: "success",
        message: "Added to your SRS deck",
        description: "This set is ready in Flashcards.",
        actionUrl: "/japanese/flashcards",
        actionLabel: "Open Flashcards",
      });
    } catch {
      showToast({
        type: "error",
        message: "Could not add to SRS",
        description: "Something went wrong - please try again.",
      });
    }
  };





  // Add this with your other state variables in the Home component
  const [selectedFont, setSelectedFont] = useState<string>("default");

  // The picked card face's stylesheet, once (the cards and the 漢 preview use it).
  useEffect(() => {
    const face = CARD_FONTS.find((f) => f.id === selectedFont)?.face;
    if (face) loadWebFont(face);
  }, [selectedFont]);

  // Add this useEffect to load the font preference
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedFont = localStorage.getItem("quickVocabFont");
      setSelectedFont(savedFont || "default");
    }
  }, []);

  // Familiarity-heat appearance: how the flip-count tint colours (palette) and how
  // strong it reads (strength). Defaults reproduce the shipped look.
  const [heatStrength, setHeatStrength] = useState<string>("normal");
  const [heatPalette, setHeatPalette] = useState<string>("spectrum");
  useEffect(() => {
    if (typeof window !== "undefined") {
      setHeatStrength(localStorage.getItem("quickVocabHeatStrength") || "normal");
      setHeatPalette(localStorage.getItem("quickVocabHeatPalette") || "spectrum");
    }
  }, []);
  const changeHeatStrength = (v: string) => {
    setHeatStrength(v);
    localStorage.setItem("quickVocabHeatStrength", v);
  };
  const changeHeatPalette = (v: string) => {
    setHeatPalette(v);
    localStorage.setItem("quickVocabHeatPalette", v);
  };































  return (
    <QvContext.Provider value={{ lang, cfg }}>
    <div
      // Page-local theme: the 27 color themes apply to this subtree only.
      // Attribute appears after mount so SSR/first paint can't flash the
      // wrong theme; html.dark still drives the dark: variants as usual.
      data-theme={isClient ? (isGlobalDarkMode ? darkTheme : lightTheme) : undefined}
      // isolate: make this a stacking context so every in-page z-index (the
      // sticky tab bar, card/toolbar dropdowns, modals) stays contained and the
      // whole page sits below the app's expanded mobile menu overlay (z-40).
      className="isolate container mx-auto p-4 min-h-screen bg-[var(--bg-primary)]"
      style={{
        // Seigaiha (青海波) wave texture - subtle brand pattern over the theme
        // surface. A muted blue-gray at 0.15 opacity reads on both light and
        // dark themes without competing with the cards.
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 28' width='56' height='28'%3E%3Cpath fill='%238fabb9' fill-opacity='0.15' d='M56 26v2h-7.75c2.3-1.27 4.94-2 7.75-2zm-26 2a2 2 0 1 0-4 0h-4.09A25.98 25.98 0 0 0 0 16v-2c.67 0 1.34.02 2 .07V14a2 2 0 0 0-2-2v-2a4 4 0 0 1 3.98 3.6 28.09 28.09 0 0 1 2.8-3.86A8 8 0 0 0 0 6V4a9.99 9.99 0 0 1 8.17 4.23c.94-.95 1.96-1.83 3.03-2.63A13.98 13.98 0 0 0 0 0h7.75c2 1.1 3.73 2.63 5.1 4.45 1.12-.72 2.3-1.37 3.53-1.93A20.1 20.1 0 0 0 14.28 0h2.7c.45.56.88 1.14 1.29 1.74 1.3-.48 2.63-.87 4-1.15-.11-.2-.23-.4-.36-.59H26v.07a28.4 28.4 0 0 1 4 0V0h4.09l-.37.59c1.38.28 2.72.67 4.01 1.15.4-.6.84-1.18 1.3-1.74h2.69a20.1 20.1 0 0 0-2.1 2.52c1.23.56 2.41 1.2 3.54 1.93A16.08 16.08 0 0 1 48.25 0H56c-4.58 0-8.65 2.2-11.2 5.6 1.07.8 2.09 1.68 3.03 2.63A9.99 9.99 0 0 1 56 4v2a8 8 0 0 0-6.77 3.74c1.03 1.2 1.97 2.5 2.79 3.86A4 4 0 0 1 56 10v2a2 2 0 0 0-2 2.07 28.4 28.4 0 0 1 2-.07v2c-9.2 0-17.3 4.78-21.91 12H30zM7.75 28H0v-2c2.81 0 5.46.73 7.75 2zM56 20v2c-5.6 0-10.65 2.3-14.28 6h-2.7c4.04-4.89 10.15-8 16.98-8zm-39.03 8h-2.69C10.65 24.3 5.6 22 0 22v-2c6.83 0 12.94 3.11 16.97 8zm15.01-.4a28.09 28.09 0 0 1 2.8-3.86 8 8 0 0 0-13.55 0c1.03 1.2 1.97 2.5 2.79 3.86a4 4 0 0 1 7.96 0zm14.29-11.86c1.3-.48 2.63-.87 4-1.15a25.99 25.99 0 0 0-44.55 0c1.38.28 2.72.67 4.01 1.15a21.98 21.98 0 0 1 36.54 0zm-5.43 2.71c1.13-.72 2.3-1.37 3.54-1.93a19.98 19.98 0 0 0-32.76 0c1.23.56 2.41 1.2 3.54 1.93a15.98 15.98 0 0 1 25.68 0zm-4.67 3.78c.94-.95 1.96-1.83 3.03-2.63a13.98 13.98 0 0 0-22.4 0c1.07.8 2.09 1.68 3.03 2.63a9.99 9.99 0 0 1 16.34 0z'%3E%3C/path%3E%3C/svg%3E")`,
      }}
    >
      <div className="max-w-4xl mx-auto p-5">
        <div className="flex items-center justify-between gap-2 mb-2 mt-4 flex-wrap">
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            {QV_TITLE[lang]}
          </h1>
        </div>
        <p className="text-[var(--text-secondary)] text-sm mb-3">
          Tap a card to flip it and hear the word. Know it? Mark it with the
          checkmark and it disappears while &ldquo;Hide Known&rdquo; is on.
        </p>

        <details className="mb-1">
          <summary className="cursor-pointer text-[var(--text-secondary)] text-sm font-medium">
            More Info
          </summary>
          <div className="mt-2">
            <p className="text-[var(--text-secondary)] text-sm">
              Full vocabulary lists for JLPT N5–N1 in sets of 100 words, made
              for fast review - no scheduling, no setup. For spaced repetition,
              use the{" "}
              <Link
                href="/japanese/flashcards"
                className="text-[var(--accent-primary)] hover:text-[var(--accent-secondary)]"
              >
                SRS flashcards
              </Link>
              .
            </p>
            <p className="text-[var(--text-secondary)] text-sm mt-2">
              Source:&nbsp;
              <a
                href="https://www.tanos.co.uk/jlpt/"
                className="text-[var(--accent-primary)] hover:text-[var(--accent-secondary)] visited:text-purple-600 dark:visited:text-[#b48ead]"
                target="_blank"
                rel="noopener noreferrer"
              >
                Tanos.co.uk
              </a>
            </p>
          </div>
        </details>
      </div>




      {isClient ? (
        <>
          {/* ===== COMPACT CONTROL BAR ===== */}
          <div className="max-w-4xl mx-auto px-3 py-2">
            {/* Main Controls Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              {/* Toggle Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={toggleHideKnownWords}
                  aria-pressed={hideKnownWords}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    hideKnownWords
                      ? "bg-[color-mix(in_srgb,var(--accent-secondary)_20%,transparent)] text-[var(--accent-primary)] ring-1 ring-[var(--accent-secondary)]" 
                      : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                  }`}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d={hideKnownWords ? "M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" : "M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178zM15 12a3 3 0 11-6 0 3 3 0 016 0z"} />
                  </svg>
                  Hide Known
                </button>
                <button
                  onClick={toggleShowEnglishOnFront}
                  aria-pressed={showEnglishOnFront}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    showEnglishOnFront
                      ? "bg-[color-mix(in_srgb,var(--accent-secondary)_20%,transparent)] text-[var(--accent-primary)] ring-1 ring-[var(--accent-secondary)]" 
                      : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                  }`}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 21l5.25-11.25L21 21m-9-3h7.5M3 5.621a48.474 48.474 0 016-.371m0 0c1.12 0 2.233.038 3.334.114M9 5.25V3m3.334 2.364C11.176 10.658 7.69 15.08 3 17.502m9.334-12.138c.896.061 1.785.147 2.666.257m-4.589 8.495a18.023 18.023 0 01-3.827-5.802" />
                  </svg>
                  English
                </button>
                <button
                  onClick={() => {
                    const v = !showReadings;
                    setShowReadings(v);
                    localStorage.setItem("quickVocabReadings", v.toString());
                  }}
                  aria-pressed={showReadings}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    showReadings
                      ? "bg-[color-mix(in_srgb,var(--accent-secondary)_20%,transparent)] text-[var(--accent-primary)] ring-1 ring-[var(--accent-secondary)]" 
                      : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                  }`}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
                  </svg>
                  Readings
                </button>
                <button
                  onClick={toggleAudioEnabled}
                  aria-pressed={audioEnabled}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    audioEnabled
                      ? "bg-[color-mix(in_srgb,var(--accent-secondary)_20%,transparent)] text-[var(--accent-primary)] ring-1 ring-[var(--accent-secondary)]"
                      : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                  }`}
                  title={audioEnabled ? "Sound on flip: on" : "Sound on flip: off"}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                    {audioEnabled ? (
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
                    ) : (
                      <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 9.75L19.5 12m0 0l2.25 2.25M19.5 12l2.25-2.25M19.5 12l-2.25 2.25m-10.5-6l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
                    )}
                  </svg>
                  <span className="hidden sm:inline">Sound</span>
                </button>
                <button
                  onClick={toggleShowActionIcons}
                  aria-pressed={showActionIcons}
                  title={showActionIcons ? "Card action icons: on" : "Card action icons: off"}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                    showActionIcons
                      ? "bg-[color-mix(in_srgb,var(--accent-secondary)_20%,transparent)] text-[var(--accent-primary)] ring-1 ring-[var(--accent-secondary)]" 
                      : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                  }`}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  <span className="hidden sm:inline">Actions</span>
                </button>
                <button
                  onClick={() => setShowKeyboardShortcuts(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)] transition-all"
                  title="Keyboard Shortcuts"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 7.5l3 2.25-3 2.25m4.5 0h3m-9 8.25h13.5A2.25 2.25 0 0021 18V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v12a2.25 2.25 0 002.25 2.25z" />
                  </svg>
                  <span className="hidden sm:inline">Keys</span>
                </button>
              </div>

              {/* Stats Badge - hidden until there is anything to show */}
              <ClientOnly>
                {((Object.values(knownWordCounts) as number[]).reduce((a, b) => a + b, 0) > 0 ||
                  globalTotalClicks > 0) && (
                <div className="flex items-center gap-3 px-3 py-1.5 bg-[var(--bg-secondary)] rounded-full">
                  <div className="flex items-center gap-1.5 text-xs">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5 text-[var(--success)]">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span className="font-semibold text-[var(--text-primary)]">{String(Object.values(knownWordCounts).reduce((a: number, b: number) => a + b, 0))}</span>
                    <span className="text-[var(--text-muted)]">/ {String(Object.values(TOTAL_WORDS).reduce((a, b) => a + b, 0))}</span>
                  </div>
                  <div className="h-4 w-px bg-[var(--border-color)]"></div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5 text-[var(--accent-primary)]">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
                    </svg>
                    <span className="font-semibold text-[var(--text-primary)]">{String(globalTotalClicks)}</span>
                  </div>
                  {(getDailyCounter("flips") > 0 || getDailyCounter("known") > 0) && (
                    <>
                      <div className="h-4 w-px bg-[var(--border-color)]"></div>
                      <div className="flex items-center gap-1 text-xs" title="Today: flips · newly known">
                        <span className="text-[var(--text-muted)]">Today</span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {String(getDailyCounter("flips"))}
                        </span>
                        <span className="text-[var(--success)]">
                          +{String(getDailyCounter("known"))}
                        </span>
                      </div>
                    </>
                  )}
                </div>
                )}
              </ClientOnly>
            </div>

            {/* Collapsible Settings Panel - closed by default, remembers state */}
            <details
              className="group"
              open={appearanceOpen}
              onToggle={(e) => {
                const isOpen = (e.target as HTMLDetailsElement).open;
                setAppearanceOpen(isOpen);
                localStorage.setItem("quickVocabAppearanceOpen", isOpen.toString());
              }}
            >
              <summary className="cursor-pointer flex items-center gap-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75" />
                </svg>
                <span>Customize appearance</span>
                <svg className="w-3 h-3 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </summary>

              <div className="mt-3 p-3 bg-[color-mix(in_srgb,var(--bg-secondary)_60%,transparent)] rounded-lg border border-[color-mix(in_srgb,var(--border-color)_60%,transparent)] space-y-3">
                {/* Font & Size Row */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4 text-[var(--text-muted)]">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12H12m-8.25 5.25h16.5" />
                    </svg>
                    <select
                      style={cfg.jaExtras ? undefined : { display: "none" }} // the card fonts are Japanese typefaces
                      value={selectedFont}
                      onChange={(e) => {
                        const newFont = e.target.value;
                        setSelectedFont(newFont);
                        localStorage.setItem("quickVocabFont", newFont);
                      }}
                      className="text-xs border border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] rounded-md px-2 py-1 focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
                    >
                      {CARD_FONTS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-1">
                    {[
                      { size: "text-2xl", label: "S" },
                      { size: "text-3xl", label: "M" },
                      { size: "text-4xl", label: "L" },
                      { size: "text-5xl", label: "XL" }
                    ].map(({ size, label }) => (
                      <button
                        key={size}
                        onClick={() => {
                          setKanjiTextSize(size);
                          localStorage.setItem("quickVocabKanjiSize", size);
                        }}
                        className={`w-7 h-7 rounded text-xs font-medium transition-all ${
                          kanjiTextSize === size 
                            ? "bg-[var(--accent-primary)] text-[var(--on-accent-primary)]"
                            : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <span className={`${kanjiTextSize} text-[var(--text-primary)]`} style={fontStyleFor(selectedFont)}>漢</span>
                </div>

                {/* Theme Selector */}
                {isGlobalDarkMode ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[var(--text-muted)]">Theme:</span>
                    {[
                      { id: "nord", colors: ["#2e3440", "#88c0d0", "#5e81ac"] },
                      { id: "dracula", colors: ["#282a36", "#bd93f9", "#ff79c6"] },
                      { id: "tokyo-night", colors: ["#1a1b26", "#7aa2f7", "#7dcfff"] },
                      { id: "catppuccin", colors: ["#1e1e2e", "#89b4fa", "#cba6f7"] },
                      { id: "gruvbox", colors: ["#282828", "#83a598", "#d3869b"] },
                      { id: "one-dark", colors: ["#282c34", "#61afef", "#c678dd"] },
                      { id: "solarized", colors: ["#002b36", "#268bd2", "#2aa198"] },
                      { id: "material", colors: ["#263238", "#82aaff", "#c792ea"] },
                      { id: "ayu", colors: ["#0a0e14", "#59c2ff", "#d2a6ff"] },
                      { id: "monokai", colors: ["#2d2a2e", "#ffd866", "#ff6188"] },
                      { id: "github-dark", colors: ["#0d1117", "#58a6ff", "#a371f7"] },
                      { id: "palenight", colors: ["#292d3e", "#82aaff", "#c792ea"] },
                      { id: "cobalt2", colors: ["#193549", "#ffc600", "#ff0088"] },
                      { id: "synthwave", colors: ["#262335", "#f92aad", "#72f1b8"] },
                      { id: "night-owl", colors: ["#011627", "#82aaff", "#c792ea"] },
                    ].map((theme) => (
                      <button
                        key={theme.id}
                        onClick={() => changeDarkTheme(theme.id)}
                        className={`flex gap-0.5 p-1 rounded transition-all ${
                          darkTheme === theme.id ? "ring-2 ring-[#88c0d0] ring-offset-1 ring-offset-[#2e3440]" : "hover:scale-110"
                        }`}
                        title={theme.id}
                      >
                        {theme.colors.map((c, i) => (
                          <div key={i} className="w-3 h-3 rounded-sm" style={{ backgroundColor: c }} />
                        ))}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-gray-500">Theme:</span>
                    {[
                      { id: "github-light", colors: ["#ffffff", "#0969da", "#8250df"] },
                      { id: "solarized-light", colors: ["#fdf6e3", "#268bd2", "#859900"] },
                      { id: "one-light", colors: ["#fafafa", "#4078f2", "#a626a4"] },
                      { id: "ayu-light", colors: ["#fafafa", "#399ee6", "#86b300"] },
                      { id: "material-light", colors: ["#fafafa", "#2196f3", "#4caf50"] },
                      { id: "catppuccin-latte", colors: ["#eff1f5", "#1e66f5", "#8839ef"] },
                      { id: "gruvbox-light", colors: ["#fbf1c7", "#458588", "#b16286"] },
                      { id: "tokyo-night-day", colors: ["#e6e7ee", "#2e7de9", "#b15c00"] },
                      { id: "nord-light", colors: ["#eceff4", "#5e81ac", "#88c0d0"] },
                      { id: "vscode-light-plus", colors: ["#ffffff", "#007acc", "#d67e00"] },
                      { id: "tomorrow-light", colors: ["#ffffff", "#4271ae", "#8959a8"] },
                      { id: "monokai-light", colors: ["#f5f4f1", "#66d9ef", "#ae81ff"] },
                    ].map((theme) => (
                      <button
                        key={theme.id}
                        onClick={() => changeLightTheme(theme.id)}
                        className={`flex gap-0.5 p-1 rounded border transition-all ${
                          lightTheme === theme.id ? "ring-2 ring-blue-400 ring-offset-1" : "border-gray-200 hover:scale-110"
                        }`}
                        title={theme.id}
                      >
                        {theme.colors.map((c, i) => (
                          <div key={i} className="w-3 h-3 rounded-sm border border-gray-200" style={{ backgroundColor: c }} />
                        ))}
                      </button>
                    ))}
                  </div>
                )}

                {/* Romanisation in the example modal. A settings row, not a
                    control-bar pill: it is a set-once preference, and the bar
                    is already carrying five toggles. */}
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-[var(--text-muted)]">
                    {cfg.jaExtras ? "Romaji" : "Romanisation"}:
                  </span>
                  <div className="flex items-center gap-1">
                    {[
                      [true, "On"],
                      [false, "Off"],
                    ].map(([val, label]) => (
                      <button
                        key={String(val)}
                        onClick={() => {
                          if (showRomaji !== val) toggleRomaji();
                        }}
                        aria-pressed={showRomaji === val}
                        className={`px-2 h-7 rounded text-xs font-medium transition-all ${
                          showRomaji === val
                            ? "bg-[var(--accent-primary)] text-[var(--on-accent-primary)]"
                            : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                        }`}
                      >
                        {label as string}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {cfg.jaExtras
                      ? "Example sentences show furigana above the kanji"
                      : "Shown under the example sentence"}
                  </span>
                </div>

                {/* Familiarity heat - how the flip-count tint colours + how strong it reads */}
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-[var(--text-muted)]">Progress heat:</span>
                  <div className="flex items-center gap-1">
                    {HEAT_STRENGTH_ORDER.map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => changeHeatStrength(val)}
                        aria-pressed={heatStrength === val}
                        className={`px-2 h-7 rounded text-xs font-medium transition-all ${
                          heatStrength === val
                            ? "bg-[var(--accent-primary)] text-[var(--on-accent-primary)]"
                            : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div
                    className={`flex items-center gap-1.5 transition-opacity ${
                      heatStrength === "off" ? "opacity-40 pointer-events-none" : ""
                    }`}
                  >
                    {HEAT_ORDER.map((id) => (
                      <button
                        key={id}
                        onClick={() => changeHeatPalette(id)}
                        title={`${id} palette`}
                        aria-label={`${id} palette`}
                        className={`h-6 w-10 rounded transition-all ${
                          heatPalette === id
                            ? "ring-2 ring-[var(--accent-primary)] ring-offset-1 ring-offset-[var(--bg-card)]"
                            : "opacity-80 hover:scale-105"
                        }`}
                        style={{ background: heatGradientCss(id) }}
                      />
                    ))}
                  </div>
                </div>

                {/* Sound on back flip - additive to the main Sound toggle above;
                    meaningless (and disabled) once that one is off */}
                <div
                  className={`flex items-center gap-2 transition-opacity ${
                    !audioEnabled ? "opacity-40 pointer-events-none" : ""
                  }`}
                >
                  <span className="text-xs text-[var(--text-muted)]">Sound on back flip too:</span>
                  <button
                    onClick={toggleAudioOnBackFlip}
                    aria-pressed={audioOnBackFlip}
                    disabled={!audioEnabled}
                    className={`px-2.5 h-7 rounded text-xs font-medium transition-all ${
                      audioOnBackFlip
                        ? "bg-[var(--accent-primary)] text-[var(--on-accent-primary)]"
                        : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                    }`}
                  >
                    {audioOnBackFlip ? "On" : "Off"}
                  </button>
                </div>

                {/* Voice: Japanese only - one clip set per voice under public/audio/tanos_* */}
                {cfg.jaExtras && (
                  <div
                    className={`flex flex-wrap items-center gap-2 transition-opacity ${
                      !audioEnabled ? "opacity-40 pointer-events-none" : ""
                    }`}
                  >
                    <span className="text-xs text-[var(--text-muted)]">Voice:</span>
                    {QV_VOICES.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => setQvVoice(v.id)}
                        aria-pressed={voice === v.id}
                        disabled={!audioEnabled}
                        title={v.credit ?? `${v.label} voice`}
                        className={`px-2.5 h-7 rounded text-xs font-medium transition-all ${
                          voice === v.id
                            ? "bg-[var(--accent-primary)] text-[var(--on-accent-primary)]"
                            : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                    {QV_VOICES.find((v) => v.id === voice)?.credit && (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {QV_VOICES.find((v) => v.id === voice)?.credit}
                      </span>
                    )}
                  </div>
                )}

              </div>
            </details>

            {/* Sync status & timer - progress syncs automatically while logged in */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mt-2 pt-2 border-t border-[color-mix(in_srgb,var(--border-color)_50%,transparent)] text-[11px] text-[var(--text-muted)]">
              <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      syncState === "error" ? "font-medium text-[var(--error)]" : ""
                    }`}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth={1.5}
                      stroke="currentColor"
                      className={`w-3.5 h-3.5 ${syncState === "synced" ? "text-[var(--success)]" : ""}`}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15a4.5 4.5 0 004.5 4.5H18a3.75 3.75 0 001.332-7.257 3 3 0 00-3.758-3.848 5.25 5.25 0 00-10.233 2.33A4.502 4.502 0 002.25 15z" />
                    </svg>
                    {syncState === "syncing" && "Syncing…"}
                    {syncState === "pending" && "Unsaved changes"}
                    {syncState === "error" && "Sync failed"}
                    {syncState === "synced" &&
                      `Synced${lastSyncAt ? (Date.now() - lastSyncAt < 90000 ? " · just now" : ` · ${Math.round((Date.now() - lastSyncAt) / 60000)}m ago`) : ""}`}
                    {syncState === "anon" && "Sync"}
                  </span>
                  {syncState === "error" && (
                    <button
                      onClick={pushVocabulary}
                      className="text-[var(--accent-primary)] hover:text-[var(--accent-secondary)]"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    onClick={restoreFromCloud}
                    className="hover:text-[var(--accent-primary)] hover:underline underline-offset-2 transition-colors"
                    title="Replace this device's progress with the cloud copy"
                  >
                    Restore from cloud
                  </button>
                </div>
              <div className="flex items-center gap-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <PageTimer />
              </div>
            </div>

            {/* Font CSS */}
            <style dangerouslySetInnerHTML={{
              __html: `
                .qv-chip-row { scrollbar-width: none; -ms-overflow-style: none; }
                .qv-chip-row::-webkit-scrollbar { display: none; }
              `
            }} />
          </div>

          {/* Anonymous investment nudge - inline row, never a modal */}

          {/* "From your media" deck - words met in the user's videos/books,
              flipped with the exact same mechanic (MiniFlipCard). */}
          {mediaWords.length >= 3 && (
            <div className="mb-4">
              <button
                onClick={() => setMediaDeckOpen((o) => !o)}
                aria-expanded={mediaDeckOpen}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] transition-colors"
              >
                <span aria-hidden>✦</span>
                From your media ({mediaTotal})
                <span aria-hidden className={`transition-transform ${mediaDeckOpen ? "rotate-180" : ""}`}>▾</span>
              </button>
              {mediaDeckOpen && (
                <>
                  <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {mediaWords.map((w) => (
                      <MiniFlipCard
                        key={w}
                        bare
                        word={w}
                        dictionary={w}
                        source="quick_vocab"
                        onMarkKnown={() => {
                          if (!tokensRef.current.idToken) return;
                          writeWordStatus({
                            idToken: tokensRef.current.idToken,
                            words: [w],
                            status: "known",
                            source: "quick_vocab",
                          }).catch(() => {});
                        }}
                      />
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                    Words you’ve met {mediaTotal > mediaWords.length ? `(${mediaWords.length} of ${mediaTotal} shown) ` : ""}in your videos and books but haven’t studied yet - flip to learn, check to mark known.
                  </p>
                </>
              )}
            </div>
          )}

          <TabComponent
            hideKnownWords={hideKnownWords}
            onToggleHideKnown={toggleHideKnownWords}
            knownWordCounts={knownWordCounts}
            totalWords={TOTAL_WORDS}
            showEnglishOnFront={showEnglishOnFront}
            selectedFont={selectedFont}
            kanjiTextSize={kanjiTextSize}
            showActionIcons={showActionIcons}
            showReadings={showReadings}
            audioEnabled={audioEnabled}
            audioOnBackFlip={audioOnBackFlip}
            heatPalette={heatPalette}
            heatStrength={heatStrength}
            inventoryKnown={inventoryKnown}
            onCardAction={(word, type) => {
              setActionModal({ word, type });
            }}
            onShowExample={showExample}
            onReportKnown={reportKnownToInventory}
            onBulkKnown={bulkSetKnown}
            onCloneSet={cloneSetToSRS}
          />
        </>
      ) : (
        <div className="flex justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-blue-500"></div>
        </div>
      )}

      {/* Keyboard Shortcuts Modal */}
      <KeyboardShortcutsModal
        isOpen={showKeyboardShortcuts}
        onClose={() => setShowKeyboardShortcuts(false)}
      />

      {/* Milestone celebration - share card for a freshly crossed threshold */}
      {milestoneCards && (
        <ShareCardModal cards={milestoneCards} onClose={closeMilestone} />
      )}

      {/* "Seen in your media" - immersion encounters for this card's word */}
      <WildEncountersModal
          word={actionModal?.word || ""}
          isOpen={actionModal?.type === "wild"}
          idToken={tokens.idToken}
          lang={cfg.statusLang}
          onClose={() => setActionModal(null)}
        />

      {/* Card action modals - one hoisted instance per type (was 4 per card) */}
      <KanjiBreakdownModal
        word={actionModal?.word || ""}
        isOpen={actionModal?.type === "kanji"}
        onClose={() => setActionModal(null)}
      />
      <SynonymsModal
        word={actionModal?.word || ""}
        isOpen={actionModal?.type === "synonyms"}
        onClose={() => setActionModal(null)}
      />
      <ConjugationModal
        word={actionModal?.word || ""}
        isOpen={actionModal?.type === "conjugations"}
        onClose={() => setActionModal(null)}
      />
      <CollocationsModal
        word={actionModal?.word || ""}
        isOpen={actionModal?.type === "collocations"}
        onClose={() => setActionModal(null)}
      />













      {/* Example Sentence Modal */}
      {modalOpen && (
        <div
          // z-[70] so it sits above the full-screen Review overlay (z-[60]),
          // from which the example button can be triggered
          className="fixed inset-0 bg-black bg-opacity-50 z-[70] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Example sentence for ${modalContent.word}`}
          data-qv-example-modal
          onClick={closeModal}
        >
          <div
            className="bg-[var(--bg-card)] rounded-lg shadow-xl max-w-md w-full p-6 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              ref={exampleCloseRef}
              onClick={closeModal}
              className="absolute top-2 right-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Close"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-6 w-6"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>

            <h3 className="text-lg font-semibold mb-2 text-[var(--text-primary)]">
              Example with &ldquo;{modalContent.word}&rdquo;
            </h3>

            {modalContent.loading ? (
              <div className="flex justify-center items-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-[var(--accent-primary)]"></div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3 bg-[color-mix(in_srgb,var(--accent-secondary)_15%,transparent)] rounded-lg">
                  <p
                    lang={htmlLang(lang)}
                    className={`text-lg font-medium text-[var(--text-primary)] ${
                      exampleFurigana ? "leading-loose" : ""
                    }`}
                  >
                    {exampleFurigana ? (
                      // Split on the annotated text, not the plain sentence, so
                      // the studied word keeps its reading while being accented.
                      splitAnnotated(exampleFurigana, modalContent.word).map((part, i) => (
                        <Furi
                          key={i}
                          text={part.text}
                          className={
                            part.match
                              ? "text-[var(--accent-primary)] font-semibold"
                              : undefined
                          }
                        />
                      ))
                    ) : modalContent.word && modalContent.sentence.includes(modalContent.word) ? (
                      modalContent.sentence.split(modalContent.word).map((part, i, arr) => (
                        <React.Fragment key={i}>
                          {part}
                          {i < arr.length - 1 && (
                            <span className="text-[var(--accent-primary)] font-semibold">
                              {modalContent.word}
                            </span>
                          )}
                        </React.Fragment>
                      ))
                    ) : (
                      modalContent.sentence
                    )}
                  </p>
                  {showRomaji && modalContent.romaji && (
                    <p className="text-sm text-[var(--text-muted)] mt-1">
                      {modalContent.romaji}
                    </p>
                  )}
                </div>

                {modalContent.translation && (
                  <div className="p-3 bg-[color-mix(in_srgb,var(--success)_15%,transparent)] rounded-lg">
                    <p className="font-medium text-[var(--text-primary)]">Translation:</p>
                    <p className="text-[var(--text-secondary)]">{modalContent.translation}</p>
                  </div>
                )}

              </div>
            )}
          </div>
        </div>
      )}


    </div>
    </QvContext.Provider>
  );
}















// -----------------------------
// HiraganaCard Component (backed by the vocabStore)
// -----------------------------
interface HiraganaCardProps {
  kanji: string;
  reading: string;
  en: string;
  k_audio: string;
  showReadings: boolean;
  jlptLevel: string;
  sTag: string;
  showEnglishOnFront: boolean;
  selectedFont: string;
  kanjiTextSize: string;
  showActionIcons: boolean;
  audioEnabled: boolean;
  audioOnBackFlip: boolean;
  heatPalette: string;
  heatStrength: string;
  meta?: WordMeta;
  isFocused: boolean;
  onFocus: () => void;
  onToggleKnown: (kanji: string, isKnown: boolean) => void;
  onAction: (type: "kanji" | "synonyms" | "conjugations" | "collocations" | "example" | "wild") => void;
  /** The word's state elsewhere on Hanabira (SRS, mining): a quiet dot from Learning up, a red ring for a leech. */
  wordState?: WordState;
}

const HiraganaCard: React.FC<HiraganaCardProps> = ({
  kanji,
  reading,
  en,
  k_audio,
  showReadings,
  jlptLevel,
  sTag,
  showEnglishOnFront,
  selectedFont,
  kanjiTextSize,
  showActionIcons,
  audioEnabled,
  audioOnBackFlip,
  heatPalette,
  heatStrength,
  meta,
  isFocused,
  onFocus,
  onToggleKnown,
  onAction,
  wordState
}) => {
  const { lang, cfg } = useQv();
  const displayWord = kanji;
  const wordLang = htmlLang(lang);
  const store = cfg.store;
  const [isFlipped, setIsFlipped] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  // The back face (a permanent rotateY(180deg) inside a preserve-3d context)
  // costs every card its own GPU layer - ~200 extra layers on a 100-card set,
  // a real load on phones. Mount it only while the card is flipped, and keep
  // it through the flip-back animation (300ms) so the turn still shows it.
  const [backMounted, setBackMounted] = useState(false);
  useEffect(() => {
    if (isFlipped) {
      setBackMounted(true);
      return;
    }
    const t = setTimeout(() => setBackMounted(false), 350);
    return () => clearTimeout(t);
  }, [isFlipped]);
  const showBack = isFlipped || backMounted;
  // Pitch drawn on the reading when the reading is one kana form; readings
  // listing alternatives ("きゅう / く") keep the corner number instead.
  const pitch =
    meta?.pitch && reading && reading !== kanji && /^[ぁ-ゖァ-ヺー]+$/.test(reading)
      ? pitchFromAccentString(reading, meta.pitch)
      : null;

  // All persistent card state lives in the vocab store (parsed once per page,
  // not once per card) - this hook re-renders only when THIS word's entry changes.
  const card = store.useCard(kanji);
  const flipCount = card?.flipCount ?? 0;
  const streak = card?.streak ?? 0;
  const lastFlipDate = card?.lastFlipDate ?? null;
  const isKnown = card?.isKnown ?? false;

  // Familiarity heat: a faint pastel tint that shifts hue + deepens as the word
  // is revisited (see familiarityTint). Rendered as a translucent overlay so it
  // never clobbers the hover / known-border / focus states beneath it.
  const heatTint = familiarityTint(flipCount, heatPalette, heatStrength);
  const heatOverlay = heatTint ? (
    <div
      className="absolute inset-0 rounded-lg pointer-events-none"
      style={{ backgroundColor: heatTint }}
      aria-hidden="true"
    />
  ) : null;

  const fontStyle = fontStyleFor(selectedFont);

  const openWordRelations = () =>
    window.open(`/word-relations?word=${encodeURIComponent(kanji)}&language=Japanese`, "_blank", "noopener,noreferrer");
  const openDictionary = () =>
    window.open(`https://www.japandict.com/?s=${encodeURIComponent(kanji)}`, "_blank", "noopener,noreferrer");

  // Function to toggle the "known" status
  const toggleKnown = (e: React.MouseEvent) => {
    e.stopPropagation();
    const newKnownStatus = !isKnown;
    store.updateCard(kanji, { isKnown: newKnownStatus, jlptLevel, sTag });
    bumpDailyCounter("known", newKnownStatus ? 1 : -1);

    // Log activity to backend
    if (newKnownStatus) {
      vocabularyActivityLogger.logMarkedKnown(kanji, jlptLevel, { lang });
    } else {
      vocabularyActivityLogger.logMarkedUnknown(kanji, jlptLevel, { lang });
    }

    try {
      onToggleKnown(kanji, newKnownStatus);
    } catch (_) {}
  };

  // Function to play audio (shared element - no overlap, 404-safe, per-language fallback)
  const playAudio = () => playWordAudio(k_audio, kanji, cfg.audioFallback(kanji));

  // Handle card click event
  const handleCardClick = () => {
    const revealing = !isFlipped;
    setIsFlipped(!isFlipped);
    setShowMoreMenu(false);
    // Play when revealing the answer, and on the back flip too if that's enabled
    if (audioEnabled && (revealing || audioOnBackFlip)) playAudio();

    // ONE counting rule across the platform: a flip is counted when the answer
    // is revealed, so a reveal+close cycle counts once. ReviewMode, MiniFlipCard
    // and the main flashcard deck already counted this way; this grid was the
    // last surface counting both directions, which made its flipCount - and the
    // dashboard's flip total - twice everyone else's for the same study.
    if (!revealing) return;

    const newFlipCount = (store.getCard(kanji)?.flipCount ?? 0) + 1;
    const today = new Date().toDateString();
    // Don't write jlptLevel/sTag on a plain flip: a word shared across two levels
    // would otherwise have its "known" credit re-attributed to whichever level it
    // was last flipped in. toggleKnown/bulk set the level when it actually matters.
    const patch: { flipCount: number; streak?: number; lastFlipDate?: string } = {
      flipCount: newFlipCount,
    };
    // Count distinct days this card is revealed (surfaced as "N days" on the back -
    // a revisit counter, not a consecutive streak; never resets on a skipped day).
    if (lastFlipDate !== today) {
      patch.streak = streak + 1;
      patch.lastFlipDate = today;
    }
    store.updateCard(kanji, patch);
    bumpGlobalClicks();
    vocabularyActivityLogger.logCardFlip(kanji, jlptLevel, { lang, source: 'quick_vocab' });
  };

  // Keyboard interaction on the card itself (real focus, no global listener):
  // Space/Enter flip, 1-7 trigger the card actions in menu order.
  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      // Held-key auto-repeat would fire dozens of flips (and logged card_flip
      // events) per second - only respond to the initial press
      if (event.repeat) return;
      handleCardClick();
      return;
    }
    if (event.key >= "1" && event.key <= "7") {
      event.preventDefault();
      // Only Japanese has the full action set; elsewhere only 6 (example).
      if (!cfg.jaExtras) {
        if (event.key === "6") onAction("example");
        return;
      }
      const actions = [
        () => onAction("kanji"),        // 1: Kanji Breakdown
        openWordRelations,              // 2: Word Relations
        () => onAction("synonyms"),     // 3: Synonyms
        openDictionary,                 // 4: Dictionary
        () => onAction("collocations"), // 5: Collocations
        () => onAction("example"),      // 6: Example Sentence
        // 7: Conjugations - same gating as the menu (hidden for non-conjugatables)
        () => {
          if (meta?.conj !== false) onAction("conjugations");
        },
      ];
      actions[parseInt(event.key) - 1]?.();
    }
  };

  return (
    <div
      role="button"
      tabIndex={isFocused ? 0 : -1}
      data-kanji-key={kanji}
      aria-pressed={isFlipped}
      aria-label={`${kanji}${reading && reading !== kanji ? `, ${reading}` : ""}${isFlipped ? `: ${en}` : ""} - flip card`}
      className={`relative w-full aspect-square cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${isKnown ? 'border-2 border-[var(--success)] rounded-lg' : ''} transition-all duration-200`}
      onFocus={() => onFocus()}
      onKeyDown={handleKeyDown}
      onClick={() => {
        onFocus();
        handleCardClick();
      }}
    >
      {/* Mark-known toggle - inside the card, with an enlarged hit area */}
      <button
        onClick={toggleKnown}
        tabIndex={isFocused ? 0 : -1}
        className={`absolute top-1.5 right-1.5 z-20 p-1.5 rounded-md transition-all duration-200 after:absolute after:-inset-2 after:content-[''] ${
          isKnown
            ? 'bg-[var(--success)] text-[var(--on-success)] shadow-sm'
            : 'bg-black/5 dark:bg-white/10 text-[var(--text-muted)] opacity-60 hover:opacity-100 hover:text-[var(--success)]'
        }`}
        title={isKnown ? "Mark as unknown" : "Mark as known"}
        aria-label={isKnown ? "Mark as unknown" : "Mark as known"}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-4 w-4"
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          <path
            fillRule="evenodd"
            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      <div className="relative w-full h-full [perspective:1000px]">
        <div
          className={`relative w-full h-full transition-transform duration-300 motion-reduce:duration-0 [transform-style:preserve-3d] ${isFlipped ? "[transform:rotateY(180deg)]" : ""}`}
        >
          {/* Front of the Card */}
          <div className="absolute inset-0 [backface-visibility:hidden] rounded-lg shadow-md p-4 border bg-[var(--bg-card)] border-[var(--border-color)] hover:bg-[var(--bg-tertiary)] transition-colors flex flex-col items-center justify-center">
            {heatOverlay}
            {/* SRS / mining state from Learning up (or a leech): one 6px dot in the corner - the heat tint stays the main visual. */}
            {wordState && (wordState.s >= 3 || wordState.leech) && (
              <WordStateDot word={kanji} lang={lang} state={wordState} className="absolute top-2.5 left-2.5" />
            )}
            <h5
              lang={wordLang}
              className={`${wordSizeClass(kanjiTextSize, kanji.length)} font-normal text-[var(--text-primary)] text-center [line-break:strict]`}
              style={fontStyle}
            >
              <ruby>
                {displayWord}
                {showReadings && reading && reading !== kanji && (
                  <rt className="font-normal text-[var(--text-muted)]">
                    {reading}
                  </rt>
                )}
              </ruby>
            </h5>

            {showEnglishOnFront && (
              <h5 className="text-sm text-[var(--text-secondary)] text-center mt-2 px-2">
                {en}
              </h5>
            )}
          </div>

          {/* Back of the Card - mounted only while shown (see showBack) */}
          {showBack && (
          <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)] rounded-lg shadow-md p-4 border bg-[var(--bg-card)] border-[var(--border-color)] hover:bg-[var(--bg-tertiary)] transition-colors">
            {heatOverlay}
            {/* Secondary metadata (revisit stats + POS/frequency/pitch) tucked into the
                corner so it never pushes the word or meaning off-centre. */}
            {(flipCount > 1 || streak > 1 || meta?.pos || rankLabel(meta?.rank) || (meta?.pitch && !pitch)) && (
              <div className="absolute top-2 left-2 right-9 flex flex-col gap-0.5 text-[10px] text-[var(--text-muted)] leading-tight">
                {(flipCount > 1 || streak > 1) && (
                  <div className="flex items-center gap-1.5">
                    {flipCount > 1 && <span title="Times seen">{String(flipCount)}×</span>}
                    {/* Distinct days this card was flipped (CardData.streak - kept under
                        that key for data/sync compat; not a consecutive streak). */}
                    {streak > 1 && (
                      <span
                        className="inline-flex items-center gap-0.5"
                        title={`You've come back to this word on ${streak} separate days`}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-2.5 h-2.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                        </svg>
                        {String(streak)} days
                      </span>
                    )}
                  </div>
                )}
                {(meta?.pos || rankLabel(meta?.rank) || (meta?.pitch && !pitch)) && (
                  <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap">
                    {meta?.pos && <span title="Part of speech">{meta.pos}</span>}
                    {rankLabel(meta?.rank) && (
                      <span title={`~#${meta?.rank} by corpus frequency`}>{rankLabel(meta?.rank)}</span>
                    )}
                    {meta?.pitch && !pitch && (
                      <span title="Pitch accent (downstep position; 0 = heiban)">↓{meta.pitch}</span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Word + meaning, stacked in flow so they can never collide.
                The leading spacer is half the square card minus half the word
                box (in em of the word's own size class), which lands the word
                on the exact centre it has on the front - no jump on flip - and
                starts the meaning where the word box really ends. A fixed
                percentage offset was swallowed by the ruby line and printed the
                meaning over the kanji on phone-sized cards. The spacer is the
                only shrinkable item, so a word that wraps (largest font size)
                rides upwards instead of squeezing the meaning out. */}
            <div
              className={`absolute inset-0 flex flex-col items-center px-3 ${wordSizeClass(
                kanjiTextSize,
                kanji.length,
                1
              )}`}
            >
              <div
                aria-hidden="true"
                style={{
                  height: `calc(50% - ${reading && reading !== kanji ? "0.90em" : "0.67em"})`,
                }}
              />
              <h5
                lang={wordLang}
                className={`shrink-0 text-[var(--text-primary)] text-center [line-break:strict]`}
                style={fontStyle}
              >
                <ruby>
                  {displayWord}
                  {reading && reading !== kanji && (
                    <rt className="font-normal text-[var(--text-muted)]">
                      {pitch ? (
                        <PitchAccent pitch={pitch} lineClass="border-current" showNumber={false} />
                      ) : (
                        reading
                      )}
                    </rt>
                  )}
                </ruby>
              </h5>

              {/* Meaning - the answer. Sized so its two lines always fit the band
                  left under the word; anything longer ends in an ellipsis rather
                  than being sliced through mid-line, with the full entry one tap
                  away in the dictionary. */}
              <h5
                title={en}
                className={`mt-1 shrink-0 text-center leading-snug break-words whitespace-pre-wrap line-clamp-2 text-[var(--text-secondary)] ${
                  en.length <= 16 ? "text-sm" : "text-xs"
                }`}
              >
                {en}
              </h5>
              
              {/* Reserve for the action bar below (absolutely positioned). */}
              <div aria-hidden="true" className={`shrink-0 ${showActionIcons ? "h-9" : "h-3"}`} />
            </div>

            {/* Action bar: primary actions + one labeled overflow menu */}
            {showActionIcons && (
              <div
                className="absolute bottom-1.5 inset-x-1.5 flex items-center justify-center gap-1.5"
                onClick={(e) => e.stopPropagation()}
              >
                {/* No audio button: every flip already plays the word's audio. */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onAction("example");
                  }}
                  tabIndex={isFocused && isFlipped ? 0 : -1}
                  className="p-1.5 rounded-full bg-[var(--bg-tertiary)] hover:bg-[color-mix(in_srgb,var(--accent-secondary)_25%,transparent)] text-[var(--text-secondary)] transition-colors"
                  title="Example sentence"
                  aria-label="Example sentence"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                  </svg>
                </button>
                {cfg.jaExtras && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onAction("kanji");
                  }}
                  tabIndex={isFocused && isFlipped ? 0 : -1}
                  className="p-1.5 rounded-full bg-[var(--bg-tertiary)] hover:bg-[color-mix(in_srgb,var(--accent-secondary)_25%,transparent)] text-[var(--text-secondary)] transition-colors"
                  title="Kanji breakdown"
                  aria-label="Kanji breakdown"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowMoreMenu(!showMoreMenu);
                  }}
                  tabIndex={isFocused && isFlipped ? 0 : -1}
                  className="p-1.5 rounded-full bg-[var(--bg-tertiary)] hover:bg-[color-mix(in_srgb,var(--accent-secondary)_25%,transparent)] text-[var(--text-secondary)] transition-colors"
                  title="More actions"
                  aria-label="More actions"
                  aria-expanded={showMoreMenu}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 12h.008v.008H6.75V12zm5.25 0h.008v.008H12V12zm5.25 0h.008v.008h-.008V12z" />
                  </svg>
                </button>
              </div>
            )}
          </div>
          )}
        </div>
      </div>

      {/* Overflow menu: remaining actions with labels */}
      {showMoreMenu && (
        <>
          <div
            className="fixed inset-0 z-30"
            aria-hidden="true"
            onClick={(e) => {
              e.stopPropagation();
              setShowMoreMenu(false);
            }}
          />
          <div
            className="absolute bottom-11 right-1.5 z-40 w-44 rounded-lg border bg-[var(--bg-card)] border-[var(--border-color)] shadow-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {[
              ...(cfg.jaExtras ? [
              { label: "Synonyms", d: "M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5", action: () => onAction("synonyms") },
              { label: "Collocations", d: "M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244", action: () => onAction("collocations") },
              // Conjugation table only makes sense for conjugatable words
              ...(meta?.conj === false
                ? []
                : [{ label: "Conjugations", d: "M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99", action: () => onAction("conjugations") }]),
              { label: "Word relations ↗", d: "M7.217 10.907a2.25 2.25 0 100 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186l9.566-5.314m-9.566 7.5l9.566 5.314m0 0a2.25 2.25 0 103.935 2.186 2.25 2.25 0 00-3.935-2.186zm0-12.814a2.25 2.25 0 103.933-2.185 2.25 2.25 0 00-3.933 2.185z", action: openWordRelations },
              { label: "Dictionary ↗", d: "M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25", action: openDictionary },
              ] : []),
              ...([{ label: "Seen in your media", d: "M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z M15 12a3 3 0 11-6 0 3 3 0 016 0z", action: () => onAction("wild") }]),
            ].map(({ label, d, action }) => (
              <button
                key={label}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMoreMenu(false);
                  action();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-left text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5 flex-shrink-0">
                  <path strokeLinecap="round" strokeLinejoin="round" d={d} />
                </svg>
                {label}
              </button>
            ))}
          </div>
        </>
      )}

    </div>
  );
};

// -----------------------------
// TabComponent with JLPT Tabs and Vocab Set Sub-Tabs
// -----------------------------
interface TabComponentProps {
  hideKnownWords: boolean;
  onToggleHideKnown: () => void;
  knownWordCounts: Record<string, number>;
  totalWords: Record<string, number>;
  showEnglishOnFront: boolean;
  selectedFont: string;
  kanjiTextSize: string;
  showActionIcons: boolean;
  showReadings: boolean;
  audioEnabled: boolean;
  audioOnBackFlip: boolean;
  heatPalette: string;
  heatStrength: string;
  inventoryKnown: Set<string> | null;
  onCardAction: (word: string, type: CardModalType) => void;
  onShowExample: (word: string) => void;
  onReportKnown: (word: string, isKnown: boolean) => void;
  onBulkKnown: (words: string[], isKnown: boolean, jlptLevel: string, sTag: string) => void;
  onCloneSet: (p_tag: string, s_tag: string) => void;
}

const TabComponent: React.FC<TabComponentProps> = ({
  hideKnownWords,
  onToggleHideKnown,
  knownWordCounts,
  totalWords,
  showEnglishOnFront,
  selectedFont,
  kanjiTextSize,
  showActionIcons,
  showReadings,
  audioEnabled,
  audioOnBackFlip,
  heatPalette,
  heatStrength,
  inventoryKnown,
  onCardAction,
  onShowExample,
  onReportKnown,
  onBulkKnown,
  onCloneSet
}) => {
  const { lang, cfg } = useQv();
  const store = cfg.store;
  const [activeJLPTTab, setActiveJLPTTab] = useState<string | null>(null);
  const [activeVocabTab, setActiveVocabTab] = useState<number | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  // Search jump-to-word: switch to the containing set, then pulse the card
  const [highlightWord, setHighlightWord] = useState<string | null>(null);

  // On mount, read saved tab settings or use defaults.
  useEffect(() => {
    setIsMounted(true);
    if (typeof window !== "undefined") {
      const storedJLPTTab = localStorage.getItem("activeJLPTTab");
      const storedVocabTab = localStorage.getItem("activeVocabTab");

      // Shareable deep links: ?level=N3&set=300 (or level=JLPT_N3) beats localStorage
      const params = new URLSearchParams(window.location.search);
      const rawLevel = params.get("level");
      const upper = rawLevel ? rawLevel.toUpperCase() : null;
      const levelFromUrl = !upper
        ? null
        : upper.startsWith("JLPT_")
          ? upper
          : `JLPT_${upper}`;
      const validLevel =
        levelFromUrl && cfg.levels.includes(levelFromUrl) ? levelFromUrl : null;
      const setFromUrl = parseInt(params.get("set") || "", 10);

      // New learners start at the beginning, not mid-advanced. Stored tabs
      // must belong to THIS language (the storage keys are shared).
      const storedValid = storedJLPTTab && cfg.levels.includes(storedJLPTTab) ? storedJLPTTab : null;
      setActiveJLPTTab(validLevel || storedValid || cfg.defaultLevel);
      setActiveVocabTab(
        !isNaN(setFromUrl) ? setFromUrl : storedValid && storedVocabTab ? parseInt(storedVocabTab, 10) : cfg.defaultSet
      );
    }
  }, []);

  // Define available vocab sets for each JLPT level
  const vocabSetsByLevel = cfg.setsByLevel;
  const jlptLevels = cfg.levels;

  const vocabSets = useMemo(() => {
    return vocabSetsByLevel[activeJLPTTab || cfg.defaultLevel] || [];
  }, [activeJLPTTab, vocabSetsByLevel, cfg.defaultLevel]);

  // Per-set mastery for the chip row, derived from the store (sTag has been
  // recorded on every card write since the Wave-1 rework). Sizes are the
  // unique per-set counts recorded when a set is first fetched.
  const vocabVersion = store.useVocabVersion();
  const setMastery = useMemo(() => {
    const counts: Record<number, number> = {};
    if (!activeJLPTTab) return counts;
    for (const entry of Object.values(store.getVocabData())) {
      if (entry?.isKnown && entry.jlptLevel === activeJLPTTab && entry.sTag) {
        const s = parseInt(entry.sTag, 10);
        if (!isNaN(s)) counts[s] = (counts[s] || 0) + 1;
      }
    }
    return counts;
  }, [activeJLPTTab, vocabVersion]);
  // Re-read set sizes when a set is fetched (recordSetSize dispatches this) as well
  // as on store changes, so the chip row's completion ✓ / % isn't stale on first load.
  const [setSizesTick, setSetSizesTick] = useState(0);
  useEffect(() => {
    const onSizes = () => setSetSizesTick((t) => t + 1);
    window.addEventListener("qvSetSizesUpdated", onSizes);
    return () => window.removeEventListener("qvSetSizesUpdated", onSizes);
  }, []);
  const setSizes = useMemo(() => getSetSizes(), [vocabVersion, setSizesTick]);

  // Keep the active set chip visible in the scrollable row
  const chipRowRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!chipRowRef.current || activeVocabTab === null) return;
    const el = chipRowRef.current.querySelector(`[data-set="${activeVocabTab}"]`);
    (el as HTMLElement | null)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [activeVocabTab, activeJLPTTab]);

  const goToNextSet = () => {
    if (activeVocabTab === null) return;
    const idx = vocabSets.indexOf(activeVocabTab);
    if (idx >= 0 && idx < vocabSets.length - 1) {
      setActiveVocabTab(vocabSets[idx + 1]);
    }
  };
  const hasNextSet =
    activeVocabTab !== null && vocabSets.indexOf(activeVocabTab) < vocabSets.length - 1;

  // Ensure the selected vocab set exists
  useEffect(() => {
    if (activeJLPTTab && vocabSets.length > 0 && activeVocabTab !== null) {
      if (!vocabSets.includes(activeVocabTab)) {
        setActiveVocabTab(cfg.defaultSet);
      }
    }
  }, [activeJLPTTab, vocabSets, activeVocabTab]);

  // Persist active tab choices (guarded: a storage throw inside an effect
  // would unmount the page)
  useEffect(() => {
    if (typeof window !== "undefined" && activeJLPTTab) {
      try {
        localStorage.setItem("activeJLPTTab", activeJLPTTab);
      } catch {
        /* storage full/blocked */
      }
    }
  }, [activeJLPTTab]);

  useEffect(() => {
    if (typeof window !== "undefined" && activeVocabTab !== null) {
      try {
        localStorage.setItem("activeVocabTab", activeVocabTab.toString());
      } catch {
        /* storage full/blocked */
      }
    }
  }, [activeVocabTab]);

  // Keep the URL shareable: reflect level/set without adding history entries
  useEffect(() => {
    if (typeof window === "undefined" || !activeJLPTTab || activeVocabTab === null) return;
    const url = new URL(window.location.href);
    url.searchParams.set("level", activeJLPTTab.replace("JLPT_", ""));
    url.searchParams.set("set", activeVocabTab.toString());
    window.history.replaceState(null, "", url);
  }, [activeJLPTTab, activeVocabTab]);

  // Avoid hydration issues by not rendering until mounted
  if (!isMounted) return null;

  return (
    <div className="flex flex-col items-center justify-center p-0">

      {/* Sticky level/set navigation: switching sets never requires scrolling back up.
          On mobile it must stick BELOW the fixed top menu bar (Sidebar's z-50
          mobile topbar, whose height is exposed as --mobile-topbar-height), not
          at top-0 where it would collide with the menu. Desktop has no fixed bar. */}
      <div className="sticky top-[var(--mobile-topbar-height,5rem)] lg:top-0 z-30 w-full bg-[var(--bg-primary)]">

      {/* JLPT Level Tabs with Known Counts and Progress */}
      <div className="flex flex-wrap border-b border-[var(--border-color)]">
        {jlptLevels.map((level, index) => (
          <button
            key={index}
            aria-current={activeJLPTTab === level ? "true" : undefined}
            className={`px-2 py-3 text-sm sm:px-4 sm:py-2 sm:text-lg font-medium transition-colors ${activeJLPTTab === level
              ? "text-[var(--accent-primary)] border-b-2 border-[var(--accent-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              } relative flex-1`}
            onClick={() => setActiveJLPTTab(level)}
          >
            <div className="text-center">{cfg.levelLabel(level)}</div>
            <ClientOnly>
              {/* Counts appear once there is progress anywhere - no wall of zeros */}
              {Object.values(knownWordCounts).some((c) => c > 0) && (
                <div className="flex items-center justify-center text-xs font-normal mt-1">
                  <span className="text-[var(--success)]">
                    {String(knownWordCounts[level] || 0)}
                  </span>
                  <span className="text-[var(--text-muted)] mx-0.5">
                    /{String(cfg.totalWords[level] ?? totalWords[level] ?? 0)}
                  </span>
                </div>
              )}

              {/* Progress bar */}
              <div className="absolute bottom-0 left-0.5 right-0.5 h-1 sm:left-1 sm:right-1 sm:h-0.5 bg-[var(--bg-tertiary)]">
                <div
                  className="h-full bg-[var(--success)]"
                  style={{
                    width: `${calculateProgressFor(cfg.totalWords[level] ?? 0, knownWordCounts[level] || 0)}%`
                  }}
                ></div>
              </div>
            </ClientOnly>
          </button>
        ))}
      </div>











      {/* Vocab set chips: one scrollable row labeled by word range.
          contain:inline-size stops the non-wrapping chips' intrinsic width
          from inflating the page past the mobile viewport (scroll still works) */}
      <div
        ref={chipRowRef}
        className="qv-chip-row w-full max-w-full [contain:inline-size] flex md:flex-wrap md:justify-center overflow-x-auto gap-1.5 py-2 px-1 mt-1"
      >
        {vocabSets.map((set) => {
          const knownInSet = setMastery[set] || 0;
          const size = setSizes[`${activeJLPTTab}|${set}`];
          const complete = Boolean(size && knownInSet >= size);
          const pct = size
            ? Math.min(100, Math.round((knownInSet / size) * 100))
            : Math.min(100, knownInSet);
          return (
            <button
              key={set}
              data-set={set}
              aria-current={activeVocabTab === set ? "true" : undefined}
              className={`relative flex-shrink-0 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-all ${activeVocabTab === set
                ? "bg-[color-mix(in_srgb,var(--accent-secondary)_20%,transparent)] text-[var(--accent-primary)] ring-1 ring-[var(--accent-secondary)]"
                : "bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
                }`}
              title={size ? `${knownInSet}/${size} known` : knownInSet > 0 ? `${knownInSet} known` : undefined}
              onClick={() => {
                setActiveVocabTab(set);
                localStorage.setItem("activeVocabTab", set.toString());
              }}
            >
              {complete && <span className="text-[var(--success)]">✓ </span>}
              {cfg.setChipLabel(set)}
              {knownInSet > 0 && !complete && (
                <span className="absolute bottom-[3px] left-3 right-3 h-[2px] rounded bg-black/10 dark:bg-white/10">
                  <span
                    className="block h-full rounded bg-[var(--success)]"
                    style={{ width: `${pct}%` }}
                  />
                </span>
              )}
            </button>
          );
        })}
      </div>

      </div>

      <div className="mt-4 w-full">
        <KanjiTable
          p_tag={activeJLPTTab || "JLPT_N5"}
          s_tag={`${activeVocabTab}`}
          showReadings={showReadings}
          hideKnownWords={hideKnownWords}
          onToggleHideKnown={onToggleHideKnown}
          onNextSet={hasNextSet ? goToNextSet : undefined}
          showEnglishOnFront={showEnglishOnFront}
          selectedFont={selectedFont}
          kanjiTextSize={kanjiTextSize}
          showActionIcons={showActionIcons}
          audioEnabled={audioEnabled}
          audioOnBackFlip={audioOnBackFlip}
          heatPalette={heatPalette}
          heatStrength={heatStrength}
          inventoryKnown={inventoryKnown}
          onCardAction={onCardAction}
          onShowExample={onShowExample}
          onReportKnown={onReportKnown}
          onBulkKnown={onBulkKnown}
          onCloneSet={onCloneSet}
          allSets={vocabSets}
          onJumpToWord={(set, word) => {
            setActiveVocabTab(set);
            setHighlightWord(word);
          }}
          highlightWord={highlightWord}
          onHighlightDone={() => setHighlightWord(null)}
        />
      </div>
    </div>
  );
};

// -----------------------------
// KanjiTable Component
// -----------------------------
interface KanjiItem {
  vocabulary_original: string;
  vocabulary_simplified: string;
  vocabulary_english: string;
  vocabulary_audio: string;
}

interface KanjiTableProps {
  p_tag: string;
  s_tag: string;
  showReadings: boolean;
  hideKnownWords: boolean;
  onToggleHideKnown: () => void;
  onNextSet?: () => void;
  showEnglishOnFront: boolean;
  selectedFont: string;
  kanjiTextSize: string;
  showActionIcons: boolean;
  audioEnabled: boolean;
  audioOnBackFlip: boolean;
  heatPalette: string;
  heatStrength: string;
  inventoryKnown: Set<string> | null;
  onCardAction: (word: string, type: CardModalType) => void;
  onShowExample: (word: string) => void;
  onReportKnown: (word: string, isKnown: boolean) => void;
  onBulkKnown: (words: string[], isKnown: boolean, jlptLevel: string, sTag: string) => void;
  onCloneSet: (p_tag: string, s_tag: string) => void;
  allSets: number[];
  onJumpToWord: (set: number, word: string) => void;
  highlightWord: string | null;
  onHighlightDone: () => void;
}

const KanjiTable: React.FC<KanjiTableProps> = ({
  p_tag,
  s_tag,
  showReadings,
  hideKnownWords,
  onToggleHideKnown,
  onNextSet,
  showEnglishOnFront,
  selectedFont,
  kanjiTextSize,
  showActionIcons,
  audioEnabled,
  audioOnBackFlip,
  heatPalette,
  heatStrength,
  inventoryKnown,
  onCardAction,
  onShowExample,
  onReportKnown,
  onBulkKnown,
  onCloneSet,
  allSets,
  onJumpToWord,
  highlightWord,
  onHighlightDone
}) => {
  const { lang, cfg } = useQv();
  const store = cfg.store;
  const { showToast } = useToast();
  const [kanjiData, setKanjiData] = useState<KanjiItem[]>([]);
  // Review (cram) session state
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);
  // Set-toolbar overflow menu + level search
  const [toolbarMenuOpen, setToolbarMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<LevelWord[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [pulseWord, setPulseWord] = useState<string | null>(null);
  // Word metadata (POS/frequency/pitch) - static per-level files; re-render once loaded.
  // The tick value must feed the visibleCards memo below, or a frequency sort applied
  // before the metadata arrives never re-orders when it loads.
  const [metaTick, setMetaTick] = useState(0);
  useEffect(() => {
    const unsubscribe = onMetaLoaded(() => setMetaTick((t) => t + 1));
    return () => {
      unsubscribe();
    };
  }, []);
  const [sortByFrequency, setSortByFrequency] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<null | string>(null);
  // Bumped by the Retry button to re-run the fetch effect
  const [retryTick, setRetryTick] = useState(0);
  // Id of the set whose fetch has actually resolved, so an empty result is only
  // called empty once we've heard back (not in the frame before the fetch starts)
  const [loadedSetId, setLoadedSetId] = useState<string | null>(null);
  // Track focused card by its unique kanji key instead of array index to avoid
  // focus jumping to a different card when the list is filtered (e.g. hiding known words)
  const [focusedKanji, setFocusedKanji] = useState<string | null>(null);
  // Re-render (and re-filter) whenever any card in the store changes
  const vocabVersion = store.useVocabVersion();
  const gridRef = useRef<HTMLDivElement | null>(null);
  // The set's words as the rest of Hanabira knows them (SRS, mining): signed-in only, one batched read per set.
  useUser();
  const { get: wordState } = useLexemeStates(
    cfg.wordStates ? kanjiData.map((i) => i.vocabulary_original) : NO_WORDS,
    lang,
    { flags: true }
  );
  // "Hide known" hides the learner's known marks and the words their SRS has mastered.
  const isHidden = useCallback(
    (word: string, d: ReturnType<typeof store.getVocabData>) => hideKnownWords && (Boolean(d[word]?.isKnown) || wordState(word)?.s === 5),
    [hideKnownWords, wordState]
  );

  // Keyboard navigation for switching between cards (kanji-based focus).
  // Scoped: inert while a dialog is open or focus is outside the grid, so
  // arrows keep their normal browser behavior everywhere else.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Ignore if user is typing in an input field
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(event.key)) return;
      if (document.querySelector('[role="dialog"]')) return;
      const active = document.activeElement;
      if (active && active !== document.body && !gridRef.current?.contains(active)) return;

      const data = store.getVocabData();
      let visibleCards = kanjiData.filter(item => !isHidden(item.vocabulary_original, data));
      if (sortByFrequency) {
        visibleCards = [...visibleCards].sort(
          (a, b) =>
            (getWordMeta(p_tag, a.vocabulary_original)?.rank ?? Number.MAX_SAFE_INTEGER) -
            (getWordMeta(p_tag, b.vocabulary_original)?.rank ?? Number.MAX_SAFE_INTEGER)
        );
      }
      if (visibleCards.length === 0) return;

      // Derive current index in visible list
      let currentIndex = focusedKanji ? visibleCards.findIndex(c => c.vocabulary_original === focusedKanji) : -1;
      if (currentIndex === -1) {
        // Initialize focus if none
        setFocusedKanji(visibleCards[0].vocabulary_original);
        currentIndex = 0;
      }

      // Determine number of columns based on screen width
      // This matches the grid layout: grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6
      const getColumnsCount = () => {
        const width = window.innerWidth;
        if (width >= 1280) return 6; // xl
        if (width >= 1024) return 5; // lg
        if (width >= 768) return 4;  // md
        if (width >= 640) return 3;  // sm
        return 2; // default
      };

  const cols = getColumnsCount();
  let newVisibleIndex = currentIndex;

      // Arrow keys for navigation (navigate through visible cards only)
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        newVisibleIndex = Math.min(currentIndex + 1, visibleCards.length - 1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        newVisibleIndex = Math.max(currentIndex - 1, 0);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        // Move down by one row (add cols)
        newVisibleIndex = Math.min(currentIndex + cols, visibleCards.length - 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        // Move up by one row (subtract cols)
        newVisibleIndex = Math.max(currentIndex - cols, 0);
      }
      if (newVisibleIndex !== currentIndex) {
        const newKanji = visibleCards[newVisibleIndex].vocabulary_original;
        setFocusedKanji(newKanji);
        setTimeout(() => {
          const el = document.querySelector(`[data-kanji-key="${CSS.escape(newKanji)}"]`) as HTMLElement | null;
          el?.focus({ preventScroll: true });
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 0);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [focusedKanji, kanjiData, isHidden, vocabVersion, sortByFrequency, p_tag, metaTick]);

  useEffect(() => {
    if (!p_tag || !s_tag) return;
    const controller = new AbortController();

    const fetchData = async () => {
      setLoading(true);
      setError(null); // a previous failure must not stick to the next set
      try {
        const apiUrl = cfg.wordsUrl(p_tag, s_tag);
        const response = await fetch(apiUrl, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`Error: ${response.status}`);
        }
        const { words } = await response.json();
        // The Tanos data contains duplicate vocabulary_original entries (e.g.
        // あの twice in N5 set 1) - dedupe so React keys stay unique and the
        // known-state (keyed by word) can actually cover a whole set.
        const seen = new Set<string>();
        const uniqueWords = (words as KanjiItem[]).filter((w) => {
          if (seen.has(w.vocabulary_original)) return false;
          seen.add(w.vocabulary_original);
          return true;
        });
        setKanjiData(uniqueWords);
        setLoadedSetId(`${p_tag}|${s_tag}`);
        setLoading(false);
        recordSetSize(p_tag, s_tag, uniqueWords.length);
        if (cfg.jaExtras) {
          // Warm the free example-sentence bank + word metadata (fire-and-forget)
          loadExamplesForSet(p_tag, s_tag);
          loadVocabMeta(p_tag);
        }
      } catch (error: any) {
        if (error?.name === "AbortError") return; // superseded by a newer fetch
        console.error("Error fetching kanji data:", error);
        setError(error.message);
        setLoading(false);
      }
    };

    fetchData();
    return () => controller.abort();
  }, [p_tag, s_tag, retryTick]);

  // Words the canonical /my-knowledge inventory says are known (e.g. from an
  // Anki import or the parser) get materialized into this page's store when
  // their set loads, so they show - and count - as known here too.
  useEffect(() => {
    if (!inventoryKnown || kanjiData.length === 0) return;
    for (const item of kanjiData) {
      const word = item.vocabulary_original;
      // Only materialize when the local card has NO explicit declaration:
      // isKnown === false means the user un-knew it here - a (possibly
      // stale) server union must not resurrect it, or the un-know loops
      // back via the blob sync forever.
      if (inventoryKnown.has(word) && store.getCard(word)?.isKnown === undefined) {
        store.updateCard(word, { isKnown: true, jlptLevel: p_tag, sTag: s_tag });
      }
    }
  }, [inventoryKnown, kanjiData, p_tag, s_tag]);

  // Smart resume: when reopening a set with prior progress (and Hide Known
  // off), jump to the first unknown card instead of scrolling from the top
  useEffect(() => {
    if (loading || hideKnownWords || kanjiData.length === 0 || highlightWord) return;
    const d = store.getVocabData();
    const idx = kanjiData.findIndex((i) => !d[i.vocabulary_original]?.isKnown);
    if (idx > 5) {
      const word = kanjiData[idx].vocabulary_original;
      setTimeout(() => {
        const el = document.querySelector(`[data-kanji-key="${CSS.escape(word)}"]`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kanjiData, loading]);

  // A restrained completion moment for the single-word event that finishes a set.
  // Baseline is keyed on the set id + loaded-data reference (so switching to an
  // already-complete set re-baselines silently), and we only celebrate the
  // exact size-1 → size transition. That gate also rules out bulk async writes
  // (initial cloud merge, inventory hydration, "mark whole set") flipping many
  // words at once - those either aren't user completions or carry their own toast.
  const completionBaseRef = useRef<{ setId: string; data: KanjiItem[]; knownCount: number }>({
    setId: "",
    data: [],
    knownCount: 0,
  });
  useEffect(() => {
    if (kanjiData.length === 0) return;
    const d = store.getVocabData();
    const knownCount = kanjiData.reduce(
      (n, i) => n + (d[i.vocabulary_original]?.isKnown ? 1 : 0),
      0
    );
    const setId = `${p_tag}|${s_tag}`;
    const base = completionBaseRef.current;
    const sameSet = base.setId === setId && base.data === kanjiData;
    completionBaseRef.current = { setId, data: kanjiData, knownCount };
    if (
      sameSet &&
      knownCount === kanjiData.length &&
      base.knownCount === kanjiData.length - 1
    ) {
      showToast({
        type: "success",
        message: `${cfg.setTitle(parseInt(s_tag, 10))} complete 🎉`,
        description: `All ${kanjiData.length} words marked known.`,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vocabVersion, kanjiData, p_tag, s_tag]);

  // Search jump-to-word: pulse the target card once its set has rendered
  useEffect(() => {
    if (!highlightWord || loading || kanjiData.length === 0) return;
    if (!kanjiData.some((i) => i.vocabulary_original === highlightWord)) return;
    setPulseWord(highlightWord);
    setTimeout(() => {
      const el = document.querySelector(`[data-kanji-key="${CSS.escape(highlightWord)}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    const t = setTimeout(() => {
      setPulseWord(null);
      onHighlightDone();
    }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightWord, kanjiData, loading]);

  // Debounced level-wide search (batches cached per level after first search)
  useEffect(() => {
    const query = searchQuery.trim();
    // Kana and kanji queries may be a single character
    const minLen = /[\u3040-\u30ff\u4e00-\u9fff]/.test(query) ? 1 : 2;
    if (query.length < minLen) {
      setSearchResults(null);
      return;
    }
    const t = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const words = await loadLevelWords(p_tag, allSets, cfg.wordsUrl);
        const ql = query.toLowerCase();
        setSearchResults(
          words
            .filter(
              (w) =>
                w.word.includes(query) ||
                w.reading.includes(query) ||
                w.english.toLowerCase().includes(ql)
            )
            .slice(0, 12)
        );
      } finally {
        setSearchLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, p_tag]);

  const openReview = () => {
    const d = store.getVocabData();
    const pool = kanjiData.filter((i) => !d[i.vocabulary_original]?.isKnown);
    const source = pool.length > 0 ? pool : kanjiData;
    const items: ReviewItem[] = source.map((i) => ({
      word: i.vocabulary_original,
      reading: i.vocabulary_simplified,
      english: i.vocabulary_english,
      audio: i.vocabulary_audio,
    }));
    // Shuffle so cram order differs from list order (Fisher-Yates)
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    setReviewItems(items);
    setReviewOpen(true);
  };

  const bulkMarkSet = (known: boolean) => {
    setToolbarMenuOpen(false);
    const words = kanjiData.map((i) => i.vocabulary_original);
    if (words.length === 0) return;
    const prompt = known
      ? `Mark all ${words.length} words in this set as known?`
      : `Reset all ${words.length} words in this set to unknown?`;
    if (!window.confirm(prompt)) return;
    onBulkKnown(words, known, p_tag, s_tag);
  };

  // Pre-filter cards & manage focus BEFORE any early return to keep hook order stable
  // (vocabVersion subscription keeps this in sync with the store). Memoized so
  // the focus-validity effect below doesn't re-run on every unrelated render.
  const data = store.getVocabData();
  const visibleCards = useMemo(() => {
    const d = store.getVocabData();
    const v = kanjiData.filter(item => !isHidden(item.vocabulary_original, d));
    if (sortByFrequency) {
      v.sort(
        (a, b) =>
          (getWordMeta(p_tag, a.vocabulary_original)?.rank ?? Number.MAX_SAFE_INTEGER) -
          (getWordMeta(p_tag, b.vocabulary_original)?.rank ?? Number.MAX_SAFE_INTEGER)
      );
    }
    return v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kanjiData, isHidden, sortByFrequency, p_tag, vocabVersion, metaTick]);

  useEffect(() => {
    // Ensure focusedKanji stays valid relative to visible set
    if (visibleCards.length === 0) {
      if (focusedKanji !== null) setFocusedKanji(null);
      return;
    }
    if (!focusedKanji || !visibleCards.some(c => c.vocabulary_original === focusedKanji)) {
      setFocusedKanji(visibleCards[0].vocabulary_original);
    }
  }, [visibleCards, focusedKanji]);

  const gridClasses = "grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";

  // Skeleton grid shaped like the real cards, so switching sets never jumps
  if (loading) {
    return (
      <div className={gridClasses} aria-hidden="true">
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            className="w-full aspect-square rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-[var(--bg-secondary)] rounded-md p-6 text-center">
        <p className="text-sm text-[var(--text-muted)] mb-3">
          Couldn&apos;t load this word set ({error}).
        </p>
        <button
          onClick={() => setRetryTick((t) => t + 1)}
          className="inline-flex items-center px-3 py-1.5 border border-[var(--border-color)] rounded-md text-sm text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  // The set loaded but carries no words (content not seeded for this level/set).
  // Without this the toolbar renders over blank space with nothing to explain it.
  if (kanjiData.length === 0 && loadedSetId === `${p_tag}|${s_tag}`) {
    return (
      <div className="bg-[var(--bg-secondary)] rounded-md p-6 text-center">
        <p className="text-sm text-[var(--text-muted)] mb-3">
          No words in {cfg.setTitle(parseInt(s_tag, 10))} yet.
        </p>
        <button
          onClick={() => setRetryTick((t) => t + 1)}
          className="inline-flex items-center px-3 py-1.5 border border-[var(--border-color)] rounded-md text-sm text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-tertiary)] transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  const unknownCount = kanjiData.filter((i) => !data[i.vocabulary_original]?.isKnown).length;

  // Every word in this set is known and hidden - celebrate instead of a blank grid
  if (kanjiData.length > 0 && visibleCards.length === 0 && !reviewOpen) {
    return (
      <div className="bg-[var(--bg-secondary)] rounded-md p-8 text-center">
        <p className="text-2xl mb-1">🎉</p>
        <p className="text-base font-semibold text-[var(--text-primary)] mb-1">
          Set complete - all {kanjiData.length} words known
        </p>
        <p className="text-sm text-[var(--text-muted)] mb-4">
          Nice work. Keep going or review what you already know.
        </p>
        <div className="flex items-center justify-center gap-3">
          {onNextSet && (
            <button
              onClick={onNextSet}
              className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-md shadow-sm text-[var(--on-accent-secondary)] bg-[var(--accent-secondary)] hover:opacity-90 transition-colors"
            >
              Next set →
            </button>
          )}
          <button
            onClick={onToggleHideKnown}
            className="inline-flex items-center px-3 py-1.5 border border-[var(--border-color)] rounded-md text-sm text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-tertiary)] transition-colors"
          >
            Show known words
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Set toolbar: study, quiz, SRS, search, bulk actions */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <button
          onClick={openReview}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md shadow-sm text-[var(--on-accent-secondary)] bg-[var(--accent-secondary)] hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[var(--accent-primary)] transition-colors"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
            <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 010 1.972l-11.54 6.347a1.125 1.125 0 01-1.667-.986V5.653z" />
          </svg>
          Study this set{unknownCount > 0 && unknownCount < kanjiData.length ? ` (${unknownCount} left)` : ""}
        </button>
        {["JLPT_N5", "JLPT_N4", "JLPT_N3"].includes(p_tag) && (
          <Link
            href={`/japanese/vocab-quiz?level=${p_tag.replace("JLPT_", "")}&batch=${s_tag}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--border-color)] rounded-md text-sm text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-tertiary)] transition-colors"
          >
            Quiz this set
          </Link>
        )}
        {cfg.jaExtras && (
        <button
          onClick={() => onCloneSet(p_tag, s_tag)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--border-color)] rounded-md text-sm text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-tertiary)] transition-colors"
          title="Copy this set into your SRS flashcards"
        >
          + SRS
        </button>
        )}

        {/* Level-wide word search with jump-to-word */}
        <div className="relative ml-auto w-full sm:w-56">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${p_tag.replace("JLPT_", "")} words…`}
            aria-label="Search words in this level"
            className="block w-full rounded-md py-1.5 pl-8 pr-2 text-xs border border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
          />
          {searchResults !== null && (
            <div className="absolute top-full mt-1 left-0 right-0 z-40 rounded-lg border bg-[var(--bg-card)] border-[var(--border-color)] shadow-lg overflow-hidden max-h-72 overflow-y-auto">
              {searchLoading ? (
                <div className="px-3 py-2 text-xs text-[var(--text-muted)]">Searching…</div>
              ) : searchResults.length === 0 ? (
                <div className="px-3 py-2 text-xs text-[var(--text-muted)]">No matches in this level</div>
              ) : (
                searchResults.map((r) => (
                  <button
                    key={`${r.word}-${r.sTag}`}
                    onClick={() => {
                      setSearchQuery("");
                      setSearchResults(null);
                      // A known target would be filtered out of the grid (and never
                      // pulse/scroll) while Hide Known is on - reveal it so the jump lands.
                      if (isHidden(r.word, store.getVocabData())) onToggleHideKnown();
                      onJumpToWord(r.sTag, r.word);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-[var(--bg-tertiary)] transition-colors"
                  >
                    <span lang={htmlLang(lang)} className="text-sm text-[var(--text-primary)] flex-shrink-0">{r.word}</span>
                    <span lang={htmlLang(lang)} className="text-[11px] text-[var(--text-muted)] flex-shrink-0">{r.reading !== r.word ? r.reading : ""}</span>
                    <span className="text-[11px] text-[var(--text-muted)] truncate flex-1">{r.english}</span>
                    {store.getCard(r.word)?.isKnown && (
                      <span className="text-[10px] font-medium text-[var(--success)] flex-shrink-0">known</span>
                    )}
                    <span className="text-[10px] text-[var(--text-muted)] flex-shrink-0">{cfg.setChipLabel(r.sTag)}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Set actions overflow */}
        <div className="relative">
          <button
            onClick={() => setToolbarMenuOpen(!toolbarMenuOpen)}
            aria-label="Set actions"
            aria-expanded={toolbarMenuOpen}
            className="p-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 12h.008v.008H6.75V12zm5.25 0h.008v.008H12V12zm5.25 0h.008v.008h-.008V12z" />
            </svg>
          </button>
          {toolbarMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" aria-hidden="true" onClick={() => setToolbarMenuOpen(false)} />
              <div className="absolute right-0 top-full mt-1 z-40 w-60 rounded-lg border bg-[var(--bg-card)] border-[var(--border-color)] shadow-lg overflow-hidden">
                <button
                  onClick={() => {
                    setSortByFrequency((s) => !s);
                    setToolbarMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-xs text-left text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] transition-colors"
                >
                  {sortByFrequency ? "✓ Sorted by frequency" : "Sort by frequency"}
                </button>
                <button
                  onClick={() => bulkMarkSet(true)}
                  className="w-full px-3 py-2 text-xs text-left text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] transition-colors"
                >
                  Mark whole set as known
                </button>
                <button
                  onClick={() => bulkMarkSet(false)}
                  className="w-full px-3 py-2 text-xs text-left text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] transition-colors"
                >
                  Reset set to unknown
                </button>
                <Link
                  href="/user-dashboard?tab=words"
                  className="block w-full px-3 py-2 text-xs text-left text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] transition-colors"
                >
                  Manage known words →
                </Link>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Responsive grid for vocab cards */}
      <div ref={gridRef} className={gridClasses}>
        {/* No content-visibility on wrappers: its contain:paint clips the card's ⋯ overflow menu */}
        {visibleCards.map((item) => (
          <div
            key={item.vocabulary_original}
            className={
              pulseWord === item.vocabulary_original
                ? "rounded-lg ring-2 ring-[var(--accent-primary)] animate-pulse"
                : undefined
            }
          >
            <HiraganaCard
              kanji={item.vocabulary_original}
              reading={item.vocabulary_simplified}
              en={item.vocabulary_english}
              k_audio={item.vocabulary_audio}
              showReadings={showReadings}
              jlptLevel={p_tag}
              sTag={s_tag}
              showEnglishOnFront={showEnglishOnFront}
              selectedFont={selectedFont}
              kanjiTextSize={kanjiTextSize}
              showActionIcons={showActionIcons}
              audioEnabled={audioEnabled}
              audioOnBackFlip={audioOnBackFlip}
              heatPalette={heatPalette}
              heatStrength={heatStrength}
              meta={getWordMeta(p_tag, item.vocabulary_original)}
              isFocused={focusedKanji === item.vocabulary_original}
              onFocus={() => setFocusedKanji(item.vocabulary_original)}
              onToggleKnown={onReportKnown}
              onAction={(type) =>
                type === "example"
                  ? onShowExample(item.vocabulary_original)
                  : onCardAction(item.vocabulary_original, type)
              }
              wordState={wordState(item.vocabulary_original)}
            />
          </div>
        ))}
      </div>

      {reviewOpen && (
        <ReviewMode
          items={reviewItems}
          jlptLevel={p_tag}
          sTag={s_tag}
          store={store}
          lang={lang}
          audioFallback={cfg.audioFallback}
          audioEnabled={audioEnabled}
          audioOnBackFlip={audioOnBackFlip}
          onReportKnown={onReportKnown}
          onShowExample={onShowExample}
          onClose={() => setReviewOpen(false)}
        />
      )}
    </div>
  );
};

// Client-only component wrapper to solve hydration issues
function ClientOnly({ children }: { children: React.ReactNode }) {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  if (!isMounted) {
    return null;
  }

  return <>{children}</>;
}

