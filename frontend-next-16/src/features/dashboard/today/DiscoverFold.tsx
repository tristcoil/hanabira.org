"use client";

/**
 * Discover: a fact and shortcuts, one deliberate tap away (tier 3).
 * Closed by default, the learner's choice remembered; nothing inside loads
 * until it opens. The fact is about Japanese, so only Japanese learners get it.
 */

import DidYouKnowWidget from "@/components/DidYouKnowWidget";
import type { StudyLang } from "@/lib/studyLang";
import Disclosure from "../shared/Disclosure";
import { langTables } from "../shared/langTables";
import JumpChips from "./JumpChips";

export default function DiscoverFold({ lang }: { lang: StudyLang }) {
  const fact = langTables.didYouKnow[lang];
  return (
    <Disclosure id="discover" title="Discover" summary={fact ? "a fact, shortcuts" : "shortcuts"} bodyClassName="space-y-4 px-4 pb-4 sm:px-6 sm:pb-6">
      {fact && <DidYouKnowWidget />}
      <JumpChips lang={lang} />
    </Disclosure>
  );
}
