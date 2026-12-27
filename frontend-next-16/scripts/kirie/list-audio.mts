// Prints every clip the Kirie diorama plays as [{id, text}] for
// generate-audio.py: the tap-to-name words, then the story (each card, each
// question, each answer option) and the story's word list.
import { WORDS } from "../../src/app/(fullwidth)/kirie/diorama/words.ts";
import { CARDS, STORY_WORDS, cardAudio, optionAudio, questionAudio, wordAudio } from "../../src/app/(fullwidth)/kirie/diorama/story.ts";

const rows: { id: string; text: string }[] = Object.entries(WORDS).map(([id, w]) => ({ id, text: w.kana }));
CARDS.forEach((c, i) => {
  rows.push({ id: cardAudio(i), text: c.say });
  if (c.q) rows.push({ id: questionAudio(i), text: c.q.say });
  if (c.q?.kind === "choice") c.q.options.forEach((o, k) => rows.push({ id: optionAudio(i, k), text: o.say }));
});
for (const w of STORY_WORDS) rows.push({ id: wordAudio(w.id), text: w.kana });
console.log(JSON.stringify(rows, null, 2));
