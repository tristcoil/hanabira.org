import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Japanese Sentence Analysis: Parse & Understand Japanese',
  description: 'Analyze Japanese sentences with our AI-powered parser. Get word-by-word breakdowns, grammar explanations, and readings for any Japanese text.',
  keywords: [
    'Japanese sentence analysis',
    'Japanese parser',
    'analyze Japanese',
    'Japanese sentence breakdown',
    'parse Japanese text',
    'Japanese grammar analysis',
    'understand Japanese sentences',
  ],
  openGraph: {
    title: 'Japanese Sentence Analysis | Hanabira',
    description: 'AI-powered Japanese sentence parser with word-by-word breakdowns.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/sentence-analysis',
  },
};

export default function SentenceAnalysisLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
