import { Metadata } from 'next';
import ToolAbout from '@/components/seo/ToolAbout';
import { ocrAbout } from './about';

export const metadata: Metadata = {
  title: 'Japanese OCR - Book & Textbook Text Scanner',
  description:
    'Free online OCR for Japanese learners. Extract text from books, textbooks and light novels - with furigana, translations, and instant dictionary lookups.',
  keywords: [
    'Japanese OCR',
    'Japanese book OCR',
    'textbook OCR Japanese',
    'extract Japanese text',
    'Japanese text recognition',
    'scan Japanese text',
  ],
  openGraph: {
    title: 'Japanese OCR - Book & Textbook Scanner | Hanabira',
    description:
      'Extract and look up Japanese text from books and textbooks in your browser. Free.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_immersion_20250228.png'],
  },
  alternates: { canonical: '/ocr' },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Japanese OCR',
  url: 'https://hanabira.org/ocr',
  applicationCategory: 'EducationalApplication',
  operatingSystem: 'Web',
  description:
    'Extract and parse Japanese text from books and textbooks with automatic OCR.',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  isPartOf: { '@type': 'WebSite', name: 'Hanabira', url: 'https://hanabira.org' },
};

export default function OcrLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {children}
      <ToolAbout content={ocrAbout} />
    </>
  );
}
