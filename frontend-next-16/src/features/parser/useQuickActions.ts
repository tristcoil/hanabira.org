"use client";

import { useCallback, useEffect, useState } from "react";
import { makeAuthedRequest } from "@/features/parser/auth";
import * as cfg from "@/features/parser/config";
import { useToast } from "@/components/ui/ToastProvider";

/* ────────────────────────────────────────────────────────────
 * useQuickActions
 * ───────────────
 * Encapsulates the "quick translate / grammar / LLM-grammar"
 * feature that lived inline in YouTubeComponent (~140 lines).
 *
 * Responsibilities:
 *  • Quick translate via gptTranslateUrl
 *  (Line grammar lives in LineGrammar - always visible, no button.)
 *  • Quick LLM grammar via gptGrammarUrl
 *  • Auto-clear when the active subtitle changes
 * ──────────────────────────────────────────────────────────── */

export interface QuickGrammarPoint {
  title: string;
  short_explanation: string;
  jlpt_level?: string;
  level?: string;
  /** Chip text and the lesson slug */
  label?: string;
  en?: string;
  slug?: string;
}

interface UseQuickActionsParams {
  /** Current subtitle text */
  currentSubtitleText: string;
  /** Setter to pause the video while explaining */
  setIsPlaying: (v: boolean | ((prev: boolean) => boolean)) => void;
}

export function useQuickActions({
  currentSubtitleText,
  setIsPlaying,
}: UseQuickActionsParams) {
  const { showToast } = useToast();

  // A failed Explain / Translate is reported to the learner, not just logged.
  const reportFailure = useCallback((_error: unknown, what: "explain" | "translate") => {
    showToast({
      type: "error",
      message: what === "explain" ? "Couldn't explain this line" : "Couldn't translate this line",
      description: "The AI service didn't answer - try again in a moment.",
      duration: 10000,
    });
  }, [showToast]);

  /* ── state ─────────────────────────────────────────────── */
  const [quickTranslation, setQuickTranslation] = useState<string | null>(null);
  const [isQuickTranslating, setIsQuickTranslating] = useState(false);

  const [quickLlmGrammar, setQuickLlmGrammar] = useState<string | null>(null);
  const [isLoadingQuickLlmGrammar, setIsLoadingQuickLlmGrammar] = useState(false);

  const [lastQuickActionText, setLastQuickActionText] = useState<string | null>(null);

  /* ── auto-clear on subtitle change ─────────────────────── */
  useEffect(() => {
    if (currentSubtitleText !== lastQuickActionText) {
      setQuickTranslation(null);
      setQuickLlmGrammar(null);
    }
  }, [currentSubtitleText, lastQuickActionText]);

  /* ── handleQuickTranslate ──────────────────────────────── */
  const handleQuickTranslate = useCallback(async () => {
    if (!currentSubtitleText || isQuickTranslating) return;
    setIsPlaying(false);

    if (quickTranslation && currentSubtitleText === lastQuickActionText) {
      setQuickTranslation(null);
      return;
    }

    setIsQuickTranslating(true);
    try {
      const data = await makeAuthedRequest("POST", cfg.gptTranslateUrl, {
        userPrompt: currentSubtitleText,
      });
      const translated = data?.choices?.[0]?.message?.content || data?.text;
      if (translated) {
        setQuickTranslation(translated);
        setLastQuickActionText(currentSubtitleText);
      } else {
        reportFailure(null, "translate");
      }
    } catch (error) {
      console.error("Quick translation error:", error);
      reportFailure(error, "translate");
    } finally {
      setIsQuickTranslating(false);
    }
  }, [currentSubtitleText, isQuickTranslating, quickTranslation, lastQuickActionText, setIsPlaying, reportFailure]);

  /* ── handleQuickLlmGrammar ─────────────────────────────── */
  const handleQuickLlmGrammar = useCallback(async () => {
    if (!currentSubtitleText || isLoadingQuickLlmGrammar) return;
    setIsPlaying(false);

    if (quickLlmGrammar && currentSubtitleText === lastQuickActionText) {
      setQuickLlmGrammar(null);
      return;
    }

    setIsLoadingQuickLlmGrammar(true);
    try {
      const data = await makeAuthedRequest("POST", cfg.gptGrammarUrl, {
        userPrompt: currentSubtitleText,
      });
      const explanation = data?.choices?.[0]?.message?.content || data?.text;
      if (explanation) {
        setQuickLlmGrammar(explanation);
        setLastQuickActionText(currentSubtitleText);
      } else {
        reportFailure(null, "explain");
      }
    } catch (error) {
      console.error("Quick LLM grammar error:", error);
      reportFailure(error, "explain");
    } finally {
      setIsLoadingQuickLlmGrammar(false);
    }
  }, [currentSubtitleText, isLoadingQuickLlmGrammar, quickLlmGrammar, lastQuickActionText, setIsPlaying, reportFailure]);

  /* ── resetQuickActions (called on video URL change) ────── */
  const resetQuickActions = useCallback(() => {
    setQuickTranslation(null);
    setQuickLlmGrammar(null);
    setLastQuickActionText(null);
  }, []);

  /* ── public API ────────────────────────────────────────── */
  return {
    quickTranslation,
    isQuickTranslating,
    quickLlmGrammar,
    setQuickLlmGrammar,
    isLoadingQuickLlmGrammar,
    handleQuickTranslate,
    handleQuickLlmGrammar,
    resetQuickActions,
  };
}
