import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Japanese Typing Practice - Romaji to Kana Typewriter',
  description:
    'Practice typing Japanese for free. Type in romaji and watch it convert to hiragana, katakana, and kanji. Build typing speed and reading skills.',
  keywords: [
    'Japanese typing practice',
    'type in Japanese',
    'romaji to kana',
    'Japanese typewriter',
    'hiragana typing',
    'learn to type Japanese',
  ],
  openGraph: {
    title: 'Japanese Typing Practice | Hanabira',
    description: 'Free Japanese typing practice - romaji converts to kana and kanji.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_landing.png'],
  },
  alternates: { canonical: '/typewriter' },
};

export default function TypewriterLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
