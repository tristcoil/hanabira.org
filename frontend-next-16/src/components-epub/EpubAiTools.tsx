"use client";

import {
  BookOpenIcon,
  LanguageIcon,
  ChartBarIcon,
  Bars3BottomLeftIcon,
  SparklesIcon,
  FaceSmileIcon,
  ChatBubbleBottomCenterTextIcon,
  SignalIcon,
  ListBulletIcon,
  QuestionMarkCircleIcon,
  GlobeAltIcon,
  MicrophoneIcon,
  DocumentTextIcon,
  DocumentDuplicateIcon,
} from "@heroicons/react/24/outline";

import * as parserCfg from "@/features/parser/config";
import ToolBar from "@/components-parser/ToolBar";
import UnifiedGptComponent from "@/components-parser/UnifiedGptComponent";
import FuriganaConverterV2 from "@/components-parser/FuriganaConverterV2";
import KuroShiroPropsConverter from "@/components-parser/KuroShiroPropsConverter";

/**
 * AI analysis tools for the EPUB reader, scoped to the text of the *current
 * page/chapter only* - never the whole book (that would blow past the LLM
 * context window and cost). Mirrors the immersion (text-parser) tool set.
 * The underlying components handle JWT auth for the llm-api endpoints.
 */
export default function EpubAiTools({ text }: { text: string }) {
  const t = text || "";
  const icon = "h-5 w-5";

  return (
    <div className="mt-4">
      <div className="flex items-center gap-2 mb-2 px-1">
        <SparklesIcon className="h-4 w-4 text-[#5e81ac] dark:text-[#88c0d0]" />
        <span className="text-xs font-medium text-gray-500 dark:text-[#81a1c1]">
          AI analysis · this page
        </span>
      </div>
      <ToolBar
        tools={[
          {
            id: "furigana",
            label: "Furigana",
            icon: <BookOpenIcon className={icon} />,
            component: <FuriganaConverterV2 japaneseSubtitle={t} />,
          },
          {
            id: "translate",
            label: "Translation",
            icon: <LanguageIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptTranslateUrl} task="translate" />,
          },
          {
            id: "summary",
            label: "Summary (JA)",
            icon: <ChartBarIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptSummaryUrl} task="summarize" />,
          },
          {
            id: "summary-en",
            label: "Summary (EN)",
            icon: <Bars3BottomLeftIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptSummaryInEnglishUrl} task="summarize" />,
          },
          {
            id: "key-phrases",
            label: "Key Phrases",
            icon: <SparklesIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptKeyPhrasesUrl} task="analyzeKeyPhrases" />,
          },
          {
            id: "sentiment",
            label: "Sentiment",
            icon: <FaceSmileIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptSentimentUrl} task="analyzeSentiment" />,
          },
          {
            id: "idioms",
            label: "Idioms",
            icon: <ChatBubbleBottomCenterTextIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptIdiomsUrl} task="analyzeIdioms" />,
          },
          {
            id: "difficulty",
            label: "Difficulty",
            icon: <SignalIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptDifficultyLevelUrl} task="analyzeDifficulty" />,
          },
          {
            id: "vocab-list",
            label: "Vocab List",
            icon: <ListBulletIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptVocabularyListUrl} task="analyzeVocabulary" />,
          },
          {
            id: "comprehension",
            label: "Comprehension",
            icon: <QuestionMarkCircleIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptComprehensionQuestionsUrl} task="analyzeComprehension" />,
          },
          {
            id: "cultural-notes",
            label: "Culture",
            icon: <GlobeAltIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptCulturalNotesUrl} task="analyzeCulturalNotes" />,
          },
          {
            id: "speaking-style",
            label: "Style",
            icon: <MicrophoneIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptSpeakingStyleUrl} task="analyzeSpeakingStyle" />,
          },
          {
            id: "kuroshiro",
            label: "Kuroshiro",
            icon: <DocumentTextIcon className={icon} />,
            component: <KuroShiroPropsConverter text={t} url={parserCfg.convertAllUrl} />,
          },
          {
            id: "sidebyside",
            label: "Side by Side",
            icon: <DocumentDuplicateIcon className={icon} />,
            component: <UnifiedGptComponent japaneseText={t} url={parserCfg.gptTranslateSbSUrl} task="translate" />,
          },
        ]}
      />
    </div>
  );
}
