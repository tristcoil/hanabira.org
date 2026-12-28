import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'JLPT Vocabulary Quiz - Definitions, Listening & Matching (N5–N3)',
  description:
    'Free interactive JLPT vocabulary quiz for N5–N3. Learn words through monolingual Japanese definitions (言い換え), listening questions with audio, paraphrase and matching rounds - with smart distractors, streaks and mastery tracking.',
  keywords: [
    'JLPT vocabulary quiz',
    'Japanese vocabulary practice',
    'JLPT N5 vocabulary',
    'JLPT N4 vocabulary',
    'JLPT N3 vocabulary',
    'Japanese definitions quiz',
    'Japanese listening practice',
    'free Japanese quiz',
  ],
  openGraph: {
    title: 'JLPT Vocabulary Quiz | Hanabira',
    description:
      'Drill JLPT N5–N3 vocabulary with Japanese definitions, listening and matching rounds in fast, gamified sessions with audio and mastery tracking.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_word_quiz.png'],
  },
  alternates: { canonical: '/japanese/vocab-quiz' },
};

export default function VocabQuizLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
