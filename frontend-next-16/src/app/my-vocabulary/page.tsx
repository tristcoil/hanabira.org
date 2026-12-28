"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { ChartBar, Activity, Trash2, ExternalLink, BookOpen, Video, Clock, RefreshCw, Edit2, Save, X, Play, Languages, Flame, BarChart3, Network, Search, Volume2 } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import axios from 'axios';
import parse from 'html-react-parser';
import Tabs from "@/components-parser/Tabs";
import Tab from "@/components-parser/Tab";
import Image from 'next/image';
import ImageLightbox from '@/components/ui/ImageLightbox';
import WordPitch from "@/components/WordPitch";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useDossier } from "@/components/knowledge/DossierProvider";
import { useLexemeStates, type WordState } from "@/features/knowledge/useLexemeStates";
import { TIER_META, type WordTier } from "@/features/knowledge/stateStyles";
import { notifyWordStatusWritten, writeWordStatus, type DeclaredStatus } from "@/features/familiarity/statusWrites";
import type { StudyLang } from "@/lib/studyLang";

/** The page's language toggle in StudyLang terms. */
const STUDY_LANG_OF: Record<'jp', StudyLang> = { jp: 'ja', };

/** One tap moves a word one step: new -> seen (declared seen reads as
 *  Learning), learning -> known, known -> cleared declaration. */
const NEXT_DECLARATION: Record<WordTier, DeclaredStatus> = {
  new: 'seen',
  seen: 'seen',
  learning: 'known',
  known: 'clear',
};

/** The tier a declaration shows at once, before the knowledge refetch lands
 *  (a cleared word's tier depends on its other evidence: no guess). */
const EXPECTED_TIER: Partial<Record<DeclaredStatus, WordTier>> = { seen: 'learning', known: 'known' };
/** How long a written tier is shown ahead of the refetch. */
const EXPECTED_MS = 4000;

interface Sentence {
  sentence_original: string;
  sentence_english: string;
  sentence_picture?: string;
  videoUrl?: string;
  startTime?: number;
}

interface VocabularyWord {
  id: string;
  _id?: string;
  vocabulary_original: string;
  vocabulary_simplified: string;
  vocabulary_english: string;
  sentences: Sentence[];
  notes?: string;
  difficulty?: string;
  status?: string;
  p_tag?: string;
  s_tag?: string;
  /** resolved at mining time */
  vocabulary_audio?: string;
}

interface VideoMetadata {
  title: string;
  thumbnail: string;
  author: string;
  author_url?: string;
}

interface UniqueVideo {
  videoUrl: string;
  videoId: string;
  wordCount: number;
  words: VocabularyWord[];
  metadata?: VideoMetadata;
  loading?: boolean;
}

interface MiningStats {
  total_words: number;
  words_today: number;
  streak: number;
  by_collection: Record<string, number>;
  by_difficulty: Record<string, number>;
  jlpt_distribution: Record<string, number>;
  daily_counts: { date: string; count: number }[];
  top_videos: { videoUrl: string; word_count: number; notes: string }[];
}

const SentenceMiningTable = () => {
  const [data, setData] = useState<VocabularyWord[]>([]);
  const { user } = useUser();
  const userId = user?.sub || "";
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const { showToast } = useToast();
  const [furiganaMap, setFuriganaMap] = useState<Record<string, string>>({});
  const furiganaMapRef = useRef<Record<string, string>>({});
  useEffect(() => { furiganaMapRef.current = furiganaMap; }, [furiganaMap]);
  // Sentences with an in-flight furigana request - the list and manga
  // fetches run concurrently on mount and can share sentences.
  const furiganaPendingRef = useRef<Set<string>>(new Set());
  // oEmbed metadata cache so deletes/refetches don't re-hit the API per video
  const videoMetaCache = useRef<Map<string, VideoMetadata>>(new Map());
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<VocabularyWord>>({});
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [uniqueVideos, setUniqueVideos] = useState<UniqueVideo[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [selectedVideoFilter, setSelectedVideoFilter] = useState<string | null>(null);
  const [modalVideoUrl, setModalVideoUrl] = useState<string | null>(null);
  
  // The study language (Japanese only in this build)
  const selectedLanguage = 'jp' as const;
  
  // Collection/s_tag filter
  const [selectedCollection, setSelectedCollection] = useState<string>('all');

  // Deletion confirmation toggle (off = immediate delete, on = ask first)
  const [confirmDelete, setConfirmDelete] = useState(true);

  // Pending deletion (for custom confirm modal)
  const [pendingDelete, setPendingDelete] = useState<{ id: string; word?: VocabularyWord } | null>(null);

  // Mining statistics
  const [miningStats, setMiningStats] = useState<MiningStats | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(false);

  // Manga tab
  const [mangaData, setMangaData] = useState<VocabularyWord[]>([]);
  const [mangaLoading, setMangaLoading] = useState(false);
  const [mangaSortOrder, setMangaSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [mangaLightbox, setMangaLightbox] = useState<string | null>(null);
  
  // Available collections per language
  const japaneseCollections = [
    { value: 'all', label: 'All Japanese' },
    { value: 'youtube', label: 'YouTube Mining' },
    { value: 'netflix', label: 'Netflix Mining' },
    { value: 'disneyplus', label: 'Disney+ Mining' },
    { value: 'manga', label: 'Manga Mining' },
    { value: 'subtitles', label: 'Subtitle files' },
    { value: 'japanese-vocab-1', label: 'Japanese Vocab 1' },
    { value: 'japanese-vocab-2', label: 'Japanese Vocab 2' },
    { value: 'japanese-verbs', label: 'Japanese Verbs' },
    { value: 'japanese-grammar', label: 'Japanese Grammar' },
    { value: 'verbs-1', label: 'Text Parser & OCR' },
  ];
  
  const collectionsByLang = { jp: japaneseCollections };
  const LANG_NAME = { jp: 'Japanese' } as const;
  const currentCollections = collectionsByLang[selectedLanguage];

  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  // Reset collection to 'all' when language changes
  useEffect(() => {
    setSelectedCollection('all');
  }, [selectedLanguage]);

  useEffect(() => {
    if (userId && tokens.idToken) fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, tokens.idToken, selectedLanguage, selectedCollection]);

  const fetchData = async (videoUrlParam?: string) => {
    try {
      setIsLoadingData(true);
      
      // 'all' = every collection for this language in ONE request - the
      // backend accepts a comma-separated s_tag list ($in query).
      const collections = collectionsByLang[selectedLanguage];
      const sTag = selectedCollection === 'all'
        ? collections.filter(c => c.value !== 'all').map(c => c.value).join(',')
        : selectedCollection;

      let url = `/f-api/v1/text-parser-words?userId=${encodeURIComponent(
        userId
      )}&collectionName=vocabulary&p_tag=sentence_mining&s_tag=${sTag}&lang=${selectedLanguage}`;
      if (videoUrlParam) {
        url += `&videoUrl=${encodeURIComponent(videoUrlParam)}`;
      }
      const response = await makeAuthenticatedRequest("GET", url, tokens.idToken);
      const words: VocabularyWord[] = response.words || [];
      setData(words);

      // Fetch furigana for all sentences (only for Japanese). The map is
      // merged, never replaced, so manga-tab furigana survives collection
      // switches.
      if (selectedLanguage === 'jp') {
        fetchFuriganaForSentences(words.flatMap(word =>
          word.sentences.map(s => s.sentence_original)
        ));
      }
    } catch (error) {
      console.error("Error fetching data:", error);
      showToast({ type: 'error', message: 'Failed to load vocabulary', description: 'Please try refreshing.' });
    } finally {
      setIsLoadingData(false);
    }
  };

  const fetchFuriganaForSentences = async (sentences: string[]) => {
    // Dedupe and skip sentences we already have - then fetch in small
    // parallel batches, merging into the map as each batch lands so long
    // lists gain furigana progressively instead of all-at-once at the end.
    const missing = Array.from(new Set(sentences.filter(Boolean)))
      .filter(s => !furiganaMapRef.current[s] && !furiganaPendingRef.current.has(s));
    missing.forEach(s => furiganaPendingRef.current.add(s));
    const BATCH = 8;
    for (let i = 0; i < missing.length; i += BATCH) {
      const batch = missing.slice(i, i + BATCH);
      const results = await Promise.all(batch.map(async (sentence) => {
        try {
          const response = await axios.post(
            '/d-api/v1/convert/furigana',
            { text: sentence },
            { headers: { 'Content-Type': 'application/json' } }
          );
          return [sentence, response.data.furigana] as const;
        } catch (error) {
          console.error('Error fetching furigana:', error);
          furiganaPendingRef.current.delete(sentence); // allow retry later
          return null;
        }
      }));
      const additions = Object.fromEntries(results.filter((r): r is readonly [string, string] => r !== null));
      if (Object.keys(additions).length) {
        setFuriganaMap(prev => ({ ...prev, ...additions }));
      }
    }
  };

  // Fetch mining statistics
  const fetchMiningStats = useCallback(async () => {
    if (!tokens.idToken) return;
    setIsLoadingStats(true);
    try {
      const response = await makeAuthenticatedRequest(
        "GET",
        "/f-api/v1/mining-stats",
        tokens.idToken
      );
      setMiningStats(response);
    } catch (error) {
      console.error("Error fetching mining stats:", error);
    } finally {
      setIsLoadingStats(false);
    }
  }, [tokens.idToken]);

  // Load stats when switching to the Stats tab (tab 4 - Manga is now tab 3)
  useEffect(() => {
    if (activeTab === 4 && tokens.idToken) {
      fetchMiningStats();
    }
  }, [activeTab, tokens.idToken, fetchMiningStats]);

  // Fetch manga-mined cards
  const fetchMangaData = useCallback(async () => {
    if (!tokens.idToken || !userId) return;
    setMangaLoading(true);
    try {
      const url = `/f-api/v1/text-parser-words?userId=${encodeURIComponent(userId)}&collectionName=vocabulary&p_tag=sentence_mining&s_tag=manga&lang=jp`;
      const response = await makeAuthenticatedRequest("GET", url, tokens.idToken);
      const words: VocabularyWord[] = response.words || [];
      setMangaData(words);
      fetchFuriganaForSentences(words.flatMap(w => w.sentences.map(s => s.sentence_original)));
    } catch (error) {
      console.error("Error fetching manga data:", error);
    } finally {
      setMangaLoading(false);
    }
  }, [tokens.idToken, userId]);

  useEffect(() => {
    if (userId && tokens.idToken) fetchMangaData();
  }, [userId, tokens.idToken, fetchMangaData]);

  // Helper function to extract video ID from YouTube, Netflix, or Disney+ URLs
  const extractVideoId = (url: string): string => {
    try {
      if (!url) return '';
      const urlObj = new URL(url);
      // YouTube
      if (urlObj.hostname.includes('youtube.com') || urlObj.hostname.includes('youtu.be')) {
        const v = urlObj.searchParams.get('v');
        if (v) return 'yt:' + v;
        if (urlObj.hostname.includes('youtu.be')) return 'yt:' + urlObj.pathname.slice(1);
        return '';
      }
      // Netflix - e.g. /watch/81625154
      if (urlObj.hostname.includes('netflix.com')) {
        const parts = urlObj.pathname.replace(/^\//, '').split('/');
        if (parts.length >= 2 && parts[0] === 'watch') return 'nf:' + parts[1];
        return '';
      }
      // Disney+ - e.g. /play/<uuid> or /video/<uuid>
      if (urlObj.hostname.includes('disneyplus.com')) {
        const parts = urlObj.pathname.replace(/^\//, '').split('/');
        const playIdx = parts.indexOf('play');
        if (playIdx >= 0 && parts[playIdx + 1]) return 'dp:' + parts[playIdx + 1];
        const vidIdx = parts.indexOf('video');
        if (vidIdx >= 0 && parts[vidIdx + 1]) return 'dp:' + parts[vidIdx + 1];
        return '';
      }
      return '';
    } catch {
      return '';
    }
  };

  // Fetch YouTube video metadata using oEmbed API
  // Also handles Netflix/Disney+ with basic fallback metadata
  const fetchVideoMetadata = useCallback(async (videoUrl: string): Promise<VideoMetadata | null> => {
    try {
      const prefixedId = extractVideoId(videoUrl);
      if (!prefixedId) return null;

      // YouTube - fetch from oEmbed API
      if (prefixedId.startsWith('yt:')) {
        const rawId = prefixedId.slice(3);
        const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${rawId}&format=json`;
        const response = await fetch(oembedUrl);
        if (response.ok) {
          const data = await response.json();
          return {
            title: data.title,
            thumbnail: data.thumbnail_url,
            author: data.author_name,
            author_url: data.author_url,
          };
        }
      }

      // Netflix - no public oEmbed, use basic metadata from notes or URL
      if (prefixedId.startsWith('nf:')) {
        return {
          title: 'Netflix Video',
          thumbnail: '',
          author: 'Netflix',
        };
      }

      // Disney+ - no public oEmbed, use basic metadata
      if (prefixedId.startsWith('dp:')) {
        return {
          title: 'Disney+ Video',
          thumbnail: '',
          author: 'Disney+',
        };
      }
    } catch (error) {
      console.error('Error fetching video metadata:', error);
    }
    return null;
  }, []);

  // Helper: sentences for a word that belong to given video
  const getWordSentencesForVideo = (word: VocabularyWord, videoUrl: string) => {
    const vidId = extractVideoId(videoUrl);
    return (word.sentences || []).filter(s => extractVideoId(s.videoUrl || '') === vidId);
  };

  // Extract unique videos from vocabulary data with aggregation
  useEffect(() => {
    const videoMap = new Map<string, UniqueVideo>();
    
    data.forEach(word => {
      word.sentences.forEach(sentence => {
        if (sentence.videoUrl) {
          const videoId = extractVideoId(sentence.videoUrl);
          if (!videoId) return;

          if (!videoMap.has(sentence.videoUrl)) {
            const cached = videoMetaCache.current.get(sentence.videoUrl);
            videoMap.set(sentence.videoUrl, {
              videoUrl: sentence.videoUrl,
              videoId,
              wordCount: 0,
              words: [],
              metadata: cached,
              loading: !cached,
            });
          }
          
          const video = videoMap.get(sentence.videoUrl)!;
          // Only count each unique word once per video
          if (!video.words.find(w => w.id === word.id)) {
            video.wordCount++;
            video.words.push(word);
          }
        }
      });
    });

    const videos = Array.from(videoMap.values());
    setUniqueVideos(videos);

    // Fetch metadata for all videos (skip ones served from cache above)
    videos.forEach(async (video) => {
      if (video.metadata) return;
      let metadata = await fetchVideoMetadata(video.videoUrl);

      // For Netflix/Disney+ (no oEmbed), try to extract title from word notes
      // Handles both formats:
      //   New: "Netflix | Movie Title | N3"
      //   Old: "Mined from Disney+ | Video: Title | Channel: X | JLPT: N4"
      if (metadata && !metadata.thumbnail && video.words.length > 0) {
        for (const word of video.words) {
          const notes = word.notes || '';
          const parts = notes.split(' | ');
          // Try to find a "Video: ..." part first (old verbose format)
          const videoPart = parts.find(p => p.startsWith('Video: '));
          if (videoPart) {
            metadata = { ...metadata, title: videoPart.replace('Video: ', '') };
            break;
          }
          // New concise format: "Source | Title | JLPT" - take parts[1] unless
          // it is a JLPT level (an exact N1-N5, NOT any title starting with N)
          if (parts.length >= 2) {
            const candidate = parts[1].trim();
            if (candidate && !candidate.startsWith('JLPT') && !candidate.startsWith('Channel') && !/^N[1-5]$/.test(candidate)) {
              metadata = { ...metadata, title: candidate };
              break;
            }
          }
        }
      }

      if (metadata) {
        videoMetaCache.current.set(video.videoUrl, metadata);
        setUniqueVideos(prev => 
          prev.map(v => 
            v.videoUrl === video.videoUrl 
              ? { ...v, metadata, loading: false }
              : v
          )
        );
      }
    });
  }, [data, fetchVideoMetadata]);

  // Split videos into YouTube vs streaming (Netflix/Disney+)
  const youtubeVideos = useMemo(() => uniqueVideos.filter(v => v.videoId.startsWith('yt:')), [uniqueVideos]);
  const streamingVideos = useMemo(() => uniqueVideos.filter(v => v.videoId.startsWith('nf:') || v.videoId.startsWith('dp:')), [uniqueVideos]);

  // Filter data by selected video
  const selectedVideoFilterId = useMemo(() => extractVideoId(selectedVideoFilter || ''), [selectedVideoFilter]);

  // Sort order: newest first (default) or oldest first, using MongoDB ObjectID timestamp
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const filteredData = useMemo(() => {
    let result = data;
    if (selectedVideoFilterId) {
      result = result.filter(word =>
        word.sentences.some(s => extractVideoId(s.videoUrl || '') === selectedVideoFilterId)
      );
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter(word =>
        word.vocabulary_original?.toLowerCase().includes(q) ||
        word.vocabulary_simplified?.toLowerCase().includes(q) ||
        word.vocabulary_english?.toLowerCase().includes(q) ||
        word.notes?.toLowerCase().includes(q) ||
        word.sentences.some(s => s.sentence_original?.toLowerCase().includes(q))
      );
    }
    // Sort by MongoDB ObjectID (first 8 hex chars encode creation timestamp)
    result = [...result].sort((a, b) => {
      const idA = (a._id || a.id || '').substring(0, 8);
      const idB = (b._id || b.id || '').substring(0, 8);
      return sortOrder === 'newest'
        ? idB.localeCompare(idA)
        : idA.localeCompare(idB);
    });
    return result;
  }, [data, selectedVideoFilterId, sortOrder, searchQuery]);

  const sortedMangaData = useMemo(() => {
    return [...mangaData].sort((a, b) => {
      const idA = (a._id || a.id || '').substring(0, 8);
      const idB = (b._id || b.id || '').substring(0, 8);
      return mangaSortOrder === 'newest' ? idB.localeCompare(idA) : idA.localeCompare(idB);
    });
  }, [mangaData, mangaSortOrder]);

  // The portal's knowledge state of every listed word (Knowledge Everywhere):
  // the vocabulary list in the toggled language, the Manga tab in Japanese.
  const studyLang = STUDY_LANG_OF[selectedLanguage];
  const listWords = useMemo(() => data.map(w => w.vocabulary_original), [data]);
  const mangaWords = useMemo(() => mangaData.map(w => w.vocabulary_original), [mangaData]);
  const portal = useLexemeStates(listWords, studyLang, { flags: true });
  const mangaPortal = useLexemeStates(mangaWords, 'ja', { flags: true });
  const dossier = useDossier();
  const [statusBusy, setStatusBusy] = useState<Record<string, boolean>>({});
  // Tiers just written, shown until the knowledge refetch catches up.
  const [expectedTier, setExpectedTier] = useState<Record<string, WordTier>>({});

  const modalVideo = useMemo(() => {
    if (!modalVideoUrl) return null;
    return uniqueVideos.find(v => v.videoUrl === modalVideoUrl) || null;
  }, [modalVideoUrl, uniqueVideos]);

  // Escape closes whichever overlay is open (innermost first)
  useEffect(() => {
    if (!modalVideoUrl && !pendingDelete && !mangaLightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingDelete) setPendingDelete(null);
      else if (mangaLightbox) setMangaLightbox(null);
      else setModalVideoUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalVideoUrl, pendingDelete, mangaLightbox]);

  // Rest of your functions remain the same
  const deleteWord = async (wordId: string, word?: VocabularyWord) => {
    // When confirmation toggle is on, show modal instead of deleting
    if (confirmDelete) {
      setPendingDelete({ id: wordId, word });
      return;
    }
    await executeDelete(wordId, word);
  };

  const executeDelete = async (wordId: string, word?: VocabularyWord) => {
    // Optimistic removal - UI updates instantly
    setData(prev => prev.filter(w => w.id !== wordId));
    setMangaData(prev => prev.filter(w => w.id !== wordId));
    try {
      const sTag = word?.s_tag || 'verbs-1';
      const pTag = word?.p_tag || 'sentence_mining';
      await makeAuthenticatedRequest(
        "DELETE",
        "/f-api/v1/text-parser-words",
        tokens.idToken,
        {
          id: wordId,
          userId,
          collectionName: "vocabulary",
          p_tag: pTag,
          s_tag: sTag,
        }
      );
      notifyWordStatusWritten();
    } catch (error) {
      console.error("Error deleting word:", error);
      showToast({ type: 'error', message: 'Failed to delete word', description: 'The word has been restored.' });
      // Restore by re-fetching on failure
      fetchData();
      fetchMangaData();
    }
  };

  const startEditing = (word: VocabularyWord) => {
    setEditingId(word.id);
    setEditForm({
      vocabulary_simplified: word.vocabulary_simplified,
      vocabulary_english: word.vocabulary_english,
      notes: word.notes || "",
      sentences: word.sentences,
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditForm({});
  };

  const saveEdit = async (wordId: string) => {
    setSaving(true);
    try {
      await makeAuthenticatedRequest(
        "PATCH",
        `/f-api/v1/text-parser-words/${wordId}`,
        tokens.idToken,
        editForm
      );
      setEditingId(null);
      setEditForm({});
      fetchData();
      fetchMangaData();
    } catch (error) {
      console.error("Error updating word:", error);
      showToast({ type: 'error', message: 'Failed to update word', description: 'Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  const updateSentence = (index: number, field: 'sentence_original' | 'sentence_english', value: string) => {
    const updatedSentences = [...(editForm.sentences || [])];
    updatedSentences[index] = { ...updatedSentences[index], [field]: value };
    setEditForm({ ...editForm, sentences: updatedSentences });
  };

  // Play vocabulary audio from the dictionary service's audio bank.
  const playWordAudio = async (word: string, rec?: VocabularyWord) => {
    const noAudio = () =>
      showToast({ type: 'info', message: 'No audio available', description: 'This word is not in the audio bank yet.' });
    
    const audio = new Audio(`/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`);
    audio.play().catch(noAudio);
  };

  const openWordPage = (word) => {
    
    const language = "Japanese";
    const url = `/word-relations?language=${encodeURIComponent(
      language
    )}&word=${encodeURIComponent(word)}`;
    window.open(url, "_blank");
  };

  const openGrammarGraph = (sentence) => {
    const url = `/grammar-graph?sentence=${encodeURIComponent(
      sentence
    )}&language=japanese`;
    window.open(url, "_blank");
  };

  const openSentenceAnalysis = (sentence) => {
    const url = `/sentence-analysis?sentence=${encodeURIComponent(
      sentence
    )}&language=japanese`;
    window.open(url, "_blank");
  };

  const openIchiran = (sentence) => {
    const url = `/ichiran?sentence=${encodeURIComponent(sentence)}`;
    window.open(url, "_blank");
  };

  // Open original video at a specific timestamp
  // YouTube → our immersion text-parser page
  // Netflix/Disney+ → open the actual streaming site (with timestamp if possible)
  const openVideoAtTimestamp = (videoUrl: string, startTime: number) => {
    if (!videoUrl || startTime == null) return;
    const prefixedId = extractVideoId(videoUrl);

    // Netflix - open directly, append time param (seconds)
    if (prefixedId.startsWith('nf:')) {
      const t = Math.floor(startTime);
      const netflixUrl = t > 0 ? `${videoUrl}?t=${t}` : videoUrl;
      window.open(netflixUrl, '_blank');
      return;
    }

    // Disney+ - open directly (no standard timestamp param)
    if (prefixedId.startsWith('dp:')) {
      window.open(videoUrl, '_blank');
      return;
    }

    // YouTube - open in our immersion text-parser
    const langParam = 'ja';
    const url = `/text-parser?type=youtube&url=${encodeURIComponent(videoUrl)}&t=${startTime}&lang=${langParam}`;
    window.open(url, '_blank');
  };

  // ── Status helpers ──────────────────────────────────────

  /** The word's portal state as a quiet pill: dot + tier label. The pill is
   *  reserved (invisible) while knowledge loads so nothing shifts. */
  const stateBadge = (state: WordState | undefined, busy = false) => {
    const meta = state ? TIER_META[state.tier] : TIER_META.new;
    return (
      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium transition-opacity ${meta.chip} ${state ? '' : 'invisible'} ${busy ? 'opacity-50' : ''}`}>
        {state && <WordStateDot word="" lang={studyLang} state={state} />}
        {meta.label}
      </span>
    );
  };

  /** One-tap declaration through the shared word-status door (the same
   *  store the Words tab and the readers read). */
  const cycleStatus = async (word: VocabularyWord, lang: StudyLang, state: WordState | undefined) => {
    const key = `${lang}:${word.vocabulary_original}`;
    if (!state || statusBusy[key] || !tokens.idToken) return;
    setStatusBusy(prev => ({ ...prev, [key]: true }));
    const status = NEXT_DECLARATION[state.tier];
    try {
      const res = await writeWordStatus({
        idToken: tokens.idToken,
        words: [word.vocabulary_original],
        status,
        lang,
        source: 'my_vocabulary',
      });
      const tier = EXPECTED_TIER[status];
      if (tier) {
        setExpectedTier(prev => ({ ...prev, [key]: tier }));
        setTimeout(() => setExpectedTier(prev => {
          const next = { ...prev };
          delete next[key];
          return next;
        }), EXPECTED_MS);
      } else if (status === 'clear' && res?.cleared === 0) {
        // Nothing was declared: the word is known through its flashcard or
        // other study, which a tap here does not override.
        showToast({
          type: 'info',
          message: `${word.vocabulary_original} stays known`,
          description: 'Your reviews count it as known. That outranks a tap here.',
          duration: 10000,
        });
      }
    } catch (error) {
      console.error("Error updating status:", error);
      showToast({ type: 'error', message: 'Failed to update status' });
    } finally {
      setStatusBusy(prev => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  /** The status pill as a button for one word of the list or the Manga tab. */
  const statusButton = (word: VocabularyWord, lang: StudyLang, portalState: WordState | undefined, className = '') => {
    const key = `${lang}:${word.vocabulary_original}`;
    const tier = expectedTier[key];
    const state = portalState && tier ? { ...portalState, tier } : portalState;
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          cycleStatus(word, lang, state);
        }}
        disabled={!state}
        className={className}
        title="Tap to change status"
        aria-label={state ? `Status: ${TIER_META[state.tier].label}. Tap to change` : 'Status loading'}
      >
        {stateBadge(state, Boolean(statusBusy[key]))}
      </button>
    );
  };

  /** Truncate text to ~N chars at word boundary */
  const truncateText = (text: string, maxLen = 35) => {
    if (!text || text.length <= maxLen) return { text: text || '', truncated: false };
    const cut = text.slice(0, maxLen).replace(/\s+\S*$/, '');
    return { text: cut + '…', truncated: true };
  };



  return (
    <div className="min-h-screen bg-white dark:bg-[#2e3440]">
      <div className="container mx-auto px-2 py-4 sm:px-4 sm:py-6">
        {/* Header - stacks on mobile */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 sm:mb-6">
          <h1 className="text-lg sm:text-2xl font-bold text-gray-800 dark:text-[#eceff4]">My Vocabulary</h1>

          {/* Controls - wrap on mobile */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <div className="relative flex-1 sm:flex-none min-w-[8rem]">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-[#81a1c1] pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search words…"
                aria-label="Search vocabulary"
                className="w-full sm:w-44 pl-8 pr-7 py-1.5 text-sm rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            
            {/* Collection Filter */}
            <select
              value={selectedCollection}
              onChange={(e) => setSelectedCollection(e.target.value)}
              className="flex-1 sm:flex-none min-w-0 px-2 sm:px-3 py-1.5 text-sm font-medium rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#eceff4] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
              title="Filter by collection"
            >
              {currentCollections.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {/* Confirm-delete toggle */}
            <label
              onClick={() => setConfirmDelete(!confirmDelete)}
              className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md text-sm border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#eceff4] cursor-pointer select-none"
              title={confirmDelete ? 'Delete confirmation is ON: click to allow instant delete' : 'Delete confirmation is OFF: deletions are instant'}
            >
              <div
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                  confirmDelete ? 'bg-red-400 dark:bg-[#bf616a]' : 'bg-gray-300 dark:bg-[#4c566a]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    confirmDelete ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </div>
              <span className="hidden sm:inline text-xs">{confirmDelete ? 'Confirm delete' : 'Quick delete'}</span>
            </label>
            <button
              onClick={() => setSortOrder(prev => prev === 'newest' ? 'oldest' : 'newest')}
              className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md text-sm border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#434c5e]"
              title={`Sort: ${sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}`}
            >
              <Clock size={16} />
              <span className="hidden sm:inline">{sortOrder === 'newest' ? 'Newest' : 'Oldest'}</span>
            </button>
            <button
              onClick={() => fetchData(selectedVideoFilter || undefined)}
              className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md text-sm border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#434c5e]"
              title="Refresh data"
            >
              <RefreshCw size={16} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        <Tabs activeTabIndex={activeTab} onTabChange={setActiveTab}>
          <Tab label={`Vocabulary List (${filteredData.length})`}>
            {selectedVideoFilter && (
              <div className="mb-4 p-3 bg-blue-50 dark:bg-[#5e81ac]/20 border border-blue-200 dark:border-[#5e81ac] rounded-lg flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Video size={18} className="text-blue-600 dark:text-[#88c0d0] flex-shrink-0" />
                  <span className="text-sm text-blue-800 dark:text-[#eceff4] line-clamp-1">
                    Showing vocabulary from{' '}
                    <span className="font-medium">
                      {uniqueVideos.find(v => v.videoUrl === selectedVideoFilter)?.metadata?.title || 'selected video'}
                    </span>
                  </span>
                </div>
                <button
                  onClick={() => { setSelectedVideoFilter(null); fetchData(); }}
                  className="text-sm text-blue-600 dark:text-[#88c0d0] hover:text-blue-800 dark:hover:text-[#5e81ac] font-medium"
                >
                  Clear filter
                </button>
              </div>
            )}

            {isLoadingData && (
              <div className="mb-4 p-3 bg-gray-50 dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] rounded-lg flex items-center gap-2 text-gray-600 dark:text-[#d8dee9]">
                <RefreshCw size={16} className="animate-spin" />
                Loading filtered results...
              </div>
            )}

            {/* Mobile view - Cards (tighter layout) */}
      <div className="md:hidden space-y-2">
        {filteredData.map((word) => {
          const isEditing = editingId === word.id;
          
          return (
          <div key={word.id} className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm dark:shadow-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden">
            <div className="p-2 border-b border-gray-100 dark:border-[#4c566a]">
              <div className="flex justify-between items-start">
                {isEditing ? (
                  <div>
                    <span className="text-lg font-semibold text-gray-800 dark:text-[#eceff4]">{word.vocabulary_original}</span>
                    <input
                      type="text"
                      value={editForm.vocabulary_simplified || ''}
                      onChange={(e) => setEditForm({ ...editForm, vocabulary_simplified: e.target.value })}
                      className="mt-1 block w-32 px-2 py-1 text-xs border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4]"
                      placeholder="Reading (kana)"
                      title="Edit reading"
                    />
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1">
                    <a
                      onClick={() => dossier.open(word.vocabulary_original, studyLang)}
                      className="inline-block cursor-pointer"
                    >
                      <ruby className="text-lg text-gray-800 dark:text-[#eceff4]">
                        <span className="font-semibold">{word.vocabulary_original}</span>
                        <rt className="text-xs font-normal text-gray-500 dark:text-[#81a1c1]">
                          {selectedLanguage === 'jp' ? (
                            <WordPitch word={word.vocabulary_original} reading={word.vocabulary_simplified} showNumber={false} fallback={word.vocabulary_simplified} />
                          ) : word.vocabulary_simplified}
                        </rt>
                      </ruby>
                    </a>
                    <button
                        onClick={() => playWordAudio(word.vocabulary_original, word)}
                        className="p-1 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                        title="Play audio"
                        aria-label="Play audio"
                      >
                        <Volume2 size={14} />
                      </button>
                  </div>
                )}
                <div className="flex gap-1">
                  {!isEditing ? (
                    <>
                      <button
                        onClick={() => startEditing(word)}
                        className="text-blue-500 dark:text-[#5e81ac] p-1 rounded-full hover:bg-blue-50 dark:hover:bg-[#5e81ac]/20 transition-colors"
                        aria-label="Edit"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        onClick={() => deleteWord(word.id, word)}
                        className="text-red-500 dark:text-[#bf616a] p-1 rounded-full hover:bg-red-50 dark:hover:bg-[#bf616a]/20 transition-colors"
                        aria-label="Delete"
                      >
                        <Trash2 size={16} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => saveEdit(word.id)}
                        disabled={saving}
                        className="text-green-500 dark:text-[#a3be8c] p-1 rounded-full hover:bg-green-50 dark:hover:bg-[#a3be8c]/20 transition-colors disabled:opacity-50"
                        aria-label="Save"
                      >
                        <Save size={16} />
                      </button>
                      <button
                        onClick={cancelEditing}
                        className="text-gray-500 dark:text-[#81a1c1] p-1 rounded-full hover:bg-gray-50 dark:hover:bg-[#4c566a]/20 transition-colors"
                        aria-label="Cancel"
                      >
                        <X size={16} />
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 mt-1">
                {statusButton(word, studyLang, portal.get(word.vocabulary_original))}
              </div>
              {isEditing ? (
                <input
                  type="text"
                  value={editForm.vocabulary_english || ''}
                  onChange={(e) => setEditForm({ ...editForm, vocabulary_english: e.target.value })}
                  className="w-full mt-1 px-2 py-1 text-xs border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4]"
                  placeholder="English translation"
                />
              ) : (
                <p className="text-xs text-gray-600 dark:text-[#d8dee9] mt-0.5">{word.vocabulary_english}</p>
              )}
            </div>

            <div className="px-2 py-2 bg-gray-50 dark:bg-[#2e3440]">
              <h3 className="text-xs font-medium text-gray-700 dark:text-[#d8dee9] mb-1">Sentences</h3>
              {(isEditing ? editForm.sentences : word.sentences)?.map((sentence, sIndex) => (
                <div key={sIndex} className="mb-2 last:mb-0 bg-white dark:bg-[#434c5e] p-1.5 rounded border border-gray-100 dark:border-[#4c566a]">
                  {isEditing ? (
                    <>
                      <textarea
                        value={sentence.sentence_original}
                        onChange={(e) => updateSentence(sIndex, 'sentence_original', e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4] mb-1"
                        rows={2}
                        placeholder={`${LANG_NAME[selectedLanguage]} sentence`}
                        title={`Edit ${LANG_NAME[selectedLanguage]} sentence`}
                      />
                      <textarea
                        value={sentence.sentence_english}
                        onChange={(e) => updateSentence(sIndex, 'sentence_english', e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4]"
                        rows={2}
                        placeholder="English translation"
                        title="Edit English translation"
                      />
                    </>
                  ) : (
                    <>
                      <div className="text-xs leading-snug text-gray-800 dark:text-[#eceff4]">
                        {furiganaMap[sentence.sentence_original] ?
                          parse(furiganaMap[sentence.sentence_original]) :
                          sentence.sentence_original
                        }
                      </div>
                      <p className="text-xs text-gray-500 dark:text-[#d8dee9] mt-1 leading-tight">{sentence.sentence_english}</p>
                      {sentence.sentence_picture && (
                        <ImageLightbox
                          src={sentence.sentence_picture}
                          containerClassName="mt-2 rounded-lg overflow-hidden border border-gray-200 dark:border-[#4c566a]"
                          className="w-full max-h-32 object-contain bg-black/5 dark:bg-black/20"
                        />
                      )}
                    </>
                  )}
                  {sentence.videoUrl && sentence.startTime != null && !isEditing && (
                    <button
                      onClick={() => openVideoAtTimestamp(sentence.videoUrl, sentence.startTime)}
                      className="mt-1 flex items-center gap-1 text-xs text-indigo-600 dark:text-[#5e81ac] hover:text-indigo-800 dark:hover:text-[#88c0d0]"
                      title="Open video at this timestamp"
                    >
                      <Video size={12} />
                      <Clock size={12} />
                      <span>{Math.floor(sentence.startTime/60)}:{String(Math.floor(sentence.startTime%60)).padStart(2,'0')}</span>
                    </button>
                  )}
                  {!isEditing && (
                    <button
                      onClick={() => openIchiran(sentence.sentence_original)}
                      className="mt-1 inline-flex items-center gap-1 text-xs text-purple-600 dark:text-[#b48ead] hover:text-purple-800 dark:hover:text-[#b48ead]/80 opacity-60 hover:opacity-100 transition-opacity"
                      title="Analyze with Ichiran"
                    >
                      <Languages size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="px-2 py-1.5 border-t border-gray-100 dark:border-[#4c566a] flex justify-between items-center">
              <div className="flex-1">
                {word.notes || isEditing ? (
                  <>
                    {isEditing ? (
                      <textarea
                        value={editForm.notes || ''}
                        onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                        className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4]"
                        rows={2}
                        placeholder="Add notes..."
                      />
                    ) : (
                      <p className="text-xs text-gray-600 dark:text-[#d8dee9] leading-tight" title={word.notes}>
                        {truncateText(word.notes || '', 40).text}
                      </p>
                    )}
                  </>
                ) : (
                  <span className="text-xs text-gray-400 dark:text-[#81a1c1]">&mdash;</span>
                )}
              </div>
              {!isEditing && selectedLanguage === 'jp' && (
                <div className="flex">
                  <button
                    onClick={() => openGrammarGraph(word.sentences.map((s) => s.sentence_original).join(""))}
                    className="p-1.5 text-indigo-600 dark:text-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/20 rounded-full transition-colors"
                    title="Open in Sentence Analyzer"
                  >
                    <ChartBar size={16} />
                  </button>
                  <button
                    onClick={() => openSentenceAnalysis(word.sentences.map((s) => s.sentence_original).join(""))}
                    className="p-1.5 text-emerald-600 dark:text-[#a3be8c] hover:bg-emerald-50 dark:hover:bg-[#a3be8c]/20 rounded-full transition-colors ml-1"
                    title="Sentence Analysis"
                  >
                    <Activity size={16} />
                  </button>
                </div>
              )}
            </div>
          </div>
        )})}
      </div>

      {/* Desktop view - Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="min-w-full bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] rounded-lg shadow-sm dark:shadow-lg">
          <thead className="bg-gray-50 dark:bg-[#434c5e]">
            <tr>
              <th className="py-3 px-4 border-b border-gray-200 dark:border-[#4c566a] text-left text-xs font-medium text-gray-600 dark:text-[#d8dee9] uppercase tracking-wider">
                {LANG_NAME[selectedLanguage]}
              </th>
              <th className="py-3 px-4 border-b border-gray-200 dark:border-[#4c566a] text-left text-xs font-medium text-gray-600 dark:text-[#d8dee9] uppercase tracking-wider">
                English
              </th>
              <th className="py-3 px-4 border-b border-gray-200 dark:border-[#4c566a] text-left text-xs font-medium text-gray-600 dark:text-[#d8dee9] uppercase tracking-wider">
                Status
              </th>
              <th className="py-3 px-4 border-b border-gray-200 dark:border-[#4c566a] text-left text-xs font-medium text-gray-600 dark:text-[#d8dee9] uppercase tracking-wider">
                {selectedLanguage === 'jp' ? 'Sentences with Furigana' : 'Sentences'}
              </th>
              <th className="py-3 px-4 border-b border-gray-200 dark:border-[#4c566a] text-left text-xs font-medium text-gray-600 dark:text-[#d8dee9] uppercase tracking-wider">
                Notes
              </th>
              <th className="py-3 px-4 border-b border-gray-200 dark:border-[#4c566a] text-left text-xs font-medium text-gray-600 dark:text-[#d8dee9] uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-[#4c566a]">
            {filteredData.map((word) => {
              const isEditing = editingId === word.id;
              
              return (
              <tr key={word.id} className="hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors">
                {/* Japanese with furigana and link */}
                <td className="py-3 px-4">
                  {isEditing ? (
                    <div>
                      <span className="text-lg font-semibold text-gray-800 dark:text-[#eceff4]">{word.vocabulary_original}</span>
                      <input
                        type="text"
                        value={editForm.vocabulary_simplified || ''}
                        onChange={(e) => setEditForm({ ...editForm, vocabulary_simplified: e.target.value })}
                        className="mt-1 block w-28 px-2 py-1 text-xs border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4]"
                        placeholder="Reading (kana)"
                        title="Edit reading"
                      />
                    </div>
                  ) : (
                  <div className="inline-flex items-center gap-1">
                    <a
                      onClick={() => dossier.open(word.vocabulary_original, studyLang)}
                      className="inline-block cursor-pointer text-indigo-600 dark:text-[#5e81ac] hover:text-indigo-800 dark:hover:text-[#88c0d0]"
                    >
                      <ruby className="text-lg text-gray-800 dark:text-[#eceff4]">
                        <span className="font-semibold">{word.vocabulary_original}</span>
                        <rt className="text-xs font-normal text-gray-500 dark:text-[#81a1c1]">
                          {selectedLanguage === 'jp' ? (
                            <WordPitch word={word.vocabulary_original} reading={word.vocabulary_simplified} showNumber={false} fallback={word.vocabulary_simplified} />
                          ) : word.vocabulary_simplified}
                        </rt>
                      </ruby>
                    </a>
                    <ExternalLink
                      size={14}
                      className="text-indigo-600 dark:text-[#5e81ac] opacity-70 hover:opacity-100 transition-opacity cursor-pointer flex-shrink-0"
                      onClick={() => openWordPage(word.vocabulary_original)}
                    />
                    <button
                        onClick={() => playWordAudio(word.vocabulary_original, word)}
                        className="p-0.5 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors flex-shrink-0"
                        title="Play audio"
                        aria-label="Play audio"
                      >
                        <Volume2 size={14} />
                      </button>
                  </div>
                  )}
                  {(word.p_tag || word.s_tag) && (
                    <div className="text-[10px] text-gray-400 dark:text-[#81a1c1]/70 mt-0.5 font-mono leading-tight">
                      {word.p_tag && <span>{word.p_tag}</span>}
                      {word.p_tag && word.s_tag && <span> / </span>}
                      {word.s_tag && <span>{word.s_tag}</span>}
                    </div>
                  )}
                </td>

                {/* English */}
                <td className="py-3 px-4 text-sm text-gray-700 dark:text-[#d8dee9] max-w-[180px]">
                  {isEditing ? (
                    <input
                      type="text"
                      value={editForm.vocabulary_english || ''}
                      onChange={(e) => setEditForm({ ...editForm, vocabulary_english: e.target.value })}
                      className="w-full px-2 py-1 text-sm border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4]"
                      placeholder="English translation"
                    />
                  ) : (
                    <span className="line-clamp-2" title={word.vocabulary_english}>{word.vocabulary_english}</span>
                  )}
                </td>

                {/* Status */}
                <td className="py-3 px-3">
                  {statusButton(word, studyLang, portal.get(word.vocabulary_original))}
                </td>

                {/* Sentences with Furigana */}
                <td className="py-3 px-4">
                  {(isEditing ? editForm.sentences : word.sentences)?.map((sentence, sIndex) => (
                    <div key={sIndex} className="mb-3 last:mb-0">
                      {isEditing ? (
                        <>
                          <textarea
                            value={sentence.sentence_original}
                            onChange={(e) => updateSentence(sIndex, 'sentence_original', e.target.value)}
                            className="w-full px-2 py-1 text-sm border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4] mb-1"
                            rows={2}
                            placeholder={`${LANG_NAME[selectedLanguage]} sentence`}
                          />
                          <textarea
                            value={sentence.sentence_english}
                            onChange={(e) => updateSentence(sIndex, 'sentence_english', e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-500 dark:text-[#d8dee9]"
                            rows={2}
                            placeholder="English translation"
                          />
                        </>
                      ) : (
                        <>
                          <div className="text-sm text-gray-800 dark:text-[#eceff4]">
                            {furiganaMap[sentence.sentence_original] ?
                              parse(furiganaMap[sentence.sentence_original]) :
                              sentence.sentence_original
                            }
                          </div>
                          <p className="text-xs text-gray-500 dark:text-[#d8dee9] mt-1">
                            {sentence.sentence_english}
                          </p>
                          {sentence.sentence_picture && (
                            <ImageLightbox
                              src={sentence.sentence_picture}
                              containerClassName="mt-2 rounded-lg overflow-hidden border border-gray-200 dark:border-[#4c566a]"
                              className="w-full max-h-32 object-contain bg-black/5 dark:bg-black/20"
                            />
                          )}
                          {sentence.videoUrl && sentence.startTime != null && (
                            <button
                              onClick={() => openVideoAtTimestamp(sentence.videoUrl, sentence.startTime)}
                              className="mt-1 inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-[#5e81ac] hover:text-indigo-800 dark:hover:text-[#88c0d0]"
                              title="Open video at this timestamp"
                            >
                              <Video size={12} />
                              <Clock size={12} />
                              <span>{Math.floor(sentence.startTime/60)}:{String(Math.floor(sentence.startTime%60)).padStart(2,'0')}</span>
                            </button>
                          )}
                          <button
                            onClick={() => openIchiran(sentence.sentence_original)}
                            className="mt-1 inline-flex items-center gap-1 text-xs text-purple-600 dark:text-[#b48ead] hover:text-purple-800 dark:hover:text-[#b48ead]/80 opacity-60 hover:opacity-100 transition-opacity"
                            title="Analyze with Ichiran"
                          >
                            <Languages size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                </td>

                {/* Notes */}
                <td className="py-3 px-4 text-sm text-gray-600 dark:text-[#d8dee9] max-w-[200px]">
                  {isEditing ? (
                    <textarea
                      value={editForm.notes || ''}
                      onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                      className="w-full px-2 py-1 text-sm border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4]"
                      rows={3}
                      placeholder="Add notes..."
                    />
                  ) : word.notes ? (
                    (() => {
                      const { text: trunc, truncated } = truncateText(word.notes, 35);
                      return truncated ? (
                        <span className="group relative cursor-help" title={word.notes}>
                          <span className="text-xs">{trunc}</span>
                        </span>
                      ) : (
                        <span className="text-xs">{word.notes}</span>
                      );
                    })()
                  ) : (
                    <span className="text-gray-400 dark:text-[#81a1c1] italic text-xs">-</span>
                  )}
                </td>

                {/* Actions */}
                <td className="py-3 px-4">
                  <div className="flex space-x-2">
                    {!isEditing ? (
                      <>
                        <button
                          onClick={() => startEditing(word)}
                          className="p-1.5 text-blue-600 dark:text-[#5e81ac] hover:bg-blue-50 dark:hover:bg-[#5e81ac]/20 rounded transition-colors"
                          title="Edit"
                        >
                          <Edit2 size={18} />
                        </button>
                        {selectedLanguage === 'jp' && (
                          <>
                            <button
                              onClick={() => openGrammarGraph(word.sentences.map((s) => s.sentence_original).join(""))}
                              className="p-1.5 text-indigo-600 dark:text-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/20 rounded transition-colors"
                              title="Open in Sentence Analyzer"
                            >
                              <ChartBar size={18} />
                            </button>
                            <button
                              onClick={() => openSentenceAnalysis(word.sentences.map((s) => s.sentence_original).join(""))}
                              className="p-1.5 text-emerald-600 dark:text-[#a3be8c] hover:bg-emerald-50 dark:hover:bg-[#a3be8c]/20 rounded transition-colors"
                              title="Sentence Analysis"
                            >
                              <Activity size={18} />
                            </button>
                            <button
                              onClick={() => openIchiran(word.sentences.map((s) => s.sentence_original).join(""))}
                              className="p-1.5 text-purple-600 dark:text-[#b48ead] hover:bg-purple-50 dark:hover:bg-[#b48ead]/20 rounded transition-colors"
                              title="Ichiran Analyzer"
                            >
                              <Languages size={18} />
                            </button>
                          </>
                        )}
                        <button
                          onClick={() =>
                            window.open(
                              `/word-relations?word=${encodeURIComponent(word.vocabulary_original)}&language=Japanese`,
                              "_blank"
                            )
                          }
                          className="p-1.5 text-indigo-600 dark:text-[#88c0d0] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/20 rounded transition-colors"
                          title="Word Web - conjugations, synonyms & related words"
                        >
                          <Network size={18} />
                        </button>
                        <button
                          onClick={() => deleteWord(word.id, word)}
                          className="p-1.5 text-red-500 dark:text-[#bf616a] hover:bg-red-50 dark:hover:bg-[#bf616a]/20 rounded transition-colors"
                          title="Delete"
                        >
                          <Trash2 size={18} />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => saveEdit(word.id)}
                          disabled={saving}
                          className="p-1.5 text-green-600 dark:text-[#a3be8c] hover:bg-green-50 dark:hover:bg-[#a3be8c]/20 rounded transition-colors disabled:opacity-50"
                          title="Save"
                        >
                          <Save size={18} />
                        </button>
                        <button
                          onClick={cancelEditing}
                          className="p-1.5 text-gray-500 dark:text-[#81a1c1] hover:bg-gray-50 dark:hover:bg-[#4c566a]/20 rounded transition-colors"
                          title="Cancel"
                        >
                          <X size={18} />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            )})}
          </tbody>
        </table>
      </div>

      {filteredData.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-center bg-gray-50 dark:bg-[#3b4252] rounded-lg border border-gray-200 dark:border-[#4c566a] mt-4">
          <BookOpen size={32} className="text-gray-400 dark:text-[#81a1c1] mb-2" />
          <p className="text-gray-600 dark:text-[#d8dee9]">
            {searchQuery.trim()
              ? `No matches for "${searchQuery.trim()}"`
              : selectedVideoFilter ? 'No vocabulary from this video' : 'No vocabulary items found'}
          </p>
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] mt-1">
            {searchQuery.trim() ? 'Try a different search term' : 'Items you add will appear here'}
          </p>
        </div>
      )}
          </Tab>

          <Tab label={`Source Videos (${youtubeVideos.length})`}>
            {youtubeVideos.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center bg-gray-50 dark:bg-[#3b4252] rounded-lg border border-gray-200 dark:border-[#4c566a]">
                <Video size={32} className="text-gray-400 dark:text-[#81a1c1] mb-2" />
                <p className="text-gray-600 dark:text-[#d8dee9]">No YouTube videos found</p>
                <p className="text-sm text-gray-500 dark:text-[#81a1c1] mt-1">
                  YouTube videos you mine vocabulary from will appear here
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {youtubeVideos.map((video) => (
                  <div
                    key={video.videoUrl}
                    onClick={() => setModalVideoUrl(video.videoUrl)}
                    className="rounded-lg sm:rounded-xl shadow-md dark:shadow-lg overflow-hidden transition-all hover:shadow-lg hover:-translate-y-0.5 bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] cursor-pointer group"
                  >
                    {/* Video Thumbnail */}
                    <div className="aspect-video w-full overflow-hidden relative">
                      {video.metadata?.thumbnail ? (
                        <Image
                          src={video.metadata.thumbnail}
                          alt={video.metadata.title || 'Video thumbnail'}
                          fill
                          className="object-cover transition-transform group-hover:scale-105"
                          unoptimized
                        />
                      ) : (
                        <div className="w-full h-full bg-gray-200 dark:bg-[#2e3440] flex items-center justify-center">
                          {video.loading ? (
                            <RefreshCw className="animate-spin text-gray-400 dark:text-[#81a1c1]" size={24} />
                          ) : (
                            <Video className="text-gray-400 dark:text-[#81a1c1]" size={24} />
                          )}
                        </div>
                      )}
                      {/* Hover overlay - view words (desktop only) */}
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:flex items-center justify-center">
                        <BookOpen size={28} className="text-white" />
                      </div>
                      {/* Play button - opens in immersion */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openVideoAtTimestamp(video.videoUrl, 0);
                        }}
                        className="absolute bottom-1.5 left-1.5 sm:bottom-2 sm:left-2 p-1.5 sm:p-2 rounded-full bg-white/90 dark:bg-[#2e3440]/90 text-indigo-600 dark:text-[#88c0d0] hover:bg-white dark:hover:bg-[#3b4252] hover:scale-110 transition-all shadow-md z-10"
                        title="Watch in Immersion"
                      >
                        <Play size={14} className="sm:w-4 sm:h-4" fill="currentColor" />
                      </button>
                      {/* View Words button - always visible on mobile */}
                      <div className="absolute bottom-1.5 right-1.5 sm:hidden p-1.5 rounded-full bg-white/90 dark:bg-[#2e3440]/90 text-indigo-600 dark:text-[#88c0d0] shadow-md">
                        <BookOpen size={14} />
                      </div>
                      {/* Word count badge */}
                      <div className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded text-[10px] sm:text-xs font-medium bg-indigo-600/90 dark:bg-[#5e81ac]/90 text-white">
                        {video.wordCount} {video.wordCount === 1 ? 'word' : 'words'}
                      </div>
                    </div>

                    {/* Video Info - compact */}
                    <div className="p-2 sm:p-3">
                      {video.metadata ? (
                        <>
                          <h3 className="text-xs sm:text-sm font-medium line-clamp-2 text-gray-900 dark:text-[#eceff4] leading-tight">
                            {video.metadata.title}
                          </h3>
                          {video.metadata.author && (
                            <p className="text-[10px] sm:text-xs text-gray-500 dark:text-[#81a1c1] mt-1 truncate">
                              {video.metadata.author}
                            </p>
                          )}
                        </>
                      ) : (
                        <div className="h-8 bg-gray-100 dark:bg-[#2e3440] rounded animate-pulse" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Tab>

          <Tab label={`Streaming (${streamingVideos.length})`}>
            {streamingVideos.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center bg-gray-50 dark:bg-[#3b4252] rounded-lg border border-gray-200 dark:border-[#4c566a]">
                <Video size={32} className="text-gray-400 dark:text-[#81a1c1] mb-2" />
                <p className="text-gray-600 dark:text-[#d8dee9]">No streaming videos found</p>
                <p className="text-sm text-gray-500 dark:text-[#81a1c1] mt-1">
                  Netflix and Disney+ videos you mine vocabulary from will appear here
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {streamingVideos.map((video) => {
                  const platform = video.videoId.startsWith('nf:') ? 'Netflix' : 'Disney+';
                  const platformColor = video.videoId.startsWith('nf:')
                    ? 'bg-red-100 text-red-700 dark:bg-[#bf616a]/20 dark:text-[#bf616a]'
                    : 'bg-blue-100 text-blue-700 dark:bg-[#5e81ac]/20 dark:text-[#88c0d0]';
                  return (
                    <div
                      key={video.videoUrl}
                      onClick={() => setModalVideoUrl(video.videoUrl)}
                      className="flex items-center gap-4 p-4 rounded-lg bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] hover:shadow-md dark:hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer group"
                    >
                      {/* Platform badge */}
                      <div className={`flex-shrink-0 px-2.5 py-1 rounded-md text-xs font-medium ${platformColor}`}>
                        {platform}
                      </div>

                      {/* Title & word count */}
                      <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-medium text-gray-900 dark:text-[#eceff4] truncate">
                          {video.metadata?.title || platform + ' Video'}
                        </h3>
                        {video.metadata?.author && video.metadata.author !== platform && (
                          <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5 truncate">{video.metadata.author}</p>
                        )}
                      </div>

                      {/* Word count */}
                      <div className="flex-shrink-0 px-2 py-1 rounded text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-[#5e81ac]/20 dark:text-[#88c0d0]">
                        {video.wordCount} {video.wordCount === 1 ? 'word' : 'words'}
                      </div>

                      {/* Arrow */}
                      <svg className="flex-shrink-0 w-4 h-4 text-gray-400 dark:text-[#81a1c1] group-hover:text-gray-600 dark:group-hover:text-[#88c0d0] transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  );
                })}
              </div>
            )}
          </Tab>

          {/* Manga Mining Tab */}
          <Tab label={`Manga (${mangaData.length})`}>
            <div className="py-1">
              {/* Toolbar */}
              <div className="flex items-center justify-between mb-4 gap-2">
                <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
                  Cards mined from manga - includes scene images
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMangaSortOrder(prev => prev === 'newest' ? 'oldest' : 'newest')}
                    className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#434c5e]"
                    title={`Sort: ${mangaSortOrder === 'newest' ? 'Newest first' : 'Oldest first'}`}
                  >
                    <Clock size={13} />
                    {mangaSortOrder === 'newest' ? 'Newest' : 'Oldest'}
                  </button>
                  <button
                    type="button"
                    onClick={fetchMangaData}
                    className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#434c5e]"
                    title="Refresh"
                  >
                    <RefreshCw size={13} className={mangaLoading ? 'animate-spin' : ''} />
                    Refresh
                  </button>
                </div>
              </div>

              {mangaLoading && (
                <div className="flex items-center justify-center py-16 text-gray-400 dark:text-[#81a1c1]">
                  <RefreshCw size={16} className="animate-spin mr-2 opacity-60" />
                  <span className="text-sm">Loading manga cards...</span>
                </div>
              )}

              {!mangaLoading && sortedMangaData.length === 0 && (
                <div className="text-center py-16">
                  <BookOpen size={36} className="mx-auto mb-3 text-gray-200 dark:text-[#434c5e]" />
                  <p className="text-sm text-gray-400 dark:text-[#81a1c1]">No manga cards yet</p>
                  <p className="text-xs text-gray-300 dark:text-[#4c566a] mt-1">Mine words in the Manga Reader to see them here</p>
                </div>
              )}

              {!mangaLoading && sortedMangaData.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {sortedMangaData.map((word) => {
                    const isEditing = editingId === word.id;
                    const hasPicture = word.sentences.some(s => s.sentence_picture);
                    return (
                      <div
                        key={word.id}
                        className="bg-white dark:bg-[#3b4252] rounded-xl border border-gray-200 dark:border-[#4c566a] shadow-sm overflow-hidden flex flex-col"
                      >
                        {/* Scene image */}
                        {hasPicture && !isEditing && (
                          <div
                            className="cursor-zoom-in bg-black/5 dark:bg-black/20 border-b border-gray-100 dark:border-[#4c566a]"
                            onClick={() => {
                              const pic = word.sentences.find(s => s.sentence_picture)?.sentence_picture;
                              if (pic) setMangaLightbox(pic);
                            }}
                          >
                            <img
                              src={word.sentences.find(s => s.sentence_picture)?.sentence_picture}
                              alt="manga scene"
                              className="w-full max-h-40 object-contain"
                            />
                          </div>
                        )}

                        {/* Card body */}
                        <div className="p-3 flex-1 flex flex-col gap-2">
                          {/* Word + status */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <a
                                onClick={() => !isEditing && dossier.open(word.vocabulary_original, 'ja')}
                                className={`text-lg font-bold ${!isEditing ? 'cursor-pointer text-indigo-600 dark:text-[#5e81ac] hover:text-indigo-800 dark:hover:text-[#88c0d0]' : 'text-gray-800 dark:text-[#eceff4]'}`}
                              >
                                {word.vocabulary_original}
                              </a>
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editForm.vocabulary_simplified || ''}
                                  onChange={(e) => setEditForm({ ...editForm, vocabulary_simplified: e.target.value })}
                                  className="px-1.5 py-0.5 text-xs border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9] w-28"
                                  placeholder="Reading"
                                />
                              ) : (
                                <>
                                  {word.vocabulary_simplified && (
                                    <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
                                      {selectedLanguage === 'jp' ? (
                                        <WordPitch word={word.vocabulary_original} reading={word.vocabulary_simplified} fallback={word.vocabulary_simplified} />
                                      ) : word.vocabulary_simplified}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => playWordAudio(word.vocabulary_original, word)}
                                    className="p-1 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                                    title="Play audio"
                                    aria-label="Play audio"
                                  >
                                    <Volume2 size={13} />
                                  </button>
                                </>
                              )}
                            </div>
                            {statusButton(word, 'ja', mangaPortal.get(word.vocabulary_original), 'flex-shrink-0 mt-0.5')}
                          </div>

                          {/* English meaning */}
                          {isEditing ? (
                            <input
                              type="text"
                              value={editForm.vocabulary_english || ''}
                              onChange={(e) => setEditForm({ ...editForm, vocabulary_english: e.target.value })}
                              className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4]"
                              placeholder="English meaning"
                            />
                          ) : (
                            <p className="text-xs text-gray-600 dark:text-[#d8dee9] leading-snug">{word.vocabulary_english}</p>
                          )}

                          {/* Sentences */}
                          <div className="space-y-1.5 mt-auto">
                            {word.sentences.map((s, si) => (
                              <div key={si} className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-2 text-xs border border-gray-100 dark:border-[#4c566a]">
                                {isEditing ? (
                                  <div className="space-y-1">
                                    <input
                                      type="text"
                                      value={(editForm.sentences?.[si]?.sentence_original) ?? s.sentence_original}
                                      onChange={(e) => updateSentence(si, 'sentence_original', e.target.value)}
                                      className="w-full px-1.5 py-0.5 border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#eceff4]"
                                      placeholder={`${LANG_NAME[selectedLanguage]} sentence`}
                                    />
                                    <input
                                      type="text"
                                      value={(editForm.sentences?.[si]?.sentence_english) ?? s.sentence_english}
                                      onChange={(e) => updateSentence(si, 'sentence_english', e.target.value)}
                                      className="w-full px-1.5 py-0.5 border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#3b4252] text-gray-500 dark:text-[#81a1c1]"
                                      placeholder="English translation"
                                    />
                                  </div>
                                ) : (
                                  <>
                                    <div className="text-gray-800 dark:text-[#eceff4] leading-snug">
                                      {furiganaMap[s.sentence_original] ? parse(furiganaMap[s.sentence_original]) : s.sentence_original}
                                    </div>
                                    {s.sentence_english && (
                                      <div className="text-gray-500 dark:text-[#81a1c1] mt-0.5">{s.sentence_english}</div>
                                    )}
                                    {selectedLanguage === 'jp' && (
                                    <div className="flex items-center gap-2 mt-1">
                                      <button
                                        type="button"
                                        onClick={() => openIchiran(s.sentence_original)}
                                        className="text-purple-600 dark:text-[#b48ead] hover:opacity-80 opacity-60 transition-opacity"
                                        title="Analyze with Ichiran"
                                      >
                                        <Languages size={11} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openGrammarGraph(s.sentence_original)}
                                        className="text-indigo-600 dark:text-[#5e81ac] hover:opacity-80 opacity-60 transition-opacity"
                                        title="Grammar graph"
                                      >
                                        <ChartBar size={11} />
                                      </button>
                                    </div>
                                    )}
                                  </>
                                )}
                              </div>
                            ))}
                          </div>

                          {/* Notes */}
                          {isEditing && (
                            <textarea
                              value={editForm.notes || ''}
                              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                              className="w-full px-2 py-1 text-xs border border-gray-300 dark:border-[#4c566a] rounded bg-white dark:bg-[#2e3440] text-gray-700 dark:text-[#eceff4]"
                              rows={2}
                              placeholder="Notes..."
                            />
                          )}
                        </div>

                        {/* Footer actions */}
                        <div className="px-3 py-2 border-t border-gray-100 dark:border-[#4c566a] flex items-center justify-between">
                          {isEditing ? (
                            <div className="flex gap-2 w-full">
                              <button
                                type="button"
                                onClick={() => saveEdit(word.id)}
                                disabled={saving}
                                className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium bg-indigo-600 dark:bg-[#5e81ac] text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] disabled:opacity-50 transition-colors"
                                aria-label="Save"
                              >
                                <Save size={13} /> Save
                              </button>
                              <button
                                type="button"
                                onClick={cancelEditing}
                                className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-md text-xs font-medium border border-gray-300 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
                                aria-label="Cancel"
                              >
                                <X size={13} /> Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEditing(word)}
                                  className="p-1.5 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/20 rounded transition-colors"
                                  title="Edit"
                                  aria-label="Edit"
                                >
                                  <Edit2 size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteWord(word.id, word)}
                                  className="p-1.5 text-gray-400 dark:text-[#81a1c1] hover:text-red-600 dark:hover:text-[#bf616a] hover:bg-red-50 dark:hover:bg-[#bf616a]/20 rounded transition-colors"
                                  title="Delete"
                                  aria-label="Delete"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => openWordPage(word.vocabulary_original)}
                                className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-[#5e81ac] hover:text-indigo-800 dark:hover:text-[#88c0d0] transition-colors"
                                title="Open word details"
                              >
                                <ExternalLink size={13} />
                                Details
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Image lightbox */}
            {mangaLightbox && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 dark:bg-black/90 p-4"
                onClick={() => setMangaLightbox(null)}
              >
                <img
                  src={mangaLightbox}
                  alt="manga scene"
                  className="max-w-full max-h-full rounded-lg shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                />
                <button
                  type="button"
                  onClick={() => setMangaLightbox(null)}
                  className="absolute top-4 right-4 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>
            )}
          </Tab>

          {/* Mining Stats Tab */}
          <Tab label="Mining Stats">
            <div className="space-y-5 py-1">
              {isLoadingStats ? (
                <div className="flex items-center justify-center py-16 text-gray-400 dark:text-[#81a1c1]">
                  <RefreshCw size={16} className="animate-spin mr-2 opacity-60" />
                  <span className="text-sm">Loading statistics...</span>
                </div>
              ) : miningStats ? (
                <>
                  {/* Top stats row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-lg bg-gray-50 dark:bg-[#2e3440] px-4 py-3.5">
                      <div className="text-2xl font-semibold text-gray-800 dark:text-[#eceff4] tabular-nums">{miningStats.total_words}</div>
                      <div className="text-[11px] text-gray-400 dark:text-[#81a1c1] mt-0.5 uppercase tracking-wide">Total Words</div>
                    </div>
                    <div className="rounded-lg bg-gray-50 dark:bg-[#2e3440] px-4 py-3.5">
                      <div className="text-2xl font-semibold text-gray-800 dark:text-[#eceff4] tabular-nums">{miningStats.words_today}</div>
                      <div className="text-[11px] text-gray-400 dark:text-[#81a1c1] mt-0.5 uppercase tracking-wide">Today</div>
                    </div>
                    <div className="rounded-lg bg-gray-50 dark:bg-[#2e3440] px-4 py-3.5">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-2xl font-semibold text-gray-800 dark:text-[#eceff4] tabular-nums">{miningStats.streak}</span>
                        {miningStats.streak > 0 && <Flame size={16} className="text-orange-400/70 dark:text-[#d08770]/70 -translate-y-0.5" />}
                      </div>
                      <div className="text-[11px] text-gray-400 dark:text-[#81a1c1] mt-0.5 uppercase tracking-wide">Day Streak</div>
                    </div>
                    <div className="rounded-lg bg-gray-50 dark:bg-[#2e3440] px-4 py-3.5">
                      <div className="text-2xl font-semibold text-gray-800 dark:text-[#eceff4] tabular-nums">
                        {miningStats.top_videos.length === 10 ? '10+' : miningStats.top_videos.length}
                      </div>
                      <div className="text-[11px] text-gray-400 dark:text-[#81a1c1] mt-0.5 uppercase tracking-wide">Videos</div>
                    </div>
                  </div>

                  {/* Activity chart */}
                  <div className="rounded-lg bg-gray-50 dark:bg-[#2e3440] px-4 py-4">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs font-medium text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide">Last 30 Days</h3>
                      <span className="text-[11px] text-gray-400 dark:text-[#4c566a]">
                        {miningStats.daily_counts.reduce((sum, d) => sum + d.count, 0)} words
                      </span>
                    </div>
                    <div className="flex items-end gap-[2px] h-20">
                      {miningStats.daily_counts.map((day, i) => {
                        const maxCount = Math.max(...miningStats.daily_counts.map(d => d.count), 1);
                        const heightPct = (day.count / maxCount) * 100;
                        const isToday = i === miningStats.daily_counts.length - 1;
                        return (
                          <div
                            key={day.date}
                            className="group relative flex-1 flex flex-col items-center justify-end"
                            style={{ height: '100%' }}
                          >
                            <div
                              className={`w-full rounded-sm transition-all duration-200 ${
                                day.count === 0
                                  ? 'bg-gray-200/50 dark:bg-[#3b4252]'
                                  : isToday
                                    ? 'bg-emerald-400/80 dark:bg-[#a3be8c]/80'
                                    : 'bg-indigo-300/60 dark:bg-[#5e81ac]/50 group-hover:bg-indigo-400/80 dark:group-hover:bg-[#5e81ac]/80'
                              }`}
                              style={{ height: `${Math.max(heightPct, 3)}%`, minHeight: '2px' }}
                            />
                            <div className="absolute bottom-full mb-1.5 hidden group-hover:block z-10 pointer-events-none">
                              <div className="bg-gray-800 dark:bg-[#2e3440] text-gray-100 dark:text-[#eceff4] text-[10px] px-2 py-1 rounded-md shadow-lg whitespace-nowrap border border-gray-700/50 dark:border-[#4c566a]">
                                {new Date(day.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}: <span className="font-medium">{day.count}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex justify-between mt-1.5 text-[10px] text-gray-300 dark:text-[#4c566a]">
                      <span>{new Date(miningStats.daily_counts[0]?.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                      <span>Today</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* JLPT Distribution */}
                    <div className="rounded-lg bg-gray-50 dark:bg-[#2e3440] px-4 py-4">
                      <h3 className="text-xs font-medium text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-3">JLPT Level</h3>
                      <div className="space-y-2.5">
                        {(['N5', 'N4', 'N3', 'N2', 'N1'] as const).map(level => {
                          const count = miningStats.jlpt_distribution[level] || 0;
                          const total = Object.values(miningStats.jlpt_distribution).reduce((a, b) => a + b, 0) || 1;
                          const pct = (count / total) * 100;
                          const colors: Record<string, string> = {
                            N5: 'bg-emerald-300/70 dark:bg-[#a3be8c]/60',
                            N4: 'bg-sky-300/70 dark:bg-[#88c0d0]/60',
                            N3: 'bg-violet-300/70 dark:bg-[#b48ead]/60',
                            N2: 'bg-amber-300/70 dark:bg-[#d08770]/60',
                            N1: 'bg-rose-300/70 dark:bg-[#bf616a]/60',
                          };
                          return (
                            <div key={level} className="flex items-center gap-2.5">
                              <span className="text-[11px] font-medium w-5 text-gray-500 dark:text-[#81a1c1]">{level}</span>
                              <div className="flex-1 bg-gray-200/60 dark:bg-[#3b4252] rounded-full h-2 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${colors[level]} transition-all duration-700 ease-out`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="text-[11px] text-gray-400 dark:text-[#81a1c1] w-7 text-right tabular-nums">{count}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Collection breakdown */}
                    <div className="rounded-lg bg-gray-50 dark:bg-[#2e3440] px-4 py-4">
                      <h3 className="text-xs font-medium text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-3">Collections</h3>
                      <div className="space-y-1">
                        {Object.entries(miningStats.by_collection)
                          .sort(([, a], [, b]) => b - a)
                          .map(([collection, count]) => {
                            const label = japaneseCollections.find(
                              c => c.value === collection
                            )?.label || collection;
                            const total = Object.values(miningStats.by_collection).reduce((a, b) => a + b, 0) || 1;
                            const pct = (count / total) * 100;
                            return (
                              <div key={collection} className="flex items-center justify-between py-1.5 group">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="w-1 h-4 rounded-full bg-indigo-300/50 dark:bg-[#5e81ac]/40 flex-shrink-0" />
                                  <span className="text-sm text-gray-600 dark:text-[#d8dee9] truncate">{label}</span>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                                  <span className="text-[11px] text-gray-300 dark:text-[#4c566a] tabular-nums">{Math.round(pct)}%</span>
                                  <span className="text-sm font-medium text-gray-700 dark:text-[#eceff4] tabular-nums w-6 text-right">{count}</span>
                                </div>
                              </div>
                            );
                          })}
                        {Object.keys(miningStats.by_collection).length === 0 && (
                          <p className="text-sm text-gray-400 dark:text-[#81a1c1] py-2">No data yet</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Top videos */}
                  {miningStats.top_videos.length > 0 && (
                    <div className="rounded-lg bg-gray-50 dark:bg-[#2e3440] px-4 py-4">
                      <h3 className="text-xs font-medium text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-3">Top Videos</h3>
                      <div className="divide-y divide-gray-100 dark:divide-[#3b4252]">
                        {miningStats.top_videos.map((video, i) => {
                          let title = 'Video';
                          const notes = video.notes || '';
                          const noteParts = notes.split('|').map(p => p.trim());
                          if (noteParts.length >= 2) {
                            const videoPart = noteParts.find(p => p.startsWith('Video:'));
                            if (videoPart) {
                              title = videoPart.replace('Video:', '').trim();
                            } else {
                              for (const part of noteParts) {
                                if (!part.startsWith('Mined') && !part.startsWith('JLPT') && !part.startsWith('Channel') && !/^N[1-5]$/.test(part) && !['Netflix', 'Disney+', 'YouTube'].includes(part)) {
                                  title = part;
                                  break;
                                }
                              }
                            }
                          }
                          return (
                            <div key={i} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                              <span className="flex-shrink-0 text-[11px] font-medium text-gray-300 dark:text-[#4c566a] w-4 text-right tabular-nums">
                                {i + 1}
                              </span>
                              <span className="flex-1 text-sm text-gray-600 dark:text-[#d8dee9] truncate">{title}</span>
                              <span className="flex-shrink-0 text-[11px] text-gray-400 dark:text-[#81a1c1] tabular-nums">
                                {video.word_count}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Subtle refresh */}
                  <div className="flex justify-center pt-1">
                    <button
                      onClick={fetchMiningStats}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#3b4252] transition-colors"
                    >
                      <RefreshCw size={12} />
                      Refresh
                    </button>
                  </div>
                </>
              ) : (
                <div className="text-center py-16">
                  <BarChart3 size={36} className="mx-auto mb-3 text-gray-200 dark:text-[#434c5e]" />
                  <p className="text-sm text-gray-400 dark:text-[#81a1c1]">No statistics yet</p>
                  <p className="text-xs text-gray-300 dark:text-[#4c566a] mt-1">Mine words from videos to see your progress</p>
                </div>
              )}
            </div>
          </Tab>
        </Tabs>
        {modalVideo && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm" onClick={() => setModalVideoUrl(null)} />
            <div role="dialog" aria-modal="true" className="relative w-full max-w-3xl bg-white dark:bg-[#3b4252] rounded-lg shadow-xl border border-gray-200 dark:border-[#4c566a] overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-[#4c566a]">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 dark:text-[#eceff4] line-clamp-1">{modalVideo.metadata?.title || 'Video Vocabulary'}</h2>
                  <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5">{modalVideo.wordCount} {modalVideo.wordCount === 1 ? 'word' : 'words'} mined</p>
                </div>
                <button
                  onClick={() => setModalVideoUrl(null)}
                  className="p-2 rounded-md text-gray-500 dark:text-[#81a1c1] hover:bg-gray-100 dark:hover:bg-[#434c5e]"
                  aria-label="Close modal"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="max-h-[70vh] overflow-y-auto">
                <ul className="divide-y divide-gray-200 dark:divide-[#4c566a]">
                  {modalVideo.words.map(w => {
                    const sentences = getWordSentencesForVideo(w, modalVideo.videoUrl);
                    return (
                      <li key={w.id} className="px-5 py-4 bg-white dark:bg-[#3b4252]">
                        <div className="flex items-center justify-between mb-2">
                          <div>
                            <div className="flex items-center gap-2 text-base font-medium text-gray-900 dark:text-[#eceff4]">
                              {w.vocabulary_original}
                              {w.vocabulary_simplified && (
                                <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{w.vocabulary_simplified}</span>
                              )}
                              <button
                                type="button"
                                onClick={() => playWordAudio(w.vocabulary_original)}
                                className="p-1 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                                title="Play audio"
                                aria-label="Play audio"
                              >
                                <Volume2 size={14} />
                              </button>
                              {stateBadge(portal.get(w.vocabulary_original))}
                            </div>
                            {w.vocabulary_english && (
                              <div className="text-xs text-gray-600 dark:text-[#d8dee9]">{w.vocabulary_english}</div>
                            )}
                          </div>
                          <button
                            onClick={() => openWordPage(w.vocabulary_original)}
                            className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-[#5e81ac] hover:text-indigo-800 dark:hover:text-[#88c0d0]"
                          >
                            <ExternalLink size={14} />
                            Details
                          </button>
                        </div>
                        {sentences.length > 0 && (
                          <div className="space-y-2 mt-2">
                            {sentences.map((s, i) => (
                              <div key={i} className="text-xs text-gray-700 dark:text-[#d8dee9] bg-gray-50 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] rounded-md p-2">
                                <div className="flex justify-between items-start gap-2">
                                  <div className="flex-1">
                                    <div className="leading-snug">
                                      {furiganaMap[s.sentence_original] ? parse(furiganaMap[s.sentence_original]) : s.sentence_original}
                                    </div>
                                    {s.sentence_english && (
                                      <div className="text-[11px] text-gray-500 dark:text-[#81a1c1] mt-1">{s.sentence_english}</div>
                                    )}
                                  </div>
                                  {typeof s.startTime === 'number' && (
                                    <button
                                      onClick={() => openVideoAtTimestamp(modalVideo.videoUrl, s.startTime!)}
                                      className="ml-2 flex-shrink-0 inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-[#5e81ac] hover:text-indigo-800 dark:hover:text-[#88c0d0]"
                                    >
                                      <Clock size={11} />
                                      {Math.floor((s.startTime||0)/60)}:{String(Math.floor((s.startTime||0)%60)).padStart(2,'0')}
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                  {modalVideo.words.length === 0 && (
                    <li className="px-5 py-6 text-sm text-gray-500 dark:text-[#81a1c1]">No words mined for this video yet.</li>
                  )}
                </ul>
              </div>
              <div className="px-5 py-4 border-t border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440] flex justify-end gap-2">
                <button
                  onClick={() => setModalVideoUrl(null)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                >
                  <X size={16} /> Close
                </button>
                <button
                  onClick={() => {
                    setSelectedVideoFilter(modalVideo.videoUrl);
                    setModalVideoUrl(null);
                    setActiveTab(0);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                >
                  <BookOpen size={16} /> Show in list
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {pendingDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            {/* Backdrop */}
            <div
              className="absolute inset-0 bg-black/40 dark:bg-black/60"
              onClick={() => setPendingDelete(null)}
            />
            {/* Panel */}
            <div role="dialog" aria-modal="true" className="relative bg-white dark:bg-[#3b4252] rounded-lg shadow-xl dark:shadow-2xl border border-gray-200 dark:border-[#4c566a] w-full max-w-sm mx-4 overflow-hidden">
              <div className="px-5 py-4">
                <div className="flex items-center gap-3 mb-3">
                  <div className="flex-shrink-0 w-9 h-9 rounded-full bg-red-100 dark:bg-[#bf616a]/20 flex items-center justify-center">
                    <Trash2 size={18} className="text-red-500 dark:text-[#bf616a]" />
                  </div>
                  <h3 className="text-base font-semibold text-gray-900 dark:text-[#eceff4]">Delete word</h3>
                </div>
                <p className="text-sm text-gray-600 dark:text-[#d8dee9] ml-12">
                  Are you sure you want to delete{' '}
                  <span className="font-medium text-gray-900 dark:text-[#eceff4]">
                    {pendingDelete.word?.vocabulary_original || pendingDelete.word?.vocabulary_simplified || 'this word'}
                  </span>
                  ? This action cannot be undone.
                </p>
              </div>
              <div className="px-5 py-3 bg-gray-50 dark:bg-[#2e3440] border-t border-gray-200 dark:border-[#4c566a] flex justify-end gap-2">
                <button
                  onClick={() => setPendingDelete(null)}
                  className="px-3 py-1.5 text-sm font-medium rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    const { id, word } = pendingDelete;
                    setPendingDelete(null);
                    executeDelete(id, word);
                  }}
                  className="px-3 py-1.5 text-sm font-medium rounded-md bg-red-500 dark:bg-[#bf616a] text-white hover:bg-red-600 dark:hover:bg-[#a9545d] transition-colors"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const ClientOnlySentenceMiningTable = dynamic(
  () => Promise.resolve(SentenceMiningTable),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[#2e3440]">
        <span className="text-gray-500 dark:text-[#d8dee9]">Loading vocabulary...</span>
      </div>
    ),
  }
);

export default function MyVocabularyPage() {
  return <ClientOnlySentenceMiningTable />;
}

/* Modal for video vocabulary */