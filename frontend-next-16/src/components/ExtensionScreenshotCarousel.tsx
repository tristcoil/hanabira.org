'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';

import hanabira_chrome_extension from '@public/img/screenshots_immersion/chrome_extension.png';
import hanabira_netflix_immersion from '@public/img/screenshots_immersion/netflix_immersion.png';

const slides = [
  {
    src: hanabira_chrome_extension,
    alt: 'Hanabira Chrome extension showing dual subtitles and dictionary on YouTube',
    caption: (
      <>
        Screenshot from{' '}
        <a
          href="https://www.youtube.com/@Wasabito.Listening.Japanese"
          target="_blank"
          rel="noopener noreferrer"
          className="text-slate-600 underline hover:text-slate-800"
        >
          Wasabi Japanese YouTube Channel
        </a>
      </>
    ),
    label: 'YouTube',
  },
  {
    src: hanabira_netflix_immersion,
    alt: 'Hanabira Chrome extension showing dual subtitles with furigana on Netflix',
    caption: 'Netflix immersion with dual subtitles and furigana',
    label: 'Netflix',
  },
];

export default function ExtensionScreenshotCarousel() {
  const [current, setCurrent] = useState(0);

  // Auto-advance every 5 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrent((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="relative">
      {/* Image with crossfade - fixed aspect ratio prevents layout shift between slides */}
      <div className="relative aspect-[17/10] overflow-hidden rounded-xl bg-gray-50 shadow-xl ring-1 ring-black ring-opacity-5">
        {slides.map((slide, i) => (
          <div
            key={i}
            className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
              i === current ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <Image
              className="object-contain"
              src={slide.src}
              alt={slide.alt}
              fill
              sizes="(max-width: 768px) 100vw, 50vw"
              loading={i === 0 ? 'eager' : 'lazy'}
            />
          </div>
        ))}
      </div>

      {/* Caption */}
      <div className="mt-3 text-center text-sm text-gray-700">
        {slides[current].caption}
      </div>

      {/* Dot indicators */}
      <div className="mt-3 flex items-center justify-center gap-3">
        {slides.map((slide, i) => (
          <button
            key={i}
            onClick={() => setCurrent(i)}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              i === current
                ? 'bg-sky-100 text-sky-700'
                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                i === current ? 'bg-sky-500' : 'bg-gray-400'
              }`}
            />
            {slide.label}
          </button>
        ))}
      </div>
    </div>
  );
}
