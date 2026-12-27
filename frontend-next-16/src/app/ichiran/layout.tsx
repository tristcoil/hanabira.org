import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Japanese Text Parser (Ichiran): Analyze Japanese Sentences',
  description: 'Parse Japanese text with readings, meanings, and grammar breakdowns. Powered by Ichiran morphological analyzer. Perfect for reading practice and learning.',
  keywords: [
    'Japanese text parser',
    'Ichiran',
    'Japanese analyzer',
    'parse Japanese',
    'Japanese morphological analysis',
    'furigana generator',
    'Japanese reading helper',
    'Japanese text tool',
    'learn Japanese reading',
  ],
  openGraph: {
    title: 'Japanese Text Parser (Ichiran) | Hanabira',
    description: 'Parse any Japanese text with readings, meanings, and grammar analysis.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/ichiran',
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Japanese Text Parser (Ichiran)',
  url: 'https://hanabira.org/ichiran',
  applicationCategory: 'EducationalApplication',
  operatingSystem: 'Web',
  description:
    'Parse any Japanese text into words with readings, meanings, and grammar breakdowns using the Ichiran analyzer.',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  isPartOf: { '@type': 'WebSite', name: 'Hanabira', url: 'https://hanabira.org' },
};

export default function IchiranLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {children}
    </>
  );
}
