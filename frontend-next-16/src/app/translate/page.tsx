'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { useUser } from '@/lib/localUser';
import { getTokens, makeAuthenticatedRequest } from '@/utils/api';
import { EnglishFlagIcon } from '@/components/ui/FlagIcons';
import { vocabularyActivityLogger } from '@/utils/vocabularyActivityLogger';
import { type LexState } from '@/features/knowledge/lexemeStates';
import { useLexemeStates } from '@/features/knowledge/useLexemeStates';
import { LEX_STATE_META } from '@/features/knowledge/stateStyles';
import { isStudyWorthy } from '@/features/parser/studyWorthy';
import { useDossier } from '@/components/knowledge/DossierProvider';

interface Tokens {
  idToken: string;
  accessToken: string;
}

type Language = 'japanese';

/** Same public d-api MeCab tokenizer + Japanese-token filter as
 *  features/coverage/videoCoverage.ts - returns unique dictionary forms,
 *  glue-filtered (particles, auxiliaries and fillers never count as a gap
 *  or a lookup). */
const JP_TOKEN_RE = /[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]/;

async function tokenizeJapaneseUnique(text: string): Promise<string[]> {
  const res = await fetch('/d-api/v1/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`parse failed: ${res.status}`);
  const parsed = await res.json();
  if (!Array.isArray(parsed)) throw new Error('parse: unexpected response');
  const unique = new Set<string>();
  for (const t of parsed) {
    if (typeof t === 'string' && JP_TOKEN_RE.test(t) && isStudyWorthy(t, 'ja')) unique.add(t);
  }
  return Array.from(unique);
}

const TranslatePage = () => {
  const selectedLanguage: Language = 'japanese';
  const [inputText, setInputText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [tokens, setTokens] = useState<Tokens>({
    idToken: '',
    accessToken: '',
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [translatedToEnglish, setTranslatedToEnglish] = useState('');
  const [translatedToCzech, setTranslatedToCzech] = useState('');
  const [isTranslatingToEnglish, setIsTranslatingToEnglish] = useState(false);
  const [isTranslatingToCzech, setIsTranslatingToCzech] = useState(false);
  // §2.6: content words of the last ja→en source (null = nothing to show).
  // Their state is read live, so a word marked in the dossier updates here.
  const [gapWords, setGapWords] = useState<string[] | null>(null);
  const gapStates = useLexemeStates(gapWords ?? [], 'ja', { flags: true });
  const { open: openDossier } = useDossier();
  const { get: gapStateOf, ready: gapReady } = gapStates;
  // Up to 5 words still unknown/seen/familiar (state <= 2); [] = every word known.
  const missingWords = useMemo(() => {
    if (!gapWords || !gapReady) return null;
    return gapWords
      .map((word) => ({ word, state: (gapStateOf(word)?.s ?? 0) as LexState }))
      .filter((w) => w.state <= 2)
      .slice(0, 5);
  }, [gapWords, gapReady, gapStateOf]);
  const loggedLookupsRef = useRef<Set<string>>(new Set());

  const { user } = useUser();


  // Example sentences
  const exampleSentences = {
    japanese: [
      { text: '今日は良い天気ですね', translation: 'It\'s nice weather today' },
      { text: '日本語を勉強しています', translation: 'I am studying Japanese' },
      { text: 'お元気ですか？', translation: 'How are you?' },
    ],
  };

  // Get tokens when user is available
  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };


  const handleExampleClick = (example: string) => {
    setInputText(example);
  };

  /** §2.6: after a successful ja→en translation, log a lookup per source
   *  content word (comprehension-failure signal) and surface which of those
   *  words the user likely doesn't know. Fire-and-forget - never blocks or
   *  delays the translation itself; on any failure nothing renders. */
  const analyzeSourceWords = async (sourceText: string) => {
    try {
      const words = await tokenizeJapaneseUnique(sourceText);
      if (words.length === 0) {
        setGapWords(null);
        return;
      }

      // Produce: lookup event per content word - cap 10, once per word per session
      for (const w of words.slice(0, 10)) {
        if (loggedLookupsRef.current.has(w)) continue;
        loggedLookupsRef.current.add(w);
        vocabularyActivityLogger.logLookup(w, { lang: 'ja' });
      }

      // Consume: which words are still unknown/seen/familiar (state <= 2)
      if (!tokens.idToken) return; // anonymous - line stays hidden
      setGapWords(words);
    } catch {
      setGapWords(null);
    }
  };

  const handleTranslateToEnglish = async () => {
    if (!inputText.trim()) {
      showToast('Please enter some text to translate');
      return;
    }


    setIsTranslatingToEnglish(true);
    setTranslatedToEnglish('');
    setTranslatedText('');
    setGapWords(null);

    try {
      if (!tokens.idToken) {
        showToast('Authentication token not available. Please try again.');
        setIsTranslatingToEnglish(false);
        return;
      }

      const data = await makeAuthenticatedRequest(
        'POST',
        '/llm-api/v1/translate-to-english',
        tokens.idToken,
        { userPrompt: inputText }
      );

      const content = data?.choices?.[0]?.message?.content || data.translatedText || 'Translation completed';
      setTranslatedToEnglish(content);
      setTranslatedText(content); // Also set main translated text for compatibility

      // §2.6 produce/consume - ja→en only, fire-and-forget
      if (selectedLanguage === 'japanese') {
        void analyzeSourceWords(inputText);
      }
    } catch (error) {
      console.error('Error:', error);
      setTranslatedToEnglish('Translation error occurred');
      showToast('Error occurred during translation');
    } finally {
      setIsTranslatingToEnglish(false);
    }
  };

  const handleTranslateToCzech = async () => {
    if (!inputText.trim()) {
      showToast('Please enter some text to translate');
      return;
    }


    setIsTranslatingToCzech(true);
    setTranslatedToCzech('');
    setTranslatedText('');
    setGapWords(null);

    try {
      if (!tokens.idToken) {
        showToast('Authentication token not available. Please try again.');
        setIsTranslatingToCzech(false);
        return;
      }

      const data = await makeAuthenticatedRequest(
        'POST',
        '/llm-api/v1/translate-to-czech',
        tokens.idToken,
        { userPrompt: inputText }
      );

      const content = data?.choices?.[0]?.message?.content || data.translatedText || 'Translation completed';
      setTranslatedToCzech(content);
      setTranslatedText(content); // Also set main translated text for compatibility
    } catch (error) {
      console.error('Error:', error);
      setTranslatedToCzech('Translation error occurred');
      showToast('Error occurred during translation');
    } finally {
      setIsTranslatingToCzech(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 dark:from-[#2e3440] dark:via-[#2e3440] dark:to-[#3b4252] py-8 px-4">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-[#88c0d0] dark:to-[#5e81ac] bg-clip-text text-transparent mb-2">
            Language Translator
          </h1>
          <p className="text-slate-600 dark:text-[#81a1c1] text-sm">Powered by AI • Japanese Translation</p>
        </div>

        {/* Authentication status */}

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Sidebar - Examples & Disclaimer (below the input on mobile) */}
          <div className="lg:col-span-1 space-y-4 order-2 lg:order-1">
            {/* Example Sentences */}
            <div className="bg-white dark:bg-[#3b4252] rounded-xl shadow-sm border border-slate-200 dark:border-[#4c566a] p-4">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-[#eceff4] mb-3 flex items-center gap-2">
                <svg className="w-4 h-4 text-indigo-500 dark:text-[#5e81ac]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Example Sentences
              </h3>
              <div className="space-y-2">
                {exampleSentences[selectedLanguage].map((example, index) => (
                  <button
                    key={index}
                    onClick={() => handleExampleClick(example.text)}
                    className="w-full text-left p-3 bg-slate-50 dark:bg-[#2e3440] hover:bg-blue-50 dark:hover:bg-[#5e81ac]/20 border border-slate-200 dark:border-[#4c566a] hover:border-blue-200 dark:hover:border-[#5e81ac] rounded-lg transition-all group"
                  >
                    <div className="text-sm font-medium text-slate-800 dark:text-[#eceff4] mb-1 group-hover:text-blue-600 dark:group-hover:text-[#88c0d0] transition-colors">
                      {example.text}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#81a1c1]">
                      {example.translation}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Disclaimer */}
            <div className="bg-amber-50 dark:bg-[#ebcb8b]/20 border border-amber-200 dark:border-[#ebcb8b] rounded-xl p-4">
              <div className="flex gap-2">
                <svg className="w-4 h-4 text-amber-600 dark:text-[#ebcb8b] mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <div className="text-xs text-amber-800 dark:text-[#ebcb8b]">
                  <p className="font-medium mb-1">Important Notice</p>
                  <p className="text-amber-700 dark:text-[#d8dee9]">
                    AI translations may not be 100% accurate. Not recommended for medical, legal, or critical documents.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Content - Translation Interface */}
          <div className="lg:col-span-2 space-y-6 order-1 lg:order-2">
            {/* Input Section */}
            <div className="bg-white dark:bg-[#3b4252] rounded-xl shadow-sm border border-slate-200 dark:border-[#4c566a] p-6">
              <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
                <label htmlFor="input-text" className="text-sm font-semibold text-slate-700 dark:text-[#eceff4] flex items-center gap-2">
                  <svg className="w-4 h-4 text-blue-500 dark:text-[#88c0d0]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  Enter Japanese Text
                </label>
              </div>
              <div className="relative">
                <textarea
                  id="input-text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !isTranslatingToEnglish) {
                      e.preventDefault();
                      handleTranslateToEnglish();
                    }
                  }}
                  rows={6}
                  placeholder="Type or paste your Japanese text here..."
                  className="w-full p-4 pr-10 border border-slate-300 dark:border-[#4c566a] rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-[#88c0d0] focus:border-transparent resize-none text-slate-800 dark:text-[#eceff4] placeholder-slate-400 dark:placeholder-[#81a1c1] transition-shadow bg-white dark:bg-[#2e3440]"
                />
                {inputText && (
                  <button
                    onClick={() => {
                      setInputText('');
                      setTranslatedText('');
                      setTranslatedToEnglish('');
                      setTranslatedToCzech('');
                      setGapWords(null);
                    }}
                    aria-label="Clear text"
                    className="absolute top-3 right-3 p-1 rounded-full text-slate-400 dark:text-[#81a1c1] hover:text-slate-600 dark:hover:text-[#88c0d0] hover:bg-slate-100 dark:hover:bg-[#434c5e] transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
              <div className="mt-4 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-[#81a1c1]">
                  {inputText.length} characters
                  <span className="hidden sm:inline"> · Ctrl+Enter to translate</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleTranslateToEnglish}
                    disabled={isTranslatingToEnglish || !inputText.trim()}
                    className="px-5 py-2 bg-blue-600 dark:bg-[#5e81ac] hover:bg-blue-700 dark:hover:bg-[#81a1c1] disabled:bg-slate-300 dark:disabled:bg-[#4c566a] text-white text-sm font-medium rounded-lg transition-colors disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {isTranslatingToEnglish ? (
                      <>
                        <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Translating...
                      </>
                    ) : (
                      <>
                        <EnglishFlagIcon size={18} />
                        <span>Translate to English</span>
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => setShowAdvancedOptions(!showAdvancedOptions)}
                    disabled={!inputText.trim()}
                    className="p-2 bg-slate-100 dark:bg-[#434c5e] hover:bg-slate-200 dark:hover:bg-[#4c566a] disabled:bg-slate-100 dark:disabled:bg-[#3b4252] text-slate-600 dark:text-[#d8dee9] disabled:text-slate-400 dark:disabled:text-[#81a1c1] rounded-lg transition-colors disabled:cursor-not-allowed"
                    title="Advanced translation options"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            {/* Advanced Options - Czech Translation */}
            {showAdvancedOptions && inputText.trim() && (
              <div className="bg-slate-50 dark:bg-[#2e3440] rounded-lg border border-slate-200 dark:border-[#4c566a] p-4">
                <h3 className="text-xs font-medium text-slate-600 dark:text-[#d8dee9] mb-3 flex items-center gap-2">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                  </svg>
                  Advanced Options
                </h3>
                <button
                  onClick={handleTranslateToCzech}
                  disabled={isTranslatingToCzech}
                  className="w-full px-4 py-2 bg-sky-100 dark:bg-[#88c0d0]/20 hover:bg-sky-200 dark:hover:bg-[#88c0d0]/30 disabled:bg-slate-200 dark:disabled:bg-[#4c566a] text-sky-700 dark:text-[#88c0d0] dark:disabled:text-[#81a1c1] text-sm font-medium rounded-lg transition-colors disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isTranslatingToCzech ? (
                    <>
                      <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Translating to Czech...
                    </>
                  ) : (
                    <>
                      <span>🇨🇿</span>
                      <span>Translate to Czech</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Output Skeleton while translating */}
            {(isTranslatingToEnglish || isTranslatingToCzech) && !translatedText && (
              <div className="bg-white dark:bg-[#3b4252] rounded-xl shadow-sm border border-slate-200 dark:border-[#4c566a] p-6">
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-4 h-4 rounded-full bg-slate-200 dark:bg-[#434c5e] animate-pulse" />
                  <div className="h-3 w-32 rounded bg-slate-200 dark:bg-[#434c5e] animate-pulse" />
                </div>
                <div className="p-4 bg-slate-50 dark:bg-[#2e3440] rounded-lg border border-slate-200 dark:border-[#4c566a] space-y-2.5">
                  <div className="h-3 w-full rounded bg-slate-200 dark:bg-[#434c5e] animate-pulse" />
                  <div className="h-3 w-5/6 rounded bg-slate-200 dark:bg-[#434c5e] animate-pulse" />
                  <div className="h-3 w-2/3 rounded bg-slate-200 dark:bg-[#434c5e] animate-pulse" />
                </div>
              </div>
            )}

            {/* Output Section */}
            {translatedText && (
              <div className="bg-white dark:bg-[#3b4252] rounded-xl shadow-sm border border-slate-200 dark:border-[#4c566a] p-6 animate-fadeIn">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-slate-700 dark:text-[#eceff4] flex items-center gap-2">
                    <svg className="w-4 h-4 text-green-500 dark:text-[#a3be8c]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Translation Result
                  </h2>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(translatedText);
                      showToast('Copied to clipboard!');
                    }}
                    className="px-3 py-1.5 bg-slate-100 dark:bg-[#434c5e] hover:bg-slate-200 dark:hover:bg-[#4c566a] text-slate-700 dark:text-[#eceff4] text-xs rounded-lg transition-colors flex items-center gap-1.5"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    Copy
                  </button>
                </div>
                <div className="p-4 bg-slate-50 dark:bg-[#2e3440] rounded-lg border border-slate-200 dark:border-[#4c566a]">
                  <p className="text-slate-800 dark:text-[#eceff4] leading-relaxed whitespace-pre-wrap">{translatedText}</p>
                </div>
                {missingWords !== null && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                    {missingWords.length > 0 ? (
                      <>
                        <span className="text-slate-500 dark:text-[#81a1c1]">Words you may not know:</span>
                        {missingWords.map(({ word, state }) => (
                          <button
                            type="button"
                            key={word}
                            onClick={() => openDossier(word, 'ja')}
                            title={`${LEX_STATE_META[state].label} - word details`}
                            aria-label={`${word}: ${LEX_STATE_META[state].label}. Word details`}
                            className={`inline-flex items-center px-2 py-0.5 rounded-md font-medium transition-colors hover:ring-1 hover:ring-indigo-300 dark:hover:ring-[#88c0d0] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${LEX_STATE_META[state].chip}`}
                          >
                            {word}
                          </button>
                        ))}
                      </>
                    ) : (
                      <span className="text-slate-500 dark:text-[#81a1c1] italic">You knew every word here 🎉</span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Advanced GPT Translation (if logged in) */}
            {/* {loggedIn && inputText.trim() && (
              <div className="bg-gradient-to-br from-indigo-50 to-purple-50 dark:from-[#5e81ac]/20 dark:to-[#b48ead]/20 rounded-xl shadow-sm border border-indigo-200 dark:border-[#5e81ac] p-6">
                <h3 className="text-sm font-semibold text-indigo-900 dark:text-[#88c0d0] mb-4 flex items-center gap-2">
                  <svg className="w-4 h-4 text-indigo-600 dark:text-[#5e81ac]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  Advanced AI Translation
                </h3>
                <UnifiedGptComponent
                  japaneseText={inputText}
                  url={gptTranslateUrl}
                  task="translate"
                />
              </div>
            )} */}
          </div>
        </div>
      </div>

      {/* Toast message */}
      {toastMessage && (
        <div className="fixed inset-x-0 bottom-8 flex justify-center pointer-events-none z-50 animate-slideUp">
          <div className="bg-slate-900 dark:bg-[#3b4252] bg-opacity-95 backdrop-blur-sm text-white text-sm font-medium px-5 py-3 rounded-full shadow-lg max-w-sm text-center border border-slate-700 dark:border-[#4c566a]">
            {toastMessage}
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-fadeIn {
          animation: fadeIn 0.3s ease-out;
        }
        .animate-slideUp {
          animation: slideUp 0.3s ease-out;
        }
      `}</style>
    </div>
  );
};

export default TranslatePage;


















