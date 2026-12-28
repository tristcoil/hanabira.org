import { Metadata } from 'next';
import ToolAbout from '@/components/seo/ToolAbout';
import { textParserAbout } from './about';

export const metadata: Metadata = {
  title: 'Japanese Text Parser - Immersion Reader with Dictionary',
  description:
    'Paste any Japanese text or a YouTube video and read it with furigana, instant word-by-word dictionary lookups, and audio. A free immersion reader for learners.',
  keywords: [
    'Japanese text parser',
    'Japanese immersion reader',
    'YouTube Japanese immersion',
    'furigana reader',
    'Japanese reading tool',
    'sentence mining',
    'Japanese dictionary lookup',
  ],
  openGraph: {
    title: 'Japanese Text Parser - Immersion Reader | Hanabira',
    description:
      'Read any Japanese text or YouTube video with furigana, dictionary lookups, and audio.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_immersion_20250228.png'],
  },
  alternates: { canonical: '/text-parser' },
};

export default function TextParserLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ToolAbout content={textParserAbout} />
    </>
  );
}
