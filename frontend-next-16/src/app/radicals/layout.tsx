import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Japanese Radicals: Complete Kanji Radical Guide',
  description: 'Learn Japanese kanji radicals with meanings and stroke counts. Essential building blocks for understanding and memorizing kanji characters.',
  keywords: [
    'kanji radicals',
    'Japanese radicals',
    'bushu',
    'kanji components',
    'learn radicals',
    'radical meanings',
    'kanji building blocks',
    'radical list',
  ],
  openGraph: {
    title: 'Japanese Radicals: Complete Kanji Radical Guide',
    description: 'Learn the essential building blocks of kanji with our radical guide.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/radicals',
  },
};

export default function RadicalsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
