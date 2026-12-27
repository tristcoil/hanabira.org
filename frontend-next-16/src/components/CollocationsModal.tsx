"use client";

import React, { useState, useEffect, useMemo } from "react";
import { makeAuthenticatedRequest, getTokens, type Tokens } from "@/utils/api";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";

interface CollocationItem {
  word: string;
  meaning: string;
  readings?: string[];
  example?: string;
  usage?: string;
  children?: CollocationItem[];
}

interface CollocationsModalProps {
  word: string;
  isOpen: boolean;
  onClose: () => void;
}

const CollocationsModal: React.FC<CollocationsModalProps> = ({ word, isOpen, onClose }) => {
  const [data, setData] = useState<CollocationItem | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      if (!isOpen || !word) return;

      setIsLoading(true);
      setError(null);
      setData(null);

      try {
        // Fetch session token
        let bearer = "";
        await getTokens((t: Tokens) => {
          bearer = t.idToken;
        });
        if (!bearer) {
          throw new Error('Could not reach Hanabira. Please try again.');
        }

        const response = await makeAuthenticatedRequest(
          "POST",
          "/llm-api/v1/flashcard-collocations",
          bearer,
          { userPrompt: word }
        );

        if (response && response.text) {
          let jsonText = response.text.trim();
          if (jsonText.startsWith('```')) {
            jsonText = jsonText.replace(/^```(?:json)?\s*\n?/, '');
            jsonText = jsonText.replace(/\n?```\s*$/, '');
          }
          const parsed = JSON.parse(jsonText);
          setData(parsed);
        } else if (response) {
          setData(response);
        }
      } catch (err: any) {
        console.error("Error fetching collocations:", err);
        setError(err.message || "Failed to fetch collocations");
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, [isOpen, word]);

  // The learner's state on every word in the tree (one batched lookup):
  // which of these collocations they already know is the useful part.
  const treeWords = useMemo(() => {
    const out: string[] = [];
    const walk = (it: CollocationItem) => {
      if (it.word) out.push(it.word);
      it.children?.forEach(walk);
    };
    if (data) walk(data);
    return out;
  }, [data]);
  const { get: stateOf } = useLexemeStates(treeWords, "ja", { flags: true });

  const renderItem = (item: CollocationItem, level: number = 0) => {
    const indentClasses = [
      "ml-0",
      "ml-4",
      "ml-8",
      "ml-12",
      "ml-16",
      "ml-20",
      "ml-24",
      "ml-28",
      "ml-32",
    ] as const;
    const indentClass = indentClasses[Math.min(level, indentClasses.length - 1)];

    return (
      <div key={item.word + level} className={`mb-4 ${indentClass}`}>
        <div className="bg-[#3b4252] rounded-lg p-3 border border-[#4c566a]">
          <div className="flex items-baseline gap-2 mb-1">
            <WordStateDot word={item.word} lang="ja" state={stateOf(item.word)} dossier className="self-center" />
            <span className="text-xl font-bold text-[#eceff4]">{item.word}</span>
            {item.readings && item.readings.length > 0 && (
              <span className="text-sm text-[#81a1c1]">[{item.readings.join(", ")}]</span>
            )}
          </div>
          {item.meaning && (
            <div className="text-[#d8dee9] mb-2">
              <span className="font-semibold text-[#88c0d0]">Meaning:</span> {item.meaning}
            </div>
          )}
          {item.usage && (
            <div className="text-sm text-[#d8dee9] mb-2 italic">
              <span className="font-semibold text-[#a3be8c]">Usage:</span> {item.usage}
            </div>
          )}
          {item.example && (
            <div className="text-sm text-[#d8dee9] bg-[#2e3440] rounded p-2 mt-2">
              <span className="font-semibold text-[#b48ead]">Example:</span> {item.example}
            </div>
          )}
        </div>
        {item.children && item.children.length > 0 && (
          <div className="mt-2">
            {item.children.map((child) => renderItem(child, level + 1))}
          </div>
        )}
      </div>
    );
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
        className="bg-[#2e3440] rounded-lg shadow-xl max-w-3xl w-full max-h-[80vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#3b4252] p-4 border-b border-[#4c566a] flex items-center justify-between">
          <h2 className="text-2xl font-bold text-[#eceff4] flex items-center gap-2">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-6 h-6 text-[#a3be8c]"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M12 6v12m6-6H6"
              />
            </svg>
            Collocations: {word}
          </h2>
          <button
            onClick={onClose}
            className="text-[#d8dee9] hover:text-[#eceff4] transition"
            aria-label="Close modal"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-6 h-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-6 overflow-y-auto max-h-[calc(80vh-80px)]">
          {isLoading && (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#88c0d0]"></div>
              <span className="ml-3 text-[#d8dee9]">Loading collocations...</span>
            </div>
          )}

          {error && (
            <div className="bg-[#bf616a] bg-opacity-20 border border-[#bf616a] rounded-lg p-4 text-[#bf616a]">
              <p className="font-semibold">Error:</p>
              <p>{error}</p>
            </div>
          )}

          {!isLoading && !error && data && (
            <div>
              <div className="mb-6 bg-[#3b4252] rounded-lg p-4 border-2 border-[#a3be8c]">
                <div className="flex items-baseline gap-2 mb-2">
                  <WordStateDot word={data.word} lang="ja" state={stateOf(data.word)} dossier className="self-center" />
                  <span className="text-2xl font-bold text-[#eceff4]">{data.word}</span>
                  {data.readings && data.readings.length > 0 && (
                    <span className="text-lg text-[#81a1c1]">[{data.readings.join(", ")}]</span>
                  )}
                </div>
                {data.meaning && (
                  <p className="text-[#d8dee9] text-lg">{data.meaning}</p>
                )}
              </div>

              {data.children && data.children.length > 0 ? (
                <div>
                  <h3 className="text-xl font-bold text-[#88c0d0] mb-4">Common Collocations:</h3>
                  {data.children.map((child) => renderItem(child, 0))}
                </div>
              ) : (
                <p className="text-[#d8dee9] text-center py-8">No collocations found for this word.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CollocationsModal;
