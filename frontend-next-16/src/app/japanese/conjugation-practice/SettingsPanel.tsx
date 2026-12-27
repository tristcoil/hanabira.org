"use client";

import { useRef, useState } from "react";
import { ChevronDownIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { FORMS, FormId, formGloss } from "./conjugation";
import { ADJ_FORMS, AdjFormId, adjFormGloss } from "./adjectives";
import { AdjGroup, DEFAULT_SETTINGS, Level, Settings, VerbGroup, WordType, eligibleWords } from "./question";
import { ICON_BTN, PRIMARY_BTN, SECTION_LABEL, chipCls, useDialog } from "./ui";

interface Props {
  settings: Settings;
  onChange: (next: Settings) => void;
  weakVerbCount: number;
  weakFocus: boolean;
  onToggleWeakFocus: () => void;
  /** Verbs the learner knows or is learning (the "My verbs" focus). */
  myVerbCount: number;
  myFocus: boolean;
  onToggleMyFocus: () => void;
  weakSpots: { key: string; word: string; form: string }[];
  mastered: number;
  total: number;
  onApply: () => void;
  onReset: () => void;
  onClose: () => void;
}

const ALL_VERB_GROUPS: VerbGroup[] = ["godan", "ichidan", "irregular"];

/** "My verbs" needs a few verbs before it is a drill rather than a loop. */
const MIN_MY_VERBS = 5;

const PRESETS: { id: string; label: string; patch: Partial<Settings> }[] = [
  { id: "n5", label: "N5 basics", patch: { levels: ["N5"], wordType: "verbs", forms: DEFAULT_SETTINGS.forms, verbGroups: ALL_VERB_GROUPS } },
  { id: "teta", label: "て / た", patch: { wordType: "verbs", forms: ["te", "ta"] } },
  { id: "polite", label: "Polite set", patch: { wordType: "verbs", forms: ["masu", "masu_nai", "masu_ta", "masu_nakatta"] } },
  {
    id: "all",
    label: "Everything",
    patch: {
      levels: ["N5", "N4", "N3"],
      wordType: "both",
      forms: FORMS.map((f) => f.id),
      verbGroups: ALL_VERB_GROUPS,
      adjForms: ADJ_FORMS.map((f) => f.id),
      adjGroups: ["i", "na"],
    },
  },
];

const sameValue = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x) => b.includes(x)) : a === b;
const presetActive = (s: Settings, patch: Partial<Settings>) =>
  (Object.keys(patch) as (keyof Settings)[]).every((k) => sameValue(s[k], patch[k]));

const toggleIn = <T,>(list: T[], item: T): T[] | null => {
  const has = list.includes(item);
  if (has && list.length === 1) return null; // keep at least one selected
  return has ? list.filter((x) => x !== item) : [...list, item];
};

/** Practice scope: a bottom sheet on phones, a right-hand panel on desktop. */
export default function SettingsSheet({
  settings,
  onChange,
  weakVerbCount,
  weakFocus,
  onToggleWeakFocus,
  myVerbCount,
  myFocus,
  onToggleMyFocus,
  weakSpots,
  mastered,
  total,
  onApply,
  onReset,
  onClose,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, onClose);
  const advancedSelected = settings.forms.filter((id) => FORMS.find((f) => f.id === id)?.group === "advanced").length;
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Never allow a selection that leaves nothing to ask.
  const tryChange = (next: Settings) => {
    if (eligibleWords(next).length > 0) onChange(next);
  };
  const showVerbs = settings.wordType !== "adjectives";
  const showAdjs = settings.wordType !== "verbs";

  const formChip = (id: FormId, label: string, jp: string) => (
    <button
      type="button"
      key={id}
      aria-pressed={settings.forms.includes(id)}
      onClick={() => {
        const next = toggleIn<FormId>(settings.forms, id);
        if (next) tryChange({ ...settings, forms: next });
      }}
      title={formGloss(id, "to eat")}
      className={chipCls(settings.forms.includes(id))}
    >
      {label} <span lang="ja" className="opacity-70">{jp}</span>
    </button>
  );

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Practice settings">
      <div className="absolute inset-0 bg-black/40 dark:bg-black/60" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        className="conj-pop absolute inset-x-0 bottom-0 max-h-[85vh] flex flex-col rounded-t-2xl sm:inset-x-auto sm:right-0 sm:top-0 sm:bottom-0 sm:max-h-none sm:w-[26rem] sm:rounded-t-none sm:rounded-l-2xl bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2 sm:px-5 sm:pt-4 border-b border-gray-100 dark:border-[#4c566a]">
          <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">Practice settings</h2>
          <button type="button" onClick={onClose} aria-label="Close settings" data-autofocus className={ICON_BTN}>
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5 space-y-5">
          <div>
            <div className={SECTION_LABEL}>Quick start</div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  aria-pressed={presetActive(settings, p.patch)}
                  onClick={() => tryChange({ ...settings, ...p.patch })}
                  className={chipCls(presetActive(settings, p.patch))}
                >
                  <span lang="ja">{p.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className={SECTION_LABEL}>Practice</div>
            <div className="inline-flex p-1 rounded-lg bg-gray-50 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] gap-1">
              {(
                [
                  ["verbs", "Verbs"],
                  ["adjectives", "Adjectives"],
                  ["both", "Both"],
                ] as [WordType, string][]
              ).map(([t, label]) => (
                <button
                  type="button"
                  key={t}
                  aria-pressed={settings.wordType === t}
                  onClick={() => tryChange({ ...settings, wordType: t })}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    settings.wordType === t
                      ? "bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] shadow-sm"
                      : "text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className={SECTION_LABEL}>Level</div>
            <div className="flex flex-wrap gap-2">
              {(["N5", "N4", "N3"] as Level[]).map((l) => (
                <button
                  type="button"
                  key={l}
                  aria-pressed={settings.levels.includes(l)}
                  onClick={() => {
                    const next = toggleIn(settings.levels, l);
                    if (next) tryChange({ ...settings, levels: next });
                  }}
                  className={chipCls(settings.levels.includes(l))}
                >
                  JLPT {l}
                </button>
              ))}
            </div>
          </div>

          {showVerbs && (
            <div>
              <div className={SECTION_LABEL}>Verb groups</div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["godan", "Godan (u-verbs)"],
                    ["ichidan", "Ichidan (ru-verbs)"],
                    ["irregular", "Irregular する・来る"],
                  ] as [VerbGroup, string][]
                ).map(([g, label]) => (
                  <button
                    type="button"
                    key={g}
                    aria-pressed={settings.verbGroups.includes(g)}
                    onClick={() => {
                      const next = toggleIn(settings.verbGroups, g);
                      if (next) tryChange({ ...settings, verbGroups: next });
                    }}
                    className={chipCls(settings.verbGroups.includes(g))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {showAdjs && (
            <div>
              <div className={SECTION_LABEL}>Adjective types</div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["i", "い-adjectives (+ いい)"],
                    ["na", "な-adjectives"],
                  ] as [AdjGroup, string][]
                ).map(([g, label]) => (
                  <button
                    type="button"
                    key={g}
                    aria-pressed={settings.adjGroups.includes(g)}
                    onClick={() => {
                      const next = toggleIn(settings.adjGroups, g);
                      if (next) tryChange({ ...settings, adjGroups: next });
                    }}
                    className={chipCls(settings.adjGroups.includes(g))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {showVerbs && (
            <div>
              <div className={SECTION_LABEL}>Verb forms</div>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  {FORMS.filter((f) => f.group === "basics").map((f) => formChip(f.id, f.label, f.jp))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {FORMS.filter((f) => f.group === "intermediate").map((f) => formChip(f.id, f.label, f.jp))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  aria-expanded={showAdvanced}
                  className="inline-flex items-center gap-1 py-1 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                >
                  Advanced forms
                  {advancedSelected > 0 && <span className="text-xs text-gray-500 dark:text-[#81a1c1]">· {advancedSelected} on</span>}
                  <ChevronDownIcon className={`w-4 h-4 transition-transform ${showAdvanced ? "rotate-180" : ""}`} />
                </button>
                {showAdvanced && (
                  <div className="flex flex-wrap gap-2">
                    {FORMS.filter((f) => f.group === "advanced").map((f) => formChip(f.id, f.label, f.jp))}
                  </div>
                )}
              </div>
            </div>
          )}

          {showAdjs && (
            <div>
              <div className={SECTION_LABEL}>Adjective forms</div>
              <div className="flex flex-wrap gap-2">
                {ADJ_FORMS.map((f) => (
                  <button
                    type="button"
                    key={f.id}
                    aria-pressed={settings.adjForms.includes(f.id)}
                    onClick={() => {
                      const next = toggleIn<AdjFormId>(settings.adjForms, f.id);
                      if (next) tryChange({ ...settings, adjForms: next });
                    }}
                    title={`${f.jp} - ${adjFormGloss(f.id, "expensive")}`}
                    className={chipCls(settings.adjForms.includes(f.id))}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(weakVerbCount >= 3 || myVerbCount >= MIN_MY_VERBS) && showVerbs && (
            <div>
              <div className={SECTION_LABEL}>Focus</div>
              <div className="flex flex-wrap items-center gap-2">
                {weakVerbCount >= 3 && (
                  <button
                    type="button"
                    aria-pressed={weakFocus}
                    onClick={onToggleWeakFocus}
                    title="Drill only the verbs your reviews and quizzes flag as weak - level and group filters are ignored while this is on"
                    className={chipCls(weakFocus)}
                  >
                    Your weak verbs ({weakVerbCount})
                  </button>
                )}
                {myVerbCount >= MIN_MY_VERBS && (
                  <>
                    <button
                      type="button"
                      aria-pressed={myFocus}
                      onClick={onToggleMyFocus}
                      title="Drill only the verbs you know or are learning - level and group filters are ignored while this is on"
                      className={chipCls(myFocus)}
                    >
                      My verbs
                    </button>
                    <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{myVerbCount} of your verbs</span>
                  </>
                )}
              </div>
            </div>
          )}

          {weakSpots.length > 0 && (
            <div>
              <div className={SECTION_LABEL}>Your weak spots</div>
              <div className="flex flex-wrap items-center gap-2">
                {weakSpots.map((w) => (
                  <span
                    key={w.key}
                    lang="ja"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-sm bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]"
                  >
                    {w.word} {w.form}
                  </span>
                ))}
                <span className="text-xs text-gray-500 dark:text-[#81a1c1]">come up more often until you nail them</span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5 border-t border-gray-100 dark:border-[#4c566a] pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" onClick={onApply} className={`${PRIMARY_BTN} px-4 py-2.5 text-sm`}>
            Apply &amp; new round
          </button>
          <span className="text-xs text-gray-500 dark:text-[#81a1c1] text-right">
            {mastered}/{total} mastered ·{" "}
            <button
              type="button"
              onClick={onReset}
              className="py-2 hover:text-red-600 dark:hover:text-[#bf616a] transition-colors"
            >
              Reset
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
