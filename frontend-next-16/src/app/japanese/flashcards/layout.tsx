import { Metadata } from 'next';
import ToolAbout from '@/components/seo/ToolAbout';
import { flashcardsAbout } from './about';

export const metadata: Metadata = {
  title: 'Japanese Flashcards: JLPT Vocabulary, Kanji & Grammar',
  description: 'Free spaced-repetition flashcards for Japanese: JLPT grammar N5-N1, kanji N5-N3, the 600 essential verbs and the sentences you mine yourself, with audio.',
  keywords: [
    'Japanese flashcards',
    'JLPT flashcards',
    'kanji flashcards',
    'Japanese vocabulary flashcards',
    'SRS Japanese',
    'spaced repetition Japanese',
    'JLPT N5 flashcards',
    'JLPT N4 flashcards',
    'JLPT N3 flashcards',
    'learn Japanese vocabulary',
  ],
  openGraph: {
    title: 'Japanese Flashcards: JLPT Vocabulary, Kanji & Grammar',
    description: 'Free SRS flashcards for JLPT grammar, kanji, essential verbs and your own mined sentences, with audio.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/japanese/flashcards',
  },
};

export default function FlashcardsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <ToolAbout content={flashcardsAbout} />
    </>
  );
}
