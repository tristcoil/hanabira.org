"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { Tab } from '@headlessui/react';
import { useUser } from '@/lib/localUser';
import {
  ArrowDownTrayIcon,
  PlayIcon,
  PauseIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LightBulbIcon,
  BookmarkIcon as BookmarkOutline,
  CheckCircleIcon as CheckCircleOutline,
  FunnelIcon,
  EyeIcon,
  EyeSlashIcon,
  PencilSquareIcon,
  ArrowTopRightOnSquareIcon,
} from '@heroicons/react/24/outline';
import {
  BookmarkIcon as BookmarkSolid,
  CheckCircleIcon as CheckCircleSolid,
} from '@heroicons/react/24/solid';
import { getTokens, makeAuthenticatedRequest } from '@/utils/api';
import { vocabularyActivityLogger } from '@/utils/vocabularyActivityLogger';
import { notifyWordStatusWritten } from '@/features/familiarity/statusWrites';
import { useKnownKanji, type KnownKanji } from '@/features/coverage/useKnownKanji';
import { writeKanjiStatus } from '@/features/coverage/writeKanjiStatus';
import { quizItemEvidence } from '@/components/quiz/quizEvidence';
import PracticeCanvas, {
  type PracticeCanvasHandle,
  type PracticeMode,
  type PracticeResult,
} from '@/components/drawing/PracticeCanvas';

//call with URI params as:
// /japanese/drawing?kanji=漢

type ScriptType = 'hiragana' | 'katakana' | 'kanji';

// Kana organized by gojūon rows (kanji lists are loaded from the tanos files)
const kanaGroups: Record<'hiragana' | 'katakana', Record<string, string[]>> = {
  hiragana: {
    'あ': ['あ', 'い', 'う', 'え', 'お'],
    'k': ['か', 'き', 'く', 'け', 'こ'],
    's': ['さ', 'し', 'す', 'せ', 'そ'],
    't': ['た', 'ち', 'つ', 'て', 'と'],
    'n': ['な', 'に', 'ぬ', 'ね', 'の'],
    'h': ['は', 'ひ', 'ふ', 'へ', 'ほ'],
    'm': ['ま', 'み', 'む', 'め', 'も'],
    'y': ['や', 'ゆ', 'よ'],
    'r': ['ら', 'り', 'る', 'れ', 'ろ'],
    'w': ['わ', 'を', 'ん'],
    'が': ['が', 'ぎ', 'ぐ', 'げ', 'ご', 'ざ', 'じ', 'ず', 'ぜ', 'ぞ', 'だ', 'ぢ', 'づ', 'で', 'ど', 'ば', 'び', 'ぶ', 'べ', 'ぼ', 'ぱ', 'ぴ', 'ぷ', 'ぺ', 'ぽ'],
  },
  katakana: {
    'ア': ['ア', 'イ', 'ウ', 'エ', 'オ'],
    'k': ['カ', 'キ', 'ク', 'ケ', 'コ'],
    's': ['サ', 'シ', 'ス', 'セ', 'ソ'],
    't': ['タ', 'チ', 'ツ', 'テ', 'ト'],
    'n': ['ナ', 'ニ', 'ヌ', 'ネ', 'ノ'],
    'h': ['ハ', 'ヒ', 'フ', 'ヘ', 'ホ'],
    'm': ['マ', 'ミ', 'ム', 'メ', 'モ'],
    'y': ['ヤ', 'ユ', 'ヨ'],
    'r': ['ラ', 'リ', 'ル', 'レ', 'ロ'],
    'w': ['ワ', 'ヲ', 'ン'],
    'ガ': ['ガ', 'ギ', 'グ', 'ゲ', 'ゴ', 'ザ', 'ジ', 'ズ', 'ゼ', 'ゾ', 'ダ', 'ヂ', 'ヅ', 'デ', 'ド', 'バ', 'ビ', 'ブ', 'ベ', 'ボ', 'パ', 'ピ', 'プ', 'ペ', 'ポ'],
  },
};

// The vowel row is labelled あ / ア (あ行) and the voiced tab (dakuten ゛ and
// handakuten ゜ rows g, z, d, b, p) が / ガ: eleven tabs share a narrow column,
// and the marks alone are unreadable at tab size. ぢ/づ read ji/zu, as on the
// kana chart.
const VOWEL_ROMAJI = ['a', 'i', 'u', 'e', 'o'];
const VOICED_ROMAJI = ['ga', 'gi', 'gu', 'ge', 'go', 'za', 'ji', 'zu', 'ze', 'zo', 'da', 'ji', 'zu', 'de', 'do', 'ba', 'bi', 'bu', 'be', 'bo', 'pa', 'pi', 'pu', 'pe', 'po'];

// Romaji prompts for kana recall mode, derived from the gojūon row layout
const ROW_ROMAJI: Record<string, string[]> = {
  'あ': VOWEL_ROMAJI,
  'ア': VOWEL_ROMAJI,
  'k': ['ka', 'ki', 'ku', 'ke', 'ko'],
  's': ['sa', 'shi', 'su', 'se', 'so'],
  't': ['ta', 'chi', 'tsu', 'te', 'to'],
  'n': ['na', 'ni', 'nu', 'ne', 'no'],
  'h': ['ha', 'hi', 'fu', 'he', 'ho'],
  'm': ['ma', 'mi', 'mu', 'me', 'mo'],
  'y': ['ya', 'yu', 'yo'],
  'r': ['ra', 'ri', 'ru', 're', 'ro'],
  'w': ['wa', 'wo', 'n'],
  'が': VOICED_ROMAJI,
  'ガ': VOICED_ROMAJI,
};

const kanaRomaji: Record<string, string> = {};
(['hiragana', 'katakana'] as const).forEach((script) => {
  Object.entries(kanaGroups[script]).forEach(([row, chars]) => {
    chars.forEach((char, i) => {
      const r = ROW_ROMAJI[row]?.[i];
      if (r) kanaRomaji[char] = r;
    });
  });
});

/** The kana script a character belongs to, or null for anything else. */
function scriptOfKana(ch: string): 'hiragana' | 'katakana' | null {
  const code = ch.codePointAt(0) ?? 0;
  if (code >= 0x3041 && code <= 0x309f) return 'hiragana';
  if (code >= 0x30a1 && code <= 0x30ff && code !== 0x30fb && code !== 0x30fc) return 'katakana';
  return null;
}

const emptyKanjiGroups: Record<string, string[]> = { N5: [], N4: [], N3: [], N2: [], N1: [] };

// KanjiVG files (kana included) all use a 109×109 viewBox
const KVG_VIEWBOX = '0 0 109 109';

interface KanjiInfo {
  meanings: string[];
  onYomi: string[];
  kunYomi: string[];
  strokeCount?: string;
  frequency?: string;
}

interface DrawingSettings {
  mode: PracticeMode;
  snap: boolean;
  penOnly: boolean;
  autoAdvance: boolean;
}

const DEFAULT_SETTINGS: DrawingSettings = { mode: 'trace', snap: true, penOnly: false, autoAdvance: false };

const todayKey = () => new Date().toISOString().slice(0, 10);

export default function KanaDrawingPage() {
  const [scriptType, setScriptType] = useState<ScriptType>('hiragana');
  const [selectedKanji, setSelectedKanji] = useState('あ');
  // A ?kana= deep link opens the character tab holding that kana (remounts the tab groups once).
  const [linkedTab, setLinkedTab] = useState({ key: 0, index: 0 });
  const [kanjiGroups, setKanjiGroups] = useState<Record<string, string[]>>(emptyKanjiGroups);
  const [animationSpeed, setAnimationSpeed] = useState(1);
  const [isAnimating, setIsAnimating] = useState(false);
  const [currentStroke, setCurrentStroke] = useState(0);
  const [showStrokeOrder, setShowStrokeOrder] = useState(true);

  // Practice settings - persisted in localStorage
  const [settings, setSettings] = useState<DrawingSettings>(DEFAULT_SETTINGS);
  const settingsLoadedRef = useRef(false);

  // Recall mode: hide the answer until revealed
  const [revealed, setRevealed] = useState(false);

  // Notification system for user feedback
  const [notification, setNotification] = useState<{message: string; type: 'error' | 'success', visible: boolean}>({
    message: '',
    type: 'error',
    visible: false
  });

  // Known & bookmarked characters - persisted in localStorage
  const [knownChars, setKnownChars] = useState<Set<string>>(new Set());
  // Server-side kanji knowledge (flashcards + declarations) -
  // unioned with the local knownChars; SRS-learning gets an amber tint.
  const serverKanji = useKnownKanji();
  // Kanji unmarked here since the plane was fetched: the plane still lists
  // the cleared declaration until it refetches, so it is ignored till then.
  const [unmarked, setUnmarked] = useState<{ plane: KnownKanji | null; chars: Set<string> }>({
    plane: null,
    chars: new Set(),
  });
  const serverKnown = useCallback(
    (c: string) => !!serverKanji?.known.has(c) && !(unmarked.plane === serverKanji && unmarked.chars.has(c)),
    [serverKanji, unmarked],
  );
  // One source of truth for "known": this device's marks or the account's
  // kanji plane. Filters, the stats bar and the toggle all read it.
  const isKnown = useCallback((c: string) => knownChars.has(c) || serverKnown(c), [knownChars, serverKnown]);
  // Known on the account (flashcards, another device) but not
  // marked here: shown as a static check, there is no local mark to undo.
  const knownElsewhere = (c: string) => !knownChars.has(c) && serverKnown(c);
  const [bookmarkedChars, setBookmarkedChars] = useState<Set<string>>(new Set());
  const [charFilter, setCharFilter] = useState<'all' | 'known' | 'bookmarked' | 'unknown'>('all');

  // Struggling kanji from SRS reviews (my-leeches) - offered as a practice set
  const [leechKanji, setLeechKanji] = useState<string[]>([]);

  // Characters completed today (local motivation stat)
  const [dailyCount, setDailyCount] = useState(0);

  // Auth (used to credit practice toward the daily activity streak)
  const { user } = useUser();
  const userId = user?.sub || '';
  const [tokens, setTokens] = useState({ idToken: '', accessToken: '' });

  const canvasHandle = useRef<PracticeCanvasHandle>(null);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (userId) getTokens(setTokens);
  }, [user, userId]);

  // Fetch the user's struggling (leech) kanji once per session
  const leechesFetchedRef = useRef(false);
  useEffect(() => {
    if (!userId || !tokens.idToken || leechesFetchedRef.current) return;
    leechesFetchedRef.current = true;
    makeAuthenticatedRequest('GET', '/f-api/v1/my-leeches', tokens.idToken)
      .then((data) => {
        const leeches: Array<{ word?: string; collection?: string }> =
          Array.isArray(data?.leeches) ? data.leeches : [];
        const chars = leeches
          .filter((l) => l.collection === 'kanji' && typeof l.word === 'string' && Array.from(l.word).length === 1)
          .map((l) => l.word as string);
        setLeechKanji(Array.from(new Set(chars)));
      })
      .catch(() => { /* leech practice set simply stays hidden */ });
  }, [userId, tokens.idToken]);

  // Load persisted state on mount
  useEffect(() => {
    try {
      const savedKnown = localStorage.getItem('drawing-known-chars');
      const savedBookmarks = localStorage.getItem('drawing-bookmarked-chars');
      if (savedKnown) setKnownChars(new Set(JSON.parse(savedKnown)));
      if (savedBookmarks) setBookmarkedChars(new Set(JSON.parse(savedBookmarks)));

      const savedSettings = localStorage.getItem('drawing-settings-v2');
      if (savedSettings) {
        const s = JSON.parse(savedSettings);
        setSettings({
          mode: ['trace', 'recall', 'free'].includes(s.mode) ? s.mode : 'trace',
          snap: s.snap !== false,
          penOnly: !!s.penOnly,
          autoAdvance: !!s.autoAdvance,
        });
      }

      const savedStats = localStorage.getItem('drawing-daily-stats');
      if (savedStats) {
        const st = JSON.parse(savedStats);
        if (st.date === todayKey()) setDailyCount(st.count || 0);
      }
    } catch (e) {
      console.error('Failed to load saved drawing data', e);
    }
    settingsLoadedRef.current = true;
  }, []);

  // Persist settings (skip until the initial load has happened)
  useEffect(() => {
    if (!settingsLoadedRef.current) return;
    try {
      localStorage.setItem('drawing-settings-v2', JSON.stringify(settings));
    } catch { /* ignore */ }
  }, [settings]);

  const setMode = (mode: PracticeMode) => setSettings(s => ({ ...s, mode }));

  // Persist known chars
  const toggleKnown = (char: string) => {
    const marking = !knownChars.has(char);
    setKnownChars(prev => {
      const next = new Set(prev);
      if (next.has(char)) next.delete(char); else next.add(char);
      localStorage.setItem('drawing-known-chars', JSON.stringify(Array.from(next)));
      return next;
    });
    // Knowledge event + server-side persistence (fire-and-forget) -
    // localStorage above stays the page's own offline-safe source of truth.
    if (scriptType === 'kanji') {
      // A kanji is declared on the kanji plane; undo clears the declaration
      // (never "unknown", which would also mark the one-character word).
      if (marking) vocabularyActivityLogger.logMarkedKnown(char, jlptLevel || '', { lang: 'ja', subject: 'kanji' });
      else
        setUnmarked(prev => ({
          plane: serverKanji,
          chars: new Set([...(prev.plane === serverKanji ? Array.from(prev.chars) : []), char]),
        }));
      if (userId && tokens.idToken) void writeKanjiStatus(char, marking ? 'known' : 'clear', tokens.idToken);
      return;
    }
    if (marking) vocabularyActivityLogger.logMarkedKnown(char, jlptLevel || '');
    else vocabularyActivityLogger.logMarkedUnknown(char, jlptLevel || '');
    if (userId && tokens.idToken) {
      makeAuthenticatedRequest('POST', '/f-api/v1/user-vocabulary', tokens.idToken, {
        userId,
        original: char,
        dictionary: char,
        furigana: '',
        status: marking ? 'known' : 'unknown',
      })
        .then(() => {
          notifyWordStatusWritten();
        })
        .catch(() => { /* ignore - local state already updated */ });
    }
  };

  // Persist bookmarked chars
  const toggleBookmark = (char: string) => {
    setBookmarkedChars(prev => {
      const next = new Set(prev);
      if (next.has(char)) next.delete(char); else next.add(char);
      localStorage.setItem('drawing-bookmarked-chars', JSON.stringify(Array.from(next)));
      return next;
    });
  };

  // Filter characters
  const filterChars = useCallback((chars: string[]) => {
    if (charFilter === 'known') return chars.filter(c => isKnown(c));
    if (charFilter === 'bookmarked') return chars.filter(c => bookmarkedChars.has(c));
    if (charFilter === 'unknown') return chars.filter(c => !isKnown(c));
    return chars;
  }, [charFilter, isKnown, bookmarkedChars]);

  // "Learning" = kanji the learner is studying or has queued in their
  // flashcards (hidden when empty)
  const learningKanji = useMemo(
    () => serverKanji ? Array.from(new Set([...Array.from(serverKanji.learning), ...Array.from(serverKanji.queued)])) : [],
    [serverKanji],
  );

  const groupsForScript = useMemo(
    () => {
      if (scriptType !== 'kanji') return kanaGroups[scriptType];
      // "Weak" = the user's struggling kanji from SRS reviews (hidden when empty)
      const groups: Record<string, string[]> = leechKanji.length > 0 ? { ...kanjiGroups, Weak: leechKanji } : { ...kanjiGroups };
      if (learningKanji.length > 0) groups.Learning = learningKanji;
      return groups;
    },
    [scriptType, kanjiGroups, leechKanji, learningKanji],
  );

  // Stats for current script type
  const currentStats = useMemo(() => {
    // Dedupe - the Weak and Learning groups repeat kanji that already sit in their JLPT group
    const allChars = Array.from(new Set(Object.values(groupsForScript).flat()));
    const known = allChars.filter(c => isKnown(c)).length;
    const bookmarked = allChars.filter(c => bookmarkedChars.has(c)).length;
    return { total: allChars.length, known, bookmarked };
  }, [groupsForScript, isKnown, bookmarkedChars]);

  // Flat ordered list of characters for prev/next navigation (respects filter)
  const navList = useMemo(() => {
    const all = Array.from(new Set(Object.values(groupsForScript).flat()));
    const filtered = filterChars(all);
    return filtered.length > 0 ? filtered : all;
  }, [groupsForScript, filterChars]);

  // Load JLPT kanji lists once on mount
  useEffect(() => {
    let aborted = false;
    const loadKanjiData = async () => {
      try {
        const levels = ['N5', 'N4', 'N3', 'N2', 'N1'];
        const responses = await Promise.all(
          levels.map(l => fetch(`/japanese/drawing/tanos_kanji_${l}.txt`))
        );
        const texts = await Promise.all(responses.map(r => r.text()));
        if (aborted) return;
        const groups: Record<string, string[]> = {};
        levels.forEach((l, i) => { groups[l] = texts[i].trim().split('\n'); });
        setKanjiGroups(groups);
      } catch (error) {
        console.error('Failed to load kanji data:', error);
        if (!aborted) displayNotification('Failed to load JLPT kanji data.', 'error');
      }
    };
    loadKanjiData();
    return () => { aborted = true; };
  }, []);

  // Check for URL parameters on component mount. ?kana=あ (from the kana
  // chart's stroke view) opens that kana in its script; ?script=katakana
  // opens a script on its first character; ?kanji=学 opens a kanji.
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const kanjiParam = urlParams.get('kanji');
    const kanaParam = Array.from(urlParams.get('kana') ?? '')[0];
    const scriptParam = urlParams.get('script');
    const kanaScript = kanaParam ? scriptOfKana(kanaParam) : null;

    if (kanaParam && kanaScript) {
      setScriptType(kanaScript);
      setSelectedKanji(kanaParam);
      const index = Object.values(kanaGroups[kanaScript]).findIndex((chars) => chars.includes(kanaParam));
      if (index > 0) setLinkedTab({ key: 1, index });
    } else if (scriptParam === 'hiragana' || scriptParam === 'katakana') {
      setScriptType(scriptParam);
      setSelectedKanji(scriptParam === 'hiragana' ? 'あ' : 'ア');
    } else if (kanjiParam) {
      setScriptType('kanji');
      setSelectedKanji(kanjiParam.charAt(0));
      setCustomKanjiInput(kanjiParam.charAt(0));
      displayNotification(`Loading kanji: ${kanjiParam.charAt(0)}`, 'success');
    }
  }, []);

  // Display notification with auto-dismiss
  const displayNotification = (message: string, type: 'error' | 'success' = 'error') => {
    setNotification({ message, type, visible: true });
    setTimeout(() => {
      setNotification(prev => ({ ...prev, visible: false }));
    }, 4000);
  };

  // Custom kanji input state
  const [customKanjiInput, setCustomKanjiInput] = useState<string>('');

  // Character strokes cache (for all character types)
  const [characterStrokes, setCharacterStrokes] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string>('');

  // Kanji dictionary info (meanings, readings, stroke count, frequency)
  const [kanjiInfo, setKanjiInfo] = useState<KanjiInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(false);

  // Precomputed stroke lengths / durations for the stroke-order animation
  const [strokeLengths, setStrokeLengths] = useState<number[]>([]);
  const [strokeDurations, setStrokeDurations] = useState<number[]>([]);

  const currentStrokes = useMemo(() => {
    return characterStrokes[selectedKanji] || [];
  }, [selectedKanji, characterStrokes]);

  // Fetch strokes from the KanjiVG API for all character types
  useEffect(() => {
    if (!selectedKanji) return;
    if (characterStrokes[selectedKanji]) return; // already cached

    let aborted = false;
    setLoading(true);
    setLoadError('');

    fetch(`/d-api/v1/kvg/${encodeURIComponent(selectedKanji)}`)
      .then((resp) => {
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return resp.text();
      })
      .then((svgText) => {
        if (aborted) return;
        const parser = new DOMParser();
        const doc = parser.parseFromString(svgText, 'image/svg+xml');
        let paths = Array.from(doc.querySelectorAll('g[id^="kvg:StrokePaths_"] path')) as SVGPathElement[];
        if (paths.length === 0) {
          paths = Array.from(doc.querySelectorAll('svg path')) as SVGPathElement[];
        }
        const dList = paths
          .map((p) => p.getAttribute('d') || '')
          .filter((d) => d && d.trim().length > 0);

        setCharacterStrokes((prev) => ({ ...prev, [selectedKanji]: dList }));
      })
      .catch((err) => {
        if (!aborted) setLoadError(String(err));
      })
      .finally(() => {
        if (!aborted) setLoading(false);
      });

    return () => {
      aborted = true;
    };
  }, [selectedKanji, characterStrokes]);

  // Fetch kanji dictionary info from the dictionary API
  useEffect(() => {
    if (!selectedKanji || scriptType !== 'kanji') {
      setKanjiInfo(null);
      return;
    }

    let aborted = false;
    setInfoLoading(true);

    fetch(`/d-api/v1/kanji/${encodeURIComponent(selectedKanji)}`)
      .then((resp) => {
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return resp.json();
      })
      .then((data) => {
        if (aborted) return;
        const readings: Array<{ type: string; value: string }> = data?.readings || [];
        setKanjiInfo({
          meanings: Array.isArray(data?.meanings) ? data.meanings : [],
          onYomi: readings.filter(r => r.type === 'ja_on').map(r => r.value),
          kunYomi: readings.filter(r => r.type === 'ja_kun').map(r => r.value),
          strokeCount: data?.stroke_count,
          frequency: data?.frequency,
        });
      })
      .catch(() => {
        if (!aborted) setKanjiInfo(null);
      })
      .finally(() => {
        if (!aborted) setInfoLoading(false);
      });

    return () => {
      aborted = true;
    };
  }, [selectedKanji, scriptType]);

  // JLPT level of the selected kanji (from the tanos lists)
  const jlptLevel = useMemo(() => {
    if (scriptType !== 'kanji') return null;
    for (const [level, chars] of Object.entries(kanjiGroups)) {
      if (chars.includes(selectedKanji)) return level;
    }
    return null;
  }, [scriptType, kanjiGroups, selectedKanji]);

  // Recall attempts are production evidence (writing from memory) - logged as
  // quiz events, once per character per session. Batched + anonymous-safe.
  const recallLoggedRef = useRef<Set<string>>(new Set());
  const logRecallResult = useCallback((char: string, correct: boolean) => {
    if (recallLoggedRef.current.has(char)) return;
    recallLoggedRef.current.add(char);
    if (scriptType === 'kanji') {
      // Kanji recall is kanji-plane evidence (kanjiWords.<c>), never the
      // one-character word.
      quizItemEvidence(`kanji:${char}`, correct, {
        firstTry: true,
        level: jlptLevel || '',
        production: true,
      });
      return;
    }
    if (correct) vocabularyActivityLogger.logQuizCorrect(char, jlptLevel || '', 'production');
    else vocabularyActivityLogger.logQuizWrong(char, jlptLevel || '', 'production');
  }, [jlptLevel, scriptType]);

  // Revealing the answer before completing a recall drawing = giving up
  const revealAnswer = useCallback(() => {
    if (settings.mode === 'recall' && !revealed) logRecallResult(selectedKanji, false);
    setRevealed(true);
  }, [settings.mode, revealed, logRecallResult, selectedKanji]);

  // Handle animation playback
  useEffect(() => {
    if (!isAnimating) return;

    const strokes = currentStrokes || [];
    if (currentStroke >= strokes.length) {
      const completionDelay = setTimeout(() => {
        setCurrentStroke(0);
        setIsAnimating(false);
      }, 500);
      return () => clearTimeout(completionDelay);
    }

    const durationSec = (strokeDurations[currentStroke] || 1) / animationSpeed;
    const pauseMs = currentStroke === 0 ? 500 : 300;

    let rafId: number;
    const scheduledTime = Date.now() + Math.max(400, durationSec * 1000) + pauseMs;

    const scheduleNextStroke = () => {
      if (Date.now() >= scheduledTime) {
        setCurrentStroke(prev => prev + 1);
      } else {
        rafId = requestAnimationFrame(scheduleNextStroke);
      }
    };

    rafId = requestAnimationFrame(scheduleNextStroke);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isAnimating, currentStroke, selectedKanji, scriptType, animationSpeed, strokeDurations, currentStrokes]);

  // Measure stroke lengths and derive per-stroke animation durations
  useEffect(() => {
    const paths = currentStrokes || [];
    if (paths.length === 0) {
      setStrokeLengths([]);
      setStrokeDurations([]);
      return;
    }

    const baseSize = 109;
    const svgns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgns, 'svg');
    svg.setAttribute('width', String(baseSize));
    svg.setAttribute('height', String(baseSize));
    svg.setAttribute('viewBox', `0 0 ${baseSize} ${baseSize}`);
    svg.style.visibility = 'hidden';
    svg.style.position = 'absolute';
    svg.style.pointerEvents = 'none';
    svg.style.left = '-9999px';
    document.body.appendChild(svg);

    const pathElements: SVGPathElement[] = [];
    const lengths: number[] = [];

    paths.forEach(d => {
      const p = document.createElementNS(svgns, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', 'black');
      p.setAttribute('stroke-width', '3');
      svg.appendChild(p);
      pathElements.push(p);
    });

    svg.getBoundingClientRect();

    pathElements.forEach(p => {
      try {
        lengths.push(p.getTotalLength());
      } catch {
        lengths.push(100);
      }
    });

    document.body.removeChild(svg);

    const pxPerSecond = 110;
    const avgLength = lengths.reduce((sum, len) => sum + len, 0) / lengths.length;

    const durations = lengths.map(len => {
      const normalizedLen = Math.sqrt(len * avgLength);
      return Math.max(0.7, Math.min(2.5, normalizedLen / pxPerSecond));
    });

    setStrokeLengths(lengths);
    setStrokeDurations(durations);
  }, [selectedKanji, currentStrokes]);

  // Start the animation
  const playAnimation = () => {
    setCurrentStroke(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setIsAnimating(true);
      });
    });
  };

  const pauseAnimation = () => {
    setIsAnimating(false);
  };

  const cancelAutoAdvance = () => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  };

  // Handle script type change
  const handleScriptTypeChange = (type: ScriptType) => {
    setScriptType(type);
    const defaults: Record<ScriptType, string> = { hiragana: 'あ', katakana: 'ア', kanji: '一' };
    setSelectedKanji(defaults[type] || 'あ');
    setCurrentStroke(0);
    setIsAnimating(false);
    setLoadError('');
    setKanjiInfo(null);
    setRevealed(false);
    cancelAutoAdvance();

    const url = new URL(window.location.href);
    if (type === 'kanji') {
      url.searchParams.set('kanji', defaults[type]);
    } else {
      url.searchParams.delete('kanji');
    }
    window.history.replaceState({}, '', url.toString());
  };

  // Handle character selection
  const handleKanaSelect = useCallback((kana: string) => {
    setSelectedKanji(kana);
    setCurrentStroke(0);
    setIsAnimating(false);
    setLoadError('');
    setRevealed(false);
    cancelAutoAdvance();

    if (scriptType === 'kanji') {
      const url = new URL(window.location.href);
      url.searchParams.set('kanji', kana);
      window.history.replaceState({}, '', url.toString());
    }
  }, [scriptType]);

  // Prev / next navigation across the (filtered) character list
  const goToOffset = useCallback((offset: number) => {
    if (navList.length === 0) return;
    const idx = navList.indexOf(selectedKanji);
    const next = idx === -1
      ? navList[0]
      : navList[(idx + offset + navList.length) % navList.length];
    handleKanaSelect(next);
  }, [navList, selectedKanji, handleKanaSelect]);

  const goPrev = useCallback(() => goToOffset(-1), [goToOffset]);
  const goNext = useCallback(() => goToOffset(1), [goToOffset]);

  const navIndex = navList.indexOf(selectedKanji);

  // Handle loading of custom kanji from input
  const loadCustomKanji = () => {
    const raw = (customKanjiInput || '').trim();
    if (!raw) return;
    const chars = Array.from(raw);
    if (chars.length === 0) return;
    const ch = chars[0];
    setScriptType('kanji');
    setSelectedKanji(ch);
    setCurrentStroke(0);
    setLoadError('');
    setIsAnimating(false);
    setRevealed(false);
    cancelAutoAdvance();

    const url = new URL(window.location.href);
    url.searchParams.set('kanji', ch);
    window.history.replaceState({}, '', url.toString());

    displayNotification(`Loading character: ${ch}`, 'success');
  };

  // A finished character: bump local stats, credit the streak, maybe advance
  const handlePracticeComplete = useCallback((result: PracticeResult) => {
    setDailyCount(prev => {
      const next = prev + 1;
      try {
        localStorage.setItem('drawing-daily-stats', JSON.stringify({ date: todayKey(), count: next }));
      } catch { /* ignore */ }
      return next;
    });

    // Writing practice counts toward the daily learning activity
    if (tokens.idToken) {
      makeAuthenticatedRequest('POST', '/f-api/v1/track-activity', tokens.idToken, {
        activityType: 'vocabulary',
        count: 1,
      }).catch(() => {});
    }

    if (result.mode === 'recall') {
      // All strokes validated from memory = successful recall
      logRecallResult(selectedKanji, true);
      setRevealed(true);
    }

    if (settings.autoAdvance) {
      cancelAutoAdvance();
      autoAdvanceTimerRef.current = setTimeout(() => goNext(), 1600);
    }
  }, [user, tokens.idToken, settings.autoAdvance, goNext, logRecallResult, selectedKanji]);

  useEffect(() => () => cancelAutoAdvance(), []);

  // Detect dark mode (global toggle sets a class on <html>)
  const [isDarkMode, setIsDarkMode] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsDarkMode(false);

      const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (mutation.attributeName === 'class' &&
              mutation.target === document.documentElement) {
            setIsDarkMode(document.documentElement.classList.contains('dark'));
          }
        });
      });

      observer.observe(document.documentElement, { attributes: true });

      setTimeout(() => {
        setIsDarkMode(document.documentElement.classList.contains('dark'));
      }, 0);

      return () => observer.disconnect();
    }
  }, []);

  // Keyboard shortcuts (desktop)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.metaKey || e.altKey) return;
      switch (e.key) {
        case 'ArrowLeft': e.preventDefault(); goPrev(); break;
        case 'ArrowRight': e.preventDefault(); goNext(); break;
        case ' ': e.preventDefault(); canvasHandle.current?.toggleDemo(); break;
        case 'z': case 'Z': e.preventDefault(); canvasHandle.current?.undo(); break;
        case 'c': case 'C': if (!e.ctrlKey) canvasHandle.current?.clear(); break;
        case 'h': case 'H': canvasHandle.current?.hint(); break;
        case '1': setMode('trace'); break;
        case '2': setMode('recall'); break;
        case '3': setMode('free'); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext]);

  // Render the stroke-order animation SVG
  const renderStrokeAnimation = () => {
    const strokes = currentStrokes || [];

    const dashFor = (index: number) => {
      const len = strokeLengths[index] || 200;
      return `${Math.round(len)}`;
    };

    const durationFor = (index: number) => {
      const sec = (strokeDurations[index] || 1) / animationSpeed;
      return `${sec}s`;
    };

    const opacityFor = (index: number) => {
      if (index < currentStroke) return 1;
      if (!showStrokeOrder) return 0;
      if (index === currentStroke) return 0.7;
      const distanceFromCurrent = index - currentStroke;
      return Math.max(0.1, 0.5 - (distanceFromCurrent * 0.1));
    };

    const uniqueAnimationName = `dash-${selectedKanji.codePointAt(0)?.toString(16)}-${currentStroke}`;

    return (
      <>
        <svg
          className="w-full max-w-[280px] aspect-square rounded-lg border border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440]"
          viewBox={KVG_VIEWBOX}
          style={{
            willChange: 'transform',
            transform: 'translateZ(0)',
          }}
        >
          {strokes.map((pathData, index) => (
            <path
              key={`guide-${index}`}
              d={pathData}
              fill="none"
              stroke={index < currentStroke ? (isDarkMode ? '#d8dee9' : '#333') : (isDarkMode ? '#4c566a' : '#aaa')}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{
                opacity: opacityFor(index),
                transition: 'opacity 0.5s ease-in-out'
              }}
            />
          ))}

          {currentStroke > 0 && strokes.slice(0, currentStroke).map((pathData, index) => (
            <path
              key={`completed-${index}`}
              d={pathData}
              fill="none"
              stroke={isDarkMode ? '#d8dee9' : '#333'}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ opacity: 1 }}
            />
          ))}

          {isAnimating && currentStroke < strokes.length && (
            <path
              key={`active-${currentStroke}-${isAnimating}`}
              d={strokes[currentStroke]}
              fill="none"
              stroke={isDarkMode ? '#88c0d0' : '#0066cc'}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={dashFor(currentStroke)}
              strokeDashoffset={dashFor(currentStroke)}
              style={{
                animation: `${uniqueAnimationName} ${durationFor(currentStroke)} cubic-bezier(0.4, 0, 0.2, 1) forwards`,
                willChange: 'stroke-dashoffset, stroke-width',
                transformOrigin: 'center',
                backfaceVisibility: 'hidden'
              }}
            />
          )}
        </svg>

        <style jsx>{`
          @keyframes ${uniqueAnimationName} {
            0% {
              stroke-dashoffset: ${dashFor(currentStroke)};
              stroke-width: 2.5;
            }
            20% {
              stroke-width: 3.5;
            }
            100% {
              stroke-dashoffset: 0;
              stroke-width: 3;
            }
          }
        `}</style>
      </>
    );
  };

  // Function to download the SVG of the current character
  const downloadSvg = () => {
    if (!currentStrokes || currentStrokes.length === 0) return;

    const svgns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgns, "svg");

    svg.setAttribute("width", "400");
    svg.setAttribute("height", "400");
    svg.setAttribute("viewBox", KVG_VIEWBOX);

    currentStrokes.forEach((pathData) => {
      const path = document.createElementNS(svgns, "path");
      path.setAttribute("d", pathData);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", isDarkMode ? "#eceff4" : "#000");
      path.setAttribute("stroke-width", "3");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      svg.appendChild(path);
    });

    const serializer = new XMLSerializer();
    const svgBlob = new Blob([serializer.serializeToString(svg)], {
      type: "image/svg+xml;charset=utf-8"
    });

    const url = URL.createObjectURL(svgBlob);

    const link = document.createElement("a");
    link.href = url;
    link.download = `${selectedKanji}_stroke_order.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // State for mobile character selector and collapsible tips
  const [isMobileCharOpen, setIsMobileCharOpen] = useState(false);
  const [isTipsOpen, setIsTipsOpen] = useState(false);

  // Prevent pinch zoom and double-tap zoom on mobile during drawing
  useEffect(() => {
    const preventGesture = (e: Event) => e.preventDefault();
    let lastTap = 0;
    const preventDoubleTap = (e: TouchEvent) => {
      const now = Date.now();
      if (now - lastTap < 300) e.preventDefault();
      lastTap = now;
    };
    document.addEventListener('gesturestart', preventGesture);
    document.addEventListener('touchend', preventDoubleTap, { passive: false });
    return () => {
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('touchend', preventDoubleTap);
    };
  }, []);

  // In recall mode the character (and its stroke animation) is the answer -
  // keep it hidden until the drawing is done or the user peeks.
  const answerHidden = settings.mode === 'recall' && !revealed;

  // Script type button helper
  const scriptBtn = (type: ScriptType, label: string, char: string) => (
    <button
      className={`py-2 px-1 rounded-lg transition-all ${
        scriptType === type
          ? 'bg-[#5e81ac] text-white font-medium shadow-md'
          : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-[#434c5e] dark:text-[#d8dee9] dark:hover:bg-[#4c566a]'
      }`}
      onClick={() => handleScriptTypeChange(type)}
    >
      <span className="block text-lg mb-0.5">{char}</span>
      <span className="text-xs">{label}</span>
    </button>
  );

  // Toggle chip helper for practice settings
  const settingChip = (label: string, value: boolean, onToggle: () => void, title?: string) => (
    <button
      onClick={onToggle}
      title={title}
      className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all border ${
        value
          ? 'bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]'
          : 'bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-500 dark:text-[#81a1c1] hover:border-blue-300 dark:hover:border-[#5e81ac]'
      }`}
    >
      {label}
    </button>
  );

  const modeLabels: Record<PracticeMode, { label: string; title: string }> = {
    trace: { label: 'Trace', title: 'Trace the ghost strokes with live feedback' },
    recall: { label: 'Recall', title: 'Draw from memory - the character stays hidden' },
    free: { label: 'Free', title: 'Free drawing, no checking' },
  };

  const recallPrompt = scriptType === 'kanji'
    ? (kanjiInfo?.meanings?.slice(0, 3).join(', ') || 'this kanji')
    : (kanaRomaji[selectedKanji] || selectedKanji);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex flex-col items-center pt-6 p-4 transition-colors duration-200">
      {/* Notification */}
      {notification.visible && (
        <div className={`fixed top-4 left-1/2 transform -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg shadow-lg text-white text-sm font-medium ${
          notification.type === 'error' ? 'bg-[#bf616a]' : 'bg-[#a3be8c]'
        } animate-fade-in`}>
          {notification.message}
        </div>
      )}

      <div className="container mx-auto max-w-6xl">
        {/* Header */}
        <h1 className="text-2xl font-bold text-center mb-1 text-gray-800 dark:text-[#eceff4]">
          Stroke Order Practice
        </h1>
        <div className="flex items-center justify-center gap-2 mb-4">
          <p className="text-center text-sm text-gray-500 dark:text-[#81a1c1]">
            Learn correct stroke order for Hiragana, Katakana &amp; Kanji
          </p>
          {dailyCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-[#a3be8c]/20 text-[#a3be8c]">
              <PencilSquareIcon className="h-3.5 w-3.5" />
              {dailyCount} today
            </span>
          )}
        </div>

        {/* Mobile: writing system selector */}
        <div className="w-full mb-4 md:hidden">
          <div className="grid grid-cols-3 gap-2">
            {scriptBtn('hiragana', 'Hiragana', 'あ')}
            {scriptBtn('katakana', 'Katakana', 'ア')}
            {scriptBtn('kanji', 'Kanji', '漢')}
          </div>
          {scriptType === 'kanji' && (
            <div className="mt-2 p-3 bg-white dark:bg-[#3b4252] rounded-lg border border-gray-200 dark:border-[#4c566a]">
              <div className="flex space-x-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    inputMode="text"
                    value={customKanjiInput}
                    onChange={(e) => setCustomKanjiInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') loadCustomKanji(); }}
                    maxLength={1}
                    placeholder="漢"
                    className="w-full px-3 py-2 border border-gray-200 dark:border-[#4c566a] rounded-lg focus:ring-2 focus:ring-[#88c0d0] focus:border-[#88c0d0] focus:outline-none transition-all bg-white dark:bg-[#434c5e] text-gray-800 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1]"
                  />
                  {customKanjiInput && (
                    <button onClick={() => setCustomKanjiInput('')} className="absolute right-2 top-2.5 text-gray-400 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]" aria-label="Clear input">×</button>
                  )}
                </div>
                <button
                  className="px-4 py-2 bg-[#5e81ac] hover:bg-[#81a1c1] text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                  onClick={loadCustomKanji}
                  disabled={!customKanjiInput.trim()}
                >
                  Load
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Main grid: sidebar + content */}
        <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-5">
          {/* ===== LEFT SIDEBAR: Character selector (desktop) ===== */}
          <div className="bg-white dark:bg-[#3b4252] p-4 rounded-xl shadow-sm dark:shadow-lg border border-gray-100 dark:border-[#4c566a] hidden md:block">
            <h2 className="text-lg font-semibold mb-3 text-gray-800 dark:text-[#eceff4]">Writing System</h2>
            <div className="grid grid-cols-3 gap-2 mb-4">
              {scriptBtn('hiragana', 'Hiragana', 'あ')}
              {scriptBtn('katakana', 'Katakana', 'ア')}
              {scriptBtn('kanji', 'Kanji', '漢')}
            </div>

            {scriptType === 'kanji' && (
              <div className="mb-4 p-3 bg-gray-50 dark:bg-[#2e3440] rounded-lg border border-gray-100 dark:border-[#4c566a]">
                <label className="block text-sm font-medium text-gray-700 dark:text-[#d8dee9] mb-1.5">Custom Kanji</label>
                <div className="flex space-x-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      inputMode="text"
                      value={customKanjiInput}
                      onChange={(e) => setCustomKanjiInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') loadCustomKanji(); }}
                      maxLength={1}
                      placeholder="漢"
                      className="w-full px-3 py-2 border border-gray-200 dark:border-[#4c566a] rounded-lg focus:ring-2 focus:ring-[#88c0d0] focus:border-[#88c0d0] focus:outline-none transition-all bg-white dark:bg-[#434c5e] text-gray-800 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1]"
                    />
                    {customKanjiInput && (
                      <button onClick={() => setCustomKanjiInput('')} className="absolute right-2 top-2.5 text-gray-400 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]" aria-label="Clear input">×</button>
                    )}
                  </div>
                  <button
                    className="px-4 py-2 bg-[#5e81ac] hover:bg-[#81a1c1] text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                    onClick={loadCustomKanji}
                    disabled={!customKanjiInput.trim()}
                  >
                    Load
                  </button>
                </div>
                <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1]">Enter any kanji to practice its stroke order</p>
                {loadError && (
                  <p className="mt-2 text-xs text-[#bf616a] bg-red-50 dark:bg-[#bf616a]/10 p-1.5 rounded">{loadError}</p>
                )}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-lg font-semibold text-gray-800 dark:text-[#eceff4]">Select Character</h2>
              </div>

              {/* Progress stats */}
              {currentStats.total > 0 && (
                <div className="mb-3 space-y-2">
                  <div className="flex items-center justify-between text-xs text-gray-500 dark:text-[#81a1c1]">
                    <span>{currentStats.known}/{currentStats.total} known</span>
                    <span>{currentStats.total > 0 ? Math.round((currentStats.known / currentStats.total) * 100) : 0}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-gray-200 dark:bg-[#2e3440] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#a3be8c] rounded-full transition-all duration-500"
                      style={{ width: `${currentStats.total > 0 ? (currentStats.known / currentStats.total) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Filter buttons */}
              <div className="flex gap-1 mb-2 flex-wrap">
                {(['all', 'unknown', 'known', 'bookmarked'] as const).map(f => (
                  <button
                    key={f}
                    onClick={() => setCharFilter(f)}
                    className={`px-2 py-1 rounded-md text-xs font-medium transition-all flex items-center gap-1 ${
                      charFilter === f
                        ? f === 'known' ? 'bg-[#a3be8c]/20 text-[#a3be8c] ring-1 ring-[#a3be8c]/40'
                          : f === 'bookmarked' ? 'bg-[#ebcb8b]/20 text-[#ebcb8b] ring-1 ring-[#ebcb8b]/40'
                          : f === 'unknown' ? 'bg-[#d08770]/20 text-[#d08770] ring-1 ring-[#d08770]/40'
                          : 'bg-[#5e81ac]/20 text-[#5e81ac] dark:text-[#88c0d0] ring-1 ring-[#5e81ac]/40'
                        : 'bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1] hover:bg-gray-200 dark:hover:bg-[#4c566a]'
                    }`}
                  >
                    {f === 'known' && <CheckCircleSolid className="h-3 w-3" />}
                    {f === 'bookmarked' && <BookmarkSolid className="h-3 w-3" />}
                    {f === 'all' && <FunnelIcon className="h-3 w-3" />}
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>

              <Tab.Group key={linkedTab.key} defaultIndex={linkedTab.index}>
                <Tab.List className="flex space-x-1 overflow-x-auto rounded-xl bg-gray-100 dark:bg-[#2e3440] p-1 mb-2">
                  {Object.keys(groupsForScript).map((group) => (
                    <Tab
                      key={group}
                      className={({ selected }) =>
                        `flex-1 min-w-fit px-2 whitespace-nowrap rounded-lg py-2 text-sm font-medium leading-5 transition-all
                        ${selected
                          ? 'bg-white dark:bg-[#434c5e] shadow-md text-[#5e81ac] dark:text-[#88c0d0] ring-1 ring-gray-200 dark:ring-[#4c566a]'
                          : 'text-gray-600 dark:text-[#d8dee9] hover:bg-white/40 dark:hover:bg-[#434c5e]/40 hover:text-[#5e81ac] dark:hover:text-[#88c0d0]'}`
                      }
                    >
                      {group}
                    </Tab>
                  ))}
                </Tab.List>

                <div className="bg-gray-50 dark:bg-[#2e3440] rounded-xl p-2 shadow-inner">
                  <Tab.Panels className="max-h-[50vh] overflow-y-auto">
                    {Object.entries(groupsForScript).map(([group, chars]) => {
                      const filtered = filterChars(chars);
                      return (
                      <Tab.Panel key={group} className="rounded-xl">
                        {filtered.length === 0 ? (
                          <div className="text-center py-6 text-sm text-gray-400 dark:text-[#81a1c1]">
                            No {charFilter} characters in this group
                          </div>
                        ) : (
                        <div className="grid grid-cols-5 gap-1.5">
                          {filtered.map((char) => (
                            <button
                              key={char}
                              aria-label={`Character ${char}`}
                              className={`relative text-xl aspect-square flex items-center justify-center rounded-lg transition-all
                                ${selectedKanji === char
                                  ? 'bg-[#5e81ac]/20 dark:bg-[#5e81ac]/30 font-bold text-[#5e81ac] dark:text-[#88c0d0] ring-2 ring-[#5e81ac]/40 dark:ring-[#5e81ac] shadow-sm'
                                  : isKnown(char)
                                    ? 'bg-[#a3be8c]/10 dark:bg-[#a3be8c]/10 text-gray-700 dark:text-[#d8dee9] hover:bg-[#a3be8c]/20'
                                    : serverKanji?.learning.has(char)
                                      ? 'bg-[#ebcb8b]/10 dark:bg-[#ebcb8b]/10 text-gray-700 dark:text-[#d8dee9] hover:bg-[#ebcb8b]/20'
                                      : 'hover:bg-gray-100 dark:hover:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9]'}`}
                              onClick={() => handleKanaSelect(char)}
                            >
                              {char}
                              {(knownChars.has(char) || bookmarkedChars.has(char)) && (
                                <span className="absolute -top-0.5 -right-0.5 flex gap-px">
                                  {knownChars.has(char) && <span className="w-2 h-2 rounded-full bg-[#a3be8c]"></span>}
                                  {bookmarkedChars.has(char) && <span className="w-2 h-2 rounded-full bg-[#ebcb8b]"></span>}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                        )}
                        {scriptType === 'kanji' && (
                          <div className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1] italic">
                            {group === 'N5' && 'Basic kanji learned in beginning Japanese studies'}
                            {group === 'N4' && 'Elementary kanji for everyday situations'}
                            {group === 'N3' && 'Intermediate kanji for reading newspapers and general content'}
                            {group === 'N2' && 'Advanced kanji for business and academic settings'}
                            {group === 'N1' && 'Expert level kanji including rare and specialized characters'}
                            {group === 'Weak' && `Your ${leechKanji.length} struggling kanji - the ones you keep missing in flashcard reviews`}
                            {group === 'Learning' && `The ${learningKanji.length} kanji you are learning or have queued in your flashcards`}
                          </div>
                        )}
                      </Tab.Panel>
                    );
                    })}
                  </Tab.Panels>
                </div>
              </Tab.Group>
            </div>
          </div>

          {/* ===== MAIN CONTENT AREA ===== */}
          <div className="space-y-5">

            {/* Hero character display with prev/next navigation */}
            <div className="relative bg-white dark:bg-[#3b4252] rounded-xl shadow-sm dark:shadow-lg border border-gray-100 dark:border-[#4c566a] p-5">
              {/* Known / bookmark toggles */}
              <div className="absolute top-3 right-3 flex gap-1.5">
                {knownElsewhere(selectedKanji) ? (
                  <span
                    role="img"
                    className="p-2 rounded-lg bg-[#a3be8c]/20 text-[#a3be8c]"
                    title="Known in your flashcards"
                    aria-label="Known in your flashcards"
                  >
                    <CheckCircleSolid className="h-5 w-5" />
                  </span>
                ) : (
                <button
                  onClick={() => toggleKnown(selectedKanji)}
                  className={`p-2 rounded-lg transition-all ${
                    knownChars.has(selectedKanji)
                      ? 'bg-[#a3be8c]/20 text-[#a3be8c]'
                      : 'bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] hover:text-[#a3be8c]'
                  }`}
                  title={knownChars.has(selectedKanji) ? 'Unmark as known' : 'Mark as known'}
                  aria-label={knownChars.has(selectedKanji) ? 'Unmark as known' : 'Mark as known'}
                >
                  {knownChars.has(selectedKanji)
                    ? <CheckCircleSolid className="h-5 w-5" />
                    : <CheckCircleOutline className="h-5 w-5" />
                  }
                </button>
                )}
                <button
                  onClick={() => toggleBookmark(selectedKanji)}
                  className={`p-2 rounded-lg transition-all ${
                    bookmarkedChars.has(selectedKanji)
                      ? 'bg-[#ebcb8b]/20 text-[#ebcb8b]'
                      : 'bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] hover:text-[#ebcb8b]'
                  }`}
                  title={bookmarkedChars.has(selectedKanji) ? 'Remove bookmark' : 'Bookmark'}
                  aria-label={bookmarkedChars.has(selectedKanji) ? 'Remove bookmark' : 'Bookmark'}
                >
                  {bookmarkedChars.has(selectedKanji)
                    ? <BookmarkSolid className="h-5 w-5" />
                    : <BookmarkOutline className="h-5 w-5" />
                  }
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  onClick={goPrev}
                  className="p-2 rounded-lg text-gray-400 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors shrink-0"
                  aria-label="Previous character"
                  title="Previous (←)"
                >
                  <ChevronLeftIcon className="h-6 w-6" />
                </button>

                {/* Center: character (or recall prompt) + info */}
                <div className="text-center flex-1 min-w-0">
                  {answerHidden ? (
                    <div className="py-2">
                      <div className="text-5xl md:text-6xl font-bold text-gray-300 dark:text-[#4c566a] leading-none mb-3">?</div>
                      <div className="text-base font-medium text-gray-700 dark:text-[#d8dee9]">
                        {scriptType === 'kanji' ? (
                          <>Draw the kanji for <span className="text-[#5e81ac] dark:text-[#88c0d0]">&ldquo;{recallPrompt}&rdquo;</span></>
                        ) : (
                          <>Draw <span className="text-[#5e81ac] dark:text-[#88c0d0] font-mono text-lg">{recallPrompt}</span> in {scriptType}</>
                        )}
                      </div>
                      {scriptType === 'kanji' && kanjiInfo && (kanjiInfo.onYomi.length > 0 || kanjiInfo.kunYomi.length > 0) && (
                        <div className="mt-2 flex justify-center gap-2 flex-wrap">
                          {kanjiInfo.onYomi.length > 0 && (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]">
                              音 {kanjiInfo.onYomi.slice(0, 3).join('・')}
                            </span>
                          )}
                          {kanjiInfo.kunYomi.length > 0 && (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]">
                              訓 {kanjiInfo.kunYomi.slice(0, 3).join('・')}
                            </span>
                          )}
                        </div>
                      )}
                      <button
                        onClick={revealAnswer}
                        className="mt-3 inline-flex items-center gap-1.5 text-xs text-gray-400 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] transition-colors"
                      >
                        <EyeIcon className="h-4 w-4" />
                        Reveal answer
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="text-8xl md:text-9xl font-bold text-gray-800 dark:text-[#eceff4] leading-none mb-2">
                        {selectedKanji}
                      </div>
                      {settings.mode === 'recall' && (
                        <button
                          onClick={() => setRevealed(false)}
                          className="inline-flex items-center gap-1 text-xs text-gray-400 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] transition-colors mb-1"
                        >
                          <EyeSlashIcon className="h-3.5 w-3.5" />
                          Hide again
                        </button>
                      )}
                      {scriptType === 'kanji' && (
                        <div className="mt-1 space-y-2">
                          {infoLoading ? (
                            <span className="text-sm text-blue-500 dark:text-[#88c0d0]">Loading details…</span>
                          ) : kanjiInfo ? (
                            <>
                              {kanjiInfo.meanings.length > 0 && (
                                <div>
                                  <span className="inline-block text-base font-medium text-gray-700 dark:text-[#d8dee9] bg-gray-100 dark:bg-[#434c5e] px-4 py-1.5 rounded-full">
                                    {kanjiInfo.meanings.slice(0, 4).join(', ')}
                                  </span>
                                </div>
                              )}
                              <div className="flex justify-center gap-2 flex-wrap">
                                {jlptLevel && (
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]">
                                    JLPT {jlptLevel}
                                  </span>
                                )}
                                {kanjiInfo.onYomi.length > 0 && (
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]">
                                    音 {kanjiInfo.onYomi.slice(0, 3).join('・')}
                                  </span>
                                )}
                                {kanjiInfo.kunYomi.length > 0 && (
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]">
                                    訓 {kanjiInfo.kunYomi.slice(0, 3).join('・')}
                                  </span>
                                )}
                                <Link
                                  href={`/kanji/${encodeURIComponent(selectedKanji)}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                                >
                                  Details
                                  <ArrowTopRightOnSquareIcon className="h-3 w-3" />
                                </Link>
                              </div>
                            </>
                          ) : null}
                        </div>
                      )}
                    </>
                  )}
                  <div className="mt-2 text-xs text-gray-400 dark:text-[#81a1c1]">
                    {currentStrokes.length > 0 && !answerHidden && (
                      <span>{currentStrokes.length} stroke{currentStrokes.length !== 1 ? 's' : ''}</span>
                    )}
                    {navIndex >= 0 && navList.length > 1 && (
                      <span className={currentStrokes.length > 0 && !answerHidden ? 'ml-2' : ''}>
                        {navIndex + 1} / {navList.length}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  onClick={goNext}
                  className="p-2 rounded-lg text-gray-400 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors shrink-0"
                  aria-label="Next character"
                  title="Next (→)"
                >
                  <ChevronRightIcon className="h-6 w-6" />
                </button>
              </div>
            </div>

            {/* Practice + stroke order animation */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Drawing practice - primary on mobile */}
              <div className="order-1 md:order-2 bg-white dark:bg-[#3b4252] p-5 rounded-xl shadow-sm dark:shadow-lg border border-gray-100 dark:border-[#4c566a]">
                <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                  <h2 className="text-lg font-semibold text-gray-800 dark:text-[#eceff4]">Practice</h2>
                  {/* Mode switcher */}
                  <div className="inline-flex rounded-lg bg-gray-100 dark:bg-[#2e3440] p-1">
                    {(Object.keys(modeLabels) as PracticeMode[]).map((m) => (
                      <button
                        key={m}
                        onClick={() => setMode(m)}
                        title={modeLabels[m].title}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                          settings.mode === m
                            ? 'bg-white dark:bg-[#434c5e] shadow text-[#5e81ac] dark:text-[#88c0d0]'
                            : 'text-gray-500 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0]'
                        }`}
                      >
                        {modeLabels[m].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Settings chips */}
                <div className="flex gap-1.5 mb-3 flex-wrap">
                  {settings.mode !== 'free' && settingChip('Snap', settings.snap, () => setSettings(s => ({ ...s, snap: !s.snap })), 'Replace accepted strokes with clean template strokes')}
                  {settingChip('Pen only', settings.penOnly, () => setSettings(s => ({ ...s, penOnly: !s.penOnly })), 'Ignore finger input - rest your palm freely while using a stylus')}
                  {settings.mode !== 'free' && settingChip('Auto-advance', settings.autoAdvance, () => setSettings(s => ({ ...s, autoAdvance: !s.autoAdvance })), 'Jump to the next character after finishing one')}
                </div>

                <PracticeCanvas
                  ref={canvasHandle}
                  character={selectedKanji}
                  strokes={currentStrokes}
                  mode={settings.mode}
                  snap={settings.snap}
                  penOnly={settings.penOnly}
                  isDarkMode={isDarkMode}
                  loading={loading}
                  onComplete={handlePracticeComplete}
                  onNext={navList.length > 1 ? goNext : undefined}
                />

                {loadError && (
                  <div className="text-sm bg-[#bf616a]/10 border border-[#bf616a]/30 text-[#bf616a] p-3 rounded-lg mt-3">
                    <p>{loadError}</p>
                    <p className="text-xs mt-1 opacity-70">Try a different character or check your connection.</p>
                  </div>
                )}
              </div>

              {/* Stroke order animation - reference panel */}
              <div className="order-2 md:order-1 bg-white dark:bg-[#3b4252] p-5 rounded-xl shadow-sm dark:shadow-lg border border-gray-100 dark:border-[#4c566a]">
                <div className="flex justify-between items-center mb-4">
                  <h2 className="text-lg font-semibold text-gray-800 dark:text-[#eceff4]">Stroke Order</h2>
                  {!answerHidden && currentStrokes.length > 0 && (
                    <button
                      onClick={downloadSvg}
                      className="p-1.5 bg-[#a3be8c]/20 text-[#a3be8c] rounded-lg hover:bg-[#a3be8c]/30 transition-all"
                      title="Download SVG"
                      aria-label="Download stroke order SVG"
                    >
                      <ArrowDownTrayIcon className="h-5 w-5" />
                    </button>
                  )}
                </div>

                {answerHidden ? (
                  <div className="flex flex-col items-center justify-center py-10 text-center">
                    <EyeSlashIcon className="h-8 w-8 text-gray-300 dark:text-[#4c566a] mb-2" />
                    <p className="text-sm text-gray-400 dark:text-[#81a1c1] mb-3">
                      Hidden in Recall mode - draw from memory
                    </p>
                    <button
                      onClick={revealAnswer}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                    >
                      <EyeIcon className="h-4 w-4" />
                      Reveal
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col items-center">
                      {renderStrokeAnimation()}
                      {loading && (
                        <div className="flex justify-center items-center h-16">
                          <div className="animate-spin h-6 w-6 border-2 border-[#5e81ac] border-t-transparent rounded-full"></div>
                        </div>
                      )}
                    </div>

                    {/* Animation controls */}
                    <div className="mt-4 space-y-3">
                      <div className="flex justify-between items-center">
                        <label htmlFor="animation-speed" className="text-sm font-medium text-gray-700 dark:text-[#d8dee9]">Speed</label>
                        <span className="text-sm font-mono text-gray-600 dark:text-[#81a1c1]">{animationSpeed}×</span>
                      </div>
                      <input
                        id="animation-speed"
                        type="range"
                        min="0.5"
                        max="2"
                        step="0.5"
                        value={animationSpeed}
                        onChange={(e) => setAnimationSpeed(parseFloat(e.target.value))}
                        className="w-full accent-[#5e81ac]"
                      />
                      <div className="flex gap-2">
                        <button
                          className={`flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-white font-medium transition-all ${
                            isAnimating ? 'bg-[#5e81ac]/50 cursor-not-allowed' : 'bg-[#5e81ac] hover:bg-[#81a1c1] shadow-sm'
                          }`}
                          onClick={playAnimation}
                          disabled={isAnimating}
                        >
                          <PlayIcon className="h-4 w-4" />
                          Play
                        </button>
                        <button
                          className={`flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg font-medium transition-all ${
                            !isAnimating
                              ? 'bg-gray-200 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed'
                              : 'bg-gray-200 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] hover:bg-gray-300 dark:hover:bg-[#4c566a] shadow-sm'
                          }`}
                          onClick={pauseAnimation}
                          disabled={!isAnimating}
                        >
                          <PauseIcon className="h-4 w-4" />
                          Pause
                        </button>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-[#d8dee9] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showStrokeOrder}
                          onChange={(e) => setShowStrokeOrder(e.target.checked)}
                          className="accent-[#5e81ac] rounded"
                        />
                        Show stroke order guide
                      </label>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Collapsible tips */}
            <div className="bg-white dark:bg-[#3b4252] rounded-xl shadow-sm dark:shadow-lg border border-gray-100 dark:border-[#4c566a] overflow-hidden">
              <button
                onClick={() => setIsTipsOpen(!isTipsOpen)}
                className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-[#ebcb8b]">
                  <LightBulbIcon className="h-4 w-4" />
                  Tips &amp; Shortcuts
                </span>
                {isTipsOpen
                  ? <ChevronUpIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
                  : <ChevronDownIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
                }
              </button>
              {isTipsOpen && (
                <div className="px-5 pb-4">
                  <ul className="text-sm text-gray-600 dark:text-[#d8dee9] space-y-1.5">
                    <li className="flex items-start gap-2"><span className="text-[#ebcb8b] mt-0.5">•</span>Start in <strong>Trace</strong> mode, then test yourself in <strong>Recall</strong> mode - drawing from memory is what makes kanji stick</li>
                    <li className="flex items-start gap-2"><span className="text-[#ebcb8b] mt-0.5">•</span>Each stroke is checked for shape, direction, and order - the dot marks where the next stroke starts</li>
                    <li className="flex items-start gap-2"><span className="text-[#ebcb8b] mt-0.5">•</span>Drawing with a stylus? Turn on <strong>Pen only</strong> to rest your palm on the screen; the pen&apos;s eraser tip undoes the last stroke</li>
                    <li className="flex items-start gap-2"><span className="text-[#ebcb8b] mt-0.5">•</span>Turn on <strong>Auto-advance</strong> and pick a filter (e.g. Unknown) for a focused practice session</li>
                    <li className="flex items-start gap-2 hidden sm:flex"><span className="text-[#ebcb8b] mt-0.5">•</span>Keyboard: <kbd className="px-1 rounded bg-gray-100 dark:bg-[#434c5e] text-xs">←</kbd>/<kbd className="px-1 rounded bg-gray-100 dark:bg-[#434c5e] text-xs">→</kbd> navigate · <kbd className="px-1 rounded bg-gray-100 dark:bg-[#434c5e] text-xs">Space</kbd> demo · <kbd className="px-1 rounded bg-gray-100 dark:bg-[#434c5e] text-xs">Z</kbd> undo · <kbd className="px-1 rounded bg-gray-100 dark:bg-[#434c5e] text-xs">H</kbd> hint · <kbd className="px-1 rounded bg-gray-100 dark:bg-[#434c5e] text-xs">C</kbd> clear · <kbd className="px-1 rounded bg-gray-100 dark:bg-[#434c5e] text-xs">1</kbd>–<kbd className="px-1 rounded bg-gray-100 dark:bg-[#434c5e] text-xs">3</kbd> modes</li>
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile character selection - bottom sheet */}
        <div className={`fixed bottom-0 left-0 w-full bg-white dark:bg-[#3b4252] shadow-lg border-t border-gray-200 dark:border-[#4c566a] md:hidden z-10 transition-all duration-300 ${
          isMobileCharOpen ? 'max-h-[70vh]' : 'max-h-[60px]'
        }`}>
          <button
            onClick={() => setIsMobileCharOpen(!isMobileCharOpen)}
            className="w-full flex items-center justify-between px-4 py-3"
          >
            <h3 className="text-sm font-medium text-gray-700 dark:text-[#d8dee9]">Select Character</h3>
            {isMobileCharOpen
              ? <ChevronDownIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" />
              : <ChevronUpIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" />
            }
          </button>

          {isMobileCharOpen && (
            <div className="px-3 pb-4 overflow-y-auto max-h-[calc(70vh-60px)]">
              <Tab.Group key={linkedTab.key} defaultIndex={linkedTab.index}>
                <Tab.List className="flex space-x-1 overflow-x-auto rounded-xl bg-gray-100 dark:bg-[#2e3440] p-1 mb-2">
                  {Object.keys(groupsForScript).map((group) => (
                    <Tab
                      key={group}
                      className={({ selected }) =>
                        `flex-1 min-w-fit px-2 whitespace-nowrap rounded-lg py-1.5 text-xs font-medium leading-5 transition-all
                        ${selected
                          ? 'bg-white dark:bg-[#434c5e] shadow-md text-[#5e81ac] dark:text-[#88c0d0] ring-1 ring-gray-200 dark:ring-[#4c566a]'
                          : 'text-gray-600 dark:text-[#d8dee9] hover:bg-white/40 dark:hover:bg-[#434c5e]/40 hover:text-[#5e81ac] dark:hover:text-[#88c0d0]'}`
                      }
                    >
                      {group}
                    </Tab>
                  ))}
                </Tab.List>

                <div className="bg-gray-50 dark:bg-[#2e3440] rounded-xl p-2">
                  <Tab.Panels>
                    {Object.entries(groupsForScript).map(([group, chars]) => (
                      <Tab.Panel key={group} className="rounded-xl">
                        <div className="grid grid-cols-7 gap-1">
                          {filterChars(chars).map((char) => (
                            <button
                              key={char}
                              aria-label={`Character ${char}`}
                              className={`relative text-base aspect-square flex items-center justify-center rounded-lg transition-all
                                ${selectedKanji === char
                                  ? 'bg-[#5e81ac]/20 dark:bg-[#5e81ac]/30 font-bold text-[#5e81ac] dark:text-[#88c0d0] ring-2 ring-[#5e81ac]/40 dark:ring-[#5e81ac] shadow-sm'
                                  : isKnown(char)
                                    ? 'bg-[#a3be8c]/10 dark:bg-[#a3be8c]/10 text-gray-700 dark:text-[#d8dee9] hover:bg-[#a3be8c]/20'
                                    : serverKanji?.learning.has(char)
                                      ? 'bg-[#ebcb8b]/10 dark:bg-[#ebcb8b]/10 text-gray-700 dark:text-[#d8dee9] hover:bg-[#ebcb8b]/20'
                                      : 'hover:bg-gray-100 dark:hover:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9]'}`}
                              onClick={() => { handleKanaSelect(char); setIsMobileCharOpen(false); }}
                            >
                              {char}
                              {(knownChars.has(char) || bookmarkedChars.has(char)) && (
                                <span className="absolute -top-0.5 -right-0.5 flex gap-px">
                                  {knownChars.has(char) && <span className="w-1.5 h-1.5 rounded-full bg-[#a3be8c]"></span>}
                                  {bookmarkedChars.has(char) && <span className="w-1.5 h-1.5 rounded-full bg-[#ebcb8b]"></span>}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      </Tab.Panel>
                    ))}
                  </Tab.Panels>
                </div>
              </Tab.Group>
            </div>
          )}
        </div>

        {/* Spacer for mobile bottom bar */}
        <div className="h-20 md:hidden"></div>
      </div>
    </div>
  );
}
