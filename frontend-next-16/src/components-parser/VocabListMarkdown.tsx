"use client";
/**
 * The AI vocabulary list with the learner's state on every row: a quiet dot
 * (opens the word dossier), rows of words they already know muted, and a
 * "7 of 20 words known" caption that hides those rows on demand. The table
 * itself is the model's Markdown, rendered as before.
 */
import { Children, cloneElement, isValidElement, useMemo, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import KnownWordsCaption from "@/components/knowledge/KnownWordsCaption";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import type { StudyLang } from "@/lib/studyLang";
import { vocabCellWord, vocabTableWords } from "./vocabTable";

/** The slice of a hast node the row renderer reads. */
type HastNode = { type: string; tagName?: string; value?: string; children?: HastNode[] };

const textOf = (node: HastNode): string =>
  node.type === "text" ? node.value ?? "" : (node.children ?? []).map(textOf).join("");

export default function VocabListMarkdown({ markdown, lang }: { markdown: string; lang: StudyLang }) {
  const words = useMemo(() => vocabTableWords(markdown), [markdown]);
  const { get } = useLexemeStates(words, lang, { flags: true });
  const [hideKnown, setHideKnown] = useState(false);

  const components = useMemo<Components>(
    () => ({
      tr({ node, children, ...rest }) {
        const cells = ((node as HastNode | undefined)?.children ?? []).filter((c) => c.type === "element");
        const word = cells[0]?.tagName === "td" ? vocabCellWord(textOf(cells[0])) : "";
        if (!word) return <tr {...rest}>{children}</tr>;
        const state = get(word);
        const known = state?.tier === "known";
        if (known && hideKnown) return null;
        let placed = false;
        const withDot = Children.map(children, (child) => {
          if (placed || !isValidElement<{ children?: ReactNode }>(child)) return child;
          placed = true;
          return cloneElement(
            child,
            undefined,
            <span className="inline-flex items-center gap-1.5">
              <WordStateDot word={word} lang={lang} state={state} dossier />
              {child.props.children}
            </span>
          );
        });
        return (
          <tr {...rest} className={known ? "opacity-60" : undefined}>
            {withDot}
          </tr>
        );
      },
    }),
    [get, hideKnown, lang]
  );

  return (
    <>
      {words.length > 0 && (
        // Fixed height: the caption arrives with the knowledge, nothing shifts.
        <div className="h-4 mb-2 flex justify-end">
          <KnownWordsCaption
            words={words}
            lang={lang}
            noun="words"
            hideKnown={hideKnown}
            onToggleHideKnown={() => setHideKnown((v) => !v)}
          />
        </div>
      )}
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {markdown}
      </ReactMarkdown>
    </>
  );
}
