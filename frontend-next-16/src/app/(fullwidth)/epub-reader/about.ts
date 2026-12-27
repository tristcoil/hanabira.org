import type { ToolAboutContent } from "@/components/seo/ToolAbout";

/**
 * Server-rendered explainer for /epub-reader. Facts: books live in the
 * browser (IndexedDB "hanabira-epub", features/epub/db.ts), whole-book scan
 * (bookScan.ts), reading stats (tracking.ts), TTS via the browser's
 * SpeechSynthesis voices, tategaki + furigana settings (store.ts).
 */
export const epubAbout: ToolAboutContent = {
  heading: "About the Japanese EPUB reader",
  intro: [
    "Open a Japanese EPUB and every word becomes tappable: tap one to see its reading and meaning, save the sentence as a flashcard, and switch furigana and vertical (tategaki) text on or off as you like.",
    "Your books stay on your device - the file is stored in your browser and never uploaded. The reader keeps your place, tracks reading time and pace, and can read the text aloud with your device's voices.",
  ],
  faq: [
    {
      q: "Is the EPUB reader free?",
      a: "Yes. It comes with sample books, word lookups and reading statistics, and you can open your own EPUB files, save sentences to your flashcards and keep track of the words you know across Hanabira.",
    },
    {
      q: "Which books can I open?",
      a: "The sample books and your own DRM-free EPUB files: books you have bought without copy protection, or public-domain works. Copy-protected books, such as those locked to a store's own app, cannot be opened.",
    },
    {
      q: "How do I know if a book is too hard?",
      a: "The reader scans the whole book and shows how much of it you can already read, the kanji it uses most, and an estimate of how long it will take at your reading pace.",
    },
    {
      q: "Is my library uploaded anywhere?",
      a: "No. Books, reading positions and statistics are kept in your browser's storage on this device.",
    },
  ],
  related: [
    { href: "/light-novel-reader", label: "Light novel reader" },
    { href: "/manga-reader", label: "Online manga reader" },
    { href: "/japanese/reading", label: "Graded reading stories" },
    { href: "/japanese/flashcards", label: "Flashcards" },
  ],
};
