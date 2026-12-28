import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'JLPT Kanji Quiz - Readings, Orthography & Meanings (N5–N3)',
  description:
    'Free interactive JLPT kanji quiz for N5–N3. Drill kanji readings (漢字読み), orthography (表記), meanings and look-alike kanji with smart distractors, audio, example words, streaks and mastery tracking.',
  keywords: [
    'JLPT kanji quiz',
    'kanji reading quiz',
    'JLPT N5 kanji',
    'JLPT N4 kanji',
    'JLPT N3 kanji',
    'kanji practice',
    'Japanese kanji test',
    'free Japanese quiz',
  ],
  openGraph: {
    title: 'JLPT Kanji Quiz | Hanabira',
    description:
      'Drill JLPT N5–N3 kanji readings, orthography and meanings in fast, gamified rounds with audio and mastery tracking.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_quick_kanji.png'],
  },
  alternates: { canonical: '/japanese/kanji-quiz' },
};

export default function KanjiQuizLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
