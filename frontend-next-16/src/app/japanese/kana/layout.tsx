import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Hiragana & Katakana Chart: Complete Japanese Kana Guide',
  description: 'Interactive hiragana and katakana charts with pronunciation. Learn the Japanese alphabet with our free visual guide. Perfect for beginners.',
  keywords: [
    'hiragana chart',
    'katakana chart',
    'hiragana',
    'katakana',
    'Japanese alphabet',
    'kana chart',
    'learn hiragana',
    'learn katakana',
    'hiragana pronunciation',
    'katakana pronunciation',
    'Japanese kana',
    'hiragana table',
    'katakana table',
  ],
  openGraph: {
    title: 'Hiragana & Katakana Chart | Hanabira',
    description: 'Interactive hiragana and katakana charts with pronunciation. Learn the Japanese alphabet free.',
    type: 'website',
    siteName: 'Hanabira',
    url: 'https://hanabira.org/japanese/kana',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Hiragana & Katakana Chart | Hanabira',
    description: 'Interactive hiragana and katakana charts with pronunciation. Learn the Japanese alphabet free.',
  },
  alternates: {
    canonical: '/japanese/kana',
  },
};

export default function KanaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
