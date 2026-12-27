import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Interactive Kanji Dashboard - Browse JLPT Kanji',
  description:
    'Browse and study kanji by JLPT level in an interactive dashboard: readings, meanings, stroke order, radicals, and example vocabulary. Free and open-source.',
  keywords: [
    'kanji dashboard',
    'JLPT kanji list',
    'study kanji by level',
    'kanji readings meanings',
    'interactive kanji',
    'learn kanji JLPT',
  ],
  openGraph: {
    title: 'Interactive Kanji Dashboard | Hanabira',
    description: 'Browse and study JLPT kanji with readings, stroke order, and vocabulary.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_kanji_flashcards.png'],
  },
  alternates: { canonical: '/kanji-dashboard-prod' },
};

export default function KanjiDashboardLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
