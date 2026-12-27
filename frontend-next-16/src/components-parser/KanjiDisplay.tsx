"use client";

// components/KanjiDisplay.tsx
import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import Link from "next/link";
import { useParserStore } from "@/features/parser/store";
import * as parserCfg from "@/features/parser/config";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { getKnownKanji } from "@/features/coverage/knownKanji";
import AddKanjiButton from "@/features/coverage/AddKanjiButton";
import { kanjiJlptLevel } from "@/data/kanjiJlptLevels";

/** The knowledge-aware kanji page when it exists (JLPT kanji), else the
 *  dashboard lookup that covers every kanji. */
const kanjiHref = (c: string) =>
  kanjiJlptLevel(c) !== null
    ? `/kanji/${encodeURIComponent(c)}`
    : `/kanji-dashboard-prod?kanji=${encodeURIComponent(c)}`;

interface KanjiDetail {
  literal?: string;
  readings?: { type: string; value: string }[];
  meanings?: string[];
  stroke_count?: number;
  grade?: number;
  jlpt_level?: number;
  frequency?: number;
}

interface KanjiDisplayProps {
  word?: string | null;
  url0?: string; // extractKanjiUrl
  url1?: string; // kanjiUrl
}

const KanjiDisplay: React.FC<KanjiDisplayProps> = ({ word, url0, url1 }) => {
  const storeDetails = useParserStore(s => s.clickedWordDetails);
  const effectiveWord = word ?? storeDetails?.original ?? "";
  const effectiveUrl0 = url0 ?? parserCfg.extractKanjiUrl;
  const effectiveUrl1 = url1 ?? parserCfg.kanjiUrl;
  const [kanjiDetails, setKanjiDetails] = useState<KanjiDetail[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  // Platform-wide kanji knowledge (flashcards, drawing) for badges
  const [knownSet, setKnownSet] = useState<Set<string>>(new Set());
  const [learningSet, setLearningSet] = useState<Set<string>>(new Set());
  const [queuedSet, setQueuedSet] = useState<Set<string>>(new Set());
  const [authToken, setAuthToken] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) return;
        if (!cancelled) setAuthToken(token);
        const kk = await getKnownKanji(token);
        if (!cancelled) {
          setKnownSet(kk.known);
          setLearningSet(kk.learning);
          setQueuedSet(kk.queued);
        }
      } catch {
        /* anonymous - badges stay off */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchKanjiDetails = useCallback(
    async (kanji: string): Promise<KanjiDetail | null> => {
      const encodedKanji = encodeURIComponent(kanji);
      try {
        const response = await axios.get(`${effectiveUrl1}/${encodedKanji}`);
        return response.data;
      } catch (err) {
        console.error("Failed to fetch details for kanji:", kanji, err);
        setError(
          `Failed to fetch details for kanji: ${kanji}. Please try again.`
        );
        return null;
      }
    },
    [effectiveUrl1]
  );

  useEffect(() => {
    const fetchKanji = async (): Promise<void> => {
      setIsLoading(true);
      setError("");
      try {
  const encodedWord = encodeURIComponent(effectiveWord);
  const response = await axios.get(`${effectiveUrl0}?word=${encodedWord}`);
        const kanjiArray: string[] = response.data.kanji;
        const detailsPromises = kanjiArray.map((kanji) =>
          fetchKanjiDetails(kanji)
        );
        const details = await Promise.all(detailsPromises);
        setKanjiDetails(details.filter((detail) => detail !== null));
      } catch (err) {
        console.error("Failed to fetch kanji:", err);
        setError("Failed to fetch kanji. Please try again later.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchKanji();
  }, [effectiveWord, effectiveUrl0, fetchKanjiDetails]);


return (
  <div className="mt-2 max-h-[80vh] overflow-y-auto px-4">
    <h2 className="text-sm font-semibold mb-3 text-gray-500 dark:text-nord4 uppercase tracking-wider">
      Kanji Details
    </h2>
    <div className="space-y-3">
      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <svg className="animate-spin h-5 w-5 text-gray-400 dark:text-nord4" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
        </div>
      ) : error ? (
        <p className="text-red-500 dark:text-[#bf616a] text-sm text-center py-4">{error}</p>
      ) : (
        kanjiDetails.map((kanji, index) => (
          <div
            key={index}
            className="bg-white dark:bg-[#3b4252] rounded-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden transition-shadow duration-200 hover:shadow-md"
          >
            {/* Top row: kanji character + meanings + action links */}
            <div className="flex items-center gap-4 px-4 py-3">
              <div className="flex-shrink-0 w-14 h-14 flex items-center justify-center bg-gray-50 dark:bg-[#2e3440] rounded-lg border border-gray-100 dark:border-[#4c566a]">
                <span className="text-3xl font-bold text-gray-900 dark:text-[#eceff4]">
                  {kanji.literal}
                </span>
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4] leading-snug">
                  {kanji.meanings?.join(", ")}
                  {kanji.literal && knownSet.has(kanji.literal) && (
                    <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[0.65rem] font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c] align-middle"
                          title="Guru or higher in flashcards">
                      ✓ known
                    </span>
                  )}
                  {kanji.literal && !knownSet.has(kanji.literal) && learningSet.has(kanji.literal) && (
                    <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded text-[0.65rem] font-medium bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0] align-middle"
                          title="Currently in your study queue">
                      learning
                    </span>
                  )}
                  {kanji.literal && authToken &&
                    !knownSet.has(kanji.literal) && !learningSet.has(kanji.literal) && (
                    <AddKanjiButton
                      character={kanji.literal}
                      status={queuedSet.has(kanji.literal) ? "queued" : null}
                      className="ml-2 align-middle"
                    />
                  )}
                </p>

                {/* Readings inline */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1">
                  {kanji.readings && kanji.readings.filter(r => r.type === 'ja_on').length > 0 && (
                    <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
                      <span className="font-semibold text-[#d08770]">音</span>{" "}
                      {kanji.readings.filter(r => r.type === 'ja_on').map(r => r.value).join("、")}
                    </span>
                  )}
                  {kanji.readings && kanji.readings.filter(r => r.type === 'ja_kun').length > 0 && (
                    <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
                      <span className="font-semibold text-[#a3be8c]">訓</span>{" "}
                      {kanji.readings.filter(r => r.type === 'ja_kun').map(r => r.value).join("、")}
                    </span>
                  )}
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex-shrink-0 flex items-center gap-1.5">
                <Link
                  href={kanjiHref(kanji.literal || '')}
                  className="p-1.5 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-purple-600 dark:hover:text-[#b48ead] hover:bg-purple-50 dark:hover:bg-[#b48ead]/20 transition-colors"
                  title="Mnemonic, words and sentences"
                  aria-label={`Open the ${kanji.literal ?? ''} kanji page`}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
                  </svg>
                </Link>
                <Link
                  href={`/japanese/drawing?kanji=${encodeURIComponent(kanji.literal || '')}`}
                  className="p-1.5 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/20 transition-colors"
                  title="Practice Drawing"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
                  </svg>
                </Link>
                {/* Non-JLPT kanji: the link above already opens the dashboard. */}
                {kanjiJlptLevel(kanji.literal || '') !== null && (
                <Link 
                  href={`/kanji-dashboard-prod?kanji=${encodeURIComponent(kanji.literal || '')}`}
                  className="p-1.5 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-blue-600 dark:hover:text-[#88c0d0] hover:bg-blue-50 dark:hover:bg-[#5e81ac]/20 transition-colors"
                  title="Full Details"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                  </svg>
                </Link>
                )}
              </div>
            </div>

            {/* Bottom metadata pills */}
            {(kanji.stroke_count || kanji.grade || kanji.jlpt_level || kanji.frequency) && (
              <div className="flex items-center gap-1.5 px-4 py-2 bg-gray-50 dark:bg-[#2e3440] border-t border-gray-100 dark:border-[#4c566a]">
                {kanji.stroke_count && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-200/60 dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9]">
                    {kanji.stroke_count} strokes
                  </span>
                )}
                {kanji.grade && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-100/60 dark:bg-[#5e81ac]/20 text-blue-700 dark:text-[#88c0d0]">
                    Grade {kanji.grade}
                  </span>
                )}
                {kanji.jlpt_level && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-purple-100/60 dark:bg-[#b48ead]/20 text-purple-700 dark:text-[#b48ead]">
                    N{kanji.jlpt_level}
                  </span>
                )}
                {kanji.frequency && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100/60 dark:bg-[#ebcb8b]/20 text-amber-700 dark:text-[#ebcb8b]">
                    #{kanji.frequency}
                  </span>
                )}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  </div>
);


};
































export default KanjiDisplay;
