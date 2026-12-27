import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Japanese Podcasts for Language Learning',
  description: 'Curated Japanese podcasts for language learners. Listen to native content with transcripts and vocabulary support.',
  keywords: [
    'Japanese podcasts',
    'learn Japanese listening',
    'Japanese listening practice',
    'language learning podcasts',
  ],
  openGraph: {
    title: 'Japanese Podcasts for Learning',
    description: 'Curated podcasts for Japanese language learners.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/podcasts',
  },
};

export default function PodcastsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
