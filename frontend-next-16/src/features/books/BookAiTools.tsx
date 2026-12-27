"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ChatBubbleBottomCenterTextIcon,
  SparklesIcon,
  LanguageIcon,
  ListBulletIcon,
  SignalIcon,
  ArrowPathIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";
import { useUser } from "@/lib/localUser";

import * as parserCfg from "@/features/parser/config";
import { makeAuthedRequest } from "@/features/parser/auth";

/**
 * Per-page AI analysis for the light-novel reader. Unlike the parser ToolBar,
 * results are cached by the host (IndexedDB, per page + tool) so a page is
 * only ever paid for once, and selected tools can auto-run on page turn.
 */

export interface BookAiToolDef {
  id: string;
  label: string;
  url: string;
  icon: React.ReactNode;
}

const ICON = "h-4 w-4";

export const BOOK_AI_TOOLS: BookAiToolDef[] = [
  { id: "idioms", label: "Idioms & Phrases", url: parserCfg.gptIdiomsUrl, icon: <ChatBubbleBottomCenterTextIcon className={ICON} /> },
  { id: "key-phrases", label: "Key Phrases", url: parserCfg.gptKeyPhrasesUrl, icon: <SparklesIcon className={ICON} /> },
  { id: "vocab-list", label: "Vocab List", url: parserCfg.gptVocabularyListUrl, icon: <ListBulletIcon className={ICON} /> },
  { id: "translate", label: "Translation", url: parserCfg.gptTranslateUrl, icon: <LanguageIcon className={ICON} /> },
  { id: "difficulty", label: "Difficulty", url: parserCfg.gptDifficultyLevelUrl, icon: <SignalIcon className={ICON} /> },
];

/** Tools the auto-run toggle fires on page turn (kept to the customer-critical two). */
export const AUTO_TOOL_IDS = ["idioms", "vocab-list"];

interface Props {
  text: string;
  pageIndex: number;
  /** Cached results for THIS page: toolId -> markdown. */
  cache: Record<string, string>;
  onCache: (pageIndex: number, toolId: string, content: string) => void;
  /** Auto-run the AUTO_TOOL_IDS on mount/page-change when uncached. */
  autoRun: boolean;
}

export default function BookAiTools({ text, pageIndex, cache, onCache, autoRun }: Props) {
  useUser();
  const [openTool, setOpenTool] = useState<string | null>(null);
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Guards stale async writes after a page turn.
  const pageRef = useRef(pageIndex);
  pageRef.current = pageIndex;

  const runTool = useCallback(
    async (tool: BookAiToolDef, forceRefresh = false) => {
      if (!text || text.length < 2) return;
      const forPage = pageIndex;
      setLoading((l) => ({ ...l, [tool.id]: true }));
      setErrors((e) => ({ ...e, [tool.id]: "" }));
      try {
        const data = await makeAuthedRequest("POST", tool.url, {
          userPrompt: text,
          forceRefresh,
        });
        const content = data?.choices?.[0]?.message?.content ?? "";
        if (content) onCache(forPage, tool.id, content);
      } catch (err) {
        const msg = (err as Error)?.message || "Analysis failed";
        if (pageRef.current === forPage) setErrors((e) => ({ ...e, [tool.id]: msg }));
      } finally {
        if (pageRef.current === forPage) setLoading((l) => ({ ...l, [tool.id]: false }));
      }
    },
    [text, pageIndex, onCache]
  );

  // Auto-run: fire the customer-critical tools shortly after landing on an
  // un-analyzed page. The delay keeps rapid page-flipping from burning quota;
  // runs are sequential to stay under the API rate limits.
  useEffect(() => {
    if (!autoRun || !text || text.length < 20) return;
    const missing = BOOK_AI_TOOLS.filter(
      (t) => AUTO_TOOL_IDS.includes(t.id) && !cache[t.id]
    );
    if (!missing.length) return;
    const forPage = pageIndex;
    let cancelled = false;
    const timer = setTimeout(async () => {
      for (const tool of missing) {
        if (cancelled || pageRef.current !== forPage) return;
        await runTool(tool);
      }
    }, 900);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, pageIndex, text]);

  const active = openTool ? BOOK_AI_TOOLS.find((t) => t.id === openTool) : null;

  return (
    <div className="mt-4">
      <div className="flex items-center gap-2 mb-2 px-1">
        <SparklesIcon className="h-4 w-4 text-[#5e81ac] dark:text-[#88c0d0]" />
        <span className="text-xs font-medium text-gray-500 dark:text-[#81a1c1]">
          AI analysis · this page
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {BOOK_AI_TOOLS.map((tool) => {
          const cached = Boolean(cache[tool.id]);
          const isOpen = openTool === tool.id;
          return (
            <button
              key={tool.id}
              onClick={() => setOpenTool(isOpen ? null : tool.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                isOpen
                  ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                  : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
              }`}
            >
              {tool.icon}
              {tool.label}
              {loading[tool.id] ? (
                <ArrowPathIcon className="h-3.5 w-3.5 animate-spin text-blue-500 dark:text-[#88c0d0]" />
              ) : cached ? (
                <CheckCircleIcon className="h-3.5 w-3.5 text-green-500 dark:text-[#a3be8c]" aria-label="Analyzed" />
              ) : null}
            </button>
          );
        })}
      </div>

      {active && (
        <div className="mt-3 rounded-md p-4 bg-gray-50 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a]">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] flex items-center gap-1.5">
              {active.icon} {active.label}
            </span>
            <div className="flex items-center gap-2">
              {cache[active.id] && (
                <button
                  onClick={() => runTool(active, true)}
                  disabled={Boolean(loading[active.id])}
                  className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                >
                  <ArrowPathIcon className={`h-3.5 w-3.5 ${loading[active.id] ? "animate-spin" : ""}`} />
                  Regenerate
                </button>
              )}
              {!cache[active.id] && !loading[active.id] && (
                <button
                  onClick={() => runTool(active)}
                  className={`inline-flex items-center px-3 py-1 text-xs font-medium rounded shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]`}
                >
                  Analyze
                </button>
              )}
            </div>
          </div>
          {loading[active.id] && !cache[active.id] && (
            <p className="text-sm text-blue-500 dark:text-[#88c0d0]">Analyzing…</p>
          )}
          {errors[active.id] && (
            <p className="text-sm text-red-600 dark:text-[#bf616a]">{errors[active.id]}</p>
          )}
          {cache[active.id] && (
            <div className="prose prose-sm dark:prose-invert max-w-none text-gray-700 dark:text-[#d8dee9]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{cache[active.id]}</ReactMarkdown>
            </div>
          )}
          {!cache[active.id] && !loading[active.id] && !errors[active.id] && (
            <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
              Run the analysis to see results for this page - they are saved and never re-billed.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
