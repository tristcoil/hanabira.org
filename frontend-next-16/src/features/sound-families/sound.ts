// "Same sound" for a sound family: voicing is ignored (ホウ/ボウ, シ/ジ).
// Mirrors the build scripts in scripts/kanji/.

export type FamilyLang = "ja";

const VOICED = "がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ";
const PLAIN = "かきくけこさしすせそたちつてとはひふへほはひふへほ";
const hira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

export function soundKey(s: string, _lang: FamilyLang): string {
  return [...hira(s)].map((c) => (VOICED.includes(c) ? PLAIN[VOICED.indexOf(c)] : c)).join("");
}
