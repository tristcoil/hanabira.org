import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Japanese Word Hierarchy Library - Vocabulary Relations',
  description:
    'Explore Japanese vocabulary as connected word families: synonyms, antonyms, and related terms organized into hierarchies. A free way to learn words in context.',
  keywords: [
    'Japanese word relations',
    'Japanese vocabulary hierarchy',
    'word families Japanese',
    'Japanese synonyms antonyms',
    'vocabulary network',
    'learn Japanese words in context',
  ],
  openGraph: {
    title: 'Japanese Word Hierarchy Library | Hanabira',
    description: 'Japanese vocabulary organized into connected word families and hierarchies.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_grammar_graph.png'],
  },
  alternates: { canonical: '/word-relations-library' },
};

export default function WordRelationsLibraryLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
