import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'YouTube Immersion: Learn Japanese with Videos',
  description: 'Learn Japanese through YouTube immersion. Interactive subtitles, sentence mining, comprehension scoring, and JLPT level analysis for any Japanese video.',
  keywords: [
    'YouTube Japanese learning',
    'Japanese immersion',
    'learn Japanese YouTube',
    'Japanese subtitles',
    'sentence mining',
    'comprehensible input Japanese',
    'Japanese video learning',
    'interactive subtitles',
  ],
  openGraph: {
    title: 'YouTube Immersion: Learn Japanese with Videos',
    description: 'Interactive Japanese learning through YouTube with subtitles and sentence mining.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/immersion-landing',
  },
};

export default function ImmersionLandingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
