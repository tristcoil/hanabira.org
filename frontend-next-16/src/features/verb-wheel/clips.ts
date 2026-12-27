// Every kana form the verb wheels can play: the file name is the kana shown
// on screen, the text is what gTTS says (the particle は spoken as わ).
// Used by scripts/verb-wheel/ (generation), VerbPanels (hasClip) and the test.

import { FORMS, conjugate, type Verb } from "@/app/japanese/conjugation-practice/conjugation";
import { IKU, OFF_WHEEL, ROW_FORMS, TE_ENDINGS, TE_FAMILY, TE_USES, VOWELS, VOWEL_VERBS, examplesFor, formOf, teFamilyForm, teUse } from "./wheel";

export function clipRows(): { id: string; text: string }[] {
  const out = new Map<string, string>();
  const add = (kana: string, speak = kana) => out.set(kana, speak);
  const teVerbs: Verb[] = [...TE_ENDINGS.flatMap(({ ending }) => examplesFor(ending)), ...OFF_WHEEL.map((o) => o.verb), IKU];
  for (const v of teVerbs) {
    add(v.kana);
    for (const f of TE_FAMILY) add(teFamilyForm(v, f.id).kana);
    TE_USES.forEach((_, i) => {
      const u = teUse(v, i);
      add(u.kana, u.speak);
    });
  }
  for (const v of VOWEL_VERBS) {
    for (const { v: vw } of VOWELS) for (const f of ROW_FORMS[vw]) add(formOf(v, f.form).kana);
    for (const f of FORMS) if (!v.skip?.includes(f.id)) add(conjugate(v, f.id).kana);
  }
  return [...out].map(([id, text]) => ({ id, text }));
}

export const clipTexts = () => clipRows().map((r) => r.id);
