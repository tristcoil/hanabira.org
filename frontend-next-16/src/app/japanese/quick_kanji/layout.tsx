import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Quick Kanji Review: Japanese Kanji Practice',
  description: 'Quick kanji review and practice tool. Learn Japanese kanji with readings, meanings, and audio pronunciation. Perfect for JLPT preparation.',
  keywords: [
    'kanji practice',
    'learn kanji',
    'kanji review',
    'Japanese kanji',
    'kanji readings',
    'JLPT kanji',
    'kanji meanings',
  ],
  openGraph: {
    title: 'Quick Kanji Review | Hanabira',
    description: 'Quick kanji review tool with readings, meanings, and audio.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/japanese/quick_kanji',
  },
};

export default function QuickKanjiLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
