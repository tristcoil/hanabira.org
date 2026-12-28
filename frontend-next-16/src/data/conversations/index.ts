// Conversation Practice - scenario registry.
// Full graphs live in one file per scenario; the lightweight catalog for
// index pages / sitemap / metadata is in src/data/conversationCatalog.ts
// (same split as readingStories.ts). Keep both in sync when adding scenarios.

import { ConversationScenario } from "./types";
import type { NextScenarioCandidate } from "@/data/conversationCatalog";
import { trainTicketTransfer } from "./trainTicketTransfer";
import { icCardShopping } from "./icCardShopping";
import { konbiniRapidFire } from "./konbiniRapidFire";
import { restaurantSoldOut } from "./restaurantSoldOut";
import { ramenTicketMachine } from "./ramenTicketMachine";
import { ryokanTattooOnsen } from "./ryokanTattooOnsen";
import { lostBagYamanote } from "./lostBagYamanote";
import { pharmacistGoneHome } from "./pharmacistGoneHome";
import { postOfficeShipping } from "./postOfficeShipping";
import { nomikaiFirstPour } from "./nomikaiFirstPour";
import { swordShopExport } from "./swordShopExport";
import { ukiyoePrintShop } from "./ukiyoePrintShop";

export const conversationScenarios: ConversationScenario[] = [
  trainTicketTransfer,
  icCardShopping,
  konbiniRapidFire,
  restaurantSoldOut,
  ramenTicketMachine,
  ryokanTattooOnsen,
  lostBagYamanote,
  pharmacistGoneHome,
  postOfficeShipping,
  nomikaiFirstPour,
  swordShopExport,
  ukiyoePrintShop,
];

export function getConversationScenario(
  slug: string
): ConversationScenario | undefined {
  return conversationScenarios.find((s) => s.slug === slug);
}

/** Key vocabulary per scenario slug (dictionary forms) - the index cards'
 *  "9/14 words" fit and the debrief's next-scenario ranking. */
export function keyWordsBySlug(scenarios: readonly ConversationScenario[]): Record<string, string[]> {
  return Object.fromEntries(scenarios.map((s) => [s.slug, s.keyVocab.map((v) => v.word)]));
}

/** Every scenario of a catalog as a next-step candidate for the debrief. */
export function nextScenarioCandidates(
  catalog: readonly { slug: string; title: string; heroEmoji: string }[],
  scenarios: readonly ConversationScenario[]
): NextScenarioCandidate[] {
  const words = keyWordsBySlug(scenarios);
  return catalog.map((c) => ({ slug: c.slug, title: c.title, heroEmoji: c.heroEmoji, keyWords: words[c.slug] ?? [] }));
}
