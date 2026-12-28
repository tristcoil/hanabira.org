// The tell, typeset. Its Japanese runs are set in Mincho a size up: at body
// size in a sans face, 未 and 末 inside a sentence are the same blob, and the
// sentence whose whole job is to name the difference must show it.

import { mincho } from "./fonts";

const CJK = /([⺀-⿟　-ヿ㐀-䶿一-鿿豈-﫿！-｠]+)/;

export default function Tell({ text, className = "" }: { text: string; className?: string }) {
  return (
    <p className={className}>
      {text.split(CJK).map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} lang="ja" className={`${mincho.className} font-bold text-[1.2em] leading-none`}>
            {part}
          </span>
        ) : (
          part
        )
      )}
    </p>
  );
}
