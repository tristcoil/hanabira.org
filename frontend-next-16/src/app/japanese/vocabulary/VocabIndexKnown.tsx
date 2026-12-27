"use client";

/**
 * "18 of 51 known" beside a JLPT level heading on the vocabulary index, for
 * signed-in learners (Knowledge Everywhere T-WORDPAGE). A guest and the
 * server render get nothing, so the public index markup stays as it was;
 * the caption sits in the heading row, so it arrives without a shift.
 */
import { useUser } from "@/lib/localUser";
import KnownWordsCaption from "@/components/knowledge/KnownWordsCaption";

export default function VocabIndexKnown({ words }: { words: string[] }) {
  useUser();
  return <KnownWordsCaption words={words} lang="ja" />;
}
