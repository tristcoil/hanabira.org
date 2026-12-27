'use client';

// The manga reader lives in src/features/manga/reader (store, controllers and
// components); src/app/manga-reader/TECHNICAL_DESIGN.md describes how.

import MangaReaderApp from '@/features/manga/reader/MangaReaderApp';

export default function MangaReaderPage() {
  return <MangaReaderApp />;
}
