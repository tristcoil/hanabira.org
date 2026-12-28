"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import {
  AcademicCapIcon,
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  BoltIcon,
  BookOpenIcon,
  BookmarkIcon,
  ChevronDownIcon,
  HandThumbDownIcon,
  HandThumbUpIcon,
  MagnifyingGlassIcon,
  MapIcon,
  PlusIcon,
  ShareIcon,
  SparklesIcon,
  SpeakerWaveIcon,
  Square3Stack3DIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

import VocabularyMap, { type VocabularyMapHandle } from "@/components-parser/VocabularyMap";
import { useToast } from "@/components/ui/ToastProvider";
import { fetchFurigana, getTokens, makeAuthenticatedRequest } from "@/utils/api";
import {
  ALL_RELATIONS_ID,
  INSTANT_TYPE_IDS,
  RELATION_EDGE_COLORS,
  WORD_RELATION_TYPES,
  annotateRelType,
  collectTreeWords,
  findNodeByPath,
  getRelationType,
  graftChildren,
  parseHierarchyResponse,
  walkTree,
  type VocabNode,
} from "@/utils/wordRelations";
import { getLexemeStates, type LexemeStatus } from "@/features/knowledge/lexemeStates";
import { sendLexemeEncounters } from "@/features/knowledge/encounterSync";
import { useLexemeStates, type WordState } from "@/features/knowledge/useLexemeStates";
import { LEECH_CHIP, TIER_META } from "@/features/knowledge/stateStyles";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useDossier } from "@/components/knowledge/DossierProvider";
import { ESSENTIAL_VERB_GROUPS, type VerbEntry } from "@/data/essentialVerbLibrary";
import { DEFAULT_MAP_JP } from "@/data/wordRelationsDefaults";
import { API_LANG, LANG_NAME, type StudyLang } from "@/lib/studyLang";
import { CONJUGATION_TYPE, encounterWords, isLexemeNode } from "./wordWebKnowledge";

interface Tokens {
  idToken: string;
  accessToken: string;
}

interface MapMeta {
  word: string;
  typeId: string;
  cached: boolean;
  model?: string;
  usage?: { total_tokens?: number; prompt_tokens?: number; completion_tokens?: number };
  endpoint: string;
}

type FetchErrorKind = "parse" | "cache_miss" | "network";

interface FetchError {
  kind: FetchErrorKind;
  message: string;
  word: string;
  typeId: string;
  raw?: string;
}

/** The example word and demo map (a conjugation map). */
const EXAMPLE_WORDS: Record<StudyLang, string> = { ja: "食べる" };
const DEFAULT_MAPS: Record<StudyLang, VocabNode> = { ja: DEFAULT_MAP_JP };

const WordRelationsPage = () => {
  // Form state
  const [word, setWord] = useState("");
  const studyLang: StudyLang = "ja";
  const [wordType, setWordType] = useState(WORD_RELATION_TYPES[0].id);
  const [loading, setLoading] = useState(false);

  // Map state
  const [mapData, setMapData] = useState<VocabNode>(DEFAULT_MAP_JP);
  const [mapMeta, setMapMeta] = useState<MapMeta | null>(null);
  const [fetchError, setFetchError] = useState<FetchError | null>(null);
  const [selectedNode, setSelectedNode] = useState<VocabNode | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [exampleFurigana, setExampleFurigana] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const mapRef = useRef<VocabularyMapHandle | null>(null);

  // Exploration state
  const [trail, setTrail] = useState<string[]>([]);
  const [expandingNodeId, setExpandingNodeId] = useState<string | null>(null);
  const [quizMode, setQuizMode] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [wordStates, setWordStates] = useState<Record<string, LexemeStatus>>({});
  const [feedbackGiven, setFeedbackGiven] = useState<"up" | "down" | null>(null);
  const [branchBusy, setBranchBusy] = useState(false);

  // Library / saved words
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [librarySearch, setLibrarySearch] = useState("");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    [ESSENTIAL_VERB_GROUPS[0].id]: true,
  });
  const [myWords, setMyWords] = useState<string[]>([]);
  const [addingWord, setAddingWord] = useState<string | null>(null);

  // Auth
  const [tokens, setTokens] = useState<Tokens>({ idToken: "", accessToken: "" });
  const { user } = useUser();
  const { showToast } = useToast();

  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  // On mount: URL params, saved words, telemetry
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wordParam = params.get("word");

    if (wordParam) setWord(decodeURIComponent(wordParam));

    const typeParam = params.get("type");
    if (typeParam && (typeParam === ALL_RELATIONS_ID || WORD_RELATION_TYPES.some((t) => t.id === typeParam))) {
      setWordType(typeParam);
    }

    try {
      setMyWords(JSON.parse(localStorage.getItem("myWords") || "[]"));
    } catch {
      setMyWords([]);
    }
  }, []);

  // Language switch: default example word + demo map (until an analysis ran)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.get("word")) setWord(EXAMPLE_WORDS[studyLang]);
    if (!mapMeta) {
      setMapData(DEFAULT_MAPS[studyLang]);
      setSelectedNode(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studyLang]);

  // Per-kanji furigana for the selected node's example sentence (d-api, public)
  useEffect(() => {
    setExampleFurigana("");
    if (selectedNode?.example && studyLang === "ja") {
      fetchFurigana(selectedNode.example)
        .then(setExampleFurigana)
        .catch(() => {});
    }
  }, [selectedNode, studyLang]);

  // SRS knowledge states for every word in a tree (logged in)
  const refreshWordStates = (tree: VocabNode) => {
    if (!tokens.idToken) return;
    getLexemeStates(collectTreeWords(tree).slice(0, 300), tokens.idToken, API_LANG[studyLang])
      .then((states) => setWordStates((prev) => ({ ...prev, ...states })))
      .catch(() => {});
  };

  // ULP: exploring a map counts as encountering its words (privacy: words
  // only) - real words, never a conjugation map's inflected forms
  const logEncounters = (meta: MapMeta, tree: VocabNode) => {
    const words = encounterWords(tree, meta.typeId, studyLang);
    if (!words.length) return;
    sendLexemeEncounters({
      source: "reading",
      contentId: `word-relations:${meta.word}`,
      contentTitle: `Word Web: ${meta.word}`,
      words: words.map((w) => [w, 1]),
      lang: API_LANG[studyLang],
    }).catch(() => {});
  };

  // Low-level fetch of one hierarchy. Throws API errors; returns parse result.
  const fetchHierarchy = async (
    target: string,
    typeId: string,
    opts: { forceRefresh?: boolean } = {}
  ) => {
    const relType = getRelationType(typeId);
    const body: Record<string, unknown> = { userPrompt: target };
    if (opts.forceRefresh) {
      body.forceRefresh = true;
    } else {
      // Every automatic/click-driven fetch (analyze, library pick, type
      // change, node expand) serves pre-generated content only - a cache miss surfaces the cache_miss panel instead of
      // silently spending an LLM call. Only an explicit Regenerate action
      // (forceRefresh above) actually pays for fresh generation.
      body.cacheOnly = true;
    }
    const data: unknown = await makeAuthenticatedRequest("POST", relType.endpoint, tokens.idToken, body);
    const { tree, error, raw } = parseHierarchyResponse(data);
    return {
      tree,
      parseError: error,
      raw,
      cached: Boolean((data as { cached?: boolean })?.cached),
      model: (data as { model?: string })?.model,
      usage: (data as { usage?: MapMeta["usage"] })?.usage,
      endpoint: relType.endpoint,
    };
  };

  const applyLoadedMap = (tree: VocabNode, meta: MapMeta) => {
    setMapData(tree);
    setMapMeta(meta);
    setQuizMode(false);
    setRevealedIds(new Set());
    setFeedbackGiven(null);
    setTrail((prev) => [...prev.filter((w) => w !== meta.word), meta.word].slice(-12));
    refreshWordStates(tree);
    logEncounters(meta, tree);
  };

  const fetchWordData = async (
    target: string,
    opts: { forceRefresh?: boolean; typeId?: string } = {}
  ) => {
    const trimmed = target.trim();
    const typeId = opts.typeId ?? wordType;
    const relType = getRelationType(typeId);
    if (!trimmed) return;
    if (trimmed.length > 50) {
      showToast({ type: "warning", message: "Word cannot exceed 50 characters." });
      return;
    }

    setLoading(true);
    setFetchError(null);
    setSelectedNode(null);
    setSelectedNodeId(null);

    try {
      if (typeId === ALL_RELATIONS_ID) {
        // Layered view: fetch every relation layer in parallel, merge under one root
        const layerIds = Object.keys(RELATION_EDGE_COLORS);
        const results = await Promise.allSettled(layerIds.map((id) => fetchHierarchy(trimmed, id, opts)));
        const loaded = results
          .map((r, i) => r.status === "fulfilled" && r.value.tree ? { typeId: layerIds[i], ...r.value } : null)
          .filter(Boolean) as ({ typeId: string } & Awaited<ReturnType<typeof fetchHierarchy>>)[];
        if (loaded.length === 0) {
          setFetchError({
            kind: "cache_miss",
            message: `「${trimmed}」 has no pre-generated relation layers yet.`,
            word: trimmed,
            typeId,
          });
          return;
        }
        const base = loaded[0].tree as VocabNode;
        const merged: VocabNode = {
          word: base.word,
          meaning: base.meaning,
          readings: base.readings,
          usage: base.usage,
          children: loaded.flatMap((l) =>
            (l.tree as VocabNode).children.map((c) => annotateRelType(c, l.typeId))
          ),
        };
        applyLoadedMap(merged, {
          word: trimmed,
          typeId,
          cached: loaded.every((l) => l.cached),
          model: loaded[0].model,
          usage: undefined,
          endpoint: `${loaded.length} layers`,
        });
        return;
      }

      const result = await fetchHierarchy(trimmed, typeId, opts);
      if (!result.tree) {
        setFetchError({
          kind: "parse",
          message: result.parseError || "Unparseable response.",
          word: trimmed,
          typeId,
          raw: result.raw,
        });
        return;
      }
      applyLoadedMap(result.tree, {
        word: trimmed,
        typeId,
        cached: result.cached,
        model: result.model,
        usage: result.usage,
        endpoint: result.endpoint,
      });
    } catch (error) {
      const apiErr = error as Error & { responseData?: Record<string, unknown>; statusCode?: number };
      if (apiErr.statusCode === 404 && apiErr.responseData?.code === "CACHE_MISS") {
        setFetchError({
          kind: "cache_miss",
          message: `「${trimmed}」× ${relType.label} isn't in the built-in library.`,
          word: trimmed,
          typeId,
        });
      } else {
        setFetchError({
          kind: "network",
          message: apiErr.message || "The request failed. Please try again.",
          word: trimmed,
          typeId,
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetchWordData(word);
  };

  const handleTypeChange = (typeId: string) => {
    setWordType(typeId);
    // Re-run the current analysis with the new lens
    if (mapMeta && !loading) fetchWordData(mapMeta.word, { typeId });
  };

  const handleLibraryPick = (w: string) => {
    setWord(w);
    setLibraryOpen(false);
    fetchWordData(w);
  };

  const handleRegenerate = () => {
    const target = fetchError?.word || mapMeta?.word || word;
    const typeId = fetchError?.typeId || mapMeta?.typeId || wordType;
    fetchWordData(target, { forceRefresh: true, typeId });
  };

  const handleRetry = () => {
    if (!fetchError) return;
    fetchWordData(fetchError.word, { typeId: fetchError.typeId });
  };

  // Expansion is only offered where it adds something: lexical relation maps
  // (a conjugation map's nodes are all inflections of the same lemma - their
  // "expansion" would just re-fetch the paradigm already on screen), real
  // Japanese words (not label nodes like "Polite Form"), and not the root.
  const JP_CHARS = /[぀-ヿ一-鿿々]/;
  const canExpandNode = (nodeWord: string, relType?: string) => {
    if (!mapMeta) return false;
    const effectiveType = relType ?? mapMeta.typeId;
    if (effectiveType === "verb conjugation") return false;
    if (!JP_CHARS.test(nodeWord)) return false;
    if (nodeWord === mapMeta.word) return false;
    return true;
  };

  // In-place expansion: graft the clicked word's own hierarchy onto its node
  const handleNodeExpand = async (nodeId: string, nodeWord: string) => {
    if (expandingNodeId || loading) return;
    const node = findNodeByPath(mapData, nodeId);
    // Never expand with "verb conjugation" - fall back to synonyms so the
    // graft brings new lemmas instead of restating the visible paradigm
    let typeId =
      node?.relType ?? (mapMeta && mapMeta.typeId !== ALL_RELATIONS_ID ? mapMeta.typeId : "synonyms");
    if (typeId === "verb conjugation" || typeId === ALL_RELATIONS_ID) typeId = "synonyms";
    setExpandingNodeId(nodeId);
    try {
      const result = await fetchHierarchy(nodeWord, typeId);
      // Drop anything already on the map - expanding must add NEW words
      const existingWords = new Set(collectTreeWords(mapData));
      const children = (result.tree?.children ?? [])
        .filter((c) => !existingWords.has(c.word))
        .map((c) => node?.relType ? annotateRelType(c, node.relType) : c);
      if (children.length === 0) {
        showToast({
          type: "info",
          message: `Nothing new for 「${nodeWord}」`,
          description: `Its ${getRelationType(typeId).label.toLowerCase()} are already on this map.`,
        });
        return;
      }
      setMapData((prev) => graftChildren(prev, nodeId, children));
      const subtree: VocabNode = { word: nodeWord, readings: [], children };
      refreshWordStates(subtree);
    } catch (error) {
      const apiErr = error as Error & { responseData?: Record<string, unknown>; statusCode?: number };
      if (apiErr.statusCode === 404 && apiErr.responseData?.code === "CACHE_MISS") {
        showToast({
          type: "info",
          message: `「${nodeWord}」 isn't in the instant library`,
          description: "Try analyzing it directly to generate it fresh.",
        });
      } else {
        showToast({ type: "error", message: `Could not expand 「${nodeWord}」`, description: apiErr.message });
      }
    } finally {
      setExpandingNodeId(null);
    }
  };

  // Quiz mode: mask every node except the root; clicking reveals
  const allNodeIds = useMemo(() => {
    const ids: string[] = [];
    walkTree(mapData, (_n, id) => ids.push(id));
    return ids;
  }, [mapData]);

  const hiddenNodeIds = useMemo(() => {
    if (!quizMode) return null;
    return new Set(allNodeIds.filter((id) => id !== "0" && !revealedIds.has(id)));
  }, [quizMode, allNodeIds, revealedIds]);

  const toggleQuizMode = () => {
    setQuizMode((q) => {
      if (!q) {
        setRevealedIds(new Set());
        setSelectedNode(null);
        setSelectedNodeId(null);
      }
      return !q;
    });
  };

  const handleNodeSelect = (data: VocabNode, nodeId: string) => {
    if (quizMode && hiddenNodeIds?.has(nodeId)) {
      setRevealedIds((prev) => new Set(prev).add(nodeId));
      return;
    }
    setSelectedNode(data);
    setSelectedNodeId(nodeId);
  };

  // Branch = selected node + all its descendants in the current map
  const selectedBranch = useMemo(() => {
    if (!selectedNodeId) return [];
    const node = findNodeByPath(mapData, selectedNodeId);
    if (!node) return [];
    const nodes: VocabNode[] = [];
    walkTree(node, (n) => nodes.push(n));
    return nodes;
  }, [selectedNodeId, mapData]);

  const addBranchToFlashcards = async () => {
    if (!tokens.idToken || branchBusy) return;
    const branch = selectedBranch.slice(0, 15);
    setBranchBusy(true);
    let added = 0;
    try {
      for (const node of branch) {
        try {
          await postWordToVocabulary(node);
          added++;
        } catch {
          // keep going - duplicates and transient failures shouldn't stop the batch
        }
      }
      showToast({
        type: added > 0 ? "success" : "error",
        message: `Added ${added} of ${branch.length} words to My Vocabulary`,
        description: added > 0 ? `Review them under My Vocabulary → ${LANG_NAME[studyLang]} Verbs.` : "Please try again.",
      });
    } finally {
      setBranchBusy(false);
    }
  };

  const playBranchAudio = () => {
    const words = selectedBranch.slice(0, 10).map((n) => n.word);
    if (words.length === 0) return;
    let i = 0;
    const playNext = () => {
      if (i >= words.length) return;
      const audio = new Audio(`/d-api/v1/audio/v_${encodeURIComponent(words[i])}.mp3`);
      i++;
      audio.onended = playNext;
      audio.onerror = playNext;
      audio.play().catch(playNext);
    };
    playNext();
  };

  const handleShare = async () => {
    const target = mapMeta?.word || word.trim();
    if (!target) return;
    // Japanese maps have public /word-web pages; other languages share the tool with the word filled in
    const url =
      studyLang === "ja"
        ? `${window.location.origin}/word-web/${encodeURIComponent(target)}`
        : `${window.location.origin}/word-relations?word=${encodeURIComponent(target)}&language=${LANG_NAME[studyLang]}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast({ type: "success", message: "Share link copied", description: url });
    } catch {
      showToast({ type: "info", message: url });
    }
  };

  const handleFeedback = (kind: "up" | "down") => {
    setFeedbackGiven(kind);
    if (kind === "down") {
      showToast({
        type: "info",
        message: "Thanks - noted.",
        description: "Tip: Regenerate creates a brand-new map for this word.",
      });
    } else {
      showToast({ type: "success", message: "Thanks for the feedback!" });
    }
  };

  const saveWord = () => {
    const trimmed = word.trim();
    if (!trimmed) return;
    if (myWords.includes(trimmed)) {
      showToast({ type: "info", message: "Word already saved." });
      return;
    }
    const updated = [...myWords, trimmed];
    localStorage.setItem("myWords", JSON.stringify(updated));
    setMyWords(updated);
    showToast({ type: "success", message: `「${trimmed}」 saved`, description: "Find it in the library sidebar under Saved words." });
  };

  const deleteSavedWord = (w: string) => {
    const updated = myWords.filter((x) => x !== w);
    localStorage.setItem("myWords", JSON.stringify(updated));
    setMyWords(updated);
  };

  const playAudio = (w: string) => {
    const audio = new Audio(`/d-api/v1/audio/v_${encodeURIComponent(w)}.mp3`);
    audio.onerror = () => showToast({ type: "info", message: `No audio available for 「${w}」` });
    audio.play().catch(() => showToast({ type: "info", message: `No audio available for 「${w}」` }));
  };

  // Core POST shared by single-word and branch adds
  const postWordToVocabulary = async (node: VocabNode) => {
    // "ご飯を食べます (I eat rice)" → sentence + translation
    const exampleMatch = node.example?.match(/^(.*?)\s*[（(]([^）)]*)[）)]\s*$/);
    const sentences = node.example
      ? [
          {
            sentence_original: exampleMatch ? exampleMatch[1] : node.example,
            sentence_simplified: "",
            sentence_english: exampleMatch ? exampleMatch[2] : "",
          },
        ]
      : [];
    await makeAuthenticatedRequest("POST", "/f-api/v1/text-parser-words", tokens.idToken, {
      userId: user?.sub || "",
      collectionName: "vocabulary",
      vocabulary_original: node.word,
      vocabulary_simplified: node.readings?.[0] || "",
      vocabulary_english: node.meaning || "",
      p_tag: "sentence_mining",
      s_tag: `${LANG_NAME[studyLang].toLowerCase()}-verbs`,
      lang: API_LANG[studyLang],
      notes: node.usage || "",
      sentences,
    });
    // The word is tracked now: dots and states refetch
    notifyWordStatusWritten();
  };

  const addToFlashcards = async (node: VocabNode) => {
    if (!tokens.idToken) {
      return;
    }
    setAddingWord(node.word);
    try {
      await postWordToVocabulary(node);
      showToast({
        type: "success",
        message: `「${node.word}」 added to your vocabulary`,
        description: "Review it any time in My Vocabulary.",
      });
    } catch (error) {
      showToast({ type: "error", message: "Could not add the word", description: (error as Error).message });
    } finally {
      setAddingWord(null);
    }
  };

  const handleExportMap = async () => {
    setIsExporting(true);
    try {
      if (!mapRef.current?.exportAsPng) {
        showToast({ type: "info", message: "No vocabulary map to export" });
        return;
      }
      await mapRef.current.exportAsPng(`vocabulary-map-${mapMeta?.word || word || "export"}`);
      showToast({ type: "success", message: "Vocabulary map exported" });
    } catch (error) {
      console.error("Export error:", error);
      showToast({ type: "error", message: "Failed to export vocabulary map" });
    } finally {
      setIsExporting(false);
    }
  };

  // Library search across word, reading and English gloss
  const searchResults = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return null;
    const hits: VerbEntry[] = [];
    for (const group of ESSENTIAL_VERB_GROUPS) {
      for (const entry of group.entries) {
        if (entry.w.includes(q) || entry.r.includes(q) || entry.m.toLowerCase().includes(q)) hits.push(entry);
        if (hits.length >= 60) return hits;
      }
    }
    return hits;
  }, [librarySearch]);


  const wordChipClass = (selected: boolean) =>
    `px-2 py-1 rounded-md text-sm border transition-colors ${
      selected
        ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-blue-300 dark:border-[#5e81ac] text-indigo-700 dark:text-[#88c0d0]"
        : "bg-white dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#88c0d0]"
    }`;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* Header bar */}
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">Word Relationships</h1>
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5">
              Conjugations, synonyms, antonyms & more - as an explorable map
            </p>
          </div>
          <div className="flex items-center space-x-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-green-50 dark:bg-[#a3be8c]/30 rounded-full text-xs text-green-700 dark:text-[#a3be8c]">
                <span className="w-1.5 h-1.5 bg-green-500 dark:bg-[#a3be8c] rounded-full" />
                <span className="max-w-[140px] truncate">{user?.name || user?.email}</span>
                <SparklesIcon className="w-3.5 h-3.5" />
              </span>
          </div>
        </div>
      </header>

      <main className="w-full px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Library sidebar */}
          {libraryOpen && (
            <div
              className="fixed inset-0 bg-black/40 dark:bg-black/60 z-30 lg:hidden"
              aria-hidden="true"
              onClick={() => setLibraryOpen(false)}
            />
          )}
          <aside className="w-full lg:w-72 xl:w-80 lg:flex-shrink-0">
            <div
              className={`${
                libraryOpen ? "fixed inset-0 z-40 h-full overflow-y-auto p-4 lg:p-0" : "hidden"
              } lg:block lg:static lg:h-auto lg:overflow-visible`}
            >
              <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden relative">
                <button
                  onClick={() => setLibraryOpen(false)}
                  className="lg:hidden absolute top-4 right-4 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                  aria-label="Close library"
                >
                  <XMarkIcon className="w-5 h-5" />
                </button>
                <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
                  <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
                    <BookOpenIcon className="w-5 h-5 mr-2" />
                    Verb Library
                  </h3>
                  <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1] flex items-center gap-1">
                    <BoltIcon className="w-3.5 h-3.5 text-yellow-500 dark:text-[#ebcb8b]" />
                    700+ essential verbs, pre-generated - instant
                  </p>
                </div>
                <div className="px-4 py-4 space-y-3">
                  <div className="relative rounded-md shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <MagnifyingGlassIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
                    </div>
                    <input
                      type="text"
                      value={librarySearch}
                      onChange={(e) => setLibrarySearch(e.target.value)}
                      placeholder="Search verbs…"
                      className="block w-full rounded-md py-2 pl-10 pr-8 text-sm border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
                    />
                    {librarySearch && (
                      <button
                        onClick={() => setLibrarySearch("")}
                        className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                        aria-label="Clear search"
                      >
                        <XMarkIcon className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {searchResults ? (
                    <div className="space-y-0.5 max-h-[50vh] overflow-y-auto">
                      {searchResults.length === 0 && (
                        <p className="text-xs text-gray-500 dark:text-[#81a1c1] italic">No matching verbs</p>
                      )}
                      <VerbRows
                        entries={searchResults}
                        selectedWord={mapMeta?.word}
                        onPick={handleLibraryPick}
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {ESSENTIAL_VERB_GROUPS.map((group) => (
                        <div key={group.id}>
                          <button
                            onClick={() => setOpenGroups((g) => ({ ...g, [group.id]: !g[group.id] }))}
                            className="w-full px-3 py-2 flex items-center justify-between rounded-md text-sm font-medium text-gray-700 dark:text-[#d8dee9] bg-gray-50 dark:bg-[#2e3440] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
                          >
                            <span>{group.label}</span>
                            <span className="flex items-center gap-1.5 text-xs text-gray-400 dark:text-[#81a1c1]">
                              {group.entries.length}
                              <ChevronDownIcon
                                className={`w-4 h-4 transform transition-transform ${openGroups[group.id] ? "rotate-180" : ""}`}
                              />
                            </span>
                          </button>
                          {openGroups[group.id] && (
                            <div className="mt-1 space-y-0.5 max-h-72 overflow-y-auto pb-1">
                              <VerbRows
                                entries={group.entries}
                                selectedWord={mapMeta?.word}
                                onPick={handleLibraryPick}
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Saved words */}
                  <div className="pt-3 border-t border-gray-200 dark:border-[#4c566a]">
                    <h4 className="text-sm font-medium text-gray-700 dark:text-[#d8dee9] flex items-center mb-2">
                      <BookmarkIcon className="w-4 h-4 mr-1.5" />
                      Saved words
                      {myWords.length > 0 && (
                        <span className="ml-1.5 px-1.5 py-0.5 bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead] text-[10px] font-bold rounded-full">
                          {myWords.length}
                        </span>
                      )}
                    </h4>
                    {myWords.length === 0 ? (
                      <p className="text-xs text-gray-500 dark:text-[#81a1c1] italic">
                        No saved words yet - analyze a word and hit the bookmark.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {myWords.map((w) => (
                          <span key={w} className={`inline-flex items-center ${wordChipClass(mapMeta?.word === w)}`}>
                            <button onClick={() => handleLibraryPick(w)}>{w}</button>
                            <button
                              onClick={() => deleteSavedWord(w)}
                              className="ml-1.5 text-gray-400 dark:text-[#81a1c1] hover:text-red-500 dark:hover:text-[#bf616a]"
                              aria-label={`Remove ${w}`}
                            >
                              <XMarkIcon className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </aside>

          {/* Main column */}
          <div className="w-full lg:flex-1 lg:min-w-0 space-y-4">
            {/* Toolbar */}
            <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg p-4">
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLibraryOpen(true)}
                    className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                  >
                    <BookOpenIcon className="w-4 h-4" />
                    Library
                  </button>
                  <input
                    type="text"
                    value={word}
                    onChange={(e) => setWord(e.target.value)}
                    maxLength={50}
                    placeholder="Enter a word…"
                    required
                    className="flex-1 min-w-[140px] rounded-md py-2 px-3 text-sm border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md shadow-sm transition-colors ${
                      loading
                        ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                        : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                    }`}
                  >
                    {loading ? "Analyzing…" : "Analyze"}
                  </button>
                  <button
                    type="button"
                    onClick={saveWord}
                    title="Save word to library"
                    aria-label="Save word"
                    className="p-2 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                  >
                    <BookmarkIcon className="w-4 h-4" />
                  </button>
                </div>

                {/* Association type chips */}
                <div className="flex flex-wrap gap-1.5">
                  {WORD_RELATION_TYPES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleTypeChange(t.id)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                        wordType === t.id
                          ? "border-blue-400 dark:border-[#5e81ac] bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]"
                          : "border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9] hover:border-blue-300 dark:hover:border-[#88c0d0]"
                      }`}
                    >
                      {INSTANT_TYPE_IDS.has(t.id) && (
                        <BoltIcon className="w-3 h-3 text-yellow-500 dark:text-[#ebcb8b]" />
                      )}
                      {t.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleTypeChange(ALL_RELATIONS_ID)}
                    title="Layer conjugation, synonyms, antonyms and idioms into one map"
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                      wordType === ALL_RELATIONS_ID
                        ? "border-blue-400 dark:border-[#5e81ac] bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]"
                        : "border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9] hover:border-blue-300 dark:hover:border-[#88c0d0]"
                    }`}
                  >
                    <Square3Stack3DIcon className="w-3 h-3" />
                    All layers
                  </button>
                </div>
              </form>
            </div>

            {/* Breadcrumb trail of explored words */}
            {trail.length > 1 && (
              <div className="flex items-center flex-wrap gap-1.5 text-xs text-gray-500 dark:text-[#81a1c1] px-1">
                <span className="font-medium">Trail:</span>
                {trail.map((w, i) => (
                  <React.Fragment key={`${w}-${i}`}>
                    {i > 0 && <span className="text-gray-300 dark:text-[#4c566a]">→</span>}
                    <button
                      onClick={() => fetchWordData(w)}
                      className={`px-2 py-0.5 rounded-full transition-colors ${
                        mapMeta?.word === w
                          ? "bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0]"
                          : "hover:bg-gray-100 dark:hover:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9]"
                      }`}
                    >
                      {w}
                    </button>
                  </React.Fragment>
                ))}
                <button
                  onClick={() => setTrail(mapMeta ? [mapMeta.word] : [])}
                  className="ml-1 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                  aria-label="Clear trail"
                >
                  <XMarkIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Map card */}
            <section
              className={
                fullscreen
                  ? "fixed inset-0 z-50 bg-white dark:bg-[#3b4252] flex flex-col"
                  : "bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden"
              }
            >
              <div className="px-4 py-3 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center gap-2">
                <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center min-w-0">
                  <MapIcon className="w-5 h-5 mr-2 flex-shrink-0" />
                  <span className="hidden sm:inline">Vocabulary Map</span>
                  {mapMeta && (
                    <span className="ml-2 flex items-center gap-1.5 min-w-0">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0] truncate">
                        {mapMeta.word}
                      </span>
                      <span className="hidden md:inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-purple-50 dark:bg-[#b48ead]/30 text-gray-700 dark:text-[#d8dee9]">
                        {mapMeta.typeId === ALL_RELATIONS_ID ? "All layers" : getRelationType(mapMeta.typeId).label}
                      </span>
                      <span
                        className={`hidden md:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium ${
                          mapMeta.cached
                            ? "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-gray-700 dark:text-[#d8dee9]"
                            : "bg-green-50 dark:bg-[#a3be8c]/30 text-gray-700 dark:text-[#d8dee9]"
                        }`}
                        title={mapMeta.cached ? "Served instantly from the pre-generated library" : "Freshly generated by AI"}
                      >
                        {mapMeta.cached ? (
                          <>
                            <BoltIcon className="w-3 h-3" /> instant
                          </>
                        ) : (
                          <>
                            <SparklesIcon className="w-3 h-3" /> fresh
                          </>
                        )}
                      </span>
                    </span>
                  )}
                  {loading && <span className="ml-2 text-sm text-blue-500 dark:text-[#88c0d0]">Generating…</span>}
                </h2>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {mapMeta && !loading && !fetchError && (
                    <>
                      <button
                        onClick={() => handleFeedback("up")}
                        disabled={feedbackGiven !== null}
                        title="Good map"
                        aria-label="Good map"
                        className={`p-1.5 rounded-md border border-gray-300 dark:border-[#4c566a] transition-colors ${
                          feedbackGiven === "up"
                            ? "bg-green-50 dark:bg-[#a3be8c]/30 text-green-600 dark:text-[#a3be8c]"
                            : feedbackGiven
                            ? "text-gray-300 dark:text-[#4c566a] cursor-not-allowed bg-white dark:bg-[#434c5e]"
                            : "text-gray-400 dark:text-[#81a1c1] hover:text-green-600 dark:hover:text-[#a3be8c] bg-white dark:bg-[#434c5e]"
                        }`}
                      >
                        <HandThumbUpIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleFeedback("down")}
                        disabled={feedbackGiven !== null}
                        title="Bad map - this helps us improve"
                        aria-label="Bad map"
                        className={`p-1.5 rounded-md border border-gray-300 dark:border-[#4c566a] transition-colors ${
                          feedbackGiven === "down"
                            ? "bg-red-50 dark:bg-[#bf616a]/20 text-red-500 dark:text-[#bf616a]"
                            : feedbackGiven
                            ? "text-gray-300 dark:text-[#4c566a] cursor-not-allowed bg-white dark:bg-[#434c5e]"
                            : "text-gray-400 dark:text-[#81a1c1] hover:text-red-500 dark:hover:text-[#bf616a] bg-white dark:bg-[#434c5e]"
                        }`}
                      >
                        <HandThumbDownIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={toggleQuizMode}
                        title={quizMode ? "Exit quiz mode" : "Quiz mode: hide meanings, click nodes to reveal"}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 border rounded-md text-xs transition-colors ${
                          quizMode
                            ? "border-blue-400 dark:border-[#5e81ac] bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]"
                            : "border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                        }`}
                      >
                        <AcademicCapIcon className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Quiz</span>
                      </button>
                      <button
                        onClick={handleShare}
                        title="Copy a shareable link to this map"
                        aria-label="Share map"
                        className="p-1.5 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                      >
                        <ShareIcon className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {mapMeta && !loading && !fetchError && (
                    <button
                      onClick={handleRegenerate}
                      title="Not happy with this map? Generate a fresh one (uses 1 AI request)"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-xs text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                    >
                      <ArrowPathIcon className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Regenerate</span>
                    </button>
                  )}
                  {!loading && !fetchError && (
                    <button
                      onClick={handleExportMap}
                      disabled={isExporting}
                      title="Export map as image"
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-xs transition-colors ${
                        isExporting
                          ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                          : "text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                      }`}
                    >
                      <ArrowDownTrayIcon className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{isExporting ? "Exporting…" : "Export"}</span>
                    </button>
                  )}
                  <button
                    onClick={() => setFullscreen((f) => !f)}
                    title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
                    aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
                    className="p-1.5 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                  >
                    {fullscreen ? <ArrowsPointingInIcon className="w-4 h-4" /> : <ArrowsPointingOutIcon className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Legend / quiz progress strip */}
              {((mapMeta?.typeId === ALL_RELATIONS_ID && !fetchError) || quizMode || Object.keys(wordStates).length > 0) &&
                !loading && (
                  <div className="px-4 py-1.5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-[#81a1c1] bg-gray-50 dark:bg-[#2e3440]">
                    {mapMeta?.typeId === ALL_RELATIONS_ID && !fetchError && (
                      <span className="flex items-center gap-3">
                        {Object.entries(RELATION_EDGE_COLORS).map(([id, color]) => (
                          <span key={id} className="inline-flex items-center gap-1">
                            <span className="w-3 h-0.5 rounded" style={{ backgroundColor: color }} />
                            {getRelationType(id).label}
                          </span>
                        ))}
                      </span>
                    )}
                    {Object.keys(wordStates).length > 0 && !quizMode && (
                      <span className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded border-2" style={{ borderColor: "#a3be8c" }} /> known
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded border-2" style={{ borderColor: "#ebcb8b" }} /> learning
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-[#bf616a]" /> leech
                        </span>
                      </span>
                    )}
                    {quizMode && (
                      <span className="flex items-center gap-2 font-medium text-blue-600 dark:text-[#88c0d0]">
                        <AcademicCapIcon className="w-3.5 h-3.5" />
                        Quiz: {revealedIds.size}/{Math.max(allNodeIds.length - 1, 0)} revealed - click nodes to check yourself
                        <button
                          onClick={() => setRevealedIds(new Set())}
                          className="underline hover:text-blue-800 dark:hover:text-[#5e81ac]"
                        >
                          reset
                        </button>
                      </span>
                    )}
                  </div>
                )}

              <div className={`relative ${fullscreen ? "flex-1 min-h-0" : ""}`}>
                {loading ? (
                  <div className="flex flex-col items-center justify-center py-16">
                    <div className="animate-spin h-10 w-10 border-4 border-indigo-200 dark:border-[#4c566a] border-t-indigo-500 dark:border-t-[#88c0d0] rounded-full" />
                    <p className="mt-3 text-xs font-medium text-gray-500 dark:text-[#81a1c1]">Building the map…</p>
                  </div>
                ) : fetchError ? (
                  <ErrorPanel
                    error={fetchError}
                    onRetry={handleRetry}
                    onRegenerate={handleRegenerate}
                    onOpenLibrary={() => setLibraryOpen(true)}
                  />
                ) : (
                  <VocabularyMap
                    ref={mapRef}
                    data={mapData}
                    heightClass={fullscreen ? "h-full" : "h-[calc(100vh-230px)] min-h-[500px]"}
                    onNodeSelect={(d, id) => handleNodeSelect(d as VocabNode, id)}
                    onNodeExpand={handleNodeExpand}
                    canExpandNode={canExpandNode}
                    expandingNodeId={expandingNodeId}
                    hiddenNodeIds={hiddenNodeIds}
                    wordStates={wordStates}
                  />
                )}

                {/* Node details - overlay so it's visible without scrolling */}
                {selectedNode && !fetchError && !loading && (
              <section className="absolute top-3 right-3 z-10 w-96 max-w-[calc(100%-1.5rem)] max-h-[calc(100%-1.5rem)] overflow-y-auto bg-white dark:bg-[#3b4252] shadow-xl dark:shadow-lg rounded-lg border border-gray-200 dark:border-[#4c566a]">
                <div className="px-4 py-3 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] leading-relaxed">
                      {selectedNode.readings?.length > 0 && selectedNode.readings[0] !== selectedNode.word ? (
                        <ruby>
                          {selectedNode.word}
                          <rt className="text-[10px] font-normal text-gray-500 dark:text-[#81a1c1]">
                            {selectedNode.readings[0]}
                          </rt>
                        </ruby>
                      ) : (
                        selectedNode.word
                      )}
                    </span>
                    {isLexemeNode(selectedNode, mapData.word, mapMeta?.typeId ?? CONJUGATION_TYPE, studyLang) && (
                      <NodeStateChip word={selectedNode.word} lang={studyLang} />
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setSelectedNode(null);
                      setSelectedNodeId(null);
                    }}
                    aria-label="Close details"
                    className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                  >
                    <XMarkIcon className="w-5 h-5" />
                  </button>
                </div>
                <div className="px-4 py-4 sm:px-6 space-y-3">
                  {selectedNode.meaning && (
                    <p className="text-sm text-gray-700 dark:text-[#d8dee9]">{selectedNode.meaning}</p>
                  )}
                  {selectedNode.example &&
                    (exampleFurigana ? (
                      <blockquote
                        className="border-l-2 border-gray-300 dark:border-[#4c566a] pl-3 text-base leading-loose text-gray-700 dark:text-[#d8dee9]"
                        dangerouslySetInnerHTML={{ __html: exampleFurigana }}
                      />
                    ) : (
                      <blockquote className="border-l-2 border-gray-300 dark:border-[#4c566a] pl-3 text-sm text-gray-700 dark:text-[#d8dee9]">
                        {selectedNode.example}
                      </blockquote>
                    ))}
                  {selectedNode.usage && (
                    <p className="text-xs text-gray-500 dark:text-[#81a1c1]">{selectedNode.usage}</p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      onClick={() => playAudio(selectedNode.word)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-xs text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                    >
                      <SpeakerWaveIcon className="w-3.5 h-3.5" />
                      Audio
                    </button>
                    <button
                        onClick={() => addToFlashcards(selectedNode)}
                        disabled={addingWord === selectedNode.word}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-colors ${
                          addingWord === selectedNode.word
                            ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed border border-gray-300 dark:border-[#4c566a]"
                            : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] shadow-sm"
                        }`}
                      >
                        <PlusIcon className="w-3.5 h-3.5" />
                        {addingWord === selectedNode.word ? "Adding…" : "Add to My Vocabulary"}
                      </button>
                    <button
                      onClick={() => {
                        setWord(selectedNode.word);
                        fetchWordData(selectedNode.word);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-xs text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                    >
                      <MagnifyingGlassIcon className="w-3.5 h-3.5" />
                      Analyze this word
                    </button>
                    {studyLang === "ja" && (
                      <Link
                        href={`/knowledge-map?focus=${encodeURIComponent(selectedNode.word)}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                      >
                        View in Knowledge Map →
                      </Link>
                    )}
                  </div>
                  {selectedBranch.length > 1 && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100 dark:border-[#4c566a]">
                      <span className="w-full text-[11px] text-gray-400 dark:text-[#81a1c1]">
                        This branch: {selectedBranch.length} words
                      </span>
                      <button
                          onClick={addBranchToFlashcards}
                          disabled={branchBusy}
                          title="Add this node and everything under it to My Vocabulary"
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-xs transition-colors ${
                            branchBusy
                              ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                              : "text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                          }`}
                        >
                          <PlusIcon className="w-3.5 h-3.5" />
                          {branchBusy ? "Adding branch…" : `Add branch (${Math.min(selectedBranch.length, 15)})`}
                        </button>
                      <button
                        onClick={playBranchAudio}
                        title="Play audio for each word in this branch"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-xs text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                      >
                        <SpeakerWaveIcon className="w-3.5 h-3.5" />
                        Play branch
                      </button>
                    </div>
                  )}
                </div>
              </section>
                )}
              </div>
            </section>

            {/* Metadata */}
            {mapMeta && (
              <details className="bg-white dark:bg-[#3b4252] rounded-lg border border-gray-200 dark:border-[#4c566a] group">
                <summary className="cursor-pointer px-4 py-2.5 flex items-center text-xs font-semibold text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#434c5e] rounded-lg transition-colors">
                  Request details
                  <ChevronDownIcon className="ml-auto w-4 h-4 text-gray-400 dark:text-[#81a1c1] transform group-open:rotate-180 transition-transform" />
                </summary>
                <div className="px-4 pb-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="bg-gray-50 dark:bg-[#2e3440] p-2 rounded">
                    <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Model:</span>{" "}
                    <span className="text-gray-600 dark:text-[#d8dee9] break-all">{mapMeta.model || "n/a"}</span>
                  </div>
                  <div className="bg-blue-50 dark:bg-[#5e81ac]/30 p-2 rounded">
                    <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Tokens:</span>{" "}
                    <span className="text-gray-600 dark:text-[#d8dee9]">{mapMeta.usage?.total_tokens ?? "n/a"}</span>
                  </div>
                  <div className="bg-green-50 dark:bg-[#a3be8c]/30 p-2 rounded">
                    <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Source:</span>{" "}
                    <span className="text-gray-600 dark:text-[#d8dee9]">{mapMeta.cached ? "instant library" : "fresh AI"}</span>
                  </div>
                  <div className="bg-purple-50 dark:bg-[#b48ead]/30 p-2 rounded">
                    <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Endpoint:</span>{" "}
                    <span className="text-gray-600 dark:text-[#d8dee9] break-all">{mapMeta.endpoint}</span>
                  </div>
                </div>
              </details>
            )}

            <p className="text-xs text-gray-400 dark:text-[#81a1c1] text-center">
              Click any node for details, audio &amp; flashcards · drag to explore · AI content may contain errors - regenerate if a map looks off.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};

/**
 * The rows of one opened library group (or the search hits): signed in, one
 * batched state lookup for the whole list and a quiet dot per verb. The
 * library is Japanese verbs whatever the map language.
 */
const VerbRows = ({
  entries,
  selectedWord,
  onPick,
}: {
  entries: VerbEntry[];
  selectedWord?: string;
  onPick: (w: string) => void;
}) => {
  const words = useMemo(() => entries.map((e) => e.w), [entries]);
  const { get } = useLexemeStates(words, "ja", { flags: true });
  return (
    <>
      {entries.map((entry) => (
        <VerbRow
          key={entry.w}
          entry={entry}
          selected={selectedWord === entry.w}
          onPick={onPick}
          state={get(entry.w) ?? null}
        />
      ))}
    </>
  );
};

// Library row: word with furigana ruby + English gloss (+ its state dot when signed in)
const VerbRow = ({
  entry,
  selected,
  onPick,
  state,
}: {
  entry: VerbEntry;
  selected: boolean;
  onPick: (w: string) => void;
  /** undefined: signed out (no slot); null: loading (an empty slot). */
  state?: WordState | null;
}) => (
  <button
    onClick={() => onPick(entry.w)}
    className={`w-full px-2 py-1 rounded-md flex items-center justify-between gap-2 text-left transition-colors ${
      selected ? "bg-indigo-50 dark:bg-[#5e81ac]/30" : "hover:bg-gray-100 dark:hover:bg-[#434c5e]"
    }`}
  >
    <span className="flex items-center gap-1.5 flex-shrink-0">
      {state !== undefined &&
        (state ? (
          <WordStateDot word={entry.w} lang="ja" state={state} />
        ) : (
          <span className="inline-block w-1.5 h-1.5 shrink-0" aria-hidden="true" />
        ))}
      <span className="text-sm text-gray-900 dark:text-[#eceff4] whitespace-nowrap leading-tight">
        {entry.r && entry.r !== entry.w ? (
          <ruby>
            {entry.w}
            <rt className="text-[9px] text-gray-500 dark:text-[#81a1c1]">{entry.r}</rt>
          </ruby>
        ) : (
          entry.w
        )}
      </span>
    </span>
    {entry.m && <span className="text-[11px] text-gray-500 dark:text-[#81a1c1] truncate">{entry.m}</span>}
  </button>
);

/** The selected node's state in the details header: one quiet chip that opens the word dossier. */
const NodeStateChip = ({ word, lang }: { word: string; lang: StudyLang }) => {
  const { get } = useLexemeStates([word], lang, { flags: true });
  const { open } = useDossier();
  const state = get(word);
  if (!state) return null;
  const label = state.leech ? "Leech" : `${TIER_META[state.tier].label}${state.due ? " · due" : ""}`;
  return (
    <button
      type="button"
      onClick={() => open(word, lang)}
      title="Your history with this word"
      aria-label={`${word}: ${label}. Word details`}
      className={`shrink-0 self-center inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium transition-opacity hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
        state.leech ? LEECH_CHIP : TIER_META[state.tier].chip
      }`}
    >
      {label}
    </button>
  );
};

// Inline error/upsell panel rendered inside the map card
const ErrorPanel = ({
  error,
  onRetry,
  onRegenerate,
  onOpenLibrary,
}: {
  error: FetchError;
  onRetry: () => void;
  onRegenerate: () => void;
  onOpenLibrary: () => void;
}) => {
  if (error.kind === "cache_miss") {
    return (
      <div className="m-4 rounded-lg bg-yellow-50 dark:bg-[#ebcb8b]/30 p-6 text-center">
        <MagnifyingGlassIcon className="w-8 h-8 mx-auto text-gray-400 dark:text-[#81a1c1] mb-2" />
        <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">{error.message}</p>
        <p className="mt-1 text-xs text-gray-600 dark:text-[#d8dee9] max-w-md mx-auto">
          It isn't in the pre-generated library yet - generate it fresh on demand.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
              onClick={onRegenerate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
              title="Generate a brand-new map (uses 1 AI request)"
            >
              <SparklesIcon className="w-3.5 h-3.5" />
              Generate now
            </button>
          <button
            onClick={onOpenLibrary}
            className="lg:hidden inline-flex items-center gap-1.5 px-4 py-2 border border-gray-300 dark:border-[#4c566a] rounded-md text-xs text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
          >
            <BookOpenIcon className="w-3.5 h-3.5" />
            Browse the library
          </button>
        </div>
      </div>
    );
  }

  // parse / network
  return (
    <div className="m-4 rounded-lg bg-red-50 dark:bg-[#bf616a]/20 p-6 text-center">
      <p className="text-sm font-medium text-red-600 dark:text-[#bf616a]">{error.message}</p>
      <p className="mt-1 text-xs text-gray-600 dark:text-[#d8dee9]">
        {error.kind === "parse"
          ? "This happens when the AI response is cut off or malformed - a fresh run usually fixes it."
          : "Check your connection and try again."}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-4 py-2 border border-gray-300 dark:border-[#4c566a] rounded-md text-xs text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
        >
          <ArrowPathIcon className="w-3.5 h-3.5" />
          Try again
        </button>
        <button
            onClick={onRegenerate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
            title="Bypass the cache and generate a brand-new map (uses 1 AI request)"
          >
            <SparklesIcon className="w-3.5 h-3.5" />
            Regenerate fresh
          </button>
      </div>
      {error.raw && (
        <details className="mt-4 text-left">
          <summary className="cursor-pointer text-xs text-gray-500 dark:text-[#81a1c1]">View raw AI response</summary>
          <pre className="mt-2 p-3 bg-white dark:bg-[#2e3440] rounded text-[10px] text-gray-600 dark:text-[#d8dee9] overflow-x-auto max-h-64 overflow-y-auto whitespace-pre-wrap">
            {error.raw}
          </pre>
        </details>
      )}
    </div>
  );
};

export default WordRelationsPage;
