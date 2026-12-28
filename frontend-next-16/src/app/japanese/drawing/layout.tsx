import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Kanji Writing Practice - Stroke Order Drawing Canvas',
  description:
    'Practice writing any kanji with a free drawing canvas and stroke order guides. Learn correct stroke order for JLPT kanji, hiragana, and katakana.',
  keywords: [
    'kanji writing practice',
    'kanji stroke order',
    'draw kanji',
    'practice writing Japanese',
    'kanji canvas',
    'how to write kanji',
  ],
  openGraph: {
    title: 'Kanji Writing Practice | Hanabira',
    description: 'Free drawing canvas with stroke order guides for kanji and kana.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_kanji_flashcards.png'],
  },
  alternates: { canonical: '/japanese/drawing' },
};

export default function DrawingLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
