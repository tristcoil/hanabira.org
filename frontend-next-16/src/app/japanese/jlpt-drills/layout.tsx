import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'JLPT Exam Drills - Grammar Form, Orthography & Mock Questions (N5–N1)',
  description:
    'Free JLPT exam-format drills for N5–N1. Real 問題 types - 文法形式の判断 grammar questions with distractors drawn from commonly-confused patterns, native example audio, mastery tracking and instant explanations.',
  keywords: [
    'JLPT practice test',
    'JLPT grammar quiz',
    'JLPT mock exam',
    'JLPT N3 grammar practice',
    'JLPT N2 grammar practice',
    '文法形式の判断',
    'Japanese grammar drill',
    'free JLPT questions',
  ],
  openGraph: {
    title: 'JLPT Exam Drills | Hanabira',
    description:
      'Drill real JLPT question formats for N5–N1: grammar form selection with commonly-confused distractors, audio examples and mastery tracking.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_grammar_quiz.png'],
  },
  alternates: { canonical: '/japanese/jlpt-drills' },
};

export default function JlptDrillsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
