"use client";

// The る trap: a verb ending in -iru / -eru looks ichidan, and usually is -
// but 帰る, 入る, 知る, 切る are godan. The only proof is the conjugation, so
// every answer shows it: 帰らない, not 帰ない.

import { useEffect, useMemo, useRef, useState } from "react";
import { conjugate } from "@/app/japanese/conjugation-practice/conjugation";
import { useBest } from "@/features/dial/mastery";
import type { PetalBurstHandle } from "@/features/dial/PetalBurst";
import { loadVerbIndex, rowToVerb, ruTrapPool, type IndexRow } from "./lookup";
import { Play, dictAudio } from "./VerbPanels";

type Pick = "godan" | "ichidan";

export default function RuTrap({ petals }: { petals: React.RefObject<PetalBurstHandle | null> }) {
  const [pool, setPool] = useState<IndexRow[] | null>(null);
  const [n, setN] = useState(0);
  const [answer, setAnswer] = useState<Pick | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0, streak: 0 });
  const { best, offer } = useBest("ru-trap-streak");
  const order = useRef<number[]>([]);

  useEffect(() => {
    void loadVerbIndex().then((rows) => {
      const p = ruTrapPool(rows);
      // alternate traps and true ichidan so guessing "ichidan" never pays
      const g = p.filter((r) => r[2] === "v5r").map((_, i) => i);
      const ic = p.filter((r) => r[2] === "v1").map((_, i) => i + g.length);
      const shuffle = (a: number[]) => a.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const sg = shuffle(g);
      const si = shuffle(ic);
      order.current = sg.flatMap((x, i) => (Math.random() < 0.5 ? [x, si[i]] : [si[i], x])).filter((x) => x !== undefined);
      setPool(p);
    });
  }, []);

  const row = pool && order.current.length ? pool[order.current[n % order.current.length]] : null;
  const verb = useMemo(() => (row ? rowToVerb(row) : null), [row]);
  if (!pool || !row || !verb) {
    return <p className="text-sm text-gray-500 dark:text-[#81a1c1]">Loading verbs…</p>;
  }
  const truth: Pick = row[2] === "v1" ? "ichidan" : "godan";
  const nai = conjugate(verb, "nai");
  const masu = conjugate(verb, "masu");
  const wrongNai = conjugate({ ...verb, type: truth === "godan" ? "ichidan" : "godan", except: undefined }, "nai");

  const choose = (p: Pick, e: React.MouseEvent) => {
    if (answer) return;
    setAnswer(p);
    const right = p === truth;
    setScore((s) => {
      const streak = right ? s.streak + 1 : 0;
      offer(streak);
      return { right: s.right + (right ? 1 : 0), total: s.total + 1, streak };
    });
    if (right) {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      petals.current?.burst(r.left + r.width / 2, r.top, truth === "godan" ? "#fb923c" : "#60a5fa");
    }
  };

  const btn = (p: Pick) => {
    const state = !answer ? "idle" : p === truth ? "right" : p === answer ? "wrong" : "idle";
    return `flex-1 px-4 py-3 rounded-lg border text-base font-medium transition-colors ${
      state === "right"
        ? "border-green-400 bg-green-50 text-green-800 dark:border-[#a3be8c] dark:bg-[#a3be8c]/30 dark:text-[#eceff4]"
        : state === "wrong"
          ? "border-red-300 bg-red-50 text-red-700 dark:border-[#bf616a] dark:bg-[#bf616a]/20 dark:text-[#bf616a]"
          : "border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] hover:border-indigo-300 dark:hover:border-[#88c0d0]"
    }`;
  };

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">Godan or ichidan?</p>
        <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
          {score.right}/{score.total} · streak {score.streak}
          {best > 0 && ` · best ${best}`}
        </p>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <p lang="ja" className="text-4xl text-gray-900 dark:text-[#eceff4]">
          {verb.kanji}
        </p>
        <div className="min-w-0">
          <p lang="ja" className="text-sm text-gray-500 dark:text-[#81a1c1]">
            {verb.kana}
          </p>
          <p className="text-sm font-serif italic text-gray-600 dark:text-[#d8dee9] truncate">{verb.meaning.split(";")[0].replace(/\s*\([^)]*\)/g, "")}</p>
        </div>
        <Play kana={verb.kana} label={verb.kanji} fallback={dictAudio(verb)} />
      </div>
      <div className="mt-4 flex gap-3">
        <button type="button" className={btn("godan")} onClick={(e) => choose("godan", e)}>
          Godan
        </button>
        <button type="button" className={btn("ichidan")} onClick={(e) => choose("ichidan", e)}>
          Ichidan
        </button>
      </div>
      {answer && (
        <div className="mt-4 text-sm text-gray-700 dark:text-[#d8dee9] space-y-1.5">
          <p>
            <span lang="ja" className="text-lg text-gray-900 dark:text-[#eceff4]">
              {nai.kanji}
            </span>{" "}
            · <span lang="ja">{masu.kanji}</span> - not <span lang="ja" className="line-through decoration-red-400">{wrongNai.kanji}</span>
          </p>
          <p className="text-gray-500 dark:text-[#81a1c1]">
            {truth === "godan"
              ? "It ends in -iru/-eru, but it is godan: the る walks the row (ら り る れ ろ). Learn it as one of the exceptions."
              : "Ichidan, as -iru/-eru verbs usually are: drop る and add the ending."}
          </p>
          <button
            type="button"
            onClick={() => {
              setAnswer(null);
              setN((x) => x + 1);
            }}
            className="mt-1 inline-flex items-center px-3 py-1.5 rounded-md text-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
          >
            Next verb →
          </button>
        </div>
      )}
    </div>
  );
}
