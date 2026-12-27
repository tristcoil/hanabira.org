import type { Metadata } from "next";

// The path hub is a client page, so its metadata lives here. Lesson, kana,
// placement and test-out screens under /learn are noindexed in proxy.ts.
export const metadata: Metadata = {
  title: "Learn Japanese from Zero - Free Guided Beginner Path",
  description:
    "A free step-by-step path from zero: kana first, then words, grammar and sentences one short unit at a time, with audio for everything you read.",
};

export default function LearnLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
