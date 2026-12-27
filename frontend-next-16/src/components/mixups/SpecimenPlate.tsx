// One group as a specimen plate on the hub wall: the members set large in
// Mincho, the sound they share (or the readings, for 読), one quiet line of
// meanings, and the vermilion 済 once the learner can tell them apart - a
// stamp book that fills in place. No hooks; the hub passes `done`.

import Link from "next/link";
import type { MixupGroup } from "@/data/mixups/types";
import { mincho } from "./fonts";
import Seal from "./Seal";

function glyphClass(group: MixupGroup, texts: string[]) {
  if (group.family === "kanji") {
    if (texts.length >= 4) return "text-3xl sm:text-4xl gap-x-2 sm:gap-x-3";
    if (texts.length === 3) return "text-4xl sm:text-5xl gap-x-3";
    return "text-5xl gap-x-4";
  }
  const chars = texts.reduce((n, t) => n + [...t].length, 0);
  if (group.family === "dokei") return "text-4xl";
  return chars > 8 ? "text-lg sm:text-xl gap-x-3 gap-y-1" : "text-2xl gap-x-3 gap-y-1";
}

/** The line under the glyphs: the shared sound for 音/訓, the readings for 読. */
function soundLine(group: MixupGroup): string | undefined {
  const readings = group.members.map((m) => m.reading).filter((r): r is string => !!r);
  if (group.family === "dokei") return readings.join(" · ");
  if ((group.family === "homophone" || group.family === "dojikun") && readings.length && new Set(readings).size === 1) return readings[0];
  return undefined;
}

interface PlateProps {
  href: string;
  glyphs: string[];
  /** Size and gap classes for the glyph line. */
  size: string;
  /** Grammar terms read as one phrase side by side - stack them instead. */
  stack?: boolean;
  sound?: string;
  meanings: string;
  done?: boolean;
}

/** The plate itself - also used for the grammar look-alikes on the hub. */
export function Plate({ href, glyphs, size, stack = false, sound, meanings, done = false }: PlateProps) {
  return (
    <Link
      href={href}
      className="relative flex flex-col items-center justify-center text-center min-h-[7.5rem] px-3 pt-5 pb-3 rounded-xl bg-white dark:bg-[#3b4252] dark:border dark:border-[#4c566a] shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
    >
      {done && <Seal size="sm" className="absolute top-2 right-2" />}
      <span
        lang="ja"
        className={`flex ${stack ? "flex-col gap-y-1.5" : "flex-wrap items-baseline justify-center"} leading-none font-bold text-gray-900 dark:text-[#eceff4] ${mincho.className} ${size}`}
      >
        {glyphs.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </span>
      {sound && (
        <span lang="ja" className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1]">
          {sound}
        </span>
      )}
      <span className="mt-2 w-full text-[11px] leading-snug text-gray-500 dark:text-[#81a1c1] line-clamp-2">{meanings}</span>
    </Link>
  );
}

export default function SpecimenPlate({ group, done }: { group: MixupGroup; done: boolean }) {
  const texts = group.family === "dokei" ? [group.members[0].text] : group.members.map((m) => m.text);
  // First sense only, but keep its parenthetical: "open (by itself) · open (something)"
  // is the whole point of 開く/開ける, and "open · open" would erase it.
  const meanings = group.members.map((m) => m.meaning.split(/[,;]/)[0].trim()).join(" · ");
  return (
    <Plate
      href={`/japanese/mix-ups/${group.slug}`}
      glyphs={texts}
      size={glyphClass(group, texts)}
      sound={soundLine(group)}
      meanings={meanings}
      done={done}
    />
  );
}
