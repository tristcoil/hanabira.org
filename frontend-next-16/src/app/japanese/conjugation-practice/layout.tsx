import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Japanese Verb Conjugation Practice - Free Drill Trainer',
  description:
    'Practice Japanese verb conjugation for free: ます, て-form, negative, past, potential, passive and more. Godan, ichidan and irregular verbs with hints, furigana, romaji input and adaptive drills.',
  keywords: [
    'Japanese verb conjugation practice',
    'conjugation drill',
    'te form practice',
    'godan ichidan verbs',
    'JLPT N5 verbs',
    'JLPT N4 verbs',
    'Japanese verb trainer',
    'masu form quiz',
  ],
  openGraph: {
    title: 'Japanese Verb Conjugation Practice | Hanabira',
    description:
      'Free adaptive Japanese verb conjugation drills - te-form, negative, past, potential and more, with hints and furigana.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_landing.png'],
  },
  alternates: { canonical: '/japanese/conjugation-practice' },
};

export default function ConjugationPracticeLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
