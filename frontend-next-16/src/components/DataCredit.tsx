/**
 * One attribution line for pages built on outside data - each source linked,
 * each license linked, and the adaptation stated (CC BY-SA asks for all three).
 * Keep the entries in step with the CREDITS.md files next to the data and the
 * credits on /about.
 */

const SOURCES = {
  kanjidic: {
    name: "KANJIDIC2, Electronic Dictionary Research and Development Group",
    href: "https://www.edrdg.org/wiki/index.php/KANJIDIC_Project",
    license: "CC BY-SA 4.0",
    licenseHref: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  kanjivg: {
    name: "KanjiVG, Ulrich Apel",
    href: "https://kanjivg.tagaini.net/",
    license: "CC BY-SA 3.0",
    licenseHref: "https://creativecommons.org/licenses/by-sa/3.0/",
  },
  jmdict: {
    name: "JMdict, Electronic Dictionary Research and Development Group",
    href: "https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project",
    license: "CC BY-SA 4.0",
    licenseHref: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
} as const;

export type SourceId = keyof typeof SOURCES;

const link = "underline decoration-dotted underline-offset-2 hover:text-gray-700 dark:hover:text-[#d8dee9]";

export default function DataCredit({
  sources,
  what,
  own = false,
  className = "",
}: {
  sources: SourceId[];
  /** What the sources provide here, e.g. "Readings and words". */
  what: string;
  /** Hanabira's own vocabulary is part of the data too. */
  own?: boolean;
  className?: string;
}) {
  return (
    <p className={`text-xs text-gray-500 dark:text-[#81a1c1] ${className}`}>
      {what}:{" "}
      {sources.map((id, i) => {
        const s = SOURCES[id];
        return (
          <span key={id}>
            {i > 0 && (i === sources.length - 1 && !own ? " and " : "; ")}
            <a href={s.href} target="_blank" rel="noopener noreferrer" className={link}>
              {s.name}
            </a>{" "}
            (
            <a href={s.licenseHref} target="_blank" rel="noopener noreferrer license" className={link}>
              {s.license}
            </a>
            )
          </span>
        );
      })}
      {own && "; and Hanabira's own vocabulary"}. {sources.length > 1 || own ? "Adapted and combined" : "Adapted"} by Hanabira; the result is shared under{" "}
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer license" className={link}>
        CC BY-SA 4.0
      </a>
      .
    </p>
  );
}
