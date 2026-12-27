import { test } from "node:test";
import assert from "node:assert/strict";
import { COURSE_CATALOG } from "@/data/courseCatalog";
import type { KnownWords } from "@/features/coverage/knownWords";
import type { GrammarStatus } from "@/features/knowledge/grammarStatus";
import {
  grammarDeckCaption,
  hairline,
  hasKnowledge,
  headwordKey,
  headwordTags,
  seriesCoverage,
  seriesKind,
  tagKnowledge,
} from "./seriesCoverage";

const kw = (known: string[], learning: string[] = []): KnownWords => ({
  known: new Set(known),
  learning: new Set(learning),
  seen: new Set(),
  heat: {},
  jlptCoverage: null,
  generatedAt: 0,
});

const verbs = COURSE_CATALOG.find((s) => s.id === "essential-verbs")!;
const n5 = COURSE_CATALOG.find((s) => s.id === "grammar-n5")!;
const kanji = COURSE_CATALOG.find((s) => s.id === "kanji-essentials")!;

test("series kinds: word and grammar series only; foreign catalogs have none", () => {
  assert.equal(seriesKind(verbs), "words");
  assert.equal(seriesKind(n5), "grammar");
  assert.equal(seriesKind(kanji), null);
  assert.equal(seriesKind({ ...verbs, id: "korean-vocab-1" }), null);
});

test("headword tags are the word decks' p_tags", () => {
  assert.deepEqual(headwordTags(COURSE_CATALOG).sort(), ["JLPT_N3", "essential_600_verbs", "suru_essential_600_verbs"]);
});

test("word series count known and learning headwords per lesson", () => {
  const headwords = {
    [headwordKey("essential_600_verbs", "verbs-1")]: ["上がる", "上げる", "挙げる", "会う"],
    [headwordKey("suru_essential_600_verbs", "verbs-1")]: ["愛用する", "案内する"],
  };
  const k = seriesCoverage(verbs, kw(["上がる", "会う", "案内する"], ["上げる"]), headwords, null)!;
  assert.equal(k.kind, "words");
  assert.deepEqual(k.series, { known: 3, learning: 1, total: 6 });
  const first = verbs.lessons.find((l) => l.clone?.p_tag === "essential_600_verbs" && l.slug === "verbs-1")!;
  assert.deepEqual(k.lessons[first.href], { known: 2, learning: 1, total: 4 });
  assert.deepEqual(tagKnowledge(verbs, k, "suru_essential_600_verbs"), { known: 1, learning: 0, total: 2 });
  assert.equal(hasKnowledge(k.series), true);
});

test("no knowledge or no headwords yet: no reading", () => {
  assert.equal(seriesCoverage(verbs, null, {}, null), null);
  assert.equal(seriesCoverage(verbs, kw([]), {}, null), null);
  assert.equal(seriesCoverage(kanji, kw(["日"]), {}, null), null);
});

test("grammar series read the level's cards and per-lesson s_tags", () => {
  const status: GrammarStatus = {
    points: {
      a: { s: 4, due: false, leech: false, p_tag: "JLPT_N5", s_tag: "25" },
      b: { s: 3, due: true, leech: false, p_tag: "JLPT_N5", s_tag: "25" },
      c: { s: 1, due: false, leech: false, p_tag: "JLPT_N5", s_tag: "50" },
      d: { s: 2, due: false, leech: false, p_tag: "JLPT_N5", s_tag: "50" },
      e: { s: 5, due: false, leech: false, p_tag: "JLPT_N4", s_tag: "25" },
    },
    counts: { known: 2, learning: 1, byLevel: { N5: { known: 1, total: 136, cards: 3, due: 1 } } },
    generatedAt: "",
  };
  const k = seriesCoverage(n5, null, {}, status)!;
  assert.equal(k.kind, "grammar");
  assert.equal(k.cards, 3);
  assert.deepEqual(k.series, { known: 1, learning: 2, total: 136 });
  assert.deepEqual(k.lessons[n5.lessons[0].href], { known: 1, learning: 1, total: 25 });
  assert.deepEqual(k.lessons[n5.lessons[1].href], { known: 0, learning: 1, total: 25 });
  assert.equal(grammarDeckCaption(k), "3 in your deck · 1 known");
});

test("hairline widths never exceed the track", () => {
  assert.deepEqual(hairline({ known: 0, learning: 0, total: 0 }), { known: 0, learning: 0 });
  const h = hairline({ known: 3, learning: 1, total: 4 });
  assert.equal(h.known, 75);
  assert.equal(h.learning, 25);
});
