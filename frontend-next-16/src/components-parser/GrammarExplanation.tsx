"use client";

import React, { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { useParserStore } from "@/features/parser/store";
import * as parserCfg from "@/features/parser/config";


// ------------------------ GPT calling ------------------------------ //

interface DisplayWordProps {
  word?: string | null;
  sentence?: { original: string }[] | null;
  url?: string;
}

const GrammarExplanation: React.FC<DisplayWordProps> = ({
  word,
  sentence,
  url,
}) => {
  // Store/config fallbacks
  const storeDetails = useParserStore(s => s.clickedWordDetails);
  const storeSentence = useParserStore(s => s.clickedWordSentence);
  const effectiveWord = word ?? storeDetails?.original ?? null;
  const effectiveSentence = sentence ?? storeSentence ?? null;
  const effectiveUrl = url ?? parserCfg.gptGrammarUrl;
  const [markdown, setMarkdown] = useState("");
  const [modelInfo, setModelInfo] = useState("");
  const [tokenInfo, setTokenInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { user } = useUser();
  const [tokens, setTokens] = useState<{ idToken: string; accessToken: string }>({ idToken: '', accessToken: '' });

  const getTextFromSentence = (sentence: { original: string }[] | null) => {
    if (!sentence) return "";
    return sentence.map((word) => word.original).join(" ");
  };

  const handleGenerateMarkdown = async () => {
  const japaneseText = getTextFromSentence(effectiveSentence);
    setLoading(true);
    setError("");


    if (!tokens.idToken) {
      setError("Authentication token not available. Please try again.");
      setLoading(false);
      return;
    }

    try {
      const data = await makeAuthenticatedRequest(
        'POST',
        effectiveUrl,
        tokens.idToken,
        { userPrompt: japaneseText }
      );

      const content = data.choices[0].message.content;
      const model = data.model;
      const usage = data.usage;

      setMarkdown(content);
      setModelInfo(`Model: ${model}`);
      setTokenInfo(
        `Total tokens: ${usage.total_tokens}, Prompt tokens: ${usage.prompt_tokens}, Completion tokens: ${usage.completion_tokens}`
      );
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("An unknown error occurred");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Clear markdown when new sentence props are received
    // setMarkdown("xxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx  xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx  xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx x xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx  xxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx  xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx  xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx x xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx xxx xxxx xxxxxxx xxx xxx xxx xxx xxx xxx xxx llllllllllllllllll ");
    setMarkdown("");
  }, [effectiveSentence]);

  // Fetch tokens when user is available
  useEffect(() => {
    getTokens(setTokens);
  }, [user]);



return (
  <div className="max-w-3xl mx-auto p-6 bg-transparent dark:bg-transparent rounded-lg overflow-y-auto max-h-[700px]">
    {/* Clicked Word */}
    <div className="mb-4">
      <p className="text-lg font-bold text-gray-800 dark:text-nord5">
        Clicked Word:{" "}
        <span className="text-blue-500 dark:text-[#88c0d0]">
          {effectiveWord || "None"}
        </span>
      </p>
    </div>

    {/* Word Sentence */}
    <div className="mb-6">
  <h3 className="text-lg font-medium text-gray-800 dark:text-nord5">Sentence:</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        {effectiveSentence && effectiveSentence.length > 0 ? (
          effectiveSentence.map((item, index) => (
            <span
              key={index}
              className="bg-gray-50 dark:bg-transparent border border-gray-200 dark:border-nord3 rounded-md px-3 py-1 text-gray-600 dark:text-nord4"
            >
              {item.original}
            </span>
          ))
        ) : (
          <span className="text-gray-500 dark:text-nord4">
            Click a word to see its sentence.
          </span>
        )}
      </div>
    </div>

    {/* Markdown Section */}
    {markdown && (
      <div className="mb-6 p-4 bg-white dark:bg-nord0 border border-gray-200 dark:border-nord2 rounded-lg shadow-sm">
        <h2 className="text-xl font-semibold text-gray-800 dark:text-nord4 mb-4">
          Grammar Explanation
        </h2>
        <div
          className="prose max-w-none dark:prose-invert
                     prose-headings:text-gray-900 dark:prose-headings:text-nord4
                     prose-p:text-gray-700 dark:prose-p:text-nord4
                     prose-strong:text-gray-900 dark:prose-strong:text-nord4
                     prose-a:text-[#5e81ac] dark:prose-a:text-[#88c0d0] hover:prose-a:text-[#81a1c1] dark:hover:prose-a:text-[#8fbcbb]
                     prose-code:text-pink-700 dark:prose-code:text-pink-300 prose-code:bg-gray-100 dark:prose-code:bg-nord0/50
                     prose-pre:bg-gray-900 dark:prose-pre:bg-nord0 prose-pre:text-gray-100 dark:prose-pre:text-nord6
                     prose-blockquote:text-gray-700 dark:prose-blockquote:text-nord4 prose-blockquote:border-l-gray-300 dark:prose-blockquote:border-l-nord3"
        >
          <ReactMarkdown>{markdown}</ReactMarkdown>
        </div>
        <div className="mt-4 text-sm text-gray-600 dark:text-nord4 space-y-1">
          <p>{modelInfo}</p>
          <p>{tokenInfo}</p>
        </div>
      </div>
    )}

    {/* Error Message */}
    {error && <p className="mb-4 text-red-500 dark:text-red-400">{error}</p>}

    {/* Action Button */}
    {effectiveWord && (
      <button
        onClick={handleGenerateMarkdown}
        className="w-full md:w-auto bg-[#5e81ac] dark:bg-[#5e81ac]/80 hover:bg-[#81a1c1] dark:hover:bg-[#5e81ac] text-white text-sm font-medium py-2 px-6 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-[#88c0d0]/40 dark:focus:ring-[#88c0d0]/40"
      >
        {loading ? "Generating..." : "Generate Explanation with GPT"}
      </button>
    )}
  </div>
);

};





















export default GrammarExplanation;
