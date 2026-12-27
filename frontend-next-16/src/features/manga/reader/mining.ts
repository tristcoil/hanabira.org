// Making cards from the manga, and telling Hanabira what the reader knows.
//
// Fixed here: a card made from a word chip used the chip's SURFACE (守ら) as the
// word, so the reader studied a conjugation stem and the card matched nothing
// the knowledge engine keys by dictionary form. And a word mined from the
// Volume list was carded with whichever bubble happened to be first on the
// page. Cards now carry the dictionary form and its reading, the bubble the
// word really came from (or none - never an unrelated one), and which series
// and volume they were mined in.

import { makeAuthenticatedRequest } from "@/utils/api";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { patchVolume } from "../db";
import { cropPanel } from "../panelCrop";
import { recordMined } from "../readingStats";
import { ankiAttachToLastNote } from "../anki";
import { findBlockForWord } from "../wordMatch";
import type { MinedWord } from "../librarySync";
import type { VocabRow } from "../volumeVocab";
import type { OcrBlock, SegToken } from "../types";
import { notify } from "./notify";
import { useReader, type MiningDraft } from "./store";
import { invalidateReadiness } from "./knowledge";

const get = () => useReader.getState();

function emptyDraft(patch: Partial<MiningDraft>): MiningDraft {
  return {
    word: "",
    reading: "",
    meaning: "",
    sentence: "",
    sentenceTranslation: "",
    image: null,
    page: null,
    block: null,
    context: 0.7,
    saved: false,
    ...patch,
  };
}

/** Crop the panel a bubble sits in onto the draft (tighter/wider re-crop). */
export async function grabPanel(context: number): Promise<void> {
  const draft = get().mining;
  if (!draft || draft.page === null || !draft.block) return;
  const page = get().pages[draft.page];
  if (!page) return;
  const epoch = get().epoch;
  const image = await cropPanel(page.objectUrl, draft.block.bbox, context);
  const now = get().mining;
  if (image && now && get().epoch === epoch && now.block === draft.block) {
    get().set({ mining: { ...now, image, context } });
  }
}

function open(draft: MiningDraft): void {
  get().set({ mining: draft });
  if (draft.block) void grabPanel(draft.context);
}

/** A card for one word of the tapped bubble. */
export function mineToken(tok: SegToken, page: number, block: OcrBlock, translation = ""): void {
  open(emptyDraft({
    word: tok.dictionary || tok.text,
    reading: tok.dictionaryReading || tok.reading,
    meaning: tok.meanings[0] ?? "",
    sentence: block.text,
    sentenceTranslation: translation,
    page,
    block,
  }));
}

/** A sentence card for the whole bubble. */
export function mineBubble(page: number, block: OcrBlock, translation = ""): void {
  open(emptyDraft({ word: block.text, meaning: translation, sentence: block.text, sentenceTranslation: translation, page, block }));
}

/** Where a list word appears: the page in hand first, then the pages it was seen on. */
function locate(row: VocabRow): { page: number; block: OcrBlock } | null {
  const s = get();
  const pages = [s.current, ...row.p.filter((p) => p !== s.current)];
  for (const page of pages) {
    const block = findBlockForWord(s.ocr[page] ?? [], row.w, row.sf);
    if (block) return { page, block };
  }
  return null;
}

/** Mine a word from the Volume list: jump to its bubble and card it with that panel. */
export function mineRow(row: VocabRow): void {
  const found = locate(row);
  if (!found) {
    // The page's text is gone or never held the word: a card without a
    // sentence beats a card with the wrong one.
    open(emptyDraft({ word: row.w, reading: row.r ?? "", meaning: row.g ?? "" }));
    return;
  }
  const s = get();
  if (found.page !== s.current) s.goTo(found.page);
  get().select(found.page, found.block);
  open(emptyDraft({ word: row.w, reading: row.r ?? "", meaning: row.g ?? "", sentence: found.block.text, page: found.page, block: found.block }));
}

function source(page: number | null): Record<string, unknown> {
  const v = get().volume;
  return {
    kind: "manga",
    ...(v?.series ? { series: v.series } : {}),
    ...(v?.title ? { volume: v.title } : {}),
    ...(v?.contentKey ? { key: v.contentKey } : {}),
    ...(page !== null ? { page } : {}),
  };
}

/** Remember a mined word on the volume - the shelf offers these back before the next volume. */
function rememberMined(words: MinedWord[]): void {
  if (!words.length) return;
  const s = get();
  const byWord = new Map(s.mined.map((m) => [m.w, m]));
  for (const w of words) byWord.set(w.w, w);
  const mined = Array.from(byWord.values()).sort((a, b) => a.at - b.at).slice(-500);
  s.set({ mined, savedWords: new Set([...s.savedWords, ...words.map((w) => w.w)]) });
  if (s.volume) patchVolume(s.volume.id, { mined }).catch(() => {});
}

export async function saveDraft(): Promise<void> {
  const s = get();
  const d = s.mining;
  if (!d || !s.auth.loggedIn || !s.auth.idToken || !d.word.trim()) return;
  try {
    await makeAuthenticatedRequest("POST", "/f-api/v1/store-vocabulary-data", s.auth.idToken, {
      vocabulary_original: d.word.trim(),
      vocabulary_english: d.meaning.trim(),
      ...(d.reading.trim() ? { vocabulary_simplified: d.reading.trim() } : {}),
      lang: "jp",
      p_tag: "sentence_mining",
      s_tag: "manga",
      source: source(d.page),
      sentences: d.sentence.trim()
        ? [{
            sentence_original: d.sentence.trim(),
            sentence_english: d.sentenceTranslation.trim() || d.meaning.trim(),
            ...(d.image ? { sentence_picture: d.image } : {}),
          }]
        : [],
    });
    notifyWordStatusWritten();
    recordMined();
    rememberMined([{ w: d.word.trim(), r: d.reading.trim() || undefined, g: d.meaning.trim() || undefined, s: d.sentence.trim() || undefined, p: d.page ?? undefined, at: Date.now() }]);
    const now = get().mining;
    if (now) get().set({ mining: { ...now, saved: true } });
    notify({ type: "success", message: "Card saved", description: `"${d.word.trim()}" is in your Manga deck.`, duration: 3000 });
  } catch {
    notify({ type: "error", message: "Save failed", description: "Could not save the card. Please try again.", duration: 4000 });
  }
}

/** Save the top of the list in one go, each with the line it came from. */
export async function mineAll(rows: VocabRow[]): Promise<void> {
  const s = get();
  if (!s.auth.idToken || s.batchSaving || !rows.length) return;
  const pending = rows.filter((row) => !s.savedWords.has(row.w));
  if (!pending.length) {
    notify({ type: "info", message: "Already saved", description: "These are all in your cards already.", duration: 5000 });
    return;
  }
  const epoch = s.epoch;
  s.set({ batchSaving: { done: 0, total: pending.length } });
  const saved: MinedWord[] = [];
  let failed = 0;
  for (const row of pending) {
    if (get().epoch !== epoch) break;
    const found = locate(row);
    try {
      await makeAuthenticatedRequest("POST", "/f-api/v1/store-vocabulary-data", s.auth.idToken, {
        vocabulary_original: row.w,
        vocabulary_english: row.g ?? "",
        ...(row.r ? { vocabulary_simplified: row.r } : {}),
        lang: "jp",
        p_tag: "sentence_mining",
        s_tag: "manga",
        source: source(found?.page ?? null),
        sentences: found ? [{ sentence_original: found.block.text, sentence_english: "" }] : [],
      });
      saved.push({ w: row.w, r: row.r, g: row.g, s: found?.block.text, p: found?.page, at: Date.now() });
    } catch {
      failed++;
    }
    if (get().epoch === epoch) get().set({ batchSaving: { done: saved.length + failed, total: pending.length } });
  }
  if (get().epoch === epoch) get().set({ batchSaving: null });
  if (saved.length) {
    rememberMined(saved);
    recordMined(saved.length);
    notifyWordStatusWritten();
  }
  notify({
    type: failed && !saved.length ? "error" : "success",
    message: saved.length ? `${saved.length} added to your cards` : "Nothing could be saved",
    description: failed ? `${failed} could not be saved - try those one by one.` : "In your Manga deck, each with the line it came from.",
    duration: 7000,
  });
}

/** Save one word from the prep list (no page open, so no picture). */
export async function savePreviewWord(row: VocabRow): Promise<void> {
  const s = get();
  if (!s.auth.idToken || s.savedWords.has(row.w)) return;
  try {
    await makeAuthenticatedRequest("POST", "/f-api/v1/store-vocabulary-data", s.auth.idToken, {
      vocabulary_original: row.w,
      vocabulary_english: row.g ?? "",
      ...(row.r ? { vocabulary_simplified: row.r } : {}),
      lang: "jp",
      p_tag: "sentence_mining",
      s_tag: "manga",
      source: { kind: "manga" },
    });
    get().set({ savedWords: new Set(get().savedWords).add(row.w) });
    recordMined();
    notifyWordStatusWritten();
    notify({ type: "success", message: `"${row.w}" added`, description: "It is in your Manga deck.", duration: 4000 });
  } catch {
    notify({ type: "error", message: "Could not save that one", duration: 5000 });
  }
}

/** Declare a word known or seen - same body as the text parser's status writes. */
export async function markWord(dictionary: string, surface: string, status: "known" | "seen"): Promise<void> {
  const s = get();
  if (!s.auth.idToken || !s.auth.userId) return;
  try {
    await makeAuthenticatedRequest("POST", "/f-api/v1/user-vocabulary", s.auth.idToken, {
      userId: s.auth.userId,
      original: surface,
      dictionary,
      furigana: "",
      status,
    });
    if (status === "known") vocabularyActivityLogger.logMarkedKnown(dictionary, "");
    get().set({
      lexStates: { ...get().lexStates, [dictionary]: { s: status === "known" ? 4 : 1, leech: get().lexStates[dictionary]?.leech ?? false } },
    });
    notifyWordStatusWritten();
    // What the reader knows is half of every i+1 verdict.
    invalidateReadiness();
    notify({ type: "success", message: status === "known" ? "Marked as known" : "Marked as seen", description: `"${dictionary}" saved to your vocabulary.`, duration: 3000 });
  } catch {
    notify({ type: "error", message: "Save failed", description: "Could not update the word. Please try again.", duration: 4000 });
  }
}

/**
 * The Yomitan workflow: the card was made with Yomitan a moment ago; put this
 * bubble's panel on it (and its line, if the card has an empty sentence field).
 */
export async function attachPanelToAnki(page: number, block: OcrBlock): Promise<void> {
  const p = get().pages[page];
  if (!p) return;
  try {
    const image = await cropPanel(p.objectUrl, block.bbox, 0.7);
    if (!image) throw new Error("Could not crop the panel.");
    const { word, field } = await ankiAttachToLastNote(image, block.text);
    notify({ type: "success", message: "Panel added to Anki", description: `On your newest card${word ? ` "${word}"` : ""} (${field}).`, duration: 5000 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Anki did not answer.";
    notify({
      type: "error",
      message: "Could not update the Anki card",
      description: /browser|open/i.test(message) ? message : `${message} If the card is open in Anki's browser, close it and try again.`,
      duration: 9000,
    });
  }
}
