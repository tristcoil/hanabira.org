import type { ToolAboutContent } from "@/components/seo/ToolAbout";

/**
 * Server-rendered explainer for /ocr (the book / textbook OCR tool).
 */
export const ocrAbout: ToolAboutContent = {
  heading: "About the Japanese OCR",
  intro: [
    "Upload a picture of Japanese text from a book, textbook or light novel and get it back as real text you can read, copy and look up.",
    "The recognised text comes with furigana and word-by-word dictionary lookups, it can be translated, and any sentence can be saved to your flashcards.",
  ],
  faq: [
    {
      q: "Is the OCR free?",
      a: "Yes. It uses the OpenAI key configured for this installation.",
    },
    {
      q: "Are my images stored?",
      a: "No. Images stay in your browser. They are sent to the server only to be recognised and are not kept afterwards.",
    },
    {
      q: "What can I upload?",
      a: "Images you have the right to use: your own scans or screenshots of books and textbooks you have bought. The tool does not supply any books itself.",
    },
    {
      q: "I want to read a whole manga volume. Which tool is best?",
      a: "Use the online manga reader instead. It opens entire volumes with the recognised text laid over each page, so you can read page after page and look words up as you go.",
    },
  ],
  related: [
    { href: "/manga-reader", label: "Online manga reader" },
    { href: "/mokuro-reader", label: "Mokuro reader" },
    { href: "/light-novel-reader", label: "Light novel reader" },
  ],
};
