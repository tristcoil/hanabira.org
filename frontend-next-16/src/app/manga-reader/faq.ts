// The /manga-reader FAQ - rendered on the library screen and mirrored in the
// layout's FAQPage JSON-LD. Both read this list, so the two cannot drift.

export const mangaReaderFaq: { q: string; a: string }[] = [
  {
    q: "What is a .mokuro file?",
    a: "A .mokuro file holds the text layer of a manga volume - the position and text of every speech bubble, produced by the open-source mokuro OCR engine, which is trained on manga lettering. Open it here together with the page images and every bubble becomes tappable Japanese text.",
  },
  {
    q: "How do I make mokuro files for my own manga?",
    a: "Run the free mokuro command-line tool on manga you own, or open the page images here and let the reader read their text for you (this needs the optional OCR service). The text is kept in your browser and can be exported as a standard .mokuro file for any mokuro reader.",
  },
  {
    q: "Is this online mokuro reader free?",
    a: "Yes. It is part of the open-source Hanabira Community Edition and runs on your own machine. It opens your volumes with their .mokuro files, can read the text of your pages when there is no .mokuro file (with the optional OCR service), and adds AI translation when an API key is set.",
  },
  {
    q: "Does it support right-to-left reading and two-page spreads?",
    a: "Yes. Right-to-left is the default, and wide screens show two-page spreads with the cover on its own so every spread lines up. Click or tap the edges of the page, swipe, or use the arrow keys to turn pages - or press Space to go bubble by bubble. Your place and the text are remembered per volume.",
  },
  {
    q: "Can I read the same manga on my phone and my computer?",
    a: "Yes, if both use the same Hanabira server: open the same files on another device and the reader continues at the same page, with the text and word list it already has. Only text, positions and word lists are synced; page images never leave your devices.",
  },
  {
    q: "Can I send words to Anki?",
    a: 'Yes. Turn on Anki in the reader\'s settings, with Anki running and the AnkiConnect add-on installed: an "Add to Anki" button appears in the card dialog, and the manga panel is cropped and sent along as the picture. Mining with Yomitan instead? One click adds the panel to your newest Anki card. AnkiConnect only answers pages it knows, so add the address you open Hanabira at, such as "http://localhost:8888", to webCorsOriginList in its config (Tools -> Add-ons -> AnkiConnect -> Config) and restart Anki. Cards also save to Hanabira\'s own flashcards with no setup at all.',
  },
  {
    q: "Is reading manga a good way to learn Japanese?",
    a: "Manga is one of the best sources of comprehensible input: short sentences, everyday speech, and pictures that carry the context. With readings and meanings one tap away, and the bubbles you can almost read marked for you, you can read material slightly above your level and keep the words worth keeping as flashcards.",
  },
];
