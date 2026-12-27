import { Metadata } from 'next';
import AboutTabs from "@/components/AboutTabs";
import HanabiraSeal from "@/components/HanabiraSeal";
import { 
  SparklesIcon, 
  CheckCircleIcon, 
  ClockIcon,
  CurrencyDollarIcon,
  MapIcon,
  ChatBubbleLeftRightIcon,
  BookOpenIcon,
  GlobeAltIcon,
  ArrowDownTrayIcon,
  FaceSmileIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";

export const metadata: Metadata = {
  title: 'About Hanabira - Free Open Source Japanese Learning Platform',
  description: 'Hanabira is a free, open-source Japanese learning platform you can host yourself.',
  keywords: [
    'Hanabira',
    'about Hanabira',
    'free Japanese learning',
    'open source language learning',
    'JLPT study',
    'Japanese learning platform',
  ],
  openGraph: {
    title: 'About Hanabira - Free Open Source Japanese Learning Platform',
    description: 'Free, open-source Japanese learning you can host yourself.',
    type: 'website',
    siteName: 'Hanabira',
  },
  alternates: {
    canonical: '/about',
  },
};

// Printable JLPT grammar PDF books in /public/downloads/pdf/.
const grammarBooks = [
  { level: "N5", count: 136, file: "hanabira_jlpt_n5_grammar.pdf" },
  { level: "N4", count: 124, file: "hanabira_jlpt_n4_grammar.pdf" },
  { level: "N3", count: 132, file: "hanabira_jlpt_n3_grammar.pdf" },
  { level: "N2", count: 191, file: "hanabira_jlpt_n2_grammar.pdf" },
  { level: "N1", count: 245, file: "hanabira_jlpt_n1_grammar.pdf" },
];

// Roadmap. Only what has actually shipped goes in `roadmapShipped` - check the
// code before moving an item across, and keep scope honest (levels, languages).
const roadmapNext = [
  "Browser extension for Netflix, Disney+ and YouTube - early alpha today, installed by hand",
  "Pitch accent training",
  "Grammar quizzes for JLPT N3-N1",
  "Native iOS and Android apps (the site already installs to your home screen)",
];

const roadmapShipped = [
  "JLPT N5-N1 grammar - 828 points, with grammar SRS and printable PDF books",
  "JLPT N5-N1 vocabulary and kanji pages",
  "Spaced-repetition flashcards for kanji, vocabulary, grammar and mined sentences",
  "A guided beginner path for Japanese",
  "YouTube immersion with interactive subtitles",
  "Graded reading stories with audio and grammar notes",
  "Manga reader (Mokuro-based) with a free sample manga, plus manga and book page OCR",
  "EPUB and light novel readers",
  "Coverage: videos, books and readings show how much of their vocabulary you already know",
  "Grammar quizzes for N5 and N4, and JLPT drills",
  "Pitch accent drawn on word readings",
  "Anki: import your decks; grammar decks and manga cards export to Anki",
];

// Reviews we wrote about ourselves, kept for the record.
//
// These used to run on the landing page under the heading "Kind words from our
// early users" - twelve joke reviews sitting directly above the pricing block.
// A visitor who missed the irony read them as real complaints; one who caught
// it still carried "budget version" and "mysterious error code" into the buy
// decision. Here they are personality instead of evidence.
const selfReviews = [
  {
    header: "\u201CFinally! A Japanese learning site that is perfectly\u2026 average.\u201D",
    body: "If you have ever dreamed of spending your evenings staring at screens full of kanji, vocab, and grammar that make you question your life choices, this is the site for you. Perfect if your expectations are low and your patience is high.",
  },
  {
    header: "\u201COh, joy. Another Japanese learning website. Just what the internet needed.\u201D",
    body: "Who needs innovative features or engaging content when you can have\u2026 this? It\u2019s like if LingQ, WaniKani, and BunPro decided to go on a budget vacation together and left all their best ideas at home.",
  },
  {
    header: "\u201CWeb design looks like from the days when internet just started.\u201D",
    body: "",
  },
  {
    header: "\u201CThe gamification of learning is next-level.\u201D",
    body: "Every time I click something, I get a mysterious error code. Collect them all, and maybe you unlock a secret level. It\u2019s like Pok\u00e9mon, but for software glitches. Gotta catch \u2019em all!",
  },
  {
    header: "\u201CHanabira project is going places.\u201D",
    body: "Not very far, but ... places.",
  },
  {
    header: "\u201CWow, just wow. If you\u2019ve tried literally everything else, you might as well try this.\u201D",
    body: "Why settle for top-notch, when you can settle for\u2026 whatever this is?",
  },
  {
    header: "\u201CCongratulations, you\u2019ve found the Toyota Corolla of Japanese learning websites.\u201D",
    body: "It works, it gets you from point A to B, but don\u2019t expect any thrills.",
  },
  {
    header: "\u201CVatican will be nuclear superpower before this app becomes user friendly.\u201D",
    body: "",
  },
  {
    header: "\u201CSite that feels like a budget version of all the other better-known Japanese learning platforms.\u201D",
    body: "Feels like the developers thought, \u201CLet\u2019s make sure we aim for the rock bottom.\u201D Mission accomplished, folks.",
  },
  {
    header: "\u201CWho needs a challenge like kanji when navigating this website is the real test?\u201D",
    body: "",
  },
  {
    header: "\u201CThe web frustrates the hell out of me.\u201D",
    body: "But hey, controlling emotions is a key part of Japanese culture. This site is secretly training me to be more Zen. Sneaky but effective!",
  },
  {
    header: "\u201CThis platform made me appreciate my old textbooks more than ever.\u201D",
    body: "",
  },
  {
    header: "\u201CHanabira has so many advanced learning features.\u201D",
    body: "When I saw them, I became overwhelmed and never felt a need to come back ever again. You need to be a real geek to enjoy this.",
  },
];

export default function About() {
  return (
    <div className="min-h-screen bg-white dark:bg-gray-900">
      <AboutTabs current="/about" />
      {/* Hero Section */}
      <div className="border-b border-gray-200 dark:border-gray-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <h1 className="text-4xl sm:text-5xl font-light text-gray-900 dark:text-gray-100 mb-8">
            About Hanabira
          </h1>
          
          {/* Haiku - Minimalist */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 text-center mb-10 py-8 border-t border-b border-gray-200 dark:border-gray-800">
            <div className="text-base text-gray-600 dark:text-gray-400">
              <p>花びらが</p>
              <p>風に舞うよ</p>
              <p>春の歌</p>
            </div>
            <div className="flex items-center justify-center text-sm text-gray-500 dark:text-gray-500">
              {/* <p>Hanabira ga</p>
              <p>Kaze ni mau yo</p>
              <p>Haru no uta</p> */}
              <HanabiraSeal className="w-14 h-14 sm:w-[72px] sm:h-[72px]" />
            </div>
            <div className="text-sm text-gray-500 dark:text-gray-500">
              <p>Petals dancing</p>
              <p>In the wind gracefully</p>
              <p>Song of the spring</p>
            </div>
          </div>

          <p className="text-xs text-gray-400 dark:text-gray-600 mb-8">
            Last updated: October 3, 2026
          </p>

          <p className="text-lg text-gray-700 dark:text-gray-300 leading-relaxed">
            A free, open-source platform for learning Japanese - from JLPT grammar,
            kanji and vocabulary to the anime, manga and YouTube you already watch. No ads.
          </p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-16">
        
        {/* Status */}
        <div className="flex items-start space-x-3 pb-8 border-b border-gray-200 dark:border-gray-800">
          <SparklesIcon className="w-5 h-5 text-emerald-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-gray-900 dark:text-gray-100">Public Alpha - Actively Maintained</p>
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
              Platform under active development. New features added regularly.
            </p>
          </div>
        </div>

        {/* Open source */}
        <div className="space-y-4 pb-8 border-b border-gray-200 dark:border-gray-800">
          <div className="flex items-center space-x-3">
            <CurrencyDollarIcon className="w-6 h-6 text-gray-400" />
            <h2 className="text-2xl font-light text-gray-900 dark:text-gray-100">Free and open source</h2>
          </div>
          <p className="text-gray-700 dark:text-gray-300 leading-relaxed pl-9">
            Hanabira Community Edition is free and open source, with no ads, no paid plans and no
            time limits. Anyone can self-host their own instance; every signed-in account gets every
            feature. Our learning content is shared under Creative Commons.
          </p>
        </div>

        {/* Roadmap */}
        <div className="space-y-4 pb-8 border-b border-gray-200 dark:border-gray-800">
          <div className="flex items-center space-x-3">
            <MapIcon className="w-6 h-6 text-gray-400" />
            <h2 className="text-2xl font-light text-gray-900 dark:text-gray-100">Roadmap</h2>
          </div>

          <div className="pl-9 space-y-3">
            <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">Next</h3>
            {roadmapNext.map((item) => (
              <div key={item} className="flex items-start space-x-2">
                <ClockIcon className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-gray-700 dark:text-gray-300">{item}</p>
              </div>
            ))}
          </div>

          <details className="group pl-9">
            <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-gray-900 dark:text-gray-100">
              Shipped
              <span className="text-xs font-normal text-gray-400 dark:text-gray-500">{roadmapShipped.length}</span>
              <ChevronDownIcon className="w-4 h-4 text-gray-400 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-3 space-y-3">
              {roadmapShipped.map((item) => (
                <div key={item} className="flex items-start space-x-2">
                  <CheckCircleIcon className="w-4 h-4 text-emerald-500 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-gray-700 dark:text-gray-300">{item}</p>
                </div>
              ))}
            </div>
          </details>
        </div>

        {/* Reviews we did not ask for */}
        <div className="space-y-4 pb-8 border-b border-gray-200 dark:border-gray-800">
          <div className="flex items-center space-x-3">
            <FaceSmileIcon className="w-6 h-6 text-gray-400" />
            <h2 className="text-2xl font-light text-gray-900 dark:text-gray-100">Reviews we did not ask for</h2>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400 pl-9">
            We wrote these ourselves. Every one of them is a real criticism we have heard, or made, about
            Hanabira - we just decided to say it first.
          </p>
          <div className="pl-9 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {selfReviews.map((review) => (
              <figure
                key={review.header}
                className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-4"
              >
                <blockquote>
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{review.header}</p>
                  {review.body && (
                    <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{review.body}</p>
                  )}
                </blockquote>
              </figure>
            ))}
          </div>
        </div>

        {/* Contact */}
        <div className="space-y-4 pb-8 border-b border-gray-200 dark:border-gray-800">
          <div className="flex items-center space-x-3">
            <ChatBubbleLeftRightIcon className="w-6 h-6 text-gray-400" />
            <h2 className="text-2xl font-light text-gray-900 dark:text-gray-100">Contact</h2>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400 pl-9 mb-4">
            Questions, feedback, or bug reports? Join our community:
          </p>
          <div className="pl-9 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <a
              href="https://www.reddit.com/r/hanabira/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-gray-700 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
            >
              Reddit Community →
            </a>
            <a
              href="https://discord.gg/afefVyfAkH"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-gray-700 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
            >
              Discord Server →
            </a>
            <a
              href="https://github.com/tristcoil/hanabira.org"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-gray-700 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
            >
              GitHub Repository →
            </a>
            <a
              href="https://www.reddit.com/user/tcoil_443"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-gray-700 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
            >
              Lead Developer →
            </a>
          </div>
        </div>

        {/* Sources */}
        <div className="space-y-4 pb-8 border-b border-gray-200 dark:border-gray-800">
          <div className="flex items-center space-x-3">
            <BookOpenIcon className="w-6 h-6 text-gray-400" />
            <h2 className="text-2xl font-light text-gray-900 dark:text-gray-100">Sources</h2>
          </div>

          <div className="pl-9 space-y-4">
            <div>
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-2">Japanese</h3>
              <ul className="space-y-1 text-sm text-gray-600 dark:text-gray-400">
                <li>Nihongo So Matome JLPT N2-N5 series</li>
                <li>600 Basic Japanese Verbs, Tuttle Publishing</li>
                <li>New Kanzen Master JLPT N3 Tango Word Book</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Attributions */}
        <div className="space-y-4 pb-8 border-b border-gray-200 dark:border-gray-800">
          <div className="flex items-center space-x-3">
            <GlobeAltIcon className="w-6 h-6 text-gray-400" />
            <h2 className="text-2xl font-light text-gray-900 dark:text-gray-100">Attributions</h2>
          </div>

          <div className="pl-9 space-y-6">
            <div className="space-y-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">JLPT Vocabulary & Kanji Lists</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <a href="https://www.tanos.co.uk/jlpt/" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  Tanos.co.uk
                </a>
                {' • '}
                <a href="https://www.tanos.co.uk/jlpt/sharing/" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  CC BY
                </a>
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">KANJIDIC2</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <a href="http://www.edrdg.org/wiki/index.php/KANJIDIC_Project" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  EDRDG
                </a>
                {' • '}
                CC BY-SA 4.0
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">Pitch accent (Kanjium)</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <a href="https://github.com/mifunetoshiro/kanjium" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  mifunetoshiro
                </a>
                {' • '}
                CC BY-SA 4.0
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">KanjiVG (stroke order)</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <a href="https://kanjivg.tagaini.net" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  Ulrich Apel
                </a>
                {' • '}
                CC BY-SA 3.0
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">FrequencyWords (word frequency)</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <a href="https://github.com/hermitdave/FrequencyWords" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  Hermit Dave
                </a>
                {' • '}
                CC BY-SA 4.0
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">JMdict</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <a href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  EDRDG
                </a>
                {' • '}
                CC BY-SA 4.0
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">KRADFILE</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <a href="https://www.edrdg.org/krad/kradinf.html" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  EDRDG
                </a>
                {' • '}
                EDRDG License
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">NDLOCR-Lite (Light Novel Reader OCR)</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <a href="https://github.com/ndl-lab/ndlocr-lite" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  National Diet Library, Japan
                </a>
                {' • '}
                <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  CC BY 4.0
                </a>
              </p>
            </div>


            <div className="space-y-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">Ichiran</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <a href="https://github.com/tshatrov/ichiran" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  GitHub
                </a>
                {' • '}
                MIT License
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">JAMDICT</h3>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                <a href="https://pypi.org/project/jamdict/" target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 dark:hover:text-indigo-400">
                  PyPI
                </a>
                {' • '}
                MIT License
              </p>
            </div>










          </div>
        </div>

      </div>

      {/* Downloads Section */}
      <div className="border-b border-gray-200 dark:border-gray-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="flex items-center mb-6">
            <ArrowDownTrayIcon className="h-6 w-6 text-gray-900 dark:text-gray-100 mr-3" />
            <h2 className="text-2xl font-light text-gray-900 dark:text-gray-100">Downloads</h2>
          </div>

          {/* Haiku */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 text-center mb-10 py-8 border-t border-b border-gray-200 dark:border-gray-800">
            <div className="text-base text-gray-600 dark:text-gray-400">
              <p>花びらより</p>
              <p>無料でダウンロード</p>
              <p>流れるよう</p>
            </div>
            <div className="text-sm text-gray-500 dark:text-gray-500">
              {/* <p>Hanabira yori</p>
              <p>Muryou de daunroodo</p>
              <p>Nagareru you</p> */}
            </div>
            <div className="text-sm text-gray-500 dark:text-gray-500">
              <p>From the petals</p>
              <p>Downloads free, drifting</p>
              <p>Flowing gracefully</p>
            </div>
          </div>

          <div className="pl-9 space-y-6">
            <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
              These files are the contents of vocabulary, grammar and example sentences created in-house at hanabira.org. 
              They might still contain errors and typos. Use with caution. The files can be used for personal or commercial 
              purposes for free. We only ask that you credit hanabira.org as the source. Creative Commons License.
            </p>

            <div className="space-y-4">
              <div>
                <a
                  href="https://github.com/tristcoil/hanabira.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Main Hanabira GitHub Repository
                </a>
              </div>

              <div>
                <a
                  href="https://github.com/tristcoil/hanabira.org-japanese-content"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                >
                  Hanabira Japanese Content Repository (Creative Commons License)
                </a>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                  Complete collection of Japanese vocabulary, grammar, and example sentences with JSON datasets for JLPT levels N5-N1.
                </p>
              </div>

              <div>
                <a
                  href="https://github.com/tristcoil/hanabira-manga-reader-miner"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Hanabira Manga Reader Miner
                </a>
              </div>
            </div>

            {/* JLPT Grammar PDF books */}
            <div className="pt-2">
              <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">
                JLPT Grammar Books (PDF)
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 mb-4">
                Printable grammar book for each JLPT level, with a clickable table of contents
                and example sentences with furigana and English translations.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {grammarBooks.map((b) => (
                  <a
                    key={b.level}
                    href={`/downloads/pdf/${b.file}`}
                    download
                    className="flex items-center justify-between px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-800 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors group"
                  >
                    <span className="text-sm text-gray-700 dark:text-gray-300">
                      JLPT {b.level} Grammar
                      <span className="text-xs text-gray-400 dark:text-gray-600 ml-2">
                        {b.count} points
                      </span>
                    </span>
                    <span className="flex items-center text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      <ArrowDownTrayIcon className="w-4 h-4 mr-1" />
                      PDF
                    </span>
                  </a>
                ))}
              </div>
              <a
                href="/japanese/grammar-downloads"
                className="inline-block text-xs text-indigo-600 dark:text-indigo-400 hover:underline mt-3"
              >
                All grammar downloads (PDF, Anki &amp; CSV) →
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
