import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My Video Library',
  // Personal, login-gated page - exclude from search index.
  robots: { index: false, follow: true },
};

export default function MyPodcastsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
