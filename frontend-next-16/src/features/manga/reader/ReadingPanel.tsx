"use client";

// The reading panel: closed until a bubble is tapped. Beside the page on a wide
// screen, a sheet from the bottom on a phone (peeking at 40% so the page stays
// readable, dragged up for the rest). Two tabs - the bubble in hand, and the
// words of the whole volume.
//
// The bubble card is built around one thing: the line itself, with readings
// where the reader needs them. Under it, one row of chips (words, grammar,
// dialect) and one row of actions. Everything else is a tap deeper.

import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import parse from "html-react-parser";
import {
  XMarkIcon,
  SpeakerWaveIcon,
  EllipsisHorizontalIcon,
  ClipboardDocumentIcon,
  PencilSquareIcon,
  ArrowPathIcon,
  ForwardIcon,
  BackwardIcon,
  InformationCircleIcon,
  PaperClipIcon,
  ArrowTopRightOnSquareIcon,
} from "@heroicons/react/24/outline";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { useDossier } from "@/components/knowledge/DossierProvider";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import { isCarded } from "@/features/grammarpoint/grammarCaption";
import { LEX_STATE_META } from "@/features/knowledge/stateStyles";
import { ankiAvailable } from "../anki";
import { canSpeak, playWord, speakJapanese } from "../speech";
import type { GrammarHint } from "../grammarHints";
import type { OcrBlock, SegToken } from "../types";
import VolumeVocabPanel from "../VolumeVocabPanel";
import { useBubbleAnalysis } from "./useBubble";
import { SHEET_PEEK } from "./PageView";
import { useReader } from "./store";
import { MenuItem, Popover } from "./ui";
import { attachPanelToAnki, markWord, mineAll, mineBubble, mineRow, mineToken } from "./mining";
import { analyseVolume, explainVocab, stopAnalysis } from "./vocab";
import { replaceBlockText } from "./ocr";
import { stepBubble } from "./pageTools";

const SECONDARY_BTN =
  "inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a]";
const PRIMARY_BTN =
  "inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1] dark:focus:ring-[#88c0d0] dark:focus:ring-offset-[#3b4252]";
const ICON_BTN =
  "inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-[#81a1c1] dark:hover:bg-[#434c5e] dark:hover:text-[#88c0d0]";

const loggedLookups = new Set<string>();

function renderMarkdown(text: string) {
  return text.split("\n").map((line, i) => {
    if (!line.trim()) return <br key={i} />;
    if (/^\*\*[^*]+\*\*$/.test(line.trim())) {
      return (
        <p key={i} className="mt-2 text-sm font-semibold text-gray-900 first:mt-0 dark:text-[#eceff4]">
          {line.replace(/\*\*/g, "")}
        </p>
      );
    }
    const parts = line.split(/\*\*([^*]+)\*\*/);
    return (
      <p key={i} className="text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]">
        {parts.map((p, j) => j % 2 === 1 ? <strong key={j} className="font-semibold text-gray-900 dark:text-[#eceff4]">{p}</strong> : p)}
      </p>
    );
  });
}

/** A grammar hint's point title (its key is "grammar:<title>"). */
function grammarTitleOf(h: GrammarHint): string {
  return h.key.startsWith("grammar:") ? h.key.slice("grammar:".length) : "";
}

type Active = { kind: "word"; tok: SegToken; dialect?: GrammarHint } | { kind: "hint"; hint: GrammarHint } | null;

function WordDetail({ tok, dialect, page, block, translation }: { tok: SegToken; dialect?: GrammarHint; page: number; block: OcrBlock; translation: string }) {
  const key = tok.dictionary || tok.text;
  const status = useReader((s) => s.lexStates[key]);
  const dossier = useDossier();
  return (
    <div className="border-t border-gray-100 px-4 py-3 dark:border-[#434c5e]">
      <div className="flex items-center gap-2">
        <span lang="ja" className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">{tok.dictionary || tok.text}</span>
        {(tok.dictionaryReading || tok.reading) && (tok.dictionaryReading || tok.reading) !== (tok.dictionary || tok.text) && (
          <span lang="ja" className="text-sm text-gray-500 dark:text-[#81a1c1]">{tok.dictionaryReading || tok.reading}</span>
        )}
        {status && status.s > 0 && (
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${LEX_STATE_META[status.s].chip}`}>{LEX_STATE_META[status.s].label}</span>
        )}
        <span className="flex-1" />
        <button type="button" onClick={() => playWord(tok.dictionary || tok.text)} className={ICON_BTN} aria-label={`Hear ${tok.dictionary || tok.text}`}>
          <SpeakerWaveIcon className="h-4 w-4" />
        </button>
        {status && (
          <button type="button" onClick={() => dossier.open(key, "ja")} className={ICON_BTN} aria-label="Everything about this word">
            <InformationCircleIcon className="h-4 w-4" />
          </button>
        )}
      </div>
      {dialect ? (
        <p className="mt-1 text-sm text-gray-700 dark:text-[#d8dee9]">
          <span className="mr-1.5 rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-medium text-orange-700 dark:bg-[#d08770]/30 dark:text-[#d08770]">{dialect.region}</span>
          {dialect.gloss}
          <span className="mt-0.5 block text-xs text-gray-500 dark:text-[#81a1c1]">{dialect.detail}</span>
        </p>
      ) : tok.meanings.length > 0 ? (
        <p className="mt-1 text-sm text-gray-700 dark:text-[#d8dee9]">{tok.meanings.slice(0, 3).join(" · ")}</p>
      ) : (
        <p className="mt-1 text-sm italic text-gray-500 dark:text-[#81a1c1]">No dictionary meaning for this form.</p>
      )}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => mineToken(tok, page, block, translation)} className={PRIMARY_BTN}>
          + Card
        </button>
        <button type="button" onClick={() => void markWord(key, tok.text, "seen")} className={SECONDARY_BTN}>
          Seen
        </button>
        <button type="button" onClick={() => void markWord(key, tok.text, "known")} className={SECONDARY_BTN}>
          Known
        </button>
      </div>
    </div>
  );
}

function HintDetail({ hint }: { hint: GrammarHint }) {
  return (
    <div className="border-t border-gray-100 px-4 py-3 dark:border-[#434c5e]">
      <div className="flex items-center gap-2">
        <span lang="ja" className="text-base font-medium text-gray-900 dark:text-[#eceff4]">{hint.label}</span>
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
            hint.kind === "grammar"
              ? "bg-purple-50 text-purple-700 dark:bg-[#b48ead]/30 dark:text-[#b48ead]"
              : "bg-orange-50 text-orange-700 dark:bg-[#d08770]/30 dark:text-[#d08770]"
          }`}
        >
          {hint.kind === "grammar" ? (hint.level ? hint.level.replace("JLPT_", "") : "Grammar") : hint.region}
        </span>
      </div>
      <p className="mt-1 text-sm text-gray-700 dark:text-[#d8dee9]">{hint.gloss}</p>
      {hint.detail && <p lang="ja" className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">{hint.detail}</p>}
      {hint.href && (
        <a href={hint.href} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-800 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]">
          Open the lesson <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
        </a>
      )}
    </div>
  );
}

function BubbleCard({ page, block }: { page: number; block: OcrBlock }) {
  const a = useBubbleAnalysis(block.text);
  const lexStates = useReader((s) => s.lexStates);
  // The learner's grammar deck: one shared request for every bubble; none signed out.
  const grammar = useGrammarStatus("ja");
  const [active, setActive] = useState<Active>(null);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(block.text);
  const [anki, setAnki] = useState(false);
  const ankiOn = useReader((s) => s.settings.anki);

  useEffect(() => {
    setActive(null);
    setEditing(false);
    setDraft(block.text);
  }, [block]);

  useEffect(() => {
    if (!ankiOn) {
      setAnki(false);
      return;
    }
    let cancelled = false;
    void ankiAvailable().then((ok) => { if (!cancelled) setAnki(ok); });
    return () => { cancelled = true; };
  }, [ankiOn]);

  const covering = useMemo(() => {
    const map = new Map<string, GrammarHint>();
    for (const h of a.dialect) for (const c of h.covers ?? []) map.set(c, h);
    return map;
  }, [a.dialect]);

  const tapWord = (tok: SegToken) => {
    const next: Active = active?.kind === "word" && active.tok === tok ? null : { kind: "word", tok, dialect: covering.get(tok.text) };
    setActive(next);
    const key = tok.dictionary || tok.text;
    if (next && !loggedLookups.has(key)) {
      loggedLookups.add(key);
      try { vocabularyActivityLogger.logLookup(key); } catch { /* logging never breaks the panel */ }
    }
  };

  const hints = [...a.grammar, ...a.dialect];

  return (
    <div>
      {/* The line - the bonsai of this panel. */}
      <div className="flex items-start gap-2 px-4 pb-3 pt-4">
        {editing ? (
          <div className="flex-1">
            <textarea
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              lang="ja"
              aria-label="Correct the text of this bubble"
              className="block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 focus:border-indigo-500 focus:ring-indigo-500 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:focus:border-[#88c0d0] dark:focus:ring-[#88c0d0]"
            />
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => { replaceBlockText(page, block, draft); setEditing(false); }} className={PRIMARY_BTN}>
                Save text
              </button>
              <button type="button" onClick={() => { setEditing(false); setDraft(block.text); }} className={SECONDARY_BTN}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <p lang="ja" className="flex-1 text-xl leading-loose text-gray-900 dark:text-[#eceff4] [&_rt]:text-[0.55em] [&_rt]:text-gray-500 dark:[&_rt]:text-[#81a1c1]">
            {a.furigana ? parse(a.furigana) : block.text}
          </p>
        )}
        {!editing && canSpeak() && (
          <button type="button" onClick={() => speakJapanese(block.text)} className={`${ICON_BTN} mt-1`} aria-label="Hear this line">
            <SpeakerWaveIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Words, grammar and dialect - one row. */}
      <div className="flex flex-wrap gap-1.5 px-4 pb-3">
        {a.segLoading && <p className="text-xs italic text-gray-500 dark:text-[#81a1c1]">Finding the words…</p>}
        {!a.segLoading && a.segError && (
          <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
            {a.segError}.{" "}
            <button type="button" onClick={a.resegment} className="underline hover:text-gray-700 dark:hover:text-[#d8dee9]">Try again</button>
          </p>
        )}
        {a.tokens.map((tok, i) => {
          const dialect = covering.get(tok.text);
          const state = lexStates[tok.dictionary || tok.text];
          const isActive = active?.kind === "word" && active.tok === tok;
          return (
            <button
              key={`${tok.text}:${i}`}
              type="button"
              onClick={() => tapWord(tok)}
              aria-pressed={isActive}
              className={`relative inline-flex flex-col items-center rounded-md border px-2 py-1 transition-colors ${
                isActive
                  ? "border-indigo-400 bg-indigo-50 dark:border-[#88c0d0] dark:bg-[#5e81ac]/30"
                  : "border-gray-200 bg-white hover:border-indigo-300 hover:bg-gray-50 dark:border-[#4c566a] dark:bg-[#2e3440] dark:hover:border-[#5e81ac]"
              }`}
            >
              {state && state.s > 0 && (
                <span aria-hidden="true" className={`absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full ${LEX_STATE_META[state.s].dot}`} />
              )}
              {tok.reading && tok.reading !== tok.text ? (
                <span lang="ja" className="text-[10px] leading-none text-gray-500 dark:text-[#81a1c1]">{tok.reading}</span>
              ) : (
                <span className="text-[10px] leading-none">&nbsp;</span>
              )}
              <span lang="ja" className="text-sm font-medium leading-tight text-gray-900 dark:text-[#eceff4]">{tok.text}</span>
              <span className={`max-w-[6.5rem] truncate text-[10px] leading-tight ${dialect ? "text-orange-700 dark:text-[#d08770]" : "text-gray-500 dark:text-[#81a1c1]"}`}>
                {dialect ? dialect.gloss : tok.meanings[0]?.split(";")[0].trim() ?? ""}
              </span>
            </button>
          );
        })}
        {hints.map((h) => {
          const isActive = active?.kind === "hint" && active.hint.key === h.key;
          return (
            <button
              key={h.key}
              type="button"
              onClick={() => setActive(isActive ? null : { kind: "hint", hint: h })}
              aria-pressed={isActive}
              title={h.gloss}
              className={`inline-flex items-center gap-1 self-center rounded-md px-2 py-1 text-xs transition-shadow ${
                h.kind === "grammar"
                  ? "bg-purple-50 text-purple-700 dark:bg-[#b48ead]/30 dark:text-[#b48ead]"
                  : "bg-orange-50 text-orange-700 dark:bg-[#d08770]/30 dark:text-[#d08770]"
              } ${isActive ? "ring-2 ring-current" : ""}`}
            >
              {h.kind === "grammar" && isCarded(grammar.get(grammarTitleOf(h))) && (
                <GrammarStateDot title={grammarTitleOf(h)} lang="ja" point={grammar.get(grammarTitleOf(h)) ?? null} />
              )}
              <span lang="ja" className="font-medium">{h.label}</span>
              <span className="opacity-70">{h.kind === "grammar" ? (h.level ? h.level.replace("JLPT_", "") : "") : h.region}</span>
            </button>
          );
        })}
      </div>

      {active?.kind === "word" && <WordDetail tok={active.tok} dialect={active.dialect} page={page} block={block} translation={a.translation} />}
      {active?.kind === "hint" && <HintDetail hint={active.hint} />}

      {/* One row of actions. */}
      <div className="flex items-center gap-2 border-t border-gray-100 px-4 py-3 dark:border-[#434c5e]">
        <button type="button" onClick={a.translate} disabled={a.translating} className={SECONDARY_BTN}>
          {a.translating ? "Translating…" : "Translate"}
        </button>
        <button type="button" onClick={a.explain} disabled={a.explaining} className={SECONDARY_BTN}>
          {a.explaining ? "Explaining…" : "Grammar"}
        </button>
        <span className="flex-1" />
        {anki && (
          <button
            type="button"
            onClick={() => void attachPanelToAnki(page, block)}
            className={ICON_BTN}
            aria-label="Add this panel to your newest Anki card"
            title="Add this panel to your newest Anki card"
          >
            <PaperClipIcon className="h-4 w-4" />
          </button>
        )}
        {/* One primary action per panel: with a word open, its card is the one. */}
        <button
          type="button"
          onClick={() => mineBubble(page, block, a.translation)}
          className={active?.kind === "word" ? SECONDARY_BTN : PRIMARY_BTN}
          title="A card for the whole line"
        >
          {active?.kind === "word" ? "Sentence card" : "+ Card"}
        </button>
        <div className="relative">
          <button type="button" onClick={() => setMenu((v) => !v)} className={ICON_BTN} aria-label="More for this bubble" data-popover-anchor="">
            <EllipsisHorizontalIcon className="h-5 w-5" />
          </button>
          <Popover open={menu} onClose={() => setMenu(false)} label="More for this bubble" placement="above" className="w-56">
            <MenuItem icon={ClipboardDocumentIcon} label="Copy the text" onClick={() => { void navigator.clipboard?.writeText(block.text); setMenu(false); }} />
            <MenuItem icon={PencilSquareIcon} label="Correct the text" onClick={() => { setEditing(true); setMenu(false); }} />
            <MenuItem icon={ArrowPathIcon} label="Split the words again" onClick={() => { a.resegment(); setMenu(false); }} />
            <MenuItem icon={BackwardIcon} label="Previous bubble" onClick={() => { setMenu(false); stepBubble(-1); }} />
            <MenuItem icon={ForwardIcon} label="Next bubble" onClick={() => { setMenu(false); stepBubble(1); }} />
          </Popover>
        </div>
      </div>

      {(a.translation || a.explanation) && (
        <div className="space-y-3 border-t border-gray-100 px-4 py-3 dark:border-[#434c5e]">
          {a.translation && <p className="text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]">{a.translation}</p>}
          {a.explanation && <div className="space-y-0.5">{renderMarkdown(a.explanation)}</div>}
        </div>
      )}

    </div>
  );
}


function EmptyBubble() {
  const current = useReader((s) => s.current);
  const translation = useReader((s) => s.pageTranslations[s.selection?.page ?? s.current]);
  const hasText = useReader((s) => Boolean(s.ocr[s.current]?.length));
  const touch = useReader((s) => s.viewport.touch);
  return (
    <div className="space-y-5 px-4 py-5">
      <p className="text-sm italic text-gray-500 dark:text-[#81a1c1]">Tap a speech bubble to read it.</p>
      {hasText && (
        <button type="button" onClick={() => stepBubble(1)} className={SECONDARY_BTN}>
          <ForwardIcon className="h-4 w-4" /> Read bubble by bubble {!touch && <span className="text-xs text-gray-400 dark:text-[#81a1c1]">Space</span>}
        </button>
      )}
      {translation && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-gray-500 dark:text-[#81a1c1]">Page {current + 1} translated - the numbers match the bubbles</p>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]">{translation}</pre>
        </div>
      )}
    </div>
  );
}

function WordsTab() {
  const s = useReader(
    useShallow((st) => ({
      vocab: st.vocab,
      vocabPagesCount: st.vocabPagesCount,
      ocrPages: Object.keys(st.ocr).length,
      analysing: st.analysing,
      batchSaving: st.batchSaving,
      savedWords: st.savedWords,
      lexStates: st.lexStates,
      vocabNotes: st.vocabNotes,
      explaining: st.explaining,
      idToken: st.auth.idToken,
    }))
  );
  return (
    <VolumeVocabPanel
      entries={s.vocab}
      analysedPages={s.vocabPagesCount}
      ocrPages={s.ocrPages}
      analysing={s.analysing}
      onAnalyse={() => { void analyseVolume(); }}
      onStopAnalyse={stopAnalysis}
      onJump={(p) => useReader.getState().goTo(p)}
      onMine={mineRow}
      onMineAll={(rows) => { void mineAll(rows); }}
      onMarkKnown={(row) => { void markWord(row.w, row.w, "known"); }}
      batchSaving={s.batchSaving}
      savedWords={s.savedWords}
      stateOverrides={s.lexStates}
      notes={s.vocabNotes}
      explaining={s.explaining}
      onExplain={(words) => { void explainVocab(words); }}
      idToken={s.idToken}
    />
  );
}

function PanelBody() {
  const tab = useReader((s) => s.panel.tab);
  const selection = useReader((s) => s.selection);
  const translation = useReader((s) => s.selection ? s.pageTranslations[s.selection.page] : undefined);
  if (tab === "words") return <WordsTab />;
  return (
    <>
      {selection ? <BubbleCard key={`${selection.page}`} page={selection.page} block={selection.block} /> : <EmptyBubble />}
      {selection && translation && (
        <details className="border-t border-gray-100 px-4 py-3 dark:border-[#434c5e]">
          <summary className="cursor-pointer text-xs font-medium text-gray-500 hover:text-gray-700 dark:text-[#81a1c1] dark:hover:text-[#d8dee9]">
            The whole page, translated
          </summary>
          <pre className="mt-2 whitespace-pre-wrap font-sans text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]">{translation}</pre>
        </details>
      )}
    </>
  );
}

function PanelHeader({ grip }: { grip?: React.ReactNode }) {
  const tab = useReader((s) => s.panel.tab);
  const vocabCount = useReader((s) => s.vocab.length);
  return (
    <div className="flex-shrink-0 border-b border-gray-200 dark:border-[#4c566a]">
      {grip}
      <div className="flex items-center gap-1 px-3 py-2">
        {(["bubble", "words"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => useReader.getState().openPanel(t)}
            aria-pressed={tab === t}
            className={`rounded-md px-2.5 py-1 text-sm transition-colors ${
              tab === t
                ? "bg-indigo-50 font-medium text-indigo-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]"
                : "text-gray-500 hover:text-gray-800 dark:text-[#81a1c1] dark:hover:text-[#eceff4]"
            }`}
          >
            {t === "bubble" ? "Bubble" : `Words${vocabCount ? ` · ${vocabCount}` : ""}`}
          </button>
        ))}
        <span className="flex-1" />
        <button type="button" onClick={() => useReader.getState().closePanel()} className={ICON_BTN} aria-label="Close the panel">
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

/** The phone sheet: peeks at 40%, drags up to 85%, drags down to close. */
function Sheet() {
  const full = useReader((s) => s.sheetFull);
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const set = useReader.getState().set;
  const end = () => {
    if (start.current === null) return;
    start.current = null;
    if (drag < -50) set({ sheetFull: true });
    else if (drag > 50) {
      if (full) set({ sheetFull: false });
      else useReader.getState().closePanel();
    } else if (Math.abs(drag) < 6) set({ sheetFull: !full });
    setDrag(0);
  };
  const grip = (
    <div
      className="flex cursor-grab touch-none justify-center pb-1 pt-2 active:cursor-grabbing"
      onPointerDown={(e) => {
        start.current = e.clientY;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (start.current !== null) setDrag(e.clientY - start.current);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      role="button"
      aria-label={full ? "Shrink the panel" : "Expand the panel"}
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter") set({ sheetFull: !full }); }}
    >
      <span className="h-1.5 w-10 rounded-full bg-gray-300 dark:bg-[#4c566a]" />
    </div>
  );
  return (
    <>
      {full && <div className="absolute inset-0 z-30 bg-black/30" onClick={() => set({ sheetFull: false })} aria-hidden="true" />}
      <section
        aria-label="Reading panel"
        className="absolute inset-x-0 bottom-0 z-40 flex flex-col rounded-t-2xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,0.18)] transition-[height] duration-200 dark:bg-[#3b4252]"
        style={{
          height: full ? "85%" : `${SHEET_PEEK * 100}%`,
          transform: drag ? `translateY(${Math.max(-240, drag)}px)` : undefined,
          transition: drag ? "none" : undefined,
        }}
      >
        <PanelHeader grip={grip} />
        <div className="flex-1 overflow-y-auto overscroll-contain select-text">
          <PanelBody />
        </div>
      </section>
    </>
  );
}

export default function ReadingPanel() {
  const open = useReader((s) => s.panel.open);
  const wide = useReader((s) => s.viewport.w >= 768);
  if (!open) return null;
  if (!wide) return <Sheet />;
  return (
    <aside aria-label="Reading panel" className="relative flex w-[22rem] flex-shrink-0 flex-col border-l border-gray-200 bg-white dark:border-[#4c566a] dark:bg-[#3b4252]">
      <PanelHeader />
      <div className="flex-1 overflow-y-auto overscroll-contain select-text">
        <PanelBody />
      </div>
    </aside>
  );
}
