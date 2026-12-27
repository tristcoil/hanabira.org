import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My Articles',
  // Personal, login-gated user content - exclude from search index.
  robots: { index: false, follow: true },
};

export default function CustomTextLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
