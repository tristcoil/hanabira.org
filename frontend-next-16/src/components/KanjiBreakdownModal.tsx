"use client";

import React, { useState, useEffect } from "react";
import axios from "axios";
import Link from "next/link";
import { useKnownKanji } from "@/features/coverage/useKnownKanji";
import { KANJI_STATE_META, kanjiStateLabel, kanjiStatusOf } from "@/features/coverage/kanjiState";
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

interface KanjiBreakdownModalProps {
  word: string;
  isOpen: boolean;
  onClose: () => void;
}

const KanjiBreakdownModal: React.FC<KanjiBreakdownModalProps> = ({
  word,
  isOpen,
  onClose,
}) => {
  const [kanjiDetails, setKanjiDetails] = useState<KanjiDetail[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  // Portal-wide kanji knowledge - badges each breakdown card.
  const knownKanji = useKnownKanji();
  const [error, setError] = useState<string>("");

  const extractKanjiUrl = "/d-api/v1/extract-kanji";
  const kanjiUrl = "/d-api/v1/kanji";

  useEffect(() => {
    if (!isOpen || !word) return;

    const fetchKanji = async (): Promise<void> => {
      setIsLoading(true);
      setError("");
      setKanjiDetails([]);
      
      try {
        const encodedWord = encodeURIComponent(word);
        const response = await axios.get(`${extractKanjiUrl}?word=${encodedWord}`);
        const kanjiArray: string[] = response.data.kanji;
        
        if (!kanjiArray || kanjiArray.length === 0) {
          setError("No kanji found in this word");
          setIsLoading(false);
          return;
        }

        const detailsPromises = kanjiArray.map((kanji) => fetchKanjiDetails(kanji));
        const details = await Promise.all(detailsPromises);
        setKanjiDetails(details.filter((detail) => detail !== null) as KanjiDetail[]);
      } catch (err) {
        console.error("Failed to fetch kanji:", err);
        setError("Failed to fetch kanji breakdown");
      } finally {
        setIsLoading(false);
      }
    };

    fetchKanji();
  }, [word, isOpen]);

  const fetchKanjiDetails = async (kanji: string): Promise<KanjiDetail | null> => {
    const encodedKanji = encodeURIComponent(kanji);
    try {
      const response = await axios.get(`${kanjiUrl}/${encodedKanji}`);
      return response.data;
    } catch (err) {
      console.error("Failed to fetch details for kanji:", kanji, err);
      return null;
    }
  };

  // Close on Escape (dialog semantics)
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#2e3440] rounded-lg shadow-xl max-w-2xl w-full max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 bg-white dark:bg-[#2e3440] border-b border-gray-200 dark:border-[#4c566a] p-4 flex justify-between items-center">
          <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">
            Kanji Breakdown: {word}
          </h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-100 dark:hover:bg-[#434c5e] rounded-full transition"
            aria-label="Close modal"
          >
            <svg
              className="w-6 h-6 text-gray-600 dark:text-[#d8dee9]"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-4">
          {isLoading ? (
            <div className="flex justify-center items-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 dark:border-[#88c0d0]"></div>
            </div>
          ) : error ? (
            <p className="text-red-500 dark:text-[#bf616a] text-center py-12">{error}</p>
          ) : kanjiDetails.length === 0 ? (
            <p className="text-gray-500 dark:text-[#81a1c1] text-center py-12">
              No kanji details available
            </p>
          ) : (
            <div className="space-y-4">
              {kanjiDetails.map((kanji, index) => (
                <div
                  key={index}
                  className="border border-orange-200 dark:border-[#4c566a] bg-orange-50 dark:bg-[#3b4252] p-4 rounded-lg"
                >
                  {/* Kanji character */}
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1 text-center">
                      <h3 className="text-5xl font-bold text-gray-900 dark:text-[#eceff4]">
                        {kanji.literal}
                      </h3>
                      {(() => {
                        // Same label as the kanji page pill: the furthest of
                        // flashcards.
                        const status = kanjiStatusOf(knownKanji, kanji.literal || "");
                        if (!status) return null;
                        return (
                          <span
                            className={`mt-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${KANJI_STATE_META[status].chip}`}
                            title="Your status portal-wide - flashcards and drawing practice"
                          >
                            {kanjiStateLabel(knownKanji, kanji.literal || "")}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="flex gap-2 ml-4">
                      <Link 
                        href={`/japanese/drawing?kanji=${encodeURIComponent(kanji.literal || '')}`}
                        className="px-3 py-1.5 text-xs font-medium bg-indigo-400 dark:bg-indigo-500 text-white rounded hover:bg-indigo-500 dark:hover:bg-indigo-600 transition-colors whitespace-nowrap"
                      >
                        Practice Drawing
                      </Link>
                      <Link 
                        href={kanjiHref(kanji.literal || '')}
                        className="px-3 py-1.5 text-xs font-medium bg-blue-400 dark:bg-blue-500 text-white rounded hover:bg-blue-500 dark:hover:bg-blue-600 transition-colors whitespace-nowrap"
                      >
                        Full Details
                      </Link>
                    </div>
                  </div>

                  {/* Meanings */}
                  {kanji.meanings && kanji.meanings.length > 0 && (
                    <div className="mb-3">
                      <span className="font-semibold text-gray-700 dark:text-[#d8dee9]">
                        Meanings:{" "}
                      </span>
                      <span className="text-gray-600 dark:text-[#81a1c1]">
                        {kanji.meanings.join(", ")}
                      </span>
                    </div>
                  )}

                  {/* Readings - Grouped by Type */}
                  {kanji.readings && kanji.readings.length > 0 && (
                    <div className="mb-3 space-y-2">
                      {/* On'yomi readings */}
                      {kanji.readings.filter(r => r.type === 'ja_on').length > 0 && (
                        <div>
                          <span className="font-semibold text-orange-600 dark:text-[#d08770]">
                            On&apos;yomi:{" "}
                          </span>
                          <span className="text-gray-700 dark:text-[#d8dee9]">
                            {kanji.readings
                              .filter(r => r.type === 'ja_on')
                              .map(r => r.value)
                              .join(", ")}
                          </span>
                        </div>
                      )}
                      
                      {/* Kun'yomi readings */}
                      {kanji.readings.filter(r => r.type === 'ja_kun').length > 0 && (
                        <div>
                          <span className="font-semibold text-green-600 dark:text-[#a3be8c]">
                            Kun&apos;yomi:{" "}
                          </span>
                          <span className="text-gray-700 dark:text-[#d8dee9]">
                            {kanji.readings
                              .filter(r => r.type === 'ja_kun')
                              .map(r => r.value)
                              .join(", ")}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Metadata - Smaller text */}
                  <div className="flex gap-3 flex-wrap text-[10px] text-gray-400 dark:text-[#81a1c1] mt-3 pt-3 border-t border-gray-200 dark:border-[#4c566a]">
                    {kanji.stroke_count && (
                      <div>
                        <span className="font-medium">Strokes:</span> {kanji.stroke_count}
                      </div>
                    )}
                    {kanji.grade && (
                      <div>
                        <span className="font-medium">Grade:</span> {kanji.grade}
                      </div>
                    )}
                    {kanji.jlpt_level && (
                      <div>
                        <span className="font-medium">JLPT:</span> N{kanji.jlpt_level}
                      </div>
                    )}
                    {kanji.frequency && (
                      <div>
                        <span className="font-medium">Frequency:</span> {kanji.frequency}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default KanjiBreakdownModal;
