// The bundled sample manga 「はなびら開発日記」 (Hanabira Dev Diary) - five
// original pages with a proofread mokuro text layer, the anonymous visitor's
// first taste of the reader. It goes through the normal import path, so it is
// also the reader's smoke test.
//
// Two things make it special. It has no files on the visitor's disk, so its
// shelf card must reopen it from the site instead of asking for files (it used
// to open an OS file picker for files nobody had). And its word list and
// per-bubble words are shipped pre-built (hanabira-dev-diary.vocab.json, made
// by scripts/manga-sample/build-sample-vocab.mts and checked by hand), so the
// Volume tab and the i+1 marks work without a parser round-trip or an account.

import type { RawVocabEntry } from "./volumeVocab";

export const SAMPLE_DIR = "/manga-sample";
export const SAMPLE_IMAGES = [
  "hanabira_manga_01.jpg",
  "hanabira_manga_02.jpg",
  "hanabira_manga_03.jpg",
  "hanabira_manga_04.jpg",
  "hanabira_manga_05.jpg",
];
export const SAMPLE_MOKURO = "hanabira-dev-diary.mokuro";
/** Its name on the shelf and in the top bar (a file name would show a slug). */
export const SAMPLE_TITLE = "はなびら開発日記";
export const SAMPLE_VOCAB = "hanabira-dev-diary.vocab.json";

/** Is this file set the sample? (Its images, in any order, and nothing else.) */
export function isSampleFileSet(imageNames: string[]): boolean {
  if (imageNames.length !== SAMPLE_IMAGES.length) return false;
  const names = new Set(imageNames.map((n) => n.split("/").pop() ?? n));
  return SAMPLE_IMAGES.every((n) => names.has(n));
}

/** The sample's files, fetched from the site. */
export async function loadSampleFiles(): Promise<File[]> {
  const names = [...SAMPLE_IMAGES, SAMPLE_MOKURO];
  const responses = await Promise.all(names.map((n) => fetch(`${SAMPLE_DIR}/${n}`)));
  if (responses.some((r) => !r.ok)) throw new Error("sample assets missing");
  return Promise.all(
    responses.map(
      async (r, i) =>
        new File([await r.blob()], names[i], {
          type: names[i].endsWith(".mokuro") ? "application/json" : "image/jpeg",
        })
    )
  );
}

/** One content word of a bubble, with its JLPT list. */
export interface SampleWord {
  w: string;
  j: string | null;
}

export interface SamplePrebuilt {
  v: number;
  vocab: RawVocabEntry[];
  vocabPages: number[];
  /** Per page, per bubble (in the .mokuro's order): the bubble's content words. */
  blocks: SampleWord[][][];
}

let prebuilt: Promise<SamplePrebuilt | null> | null = null;

export function loadSamplePrebuilt(): Promise<SamplePrebuilt | null> {
  if (!prebuilt) {
    prebuilt = fetch(`${SAMPLE_DIR}/${SAMPLE_VOCAB}`)
      .then((r) => (r.ok ? (r.json() as Promise<SamplePrebuilt>) : null))
      .catch(() => {
        prebuilt = null;
        return null;
      });
  }
  return prebuilt;
}
