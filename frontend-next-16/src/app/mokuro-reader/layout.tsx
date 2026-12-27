import { Metadata } from 'next';
import { mokuroFaq } from './faq';

export const metadata: Metadata = {
  title: 'Mokuro Reader: Read Japanese Manga Online with OCR',
  description:
    'Read Japanese manga with selectable OCR text, instant dictionary lookups, and flashcards - online with a free sample manga, or self-hosted for free with Docker.',
  keywords: [
    'mokuro reader',
    'read manga in Japanese',
    'Japanese manga reader',
    'manga OCR reader',
    'online mokuro',
    'Japanese immersion reading',
    'read manga online Japanese',
    'manga dictionary lookup',
  ],
  openGraph: {
    title: 'Mokuro Reader: Read Japanese Manga Online with OCR',
    description:
      'Read Japanese manga with selectable OCR text, dictionary lookups, and flashcards. Online with a free sample, or free to self-host.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/mokuro-reader',
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Mokuro Reader',
  url: 'https://hanabira.org/mokuro-reader',
  applicationCategory: 'EducationalApplication',
  operatingSystem: 'Web',
  description:
    'Read Japanese manga in the browser with selectable OCR text, dictionary lookups, and flashcards.',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  isPartOf: { '@type': 'WebSite', name: 'Hanabira', url: 'https://hanabira.org' },
};

// Mirrors the FAQ rendered on the page - both read ./faq.ts, so they cannot
// drift apart. /mokuro-reader is the highest-click page in the tool cluster
// (573 clicks/quarter) and carried no FAQPage schema until now.
const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: mokuroFaq.map((f) => ({
    '@type': 'Question',
    name: f.q,
    acceptedAnswer: { '@type': 'Answer', text: f.a },
  })),
};

export default function MokuroReaderLayout({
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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {children}
    </>
  );
}
