"use client";

// AI grammar explanation card used inside quiz exercises (llm-api, JWT gated).

import React, { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { BookOpenIcon, SparklesIcon } from "@heroicons/react/24/solid";
import { XIcon } from "./dnd";

interface GrammarExplanationInlineProps {
  sentence: string;
  url: string;
}

export const GrammarExplanationInline: React.FC<GrammarExplanationInlineProps> = ({
  sentence,
  url,
}) => {
  const [markdown, setMarkdown] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isExpanded, setIsExpanded] = useState(true);

  // Auth state
  const { user } = useUser();
  const [tokens, setTokens] = useState<{ idToken: string; accessToken: string }>({
    idToken: "",
    accessToken: "",
  });

  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  // Clear markdown when sentence changes
  useEffect(() => {
    setMarkdown("");
    setError("");
  }, [sentence]);

  const handleGenerate = async () => {
    if (!tokens.idToken) {
      setError("Please try again in a moment.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const data = await makeAuthenticatedRequest(
        "POST",
        url,
        tokens.idToken,
        { userPrompt: sentence }
      );

      const content = data?.choices?.[0]?.message?.content;
      if (!content) throw new Error("No explanation returned - please try again");
      setMarkdown(content);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-[#2e3440] border-b border-gray-100 dark:border-[#4c566a]">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-indigo-100 dark:bg-[#5e81ac]/30 text-indigo-600 dark:text-[#88c0d0]">
            <BookOpenIcon className="w-5 h-5" />
          </div>
          <h4 className="font-semibold text-gray-800 dark:text-[#eceff4]">AI Grammar Explanation</h4>
        </div>
        {markdown && (
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 rounded hover:bg-gray-200 dark:hover:bg-[#4c566a] transition-colors"
            title={isExpanded ? "Collapse explanation" : "Expand explanation"}
          >
            <svg
              className={`w-5 h-5 text-gray-500 dark:text-[#81a1c1] transition-transform ${isExpanded ? "rotate-180" : ""}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        )}
      </div>

      {/* Content */}
      <div className="p-4">
        {/* Sentence preview */}
        <div className="mb-4 p-3 rounded-lg bg-gray-50 dark:bg-[#2e3440]">
          <p className="text-xs text-gray-500 dark:text-[#616e88] mb-1 uppercase tracking-wide">Analyzing sentence</p>
          <p className="text-gray-800 dark:text-[#d8dee9] font-medium">{sentence || "No sentence provided"}</p>
        </div>

        {/* Error state */}
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-[#bf616a]/10 border border-red-200 dark:border-[#bf616a]/30">
            <div className="flex items-center gap-2 text-red-700 dark:text-[#bf616a]">
              <XIcon />
              <span className="text-sm">{error}</span>
            </div>
          </div>
        )}

        {/* Generated content */}
        {markdown && isExpanded && (
          <div className="mb-4 p-4 rounded-lg bg-gray-50 dark:bg-[#2e3440] border border-gray-100 dark:border-[#4c566a]">
            <div className="prose prose-sm dark:prose-invert max-w-none overflow-y-auto max-h-[400px] prose-headings:text-gray-800 dark:prose-headings:text-[#eceff4] prose-p:text-gray-700 dark:prose-p:text-[#d8dee9] prose-strong:text-gray-800 dark:prose-strong:text-[#eceff4] prose-code:text-indigo-600 dark:prose-code:text-[#88c0d0] prose-code:bg-indigo-50 dark:prose-code:bg-[#434c5e] prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-li:text-gray-700 dark:prose-li:text-[#d8dee9]">
              <ReactMarkdown>{markdown}</ReactMarkdown>
            </div>
          </div>
        )}

        {/* Empty state */}
        {!markdown && !loading && (
          <div className="text-center py-6">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-indigo-50 dark:bg-[#5e81ac]/20 text-indigo-500 dark:text-[#88c0d0] mb-3">
              <SparklesIcon className="w-4 h-4" />
            </div>
            <p className="text-sm text-gray-500 dark:text-[#616e88]">
              Click the button below to generate an AI-powered grammar explanation.
            </p>
          </div>
        )}

        {/* Generate button */}
        <div className="flex justify-end">
          <button
            onClick={handleGenerate}
            disabled={loading}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium text-sm transition-all duration-200 ${
              loading
                ? "bg-indigo-100 dark:bg-[#5e81ac]/30 text-indigo-600 dark:text-[#88c0d0] cursor-wait"
                : "bg-indigo-600 dark:bg-[#5e81ac] text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] shadow-sm hover:shadow-md focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            }`}
          >
            {loading ? (
              <>
                <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                <span>Generating...</span>
              </>
            ) : markdown ? (
              <>
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0v-2.101a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z" clipRule="evenodd" />
                </svg>
                <span>Regenerate</span>
              </>
            ) : (
              <>
                <SparklesIcon className="w-4 h-4" />
                <span>Generate Explanation</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
