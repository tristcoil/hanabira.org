import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Japanese Translator - Free AI Translation',
  description:
    'Free Japanese translator for language learners. Translate text both ways with romanization, powered by AI. No ads, no signup required.',
  keywords: [
    'Japanese translator',
    'Japanese to English translation',
    'free translator',
    'language learning translator',
  ],
  openGraph: {
    title: 'Japanese Translator | Hanabira',
    description: 'Free AI translator for Japanese, with romanization.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_landing.png'],
  },
  alternates: { canonical: '/translate' },
};

export default function TranslateLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
