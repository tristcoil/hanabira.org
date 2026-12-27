import he from "he";

type Cue = { text: string; offset: number; duration: number };

/** English cue with the largest time overlap with each target cue (two-pointer, both sorted). */
export function alignEnglish(lines: Cue[], en: Cue[]): string[] {
  const sorted = [...en].sort((a, b) => a.offset - b.offset);
  const out: string[] = [];
  let j = 0;
  for (const cue of lines) {
    const start = cue.offset;
    const end = cue.offset + cue.duration;
    while (j < sorted.length && sorted[j].offset + sorted[j].duration <= start) j++;
    let best = "";
    let bestOverlap = 0;
    for (let k = j; k < sorted.length && sorted[k].offset < end; k++) {
      const overlap = Math.min(end, sorted[k].offset + sorted[k].duration) - Math.max(start, sorted[k].offset);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        best = sorted[k].text;
      }
    }
    out.push(best ? he.decode(best) : "");
  }
  return out;
}
