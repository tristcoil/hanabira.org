"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from 'next/link';
import axios from 'axios';
import { sanitizeFurigana } from '@/utils/sanitizeFurigana';
import { makeAuthedRequest } from "@/features/parser/auth";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { useParserStore } from "@/features/parser/store";
import * as parserCfg from "@/features/parser/config";
import { lookupVocabulary } from "@/features/parser/vocabLookup";
import { PencilIcon, PlayIcon } from "@heroicons/react/24/solid";

interface CreateReadingFlashcardProps {
  word?: string | null;
  wordDictForm?: string | null;
  sentence?: { original: string }[] | null;
  userId?: string;
  url0?: string; // deepl
  url1?: string; // simpleVocab
  url2?: string; // convertHiragana
  url3?: string; // storeVocab
  url4?: string; // gpt translate
}


const CreateReadingFlashcard: React.FC<CreateReadingFlashcardProps> = ({
  word,
  wordDictForm,
  sentence,
  userId,
  url0,
  url1,
  url2,
  url3,
  url4,
}) => {
  // Store/config fallbacks
  const storeDetails = useParserStore(s => s.clickedWordDetails);
  const storeSentence = useParserStore(s => s.clickedWordSentence);
  const storeUserId = useParserStore(s => s.userId);
  const effectiveWord = word ?? storeDetails?.original ?? null;
  const effectiveDictForm = wordDictForm ?? storeDetails?.dictionary ?? null;
  // MeCab reading, used to pick the right homograph in JMDICT (兄 -> あに, not けい).
  const effectiveReading =
    storeDetails?.furigana && storeDetails.furigana !== "*" ? storeDetails.furigana : "";
  const effectiveSentence = sentence ?? storeSentence ?? null;
  const effectiveUserId = userId ?? storeUserId;
  const urls = {
    url0: url0 ?? parserCfg.deeplUrl,
    url1: url1 ?? parserCfg.simpleVocabUrl,
    url2: url2 ?? parserCfg.convertHiraganaUrl,
    url3: url3 ?? parserCfg.storeVocabUrl,
    url4: url4 ?? parserCfg.gptTranslateUrl,
  };
  // sends text mining flashcards data to backend
  // we do not worry now about dict form, translation and romaji
  // and romaji for sentences now, this will be handled by custom functions
  // calling appropriate endpoints, we just want main bare functionality now


  // Add new state for notes at the top where states are defined
  const [notes, setNotes] = useState<string>("");

  const [manualTranslation, setManualTranslation] = useState<string>("");
  const [translating, setTranslating] = useState<null | "deepl" | "gpt">(null);
  const [difficulty, setDifficulty] = useState<string>("unknown");
  const [sTag, setSTag] = useState<string>("verbs-1");
  
  // Furigana states
  const [wordFurigana, setWordFurigana] = useState<string>("");
  const [sentenceFurigana, setSentenceFurigana] = useState<string>("");

  const [vocabularyData, setVocabularyData] = useState({
    original: "",
    hiragana: "",
    englishTranslations: [],
  });

  // Parser store derived data for subtitle timing & video URL
  const currentJapaneseSubtitle = useParserStore(s => s.currentJapaneseSubtitle);
  const subtitlesTimedByLang = useParserStore(s => s.subtitlesTimedByLang);
  const storeFinalUrl = useParserStore(s => s.finalInputUrl);
  const storeInputUrl = useParserStore(s => s.inputUrl);

  // Extract video ID from YouTube URL (for the inline play-at-timestamp link)
  const extractVideoId = (url: string): string | null => {
    if (!url) return null;
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
      /^([a-zA-Z0-9_-]{11})$/
    ];
    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) return match[1];
    }
    return null;
  };

  const videoId = extractVideoId(storeFinalUrl || storeInputUrl || '');

  const getTimestampedUrl = (videoId: string | null, startTime: number | null): string => {
    if (!videoId || startTime === null) return '';
    return `https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(startTime)}s`;
  };

  // Helper: format seconds into H:MM:SS or M:SS
  const formatTime = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    const pad = (n: number) => String(n).padStart(2, '0');
    if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
    return `${mins}:${pad(secs)}`;
  };

  // Derive subtitle start/end by matching currentJapaneseSubtitle to timed subs
  const { derivedStartTime, derivedEndTime } = React.useMemo(() => {
    if (!currentJapaneseSubtitle || !subtitlesTimedByLang.ja.length) {
      return { derivedStartTime: null as number | null, derivedEndTime: null as number | null };
    }
    let match = subtitlesTimedByLang.ja.find(sub => sub.text === currentJapaneseSubtitle);
    if (!match) {
      const normalizedCurrent = currentJapaneseSubtitle.replace(/\s+/g, '').replace(/[。！？!,]/g,'');
      match = subtitlesTimedByLang.ja.find(sub => sub.text.replace(/\s+/g,'').replace(/[。！？!,]/g,'') === normalizedCurrent);
    }
    if (!match) return { derivedStartTime: null, derivedEndTime: null };
    const start = match.offset;
    const end = parseFloat((match.offset + match.duration).toFixed(2));
    return { derivedStartTime: start, derivedEndTime: end };
  }, [currentJapaneseSubtitle, subtitlesTimedByLang.ja]);

  // Session token for backend calls
  // Tokens handled centrally; no local token state


  // url0 deeplUrl
  // url1 simpleVocabUrl
  // url2 convertHiraganaUrl
  // url3 storeVocabUrl
  // url3 gptTranslateUrl

  const fetchVocabularyData = useCallback(async (signal?: AbortSignal) => {

    if (effectiveWord === null) {
      console.error("No word provided for fetchVocabularyData.");
      return; // Exit the function if there is no word to fetch data for
    }

    try {
      const result = await lookupVocabulary(effectiveDictForm ?? "", effectiveReading || undefined);
      if (signal?.aborted) return;
      if (result.ok) {
        setVocabularyData({
          original: result.data.original,
          hiragana: result.data.hiragana,
          englishTranslations: result.data.englishTranslations,
        });
      } else {
        console.error("Failed to fetch vocabulary data:", result.status, result.data?.message);
      }
    } catch (error) {
      if (signal?.aborted) return;
      console.error("Error fetching vocabulary data:", error);
    }
  }, [effectiveWord, effectiveDictForm, effectiveReading]);

  useEffect(() => {
    if (!effectiveWord) return;
    // Clear first: a failed or slow lookup must not leave the previous word's
    // meanings in the form, which is what gets saved onto the flashcard.
    setVocabularyData({ original: "", hiragana: "", englishTranslations: [] });
    const controller = new AbortController();
    fetchVocabularyData(controller.signal);
    return () => controller.abort();
  }, [effectiveWord, fetchVocabularyData]); // Fetch vocabulary data whenever the 'word' changes

  // Fetch furigana for word and sentence
  const fetchFurigana = useCallback(async (text: string, setter: (value: string) => void) => {
    if (!text || !text.trim()) return;
    try {
      const response = await axios.post('/d-api/v1/convert/furigana', { text });
      if (response.data?.furigana) {
        setter(response.data.furigana);
      }
    } catch (error) {
      console.error('Error fetching furigana:', error);
    }
  }, []);

  useEffect(() => {
    setManualTranslation("");
    const sentenceText = getTextFromSentence(effectiveSentence);
    if (sentenceText) {
      fetchFurigana(sentenceText, setSentenceFurigana);
    }
  }, [effectiveSentence, fetchFurigana]);

  useEffect(() => {
    if (effectiveWord) {
      fetchFurigana(effectiveWord, setWordFurigana);
    }
  }, [effectiveWord, fetchFurigana]);



  const getTextFromSentence = (sentence: { original: string }[] | null) => {
    if (!sentence) return "";
    return sentence.map((word) => word.original).join("");
  };

  // Translations land directly in the editable translation field - no confirm step
  const handleTranslate = async () => {
    const japaneseText = getTextFromSentence(effectiveSentence);
    if (!japaneseText) return;
    setTranslating("deepl");
    try {
      const data = await makeAuthedRequest("POST", urls.url0, { japaneseText });
      if (data && typeof data.translatedText === 'string') {
        setManualTranslation(data.translatedText);
      } else {
        console.error("Failed to translate:", data?.error || 'Unexpected response');
      }
    } catch (error) {
      console.error("Error translating:", error);
    } finally {
      setTranslating(null);
    }
  };

  const handleTranslateGPT = async () => {
    const japaneseText = getTextFromSentence(effectiveSentence);
    if (!japaneseText) return;
    setTranslating("gpt");
    try {
      const data = await makeAuthedRequest("POST", urls.url4, { userPrompt: japaneseText });

      // Prefer OpenAI-like shape, fallback to helper 'text'
      const translatedText = data?.choices?.[0]?.message?.content || data?.text;
      if (translatedText) {
        setManualTranslation(translatedText);
      } else {
        console.error("Failed to translate:", data?.error || 'Unexpected response');
      }
    } catch (error) {
      console.error("Error translating:", error);
    } finally {
      setTranslating(null);
    }
  };




  const handleManualTranslationChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setManualTranslation(e.target.value);
  };


  // (old fetchRomaji removed; using memoized version above)



  // Inside your component:
  const [notification, setNotification] = useState("");

  // Replace your handleSubmitToBackend with something like this:
  const handleSubmitToBackend = async () => {
    if (!effectiveUserId) return;
    const japaneseText = getTextFromSentence(effectiveSentence);
    const sentenceEnglish = manualTranslation.trim();
    // Video context & timing pulled from derived memo/store
    const videoUrl = storeFinalUrl || storeInputUrl || "";
    const startTime = derivedStartTime;
    const endTime = derivedEndTime;
    const sentencesArray = effectiveSentence
      ? [
        {
          key: (effectiveWord ?? "") + "_",
          sentence_audio: "",
          sentence_english: sentenceEnglish,
          sentence_original: japaneseText,
          sentence_picture: "",
          sentence_romaji: "",
          sentence_simplified: manualTranslation,
          videoUrl,
          startTime,
          endTime,
        },
      ]
      : [];

    const payload = {
      difficulty,
      p_tag: "sentence_mining",
      s_tag: sTag,
      lang: "jp",
      sentences: sentencesArray,
      userId: effectiveUserId,
      vocabulary_audio: `/audio/jitendex_audio/v_${effectiveWord}.mp3`,
      vocabulary_english: vocabularyData.englishTranslations.join(", "),
      vocabulary_original: vocabularyData.original,
      vocabulary_simplified: vocabularyData.hiragana,
      word_type: "",
      notes,
    };

    try {
      if (!videoUrl) {
        console.warn('[FlashcardSubmit] Missing videoUrl - ensure parser initialized with a YouTube link before saving.');
      } else if (startTime == null) {
        console.warn('[FlashcardSubmit] startTime not found - subtitle match may have failed.');
      }
      await makeAuthedRequest("POST", urls.url3, payload);
      // Mined words join the learning tier - drop the familiarity caches
      notifyWordStatusWritten();
      // Instead of alert, show notification:
      setNotification("Data submitted successfully");
      setTimeout(() => {
        setNotification("");
      }, 2000); // Notification disappears after 2 seconds
    } catch (error) {
      console.error("Error submitting data:", error);
    }
  };






  // Centralized token cache is used in makeAuthedRequest












  // ----------------------------------------------------------------- //



  return (
    <div className="bg-white dark:bg-nord1 shadow-lg rounded-xl text-black dark:text-nord6 w-full max-w-2xl mx-auto border border-gray-200 dark:border-nord3">

      {notification && (
        <div className="fixed inset-0 flex items-center justify-center z-50">
          <div className="bg-blue-600 dark:bg-[#5e81ac] text-white px-6 py-3 rounded-lg shadow-2xl max-w-sm mx-auto text-center">
            {notification}
          </div>
        </div>
      )}

      {/* No title row: the panel is reached through the "Mine" tab, which
          already names it, and a phone cannot spare the height. */}
      <div className="p-3 space-y-2.5">
        {/* Word card - horizontal: word (furigana) | definition */}
        <div className="flex items-center gap-3 px-3 py-2 bg-gray-50 dark:bg-nord2 rounded-lg border border-gray-200 dark:border-nord3">
          <div className="flex items-baseline gap-1.5 flex-shrink-0">
            {wordFurigana ? (
              <span
                className="text-2xl leading-relaxed text-gray-900 dark:text-nord6"
                dangerouslySetInnerHTML={{ __html: sanitizeFurigana(wordFurigana) }}
              />
            ) : (
              <span className="text-2xl text-gray-900 dark:text-nord6">{effectiveWord || "-"}</span>
            )}
            {effectiveDictForm && effectiveDictForm !== effectiveWord && (
              <span className="text-xs text-gray-400 dark:text-nord4">({effectiveDictForm})</span>
            )}
          </div>
          <div className="w-px self-stretch bg-gray-200 dark:bg-nord3 flex-shrink-0" />
          <div className="min-w-0 flex-1 text-sm text-gray-700 dark:text-nord4">
            {vocabularyData.englishTranslations.length > 0 ? (
              <span className="line-clamp-2">{vocabularyData.englishTranslations.join(", ")}</span>
            ) : (
              <span className="text-gray-400 dark:text-nord4 italic">No definition</span>
            )}
          </div>
        </div>

        {/* Sentence with inline play-at-timestamp link */}
        <div className="px-3 py-2 bg-gray-50 dark:bg-nord2 rounded-lg border border-gray-200 dark:border-nord3 text-base leading-relaxed text-gray-900 dark:text-nord6">
          {sentenceFurigana ? (
            <span dangerouslySetInnerHTML={{ __html: sanitizeFurigana(sentenceFurigana) }} />
          ) : effectiveSentence && effectiveSentence.length > 0 ? (
            effectiveSentence.map((word, index) => (
              <span key={index}>{word.original}</span>
            ))
          ) : (
            <span className="text-gray-400 dark:text-nord4 italic">Click a word to see its sentence.</span>
          )}
          {videoId && derivedStartTime !== null && (
            <a
              href={getTimestampedUrl(videoId, derivedStartTime)}
              target="_blank"
              rel="noopener noreferrer"
              title="Play video at this line"
              className="ml-2 inline-flex items-center gap-0.5 text-[10px] text-[#5e81ac] dark:text-[#88c0d0] hover:underline whitespace-nowrap align-middle"
            >
              <PlayIcon className="h-2.5 w-2.5" />
              {formatTime(derivedStartTime)}
            </a>
          )}
        </div>

        {/* Translation: DeepL/GPT fill the editable field directly */}
        <div className="flex gap-1.5">
          <div className="relative flex-1 min-w-0">
            <input
              type="text"
              id="manualTranslation"
              value={manualTranslation}
              onChange={handleManualTranslationChange}
              className="w-full pl-3 pr-8 py-1.5 rounded border border-gray-300 dark:border-nord3 bg-white dark:bg-nord2 text-gray-900 dark:text-nord6 focus:ring-2 focus:ring-[#5e81ac] dark:focus:ring-[#5e81ac] focus:border-transparent transition-all text-sm placeholder-gray-400 dark:placeholder-nord4"
              placeholder={translating ? "Translating…" : "Translation - generate or type…"}
              aria-label="Sentence translation"
            />
            <PencilIcon className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-300 dark:text-nord3 pointer-events-none" />
          </div>
          <button
            onClick={handleTranslate}
            disabled={translating !== null}
            title="Translate sentence with DeepL"
            className="flex-shrink-0 px-2.5 py-1.5 text-xs font-medium rounded border border-[#5e81ac]/40 dark:border-[#5e81ac]/50 text-[#5e81ac] dark:text-[#88c0d0] bg-white dark:bg-nord2 hover:bg-[#5e81ac]/10 dark:hover:bg-[#5e81ac]/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {translating === "deepl" ? "…" : "DeepL"}
          </button>
          <button
            onClick={handleTranslateGPT}
            disabled={translating !== null}
            title="Translate sentence with GPT"
            className="flex-shrink-0 px-2.5 py-1.5 text-xs font-medium rounded border border-[#5e81ac]/40 dark:border-[#5e81ac]/50 text-[#5e81ac] dark:text-[#88c0d0] bg-white dark:bg-nord2 hover:bg-[#5e81ac]/10 dark:hover:bg-[#5e81ac]/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {translating === "gpt" ? "…" : "GPT"}
          </button>
        </div>

        {/* Notes */}
        <input
          type="text"
          id="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full px-3 py-1.5 rounded border border-gray-300 dark:border-nord3 bg-white dark:bg-nord2 text-gray-900 dark:text-nord6 focus:ring-2 focus:ring-[#5e81ac] dark:focus:ring-[#5e81ac] focus:border-transparent transition-all text-sm placeholder-gray-400 dark:placeholder-nord4"
          placeholder="Notes (optional)…"
          aria-label="Notes"
        />
      </div>

      {/* Action footer */}
      <div className="px-3 pb-3 pt-2 border-t border-slate-200 dark:border-nord3 space-y-2">
        <button
          onClick={handleSubmitToBackend}
          className="w-full bg-[#5e81ac] hover:bg-[#81a1c1] text-white text-sm font-semibold px-4 py-2 rounded transition-colors"
        >
          Create Flashcard
        </button>

        <div className="flex gap-3 justify-center text-xs">
          <Link href="/my-vocabulary" className="text-blue-500 dark:text-[#88c0d0] hover:text-blue-600 dark:hover:text-[#8fbcbb] font-medium transition-colors">
            My Vocabulary →
          </Link>
          <Link href="/japanese/flashcards" className="text-indigo-500 dark:text-[#88c0d0] hover:text-indigo-600 dark:hover:text-[#8fbcbb] font-medium transition-colors">
            Flashcards →
          </Link>
        </div>

        {/* Source video, tucked at the bottom */}
        {(storeFinalUrl || storeInputUrl) && (
          <div className="flex items-center gap-1.5 text-[10px] text-gray-400 dark:text-nord4 pt-0.5">
            <span className="truncate flex-1 min-w-0">{storeFinalUrl || storeInputUrl}</span>
            {derivedStartTime !== null && (
              <span className="flex-shrink-0 font-medium text-[#5e81ac] dark:text-[#88c0d0]">
                @ {formatTime(derivedStartTime)}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default CreateReadingFlashcard;
