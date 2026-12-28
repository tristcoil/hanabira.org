// Bracket ruby ("日[に]本[ほん]語[ご]を…") with the page's kanji picked out in
// the accent colour. Server-safe: no state, no hooks. Its client wrapper
// (PersonalRubyLine in KanjiWordsKnowledge.tsx) passes `known` so runs whose
// kanji the learner all knows hide their reading until tapped; without it
// the output is exactly the server markup.

const RUBY_RE = /([一-龯㐀-䶿々]+)\[([^\]]+)\]/g;

export default function RubyLine({
  text,
  mark,
  className = "",
  known,
  revealed,
  onReveal,
}: {
  text: string;
  mark: string;
  className?: string;
  /** True when every kanji of a ruby base is known (personal furigana). */
  known?: (base: string) => boolean;
  /** Indexes of known runs the learner tapped open. */
  revealed?: ReadonlySet<number>;
  onReveal?: (index: number) => void;
}) {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(RUBY_RE)) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const hit = m[1].includes(mark);
    const index = key++;
    const hidden = known?.(m[1]) ? !revealed?.has(index) : false;
    // The reading keeps its space while hidden (visibility), so nothing shifts.
    const rt = (
      <rt className={`text-[0.5em] font-normal text-gray-500 dark:text-[#81a1c1]${hidden ? " invisible" : ""}`}>{m[2]}</rt>
    );
    nodes.push(
      known?.(m[1]) ? (
        <ruby
          key={index}
          data-known="1"
          className={`${hit ? "text-indigo-600 dark:text-[#88c0d0] " : ""}cursor-pointer`}
          role="button"
          tabIndex={0}
          aria-label={hidden ? `${m[1]}: show the reading` : `${m[1]} (${m[2]})`}
          onClick={() => onReveal?.(index)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onReveal?.(index);
            }
          }}
        >
          {m[1]}
          <rp>(</rp>
          {rt}
          <rp>)</rp>
        </ruby>
      ) : (
        <ruby key={index} className={hit ? "text-indigo-600 dark:text-[#88c0d0]" : undefined}>
          {m[1]}
          <rp>(</rp>
          {rt}
          <rp>)</rp>
        </ruby>
      ),
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return (
    <span lang="ja" className={className}>
      {nodes}
    </span>
  );
}
