import { Metadata } from "next";
import ToolAbout from "@/components/seo/ToolAbout";
import { epubAbout } from "./about";

export const metadata: Metadata = {
  title: "Japanese EPUB Reader - Immersion Reading with Dictionary",
  description:
    "Open any Japanese EPUB and read it with furigana, instant word-by-word dictionary lookups, and sentence mining. Books stay on your device - nothing is uploaded.",
  keywords: [
    "Japanese EPUB reader",
    "Japanese ebook reader",
    "furigana EPUB",
    "Japanese immersion reading",
    "sentence mining",
    "Japanese dictionary lookup",
  ],
  openGraph: {
    title: "Japanese EPUB Reader - Immersion Reading | Hanabira",
    description:
      "Read Japanese EPUB books with furigana, dictionary lookups, and sentence mining.",
    type: "website",
    siteName: "Hanabira",
  },
  alternates: { canonical: "/epub-reader" },
};

export default function EpubReaderLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ToolAbout content={epubAbout} />
    </>
  );
}
