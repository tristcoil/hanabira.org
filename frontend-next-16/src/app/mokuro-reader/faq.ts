/**
 * Single source for the /mokuro-reader FAQ. The layout emits it as FAQPage
 * JSON-LD and the page renders it as visible copy; importing both from here
 * means the schema cannot drift away from what is actually on screen.
 *
 * Every answer must stay verifiable on the page itself. The sample count is
 * the number of files in public/manga-sample/.
 */
export const mokuroFaq: { q: string; a: string }[] = [
  {
    q: "What is the Mokuro reader?",
    a: "A manga reader for the text layer made by the open-source mokuro OCR engine: every speech bubble of a page becomes tappable Japanese text with readings, meanings and grammar. It runs in your browser, served by your own Hanabira installation.",
  },
  {
    q: "Do I need to install anything?",
    a: "Only Docker. The reader is part of the Hanabira Community Edition, which runs on your own machine; the optional OCR service adds reading the text of plain page images.",
  },
  {
    q: "What files does it need?",
    a: "Manga page images (or a .cbz/.zip archive, or a whole folder) plus a .mokuro file with the text layer. Make one with the free mokuro command-line tool, or open plain images and let the optional OCR service read the text for you; the text is kept in your browser and can be exported as a standard .mokuro file.",
  },
  {
    q: "What does it do that other mokuro readers don't?",
    a: "It knows what you know. Bubbles with exactly one new word are marked, furigana appears only over kanji you have not learned, grammar patterns and Kansai or Kyoto speech are explained on tap, and each volume gets a word list you can study before reading it. Cards keep the dictionary form, the line and the panel it came from, in Hanabira's flashcards or in Anki.",
  },
  {
    q: "Is it free?",
    a: "Yes. The reader is open source (source on GitHub) and free to run on your own machine with Docker. AI translation needs your own API key.",
  },
  {
    q: "Can I use it with any manga?",
    a: "Only with manga you have legally obtained. The reader opens files you already own; it does not host or supply any manga, and page images never leave your own machine. BookWalker Japan is a good source for digital volumes.",
  },
];
