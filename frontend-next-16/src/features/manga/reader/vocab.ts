// A volume's word list: built from its text (free - our own parser and
// dictionary), explained where a dictionary cannot help (one cached AI call per
// volume), and shown before, during and after reading.
//
// The list now builds itself whenever a volume opens with text it has not
// analysed - a .mokuro import included. Before, only a finished OCR batch
// started it, so the Volume tab of an imported volume (and of the sample, the
// first thing a visitor sees) sat empty behind a button.

import { makeAuthenticatedRequest } from "@/utils/api";
import { patchVolume, type MangaVolumeRecord } from "../db";
import { tokenizePageVocabulary, type PageWord } from "../vocabTokenize";
import {
  MAX_LOOKUPS,
  MAX_NOTE_ITEMS,
  VOCAB_VERSION,
  buildNotesPrompt,
  fetchJlptLevels,
  lookupEntries,
  mergePageWords,
  parseNotesResponse,
  toStoredVocab,
  type RawVocabEntry,
  type VocabNotes,
} from "../volumeVocab";
import { findBlockForWord } from "../wordMatch";
import { loadSamplePrebuilt } from "../sampleManga";
import { mergeVocab } from "../VocabPreview";
import { pullVolume } from "../librarySync";
import { notify } from "./notify";
import { useReader } from "./store";
import { onVolumeLoaded } from "./volume";
import { setVocabPages, vocabPages } from "./vocabPages";
import { onBatchFinished } from "./ocr";

const get = () => useReader.getState();
let stopRequested = false;

export function stopAnalysis(): void {
  stopRequested = true;
}

/**
 * Fold every page with text into the word list - only pages new to it, four at
 * a time - then put the candidates to the dictionary once, so the panel needs
 * no network afterwards.
 */
export async function analyseVolume(opts: { quiet?: boolean } = {}): Promise<void> {
  const s = get();
  if (!s.volume || s.analysing) return;
  const epoch = s.epoch;
  const known = vocabPages.epoch === epoch ? vocabPages.pages : new Set<number>();
  const todo = Object.keys(s.ocr).map(Number).filter((i) => s.pages[i] && !known.has(i)).sort((a, b) => a - b);
  if (!todo.length) return;

  stopRequested = false;
  s.set({ analysing: { done: 0, total: todo.length, phase: "pages" } });
  const map = new Map<string, RawVocabEntry>(s.vocab.map((e) => [e.w, { ...e, p: [...e.p] }]));
  const readNow = new Set<number>();
  let done = 0;
  for (let i = 0; i < todo.length && !stopRequested; i += 4) {
    if (get().epoch !== epoch) return;
    const slice = todo.slice(i, i + 4);
    const parsed = await Promise.all(
      slice.map(async (pageIdx) => {
        const text = (get().ocr[pageIdx] ?? []).map((b) => b.text).join("\n");
        if (!text.trim()) return { pageIdx, words: [] as PageWord[] };
        try {
          return { pageIdx, words: await tokenizePageVocabulary(text) };
        } catch {
          return null; // left for the next run
        }
      })
    );
    for (const result of parsed) {
      if (!result) continue;
      mergePageWords(map, result.words, result.pageIdx);
      readNow.add(result.pageIdx);
    }
    done += slice.length;
    if (get().epoch !== epoch) return;
    get().set({ analysing: { done: Math.min(done, todo.length), total: todo.length, phase: "pages" } });
  }
  if (get().epoch !== epoch) return;

  const stored = toStoredVocab(map);
  const candidates = stored.slice(0, MAX_LOOKUPS);
  if (candidates.length) {
    get().set({ analysing: { done: 0, total: candidates.length, phase: "dictionary" } });
    const [entries, levels] = await Promise.all([
      lookupEntries(
        candidates.map((e) => ({ w: e.w, r: e.r })),
        8,
        (d, t) => { if (get().epoch === epoch) get().set({ analysing: { done: d, total: t, phase: "dictionary" } }); }
      ),
      fetchJlptLevels(candidates.map((e) => e.w)),
    ]);
    if (get().epoch !== epoch) return;
    for (const entry of stored) {
      const dict = entries[entry.w];
      if (dict) {
        entry.f = dict.found;
        if (dict.reading) entry.r = dict.reading;
        if (dict.gloss) entry.g = dict.gloss;
        if (typeof dict.score === "number") entry.s = dict.score;
      }
      if (entry.w in levels) entry.j = levels[entry.w];
    }
  }
  for (const p of readNow) known.add(p);
  setVocabPages(epoch, known);
  get().set({ vocab: stored, analysing: null, vocabPagesCount: known.size });
  if (!readNow.size && !stopRequested) {
    if (!opts.quiet) {
      notify({ type: "error", message: "Could not read these pages", description: "The Japanese parser did not answer. Your text is safe - try the word list again in a moment.", duration: 8000 });
    }
    return;
  }
  const id = get().volume?.id;
  if (id) {
    patchVolume(id, { vocab: stored, vocabPages: Array.from(known), vocabAt: Date.now(), vocabV: VOCAB_VERSION }).catch(() => {});
  }
}

/**
 * The strings the dictionary had nothing for (contractions, dialect, sound
 * effects, OCR damage), with the line each appeared in - one batched AI call,
 * kept on the record so a volume is only ever explained once.
 */
export async function explainVocab(words: string[]): Promise<void> {
  const s = get();
  if (!s.auth.idToken || s.explaining) return;
  const items = words.slice(0, MAX_NOTE_ITEMS).map((word) => {
    const entry = s.vocab.find((e) => e.w === word);
    let sentence = "";
    for (const pageIdx of entry?.p ?? []) {
      const block = findBlockForWord(s.ocr[pageIdx] ?? [], word, entry?.sf);
      if (block) { sentence = block.text; break; }
    }
    return { surface: word, sentence };
  });
  if (!items.length) return;
  const epoch = s.epoch;
  s.set({ explaining: true });
  try {
    const data = (await makeAuthenticatedRequest("POST", "/llm-api/v1/vocab-notes", s.auth.idToken, { userPrompt: buildNotesPrompt(items) })) as {
      choices?: { message?: { content?: string } }[];
    };
    if (get().epoch !== epoch) return;
    const parsed = parseNotesResponse(data?.choices?.[0]?.message?.content ?? "");
    const found = Object.keys(parsed).length;
    if (!found) {
      notify({ type: "error", message: "Nothing came back", description: "The explainer could not read those. Try again in a moment.", duration: 6000 });
      return;
    }
    const merged: VocabNotes = { ...get().vocabNotes, ...parsed };
    get().set({ vocabNotes: merged });
    const id = get().volume?.id;
    if (id) patchVolume(id, { vocabNotes: merged }).catch(() => {});
    const noise = Object.values(parsed).filter((n) => n.kind === "ocr-noise").length;
    notify({
      type: "success",
      message: `${found} explained`,
      description: noise ? `${noise} turned out to be scanning noise and left the list. Kept with this volume.` : "Kept with this volume, so it costs nothing next time.",
      duration: 7000,
    });
  } catch {
    notify({ type: "error", message: "Could not explain these", description: "The explainer is unavailable.", duration: 7000 });
  } finally {
    if (get().epoch === epoch) get().set({ explaining: false });
  }
}

/** The prep list: a volume's (or a whole series') words, from the shelf, with nothing open. */
export async function showWordsFor(title: string, records: MangaVolumeRecord[]): Promise<void> {
  let lists = records.map((r) => (r.vocab ?? []) as RawVocabEntry[]);
  // A volume read on another device: its list lives in the account.
  const { auth, settings } = get();
  if (auth.loggedIn && settings.sync && lists.every((l) => !l.length)) {
    const remote = await Promise.all(records.filter((r) => r.contentKey).map((r) => pullVolume(auth.idToken, r.contentKey!)));
    lists = remote.map((v) => v?.vocab ?? []);
  }
  if (records.some((r) => r.isSample) && lists.every((l) => !l.length)) {
    const pre = await loadSamplePrebuilt();
    if (pre) lists = [pre.vocab];
  }
  get().set({
    preview: {
      title: records.length > 1 ? `${title} · ${records.length} volumes` : title,
      entries: mergeVocab(lists),
      notes: Object.assign({}, ...records.map((r) => r.vocabNotes ?? {})) as VocabNotes,
    },
  });
}

/** Words mined from these volumes, to refresh before the next one. */
export function openRefresher(title: string, records: MangaVolumeRecord[]): void {
  const words = records
    .flatMap((r) => r.mined ?? [])
    .sort((a, b) => b.at - a.at)
    .filter((w, i, all) => all.findIndex((x) => x.w === w.w) === i);
  get().set({ refresher: { title, words } });
}

let wired = false;

/** Build the list by itself: on opening a volume with new text, and after a batch. */
export function wireVocab(): void {
  if (wired) return;
  wired = true;
  onVolumeLoaded(async ({ epoch }) => {
    const s = get();
    if (s.epoch !== epoch || !s.volume) return;
    if (s.volume.isSample && !s.vocab.length) {
      const pre = await loadSamplePrebuilt();
      if (pre && get().epoch === epoch && !get().vocab.length) {
        setVocabPages(epoch, new Set(pre.vocabPages));
        get().set({ vocab: pre.vocab, vocabPagesCount: pre.vocabPages.length });
        return;
      }
    }
    // Quietly: a reader who never opens the word list should not be told the
    // parser was down.
    setTimeout(() => {
      if (get().epoch === epoch) void analyseVolume({ quiet: true });
    }, 1500);
  });
  onBatchFinished((view) => {
    if (view.succeeded > 0 && get().volume?.id === view.volumeId) {
      setTimeout(() => { void analyseVolume({ quiet: true }); }, 1200);
    }
  });
}
