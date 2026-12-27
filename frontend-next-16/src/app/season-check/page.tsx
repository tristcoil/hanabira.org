import type { Metadata } from "next";
import SeasonCheckClient from "./SeasonCheckClient";

export const metadata: Metadata = {
  title: "Will I understand this show? Subtitle difficulty check",
  description:
    "Drop a season of Japanese subtitle files and see how much you already understand, episode by episode - plus the words that close the gap, ready for your reviews. Files never leave your browser.",
  // Labs until it graduates (CLAUDE.md SEO rules).
  robots: { index: false, follow: true },
};

export default function SeasonCheckPage() {
  return <SeasonCheckClient />;
}
