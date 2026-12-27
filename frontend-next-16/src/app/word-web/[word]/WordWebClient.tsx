"use client";

// Public, shareable word-map page: loads the pre-generated hierarchy through
// the anonymous cache-only endpoint and funnels visitors into /word-relations.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, BoltIcon, MapIcon } from "@heroicons/react/24/outline";
import VocabularyMap from "@/components-parser/VocabularyMap";
import {
  WORD_RELATION_TYPES,
  getRelationType,
  parseHierarchyResponse,
  type VocabNode,
} from "@/utils/wordRelations";

const LOAD_ORDER = ["verb conjugation", "synonyms", "word similarity"];

export default function WordWebClient({ word }: { word: string }) {
  const [tree, setTree] = useState<VocabNode | null>(null);
  const [typeId, setTypeId] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing">("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const id of LOAD_ORDER) {
        try {
          const promptType = getRelationType(id).endpoint.split("/").pop();
          const resp = await fetch("/llm-api/v1/public/library-map", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userPrompt: word, promptType }),
          });
          if (!resp.ok) continue;
          const parsed = parseHierarchyResponse(await resp.json());
          if (parsed.tree && !cancelled) {
            setTree(parsed.tree);
            setTypeId(id);
            setStatus("ready");
            return;
          }
        } catch {
          // try the next relation type
        }
      }
      if (!cancelled) setStatus("missing");
    })();
    return () => {
      cancelled = true;
    };
  }, [word]);

  const explorerHref = `/word-relations?word=${encodeURIComponent(word)}${
    typeId ? `&type=${encodeURIComponent(typeId)}` : ""
  }`;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap justify-between items-center gap-2">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
              {word}
              <span className="ml-3 text-base font-medium text-gray-500 dark:text-[#81a1c1]">
                {tree?.readings?.[0] && tree.readings[0] !== word ? `【${tree.readings[0]}】` : ""}
                {tree?.meaning ? ` ${tree.meaning}` : ""}
              </span>
            </h1>
            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5 flex items-center gap-1">
              <MapIcon className="w-3.5 h-3.5" />
              Japanese word map{typeId ? ` - ${getRelationType(typeId).label.toLowerCase()}` : ""}
            </p>
          </div>
          <Link
            href={explorerHref}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
          >
            Explore interactively
            <ArrowRightIcon className="w-4 h-4" />
          </Link>
        </div>
      </header>

      <main className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-4">
        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          {status === "loading" && (
            <div className="flex flex-col items-center justify-center py-24">
              <div className="animate-spin h-10 w-10 border-4 border-indigo-200 dark:border-[#4c566a] border-t-indigo-500 dark:border-t-[#88c0d0] rounded-full" />
              <p className="mt-3 text-xs font-medium text-gray-500 dark:text-[#81a1c1]">Loading word map…</p>
            </div>
          )}
          {status === "missing" && (
            <div className="py-24 text-center px-4">
              <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                「{word}」 doesn&apos;t have a pre-generated map yet.
              </p>
              <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">
                Open the explorer to generate one.
              </p>
              <Link
                href={explorerHref}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
              >
                Open Word Web explorer
              </Link>
            </div>
          )}
          {status === "ready" && tree && (
            <VocabularyMap data={tree} heightClass="h-[calc(100vh-220px)] min-h-[500px]" />
          )}
        </div>

        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-600 dark:text-[#d8dee9] flex items-center gap-1.5">
            <BoltIcon className="w-4 h-4 text-yellow-500 dark:text-[#ebcb8b]" />
            700+ essential verbs have instant maps like this - {WORD_RELATION_TYPES.length} relation types, audio,
            furigana and SRS flashcards on Hanabira.
          </p>
          <Link
            href="/word-relations"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
          >
            Start exploring free →
          </Link>
        </div>
      </main>
    </div>
  );
}
