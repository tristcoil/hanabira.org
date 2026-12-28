"use client";

/**
 * Tappable grammar examples for signed-in learners (Knowledge Everywhere
 * T-GRAMMARPOINT, JG-09).
 *
 * The server renders each example exactly as before (kanji links, no
 * tokens in the markup) and hands this island the ichiran segmentation.
 * Guests, crawlers and the first paint keep that markup: each line renders
 * its server children. Once a signed-in learner is known, a line whose
 * tokens align with its text swaps to a ReadingParagraph: words tap into the
 * lookup card (dossier one tap further), new words get one quiet underline.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useUser } from "@/lib/localUser";
import ReadingParagraph from "@/components/reading/ReadingParagraph";
import { useToast } from "@/components/ui/ToastProvider";
import { alignTokensWithRuby, type SegToken } from "@/utils/readingSegmentation";
import { isJpContentToken } from "@/features/coverage/tokenKnowledge";
import { LOGIN_REQUIRED, useTapReader } from "@/features/reading/useTapReader";

// The card only loads when a word is tapped.
const WordLookupPopover = dynamic(() => import("@/components/reading/WordLookupPopover"), { ssr: false });

/** A new word in running text: one muted underline (READ-2). */
const NEW_WORD_CLASS = "underline decoration-gray-300 dark:decoration-[#4c566a] underline-offset-4";

type LineApi = {
  tokensOf: (index: number) => SegToken[] | null;
  isNewWord: (tok: SegToken) => boolean;
  open: (tok: SegToken, index: number) => void;
};

const LineContext = createContext<LineApi | null>(null);

/** The dictionary forms a line's vocabulary is keyed by (WRITE-4). */
export function exampleDicts(segments: readonly (SegToken[] | null)[]): string[] {
  const out: string[] = [];
  for (const line of segments) {
    for (const tok of line ?? []) if (isJpContentToken(tok)) out.push(tok.dict || tok.text);
  }
  return out;
}

function SignedInReader({
  segments,
  examples,
  children,
}: {
  segments: (SegToken[] | null)[];
  examples: { jp: string; en: string }[];
  children: ReactNode;
}) {
  const { showToast } = useToast();
  const contentDicts = useMemo(() => exampleDicts(segments), [segments]);
  // No contentId: grammar examples have no encounter id in the convention
  // (WRITE-3), so they log lookups but send no encounter batch.
  const reader = useTapReader({ lang: "ja", source: "reading", sTag: "grammar_examples", contentDicts });
  const [open, setOpen] = useState<{ tok: SegToken; index: number } | null>(null);

  const fail = useCallback(
    (e: unknown) => {
      const login = e instanceof Error && e.message === LOGIN_REQUIRED;
      showToast({
        type: "error",
        message: login ? "Not ready yet" : "Could not save",
        description: login ? "Please try again in a moment." : "Please try again.",
        duration: 10000,
      });
      throw e;
    },
    [showToast]
  );

  const api = useMemo<LineApi>(
    () => ({
      tokensOf: (i) => segments[i] ?? null,
      isNewWord: (tok) => reader.isNewWord(tok),
      open: (tok, index) => setOpen({ tok, index }),
    }),
    [segments, reader]
  );

  const tok = open?.tok ?? null;
  const example = open ? examples[open.index] : null;

  return (
    <LineContext.Provider value={api}>
      {children}
      {tok && (
        <WordLookupPopover
          token={tok}
          lang="ja"
          onClose={() => setOpen(null)}
          knowledge={reader.chipFor(tok)}
          leech={reader.isLeech(tok)}
          onOpen={reader.onWordOpen}
          onAddWord={() => reader.actions.add(tok).catch(fail)}
          onKnown={() => reader.actions.markKnown(tok).catch(fail)}
          onMine={() => reader.actions.mine(tok, example?.jp ?? "", example?.en).catch(fail)}
        />
      )}
    </LineContext.Provider>
  );
}

/** Wraps the example list; signed out it renders its children untouched. */
export default function GrammarExampleReader({
  segments,
  examples,
  children,
}: {
  segments: (SegToken[] | null)[];
  examples: { jp: string; en: string }[];
  children: ReactNode;
}) {
  useUser();
  const hasTokens = segments.some((s) => s && s.length > 0);
  if (!hasTokens) return <>{children}</>;
  return (
    <SignedInReader segments={segments} examples={examples}>
      {children}
    </SignedInReader>
  );
}

/** One example's Japanese line: the server markup, or the tappable line. */
export function GrammarExampleLine({ index, text, children }: { index: number; text: string; children: ReactNode }) {
  const api = useContext(LineContext);
  const tokens = api?.tokensOf(index) ?? null;
  // Keep the server markup when the segmentation does not line up with the text.
  const aligns = useMemo(() => !!tokens && alignTokensWithRuby(text, tokens) !== null, [text, tokens]);
  if (!api || !tokens || !aligns) return <>{children}</>;
  return (
    <ReadingParagraph
      as="span"
      text={text}
      tokens={tokens}
      furiganaMode="none"
      userLevel={5}
      tapWords
      onWordTap={(tok) => api.open(tok, index)}
      isNewWord={api.isNewWord}
      newWordClass={NEW_WORD_CLASS}
    />
  );
}
