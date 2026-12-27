import type { Metadata } from "next";

// Kana units are app screens (noindex). Set here rather than in proxy.ts: unit
// ids like "0.1" contain a dot, and the proxy matcher skips dotted paths as
// static files, so a proxy header would never be sent.
export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

export default function KanaUnitLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
