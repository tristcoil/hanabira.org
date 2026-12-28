'use client';

import { useState, useEffect } from 'react';

// The rotator names the *content* the visitor already loves ("the anime you
// rewatch") rather than the method ("real immersion").
//
// Every noun here is a promise, so it must name content we actually support.
// "the webtoon you follow" was removed for exactly that reason - there is no
// webtoon reader. Anime and YouTube (extension + text parser), manga (Mokuro
// reader). Check before adding one.
const HOOKS = [
  { lang: 'Japanese', noun: 'the anime you rewatch',        subtitle: '日本語理解への道',          color: 'text-indigo-600' },
  { lang: 'Japanese', noun: 'the manga on your shelf',      subtitle: '日本語理解への道',          color: 'text-indigo-600' },
  { lang: 'Japanese', noun: 'the YouTube you binge',        subtitle: '日本語理解への道',          color: 'text-indigo-600' },
];

export default function HeroHeadline() {
  const [idx, setIdx]       = useState(0);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const interval = setInterval(() => {
      setFading(true);
      setTimeout(() => {
        setIdx((i) => (i + 1) % HOOKS.length);
        setFading(false);
      }, 350);
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const hook = HOOKS[idx];

  return (
    <>
      {/* Every noun below is short enough to set on one line from sm up and two
          lines below it, so min-h reserves exactly that and nothing jumps when
          the phrase swaps. Keep new nouns under ~24 characters. */}
      <h1 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-5xl">
        <span className="block">
          Learn{' '}
          <span className={`transition-opacity duration-300 ${hook.color} ${fading ? 'opacity-0' : 'opacity-100'}`}>
            {hook.lang}
          </span>{' '}
          from
        </span>
        <span
          className={`block min-h-[2.4em] sm:min-h-[1.1em] transition-opacity duration-300 ${fading ? 'opacity-0' : 'opacity-100'}`}
        >
          {hook.noun}.
        </span>
      </h1>

      <p className={`hidden md:block text-xl mt-5 font-bold tracking-tight text-gray-500 transition-opacity duration-300 ${fading ? 'opacity-0' : 'opacity-100'}`}>
        {hook.subtitle}
      </p>
    </>
  );
}
