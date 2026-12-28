import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Japanese Word Relations: Vocabulary Network',
  description: 'Explore Japanese vocabulary connections. See related words, synonyms, antonyms, and semantic relationships to build a deeper understanding.',
  keywords: [
    'Japanese word relations',
    'Japanese vocabulary network',
    'related Japanese words',
    'Japanese synonyms',
    'word associations Japanese',
  ],
  openGraph: {
    title: 'Japanese Word Relations | Hanabira',
    description: 'Explore vocabulary connections and related Japanese words.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/word-relations',
  },
};

export default function WordRelationsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
