"use client";

import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useUser } from '@/lib/localUser';
import { makeAuthedRequest } from '@/features/parser/auth';
import { SparklesIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import type { StudyLang } from '@/lib/studyLang';
import VocabListMarkdown from './VocabListMarkdown';


interface UnifiedGptComponentProps {
  japaneseText: string;
  url: string;
  task: 'translate' | 'summarize' | 'analyzeSentiment' | 'analyzeIdioms' | 'analyzeKeyPhrases' | 'analyzeDifficulty' | 'analyzeVocabulary' | 'analyzeComprehension' | 'analyzeCulturalNotes' | 'analyzeSpeakingStyle';
  /** The text's study language: the vocabulary list marks each word's state in it. */
  lang?: StudyLang;
}

const UnifiedGptComponent: React.FC<UnifiedGptComponentProps> = ({ 
  japaneseText, 
  url, 
  task,
  lang = 'ja'
}) => {
  const [resultText, setResultText] = useState("");
  const [modelInfo, setModelInfo] = useState("");
  const [tokenInfo, setTokenInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Tokens are handled by centralized makeAuthedRequest

  // Local user (always signed in)
  useUser();

  // Token retrieval is centralized; no local effect needed

  const handleTask = async () => {
    const isRegenerate = resultText !== "";
    setLoading(true);
    setError("");
    setResultText("");
    setModelInfo("");
    setTokenInfo("");


try {
  // Use relative URLs by default, which will work in any environment
  // If url already starts with http, assume it's a full URL
  const fullUrl = url.startsWith('http') ? url : url;
  
  // Note: makeAuthenticatedRequest handles relative URLs properly
  // This will work in both development and production environments

  // Use makeAuthenticatedRequest instead of fetch
  const data = await makeAuthedRequest(
    'POST',
    fullUrl,
    { userPrompt: japaneseText, forceRefresh: isRegenerate }
  );

  // Process response
  const content = data.choices[0].message.content;
  const model = data.model;
  // Rename this variable to avoid conflict with the state variable
  const tokenUsage = data.usage;  // Changed from 'tokens' to 'tokenUsage'

  setResultText(content);
  setModelInfo(`Model: ${model}`);
  setTokenInfo(
    `Total tokens: ${tokenUsage.total_tokens}, Prompt tokens: ${tokenUsage.prompt_tokens}, Completion tokens: ${tokenUsage.completion_tokens}`
  );
} catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("An unknown error occurred");
      }
      console.error("GPT task error:", err);
    } finally {
      setLoading(false);
    }
  };

  const getTaskName = () => {
    switch (task) {
      case 'translate':
        return 'Translate';
      case 'summarize':
        return 'Summarize';
      case 'analyzeSentiment':
        return 'Analyze Sentiment';
      case 'analyzeIdioms':
        return 'Analyze Idioms';
      case 'analyzeKeyPhrases':
        return 'Key Phrases';
      case 'analyzeDifficulty':
        return 'Difficulty';
      case 'analyzeVocabulary':
        return 'Vocab List';
      case 'analyzeComprehension':
        return 'Comprehension';
      case 'analyzeCulturalNotes':
        return 'Cultural Notes';
      case 'analyzeSpeakingStyle':
        return 'Speaking Style';
      default:
        return 'Task';
    }
  };

  // Authentication state display
  const renderAuthState = () => {
    
    
    
    return null;
  };

  return (
    <div className="flex flex-col gap-4 text-gray-900 dark:text-nord6 w-full">

      {/* Source text preview */}
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-400 dark:text-nord3 mb-1.5">
          Source text
        </p>
        <p className="text-sm text-gray-600 dark:text-nord4 bg-gray-50 dark:bg-nord2 border border-gray-100 dark:border-nord3 px-3 py-2.5 rounded-lg max-h-28 overflow-y-auto leading-relaxed">
          {japaneseText || <span className="italic text-gray-400 dark:text-nord3">No text provided</span>}
        </p>
        {renderAuthState()}
      </div>

      {/* Run / Regenerate button */}
      {japaneseText && (
        <button
          onClick={handleTask}
          disabled={loading}
          className={`flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all focus:outline-none focus:ring-2 focus:ring-[#88c0d0]/40
            ${loading
                ? 'bg-[#5e81ac]/60 dark:bg-[#5e81ac]/40 text-white cursor-wait'
                : resultText
                  ? 'bg-gray-100 dark:bg-nord2 text-gray-700 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3 border border-gray-200 dark:border-nord3'
                  : 'bg-[#5e81ac] dark:bg-[#5e81ac]/80 text-white hover:bg-[#81a1c1] dark:hover:bg-[#5e81ac]'
            }`}
        >
          {loading ? (
            <>
              <ArrowPathIcon className="w-4 h-4 animate-spin" />
              <span>Analyzing…</span>
            </>
          ) : resultText ? (
            <>
              <ArrowPathIcon className="w-4 h-4" />
              <span>Regenerate</span>
            </>
          ) : (
            <>
              <SparklesIcon className="w-4 h-4" />
              <span>{getTaskName()} · ChatGPT</span>
            </>
          )}
        </button>
      )}

      {/* Error */}
      {error && (
        <div className="px-3 py-2.5 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700/40 rounded-lg text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Result */}
      {resultText && (
        <div className="border-t border-gray-100 dark:border-nord3 pt-4">
          <div className="prose prose-sm dark:prose-invert max-w-none
            prose-headings:text-gray-800 dark:prose-headings:text-nord4
            prose-p:text-gray-700 dark:prose-p:text-nord4
            prose-li:text-gray-700 dark:prose-li:text-nord4
            prose-strong:text-gray-900 dark:prose-strong:text-nord6
            prose-table:text-sm prose-td:py-1 prose-th:py-1
            prose-th:text-gray-700 dark:prose-th:text-nord4
            prose-blockquote:border-l-[#5e81ac] dark:prose-blockquote:border-l-[#88c0d0]
            prose-blockquote:text-gray-500 dark:prose-blockquote:text-nord3
            overflow-x-auto">
            {task === 'analyzeVocabulary' ? (
              <VocabListMarkdown markdown={resultText} lang={lang} />
            ) : (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{resultText}</ReactMarkdown>
            )}
          </div>
          <p className="mt-3 text-[11px] text-gray-400 dark:text-nord3 opacity-70">
            {modelInfo} · {tokenInfo}
          </p>
        </div>
      )}
    </div>
  );
};

export default UnifiedGptComponent;
