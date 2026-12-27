import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My Vocabulary: Personal Japanese Word Bank',
  description: 'Track and review your Japanese vocabulary. Personal word bank with sentences, context, and spaced repetition review.',
  keywords: [
    'Japanese vocabulary tracker',
    'vocabulary bank',
    'Japanese word list',
    'personal vocabulary',
    'vocabulary review',
    'sentence mining vocabulary',
  ],
  openGraph: {
    title: 'My Vocabulary: Personal Japanese Word Bank',
    description: 'Track and review your Japanese vocabulary with context and sentences.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/my-vocabulary',
  },
  // Personal, login-gated word bank - keep out of the index (thin/duplicate to
  // crawlers, user-specific), but let crawlers follow its internal links.
  robots: { index: false, follow: true },
};

export default function MyVocabularyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
