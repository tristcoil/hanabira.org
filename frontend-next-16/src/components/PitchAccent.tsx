/**
 * Japanese pitch accent drawn on the reading itself, in the overline notation
 * dictionaries use: a line over the high morae and a hook where the pitch
 * drops. 箸 は|し (drop after 1), 橋 はし| (drop after 2), 端 は‾し (flat).
 *
 * Data: Kanjium (CC BY-SA 4.0) via d-api - the `pitch` field on
 * /d-api/v1/simple-vocabulary and /d-api/v1/pitch/:word. It describes the
 * dictionary form, so callers show it next to the dictionary form, not a
 * conjugated surface form.
 */

export interface PitchAccentData {
  reading: string;
  morae: string[];
  accents: { drop: number; pos?: string; pattern: string }[];
}

const SMALL_KANA = new Set("ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ");

const PATTERN_LABEL: Record<string, string> = {
  heiban: "heiban (flat)",
  atamadaka: "atamadaka (high start)",
  nakadaka: "nakadaka (drops mid-word)",
  odaka: "odaka (drops after the word)",
};

export function splitMorae(reading: string): string[] {
  const morae: string[] = [];
  for (const ch of reading) {
    if (SMALL_KANA.has(ch) && morae.length) morae[morae.length - 1] += ch;
    else morae.push(ch);
  }
  return morae;
}

function patternName(drop: number, moraCount: number): string {
  if (drop === 0) return "heiban";
  if (drop === 1) return "atamadaka";
  if (drop >= moraCount) return "odaka";
  return "nakadaka";
}

/** Build from a Kanjium accent string ("2", "0,2", "(副)1,(形動)0") - the form
 *  the quick-vocab metadata files store. Null when it cannot be read. */
export function pitchFromAccentString(reading: string, raw: string): PitchAccentData | null {
  const morae = splitMorae(reading);
  const accents: PitchAccentData["accents"] = [];
  let pos: string | undefined;
  for (const part of raw.split(",")) {
    const m = part.trim().match(/^(?:\(([^)]+)\))?(\d+)$/);
    if (!m) return null;
    if (m[1]) pos = m[1];
    const drop = Number(m[2]);
    accents.push({ drop, pos, pattern: patternName(drop, morae.length) });
  }
  return morae.length && accents.length ? { reading, morae, accents } : null;
}

const isHigh = (i: number, drop: number) => (drop === 0 ? i >= 1 : drop === 1 ? i === 0 : i >= 1 && i < drop);

interface Props {
  pitch: PitchAccentData;
  className?: string;
  /** Border color classes for the line and the drop hook. */
  lineClass?: string;
  /** Show the "[2]" downstep number after the reading. */
  showNumber?: boolean;
}

export default function PitchAccent({
  pitch,
  className = "",
  lineClass = "border-rose-400 dark:border-[#bf616a]",
  showNumber = true,
}: Props) {
  const [first] = pitch.accents;
  if (!first) return null;
  const { drop } = first;
  // Other accepted accents, once each ("(名)2,(代)2,0" -> also 0).
  const others = [...new Set(pitch.accents.map((a) => a.drop))].filter((d) => d !== drop);
  const describe = (a: PitchAccentData["accents"][number]) =>
    `${a.pos ? `${a.pos}: ` : ""}${PATTERN_LABEL[a.pattern] ?? a.pattern} [${a.drop}]`;
  const title = `Pitch accent: ${pitch.accents.map(describe).join("; or ")}`;

  return (
    <span className={`inline-flex items-baseline gap-1 ${className}`} title={title}>
      <span className="inline-flex" aria-hidden="true">
        {pitch.morae.map((mora, i) => (
          <span
            key={i}
            className={`border-t-[1.5px] pt-px ${isHigh(i, drop) ? lineClass : "border-transparent"} ${
              drop > 0 && i === drop - 1 ? `border-r-[1.5px] ${lineClass}` : ""
            }`}
          >
            {mora}
          </span>
        ))}
      </span>
      <span className="sr-only">{`${pitch.reading}, ${title}`}</span>
      {showNumber && (
        <span className="text-[0.7em] opacity-60" aria-hidden="true">
          [{drop}]{others.length > 0 && ` · ${others.join(" · ")}`}
        </span>
      )}
    </span>
  );
}
