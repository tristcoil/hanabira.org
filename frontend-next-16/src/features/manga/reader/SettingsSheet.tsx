"use client";

// Reader settings in three groups, each saying what it does. The confidence
// slider and badges of the old drawer are gone: mokuro reports no confidence,
// so every block carried a made-up 95 and neither control ever did anything.

import type { ReactNode } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import type { BoxMode, FitMode, FuriganaSetting, HighlightTheme, SpreadMode } from "../types";
import { useReader } from "./store";
import { Segmented, Toggle } from "./ui";

const SWATCH: Record<HighlightTheme, string> = {
  yellow: "bg-yellow-400",
  blue: "bg-sky-400",
  green: "bg-emerald-400",
  pink: "bg-pink-400",
  red: "bg-orange-400",
};

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2.5">
      <div className="min-w-0">
        <p className="text-sm text-gray-800 dark:text-[#eceff4]">{label}</p>
        {hint && <p className="text-xs text-gray-500 dark:text-[#81a1c1]">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="px-5 py-3">
      <h3 className="text-base font-semibold text-gray-900 dark:text-[#eceff4]">{title}</h3>
      <div className="divide-y divide-gray-100 dark:divide-[#434c5e]">{children}</div>
    </section>
  );
}

export default function SettingsSheet() {
  const open = useReader((s) => s.settingsOpen);
  const settings = useReader((s) => s.settings);
  const update = useReader((s) => s.updateSettings);
  if (!open) return null;
  const close = () => useReader.getState().set({ settingsOpen: false });

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Reader settings">
      <div className="absolute inset-0 bg-gray-500/75 dark:bg-black/80" onClick={close} aria-hidden="true" />
      <div className="relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-[#3b4252] sm:max-w-lg sm:rounded-xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-[#4c566a]">
          <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">Settings</h2>
          <button type="button" onClick={close} aria-label="Close" className="text-gray-400 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto pb-2">
          <Group title="Reading">
            <Row label="Direction" hint="Manga reads right to left">
              <Segmented<string>
                label="Reading direction"
                value={settings.rtl ? "rtl" : "ltr"}
                options={[{ value: "rtl", label: "Right to left" }, { value: "ltr", label: "Left to right" }]}
                onChange={(v) => update({ rtl: v === "rtl" })}
              />
            </Row>
            <Row label="Pages" hint="Auto shows two pages on a wide screen">
              <Segmented<SpreadMode>
                label="Page layout"
                value={settings.spread}
                options={[{ value: "auto", label: "Auto" }, { value: "single", label: "One" }, { value: "double", label: "Two" }]}
                onChange={(v) => update({ spread: v })}
              />
            </Row>
            {settings.spread !== "single" && (
              <Row label="Cover on its own" hint="Pairs pages 2-3, 4-5 so spreads line up">
                <Toggle label="Cover on its own" checked={settings.coverAlone} onChange={(v) => update({ coverAlone: v })} />
              </Row>
            )}
            <Row label="Fit">
              <Segmented<FitMode>
                label="Fit"
                value={settings.fit}
                options={[
                  { value: "page", label: "Page" },
                  { value: "width", label: "Width" },
                  { value: "height", label: "Height" },
                  { value: "original", label: "Actual size" },
                ]}
                onChange={(v) => update({ fit: v })}
              />
            </Row>
          </Group>

          <Group title="Text boxes">
            <Row label="Show the boxes" hint="Every bubble can be tapped either way">
              <Segmented<BoxMode>
                label="Show text boxes"
                value={settings.boxes}
                options={[{ value: "hover", label: "On hover" }, { value: "always", label: "Always" }, { value: "never", label: "Never" }]}
                onChange={(v) => update({ boxes: v })}
              />
            </Row>
            {settings.boxes === "always" && (
              <Row label="Colour">
                <div className="flex gap-1.5" role="radiogroup" aria-label="Box colour">
                  {(Object.keys(SWATCH) as HighlightTheme[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={settings.highlight === t}
                      aria-label={t}
                      onClick={() => update({ highlight: t })}
                      className={`h-6 w-6 rounded-full border-2 ${SWATCH[t]} ${
                        settings.highlight === t ? "border-gray-800 dark:border-[#eceff4]" : "border-transparent opacity-60 hover:opacity-100"
                      }`}
                    />
                  ))}
                </div>
              </Row>
            )}
            <Row label="Text on hover" hint="A tooltip with the line - turn off if it gets in the way of Yomitan or 10ten">
              <Toggle label="Text on hover" checked={settings.hoverText} onChange={(v) => update({ hoverText: v })} />
            </Row>
          </Group>

          <Group title="Learning">
            <Row label="Furigana" hint="Smart shows readings only over kanji you don't know yet">
              <Segmented<FuriganaSetting>
                label="Furigana"
                value={settings.furigana}
                options={[{ value: "smart", label: "Smart" }, { value: "all", label: "All" }, { value: "off", label: "Off" }]}
                onChange={(v) => update({ furigana: v })}
              />
            </Row>
            <Row label="Mark i+1 bubbles" hint="A green dot on bubbles with exactly one new word">
              <Toggle label="Mark i+1 bubbles" checked={settings.iPlusOne} onChange={(v) => update({ iPlusOne: v })} />
            </Row>
            <Row label="Anki" hint="Add to Anki from the card dialog, and put a panel on your newest Anki card. Needs Anki with AnkiConnect - your browser may ask to let this site reach it.">
              <Toggle label="Anki" checked={settings.anki} onChange={(v) => update({ anki: v })} />
            </Row>
            <>
                <Row label="Read new pages automatically" hint="Pages without text are read as you open them - uses your daily pages">
                  <Toggle label="Read new pages automatically" checked={settings.autoOcr} onChange={(v) => update({ autoOcr: v })} />
                </Row>
                <Row label="Keep your shelf on every device" hint="Titles, positions, text and word lists - never page images">
                  <Toggle label="Sync library" checked={settings.sync} onChange={(v) => update({ sync: v })} />
                </Row>
              </>
          </Group>
        </div>
      </div>
    </div>
  );
}
