"use client";

// Everything the reading card knows about one bubble: its furigana (smart -
// readings only over kanji the reader does not know), its words, the grammar
// and dialect in it, and - on request - a translation and a grammar
// explanation. Results are cached per line, so stepping back to a bubble is
// instant and costs nothing.

import { useCallback, useEffect, useState } from "react";
import { makeAuthenticatedRequest } from "@/utils/api";
import { getLexemeStates } from "@/features/knowledge/lexemeStates";
import { useKnownKanji } from "@/features/coverage/useKnownKanji";
import { kanjiJlptLevel } from "@/data/kanjiJlptLevels";
import { filterRubyHtml } from "@/utils/readingSegmentation";
import { detectDialect, fetchGrammarHints, type GrammarHint } from "../grammarHints";
import { isChipWorthy, segmentText } from "../segmentation";
import type { SegToken } from "../types";
import { useReader } from "./store";

const furiganaCache = new Map<string, Promise<string>>();
const translationCache = new Map<string, string>();
const explanationCache = new Map<string, string>();

function fetchFuriganaHtml(text: string): Promise<string> {
  const hit = furiganaCache.get(text);
  if (hit) return hit;
  const request = fetch("/d-api/v1/convert/furigana", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  })
    .then((r) => r.ok ? r.json() : null)
    .then((d) => typeof d?.furigana === "string" ? d.furigana : "")
    .catch(() => {
      furiganaCache.delete(text);
      return "";
    });
  furiganaCache.set(text, request);
  return request;
}

export interface BubbleAnalysis {
  furigana: string;
  furiganaLoading: boolean;
  tokens: SegToken[];
  segLoading: boolean;
  segError: string;
  grammar: GrammarHint[];
  dialect: GrammarHint[];
  translation: string;
  translating: boolean;
  explanation: string;
  explaining: boolean;
  translate: () => void;
  explain: () => void;
  resegment: () => void;
}

async function askLlm(endpoint: string, text: string, idToken: string): Promise<string> {
  const data = (await makeAuthenticatedRequest("POST", endpoint, idToken, { userPrompt: text })) as {
    choices?: { message?: { content?: string } }[];
  };
  return data?.choices?.[0]?.message?.content ?? "";
}

export function useBubbleAnalysis(text: string | null): BubbleAnalysis {
  const idToken = useReader((s) => s.auth.idToken);
  const furiganaSetting = useReader((s) => s.settings.furigana);
  const knownKanji = useKnownKanji();

  const [rawFurigana, setRawFurigana] = useState("");
  const [furiganaLoading, setFuriganaLoading] = useState(false);
  const [tokens, setTokens] = useState<SegToken[]>([]);
  const [segLoading, setSegLoading] = useState(false);
  const [segError, setSegError] = useState("");
  const [grammar, setGrammar] = useState<GrammarHint[]>([]);
  const [translation, setTranslation] = useState("");
  const [translating, setTranslating] = useState(false);
  const [explanation, setExplanation] = useState("");
  const [explaining, setExplaining] = useState(false);
  const [segRun, setSegRun] = useState(0);

  const line = (text ?? "").trim();

  useEffect(() => {
    setTranslation(translationCache.get(line) ?? "");
    setExplanation(explanationCache.get(line) ?? "");
    setTranslating(false);
    setExplaining(false);
    if (!line) {
      setRawFurigana("");
      setGrammar([]);
      return;
    }
    let cancelled = false;
    setFuriganaLoading(true);
    void fetchFuriganaHtml(line).then((html) => {
      if (cancelled) return;
      setRawFurigana(html);
      setFuriganaLoading(false);
    });
    setGrammar([]);
    void fetchGrammarHints(line).then((hints) => {
      if (!cancelled) setGrammar(hints);
    });
    return () => {
      cancelled = true;
    };
  }, [line]);

  useEffect(() => {
    if (!line) {
      setTokens([]);
      return;
    }
    let cancelled = false;
    setSegLoading(true);
    setSegError("");
    setTokens([]);
    segmentText(line)
      .then((all) => {
        if (cancelled) return;
        const chips = all.filter(isChipWorthy);
        setTokens(chips);
        if (!chips.length) setSegError("No words found in this bubble");
        if (idToken && chips.length) {
          const forms = Array.from(new Set(chips.map((t) => t.dictionary || t.text)));
          getLexemeStates(forms, idToken)
            .then((states) => {
              if (!cancelled) useReader.getState().set({ lexStates: { ...useReader.getState().lexStates, ...states } });
            })
            .catch(() => {});
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setSegError(err.message || "The word splitter did not answer");
      })
      .finally(() => {
        if (!cancelled) setSegLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [line, segRun, idToken]);

  const translate = useCallback(() => {
    if (!line || translating) return;
    if (!idToken) return;
    setTranslating(true);
    askLlm("/llm-api/v1/translate-to-english", line, idToken)
      .then((content) => {
        translationCache.set(line, content);
        setTranslation(content);
      })
      .catch(() => setTranslation(""))
      .finally(() => setTranslating(false));
  }, [line, translating, idToken]);

  const explain = useCallback(() => {
    if (!line || explaining) return;
    if (!idToken) return;
    setExplaining(true);
    askLlm("/llm-api/v1/grammar", line, idToken)
      .then((content) => {
        explanationCache.set(line, content);
        setExplanation(content);
      })
      .catch(() => setExplanation(""))
      .finally(() => setExplaining(false));
  }, [line, explaining, idToken]);

  const resegment = useCallback(() => setSegRun((n) => n + 1), []);

  // Smart furigana: readings only where the reader needs them - over kanji they
  // do not know (signed in), or above the level they told us (visitor).
  let furigana = rawFurigana;
  if (rawFurigana) {
    if (furiganaSetting === "off") {
      furigana = filterRubyHtml(rawFurigana, "none", 5, kanjiJlptLevel);
    } else if (furiganaSetting === "smart") {
      if (knownKanji?.known.size) {
        furigana = filterRubyHtml(rawFurigana, "known", 5, kanjiJlptLevel, knownKanji.known);
      }
    }
  }

  return {
    furigana,
    furiganaLoading,
    tokens,
    segLoading,
    segError,
    grammar,
    dialect: line ? detectDialect(line) : [],
    translation,
    translating,
    explanation,
    explaining,
    translate,
    explain,
    resegment,
  };
}
