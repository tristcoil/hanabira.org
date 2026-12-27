"use client";

import React, { useState, useEffect } from "react";
import { makeAuthenticatedRequest, getTokens, type Tokens } from "@/utils/api";

interface ConjugationItem {
  word: string;
  meaning: string;
  readings?: string[];
  example?: string;
  usage?: string;
  children?: ConjugationItem[];
}

interface ConjugationModalProps {
  word: string;
  isOpen: boolean;
  onClose: () => void;
}

const ConjugationModal: React.FC<ConjugationModalProps> = ({ word, isOpen, onClose }) => {
  const [conjugationData, setConjugationData] = useState<ConjugationItem | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchConjugations = async () => {
      if (!isOpen || !word) return;

      setIsLoading(true);
      setError(null);
      setConjugationData(null);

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
          "/llm-api/v1/flashcard-verb-conjugation",
          bearer,
          { userPrompt: word }
        );

        if (response && response.text) {
          // Parse the JSON text from the response
          // Strip markdown code fences if present (```json ... ```)
          let jsonText = response.text.trim();
          if (jsonText.startsWith('```')) {
            // Remove opening fence (```json or just ```)
            jsonText = jsonText.replace(/^```(?:json)?\s*\n?/, '');
            // Remove closing fence
            jsonText = jsonText.replace(/\n?```\s*$/, '');
          }
          const parsedData = JSON.parse(jsonText);
          setConjugationData(parsedData);
        } else if (response) {
          // If response is already parsed JSON
          setConjugationData(response);
        }
      } catch (err: any) {
        console.error("Error fetching conjugations:", err);
        setError(err.message || "Failed to fetch conjugations");
      } finally {
        setIsLoading(false);
      }
    };

    fetchConjugations();
  }, [isOpen, word]);

  const renderConjugationItem = (item: ConjugationItem, level: number = 0) => {
    // Map level to Tailwind margin classes (increments of 4 up to 32)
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
          {/* Word and Reading */}
          <div className="flex items-baseline gap-2 mb-1">
            <span className="text-xl font-bold text-[#eceff4]">{item.word}</span>
            {item.readings && item.readings.length > 0 && (
              <span className="text-sm text-[#81a1c1]">[{item.readings.join(", ")}]</span>
            )}
          </div>

          {/* Meaning */}
          {item.meaning && (
            <div className="text-[#d8dee9] mb-2">
              <span className="font-semibold text-[#88c0d0]">Meaning:</span> {item.meaning}
            </div>
          )}

          {/* Usage */}
          {item.usage && (
            <div className="text-sm text-[#d8dee9] mb-2 italic">
              <span className="font-semibold text-[#a3be8c]">Usage:</span> {item.usage}
            </div>
          )}

          {/* Example */}
          {item.example && (
            <div className="text-sm text-[#d8dee9] bg-[#2e3440] rounded p-2 mt-2">
              <span className="font-semibold text-[#b48ead]">Example:</span> {item.example}
            </div>
          )}
        </div>

        {/* Render children recursively */}
        {item.children && item.children.length > 0 && (
          <div className="mt-2">
            {item.children.map((child, index) => renderConjugationItem(child, level + 1))}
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
        {/* Header */}
        <div className="bg-[#3b4252] p-4 border-b border-[#4c566a] flex items-center justify-between">
          <h2 className="text-2xl font-bold text-[#eceff4] flex items-center gap-2">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-6 h-6 text-[#ebcb8b]"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            Conjugations: {word}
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

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[calc(80vh-80px)]">
          {isLoading && (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#88c0d0]"></div>
              <span className="ml-3 text-[#d8dee9]">Loading conjugations...</span>
            </div>
          )}

          {error && (
            <div className="bg-[#bf616a] bg-opacity-20 border border-[#bf616a] rounded-lg p-4 text-[#bf616a]">
              <p className="font-semibold">Error:</p>
              <p>{error}</p>
            </div>
          )}

          {!isLoading && !error && conjugationData && (
            <div>
              {/* Main word info */}
              <div className="mb-6 bg-[#3b4252] rounded-lg p-4 border-2 border-[#ebcb8b]">
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-2xl font-bold text-[#eceff4]">{conjugationData.word}</span>
                  {conjugationData.readings && conjugationData.readings.length > 0 && (
                    <span className="text-lg text-[#81a1c1]">[{conjugationData.readings.join(", ")}]</span>
                  )}
                </div>
                {conjugationData.meaning && (
                  <p className="text-[#d8dee9] text-lg">{conjugationData.meaning}</p>
                )}
                {conjugationData.usage && (
                  <p className="text-sm text-[#a3be8c] mt-2 italic">{conjugationData.usage}</p>
                )}
              </div>

              {/* Conjugation forms */}
              {conjugationData.children && conjugationData.children.length > 0 && (
                <div>
                  <h3 className="text-xl font-bold text-[#88c0d0] mb-4">Conjugation Forms:</h3>
                  {conjugationData.children.map((child, index) => renderConjugationItem(child, 0))}
                </div>
              )}

              {(!conjugationData.children || conjugationData.children.length === 0) && (
                <p className="text-[#d8dee9] text-center py-8">No conjugations found for this word.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ConjugationModal;
