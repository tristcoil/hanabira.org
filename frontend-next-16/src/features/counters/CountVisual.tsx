"use client";

// What is being counted, drawn: three pencils for 三本, a clock at four for
// 四時, a calendar page for 九月. Beginners see the quantity before the word.

import { MINCHO } from "@/features/sound-families/ComponentGlyph";
import { COUNT_EMOJI, numberKanji, type Counter } from "./counters";

const CSS = `
@keyframes cv-pop{from{opacity:0;transform:scale(.4) translateY(6px)}to{opacity:1;transform:none}}
.cv-pop{display:inline-block;animation:cv-pop .38s cubic-bezier(.3,1.5,.5,1) both}
@media (prefers-reduced-motion:reduce){.cv-pop{animation:none}}
`;

// rounded so server and browser print the same SVG attributes
const r2 = (v: number) => Math.round(v * 100) / 100;

function Clock({ hour, minute }: { hour: number; minute: number }) {
  const h = ((hour % 12) + minute / 60) * 30;
  const m = minute * 6;
  const hand = (deg: number, len: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return { x2: r2(50 + Math.cos(a) * len), y2: r2(50 + Math.sin(a) * len) };
  };
  return (
    <svg viewBox="0 0 100 100" className="w-24 h-24" role="img" aria-label={`A clock at ${hour}:${String(minute).padStart(2, "0")}`}>
      <circle cx="50" cy="50" r="46" className="fill-white dark:fill-[#3b4252] stroke-gray-300 dark:stroke-[#4c566a]" strokeWidth="2" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30 * Math.PI) / 180;
        const r0 = i % 3 === 0 ? 36 : 39;
        return <line key={i} x1={r2(50 + Math.sin(a) * r0)} y1={r2(50 - Math.cos(a) * r0)} x2={r2(50 + Math.sin(a) * 43)} y2={r2(50 - Math.cos(a) * 43)} className="stroke-gray-400 dark:stroke-[#81a1c1]" strokeWidth={i % 3 === 0 ? 2 : 1} />;
      })}
      <line x1="50" y1="50" {...hand(h, 24)} className="stroke-gray-900 dark:stroke-[#eceff4] transition-all duration-500" strokeWidth="4" strokeLinecap="round" />
      <line x1="50" y1="50" {...hand(m, 36)} className="stroke-indigo-600 dark:stroke-[#88c0d0] transition-all duration-500" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="50" cy="50" r="3" className="fill-gray-900 dark:fill-[#eceff4]" />
    </svg>
  );
}

function CalendarPage({ top, big }: { top: string; big: string }) {
  return (
    <div className="w-24 rounded-lg overflow-hidden shadow-sm border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-center">
      <div className="bg-red-700 dark:bg-[#bf616a] text-[#fbefe4] text-xs py-1" lang="ja" style={{ fontFamily: MINCHO }}>
        {top}
      </div>
      <div className="py-2 text-4xl text-gray-900 dark:text-[#eceff4] tabular-nums" style={{ fontFamily: MINCHO }}>
        {big}
      </div>
    </div>
  );
}

export default function CountVisual({ counter, n }: { counter: Counter; n: number }) {
  let body: React.ReactNode = null;
  if (counter.id === "ji") body = <Clock hour={n} minute={0} />;
  else if (counter.id === "fun") body = <Clock hour={12} minute={n} />;
  else if (counter.id === "gatsu") body = <CalendarPage top="暦" big={`${numberKanji(n)}月`} />;
  else if (counter.id === "nichi") body = <CalendarPage top="日付" big={String(n)} />;
  else {
    const e = COUNT_EMOJI[counter.id];
    if (!e) return null;
    body =
      n <= 10 ? (
        <span className="text-3xl leading-none tracking-wide" aria-label={`${n} ${counter.gloss}`} role="img">
          {Array.from({ length: n }, (_, i) => (
            <span key={`${counter.id}-${n}-${i}`} className="cv-pop" style={{ animationDelay: `${i * 55}ms` }}>
              {e}
            </span>
          ))}
        </span>
      ) : (
        <span className="text-3xl" role="img" aria-label={`${n} ${counter.gloss}`}>
          {e} <span className="text-lg text-gray-500 dark:text-[#81a1c1]">× {n.toLocaleString()}</span>
        </span>
      );
  }
  return (
    <div className="flex items-center min-h-[3rem]">
      <style>{CSS}</style>
      {body}
    </div>
  );
}
