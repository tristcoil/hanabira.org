import { Metadata } from 'next';
import { mangaReaderFaq } from './faq';

export const metadata: Metadata = {
  title: 'Online Manga Reader with OCR - Read Japanese Manga',
  description:
    'Read Japanese manga in your browser with mokuro OCR. Tap any speech bubble for readings, meanings, grammar and flashcards; bubbles one new word away are marked for you. Try the free 5-page sample manga - no install or login needed.',
  keywords: [
    'online manga reader',
    'mokuro reader online',
    'Japanese manga reader',
    'manga reader OCR',
    'read manga in Japanese',
    'manga dictionary lookup',
    'browser manga reader',
    'learn Japanese with manga',
    'free Japanese manga sample',
  ],
  openGraph: {
    title: 'Online Manga Reader with OCR | Hanabira',
    description:
      'Read Japanese manga in-browser with mokuro OCR and instant dictionary lookups. Free 5-page sample manga included.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/manga-reader-sample-og.jpg'],
  },
  alternates: { canonical: '/manga-reader' },
};

// The FAQ rendered on the library screen, from the same list - they cannot drift.
const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: mangaReaderFaq.map(({ q, a }) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a },
  })),
};

const appJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Hanabira Manga Reader',
  url: 'https://hanabira.org/manga-reader',
  applicationCategory: 'EducationalApplication',
  operatingSystem: 'Web',
  description:
    'Browser-based Japanese manga reader with mokuro OCR, instant dictionary lookups, furigana, and flashcard mining. Includes a free 5-page sample manga.',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  isPartOf: { '@type': 'WebSite', name: 'Hanabira', url: 'https://hanabira.org' },
};

export default function MangaReaderLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(appJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      {children}
    </>
  );
}
