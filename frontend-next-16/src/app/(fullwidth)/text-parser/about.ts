import type { ToolAboutContent } from "@/components/seo/ToolAbout";

/** Server-rendered explainer for /text-parser. */
export const textParserAbout: ToolAboutContent = {
  heading: "About the Text Parser",
  intro: [
    "Paste Japanese text, or a YouTube link, and every word becomes tappable: its reading and meaning are one tap away, furigana sits above the kanji, and any sentence can be saved as a flashcard with its translation - and for a video, the moment it was said.",
    "It knows which words you have already learned, so before you start a video or text you see how much of it you understand and which words are new.",
  ],
  faq: [
    {
      q: "Is the Text Parser free?",
      a: "Yes, it is part of the free and open-source Hanabira Community Edition.",
    },
    {
      q: "Which YouTube videos work?",
      a: "Videos with Japanese subtitles work best: the subtitles become the interactive text, synced to the video.",
    },
    {
      q: "Where do my saved sentences go?",
      a: "Into your flashcards, where they are reviewed on the same spaced-repetition schedule as the rest of your cards, with the source text, translation and a link back to the video moment.",
    },
    {
      q: "Does it work on a phone?",
      a: "Yes. Both the text reader and the video mode are built for phones as well as desktop.",
    },
  ],
  related: [
    { href: "/immersion-landing", label: "YouTube immersion" },
    { href: "/comprehensible", label: "Videos at your level" },
    { href: "/epub-reader", label: "EPUB reader" },
    { href: "/extension", label: "Browser extension" },
  ],
};
