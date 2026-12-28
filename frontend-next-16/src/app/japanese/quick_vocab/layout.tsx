import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Quick JLPT Vocabulary Review - Japanese Words Practice',
  description:
    'Review Japanese vocabulary fast. Free JLPT N5–N1 word practice with readings, meanings, example sentences, and audio. Perfect for exam prep.',
  keywords: [
    'JLPT vocabulary',
    'Japanese vocabulary practice',
    'quick vocab review',
    'Japanese words JLPT',
    'learn Japanese vocabulary',
    'JLPT word list',
  ],
  openGraph: {
    title: 'Quick JLPT Vocabulary Review | Hanabira',
    description: 'Fast Japanese vocabulary practice with readings, meanings, and audio.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_jlpt_vocab.png'],
  },
  alternates: { canonical: '/japanese/quick_vocab' },
};

export default function QuickVocabLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
