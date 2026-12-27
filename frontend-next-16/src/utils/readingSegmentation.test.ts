// Run with: npx tsx --test src/utils/readingSegmentation.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alignTokensWithRuby,
  filterRubyHtml,
  slimIchiranParagraph,
  type SegToken,
} from "./readingSegmentation";

// Real d-api output for 私は田中ゆきです。毎朝、六時に起きます。
const RUBY_HTML =
  "<ruby>私<rp>(</rp><rt>わたし</rt><rp>)</rp></ruby>は<ruby>田中<rp>(</rp><rt>たなか</rt><rp>)</rp></ruby>ゆきです。" +
  "<ruby>毎朝<rp>(</rp><rt>まいあさ</rt><rp>)</rp></ruby>、<ruby>六<rp>(</rp><rt>ろく</rt><rp>)</rp></ruby>" +
  "<ruby>時<rp>(</rp><rt>じ</rt><rp>)</rp></ruby>に<ruby>起<rp>(</rp><rt>お</rt><rp>)</rp></ruby>きます。";

// Kanji levels for the test text (subset of the Tanos data).
const LEVELS: Record<string, number> = {
  私: 4, 田: 5, 中: 5, 毎: 5, 朝: 4, 六: 5, 時: 5, 起: 4,
};
const kanjiLevel = (ch: string) => LEVELS[ch] ?? null;

const tokensFor = (words: Array<[string, string?]>): SegToken[] =>
  words.map(([text, kana]) => ({
    text,
    kana,
    gloss: kana ? [{ pos: "n", gloss: "x" }] : undefined,
  }));

test("filterRubyHtml keeps everything in all mode", () => {
  assert.equal(filterRubyHtml(RUBY_HTML, "all", 5, kanjiLevel), RUBY_HTML);
});

test("filterRubyHtml strips every reading in none mode", () => {
  const out = filterRubyHtml(RUBY_HTML, "none", 5, kanjiLevel);
  assert.ok(!out.includes("<ruby>"));
  assert.ok(out.includes("私は田中ゆきです。"));
});

test("filterRubyHtml hides only known-level readings in above-level mode", () => {
  // Knows N5: N4 kanji (私, 朝, 起) keep readings; pure-N5 bases lose them.
  const out = filterRubyHtml(RUBY_HTML, "above-level", 5, kanjiLevel);
  assert.ok(out.includes("<rt>わたし</rt>"), "私 (N4) keeps ruby");
  assert.ok(!out.includes("<rt>たなか</rt>"), "田中 (N5+N5) loses ruby");
  assert.ok(out.includes("<rt>まいあさ</rt>"), "毎朝 contains N4 朝 → keeps ruby");
  assert.ok(!out.includes("<rt>ろく</rt>"), "六 (N5) loses ruby");
  // Knows N4 too: everything hidden.
  const out4 = filterRubyHtml(RUBY_HTML, "above-level", 4, kanjiLevel);
  assert.ok(!out4.includes("<ruby>"));
});

test("alignTokensWithRuby maps tokens onto ruby pieces", () => {
  const tokens = tokensFor([
    ["私", "わたし"],
    ["は"],
    ["田中", "たなか"],
    ["ゆき", "ゆき"],
    ["です", "です"],
    ["。"],
    ["毎朝", "まいあさ"],
    ["、"],
    ["六時", "ろくじ"],
    ["に"],
    ["起きます", "おきます"],
    ["。"],
  ]);
  const segments = alignTokensWithRuby(RUBY_HTML, tokens);
  assert.ok(segments, "alignment succeeds");

  // Full text reconstructs exactly.
  const text = segments!
    .flatMap((s) => s.pieces.map((p) => p.text))
    .join("");
  assert.equal(text, "私は田中ゆきです。毎朝、六時に起きます。");

  // 起きます token carries a ruby piece for 起 and a plain piece for きます.
  const okimasu = segments!.find(
    (s) => s.pieces.map((p) => p.text).join("") === "起きます"
  );
  assert.ok(okimasu);
  assert.deepEqual(okimasu!.pieces, [
    { text: "起", rt: "お" },
    { text: "きます" },
  ]);

  // 六時 token spans two separate ruby groups.
  const rokuji = segments!.find(
    (s) => s.pieces.map((p) => p.text).join("") === "六時"
  );
  assert.ok(rokuji);
  assert.deepEqual(rokuji!.pieces, [
    { text: "六", rt: "ろく" },
    { text: "時", rt: "じ" },
  ]);

  // Punctuation tokens are not tappable; word tokens are.
  // Kana-bearing: 私, 田中, ゆき, です, 毎朝, 六時, 起きます.
  const wordSegments = segments!.filter((s) => s.tokenIndex !== null);
  assert.equal(wordSegments.length, 7, "7 tappable words (kana-bearing tokens)");
});

test("alignTokensWithRuby returns null when a ruby group straddles a token", () => {
  // Token boundary in the middle of the 田中 ruby group.
  const tokens = tokensFor([["私", "わたし"], ["は"], ["田", "た"], ["中ゆき", "なかゆき"]]);
  assert.equal(alignTokensWithRuby(RUBY_HTML, tokens), null);
});

test("alignTokensWithRuby works without any ruby markup (plain text)", () => {
  const tokens = tokensFor([["こんにちは", "こんにちは"], ["。"]]);
  const segments = alignTokensWithRuby("こんにちは。", tokens);
  assert.ok(segments);
  assert.equal(segments!.length, 2);
  assert.equal(segments![0].tokenIndex, 0);
});

test("slimIchiranParagraph extracts words, punctuation, and conjugations", () => {
  // Shape mirrors the documented i-api response.
  const response = {
    data: [
      [
        [
          [
            [
              "wakai",
              {
                text: "若い",
                kana: "わかい",
                reading: "若い 【わかい】",
                score: 128,
                seq: 1324300,
                gloss: [{ gloss: "young; youthful", pos: "[adj-i]" }],
                conj: [],
              },
              [],
            ],
            [
              "tabeta",
              {
                text: "食べた",
                kana: "たべた",
                reading: "食べた 【たべた】",
                score: 100,
                seq: 1,
                conj: [
                  {
                    prop: [{ pos: "v1", type: "Past (~ta)" }],
                    reading: "食べる 【たべる】",
                    gloss: [{ gloss: "to eat", pos: "[v1,vt]" }],
                    readok: true,
                  },
                ],
              },
              [],
            ],
          ],
          314,
        ],
      ],
      ", ",
    ],
  };
  const tokens = slimIchiranParagraph(response);
  assert.ok(tokens);
  assert.equal(tokens!.length, 3);
  assert.equal(tokens![0].text, "若い");
  assert.equal(tokens![0].gloss?.[0].gloss, "young; youthful");
  assert.equal(tokens![1].text, "食べた");
  assert.equal(tokens![1].dict, "食べる");
  assert.equal(tokens![1].gloss?.[0].gloss, "to eat");
  assert.match(tokens![1].conjText ?? "", /Past/);
  assert.equal(tokens![2].text, ", ");
  assert.equal(tokens![2].gloss, undefined);
});

test("slimIchiranParagraph resolves ambiguous alternative slots", () => {
  const response = {
    data: [
      [
        [
          [
            [
              "hana",
              {
                alternative: [
                  {
                    text: "花",
                    kana: "はな",
                    reading: "花 【はな】",
                    gloss: [{ gloss: "flower", pos: "[n]" }],
                  },
                  {
                    text: "鼻",
                    kana: "はな",
                    reading: "鼻 【はな】",
                    gloss: [{ gloss: "nose", pos: "[n]" }],
                  },
                ],
              },
              [],
            ],
          ],
          100,
        ],
      ],
    ],
  };
  const tokens = slimIchiranParagraph(response);
  assert.ok(tokens);
  assert.equal(tokens![0].text, "花");
  assert.equal(tokens![0].gloss?.[0].gloss, "flower");
});

test("slimIchiranParagraph returns null for error/empty responses", () => {
  assert.equal(slimIchiranParagraph({} as { data?: unknown[] }), null);
  assert.equal(slimIchiranParagraph({ data: ["just text"] }), null);
});
