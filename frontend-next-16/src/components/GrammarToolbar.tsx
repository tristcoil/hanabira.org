"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { StudyLang } from "@/lib/studyLang";
import { readLocalLearnedGrammar, setLocalLearnedGrammar } from "@/features/knowledge/grammarStatus";
import GrammarReviewControl, { type GrammarReviewTarget } from "@/components/knowledge/GrammarReviewControl";
const KANJI = /[一-龯㐀-䶿]/;
// Don't add furigana inside these (code blocks, existing ruby, buttons, etc.).
const SKIP_TAGS = new Set(["CODE", "PRE", "RUBY", "RT", "RP", "SCRIPT", "STYLE", "BUTTON"]);

async function fetchFurigana(text: string): Promise<string> {
  try {
    const res = await fetch("/d-api/v1/convert/furigana", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) return "";
    const data = await res.json();
    return typeof data.furigana === "string" ? data.furigana : "";
  } catch {
    return "";
  }
}

/** The guest store is keyed by title; a page slug decodes to its title. */
function titleOfSlug(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

export default function GrammarToolbar({
  contentId,
  slug,
  furigana = true,
  lang = "ja",
  target,
}: {
  contentId: string;
  slug: string;
  // Furigana toggle; false shows just the "Mark as learned" control.
  furigana?: boolean;
  /** The point's study language (the review control's deck). */
  lang?: StudyLang;
  /** The point's deck identity. With it, signed-in learners get the add-only
   *  review control (and guests its device-local toggle) instead of the
   *  device-only "Mark as learned". */
  target?: GrammarReviewTarget;
}) {
  const [showFurigana, setShowFurigana] = useState(false);
  const [loading, setLoading] = useState(false);
  const [learned, setLearned] = useState(false);
  const cache = useRef<Record<string, string>>({});
  const applied = useRef<{ span: HTMLElement; text: string }[]>([]);

  const learnedTitle = target?.title ?? titleOfSlug(slug);
  useEffect(() => {
    // the one title-keyed guest store (older slug-keyed marks fold in once)
    setLearned(readLocalLearnedGrammar().has(learnedTitle));
  }, [learnedTitle]);

  const collectNodes = (container: HTMLElement): Text[] => {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const v = node.nodeValue;
        if (!v || !KANJI.test(v)) return NodeFilter.FILTER_REJECT;
        let p: HTMLElement | null = node.parentElement;
        while (p && p !== container) {
          if (
            SKIP_TAGS.has(p.tagName) ||
            p.dataset?.furi === "1" ||
            p.dataset?.nofuri === "1"
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          p = p.parentElement;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    return nodes;
  };

  const enableFurigana = useCallback(async () => {
    const container = document.getElementById(contentId);
    if (!container) return;
    setLoading(true);
    try {
      const nodes = collectNodes(container);
      const texts = [...new Set(nodes.map((n) => (n.nodeValue || "").trim()).filter(Boolean))];
      const toFetch = texts.filter((t) => cache.current[t] === undefined);
      const limit = 6;
      for (let i = 0; i < toFetch.length; i += limit) {
        const batch = toFetch.slice(i, i + limit);
        const res = await Promise.all(batch.map((t) => fetchFurigana(t)));
        batch.forEach((t, idx) => {
          cache.current[t] = res[idx];
        });
      }
      for (const node of nodes) {
        const original = node.nodeValue || "";
        const ruby = cache.current[original.trim()];
        if (!ruby) continue;
        const span = document.createElement("span");
        span.dataset.furi = "1";
        span.innerHTML = ruby;
        node.parentNode?.replaceChild(span, node);
        applied.current.push({ span, text: original });
      }
      setShowFurigana(true);
    } finally {
      setLoading(false);
    }
  }, [contentId]);

  const disableFurigana = useCallback(() => {
    for (const { span, text } of applied.current) {
      span.parentNode?.replaceChild(document.createTextNode(text), span);
    }
    applied.current = [];
    setShowFurigana(false);
  }, []);

  const toggleFurigana = () => (showFurigana ? disableFurigana() : enableFurigana());

  const toggleLearned = () => {
    setLearned(setLocalLearnedGrammar(learnedTitle, !learned).has(learnedTitle));
  };

  return (
    <div className="flex flex-wrap gap-2 mt-4">
      {furigana && (
        <button
          type="button"
          onClick={toggleFurigana}
          disabled={loading}
          aria-pressed={showFurigana ? "true" : "false"}
          className="inline-flex items-center gap-1 text-sm px-3 py-1.5 rounded-md border border-gray-300 dark:border-nord3 bg-white dark:bg-nord2 text-gray-700 dark:text-nord6 hover:bg-gray-50 dark:hover:bg-nord3 transition-colors disabled:opacity-60"
        >
          <span aria-hidden>あ</span>
          {loading ? "Loading…" : showFurigana ? "Hide furigana" : "Show furigana"}
        </button>
      )}
      {target ? (
        <GrammarReviewControl target={target} lang={lang} />
      ) : (
      <button
        type="button"
        onClick={toggleLearned}
        aria-pressed={learned ? "true" : "false"}
        className={`inline-flex items-center gap-1 text-sm px-3 py-1.5 rounded-md border transition-colors ${
          learned
            ? "border-green-400 bg-green-50 text-green-700 dark:bg-[#a3be8c]/20 dark:border-[#a3be8c] dark:text-[#a3be8c]"
            : "border-gray-300 dark:border-nord3 bg-white dark:bg-nord2 text-gray-700 dark:text-nord6 hover:bg-gray-50 dark:hover:bg-nord3"
        }`}
      >
        <span aria-hidden>{learned ? "✓" : "＋"}</span>
        {learned ? "Learned" : "Mark as learned"}
      </button>
      )}
    </div>
  );
}
