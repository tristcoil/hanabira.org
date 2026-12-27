"use client";

/**
 * "More examples you can read (3)" - sentences from the bank that show this
 * grammar point, fewest unknown words first (Knowledge Everywhere
 * T-GRAMMARPOINT, JG-10). One collapsed muted line at rest; nothing at all
 * for guests, while loading, or when the bank has no match.
 */
import { useEffect, useState } from "react";
import { useUser } from "@/lib/localUser";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import PlayAudioButton from "@/components/PlayAudioButton";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { fetchBestSentences, type BankSentence } from "@/features/knowledge/sentenceBank";

export default function MoreGrammarExamples({ title, className = "" }: { title: string; className?: string }) {
  const { user } = useUser();
  const [rows, setRows] = useState<BankSentence[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!title) return;
    let live = true;
    (async () => {
      let token = "";
      try {
        token = pickBestToken(await fetchTokensCached());
      } catch {
        return;
      }
      if (!token) return;
      const found = await fetchBestSentences(token, { mode: "grammar", title, limit: 5 });
      if (live) setRows(found);
    })();
    return () => {
      live = false;
    };
  }, [user, title]);

  if (rows.length === 0) return null;
  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-700 dark:hover:text-[#88c0d0] transition-colors"
      >
        More examples you can read ({rows.length})
        <ChevronDownIcon className={`w-3.5 h-3.5 transform transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <ul className="mt-2 space-y-2">
          {rows.map((s, i) => (
            <li key={s.key ?? i} className="flex items-start gap-2">
              {s.audio && <PlayAudioButton audioSrc={s.audio} ariaLabel={`Play example ${i + 1}`} />}
              <div className="min-w-0">
                <p className="text-sm text-gray-800 dark:text-[#eceff4]" lang="ja">
                  {s.original}
                </p>
                {s.english && <p className="text-xs text-gray-500 dark:text-[#81a1c1]">{s.english}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
