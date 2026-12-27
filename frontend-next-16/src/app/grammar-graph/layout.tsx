import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sentence Analyzer: Japanese Parse Trees',
  description: 'Analyze Japanese sentences as visual parse trees. Break complex sentences into grammatical relationships with AI-powered grammar breakdowns and explanations.',
  keywords: [
    'Japanese sentence analyzer',
    'Japanese parse tree',
    'sentence diagram Japanese',
    'Japanese grammar breakdown',
  ],
  openGraph: {
    title: 'Sentence Analyzer | Hanabira',
    description: 'Visual parse trees and AI grammar breakdowns for Japanese sentences.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/grammar-graph',
  },
};

export default function GrammarGraphLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
