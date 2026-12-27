// AnkiConnect bridge.
//
// A large part of the audience that reads manga to learn Japanese will never
// move off Anki, and mining a word is worthless to them if it lands somewhere
// else. AnkiConnect listens on 127.0.0.1:8765 and is reachable from a page like
// this one - browsers treat localhost as a trustworthy origin, so an https page
// may call it - provided the reader adds our origin to AnkiConnect's
// `webCorsOriginList`. Everything here fails soft: no Anki, no UI.

const ANKI_URL = "http://127.0.0.1:8765";
const ANKI_VERSION = 6;
const TIMEOUT_MS = 4000;
const CONFIG_KEY = "mangaAnkiConfig.v1";

export interface AnkiFieldMap {
  word: string;
  reading?: string;
  meaning?: string;
  sentence?: string;
  sentenceTranslation?: string;
  image?: string;
}

export interface AnkiConfig {
  deck: string;
  model: string;
  fields: AnkiFieldMap;
  tags: string[];
}

export interface AnkiNoteInput {
  word: string;
  reading?: string;
  meaning?: string;
  sentence?: string;
  sentenceTranslation?: string;
  /** Panel crop as a data URL; sent to Anki's media collection. */
  imageDataUrl?: string | null;
}

async function invoke<T>(action: string, params: Record<string, unknown> = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(ANKI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, version: ANKI_VERSION, params }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`AnkiConnect returned ${res.status}`);
    const body = (await res.json()) as { result: T; error: string | null };
    if (body.error) throw new Error(body.error);
    return body.result;
  } finally {
    clearTimeout(timer);
  }
}

/** Is Anki running with AnkiConnect reachable from this origin? */
export async function ankiProbe(): Promise<{ ok: boolean; version?: number }> {
  try {
    const version = await invoke<number>("version");
    return { ok: true, version };
  } catch {
    // Anki closed, add-on missing, or this origin not in webCorsOriginList -
    // all indistinguishable from here, and all mean "hide the feature".
    return { ok: false };
  }
}

/**
 * Probe once per page load - but only remember a SUCCESS. Caching the failure
 * meant that starting Anki after opening the reader left the feature invisible
 * until a full reload, with nothing to explain why.
 */
let probeCache: Promise<{ ok: boolean }> | null = null;
export function ankiAvailable(): Promise<boolean> {
  if (!probeCache) {
    const attempt = ankiProbe().then((result) => {
      if (!result.ok) probeCache = null;
      return result;
    });
    probeCache = attempt;
  }
  return probeCache.then((r) => r.ok);
}

export const ankiDecks = () => invoke<string[]>("deckNames");
export const ankiModels = () => invoke<string[]>("modelNames");
export const ankiModelFields = (modelName: string) =>
  invoke<string[]>("modelFieldNames", { modelName });

/** Guess a sane field mapping from the note type's own field names. */
export function guessFieldMap(fields: string[]): AnkiFieldMap {
  const find = (...needles: string[]) =>
    fields.find((f) => needles.some((n) => f.toLowerCase().includes(n)));
  return {
    word: find("word", "expression", "vocab", "front", "term") ?? fields[0] ?? "",
    reading: find("reading", "kana", "furigana", "pronunciation"),
    meaning: find("meaning", "definition", "translation", "back", "english"),
    sentence: find("sentence", "example", "context"),
    sentenceTranslation: find("sentence translation", "sentence meaning", "sentence english"),
    image: find("image", "picture", "screenshot"),
  };
}

/** Add one note. Returns the new note id. */
export async function ankiAddNote(config: AnkiConfig, note: AnkiNoteInput): Promise<number> {
  const fields: Record<string, string> = {};
  const set = (field: string | undefined, value: string | undefined) => {
    if (field && value && value.trim()) fields[field] = value.trim();
  };
  set(config.fields.word, note.word);
  set(config.fields.reading, note.reading);
  set(config.fields.meaning, note.meaning);
  set(config.fields.sentence, note.sentence);
  set(config.fields.sentenceTranslation, note.sentenceTranslation);
  // A note with no content in its first field is rejected by Anki anyway.
  if (!fields[config.fields.word]) throw new Error("The word field is empty.");

  const base64 = note.imageDataUrl?.includes(",")
    ? note.imageDataUrl.slice(note.imageDataUrl.indexOf(",") + 1)
    : undefined;

  return invoke<number>("addNote", {
    note: {
      deckName: config.deck,
      modelName: config.model,
      fields,
      tags: config.tags?.length ? config.tags : ["hanabira", "manga"],
      options: { allowDuplicate: false, duplicateScope: "deck" },
      ...(base64 && config.fields.image
        ? {
            picture: [
              {
                data: base64,
                filename: `hanabira-manga-${Date.now()}.jpg`,
                fields: [config.fields.image],
              },
            ],
          }
        : {}),
    },
  });
}

// ── The Yomitan workflow ────────────────────────────────────────────────────
// Most readers who mine manga into Anki make the card with Yomitan (hover the
// word on the page, press +) and then want the panel on it. That card already
// exists, so the reader's job is to find it and add the picture - which is
// what "Update last card" in other mokuro readers does.

interface AnkiNoteInfo {
  noteId: number;
  modelName: string;
  fields: Record<string, { value: string; order: number }>;
}

/** The newest note added today, if any. */
export async function ankiLastNote(): Promise<AnkiNoteInfo | null> {
  const ids = await invoke<number[]>("findNotes", { query: "added:1" });
  if (!ids?.length) return null;
  // Note ids are creation timestamps in ms, so the largest is the newest.
  const newest = Math.max(...ids);
  const [info] = await invoke<AnkiNoteInfo[]>("notesInfo", { notes: [newest] });
  return info ?? null;
}

/**
 * Put the panel crop on the newest card (replacing whatever picture the chosen
 * field held), and fill an empty sentence field with the bubble text. Returns
 * the word field's text so the reader can see which card was changed.
 */
export async function ankiAttachToLastNote(
  imageDataUrl: string,
  sentence?: string
): Promise<{ word: string; field: string }> {
  const note = await ankiLastNote();
  if (!note) throw new Error("No card was added to Anki today - make one with Yomitan first.");
  const fieldNames = Object.keys(note.fields).sort((a, b) => note.fields[a].order - note.fields[b].order);
  const stored = loadAnkiConfig();
  const guessed = guessFieldMap(fieldNames);
  const pictureField =
    stored?.model === note.modelName && stored.fields.image && fieldNames.includes(stored.fields.image)
      ? stored.fields.image
      : guessed.image;
  if (!pictureField) {
    throw new Error(`The note type "${note.modelName}" has no picture field (Image, Picture or Screenshot).`);
  }
  const base64 = imageDataUrl.includes(",") ? imageDataUrl.slice(imageDataUrl.indexOf(",") + 1) : imageDataUrl;
  const fields: Record<string, string> = { [pictureField]: "" };
  const sentenceField = guessed.sentence;
  if (sentence && sentenceField && !note.fields[sentenceField]?.value.trim()) {
    fields[sentenceField] = sentence;
  }
  await invoke("updateNoteFields", {
    note: {
      id: note.noteId,
      fields,
      picture: [{ data: base64, filename: `hanabira-manga-${Date.now()}.jpg`, fields: [pictureField] }],
    },
  });
  const wordField = guessed.word;
  const word = (note.fields[wordField]?.value ?? "").replace(/<[^>]+>/g, "").trim();
  return { word, field: pictureField };
}

export function loadAnkiConfig(): AnkiConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AnkiConfig;
    return parsed?.deck && parsed?.model && parsed?.fields?.word ? parsed : null;
  } catch {
    return null;
  }
}

export function saveAnkiConfig(config: AnkiConfig): void {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {
    // private mode: the mapping just has to be picked again next time
  }
}
