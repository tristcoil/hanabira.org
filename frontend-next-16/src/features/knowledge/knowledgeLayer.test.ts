/**
 * Word state layer + dossier pure logic (Knowledge Everywhere P1/P2).
 * Run: npx tsx --test src/features/knowledge/knowledgeLayer.test.ts
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createBatcher, isLegacyLexemeKey, type LexemeProfile } from "./lexemeStates";
import { buildWordStates, uniqueWords } from "./useLexemeStates";
import { LEX_STATE_META, TIER_META, TIER_STATE, tierOfState } from "./stateStyles";
import { KNOWLEDGE_CHIP, knowledgeChip } from "../coverage/tokenKnowledge";
import { resolveLineStatus } from "../parser/wordKnowledge";
import type { KnownWords } from "../coverage/knownWords";
import { encounterHref, topEncounters } from "./lexemeEncounters";
import { contentHref } from "../coverage/itemCoverage";
import { wordDossierHref } from "../dashboard/shell/tabs";
import { dueText, historyParts } from "../../components/knowledge/WordHistoryLine";
import { placeNear } from "../../components/knowledge/DossierProvider";
import { knownCaptionText } from "../../components/knowledge/KnownWordsCaption";

const kw = (o: Partial<Record<"known" | "learning" | "seen" | "flagged", string[]>>): KnownWords => ({
  known: new Set(o.known ?? []),
  learning: new Set(o.learning ?? []),
  seen: new Set(o.seen ?? []),
  flagged: o.flagged ? new Set(o.flagged) : undefined,
  heat: {},
  jlptCoverage: null,
  generatedAt: 0,
});

test("createBatcher coalesces calls within the window into one run", async () => {
  const runs: string[][] = [];
  const batch = createBatcher(async (keys: string[]) => {
    runs.push(keys);
    return Object.fromEntries(keys.map((k) => [k, k.length]));
  }, 5);
  const [a, b] = await Promise.all([batch(["猫", "犬"]), batch(["犬", "食べる", ""])]);
  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].sort(), ["犬", "猫", "食べる"].sort());
  assert.equal(a["猫"], 1);
  assert.equal(b["食べる"], 3);
  await batch(["鳥"]);
  assert.equal(runs.length, 2, "a later call starts a new batch");
});

test("createBatcher rejects every caller of a failed batch", async () => {
  const batch = createBatcher(async () => {
    throw new Error("400");
  }, 1);
  const results = await Promise.allSettled([batch(["a"]), batch(["b"])]);
  assert.deepEqual(results.map((r) => r.status), ["rejected", "rejected"]);
});

test("legacy lang-only cache keys are recognised, account keys are not", () => {
  assert.ok(isLegacyLexemeKey("jp:猫"));
  assert.ok(isLegacyLexemeKey("kr:먹다"));
  assert.ok(!isLegacyLexemeKey("user|abc:jp:猫"));
  assert.ok(!isLegacyLexemeKey("google-oauth2|1:kr:먹다"));
});

test("tiers sit on the 6-state palette", () => {
  assert.equal(TIER_META.seen, LEX_STATE_META[1]);
  assert.equal(TIER_META.learning, LEX_STATE_META[3]);
  assert.equal(TIER_META.known, LEX_STATE_META[4]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((s) => tierOfState(s as 0)), ["new", "seen", "seen", "learning", "known", "known"]);
  for (const t of ["new", "seen", "learning", "known"] as const) assert.equal(tierOfState(TIER_STATE[t]), t);
});

test("lookup chips use the tier palette; Warming up is now Seen", () => {
  assert.equal(KNOWLEDGE_CHIP.seen.label, "Seen");
  assert.equal(KNOWLEDGE_CHIP.learning.tint, TIER_META.learning.chip);
  assert.equal(KNOWLEDGE_CHIP.known.tint, TIER_META.known.chip);
  assert.equal(knowledgeChip("new", "blue").tint, TIER_META.seen.chip);
  assert.equal(knowledgeChip("known", "blue"), KNOWLEDGE_CHIP.known);
});

test("buildWordStates: tiers from the union, flags refine s/due/leech, counts by tier", () => {
  const k = kw({ known: ["猫"], learning: ["犬"], seen: ["鳥"] });
  const { states, counts } = buildWordStates(["猫", "犬", "鳥", "魚", "猫", ""], "ja", k, {
    犬: { s: 3, due: true, leech: true },
  });
  assert.deepEqual(counts, { known: 1, learning: 1, seen: 1, new: 1, total: 4 });
  assert.deepEqual(states.get("猫"), { tier: "known", s: 4, due: false, leech: false });
  assert.deepEqual(states.get("犬"), { tier: "learning", s: 3, due: true, leech: true });
  assert.equal(states.get("魚")?.tier, "new");
});

test("buildWordStates without knowledge renders nothing", () => {
  const { states, counts } = buildWordStates(["猫"], "ja", null, null);
  assert.equal(states.size, 0);
  assert.equal(counts.total, 0);
  assert.deepEqual(uniqueWords(["a", "", "a", "b"]), ["a", "b"]);
});

test("a server-flagged word reads like the local unknown mark unless known", () => {
  const base = { surface: "猫", dictionary: "猫", lang: "ja" as const };
  assert.equal(resolveLineStatus({ ...base, knowledge: kw({ flagged: ["猫"] }) }), "learning");
  assert.equal(resolveLineStatus({ ...base, knowledge: kw({ known: ["猫"], flagged: ["猫"] }) }), "known");
  assert.equal(resolveLineStatus({ ...base, userStatus: "known", knowledge: kw({ flagged: ["猫"] }) }), "known");
});

test("wordDossierHref deep-links the Words tab", () => {
  assert.equal(wordDossierHref("猫"), "/user-dashboard?tab=words&word=%E7%8C%AB");
});

test("encounter places: most met first, linked only when routable", () => {
  const rows = [
    { source: "video", contentId: "yt:abcdefghijk", contentTitle: "A", count: 2, lastAt: "2026-01-02" },
    { source: "book", contentId: "", contentTitle: "B", count: 9, lastAt: null },
    { source: "conversation", contentId: "x", contentTitle: "C", count: 5, lastAt: null },
    { source: "reading", contentId: "reading:momotaro", contentTitle: "D", count: 1, lastAt: null },
  ];
  assert.deepEqual(topEncounters(rows).map((r) => r.contentTitle), ["B", "C", "A"]);
  assert.match(encounterHref(rows[0]) ?? "", /watch\?v=abcdefghijk/);
  assert.equal(encounterHref(rows[1]), null);
  assert.equal(encounterHref(rows[2]), null);
  assert.equal(encounterHref(rows[3]), "/japanese/reading/momotaro");
});

test("encounter places route by content id, never by source alone", () => {
  const at = (source: string, contentId: string) => encounterHref({ source, contentId });
  // Poetry was removed: old poetry records have no page.
  assert.equal(at("reading", "poetry:hyakunin-1"), null);
  // Korean/Chinese records from the server build have no page here.
  assert.equal(at("reading", "reading-ko:the-fox"), null);
  assert.equal(at("reading", "reading-zh:xiao-ma"), null);
  // Pasted text has no page to reopen.
  assert.equal(at("reading", "custom:0123456789abcdef"), null);
  assert.equal(at("reading", "text:0123456789abcdef"), null);
  assert.equal(at("book", "library:kokoro:3"), null);
  assert.equal(at("subtitle", "sublib:abc"), "/subtitle-library");
  assert.equal(at("manga", "vol-123"), "/manga-reader");
  assert.match(encounterHref({ source: "video", contentId: "yt:abcdefghijk" }) ?? "", /&lang=ja$/);
});

test("contentHref routes a plan by the same content-id table", () => {
  // Readings recorded with another place's prefix reopen that place.
  assert.equal(contentHref("reading", "reading-ko:the-fox"), "/comprehensible");
  assert.equal(contentHref("reading", "news:0123abcd"), "/comprehensible");
  assert.equal(contentHref("reading", "theater:momotaro"), "/comprehensible");
  assert.equal(contentHref("reading", "kirie:story"), "/kirie");
  assert.equal(contentHref("reading", "monogatari:kaguya"), "/comprehensible");
  // Device-only text has no page: the custom-text reader's landing.
  assert.equal(contentHref("reading", "custom:0123456789abcdef"), "/custom-text");
  assert.equal(contentHref("text", "text:0123456789abcdef"), "/custom-text");
  // The type's own prefix and bare ids keep their type routes.
  assert.equal(contentHref("reading", "reading:momotaro"), "/japanese/reading/momotaro");
  assert.equal(contentHref("reading", "momotaro"), "/japanese/reading/momotaro");
  assert.equal(contentHref("subtitle", "sub:show:abc"), "/season-check?show=show%3Aabc");
  assert.equal(contentHref("subtitle", "sublib:frieren"), "/subtitle-library");
  assert.equal(contentHref("stream", "netflix:81234567"), "https://www.netflix.com/watch/81234567");
  assert.equal(contentHref("book", "library:kokoro:3"), "/comprehensible");
  assert.match(contentHref("video", "yt:abcdefghijk"), /watch\?v=abcdefghijk&lang=ja$/);
});

test("dueText speaks in calendar days", () => {
  const now = new Date(2026, 11, 8, 10, 0);
  assert.equal(dueText(null, now), null);
  assert.equal(dueText(new Date(2026, 11, 8, 9, 0).toISOString(), now), "due now");
  assert.equal(dueText(new Date(2026, 11, 8, 20, 0).toISOString(), now), "due today");
  assert.equal(dueText(new Date(2026, 11, 9, 1, 0).toISOString(), now), "due tomorrow");
  assert.equal(dueText(new Date(2026, 11, 13, 1, 0).toISOString(), now), "due in 5 days");
});

test("historyParts: tier alone without a profile, the evidence line with one", () => {
  assert.deepEqual(historyParts(null, "learning"), ["Learning"]);
  assert.deepEqual(historyParts(null, "new"), []);
  const now = new Date(2026, 11, 8, 10, 0);
  const profile = {
    word: "猫",
    state: 3,
    leech: false,
    userDeclared: null,
    evidence: {
      srs: { stage: 3, lapses: 0, nextReview: new Date(2026, 11, 9, 8, 0).toISOString(), deck: "Mining" },
      flips: 0,
      encounters: { total: 14, sources: 2, lastAt: null },
      mined: { count: 1, sentence: "猫がいる" },
      firstSeen: null,
      declaredAt: null,
    },
    enrichment: { jlpt: null, audio: null },
    generatedAt: "",
  } as LexemeProfile;
  assert.deepEqual(historyParts(profile, "learning", now), ["Learning", "stage 3", "due tomorrow", "met 14×", "mined"]);
});

test("placeNear: bottom sheet on phones, under or above the opener on wider screens", () => {
  assert.equal(placeNear({ top: 10, bottom: 30, left: 5 }, { width: 400, height: 800 }), null);
  assert.deepEqual(placeNear({ top: 100, bottom: 120, left: 50 }, { width: 1200, height: 800 }), { top: 128, left: 50 });
  assert.deepEqual(placeNear({ top: 700, bottom: 720, left: 1100 }, { width: 1200, height: 800 }), { bottom: 108, left: 872 });
});

test("caption text", () => {
  assert.equal(knownCaptionText(7, 9), "7 of 9 known");
  assert.equal(knownCaptionText(7, 9, "words"), "7 of 9 words known");
});
