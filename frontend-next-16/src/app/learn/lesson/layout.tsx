import type { Metadata } from "next";

// Lesson players are app screens (noindex). Set here rather than in proxy.ts:
// unit ids like "1.2" contain a dot, and the proxy matcher skips dotted paths
// as static files, so a proxy header would never be sent.
export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

export default function LessonLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
