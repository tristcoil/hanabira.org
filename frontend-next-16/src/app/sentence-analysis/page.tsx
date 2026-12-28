"use client";

import React from "react";
import { useState, useEffect, useMemo } from "react";
import { ChevronDownIcon, ChevronUpIcon, XMarkIcon, InformationCircleIcon, BookmarkIcon, TrashIcon, LanguageIcon, ChatBubbleLeftRightIcon, AcademicCapIcon, ClipboardIcon, SpeakerWaveIcon, EyeIcon, EyeSlashIcon, LinkIcon } from "@heroicons/react/24/outline";
import GrammarExplanationSimple from "@/components-parser/GrammarExplanationSimple";
// §2.4 produce-half: lookup logging + sentence mining into the personal bank
import { useRef } from "react";
import { RectangleStackIcon } from "@heroicons/react/24/outline";
import { useToast } from "@/components/ui/ToastProvider";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
// §2.4 consume-half: knowledge-state dots on word chips + word dossier
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import WordStateDot from "@/components/knowledge/WordStateDot";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { useDossier } from "@/components/knowledge/DossierProvider";
import { useLineGrammar } from "@/features/parser/lineGrammar";
import { grammarLessonHref } from "@/components-parser/LineGrammar";
import { isStudyWorthy } from "@/features/parser/studyWorthy";
import { parseStudyLang, type StudyLang } from "@/lib/studyLang";




// Add these imports at the top with your existing imports
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import Link from "next/link";

// Add this interface with your other interfaces
interface Tokens {
  idToken: string;
  accessToken: string;
}








// Example sentences for each language.
const exampleSentences = {
  Japanese: "私は雨の日曜日の午後にドゥームメタルを聴くのが好きです。",
};

// Quick-try example chips shown under the input.
const exampleChips = {
  Japanese: [
    "今日は良い天気ですね。",
    "私は日本語を勉強しています。",
    "若い人たちはお給料に満足してるんでしょうか？",
  ],
};




// First, let's define our hardcoded data with added romanization
const analysisData = {
  "Japanese": {
    sentence: "私は雨の日曜日の午後にドゥームメタルを聴くのが好きです。",
    romanization: "Watashi wa ame no nichiyōbi no gogo ni dūmu metaru o kiku no ga suki desu.",
    translation: "I like listening to doom metal on rainy Sunday afternoons.",
    words: [
      {
        id: 1,
        surface: "私",
        reading: "わたし",
        romanization: "watashi",
        pos: "名詞",
        english_pos: "noun",
        lemma: "私",
        translation: "I / me",
      },
      {
        id: 2,
        surface: "は",
        reading: "は",
        romanization: "wa",
        pos: "助詞",
        english_pos: "particle",
        lemma: "は",
        translation: "topic marker",
      },
      {
        id: 3,
        surface: "雨",
        reading: "あめ",
        romanization: "ame",
        pos: "名詞",
        english_pos: "noun",
        lemma: "雨",
        translation: "rain",
      },
      {
        id: 4,
        surface: "の",
        reading: "の",
        romanization: "no",
        pos: "助詞",
        english_pos: "particle",
        lemma: "の",
        translation: "of",
      },
      {
        id: 5,
        surface: "日曜日",
        reading: "にちようび",
        romanization: "nichiyōbi",
        pos: "名詞",
        english_pos: "noun",
        lemma: "日曜日",
        translation: "Sunday",
      },
      {
        id: 6,
        surface: "の",
        reading: "の",
        romanization: "no",
        pos: "助詞",
        english_pos: "particle",
        lemma: "の",
        translation: "of",
      },
      {
        id: 7,
        surface: "午後",
        reading: "ごご",
        romanization: "gogo",
        pos: "名詞",
        english_pos: "noun",
        lemma: "午後",
        translation: "afternoon",
      },
      {
        id: 8,
        surface: "に",
        reading: "に",
        romanization: "ni",
        pos: "助詞",
        english_pos: "particle",
        lemma: "に",
        translation: "at",
      },
      {
        id: 9,
        surface: "ドゥームメタル",
        reading: "ドゥームメタル",
        romanization: "dūmu metaru",
        pos: "名詞",
        english_pos: "noun",
        lemma: "ドゥームメタル",
        translation: "doom metal",
      },
      {
        id: 10,
        surface: "を",
        reading: "を",
        romanization: "o",
        pos: "助詞",
        english_pos: "particle",
        lemma: "を",
        translation: "object marker",
      },
      {
        id: 11,
        surface: "聴く",
        reading: "きく",
        romanization: "kiku",
        pos: "動詞",
        english_pos: "verb",
        lemma: "聴く",
        translation: "to listen",
      },
      {
        id: 12,
        surface: "の",
        reading: "の",
        romanization: "no",
        pos: "助詞",
        english_pos: "particle",
        lemma: "の",
        translation: "of",
      },
      {
        id: 13,
        surface: "が",
        reading: "が",
        romanization: "ga",
        pos: "助詞",
        english_pos: "particle",
        lemma: "が",
        translation: "subject marker",
      },
      {
        id: 14,
        surface: "好き",
        reading: "すき",
        romanization: "suki",
        pos: "形容詞",
        english_pos: "adjective",
        lemma: "好き",
        translation: "like",
      },
      {
        id: 15,
        surface: "です",
        reading: "です",
        romanization: "desu",
        pos: "助動詞",
        english_pos: "auxiliary verb",
        lemma: "です",
        translation: "is",
      },
    ],
    politeness_variants: {
      casual: {
        label: "Casual",
        native_label: "くだけた",
        text: "私は雨の日曜日の午後にドゥームメタルを聴くのが好きだ。",
        romanization: "Watashi wa ame no nichiyōbi no gogo ni dūmu metaru o kiku no ga suki da.",
        usage: "Used among friends, family, and casual settings."
      },
      polite: {
        label: "Polite (Current)",
        native_label: "丁寧語",
        text: "私は雨の日曜日の午後にドゥームメタルを聴くのが好きです。",
        romanization: "Watashi wa ame no nichiyōbi no gogo ni dūmu metaru o kiku no ga suki desu.",
        usage: "Standard polite form for most situations."
      },
      honorific: {
        label: "Honorific",
        native_label: "敬語",
        text: "私は雨の日曜日の午後にドゥームメタルを拝聴するのが好きでございます。",
        romanization: "Watashi wa ame no nichiyōbi no gogo ni dūmu metaru o haichō suru no ga suki de gozaimasu.",
        usage: "Formal speech used in business or toward superiors."
      }
    },
    grammar_points: [
      {
        name: "のが好きです",
        description: "This pattern is used to express liking an action or activity.",
        structure: "Verb (dictionary form) + のが好きです",
        example: {
          text: "映画を見るのが好きです",
          romanization: "Eiga o miru no ga suki desu",
          translation: "I like watching movies",
          highlighted: "のが好きです"
        }
      },
      {
        name: "XのY (Possessive/Descriptive)",
        description: "The particle の connects nouns to show possession or attribution.",
        structure: "Noun X + の + Noun Y",
        examples: [
          { text: "雨の日曜日", romanization: "ame no nichiyōbi", highlighted: "の" },
          { text: "日曜日の午後", romanization: "nichiyōbi no gogo", highlighted: "の" }
        ]
      },
      {
        name: "を (Object Marker)",
        description: "The particle を marks the direct object of a verb action.",
        structure: "Direct Object + を + Verb",
        example: {
          text: "ドゥームメタルを聴く",
          romanization: "dūmu metaru o kiku",
          translation: "listen to doom metal",
          highlighted: "を"
        }
      }
    ]
  },
};












// Updated Mapping of english_pos values to refined Tailwind CSS classes
const getPosColors = (darkMode: boolean) => ({
  noun: darkMode ? "bg-[#b48ead]/20 text-[#b48ead] border border-[#b48ead]/50" : "bg-indigo-50 text-indigo-700 border border-indigo-200",
  particle: darkMode ? "bg-[#8fbcbb]/20 text-[#8fbcbb] border border-[#8fbcbb]/50" : "bg-teal-50 text-teal-700 border border-teal-200",
  verb: darkMode ? "bg-[#5e81ac]/20 text-[#88c0d0] border border-[#5e81ac]/50" : "bg-blue-50 text-blue-700 border border-blue-200",
  adjective: darkMode ? "bg-[#bf616a]/20 text-[#bf616a] border border-[#bf616a]/50" : "bg-rose-50 text-rose-700 border border-rose-200",
  "auxiliary verb": darkMode ? "bg-[#ebcb8b]/20 text-[#ebcb8b] border border-[#ebcb8b]/50" : "bg-amber-50 text-amber-700 border border-amber-200",
});

// Circular flag icons (from project asset guide) for the language toggle
const JpFlag = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
    <g clipPath="url(#JP_svg__a)">
      <path d="M12 24c6.627 0 12-5.373 12-12S18.627 0 12 0 0 5.373 0 12s5.373 12 12 12Z" fill="#F0F0F0" />
      <path d="M12 17.218a5.217 5.217 0 1 0 0-10.435 5.217 5.217 0 0 0 0 10.435Z" fill="#D80027" />
    </g>
    <defs><clipPath id="JP_svg__a"><path fill="#fff" d="M0 0h24v24H0z" /></clipPath></defs>
  </svg>
);


export default function MorphAnalysisPage() {

  // Dark mode state
  const [darkMode, setDarkMode] = useState(false);

  // State management
  const [sentence, setSentence] = useState("");
  const [language, setLanguage] = useState("Japanese");
  const [activeTab, setActiveTab] = useState('wordAnalysis');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedWord, setSelectedWord] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [mySentences, setMySentences] = useState([]);
  const [showMySentences, setShowMySentences] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [showReadings, setShowReadings] = useState(true);
  // Sentence from the URL waiting for auth tokens before it can be analyzed
  const [pendingAnalysis, setPendingAnalysis] = useState<{ text: string; lang: string } | null>(null);
  const [tokens, setTokens] = useState<Tokens>({ idToken: '', accessToken: '' });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // §2.4 produce-half: global toast for mining outcomes, once-per-session
  // lookup guard, and mining request state
  const { showToast: showAppToast } = useToast();
  const loggedLookupsRef = useRef<Set<string>>(new Set());
  const [mining, setMining] = useState(false);
  const [minedKeys, setMinedKeys] = useState<Set<string>>(new Set());

  
  // Add these state variables at the top of your component
  const [userId, setUserId] = useState("dummyUser");
  const [data, setData] = useState(null); // For storing the API response


  const currentData = data || analysisData[language];




// Add this utility function
// Utility: extract plain text content from LLM response (supports full OpenAI wrapper)
const getLLMText = (resp: any): string => {
  if (!resp) return "";
  return (
    resp.text ||
    resp?.choices?.[0]?.message?.content ||
    resp?.message?.content ||
    ""
  );
};

// Utility: parse JSON content from LLM response (handles ```json fences)
const parseLLMJson = (resp: any): any => {
  let raw = getLLMText(resp);
  if (!raw) return undefined;

  // Strip markdown fences if present
  raw = raw.trim();
  if (raw.startsWith("```")) {
    raw = raw.replace(/^```json\s*/i, "");
    raw = raw.replace(/^```\s*/i, "");
    raw = raw.replace(/```\s*$/i, "");
  }

  // Try direct parse, then fallback to first {...} slice
  try {
    return JSON.parse(raw);
  } catch {
    const first = raw.indexOf("{");
    const last = raw.lastIndexOf("}");
    if (first !== -1 && last !== -1 && last > first) {
      const slice = raw.slice(first, last + 1);
      try {
        return JSON.parse(slice);
      } catch {}
    }
  }
  return undefined;
};

  // Local user (always signed in)
  const { user, error: authError } = useUser();

  // Get tokens when user is available
  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  // Toast message utility function
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };























  // Saved sentences are stored as { text, language }; older entries were plain strings
  const normalizeSavedSentence = (s: any) =>
    typeof s === "string"
      ? { text: s, language: "Japanese" }
      : s;

  // Add this at the beginning of your component
  useEffect(() => {
    // This effect runs when component mounts or language changes
    console.log("Language changed to:", language);

    // 1. Swap in the new example only if the box is empty or still holds an example -
    // never clobber a sentence the user typed or opened from a URL
    setSentence((prev) =>
      prev.trim() === "" || Object.values(exampleSentences).includes(prev)
        ? exampleSentences[language]
        : prev
    );

    // 2. Always load the corresponding analysis data
    setData(analysisData[language]);

    // 3. Reset selected word
    setSelectedWord(null);

    // 4. Get saved sentences from localStorage (only needed on initial mount)
    const savedSentences = JSON.parse(localStorage.getItem('mySentences') || '[]').map(normalizeSavedSentence);
    setMySentences(savedSentences);

    // 5. User ID management (only needed on initial mount)
    if (!userId || userId === "dummyUser") {
      const savedUserId = localStorage.getItem("userId");
      if (savedUserId) {
        setUserId(savedUserId);
      } else {
        const newUserId = `user-${Math.random().toString(36).substring(2, 15)}`;
        setUserId(newUserId);
        localStorage.setItem("userId", newUserId);
      }
    }
  }, [language]); // Only depend on language

  // Pick up a shared sentence from the URL; the analysis itself fires in the effect
  // below once auth tokens are ready (they are never available this early)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const querySentence = params.get("sentence");

    if (querySentence && querySentence.trim() !== '') {
      const lang = "Japanese";
      setSentence(querySentence);
      setLanguage(lang);
      setPendingAnalysis({ text: querySentence, lang });
    }
  }, []);

  // Run the pending URL analysis as soon as tokens are available
  useEffect(() => {
    if (!pendingAnalysis) return;
    if (!tokens.idToken) return; // keep waiting for the token fetch
    const { text, lang } = pendingAnalysis;
    setPendingAnalysis(null);
    analyzeSentence(text, lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAnalysis, user, tokens.idToken]);

  // Dark mode synchronization with localStorage
  useEffect(() => {
    const syncDarkMode = () => {
      const stored = localStorage.getItem("darkMode");
      setDarkMode(stored === "true");
    };

    syncDarkMode();
    
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "darkMode") {
        syncDarkMode();
      }
    };

    window.addEventListener("storage", handleStorage);
    const interval = setInterval(syncDarkMode, 500);

    return () => {
      window.removeEventListener("storage", handleStorage);
      clearInterval(interval);
    };
  }, []);

  // §2.4 consume-half: knowledge-state dots + the word dossier, in the
  // analysis's language. Signed in only - anonymous users render exactly as
  // before. One batched state lookup over the analysis's base forms.
  const studyLang: StudyLang = parseStudyLang(language.toLowerCase()) ?? "ja";
  const dossier = useDossier();
  const baseForm = (word) => word?.lemma || word?.surface || "";
  const stateForms = useMemo(
    () =>
      (currentData?.words || []).map((w) => w?.lemma || w?.surface).filter((f) => isStudyWorthy(f, studyLang)),
    [currentData, studyLang, user]
  );
  const { get: wordState } = useLexemeStates(stateForms, studyLang, { flags: true });

  // Library grammar points in the sentence (Japanese, signed in): its state and a link to the point's page.
  const libraryGrammar = useLineGrammar(currentData?.sentence || "", "ja", studyLang === "ja");

  // Small knowledge-state dot for a word chip (unified color language from
  // stateStyles). New and unresolved words keep an empty slot, so a fresh
  // user's chips look as before.
  const renderStateDot = (word) => {
    const form = baseForm(word);
    const state = form ? wordState(form) : undefined;
    if (!state) return null;
    return <WordStateDot word={form} lang={studyLang} state={state} className="absolute top-1 right-1" />;
  };


  // Add these state variables



// Core analysis call; takes explicit text/language so URL loads and saved-sentence
// clicks don't race React state updates
const analyzeSentence = async (text: string, lang: string = language) => {
  const trimmed = text.trim();
  if (trimmed === '') return;
  if (trimmed.length > 100) {
    setError("Sentence cannot exceed 100 characters.");
    return;
  }


  if (!tokens.idToken) {
    showToast('Authentication token not available. Please try again.');
    return;
  }


  setLoading(true);
  setError("");

  try {
    // Use makeAuthenticatedRequest instead of axios
    const responseData = await makeAuthenticatedRequest(
      'POST',
      "/llm-api/v1/morphology",
      tokens.idToken,
      {
        sentence: trimmed,
        language: lang,
        userId: userId
      }
    );

    // Attempt to parse structured JSON from LLM response wrapper
    const parsed = parseLLMJson(responseData) || {};

    // Update URL with query parameters
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `?sentence=${encodeURIComponent(trimmed)}&language=${encodeURIComponent(lang)}`
      );
    }

    // Process the parsed data and set it to state
    const processedData = {
      sentence: parsed.sentence || trimmed,
      romanization: parsed.romanization || "",
      translation: parsed.translation || "",
      words: parsed.words || [],
      politeness_variants: parsed.politeness_variants || {
        casual: { label: "Casual", native_label: "", text: "", romanization: "", usage: "" },
        polite: { label: "Polite", native_label: "", text: "", romanization: "", usage: "" },
        honorific: { label: "Honorific", native_label: "", text: "", romanization: "", usage: "" }
      },
      grammar_points: parsed.grammar_points || []
    };

    setData(processedData);
    setSelectedWord(null);
  } catch (error: any) {
    console.error("Error fetching morphology analysis:", error);
    const errorMessage = error?.response?.data?.error || error?.message || "Failed to fetch analysis.";
    setError(errorMessage);

    // Fallback to the hardcoded data if API fails
    setData(analysisData[lang]);
  } finally {
    setLoading(false);
  }
};

const handleSubmit = (e) => {
  e?.preventDefault?.();
  analyzeSentence(sentence, language);
};



























  // Save sentence (with its language) to localStorage
  const saveSentence = () => {
    if (sentence.trim() === '') return;

    if (mySentences.some((s) => s.text === sentence)) {
      setSaveMessage("Sentence already saved.");
    } else {
      const updatedSentences = [...mySentences, { text: sentence, language }];
      localStorage.setItem('mySentences', JSON.stringify(updatedSentences));
      setMySentences(updatedSentences);
      setSaveMessage("Sentence saved!");
    }

    setTimeout(() => setSaveMessage(""), 2000);
  };

  // Load a saved sentence and analyze it
  const loadSavedSentence = (s) => {
    setSentence(s.text);
    setLanguage("Japanese");
    setShowMySentences(false);
    analyzeSentence(s.text, "Japanese");
  };

  // Delete a saved sentence
  const deleteSentence = (sentenceToDelete) => {
    const updatedSentences = mySentences.filter((s) => s.text !== sentenceToDelete.text);
    localStorage.setItem('mySentences', JSON.stringify(updatedSentences));
    setMySentences(updatedSentences);
  };

  // Play vocabulary audio from the dictionary service (Japanese only);
  // tries the base form first, then the surface form
  const playWordAudio = async (word) => {
    const candidates = word.lemma && word.lemma !== word.surface
      ? [word.lemma, word.surface]
      : [word.surface];
    for (const candidate of candidates) {
      try {
        await new Audio(`/d-api/v1/audio/v_${encodeURIComponent(candidate)}.mp3`).play();
        return;
      } catch {
        // fall through to the next form
      }
    }
    showToast("No audio available for this word");
  };

  // Tapping a word chip = "I'm examining this word" - log a dictionary lookup
  // for its base form in the analysis's language, once per word per session,
  // fire-and-forget via the batched activity logger.
  const logWordLookup = (word) => {
    const form = baseForm(word);
    if (!form || !isStudyWorthy(form, studyLang) || loggedLookupsRef.current.has(form)) return;
    loggedLookupsRef.current.add(form);
    try {
      vocabularyActivityLogger.logLookup(form, { lang: studyLang });
    } catch {
      // logging must never break the UI
    }
  };

  // Save the analyzed sentence with the selected focus word into the personal
  // sentence bank (sentenceMining.vocabulary) - same endpoint and payload the
  // text-parser mining flow uses (MineForm).
  const mineSentence = async () => {
    if (!selectedWord || !currentData?.sentence) return;
    if (!tokens.idToken) {
      showAppToast({
        type: "info",
        message: "Not ready yet",
        description: "Please try again in a moment.",
      });
      return;
    }
    const focusWord = selectedWord.lemma || selectedWord.surface;
    setMining(true);
    try {
      await makeAuthenticatedRequest("POST", "/f-api/v1/store-vocabulary-data", tokens.idToken, {
        difficulty: "unknown",
        p_tag: "sentence_mining",
        s_tag: "sentence-analysis",
        lang: "jp", // must match retrieval filter in my-vocabulary & flashcard review
        sentences: [
          {
            key: `${focusWord}_ja`,
            sentence_audio: "",
            sentence_english: currentData.translation || "",
            sentence_original: currentData.sentence,
            sentence_picture: "",
            sentence_romaji: currentData.romanization || "",
            sentence_simplified: "",
            videoUrl: "",
            startTime: null,
            endTime: null,
          },
        ],
        userId,
        vocabulary_audio: "",
        vocabulary_english: selectedWord.translation || "",
        vocabulary_original: focusWord,
        vocabulary_simplified: selectedWord.reading || "",
        word_type: selectedWord.english_pos || "",
        notes: "",
      });
      setMinedKeys((prev) => new Set(prev).add(`${focusWord}|${currentData.sentence}`));
      notifyWordStatusWritten();
      showAppToast({
        type: "success",
        message: `Sentence saved with ${focusWord}`,
        description: "It will show as personal context on your flashcards.",
        duration: 7000,
      });
    } catch (err) {
      console.error("Error saving mined sentence:", err);
      showAppToast({
        type: "error",
        message: "Could not save sentence",
        description: "Please try again.",
        duration: 10000,
      });
    } finally {
      setMining(false);
    }
  };

  // Whether the current focus-word + sentence pair has already been saved
  const selectedMineKey = selectedWord
    ? `${selectedWord.lemma || selectedWord.surface}|${currentData?.sentence}`
    : "";
  const sentenceMined = selectedMineKey !== "" && minedKeys.has(selectedMineKey);

  // Copy a shareable URL for the current analysis
  const copyShareLink = () => {
    const url = `${window.location.origin}${window.location.pathname}?sentence=${encodeURIComponent(currentData.sentence)}&language=${encodeURIComponent(language)}`;
    navigator.clipboard.writeText(url);
    showToast("Share link copied to clipboard");
  };

  // Dismiss error message
  const dismissError = () => setError("");


  // Add these state variables at the top of your component
  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0);
  const loadingMessages = [
    "Analyzing sentence...",
    "Checking vocabulary...",
    "Identifying grammar patterns...",
    "Examining politeness level...",
    "Parsing sentence structure...",
    "Analyzing nuances...",
    "Generating full breakdown..."
  ];

  // Add this useEffect to cycle through messages during loading
  useEffect(() => {
    let interval;
    if (loading) {
      interval = setInterval(() => {
        setLoadingMessageIndex((prevIndex) =>
          (prevIndex + 1) % loadingMessages.length
        );
      }, 2200);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [loading]);










  return (
    <div className={`p-4 md:p-8 min-h-screen font-sans ${
      darkMode 
        ? 'bg-gradient-to-br from-[#2e3440] via-[#3b4252] to-[#434c5e]' 
        : 'bg-gray-50'
    }`}>
      <div className="max-w-5xl mx-auto">
        <header className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className={`hidden sm:flex h-11 w-11 rounded-xl items-center justify-center shrink-0 ${
              darkMode ? 'bg-[#5e81ac]/20 text-[#88c0d0]' : 'bg-blue-50 text-blue-600'
            }`}>
              <LanguageIcon className="h-6 w-6" />
            </div>
            <div>
              <h1 className={`text-2xl md:text-3xl font-bold ${
                darkMode ? 'text-[#eceff4]' : 'text-gray-900'
              }`}>
                Sentence Analysis
              </h1>
              <p className={`text-sm mt-0.5 ${
                darkMode ? 'text-[#81a1c1]' : 'text-gray-500'
              }`}>
                Morphological breakdown of Japanese sentences
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsOpen(!isOpen)}
            aria-label="Toggle about section"
            className={`self-start sm:self-auto inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors focus:outline-none ${
              darkMode
                ? 'bg-[#3b4252] border-[#4c566a] text-[#81a1c1] hover:text-[#d8dee9]'
                : 'bg-white border-gray-200 text-gray-500 hover:text-gray-700'
            }`}
          >
            <InformationCircleIcon className="w-4 h-4" />
            About this tool
          </button>
        </header>

        {/* Disclaimer - collapsible info panel */}
        {isOpen && (
          <div className={`p-4 mb-6 text-xs rounded-xl border ${
            darkMode
              ? 'bg-[#3b4252] border-[#4c566a] text-[#d8dee9]'
              : 'bg-blue-50 border-blue-100 text-blue-800'
          }`}>
            AI-based analysis may contain errors. Even static tokenizers like MeCab can provide incorrect readings for context, so AI comparison is valuable.
          </div>
        )}

        {/* Error Alert for Analysis */}
        {error && (
          <div className={`mb-6 border-l-4 p-4 rounded-md shadow-sm ${
            darkMode
              ? 'bg-[#3b4252] border-[#bf616a] text-[#bf616a]'
              : 'bg-red-50 border-red-500'
          }`} role="alert">
            <div className="flex items-start">
              <div className="flex-grow">
                <p className={`font-medium ${darkMode ? 'text-[#bf616a]' : 'text-red-800'}`}>Error</p>
                <p className={`text-sm mt-1 ${darkMode ? 'text-[#d8dee9]' : 'text-red-700'}`}>{error}</p>
              </div>
              <button
                onClick={dismissError}
                className={`transition-colors ${
                  darkMode 
                    ? 'text-[#bf616a] hover:text-[#d08770]' 
                    : 'text-red-400 hover:text-red-600'
                }`}
                aria-label="Dismiss error"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}

        {/* Input section - Full width on all screens */}
        <div className={`rounded-2xl shadow-sm p-5 border mb-6 ${
          darkMode
            ? 'bg-[#3b4252] border-[#4c566a]'
            : 'bg-white border-gray-100'
        }`}>
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Sentence input */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="sentence" className={`block text-xs font-semibold uppercase tracking-wide ${
                  darkMode ? 'text-[#81a1c1]' : 'text-gray-500'
                }`}>
                  Sentence
                </label>
                <span className={`text-xs tabular-nums ${
                  sentence.length >= 100
                    ? (darkMode ? 'text-[#bf616a]' : 'text-red-500')
                    : (darkMode ? 'text-[#616e88]' : 'text-gray-400')
                }`}>
                  {sentence.length}/100
                </span>
              </div>
              <textarea
                id="sentence"
                className={`w-full px-3 py-2.5 border rounded-xl shadow-sm focus:ring-2 transition-colors min-h-[72px] resize-y text-base ${
                  darkMode
                    ? 'bg-[#2e3440] border-[#4c566a] text-[#eceff4] focus:ring-[#88c0d0] focus:border-[#88c0d0] placeholder-[#616e88]'
                    : 'border-gray-200 focus:ring-blue-500 focus:border-blue-500'
                }`}
                value={sentence}
                onChange={(e) => setSentence(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !loading) {
                    e.preventDefault();
                    handleSubmit(new Event("submit"));
                  }
                }}
                maxLength={100}
                placeholder="Enter a sentence to analyze…"
                required
                rows={2}
              />
              {/* Quick-try example chips */}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className={`text-xs font-medium ${darkMode ? 'text-[#616e88]' : 'text-gray-400'}`}>Try:</span>
                {exampleChips[language]?.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setSentence(example)}
                    className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                      darkMode
                        ? 'border-[#4c566a] text-[#88c0d0] hover:border-[#5e81ac] hover:bg-[#2e3440]'
                        : 'border-gray-200 text-blue-600 hover:border-blue-300 hover:bg-blue-50'
                    }`}
                  >
                    {example.length > 24 ? example.substring(0, 24) + "…" : example}
                  </button>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2">
              <button
                type="submit"
                className={`flex-1 py-2.5 px-4 rounded-xl shadow-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 ${
                  darkMode
                    ? 'bg-[#5e81ac] hover:bg-[#81a1c1] text-[#eceff4] focus:ring-[#88c0d0] focus:ring-offset-[#3b4252]'
                    : 'bg-blue-600 hover:bg-blue-700 text-white focus:ring-blue-500'
                }`}
                disabled={loading}
              >
                {loading ? (
                  <span className="flex items-center justify-center">
                    <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    {loadingMessages[loadingMessageIndex]}
                  </span>
                ) : "Analyze Sentence"}
              </button>
              <button
                type="button"
                onClick={saveSentence}
                title="Save sentence"
                aria-label="Save sentence"
                className={`shrink-0 px-3.5 rounded-xl border flex items-center justify-center transition-colors ${
                  darkMode
                    ? 'border-[#4c566a] text-[#88c0d0] hover:bg-[#2e3440]'
                    : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                }`}
              >
                <BookmarkIcon className="h-5 w-5" />
              </button>
            </div>
            {saveMessage && (
              <div className={`text-center text-sm ${darkMode ? 'text-[#a3be8c]' : 'text-green-600'}`}>
                {saveMessage}
              </div>
            )}
          </form>
        </div>

        {/* Main Content Container - Enhanced with tabs for different views */}
        <div className={`rounded-2xl shadow-sm border mb-6 overflow-hidden ${
          darkMode
            ? 'bg-[#3b4252] border-[#4c566a]'
            : 'bg-white border-gray-100'
        }`}>
          {/* Tab Navigation */}
          <div className={`flex overflow-x-auto border-b ${darkMode ? 'border-[#4c566a]' : 'border-gray-100'}`}>
            {[
              { id: 'wordAnalysis', label: 'Word Analysis', Icon: LanguageIcon, count: currentData?.words?.length },
              { id: 'politeness', label: 'Politeness', Icon: ChatBubbleLeftRightIcon, count: undefined },
              { id: 'grammar', label: 'Grammar Points', Icon: AcademicCapIcon, count: currentData?.grammar_points?.length },
            ].map(({ id, label, Icon, count }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`flex items-center gap-1.5 px-4 py-3 whitespace-nowrap transition-colors ${
                  activeTab === id
                    ? darkMode
                      ? "text-[#88c0d0] border-b-2 border-[#88c0d0] font-medium"
                      : "text-blue-600 border-b-2 border-blue-500 font-medium"
                    : darkMode
                      ? "text-[#81a1c1] hover:text-[#d8dee9]"
                      : "text-gray-500 hover:text-gray-700"
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
                {typeof count === 'number' && count > 0 && (
                  <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full leading-none ${
                    activeTab === id
                      ? darkMode ? 'bg-[#5e81ac]/30 text-[#88c0d0]' : 'bg-blue-50 text-blue-600'
                      : darkMode ? 'bg-[#2e3440] text-[#81a1c1]' : 'bg-gray-100 text-gray-500'
                  }`}>
                    {count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Tab Content - Word Analysis */}
          {activeTab === 'wordAnalysis' && (
            <div className="p-5">
              {loading ? (
                <div className="flex flex-col items-center justify-center h-64">
                  <div className={`w-10 h-10 border-4 rounded-full animate-spin mb-3 ${
                    darkMode 
                      ? 'border-[#4c566a] border-t-[#88c0d0]' 
                      : 'border-blue-200 border-t-blue-600'
                  }`}></div>
                  <p className={darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}>{loadingMessages[loadingMessageIndex]}</p>
                </div>
              ) : currentData ? (
                <div>
                  {/* Word tokens display */}
                  <div className={`mb-6 pb-5 border-b ${darkMode ? 'border-[#4c566a]' : 'border-gray-100'}`}>
                    {/* Toolbar: readings toggle + share link */}
                    <div className="flex items-center justify-end gap-1 mb-3">
                      <button
                        type="button"
                        onClick={() => setShowReadings((v) => !v)}
                        aria-label={showReadings ? "Hide readings" : "Show readings"}
                        title={showReadings ? "Hide readings (self-test)" : "Show readings"}
                        className={`p-1.5 rounded-lg transition-colors ${
                          darkMode
                            ? 'text-[#81a1c1] hover:text-[#88c0d0] hover:bg-[#2e3440]'
                            : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        {showReadings ? <EyeSlashIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={copyShareLink}
                        aria-label="Copy share link"
                        title="Copy share link"
                        className={`p-1.5 rounded-lg transition-colors ${
                          darkMode
                            ? 'text-[#81a1c1] hover:text-[#88c0d0] hover:bg-[#2e3440]'
                            : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        <LinkIcon className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 justify-center">
                      {currentData.words.map((word) => (
                        <button
                          key={word.id}
                          type="button"
                          onClick={() => { setSelectedWord(word); logWordLookup(word); }}
                          className={`relative px-3 py-2 rounded-lg transition-all ${getPosColors(darkMode)[word.english_pos] || (darkMode ? "bg-[#2e3440] text-[#d8dee9] border border-[#4c566a]" : "bg-gray-50 text-gray-700 border border-gray-200")
                            } ${selectedWord?.id === word.id ? (darkMode ? "ring-2 ring-[#88c0d0] scale-105" : "ring-2 ring-blue-400 scale-105") : "hover:shadow-sm hover:-translate-y-0.5"}`}
                          title={`Click to see analysis of "${word.surface}"`}
                        >
                          {renderStateDot(word)}
                          {showReadings && word.reading && word.reading !== word.surface && (
                            <span className="block text-[10px] leading-tight opacity-70 mb-0.5">
                              {word.reading}
                            </span>
                          )}
                          <span className="block text-lg leading-none">{word.surface}</span>
                        </button>
                      ))}
                    </div>
                    {showReadings && currentData.romanization && (
                      <p className={`mt-3 text-center text-sm ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                        {currentData.romanization}
                      </p>
                    )}
                    {currentData.translation && (
                      <p className={`mt-1 text-center italic ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                        {currentData.translation}
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(
                              `${currentData.sentence}\n${currentData.romanization || ""}\n${currentData.translation}`.trim()
                            );
                            showToast("Copied to clipboard");
                          }}
                          aria-label="Copy sentence and translation"
                          title="Copy sentence and translation"
                          className={`ml-2 inline-flex align-middle p-1 rounded transition-colors ${
                            darkMode
                              ? 'text-[#81a1c1] hover:text-[#88c0d0]'
                              : 'text-gray-400 hover:text-gray-600'
                          }`}
                        >
                          <ClipboardIcon className="w-4 h-4" />
                        </button>
                      </p>
                    )}
                    {/* Part-of-speech legend */}
                    <div className="mt-4 flex flex-wrap gap-1.5 justify-center">
                      {Object.keys(getPosColors(darkMode)).map((pos) => (
                        <span key={pos} className={`text-[10px] px-2 py-0.5 rounded-full capitalize ${getPosColors(darkMode)[pos]}`}>
                          {pos}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Enhanced Selected word details */}
                  {selectedWord ? (
                    <div className="relative space-y-5">
                      {/* Word header with basic info */}
                      <div className="flex items-center space-x-2">
                        <h3 className={`text-xl font-medium ${darkMode ? 'text-[#eceff4]' : 'text-gray-800'}`}>
                          {selectedWord.surface}
                        </h3>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${getPosColors(darkMode)[selectedWord.english_pos] || (darkMode ? "bg-[#2e3440] text-[#d8dee9]" : "bg-gray-100 text-gray-700")
                          }`}>
                          {selectedWord.english_pos}
                        </span>
                        {language === "Japanese" && (
                          <button
                            type="button"
                            onClick={() => playWordAudio(selectedWord)}
                            aria-label={`Play audio for ${selectedWord.surface}`}
                            title="Play audio"
                            className={`p-1 rounded transition-colors ${
                              darkMode
                                ? 'text-[#81a1c1] hover:text-[#88c0d0]'
                                : 'text-gray-400 hover:text-gray-600'
                            }`}
                          >
                            <SpeakerWaveIcon className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(selectedWord.surface);
                            showToast(`Copied "${selectedWord.surface}"`);
                          }}
                          aria-label={`Copy ${selectedWord.surface}`}
                          title="Copy word"
                          className={`p-1 rounded transition-colors ${
                            darkMode
                              ? 'text-[#81a1c1] hover:text-[#88c0d0]'
                              : 'text-gray-400 hover:text-gray-600'
                          }`}
                        >
                          <ClipboardIcon className="w-4 h-4" />
                        </button>
                        {/* §2.4: open the word-knowledge dossier - appears only once
                            the word's state resolved (signed in) */}
                        {wordState(baseForm(selectedWord)) && (
                          <button
                            type="button"
                            onClick={() => dossier.open(baseForm(selectedWord), studyLang)}
                            aria-label="Word details"
                            title="Word details"
                            className={`p-1 rounded transition-colors ${
                              darkMode
                                ? 'text-[#81a1c1] hover:text-[#88c0d0]'
                                : 'text-gray-400 hover:text-gray-600'
                            }`}
                          >
                            <InformationCircleIcon className="w-4 h-4" />
                          </button>
                        )}
                        {/* Mine this sentence with the selected focus word (spacer pushes it right) */}
                        <span className="flex-1" aria-hidden="true" />
                        <button
                          type="button"
                          onClick={mineSentence}
                          disabled={mining || sentenceMined}
                          title={
                            sentenceMined
                                ? "Sentence already saved"
                                : `Save this sentence with "${selectedWord.surface}" to your flashcard sentences`
                          }
                          className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm font-medium transition-colors ${
                            mining || sentenceMined
                              ? darkMode
                                ? 'bg-[#434c5e] text-[#81a1c1] border-[#4c566a] cursor-not-allowed'
                                : 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                              : darkMode
                                ? 'bg-[#434c5e] text-[#eceff4] border-[#4c566a] hover:bg-[#4c566a]'
                                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                          }`}
                        >
                          <RectangleStackIcon className="w-4 h-4" />
                          {mining ? "Saving…" : sentenceMined ? "Saved" : "Save sentence"}
                        </button>
                      </div>

                      {/* Basic info cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className={`p-3 rounded-md ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
                          <p className={`text-xs uppercase mb-1 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>Reading</p>
                          <p className={darkMode ? 'text-[#eceff4]' : 'text-gray-900'}>{selectedWord.reading}</p>
                          <p className={`text-xs mt-1 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>{selectedWord.romanization}</p>
                        </div>
                        <div className={`p-3 rounded-md ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
                          <p className={`text-xs uppercase mb-1 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>Translation</p>
                          <p className={darkMode ? 'text-[#eceff4]' : 'text-gray-900'}>{selectedWord.translation}</p>
                        </div>
                        <div className={`p-3 rounded-md ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
                          <p className={`text-xs uppercase mb-1 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>Part of Speech</p>
                          <p className={darkMode ? 'text-[#eceff4]' : 'text-gray-900'}>{selectedWord.pos} ({selectedWord.english_pos})</p>
                        </div>
                        <div className={`p-3 rounded-md ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
                          <p className={`text-xs uppercase mb-1 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>Base Form</p>
                          <p className={darkMode ? 'text-[#eceff4]' : 'text-gray-900'}>{selectedWord.lemma}</p>
                        </div>
                      </div>

                      {/* Enhanced details - Conjugation/Formation (if applicable) */}
                      {selectedWord.english_pos === "verb" && selectedWord.conjugation && (
                        <div className={`mt-4 p-4 rounded-md border ${
                          darkMode
                            ? 'bg-[#5e81ac]/20 border-[#5e81ac]/50'
                            : 'bg-blue-50 border-blue-100'
                        }`}>
                          <h4 className={`text-sm font-medium mb-2 ${darkMode ? 'text-[#88c0d0]' : 'text-blue-800'}`}>Conjugation</h4>
                          <div className="space-y-2">
                            <div className="flex justify-between items-center">
                              <span className={`text-sm ${darkMode ? 'text-[#81a1c1]' : 'text-blue-700'}`}>Form:</span>
                              <span className={`text-sm font-medium ${darkMode ? 'text-[#eceff4]' : ''}`}>{selectedWord.conjugation.form}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className={`text-sm ${darkMode ? 'text-[#81a1c1]' : 'text-blue-700'}`}>Pattern:</span>
                              <span className={`text-sm font-medium ${darkMode ? 'text-[#eceff4]' : ''}`}>{selectedWord.conjugation.pattern}</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Word usage notes */}
                      {selectedWord.usage_notes && (
                        <div className={`p-4 rounded-md border ${
                          darkMode
                            ? 'bg-[#2e3440] border-[#4c566a]'
                            : 'bg-gray-50 border-gray-200'
                        }`}>
                          <h4 className={`text-sm font-medium mb-2 ${darkMode ? 'text-[#eceff4]' : 'text-gray-800'}`}>Usage Notes</h4>
                          <p className={`text-sm ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                            {selectedWord.usage_notes}
                          </p>
                        </div>
                      )}

                      {/* Common collocations */}
                      {selectedWord.collocations && selectedWord.collocations.length > 0 && (
                        <div>
                          <h4 className={`text-sm font-medium mb-2 ${darkMode ? 'text-[#eceff4]' : 'text-gray-800'}`}>Common Collocations</h4>
                          <div className="flex flex-wrap gap-2">
                            {selectedWord.collocations.map((collocation, index) => (
                              <span key={index} className={`text-xs px-2 py-1 rounded-full ${
                                darkMode
                                  ? 'bg-[#2e3440] text-[#d8dee9]'
                                  : 'bg-gray-100 text-gray-700'
                              }`}>
                                {collocation}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                    </div>
                  ) : (
                    <div className={`text-center py-8 rounded-lg border-2 border-dashed ${
                      darkMode ? 'border-[#4c566a] text-[#81a1c1]' : 'border-gray-200 text-gray-500'
                    }`}>
                      <LanguageIcon className="w-8 h-8 mx-auto mb-2 opacity-50" />
                      <p className="text-sm">Tap any word above to see its reading, meaning and role in the sentence</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className={`text-center py-8 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                  Enter a sentence and click &quot;Analyze Sentence&quot; to see results
                </div>
              )}
            </div>
          )}

          {/* Tab Content - Politeness Variants */}
          {activeTab === 'politeness' && (
            <div className="p-5">
              <h3 className={`text-lg font-medium mb-4 ${darkMode ? 'text-[#eceff4]' : 'text-gray-800'}`}>Politeness Variants</h3>

              {loading ? (
                <div className="flex flex-col items-center justify-center h-64">
                  <div className={`w-10 h-10 border-4 rounded-full animate-spin mb-3 ${
                    darkMode 
                      ? 'border-[#4c566a] border-t-[#88c0d0]' 
                      : 'border-blue-200 border-t-blue-600'
                  }`}></div>
                  <p className={darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}>Analyzing politeness variants...</p>
                </div>
              ) : currentData?.politeness_variants &&
                [currentData.politeness_variants.casual, currentData.politeness_variants.polite, currentData.politeness_variants.honorific].some((v) => v?.text) ? (
                <div className="space-y-4">
                  {[
                    { key: "casual", level: 1 },
                    { key: "polite", level: 2 },
                    { key: "honorific", level: 3 },
                  ].map(({ key, level }) => {
                    const variant = currentData.politeness_variants[key];
                    if (!variant?.text) return null;
                    const isCurrent = key === "polite";
                    return (
                      <div
                        key={key}
                        className={`p-4 rounded-md ${
                          isCurrent
                            ? darkMode
                              ? 'border-2 border-[#5e81ac] bg-[#5e81ac]/20'
                              : 'border-2 border-blue-200 bg-blue-50'
                            : darkMode
                              ? 'border border-[#4c566a] bg-[#2e3440]'
                              : 'border border-gray-200'
                        }`}
                      >
                        <div className="flex justify-between items-center gap-2 mb-2">
                          <div className="flex items-center gap-2">
                            <span className={`font-medium ${
                              isCurrent
                                ? darkMode ? 'text-[#88c0d0]' : 'text-blue-700'
                                : darkMode ? 'text-[#eceff4]' : 'text-gray-700'
                            }`}>
                              {variant.label}
                            </span>
                            {/* Formality level indicator */}
                            <span className="flex items-center gap-0.5" title={`Formality level ${level} of 3`} aria-label={`Formality level ${level} of 3`}>
                              {[1, 2, 3].map((i) => (
                                <span
                                  key={i}
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    i <= level
                                      ? darkMode ? 'bg-[#88c0d0]' : 'bg-blue-400'
                                      : darkMode ? 'bg-[#4c566a]' : 'bg-gray-200'
                                  }`}
                                />
                              ))}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {variant.native_label && (
                              <span className={`text-xs px-2 py-0.5 rounded-full ${
                                isCurrent
                                  ? darkMode ? 'bg-[#5e81ac]/40 text-[#88c0d0]' : 'bg-blue-100 text-blue-700'
                                  : darkMode ? 'bg-[#3b4252] text-[#81a1c1]' : 'bg-gray-100 text-gray-600'
                              }`}>
                                {variant.native_label}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(variant.text);
                                showToast("Copied to clipboard");
                              }}
                              aria-label={`Copy ${variant.label} form`}
                              title="Copy sentence"
                              className={`p-1 rounded transition-colors ${
                                darkMode
                                  ? 'text-[#81a1c1] hover:text-[#88c0d0]'
                                  : 'text-gray-400 hover:text-gray-600'
                              }`}
                            >
                              <ClipboardIcon className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className={`mb-1 ${
                          isCurrent
                            ? darkMode ? 'text-[#d8dee9]' : 'text-blue-800'
                            : darkMode ? 'text-[#d8dee9]' : 'text-gray-800'
                        }`}>
                          {variant.text}
                        </p>
                        {variant.romanization && (
                          <p className={`text-xs mb-2 ${
                            isCurrent
                              ? darkMode ? 'text-[#81a1c1]' : 'text-blue-600'
                              : darkMode ? 'text-[#81a1c1]' : 'text-gray-500'
                          }`}>
                            {variant.romanization}
                          </p>
                        )}
                        {variant.usage && (
                          <p className={`text-xs italic ${
                            isCurrent
                              ? darkMode ? 'text-[#81a1c1]' : 'text-blue-600'
                              : darkMode ? 'text-[#81a1c1]' : 'text-gray-500'
                          }`}>
                            {variant.usage}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className={`text-center py-8 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                  Enter a sentence and click &quot;Analyze Sentence&quot; to see politeness variants
                </div>
              )}
            </div>
          )}

          {/* Tab Content - Grammar Points */}
          {activeTab === 'grammar' && (
            <div className="p-5">
              <h3 className={`text-lg font-medium mb-4 ${darkMode ? 'text-[#eceff4]' : 'text-gray-800'}`}>Grammar Points</h3>

              {!loading && libraryGrammar && libraryGrammar.length > 0 && (
                <div className="mb-5 flex flex-wrap items-center gap-2">
                  <span className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>In the grammar library:</span>
                  {libraryGrammar.map((p) => (
                    <Link
                      key={p.title}
                      href={grammarLessonHref(p.title, "ja")}
                      title={p.short_explanation}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium transition-colors ${
                        darkMode ? 'bg-[#b48ead]/30 text-[#b48ead] hover:bg-[#b48ead]/40' : 'bg-purple-50 text-purple-700 hover:bg-purple-100'
                      }`}
                    >
                      <GrammarStateDot title={p.title} lang="ja" />
                      <span lang="ja">{p.title}</span>
                    </Link>
                  ))}
                </div>
              )}

              {loading ? (
                <div className="flex flex-col items-center justify-center h-64">
                  <div className={`w-10 h-10 border-4 rounded-full animate-spin mb-3 ${darkMode ? 'border-[#4c566a] border-t-[#88c0d0]' : 'border-blue-200 border-t-blue-600'}`}></div>
                  <p className={darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}>Analyzing grammar points...</p>
                </div>
              ) : currentData && currentData.grammar_points?.length > 0 ? (
                <div className="space-y-5">
                  {currentData.grammar_points.map((point, index) => (
                    <div key={index} className={`border-l-4 pl-4 py-1 ${darkMode ? 'border-[#b48ead]' : 'border-indigo-300'}`}>
                      <h4 className={`font-medium mb-1 ${darkMode ? 'text-[#eceff4]' : 'text-gray-800'}`}>
                        {point.name}
                      </h4>
                      <p className={`text-sm mb-2 ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>
                        {point.description}
                      </p>
                      <div className={`p-3 rounded-md text-sm ${darkMode ? 'bg-[#2e3440]' : 'bg-gray-50'}`}>
                        <p className="mb-1">
                          <span className="font-medium">Structure:</span> {point.structure}
                        </p>
                        {point.example && (
                          <div className="mb-1">
                            <p className="font-medium">Example:</p>
                            <p>
                              {point.example.text.split(point.example.highlighted).map((part, i, arr) => (
                                <React.Fragment key={i}>
                                  {part}
                                  {i < arr.length - 1 && <span className={`font-medium ${darkMode ? 'text-[#b48ead]' : 'text-indigo-600'}`}>{point.example.highlighted}</span>}
                                </React.Fragment>
                              ))}
                            </p>
                            <p className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                              {point.example.romanization}
                            </p>
                            {point.example.translation && <p className={`italic ${darkMode ? 'text-[#d8dee9]' : 'text-gray-600'}`}>({point.example.translation})</p>}
                          </div>
                        )}
                        {point.examples && (
                          <div>
                            <p className="font-medium">Examples in the sentence:</p>
                            {point.examples.map((example, i) => (
                              <div key={i} className="mb-1 last:mb-0">
                                <p>
                                  {example.text.split(example.highlighted).map((part, j, arr) => (
                                    <React.Fragment key={j}>
                                      {part}
                                      {j < arr.length - 1 && <span className={`font-medium ${darkMode ? 'text-[#b48ead]' : 'text-indigo-600'}`}>{example.highlighted}</span>}
                                    </React.Fragment>
                                  ))}
                                </p>
                                <p className={`text-xs ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                                  {example.romanization}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className={`text-center py-8 ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                  Enter a sentence and click &quot;Analyze Sentence&quot; to see grammar points
                </div>
              )}
            </div>
          )}
        </div>

        {/* Saved Sentences */}
        <div className={`rounded-2xl shadow-sm p-5 border ${darkMode ? 'bg-[#3b4252] border-[#4c566a]' : 'bg-white border-gray-100'}`}>
          {/* My Sentences Section */}
          <div>
            <button
              onClick={() => setShowMySentences(!showMySentences)}
              className={`w-full flex justify-between items-center px-2 py-2 rounded transition-colors focus:outline-none ${
                darkMode 
                  ? 'text-[#eceff4] hover:bg-[#2e3440]' 
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <span className="font-medium">My Saved Sentences</span>
              {showMySentences ? (
                <ChevronUpIcon className="w-4 h-4" />
              ) : (
                <ChevronDownIcon className="w-4 h-4" />
              )}
            </button>

            {showMySentences && (
              <div className={`mt-2 border rounded-md overflow-hidden max-h-96 overflow-y-auto ${
                darkMode 
                  ? 'border-[#4c566a] bg-[#2e3440]' 
                  : 'border-gray-100 bg-white'
              }`}>
                {mySentences.length > 0 ? (
                  <ul className={`divide-y ${darkMode ? 'divide-[#4c566a]' : 'divide-gray-100'}`}>
                    {mySentences.map((s, index) => (
                      <li key={index} className={`flex justify-between items-center p-3 transition-colors ${
                        darkMode ? 'hover:bg-[#3b4252]' : 'hover:bg-gray-50'
                      }`}>
                        <button
                          onClick={() => loadSavedSentence(s)}
                          className={`flex items-center gap-2 text-left text-sm flex-grow min-w-0 focus:outline-none ${
                            darkMode
                              ? 'text-[#d8dee9] hover:text-[#88c0d0]'
                              : 'text-gray-700 hover:text-blue-600'
                          }`}
                        >
                          <JpFlag className="h-4 w-4 shrink-0" />
                          <span className="truncate">{s.text}</span>
                        </button>
                        <button
                          onClick={() => deleteSentence(s)}
                          className={`ml-2 transition-colors focus:outline-none ${
                            darkMode 
                              ? 'text-[#81a1c1] hover:text-[#bf616a]' 
                              : 'text-gray-400 hover:text-red-500'
                          }`}
                          title="Delete sentence"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className={`p-3 text-sm text-center ${darkMode ? 'text-[#81a1c1]' : 'text-gray-500'}`}>
                    No saved sentences yet
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Grammar Explanation Component */}
          <div className="mt-8">
            <GrammarExplanationSimple sentence={sentence} url="/llm-api/v1/grammar" darkMode={darkMode} />
          </div>

        </div>
      </div>


{/* Toast Message */}
{toastMessage && (
  <div className="fixed inset-x-0 bottom-6 flex justify-center pointer-events-none z-50">
    <div className={`backdrop-blur-sm text-sm font-medium px-4 py-2 rounded-full shadow-lg max-w-xs text-center ${
      darkMode 
        ? 'bg-[#3b4252]/95 text-[#eceff4]' 
        : 'bg-gray-800 bg-opacity-90 text-white'
    }`}>
      {toastMessage}
    </div>
  </div>
)}


    </div>
  );
}






































