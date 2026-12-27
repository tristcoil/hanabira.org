"use client";

/**
 * Account > Your data > Export to Anki: every deck the learner holds, per
 * language, each downloadable as an .apkg with its pictures and audio. The
 * same export sits on each tile of the flashcards page; this is the one
 * place that lists them all. Collapsed until asked for.
 */

import { useId, useState } from "react";
import { ArrowDownTrayIcon, ArrowUpTrayIcon } from "@heroicons/react/24/outline";
import { useSrsDue } from "@/hooks/useSrsDue";
import { useStudyLang } from "@/lib/studyLangPref";
import { LANG_NAME, STUDY_LANGS, type StudyLang } from "@/lib/studyLang";
import { useMiningSummary } from "@/components/flashcards/useMiningSummary";
import { ankiDeckOptions, ankiSpecKey, useAnkiExport, type AnkiDeckOption } from "@/components/flashcards/ankiExport";
import { JapaneseFlagIcon } from "@/components/ui/FlagIcons";
import Row from "../shared/Row";
import { focusRing, iconBtn, muted, primaryText, secondaryBtn, selected } from "../shared/ui";

const MINING_LANG = { ja: "jp" } as const;
const FLAG: Record<StudyLang, React.ReactNode> = {
  ja: <JapaneseFlagIcon size={16} />,
};

function DeckList({ lang }: { lang: StudyLang }) {
  const mining = useMiningSummary(MINING_LANG[lang], true);
  const { data: srs, loading } = useSrsDue();
  const { exportDeck, busyKey } = useAnkiExport();
  const options = ankiDeckOptions(MINING_LANG[lang], mining.decks, srs?.tags);
  const waiting = (!mining.decks && !mining.failed) || (loading && !srs);

  if (options.length === 0) {
    return (
      <p className={`py-2 text-sm italic ${muted}`}>
        {waiting ? "Loading your decks…" : `No ${LANG_NAME[lang]} cards yet - decks you study on the flashcards page appear here.`}
      </p>
    );
  }

  const groups = new Map<string, AnkiDeckOption[]>();
  for (const o of options) groups.set(o.group, [...(groups.get(o.group) ?? []), o]);

  return (
    <div className="space-y-3">
      {Array.from(groups, ([group, rows]) => (
        <div key={group}>
          <h3 className={`mb-1 text-xs font-semibold ${muted}`}>{group}</h3>
          <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 dark:divide-[#4c566a] dark:border-[#4c566a]">
            {rows.map(({ spec, label, count }) => {
              const busy = busyKey === ankiSpecKey(spec);
              return (
                <li key={ankiSpecKey(spec)} className="flex items-center gap-3 py-1 pl-3 pr-1">
                  <span className={`min-w-0 flex-1 truncate text-sm ${primaryText}`}>{label}</span>
                  <span className={`shrink-0 text-xs ${muted}`}>
                    {count.toLocaleString()} {count === 1 ? "card" : "cards"}
                  </span>
                  <button
                    type="button"
                    onClick={() => void exportDeck(spec)}
                    disabled={busyKey !== null}
                    aria-label={busy ? `Preparing ${spec.deck}` : `Export ${spec.deck} to Anki`}
                    title="Download .apkg"
                    className={`${iconBtn} disabled:cursor-wait disabled:opacity-60`}
                  >
                    <ArrowDownTrayIcon className={`h-4 w-4 ${busy ? "animate-pulse" : ""}`} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default function AnkiExport() {
  const id = useId();
  const studyLang = useStudyLang();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<StudyLang | null>(null);
  const lang = picked ?? studyLang ?? "ja";

  return (
    <div>
      <Row
        icon={ArrowUpTrayIcon}
        title="Export to Anki"
        subtitle="Any deck, with its pictures and audio"
        className="sm:px-6"
        action={
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={`${id}-decks`}
            className={secondaryBtn}
          >
            {open ? "Close" : "Choose…"}
          </button>
        }
      />
      {open && (
        <div id={`${id}-decks`} className="space-y-3 pb-4 pl-4 pr-4 sm:pl-[4.5rem] sm:pr-6">
          <div role="group" aria-label="Language" className="flex gap-1">
            {STUDY_LANGS.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setPicked(l)}
                aria-pressed={l === lang}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${focusRing} ${
                  l === lang
                    ? selected
                    : "text-gray-600 hover:bg-gray-100 dark:text-[#81a1c1] dark:hover:bg-[#434c5e]"
                }`}
              >
                {FLAG[l]}
                {LANG_NAME[l]}
              </button>
            ))}
          </div>
          <DeckList key={lang} lang={lang} />
          <p className={`text-xs ${muted}`}>
            Opens in Anki desktop, AnkiDroid and AnkiMobile. Cards arrive as new cards; exporting a deck again updates
            them in Anki instead of adding duplicates. Each deck also has an Anki button on its flashcards tile.
          </p>
        </div>
      )}
    </div>
  );
}
