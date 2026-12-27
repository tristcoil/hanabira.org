"use client";

import React, { useState } from "react";
import {
  ChartBarIcon,
  Bars3BottomLeftIcon,
  SparklesIcon,
  ChatBubbleBottomCenterTextIcon,
  SignalIcon,
  ListBulletIcon,
  QuestionMarkCircleIcon,
  GlobeAltIcon,
  MicrophoneIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";
import UnifiedGptComponent from "@/components-parser/UnifiedGptComponent";
import * as parserCfg from "@/features/parser/config";
import type { StudyLang } from "@/lib/studyLang";

/* ────────────────────────────────────────────────────────────
 * GptToolsList
 * ────────────
 * Accordion list of the subtitle GPT tools. Single source of
 * truth for the tool set (was duplicated 4× as inline ToolBar
 * configs in page.tsx). Each tool mounts on first expand and
 * stays mounted so results survive collapsing.
 * ──────────────────────────────────────────────────────────── */

type GptTask = React.ComponentProps<typeof UnifiedGptComponent>["task"];

const TOOLS: { id: string; label: string; description: string; icon: React.ReactNode; url: string; task: GptTask }[] = [
  { id: "summary", label: "Summary (Native)", description: "Summarize in the target language", icon: <ChartBarIcon className="h-4 w-4" />, url: parserCfg.gptSummaryUrl, task: "summarize" },
  { id: "summary-en", label: "Summary (English)", description: "Summarize in English", icon: <Bars3BottomLeftIcon className="h-4 w-4" />, url: parserCfg.gptSummaryInEnglishUrl, task: "summarize" },
  { id: "key-phrases", label: "Key Phrases", description: "Notable phrases worth learning", icon: <SparklesIcon className="h-4 w-4" />, url: parserCfg.gptKeyPhrasesUrl, task: "analyzeKeyPhrases" },
  { id: "idioms", label: "Idioms", description: "Idiomatic expressions explained", icon: <ChatBubbleBottomCenterTextIcon className="h-4 w-4" />, url: parserCfg.gptIdiomsUrl, task: "analyzeIdioms" },
  { id: "difficulty", label: "Difficulty", description: "Level assessment of the video", icon: <SignalIcon className="h-4 w-4" />, url: parserCfg.gptDifficultyLevelUrl, task: "analyzeDifficulty" },
  { id: "vocab-list", label: "Vocab List", description: "Vocabulary extracted from subtitles", icon: <ListBulletIcon className="h-4 w-4" />, url: parserCfg.gptVocabularyListUrl, task: "analyzeVocabulary" },
  { id: "comprehension", label: "Comprehension", description: "Questions to test understanding", icon: <QuestionMarkCircleIcon className="h-4 w-4" />, url: parserCfg.gptComprehensionQuestionsUrl, task: "analyzeComprehension" },
  { id: "cultural-notes", label: "Culture", description: "Cultural context and references", icon: <GlobeAltIcon className="h-4 w-4" />, url: parserCfg.gptCulturalNotesUrl, task: "analyzeCulturalNotes" },
  { id: "speaking-style", label: "Speaking Style", description: "Register, politeness, and tone", icon: <MicrophoneIcon className="h-4 w-4" />, url: parserCfg.gptSpeakingStyleUrl, task: "analyzeSpeakingStyle" },
];

interface GptToolsListProps {
  /** Full subtitle plain text in the target language */
  text: string;
  /** That target language. */
  lang?: StudyLang;
}

const GptToolsList: React.FC<GptToolsListProps> = ({ text, lang }) => {
  const [openId, setOpenId] = useState<string | null>(null);
  const [mountedIds, setMountedIds] = useState<Set<string>>(new Set());

  if (!text) {
    return (
      <p className="text-sm text-gray-400 dark:text-nord4/60 italic text-center py-8">
        Load subtitles to use AI tools.
      </p>
    );
  }

  const toggle = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
    setMountedIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  };

  return (
    <div className="space-y-1.5">
      {TOOLS.map((tool) => {
        const isOpen = openId === tool.id;
        return (
          <div
            key={tool.id}
            className="rounded-lg border border-gray-200 dark:border-nord3 bg-white dark:bg-nord1 overflow-hidden"
          >
            <button
              type="button"
              onClick={() => toggle(tool.id)}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-nord2 transition-colors"
            >
              <span className={isOpen ? "text-[#5e81ac] dark:text-[#88c0d0]" : "text-gray-400 dark:text-nord4"}>
                {tool.icon}
              </span>
              <span className="flex-1 min-w-0">
                <span className={`block text-sm font-medium ${isOpen ? "text-[#5e81ac] dark:text-[#88c0d0]" : "text-gray-700 dark:text-nord6"}`}>
                  {tool.label}
                </span>
                <span className="block text-xs text-gray-400 dark:text-nord4/60 truncate">{tool.description}</span>
              </span>
              <ChevronDownIcon
                className={`w-4 h-4 text-gray-400 dark:text-nord4 transition-transform ${isOpen ? "rotate-180" : ""}`}
              />
            </button>
            {/* Mount on first expand, keep mounted so results persist */}
            {mountedIds.has(tool.id) && (
              <div className={`${isOpen ? "block" : "hidden"} px-3 pb-3 border-t border-gray-100 dark:border-nord3 pt-3`}>
                <UnifiedGptComponent japaneseText={text} url={tool.url} task={tool.task} lang={lang} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default GptToolsList;
