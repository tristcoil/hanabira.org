"use client";

import AccountBoundary from "@/components/AccountBoundary";
import type { Owner } from "@/lib/path-progress";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon } from "@heroicons/react/24/outline";
import {
  getProfile,
  setProfile,
  applyLevelSkips,
  syncPathWithAccount,
  type PathProfile,
} from "@/lib/path-progress";
import { type PathLang } from "@/content/curriculum/registry";
import { setStudyLang } from "@/lib/studyLangPref";
import { JapaneseFlagIcon } from "@/components/ui/FlagIcons";
import { LANG_NAME } from "@/lib/studyLang";
import { setReadingPref, type ReadingPref } from "@/lib/readingPref";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";

const LEVELS: Record<PathLang, { value: PathProfile["level"]; label: string; hint: string }[]> = {
  ja: [
    { value: 0, label: "None yet", hint: "Start from zero - hiragana first" },
    { value: 1, label: "I can read hiragana & katakana", hint: "Skip straight to words & grammar" },
    { value: 2, label: "I know basic grammar (は, です, verbs)", hint: "Jump to N5 foundations" },
    { value: 3, label: "I can follow slow Japanese", hint: "Skip the path - go straight to immersion" },
  ],
};

const GOALS: Record<PathLang, string[]> = {
  ja: ["Anime & manga", "JLPT", "Travel", "Conversation"],
};

/** The language cards on the wizard's front door. */
const LANG_CARDS: { lang: PathLang; native: string; htmlLang: string; Icon: typeof JapaneseFlagIcon }[] = [
  { lang: "ja", native: "日本語", htmlLang: "ja", Icon: JapaneseFlagIcon },
];
const TIMES = [5, 15, 30];

/**
 * "412 words known" under a language card: what the learner already knows in
 * that language across Hanabira (server union signed in, this device's marks
 * otherwise). The line is always reserved, so the cards never shift.
 */
function KnownCaption({ lang }: { lang: PathLang }) {
  const known = useWordKnowledge(lang)?.known.size ?? 0;
  return (
    <span className="h-4 text-xs text-gray-500 dark:text-[#81a1c1]">
      {known >= 5 ? `${known} words known` : ""}
    </span>
  );
}

export default function StartPage() {
  return <AccountBoundary>{(owner) => <StartPageBody owner={owner} />}</AccountBoundary>;
}
function StartPageBody({ owner }: { owner: Owner }) {
  const router = useRouter();
  const [lang, setLang] = useState<PathLang | null>(null);
  const [step, setStep] = useState(0);
  const [level, setLevel] = useState<PathProfile["level"] | null>(null);
  const [goal, setGoal] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [resumeLang, setResumeLang] = useState<PathLang | null>(null);

  useEffect(() => {
    setResumeLang(getProfile("ja", owner) ? "ja" : null);
    // A logged-in learner on a new device may already have a path on their
    // account - pull it so we offer "resume" instead of restarting them.
    syncPathWithAccount("ja", owner).then((state) => {
      if (state === "synced" && getProfile("ja", owner)) setResumeLang("ja");
    });
  }, []);

  const finish = (minutes: number, reading?: ReadingPref) => {
    if (level === null || lang === null) return;
    // Japanese only: furigana over the kanji (the default) or romaji under the sentence.
    if (lang === "ja") setReadingPref(reading ?? "furigana");
    setProfile({ level, goal: goal ?? undefined, minutesPerDay: minutes }, lang, owner);
    applyLevelSkips(level, lang, owner);
    // An explicit choice: the study language follows it site-wide.
    setStudyLang(lang, "start");
    if (lang === "ja" && level >= 3) {
      // Already an immersion-ready learner - the demo is the right front door
      router.push(
        "/text-parser?type=youtube&url=" +
          encodeURIComponent("https://www.youtube.com/watch?v=J7BXhKSqH6o") +
          "&lang=ja"
      );
    } else {
      router.push("/learn");
    }
  };

  const pickLang = (l: PathLang) => {
    setLang(l);
    setLevel(null);
    setStep(0);
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] p-6 shadow-sm dark:shadow-lg">
        
        {/* Returning learner - offer resume instead of redoing the wizard */}
        {resumeLang && lang === null && (
          <Link
            href="/learn"
            onClick={() => setStudyLang(resumeLang, "start")}
            className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 dark:border-[#a3be8c]/40 bg-emerald-50 dark:bg-[#a3be8c]/30 px-4 py-2.5 text-sm font-semibold text-emerald-700 dark:text-[#a3be8c] hover:bg-emerald-100 dark:hover:bg-[#a3be8c]/40 transition-colors"
          >
            <span>
              You already have a {LANG_NAME[resumeLang]} path - resume it
            </span>
            <span aria-hidden>→</span>
          </Link>
        )}

        {/* Language pick - the wizard's front door */}
        {lang === null && (
          <>
            <h1 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">
              Start learning Japanese
            </h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
              A guided path takes you from zero to real - one short lesson at a time.
            </p>
            <div className="mt-4 grid gap-3">
              {LANG_CARDS.map(({ lang: l, native, htmlLang, Icon }) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => pickLang(l)}
                  className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 dark:border-[#4c566a] px-2 py-5 hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/30 transition-colors"
                >
                  <Icon size={32} />
                  <span className="text-2xl" lang={htmlLang}>{native}</span>
                  <span className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">{LANG_NAME[l]}</span>
                  <KnownCaption lang={l} />
                </button>
              ))}
            </div>
            {/* §7: experienced learners should not start at zero - route them
                to the head start instead of the beginner wizard. */}
            <p className="mt-4 text-center text-xs text-gray-500 dark:text-[#81a1c1]">
              Not a beginner?{" "}
              <Link
                href="/user-dashboard?tab=words#head-start"
                className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
              >
                Import what you already know
              </Link>
            </p>
          </>
        )}

        {lang !== null && (
          <>
            {/* Progress dots */}
            <div className="flex items-center justify-center gap-1.5 mb-5">
              {(lang === "ja" ? [0, 1, 2, 3] : [0, 1, 2]).map((i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all ${
                    i <= step ? "w-6 bg-indigo-500 dark:bg-[#88c0d0]" : "w-3 bg-gray-200 dark:bg-[#434c5e]"
                  }`}
                />
              ))}
            </div>

            {step === 0 && (
              <>
                <h1 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">
                  How much {LANG_NAME[lang]} do you know?
                </h1>
                <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
                  We&apos;ll skip everything you&apos;ve already mastered.
                </p>
                <div className="mt-4 space-y-2">
                  {LEVELS[lang].map((l) => (
                    <button
                      key={l.value}
                      type="button"
                      onClick={() => {
                        setLevel(l.value);
                        setStep(1);
                      }}
                      className="w-full rounded-xl border border-gray-200 dark:border-[#4c566a] px-4 py-3 text-left hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/30 transition-colors"
                    >
                      <span className="block text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
                        {l.label}
                      </span>
                      <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">{l.hint}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-center text-xs text-gray-500 dark:text-[#81a1c1]">
                    Not sure?{" "}
                    <Link
                      href={`/learn/placement?lang=${lang}`}
                      className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] underline"
                    >
                      Take the 3-minute placement check
                    </Link>
                  </p>
                <button
                  type="button"
                  onClick={() => setLang(null)}
                  className="mt-3 w-full text-center text-xs text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                >
                  ← Different language
                </button>
              </>
            )}

            {step === 1 && (
              <>
                <h1 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">
                  What&apos;s your goal?
                </h1>
                <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
                  Your goal stays in sight on your path and milestones.
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {GOALS[lang].map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        setGoal(g);
                        setStep(2);
                      }}
                      className="rounded-xl border border-gray-200 dark:border-[#4c566a] px-4 py-3 text-sm font-medium text-gray-800 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/30 transition-colors"
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <h1 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">
                  Daily study time?
                </h1>
                <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
                  Consistency beats volume - pick honestly.
                </p>
                <div className="mt-4 space-y-2">
                  {TIMES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => lang === "ja" ? (setMinutes(t), setStep(3)) : finish(t)}
                      className="w-full flex items-center justify-between rounded-xl border border-gray-200 dark:border-[#4c566a] px-4 py-3 text-sm font-medium text-gray-800 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/30 transition-colors"
                    >
                      {t === 30 ? "30+ minutes" : `${t} minutes`}
                      <CheckIcon className="h-4 w-4 text-gray-300 dark:text-[#4c566a]" />
                    </button>
                  ))}
                </div>
              </>
            )}
            {step === 3 && lang === "ja" && (
              <>
                <h1 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">
                  How would you like readings shown?
                </h1>
                <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
                  You can switch it off in any lesson.
                </p>
                <div className="mt-4 space-y-2">
                  {([
                    { value: "furigana", label: "Furigana", sample: "日本語[にほんご]", hint: "Small kana above the kanji - how Japanese children read" },
                    { value: "romaji", label: "Romaji", sample: "nihongo", hint: "Latin letters under the sentence" },
                  ] as const).map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() => finish(minutes ?? 15, o.value)}
                      className="w-full rounded-xl border border-gray-200 dark:border-[#4c566a] px-4 py-3 text-left hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:bg-indigo-50/50 dark:hover:bg-[#5e81ac]/20 transition-colors"
                    >
                      <span className="flex items-baseline justify-between">
                        <span className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">{o.label}</span>
                        <span className="text-sm text-gray-700 dark:text-[#d8dee9]" lang={o.value === "furigana" ? "ja" : undefined}>
                          {o.value === "furigana" ? (
                            <ruby>日本語<rt>にほんご</rt></ruby>
                          ) : (
                            o.sample
                          )}
                        </span>
                      </span>
                      <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">{o.hint}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        <p className="mt-5 text-center text-[11px] text-gray-400 dark:text-[#81a1c1]">
          No account needed - your path is saved in this browser.
        </p>
      </div>
    </div>
  );
}
