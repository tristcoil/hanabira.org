"use client";

import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';

// Add these imports at the top with your existing imports
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";

// Add this interface with your other interfaces
interface Tokens {
  idToken: string;
  accessToken: string;
}

interface GrammarExplanationSimpleProps {
  sentence: string;
  url: string;
  darkMode?: boolean;
  /** When true, generate automatically once for the current sentence (e.g. when the Explanation tab is opened). */
  autoGenerate?: boolean;
}

const GrammarExplanationSimple: React.FC<GrammarExplanationSimpleProps> = ({
  sentence,
  url,
  darkMode = false,
  autoGenerate = false,
}) => {
  // Tracks the last sentence we attempted, so auto-generate fires only once per sentence
  const attemptedRef = useRef<string | null>(null);
  const [markdown, setMarkdown] = useState("");
  const [modelInfo, setModelInfo] = useState("");
  const [tokenInfo, setTokenInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");


  const handleGenerateMarkdown = async () => {
    setLoading(true);
    setError("");

    if (!tokens.idToken) {
      setError("Please try again in a moment.");
      setLoading(false);
      return;
    }

    try {
      const data = await makeAuthenticatedRequest(
        "POST",
        url,
        tokens.idToken,
        {
          userPrompt: sentence,
        }
      );

      const content = data.choices[0].message.content;
      const model = data.model;
      const usageTokens = data.usage; // Renamed from 'tokens' to 'usageTokens'

      setMarkdown(content);
      setModelInfo(`Model: ${model}`);
      setTokenInfo(
        `Total tokens: ${usageTokens.total_tokens}, Prompt tokens: ${usageTokens.prompt_tokens}, Completion tokens: ${usageTokens.completion_tokens}`
      );
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
        showToast(`Error: ${err.message}`);
      } else {
        setError("An unknown error occurred");
        showToast("An unknown error occurred");
      }
    } finally {
      setLoading(false);
    }
  };


  useEffect(() => {
    // Clear markdown and reset auto-generate guard when a new sentence arrives
    setMarkdown("");
    setError("");
    attemptedRef.current = null;
  }, [sentence]);

  // Add these inside your HomePage component with the other state variables
  const [tokens, setTokens] = useState<Tokens>({
    idToken: '',
    accessToken: '',
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Local user (always signed in)
  const { user, isLoading: authLoading, error: authError } = useUser();

  // Get tokens when user is available
  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  // Toast message utility function
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Auto-generate the explanation once when requested (e.g. the Explanation tab is opened)
  useEffect(() => {
    if (
      autoGenerate &&
      user &&
      tokens.idToken &&
      sentence &&
      !markdown &&
      !loading &&
      attemptedRef.current !== sentence
    ) {
      attemptedRef.current = sentence;
      handleGenerateMarkdown();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenerate, user, tokens.idToken, sentence, markdown, loading]);

return (
  <div className={`w-full transition-all`}>
    {/* Sentence display */}
    <div className={`px-5 py-4 ${
      darkMode ? 'bg-[#2e3440]/60' : 'bg-emerald-50/50'
    }`}>
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center ${
          darkMode ? 'bg-[#a3be8c]/20' : 'bg-emerald-100'
        }`}>
          <svg className={`w-3.5 h-3.5 ${darkMode ? 'text-[#a3be8c]' : 'text-emerald-600'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
          </svg>
        </div>
        <p className={`text-sm font-medium leading-relaxed ${darkMode ? 'text-[#d8dee9]' : 'text-slate-700'}`}>
          {sentence || <span className={darkMode ? 'text-[#616e88] italic' : 'text-slate-400 italic'}>No sentence provided.</span>}
        </p>
      </div>
    </div>

    {/* Error message */}
    {error && (
      <div className={`mx-5 mt-4 flex items-center gap-2 p-3 rounded-lg text-sm ${
        darkMode
          ? 'bg-[#bf616a]/10 border border-[#bf616a]/30 text-[#bf616a]'
          : 'bg-red-50 border border-red-200 text-red-600'
      }`}>
        <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        {error}
      </div>
    )}

    {/* Content */}
    {markdown ? (
      <div className="p-5">
        <div className={`rounded-xl border overflow-hidden ${
          darkMode ? 'bg-[#2e3440] border-[#4c566a]' : 'bg-white border-slate-200'
        }`}>
          {/* Markdown content */}
          <div className={`p-5 overflow-y-auto max-h-[600px] prose prose-sm sm:prose max-w-none ${
            darkMode 
              ? 'prose-invert prose-headings:text-[#88c0d0] prose-strong:text-[#eceff4] prose-a:text-[#88c0d0] prose-code:text-[#a3be8c] prose-code:bg-[#3b4252] prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded' 
              : 'prose-headings:text-emerald-700 prose-strong:text-slate-800 prose-a:text-emerald-600 prose-code:text-emerald-700 prose-code:bg-emerald-50 prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded'
          }`}>
            <ReactMarkdown>{markdown}</ReactMarkdown>
          </div>
          
          {/* Model & token info footer */}
          <div className={`px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t text-[11px] ${
            darkMode
              ? 'bg-[#3b4252]/50 border-[#4c566a] text-[#616e88]'
              : 'bg-slate-50 border-slate-100 text-slate-400'
          }`}>
            {modelInfo && (
              <span className="flex items-center gap-1">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                {modelInfo}
              </span>
            )}
            {tokenInfo && (
              <span className="flex items-center gap-1">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                </svg>
                {tokenInfo}
              </span>
            )}
          </div>
        </div>
      </div>
    ) : (
      <div className="px-5 py-10 flex flex-col items-center justify-center">
        <div className={`w-12 h-12 rounded-full flex items-center justify-center mb-3 ${
          darkMode ? 'bg-[#3b4252]' : 'bg-emerald-50'
        }`}>
          <svg className={`w-6 h-6 ${darkMode ? 'text-[#616e88]' : 'text-emerald-300'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
          </svg>
        </div>
        <p className={`text-sm ${darkMode ? 'text-[#616e88]' : 'text-slate-400'}`}>
          Click below to generate an AI grammar breakdown
        </p>
      </div>
    )}

    {/* Action button */}
    <div className={`px-5 pb-5 pt-2`}>
      <button
        onClick={handleGenerateMarkdown}
        className={`w-full px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 ${
          darkMode
            ? loading
                ? 'bg-[#a3be8c]/20 text-[#a3be8c] cursor-wait'
                : 'bg-gradient-to-r from-[#a3be8c] to-[#8fbcbb] text-[#2e3440] hover:from-[#a3be8c]/90 hover:to-[#8fbcbb]/90 shadow-sm hover:shadow focus:ring-[#a3be8c]'
            : loading
                ? 'bg-emerald-50 text-emerald-600 cursor-wait'
                : 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white hover:from-emerald-600 hover:to-teal-600 shadow-sm hover:shadow-md focus:ring-emerald-500'
        }`}
        disabled={loading}
      >
        {loading ? (
          <span className="flex items-center justify-center gap-2">
            <svg className="animate-spin h-4 w-4 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
            Analyzing grammar...
          </span>
        ) : (
          <span className="flex items-center justify-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            {markdown ? "Regenerate Explanation" : "Generate Explanation"}
          </span>
        )}
      </button>
    </div>

    {/* Toast message with animation */}
    {toastMessage && (
      <div className={`fixed bottom-4 right-4 px-4 py-3 rounded-lg shadow-lg flex items-center animate-fade-in-up ${
        darkMode 
          ? 'bg-[#5e81ac] text-[#eceff4]' 
          : 'bg-emerald-600 text-white'
      }`}>
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2h-1V9a1 1 0 00-1-1z" clipRule="evenodd" />
        </svg>
        {toastMessage}
      </div>
    )}
  </div>
);
};

export default GrammarExplanationSimple;
