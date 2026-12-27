"use client";

/**
 * Today's media-words row: the words that keep coming up in what this
 * learner watches and reads, collapsed to one line ("5 words keep coming up
 * · 結局 · やっぱり · 雰囲気 +2"). It opens in place to the words, how often
 * they came up and the one action, which makes real cards. Hidden below
 * three words, for a week after "Not now", and for the rest of the day once
 * the words are in.
 */

import { useState } from "react";
import { KeyIcon } from "@heroicons/react/24/outline";
import ComprehensionDebtCard, { useMediaWords } from "@/components/ComprehensionDebtCard";
import { htmlLang, type StudyLang } from "@/lib/studyLang";
import InPlaceRow from "./InPlaceRow";

export interface MediaWordsTodayRowProps {
  lang: StudyLang;
}

const PREVIEW = 3;

export default function MediaWordsTodayRow({ lang }: MediaWordsTodayRowProps) {
  const media = useMediaWords(lang);
  const [open, setOpen] = useState(false);
  if (!media.visible) return null;

  const { words } = media;
  const more = words.length - PREVIEW;
  return (
    <InPlaceRow
      icon={KeyIcon}
      open={open}
      onToggle={() => setOpen((v) => !v)}
      title={
        <>
          {words.length} words keep coming up
          <span className="max-sm:sr-only"> in what you watch and read</span>
        </>
      }
      subtitle={
        <>
          <span lang={htmlLang(lang)}>
            {words
              .slice(0, PREVIEW)
              .map((w) => w.word)
              .join(" · ")}
          </span>
          {more > 0 ? ` +${more}` : null}
        </>
      }
    >
      <ComprehensionDebtCard
        lang={lang}
        words={words}
        adding={media.adding}
        onAdd={() => void media.add()}
        onNotNow={media.notNow}
        onMarkKnown={media.markKnown}
      />
    </InPlaceRow>
  );
}
