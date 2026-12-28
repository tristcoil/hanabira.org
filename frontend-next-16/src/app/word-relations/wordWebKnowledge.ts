/**
 * Word Web knowledge (Knowledge Everywhere T-WORDREL): which nodes of a map
 * are words a learner meets. A conjugation map's nodes are inflections of one
 * verb (食べました, 食べて), not words of their own, so they are never logged
 * as encounters and get no state; label nodes ("Polite Form") are not words.
 */
import { isStudyWorthy } from "@/features/parser/studyWorthy";
import type { StudyLang } from "@/lib/studyLang";
import { ALL_RELATIONS_ID, type VocabNode } from "@/utils/wordRelations";

export const CONJUGATION_TYPE = "verb conjugation";

/**
 * The words a map counts as met: none for a conjugation map; in the layered
 * view every node but the conjugation layer's; study-worthy words only.
 */
export function encounterWords(tree: VocabNode, typeId: string, lang: StudyLang): string[] {
  if (typeId === CONJUGATION_TYPE) return [];
  const out = new Set<string>();
  const visit = (node: VocabNode) => {
    if (typeId === ALL_RELATIONS_ID && node.relType === CONJUGATION_TYPE) return;
    if (isStudyWorthy(node.word, lang)) out.add(node.word);
    node.children?.forEach(visit);
  };
  visit(tree);
  return [...out];
}

/** A node that is a word of its own (the root always is; an inflection never). */
export function isLexemeNode(node: VocabNode, rootWord: string, typeId: string, lang: StudyLang): boolean {
  if (!isStudyWorthy(node.word, lang)) return false;
  if (node.word === rootWord) return true;
  return typeId !== CONJUGATION_TYPE && node.relType !== CONJUGATION_TYPE;
}
