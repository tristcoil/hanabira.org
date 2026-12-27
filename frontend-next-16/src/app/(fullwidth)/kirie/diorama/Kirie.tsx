"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { BookOpenIcon, ScissorsIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { mountDiorama, type DioramaApi } from "./engine";
import StoryMode from "./StoryMode";

// One sheet of the diorama. `depth` drives parallax (0 = sky, 8 = nearest),
// `i` staggers the place-in animation, `sh` sets the cast-shadow length.
function Sheet({ k, depth, i, sh, place = true }: { k: string; depth: number; i: number; sh: number; place?: boolean }) {
  return (
    <div className={`kr-layer cut${place ? " place" : ""}`} data-k={k} data-depth={depth} style={{ "--i": i, "--sh": sh } as CSSProperties} aria-hidden="true">
      <svg focusable="false" />
    </div>
  );
}

export default function Kirie() {
  const ref = useRef<HTMLDivElement>(null);
  const engine = useRef<DioramaApi | null>(null);
  const openStory = useRef<() => void>(() => {});

  useEffect(() => {
    const el = ref.current!;
    // Fill the viewport below whatever site chrome sits above (nav, promo
    // banners that come and go) instead of assuming a fixed offset.
    const fit = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const h = Math.max(360, window.innerHeight - top);
      if (el.style.height !== `${h}px`) el.style.height = `${h}px`;
    };
    fit();
    const bodyRo = new ResizeObserver(fit);
    bodyRo.observe(document.body);
    window.addEventListener("resize", fit);
    const { destroy, api } = mountDiorama(el);
    engine.current = api;
    return () => {
      destroy();
      engine.current = null;
      bodyRo.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);

  return (
    <div ref={ref} className="kr-page">
      <section
        className="kr-stage"
        data-k="stage"
        aria-label="A paper-cut diorama of a Japanese spring evening: Mount Fuji, a pagoda on the hills, a river under a vermilion drum bridge, cherry trees, black pines, a torii gate with stone lanterns, bamboo, and a white fox"
      >
        <div className="kr-sky">
          <div className="kr-sky-night" />
          <svg className="kr-sky-grain" aria-hidden="true" focusable="false">
            <rect width="100%" height="100%" fill="url(#kr-grain)" />
          </svg>
          <svg className="kr-pins" data-k="pins" aria-hidden="true" focusable="false" />
        </div>
        <div className="kr-layer" data-k="hang" data-depth="0.4" aria-hidden="true" />
        <Sheet k="L0" depth={0.7} i={0} sh={2} />
        <Sheet k="L1" depth={1} i={1} sh={3} />
        <Sheet k="L2" depth={2} i={2} sh={3} />
        <Sheet k="L3" depth={3} i={3} sh={4} />
        <Sheet k="L4" depth={4} i={4} sh={4} />
        <Sheet k="L5" depth={5} i={5} sh={5} />
        <Sheet k="L6" depth={6} i={6} sh={6} />
        <div className="kr-layer cut place" data-k="L7" data-depth="7" style={{ "--i": 7, "--sh": 6 } as CSSProperties}>
          <svg focusable="false" aria-hidden="true" />
          <button type="button" className="kr-fox-btn" data-k="foxBtn" aria-label="The fox. Press to make it hop to a new spot" />
        </div>
        <canvas className="kr-layer" data-k="flies" data-depth="7.4" aria-hidden="true" />
        <div className="kr-layer" data-k="petals" data-depth="7.7" aria-hidden="true" />
        <Sheet k="L8" depth={8} i={8} sh={7} />
        <Sheet k="L9" depth={2.2} i={9} sh={9} place={false} />
        <div className="kr-vignette" aria-hidden="true" />

        <div className="kr-slip" data-k="slip" data-tone="0">
          <div className="kr-tanzaku">
            <span className="kr-slip-ja" lang="ja" data-k="slipJa" />
          </div>
          <div className="kr-slip-body">
            <p className="kr-slip-romaji" data-k="slipRomaji" />
            <p className="kr-slip-en" data-k="slipEn" />
            <p className="kr-slip-note" data-k="slipNote" />
            <button type="button" className="kr-slip-play" data-k="slipPlay" aria-label="Hear the word">
              <SpeakerWaveIcon className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* the title block of an ukiyo-e print: title cartouche, series cartouche, English label */}
      <header className="kr-cartouche">
        <h1 className="kr-car-title" lang="ja">
          <ruby>
            狐<rt>きつね</rt>
          </ruby>
          の
          <ruby>
            嫁入<rt>よめい</rt>
          </ruby>
          り
        </h1>
        <p className="kr-car-series" lang="ja">
          切り絵
        </p>
        <div className="kr-car-label">
          <p className="kr-car-kicker">Paper diorama</p>
          <p className="kr-car-en">The Fox&apos;s Wedding</p>
          <p className="kr-car-sub">Ten sheets of cut washi, a vermilion bridge, and a fox who will not sit still.</p>
        </div>
      </header>

      <nav className="kr-controls" aria-label="Diorama controls">
        <button type="button" className="kr-chip kr-chip-story" onClick={() => openStory.current()} aria-label="Read the story: 狐の嫁入り">
          <BookOpenIcon className="kr-chip-icon" aria-hidden="true" />
          <span className="kr-chip-label">
            <span lang="ja">物語</span> Story
          </span>
        </button>
        <button type="button" className="kr-chip" data-k="recut" aria-label="Recut the scene with a new pattern">
          <ScissorsIcon className="kr-chip-icon" aria-hidden="true" />
          <span className="kr-chip-label">Recut</span>
        </button>
        <button type="button" className="kr-chip" data-k="toggle" aria-pressed="false" aria-label="Switch to night">
          <span className="kr-track" aria-hidden="true">
            <span className="kr-knob">
              <svg className="k-sun" viewBox="-11 -11 22 22" focusable="false">
                <circle r="8.5" fill="#d24d34" />
              </svg>
              <svg className="k-moon" viewBox="-11 -11 22 22" focusable="false">
                <path fill="#f4ead2" d="M3.2-8.6A9 9 0 1 0 8.8 4 7.2 7.2 0 0 1 3.2-8.6z" />
              </svg>
            </span>
          </span>
          <span className="kr-chip-label" data-k="toggleLabel">
            <span lang="ja">昼</span> Day
          </span>
        </button>
      </nav>
      <p className="kr-hint" data-k="hint">
        <span data-k="hintText">
          Move to look around · <b>click anything</b> for its Japanese name
        </span>
      </p>
      <p className="sr-only" aria-live="polite" data-k="live" />
      <StoryMode engine={engine} root={ref} openRef={openStory} />

      <svg className="kr-defs" aria-hidden="true" focusable="false">
        <defs>
          <pattern id="kr-grain" patternUnits="userSpaceOnUse" width="160" height="160">
            <image data-k="grainImg" width="160" height="160" />
          </pattern>
          <radialGradient id="kr-glow">
            <stop offset="0" stopColor="#ffd98a" stopOpacity=".8" />
            <stop offset=".45" stopColor="#ffc766" stopOpacity=".24" />
            <stop offset="1" stopColor="#ffc766" stopOpacity="0" />
          </radialGradient>
          <filter id="kr-foxglow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="4" result="b" />
            <feFlood floodColor="#bfe6ff" floodOpacity=".6" />
            <feComposite in2="b" operator="in" />
            <feMerge>
              <feMergeNode />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      </svg>
    </div>
  );
}
