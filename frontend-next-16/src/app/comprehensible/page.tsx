import { Metadata } from "next";
import ComprehensibleClient from "./ComprehensibleClient";

const JAPANESE: Metadata = {
  title: "Ready for you - Japanese you can actually understand",
  description:
    "Every video in the library ranked by how much of it you understand right now, using your own vocabulary. Find the hardest thing you can still follow - and the handful of words that unlock the next one.",
  keywords: [
    "comprehensible input Japanese",
    "what Japanese can I understand",
    "i+1 Japanese immersion",
    "Japanese listening at my level",
    "Japanese vocabulary coverage",
  ],
  alternates: { canonical: "/comprehensible" },
};

export async function generateMetadata(): Promise<Metadata> {
  return JAPANESE;
}

export default function ComprehensiblePage() {
  return <ComprehensibleClient />;
}
