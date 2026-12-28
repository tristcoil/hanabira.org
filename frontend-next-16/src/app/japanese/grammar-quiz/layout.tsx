import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'JLPT Grammar Quiz - Test Your Japanese Grammar Free',
  description:
    'Test your Japanese grammar with a free interactive quiz. Practice JLPT N3 grammar points (more levels coming) with drag-and-drop or typing exercises, native-checked sentences, audio, furigana, and SRS integration.',
  keywords: [
    'JLPT grammar quiz',
    'Japanese grammar quiz',
    'Japanese grammar test',
    'JLPT practice',
    'grammar practice Japanese',
    'free Japanese quiz',
  ],
  openGraph: {
    title: 'JLPT Grammar Quiz | Hanabira',
    description: 'Free interactive Japanese grammar quiz with instant feedback.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_grammar_quiz.png'],
  },
  alternates: { canonical: '/japanese/grammar-quiz' },
};

export default function GrammarQuizLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
