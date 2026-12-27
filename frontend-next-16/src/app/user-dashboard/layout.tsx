import { Metadata } from 'next';

export const metadata: Metadata = {
  // the root layout's template appends the brand
  title: 'Dashboard',
  description: "Today's reviews and lessons, your progress and streak, and your settings.",
  // Personal, login-gated page - exclude from search index.
  robots: { index: false, follow: true },
};

export default function UserDashboardLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
