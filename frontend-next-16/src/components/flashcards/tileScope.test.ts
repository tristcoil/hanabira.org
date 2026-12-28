// Run with: npx tsx --tsconfig tsconfig.json --test src/components/flashcards/tileScope.test.ts
//
// A flashcards-page tile's Study session is the review queue scoped to the
// tile, so it serves exactly the cards its "N due" badge counts. The flask
// side (scope filters, dueWaiting, the count == served invariant) is tested
// in prod/backend/flask/tests/test_srs_tile_scope.py.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildApiUrl, cardsStillWaiting, type DeckSource } from "@/components/flashcards/useReviewSession";
import type { SrsDueData } from "@/hooks/useSrsDue";

const ACCOUNT_DUE = { total: 900, due: 312, byDeck: {}, byDifficulty: { unknown: 0, hard: 0, medium: 0, easy: 0 } } as SrsDueData;

describe("a tile's queue URL", () => {
  test("carries the tile's deck, level and set", () => {
    const source: DeckSource = {
      kind: "queue",
      userId: "u",
      limit: 50,
      scope: { deck: "grammars", p_tag: "JLPT_N5", s_tag: "all" },
    };
    assert.equal(buildApiUrl(source), "/f-api/v1/srs-review-queue?limit=50&deck=grammars&p_tag=JLPT_N5&s_tag=all");
  });

  test("a mined tile adds its language, and odd tags are encoded", () => {
    const source: DeckSource = {
      kind: "queue",
      userId: "u",
      scope: { deck: "mining", p_tag: "sentence_mining", s_tag: "text parser&1", deckLang: "jp" },
    };
    assert.equal(
      buildApiUrl(source),
      "/f-api/v1/srs-review-queue?limit=50&deck=mining&p_tag=sentence_mining&s_tag=text%20parser%261&deck_lang=jp"
    );
  });

  test("a practice session keeps the whole-deck URL", () => {
    const source: DeckSource = {
      kind: "deck",
      practice: true,
      deck: { deckType: "grammar", userId: "u", collectionName: "grammars", p_tag: "JLPT_N5", s_tag: "all" },
    };
    assert.equal(
      buildApiUrl(source),
      "/f-api/v1/combine-flashcard-data-grammars?userId=u&collectionName=grammars&p_tag=JLPT_N5&s_tag=all"
    );
  });
});

describe("cards still waiting after a tile session", () => {
  const tile: DeckSource = { kind: "queue", userId: "u", scope: { deck: "words", p_tag: "JLPT_N5", s_tag: "1" } };

  test("reads the tile's own leftover due cards, never the account's", () => {
    assert.equal(cardsStillWaiting(tile, ACCOUNT_DUE, 0, 14), 14);
    assert.equal(cardsStillWaiting(tile, ACCOUNT_DUE, 0, 0), 0);
  });

  test("an older flask without dueWaiting offers nothing rather than a wrong number", () => {
    assert.equal(cardsStillWaiting(tile, ACCOUNT_DUE, 0, undefined), 0);
  });

  test("the hero's unscoped queue still reads the account's due count", () => {
    assert.equal(cardsStillWaiting({ kind: "queue", userId: "u" }, ACCOUNT_DUE, 0, 14), 312);
  });
});
