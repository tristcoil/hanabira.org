/**
 * The single-kanji declare door (Knowledge Everywhere P7).
 *
 * "I know this kanji" is stored as a single-character parser declaration,
 * which /f-api/v1/known-kanji folds into the kanji plane. It goes through
 * writeWordStatus, so every cache (known words, lexeme states, the kanji
 * plane) refetches. Undo clears the declaration; it never writes "unknown",
 * because a single kanji is also a word (日 "day") and an explicit unknown
 * would override that word everywhere.
 */
import { writeWordStatus } from "@/features/familiarity/statusWrites";

export type KanjiDeclaration = "known" | "clear";

const KANJI_RE = /^[㐀-䶿一-鿿]$/;

export async function writeKanjiStatus(
  char: string,
  status: KanjiDeclaration,
  idToken: string
): Promise<boolean> {
  if (!idToken || !KANJI_RE.test(char)) return false;
  try {
    await writeWordStatus({ idToken, words: [char], status, lang: "ja" });
    return true;
  } catch {
    return false;
  }
}
