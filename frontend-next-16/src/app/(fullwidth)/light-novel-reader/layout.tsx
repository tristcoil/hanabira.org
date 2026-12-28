import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Light Novel Reader with OCR - Read Japanese Novels from Screenshots',
  description:
    'Turn screenshots of Japanese light novels and e-books into readable, tappable text. Vertical-text OCR built for novels, instant dictionary lookups, furigana, per-page idiom & vocabulary AI analysis, and SRS flashcards.',
  keywords: [
    'light novel reader',
    'Japanese light novel OCR',
    'read Japanese light novels',
    'vertical Japanese text OCR',
    'tategaki OCR',
    'Japanese novel dictionary lookup',
    'learn Japanese with light novels',
    'Japanese e-book OCR reader',
  ],
  openGraph: {
    title: 'Light Novel Reader with OCR | Hanabira',
    description:
      'Screenshot your Japanese e-book pages, drop them in, and read them as tappable text with dictionary lookups, AI idiom analysis, and flashcards.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_immersion_20250228.png'],
  },
  alternates: { canonical: '/light-novel-reader' },
};

export default function LightNovelReaderLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
