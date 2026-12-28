// The same look-alikes in the three typefaces a learner actually meets. Fonts
// change exactly the details look-alikes hinge on (stroke lengths, hooks,
// where a stroke stops), so recognising the shape in all three is the skill.

import { GOTHIC_STACK, kyokasho, mincho } from "./fonts";

const FACES = [
  { key: "mincho", ja: "明朝", en: "Print", note: "books, newspapers", className: `${mincho.className} font-medium`, style: undefined },
  { key: "gothic", ja: "ゴシック", en: "Screen", note: "apps, signs, subtitles", className: "font-medium", style: { fontFamily: GOTHIC_STACK } },
  { key: "kyokasho", ja: "教科書体", en: "Textbook", note: "closest to handwriting", className: kyokasho.className, style: undefined },
] as const;

export default function TypefaceTriad({ texts, words = false }: { texts: string[]; words?: boolean }) {
  const many = texts.length >= 4;
  const glyphSize = words ? "text-2xl sm:text-4xl" : many ? "text-4xl sm:text-5xl" : "text-5xl sm:text-6xl";
  // Kanji stay on one line (a gap small enough for four on a phone); four
  // words would not fit, so they settle into a 2 x 2 block instead of wrapping raggedly.
  const row =
    words && many
      ? "grid grid-cols-2 sm:flex sm:flex-nowrap justify-items-center items-baseline justify-center gap-x-6 sm:gap-x-10 gap-y-3"
      : `flex flex-nowrap items-baseline justify-center ${many ? "gap-x-3 sm:gap-x-8" : "gap-x-6 sm:gap-x-10"}`;
  return (
    <div>
      <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
        {FACES.map((f) => (
          <div key={f.key} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
            <div className="w-16 sm:w-36 shrink-0">
              <p className="text-sm text-gray-700 dark:text-[#d8dee9]" lang="ja">
                {f.ja}
              </p>
              <p className="text-[11px] leading-tight text-gray-400 dark:text-[#81a1c1]">
                {f.en}
                <span className="hidden sm:inline"> - {f.note}</span>
              </p>
            </div>
            <div className={`flex-1 min-w-0 ${row}`}>
              {texts.map((t) => (
                <span key={t} lang="ja" className={`${glyphSize} leading-none text-gray-900 dark:text-[#eceff4] ${f.className}`} style={f.style}>
                  {t}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-center text-xs text-gray-500 dark:text-[#81a1c1]">
        Typefaces move exactly the details look-alikes hinge on. Learn the shape, not the font.
      </p>
    </div>
  );
}
