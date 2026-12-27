"use client";

import { useEffect, useRef, useState } from "react";
import { Cog6ToothIcon } from "@heroicons/react/24/outline";
import { useEpubStore, READER_THEMES, type ReaderSettings } from "@/features/epub/store";
import { isEncounterSyncEnabled, setEncounterSyncEnabled } from "@/features/knowledge/encounterSync";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-xs font-medium text-gray-600 dark:text-[#d8dee9]">{label}</span>
      <div className="flex items-center gap-1">{children}</div>
    </div>
  );
}

function Seg<T extends string | boolean>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { label: string; value: T }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-md border border-gray-200 dark:border-[#4c566a] overflow-hidden text-[11px]">
      {options.map((o) => (
        <button
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={`px-2 py-1 font-medium transition-colors ${
            value === o.value
              ? "bg-[#5e81ac] dark:bg-[#5e81ac] text-white"
              : "bg-white dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function EpubSettingsMenu() {
  const settings = useEpubStore((s) => s.settings);
  const setSetting = useEpubStore((s) => s.setSetting);
  const [open, setOpen] = useState(false);
  // Privacy toggle for the §5.2 exposure log - lives in localStorage (shared
  // with the video producer), not in reader settings.
  const [syncEncounters, setSyncEncounters] = useState(true);
  useEffect(() => setSyncEncounters(isEncounterSyncEnabled()), []);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const set = <K extends keyof ReaderSettings>(k: K) => (v: ReaderSettings[K]) => setSetting(k, v);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Reader settings"
        title="Reader settings"
        className="p-2 rounded-lg text-gray-500 dark:text-[#d8dee9] hover:bg-white dark:hover:bg-[#434c5e] hover:text-gray-700 dark:hover:text-[#eceff4] transition-colors"
      >
        <Cog6ToothIcon className="h-4 w-4" />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 z-50 rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] shadow-xl p-3 divide-y divide-gray-100 dark:divide-[#434c5e]">
          <Row label="Parser">
            <Seg
              value={settings.engine}
              onChange={set("engine")}
              options={[
                { label: "MeCab", value: "mecab" },
                { label: "Ichiran", value: "ichiran" },
                { label: "Furigana", value: "furigana" },
              ]}
            />
          </Row>
          <div className="py-2">
            <span className="text-xs font-medium text-gray-600 dark:text-[#d8dee9]">Theme</span>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {READER_THEMES.map((t) => {
                const active = settings.theme === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setSetting("theme", t.value)}
                    title={t.label}
                    aria-label={`${t.label} theme`}
                    className={`flex items-center gap-1.5 rounded-lg border px-1.5 py-1.5 text-[10px] font-medium transition-colors ${
                      active
                        ? "border-[#5e81ac] dark:border-[#88c0d0] ring-1 ring-[#5e81ac] dark:ring-[#88c0d0] text-gray-900 dark:text-[#eceff4]"
                        : "border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="flex-shrink-0 h-4 w-4 rounded-full border border-black/10 dark:border-white/10 flex items-center justify-center overflow-hidden"
                      style={
                        t.value === "auto"
                          ? { background: "linear-gradient(135deg,#fbfaf8 50%,#1f2430 50%)" }
                          : { backgroundColor: t.bg }
                      }
                    >
                      {t.value !== "auto" && (
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: t.accent || t.fg }}
                        />
                      )}
                    </span>
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <Row label="Font">
            <Seg
              value={settings.fontFamily}
              onChange={set("fontFamily")}
              options={[
                { label: "Default", value: "default" },
                { label: "明朝", value: "mincho" },
                { label: "ゴシック", value: "gothic" },
              ]}
            />
          </Row>
          <Row label="Text size">
            <Seg
              value={settings.fontSize}
              onChange={set("fontSize")}
              options={[
                { label: "S", value: "small" },
                { label: "M", value: "medium" },
                { label: "L", value: "large" },
                { label: "XL", value: "xlarge" },
              ]}
            />
          </Row>
          <Row label="Line spacing">
            <Seg
              value={settings.lineHeight}
              onChange={set("lineHeight")}
              options={[
                { label: "1", value: "normal" },
                { label: "2", value: "relaxed" },
                { label: "3", value: "loose" },
              ]}
            />
          </Row>
          <Row label="Layout">
            <Seg
              value={settings.layout}
              onChange={set("layout")}
              options={[
                { label: "Pages", value: "paged" },
                { label: "Scroll", value: "scroll" },
              ]}
            />
          </Row>
          <Row label="Page width">
            <Seg
              value={settings.pageWidth}
              onChange={set("pageWidth")}
              options={[
                { label: "A4", value: "a4" },
                { label: "Wide", value: "wide" },
                { label: "Full", value: "full" },
              ]}
            />
          </Row>
          <Row label="Flowing prose">
            <Seg
              value={settings.proseFlow}
              onChange={set("proseFlow")}
              options={[
                { label: "On", value: true },
                { label: "Off", value: false },
              ]}
            />
          </Row>
          <Row label="Show furigana">
            <Seg
              value={settings.showFurigana}
              onChange={set("showFurigana")}
              options={[
                { label: "On", value: true },
                { label: "Off", value: false },
              ]}
            />
          </Row>
          {settings.engine === "furigana" && (
            <Row label="Vertical (縦書き)">
              <Seg
                value={settings.vertical}
                onChange={set("vertical")}
                options={[
                  { label: "On", value: true },
                  { label: "Off", value: false },
                ]}
              />
            </Row>
          )}
          <div>
            <Row label="Sync word encounters">
              <Seg
                value={syncEncounters}
                onChange={(v) => {
                  setSyncEncounters(v);
                  setEncounterSyncEnabled(v);
                }}
                options={[
                  { label: "On", value: true },
                  { label: "Off", value: false },
                ]}
              />
            </Row>
            <p className="pb-1 text-[10px] leading-snug text-gray-400 dark:text-[#81a1c1]">
              Only dictionary words + counts sync to your profile - never book text.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
