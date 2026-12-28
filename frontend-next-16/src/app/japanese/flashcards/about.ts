import type { ToolAboutContent } from "@/components/seo/ToolAbout";

/**
 * Server-rendered explainer for /japanese/flashcards. Deck list mirrors
 * page.tsx: grammar JLPT N5-N1, kanji N5-N3, essential + する verbs, mined
 * sentences. The page needs a login, so this is the only
 * content an anonymous visitor (or crawler) receives.
 */
export const flashcardsAbout: ToolAboutContent = {
  heading: "About Hanabira flashcards",
  intro: [
    "Spaced-repetition flashcards for Japanese: JLPT grammar from N5 to N1, kanji from N5 to N3, the 600 essential verbs and する verbs, and the sentences you save yourself from videos, manga and books. Each card comes back just before you would forget it, and the due count tells you how much to review today.",
  ],
  faq: [
    {
      q: "Are the flashcards free?",
      a: "Yes. The decks and the reviews are free, and your progress is saved on your own Hanabira server.",
    },
    {
      q: "Do I have to build my own decks?",
      a: "No. The JLPT decks are ready-made, with audio and example sentences. Your own deck fills up as you save sentences in the text parser, YouTube immersion and the manga and EPUB readers.",
    },
    {
      q: "How is this different from Anki?",
      a: "There is nothing to set up, and the words you learn here count as known across the rest of Hanabira - the readers and videos use them to show how much you understand. If you already use Anki, you can import your history on the My Knowledge page.",
    },
    {
      q: "How are reviews scheduled?",
      a: "You rate each card easy, medium or hard, and the next review is spaced out further the better you know it. Cards you struggle with come back sooner.",
    },
  ],
  related: [
    { href: "/kanji", label: "Kanji pages" },
    { href: "/japanese/grammar-srs", label: "Grammar SRS" },
    { href: "/content", label: "Courses" },
    { href: "/user-dashboard?tab=words", label: "My Words" },
  ],
};
