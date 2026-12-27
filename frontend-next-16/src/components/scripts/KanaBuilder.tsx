"use client";

import React, { useState } from "react";
import { PuzzlePieceIcon } from "@heroicons/react/24/outline";
import { kanaAudioUrl } from "@/data/kana";
import { playAudio } from "./audio";

// Ported from the original /japanese/kana page - combination logic unchanged.
const buildKanaCombination = (script: string, consonant: string, vowel: string, small: string = "") => {
  const hiraganaBase: { [key: string]: { [key: string]: string } } = {
    "": { a: "あ", i: "い", u: "う", e: "え", o: "お" },
    k: { a: "か", i: "き", u: "く", e: "け", o: "こ" },
    s: { a: "さ", i: "し", u: "す", e: "せ", o: "そ" },
    t: { a: "た", i: "ち", u: "つ", e: "て", o: "と" },
    n: { a: "な", i: "に", u: "ぬ", e: "ね", o: "の" },
    h: { a: "は", i: "ひ", u: "ふ", e: "へ", o: "ほ" },
    m: { a: "ま", i: "み", u: "む", e: "め", o: "も" },
    y: { a: "や", i: "い", u: "ゆ", e: "いぇ", o: "よ" },
    r: { a: "ら", i: "り", u: "る", e: "れ", o: "ろ" },
    w: { a: "わ", i: "うぃ", u: "う", e: "うぇ", o: "を" },
    g: { a: "が", i: "ぎ", u: "ぐ", e: "げ", o: "ご" },
    z: { a: "ざ", i: "じ", u: "ず", e: "ぜ", o: "ぞ" },
    d: { a: "だ", i: "ぢ", u: "づ", e: "で", o: "ど" },
    b: { a: "ば", i: "び", u: "ぶ", e: "べ", o: "ぼ" },
    p: { a: "ぱ", i: "ぴ", u: "ぷ", e: "ぺ", o: "ぽ" },
  };

  const katakanaBase: { [key: string]: { [key: string]: string } } = {
    "": { a: "ア", i: "イ", u: "ウ", e: "エ", o: "オ" },
    k: { a: "カ", i: "キ", u: "ク", e: "ケ", o: "コ" },
    s: { a: "サ", i: "シ", u: "ス", e: "セ", o: "ソ" },
    t: { a: "タ", i: "チ", u: "ツ", e: "テ", o: "ト" },
    n: { a: "ナ", i: "ニ", u: "ヌ", e: "ネ", o: "ノ" },
    h: { a: "ハ", i: "ヒ", u: "フ", e: "ヘ", o: "ホ" },
    m: { a: "マ", i: "ミ", u: "ム", e: "メ", o: "モ" },
    y: { a: "ヤ", i: "イ", u: "ユ", e: "イェ", o: "ヨ" },
    r: { a: "ラ", i: "リ", u: "ル", e: "レ", o: "ロ" },
    w: { a: "ワ", i: "ウィ", u: "ウ", e: "ウェ", o: "ヲ" },
    g: { a: "ガ", i: "ギ", u: "グ", e: "ゲ", o: "ゴ" },
    z: { a: "ザ", i: "ジ", u: "ズ", e: "ゼ", o: "ゾ" },
    d: { a: "ダ", i: "ヂ", u: "ヅ", e: "デ", o: "ド" },
    b: { a: "バ", i: "ビ", u: "ブ", e: "ベ", o: "ボ" },
    p: { a: "パ", i: "ピ", u: "プ", e: "ペ", o: "ポ" },
  };

  const compounds: { [key: string]: { [key: string]: { h: string; k: string; romaji: string } } } = {
    k: { ya: { h: "きゃ", k: "キャ", romaji: "kya" }, yu: { h: "きゅ", k: "キュ", romaji: "kyu" }, yo: { h: "きょ", k: "キョ", romaji: "kyo" } },
    s: { ya: { h: "しゃ", k: "シャ", romaji: "sha" }, yu: { h: "しゅ", k: "シュ", romaji: "shu" }, yo: { h: "しょ", k: "ショ", romaji: "sho" } },
    t: { ya: { h: "ちゃ", k: "チャ", romaji: "cha" }, yu: { h: "ちゅ", k: "チュ", romaji: "chu" }, yo: { h: "ちょ", k: "チョ", romaji: "cho" } },
    n: { ya: { h: "にゃ", k: "ニャ", romaji: "nya" }, yu: { h: "にゅ", k: "ニュ", romaji: "nyu" }, yo: { h: "にょ", k: "ニョ", romaji: "nyo" } },
    h: { ya: { h: "ひゃ", k: "ヒャ", romaji: "hya" }, yu: { h: "ひゅ", k: "ヒュ", romaji: "hyu" }, yo: { h: "ひょ", k: "ヒョ", romaji: "hyo" } },
    m: { ya: { h: "みゃ", k: "ミャ", romaji: "mya" }, yu: { h: "みゅ", k: "ミュ", romaji: "myu" }, yo: { h: "みょ", k: "ミョ", romaji: "myo" } },
    r: { ya: { h: "りゃ", k: "リャ", romaji: "rya" }, yu: { h: "りゅ", k: "リュ", romaji: "ryu" }, yo: { h: "りょ", k: "リョ", romaji: "ryo" } },
    g: { ya: { h: "ぎゃ", k: "ギャ", romaji: "gya" }, yu: { h: "ぎゅ", k: "ギュ", romaji: "gyu" }, yo: { h: "ぎょ", k: "ギョ", romaji: "gyo" } },
    z: { ya: { h: "じゃ", k: "ジャ", romaji: "ja" }, yu: { h: "じゅ", k: "ジュ", romaji: "ju" }, yo: { h: "じょ", k: "ジョ", romaji: "jo" } },
    d: { ya: { h: "ぢゃ", k: "ヂャ", romaji: "ja" }, yu: { h: "ぢゅ", k: "ヂュ", romaji: "ju" }, yo: { h: "ぢょ", k: "ヂョ", romaji: "jo" } },
    b: { ya: { h: "びゃ", k: "ビャ", romaji: "bya" }, yu: { h: "びゅ", k: "ビュ", romaji: "byu" }, yo: { h: "びょ", k: "ビョ", romaji: "byo" } },
    p: { ya: { h: "ぴゃ", k: "ピャ", romaji: "pya" }, yu: { h: "ぴゅ", k: "ピュ", romaji: "pyu" }, yo: { h: "ぴょ", k: "ピョ", romaji: "pyo" } },
  };

  const baseMap = script === "hiragana" ? hiraganaBase : katakanaBase;

  if (small && consonant) {
    if (consonant in compounds && small in compounds[consonant]) {
      const compound = compounds[consonant][small];
      return {
        kana: script === "hiragana" ? compound.h : compound.k,
        romaji: compound.romaji,
        valid: true,
        message: "",
      };
    }
    return {
      kana: baseMap[consonant]["i"],
      romaji: consonant + "i",
      valid: true,
      message: `To form compound kana with '${small}', the base kana must use an 'i' vowel`,
    };
  }

  if (!(consonant in baseMap) || !(vowel in baseMap[consonant])) {
    return { kana: "?", romaji: "", valid: false, message: "Invalid consonant + vowel combination" };
  }

  return {
    kana: baseMap[consonant][vowel],
    romaji: consonant ? consonant + vowel : vowel,
    valid: true,
    message: "",
  };
};

const selectClass =
  "mt-1 block w-full rounded-md py-2 border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] shadow-sm focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]";

/** Interactive consonant + vowel (+ small kana) combination builder. */
const KanaBuilder: React.FC = () => {
  const [builder, setBuilder] = useState({ consonant: "k", vowel: "a", small: "" });

  const renderResult = (script: "hiragana" | "katakana") => {
    const result = buildKanaCombination(script, builder.consonant, builder.vowel, builder.small);
    return (
      <div className="flex flex-col items-center">
        <div
          className={`px-3 py-1 rounded-full text-xs font-semibold mb-2 ${
            script === "hiragana"
              ? "bg-red-50 dark:bg-[#bf616a]/30 text-red-700 dark:text-[#eceff4]"
              : "bg-blue-50 dark:bg-[#88c0d0]/30 text-blue-700 dark:text-[#eceff4]"
          }`}
        >
          {script === "hiragana" ? "ひらがな" : "カタカナ"}
        </div>
        {result.valid ? (
          <button
            type="button"
            onClick={() => playAudio(kanaAudioUrl(result.kana))}
            aria-label={`Play ${result.kana}`}
            title="Tap to hear it"
            className="text-6xl font-bold text-gray-900 dark:text-[#eceff4] rounded-lg px-2 transition-colors hover:text-indigo-600 dark:hover:text-[#88c0d0]"
          >
            {result.kana}
          </button>
        ) : (
          <span className="text-6xl font-bold text-red-300 dark:text-[#bf616a]">{result.kana}</span>
        )}
        {result.romaji && (
          <div className="mt-1 text-lg text-indigo-600 dark:text-[#88c0d0]">[{result.romaji}]</div>
        )}
        {result.message && (
          <div className="mt-2 text-xs text-orange-500 dark:text-[#d08770] text-center max-w-[14rem]">
            * {result.message}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <PuzzlePieceIcon className="w-5 h-5 mr-2" />
          Kana Combination Builder
        </h3>
      </div>
      <div className="px-4 py-5 sm:p-6 flex flex-col items-center">
        <div className="flex gap-10 mb-6">
          {renderResult("hiragana")}
          {renderResult("katakana")}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-lg">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-[#d8dee9]">Consonant</label>
            <select
              value={builder.consonant}
              onChange={(e) => setBuilder({ ...builder, consonant: e.target.value })}
              className={selectClass}
            >
              <option value="">None (vowel)</option>
              {["k", "s", "t", "n", "h", "m", "y", "r", "w", "g", "z", "d", "b", "p"].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-[#d8dee9]">Vowel</label>
            <select
              value={builder.vowel}
              onChange={(e) => setBuilder({ ...builder, vowel: e.target.value })}
              className={selectClass}
            >
              {["a", "i", "u", "e", "o"].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-[#d8dee9]">Small Kana</label>
            <select
              value={builder.small}
              onChange={(e) => setBuilder({ ...builder, small: e.target.value })}
              className={selectClass}
            >
              <option value="">None</option>
              <option value="ya">ya (ゃ/ャ)</option>
              <option value="yu">yu (ゅ/ュ)</option>
              <option value="yo">yo (ょ/ョ)</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};

export default KanaBuilder;
