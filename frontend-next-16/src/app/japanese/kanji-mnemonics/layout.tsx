import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Kanji Mnemonics - Memorable Stories for Every Kanji',
  description:
    'Learn kanji faster with mnemonics: vivid memory stories built from radicals and components. Free JLPT kanji mnemonics with readings and meanings.',
  keywords: [
    'kanji mnemonics',
    'kanji memory stories',
    'how to remember kanji',
    'learn kanji fast',
    'kanji radicals mnemonics',
    'JLPT kanji',
  ],
  openGraph: {
    title: 'Kanji Mnemonics | Hanabira',
    description: 'Memorable mnemonic stories to learn every kanji from its radicals.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_kanji_flashcards.png'],
  },
  alternates: { canonical: '/japanese/kanji-mnemonics' },
};

export default function KanjiMnemonicsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
