// A sound component, drawn with the font when every Japanese font has it
// (JIS X 0208) and from its KanjiVG strokes otherwise - 僉, 戋 or 喿 exactly
// as they appear inside 検, 浅 or 操, never a tofu box.

import type { SoundFamily } from "./types";

export const MINCHO = `"Hiragino Mincho ProN", "Yu Mincho", YuMincho, "Noto Serif JP", "Noto Serif CJK JP", var(--font-noto-jp), serif`;

type Strokes = NonNullable<SoundFamily["strokes"]>;

function frame({ box: [x0, y0, x1, y1] }: Strokes) {
  const side = Math.max(x1 - x0, y1 - y0) + 5;
  return { side, left: (x0 + x1) / 2 - side / 2, top: (y0 + y1) / 2 - side / 2 };
}

/** Inline, text-sized: the SVG takes the size of 1em. */
export function ComponentGlyph({ glyph, strokes, className = "", font = MINCHO }: { glyph: string; strokes?: Strokes; className?: string; font?: string }) {
  if (!strokes) {
    return (
      <span lang="ja" className={className} style={{ fontFamily: font }}>
        {glyph}
      </span>
    );
  }
  const { side, left, top } = frame(strokes);
  return (
    <svg viewBox={`${left} ${top} ${side} ${side}`} role="img" aria-label={glyph} className={`inline-block w-[0.92em] h-[0.92em] align-[-0.1em] ${className}`}>
      <g fill="none" stroke="currentColor" strokeWidth={side * 0.058} strokeLinecap="round" strokeLinejoin="round">
        {strokes.d.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}

/** Inside another SVG, centred on (0, y) and `size` units tall. */
export function ComponentGlyphSvg({ glyph, strokes, size, y = 0, className, font = MINCHO }: { glyph: string; strokes?: Strokes; size: number; y?: number; className?: string; font?: string }) {
  if (!strokes) {
    return (
      <text y={y} fontSize={size} textAnchor="middle" dominantBaseline="central" style={{ fontFamily: font }} className={className} lang="ja">
        {glyph}
      </text>
    );
  }
  const { side, left, top } = frame(strokes);
  const k = (size * 0.88) / side;
  return (
    <g transform={`translate(${-size * 0.44} ${y - size * 0.44}) scale(${k}) translate(${-left} ${-top})`} className={className}>
      <g fill="none" stroke="currentColor" strokeWidth={side * 0.058} strokeLinecap="round" strokeLinejoin="round">
        {strokes.d.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </g>
  );
}
