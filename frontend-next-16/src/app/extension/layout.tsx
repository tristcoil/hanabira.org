import type { Metadata } from "next";

// Keep the "early alpha" framing - the extension is a manual install and is
// not on the Chrome Web Store yet.
export const metadata: Metadata = {
  title: "Browser Extension (Early Alpha) - Japanese Dual Subtitles",
  description:
    "Dual Japanese subtitles with furigana and a built-in dictionary on YouTube, Netflix and Disney+. Sentences you mine become flashcards with the video's context, translation and audio. Early alpha, manual install.",
};

export default function ExtensionLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
