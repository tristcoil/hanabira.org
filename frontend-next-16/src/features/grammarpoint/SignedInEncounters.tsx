"use client";

/**
 * GrammarEncounters for signed-in learners only, so a guest's page makes no
 * token lookups and keeps its markup (Knowledge Everywhere T-GRAMMARPOINT).
 * The margin applies only once the block has content.
 */
import { useUser } from "@/lib/localUser";
import GrammarEncounters from "@/components/knowledge/GrammarEncounters";

export default function SignedInEncounters({ title }: { title: string }) {
  useUser();
  return <GrammarEncounters title={title} className="[&:not(:empty)]:mb-3" />;
}
