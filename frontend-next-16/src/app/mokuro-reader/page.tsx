import Image from 'next/image'
import { mokuroFaq } from './faq'
import { ChevronRightIcon } from '@heroicons/react/20/solid'
import {
  ArrowPathIcon,
  BookOpenIcon,
  ChartBarIcon,
  ChatBubbleBottomCenterTextIcon,
  CircleStackIcon,
  DocumentTextIcon,
  LanguageIcon,
  PhotoIcon,
} from '@heroicons/react/24/outline'

// Mokuro reader screenshots
import reader_main_page from '@public/img/screenshots_reader/reader_main_page.png'
import reader_library from '@public/img/screenshots_reader/reader_library.png'
import reader_panels from '@public/img/screenshots_reader/reader_panels.png'
import reader_narrow_panels from '@public/img/screenshots_reader/reader_narrow_panels.png'
import reader_flashcards from '@public/img/screenshots_reader/reader_flashcards.png'

const REPO_URL = 'https://github.com/tristcoil/hanabira.org_manga_reader'
const MOKURO_URL = 'https://github.com/kha-white/mokuro'

const features = [
  {
    icon: DocumentTextIcon,
    title: 'Manga text extraction (OCR)',
    text: 'Mokuro-powered OCR pulls crisp, selectable text from scanned pages and screenshots - extract text from panels, translate it, and mine vocab without leaving the page.',
  },
  {
    icon: LanguageIcon,
    title: 'Furigana & reading aids',
    text: 'Toggle furigana on demand, choose styling, and control readings for names and rare kanji. Optional spacing, fonts, themes, and focus modes set your balance of assistance vs. immersion.',
  },
  {
    icon: ChatBubbleBottomCenterTextIcon,
    title: 'Translation & grammar breakdown',
    text: 'Context-aware sentence translations with a literal vs. natural toggle, plus inline hints for particles, clauses, and conjugation. Keep it fully offline for privacy, or enable APIs for extra accuracy.',
  },
  {
    icon: PhotoIcon,
    title: 'Flashcards with pictures',
    text: 'One click saves the cropped panel, sentence, keyword, reading, meaning, and grammar notes to a card. Add custom fields like pitch, synonyms, examples, or mnemonics.',
  },
  {
    icon: ArrowPathIcon,
    title: 'SRS reviews',
    text: 'A built-in review algorithm tuned for manga mining: short sessions, visual context, and audio for steady retention without burnout.',
  },
  {
    icon: BookOpenIcon,
    title: 'Local library',
    text: 'Organize series and volumes, add tags, track reading progress, and jump back to where you left off - your data stays on your server.',
  },
  {
    icon: ChartBarIcon,
    title: 'Detailed stats & analytics',
    text: 'Track reading time, words mined, review performance, and streaks - spot trends, find bottlenecks, and keep motivation high.',
  },
  {
    icon: CircleStackIcon,
    title: 'Database management',
    text: 'Built-in tools to manage mined vocab, decks, and backups safely - export and keep everything under your control.',
  },
]

const screenshots = [
  {
    src: reader_main_page,
    title: 'Landing Page',
    text: 'Clean landing page with theme toggle and quick access to your manga library and flashcards.',
  },
  {
    src: reader_library,
    title: 'Library View',
    text: 'Organize and browse your manga collection with series and chapter management.',
  },
  {
    src: reader_panels,
    title: 'Reading Interface',
    text: 'Immersive reading with a text sidebar for translations and dictionary lookups.',
  },
  {
    src: reader_narrow_panels,
    title: 'Adaptive Layout',
    text: 'Works beautifully with different manga formats and panel layouts.',
  },
  {
    src: reader_flashcards,
    title: 'Flashcard System',
    text: 'Built-in SRS flashcards - create image-backed vocabulary cards as you read.',
    wide: true,
  },
]

const steps = [
  {
    title: 'Prepare your manga',
    body: (
      <>
        OCR-process your legally obtained manga with{' '}
        <a
          href={MOKURO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-rose-600 hover:text-rose-700 underline"
        >
          Mokuro
        </a>
        . This creates the HTML and OCR data files the reader uses.
      </>
    ),
  },
  {
    title: 'Install with Docker',
    body: (
      <>
        Clone the repository, configure your API keys (optional), and run{' '}
        <code className="bg-gray-100 px-1.5 py-0.5 rounded text-sm">docker compose up</code>. The
        Next.js frontend and Python Flask backend run locally on your machine.
      </>
    ),
  },
  {
    title: 'Start reading',
    body: (
      <>
        Open the reader at localhost:3000, import your mokuro files, and learn Japanese through
        manga with furigana, translations, and SRS flashcards.
      </>
    ),
  },
]

const community = [
  {
    href: 'https://discord.com/invite/afefVyfAkH',
    label: 'Join Hanabira on Discord',
    color: '#5865F2',
    viewBox: '0 0 16 16',
    path: 'M13.545 2.907a13.2 13.2 0 0 0-3.257-1.011.05.05 0 0 0-.052.025c-.141.25-.297.577-.406.833a12.2 12.2 0 0 0-3.658 0 8 8 0 0 0-.412-.833.05.05 0 0 0-.052-.025c-1.125.194-2.22.534-3.257 1.011a.04.04 0 0 0-.021.018C.356 6.024-.213 9.047.066 12.032q.003.022.021.037a13.3 13.3 0 0 0 3.995 2.02.05.05 0 0 0 .056-.019q.463-.63.818-1.329a.05.05 0 0 0-.01-.059l-.018-.011a9 9 0 0 1-1.248-.595.05.05 0 0 1-.02-.066l.015-.019q.127-.095.248-.195a.05.05 0 0 1 .051-.007c2.619 1.196 5.454 1.196 8.041 0a.05.05 0 0 1 .053.007q.121.1.248.195a.05.05 0 0 1-.004.085 8 8 0 0 1-1.249.594.05.05 0 0 0-.03.03.05.05 0 0 0 .003.041c.24.465.515.909.817 1.329a.05.05 0 0 0 .056.019 13.2 13.2 0 0 0 4.001-2.02.05.05 0 0 0 .021-.037c.334-3.451-.559-6.449-2.366-9.106a.03.03 0 0 0-.02-.019m-8.198 7.307c-.789 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.45.73 1.438 1.613 0 .888-.637 1.612-1.438 1.612m5.316 0c-.788 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.451.73 1.438 1.613 0 .888-.631 1.612-1.438 1.612',
  },
  {
    href: 'https://www.reddit.com/r/hanabira/',
    label: 'Visit r/hanabira on Reddit',
    color: '#FF4500',
    viewBox: '0 0 16 16',
    path: 'M6.167 8a.83.83 0 0 0-.83.83c0 .459.372.84.83.831a.831.831 0 0 0 0-1.661m1.843 3.647c.315 0 1.403-.038 1.976-.611a.23.23 0 0 0 0-.306.213.213 0 0 0-.306 0c-.353.363-1.126.487-1.67.487-.545 0-1.308-.124-1.671-.487a.213.213 0 0 0-.306 0 .213.213 0 0 0 0 .306c.564.563 1.652.61 1.977.61zm.992-2.807c0 .458.373.83.831.83s.83-.381.83-.83a.831.831 0 0 0-1.66 0z M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0m-3.828-1.165c-.315 0-.602.124-.812.325-.801-.573-1.9-.945-3.121-.993l.534-2.501 1.738.372a.83.83 0 1 0 .83-.869.83.83 0 0 0-.744.468l-1.938-.41a.2.2 0 0 0-.153.028.2.2 0 0 0-.086.134l-.592 2.788c-1.24.038-2.358.41-3.17.992-.21-.2-.496-.324-.81-.324a1.163 1.163 0 0 0-.478 2.224q-.03.17-.029.353c0 1.795 2.091 3.256 4.669 3.256s4.668-1.451 4.668-3.256c0-.114-.01-.238-.029-.353.401-.181.688-.592.688-1.069 0-.65-.525-1.165-1.165-1.165',
  },
  {
    href: REPO_URL,
    label: 'View Mokuro Reader on GitHub',
    color: 'currentColor',
    viewBox: '0 0 16 16',
    path: 'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8',
  },
]

const dockerQuickStart = `# Clone the manga reader repository
git clone https://github.com/tristcoil/hanabira.org_manga_reader.git
cd hanabira.org_manga_reader

# Configure (add your API keys or leave empty)
cp config.py.example config.py

# Build and run with Docker
docker compose build
docker compose up

# Access at http://localhost:3000`

export default function MokuroReaderPage() {
  return (
    <div className="bg-white overflow-x-hidden">
      <main>
        {/* Hero */}
        <div className="mx-auto max-w-7xl px-6 lg:px-8 pt-12 sm:pt-16 pb-16 sm:pb-20">
          <div className="lg:grid lg:grid-cols-2 lg:gap-16 lg:items-center">
            <div className="max-w-xl">
              <p className="text-sm font-semibold text-gray-500">Hanabira.org</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-gray-900 sm:text-5xl">
                Mokuro Manga Reader
              </h1>
              <p className="mt-3 text-lg font-medium text-gray-500">モクロで漫画をもっと簡単に。</p>

              <p className="mt-6 text-xl text-gray-600">
                Read Japanese manga with live furigana, sentence translations, and grammar
                insights.
              </p>
              <p className="mt-3 text-sm text-gray-500">
                Self-hosted, Mokuro-powered manga reader with OCR, SRS flashcards, and local
                library management. Open source under the MIT license - privacy-first,
                Docker-ready deployment.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <a
                  href="/manga-reader?sample=1"
                  className="inline-flex items-center rounded-md bg-rose-600 px-4 py-2 text-base font-medium text-white shadow-sm hover:bg-rose-700"
                >
                  Try the online reader - no install needed
                  <ChevronRightIcon className="ml-1 h-5 w-5" aria-hidden="true" />
                </a>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-base font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                >
                  View on GitHub
                </a>
              </div>
              <p className="mt-3 text-xs text-gray-500">
                A 5-page sample manga is included.
              </p>
            </div>

            <div className="mt-12 lg:mt-0">
              <Image
                alt="Mokuro manga reader with text extraction and reading interface"
                className="w-full rounded-xl shadow-xl ring-1 ring-black ring-opacity-5"
                src={reader_panels}
                priority
              />
            </div>
          </div>
        </div>

        {/* Features */}
        <div className="bg-gray-50 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="mx-auto max-w-2xl lg:text-center">
              <h2 className="text-base font-semibold leading-7 text-rose-600">Features</h2>
              <p className="mt-2 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                Everything you need to learn from manga
              </p>
              <p className="mt-4 text-lg text-gray-600">
                Built for immersion-first reading with just-in-time help whenever you want it -
                for beginners and advanced learners alike.
              </p>
            </div>

            <dl className="mx-auto mt-14 grid max-w-2xl grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-2 lg:max-w-none lg:grid-cols-4">
              {features.map((f) => (
                <div key={f.title}>
                  <dt className="flex items-center gap-2 text-base font-semibold text-gray-900">
                    <f.icon className="h-5 w-5 flex-none text-rose-600" aria-hidden="true" />
                    {f.title}
                  </dt>
                  <dd className="mt-2 text-sm leading-6 text-gray-600">{f.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* Screenshots */}
        <div className="py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="mx-auto max-w-2xl lg:text-center">
              <h2 className="text-base font-semibold leading-7 text-rose-600">Screenshots</h2>
              <p className="mt-2 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                See the Reader in Action
              </p>
              <p className="mt-4 text-lg text-gray-600">
                Screenshots feature manga from{' '}
                <a
                  href="https://bookwalker.jp/dee6c149f1-70c6-4580-8c7d-08949bee4758/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-rose-600 hover:text-rose-700 underline"
                >
                  Ruri Rocks
                </a>{' '}
                - available legally on BookWalker.jp
              </p>
            </div>

            <div className="mx-auto mt-14 grid max-w-2xl grid-cols-1 gap-8 lg:max-w-none lg:grid-cols-2">
              {screenshots.map((s) => (
                <div
                  key={s.title}
                  className={`group flex flex-col overflow-hidden rounded-xl shadow-lg ring-1 ring-gray-200 ${
                    s.wide ? 'lg:col-span-2' : ''
                  }`}
                >
                  <div className={`relative bg-gray-100 ${s.wide ? 'h-80' : 'h-64'}`}>
                    <Image
                      src={s.src}
                      alt={s.title}
                      loading="lazy"
                      className={`w-full h-full saturate-[.85] opacity-90 transition group-hover:saturate-100 group-hover:opacity-100 ${
                        s.wide ? 'object-contain' : 'object-cover'
                      }`}
                    />
                  </div>
                  <div className="p-6 bg-white">
                    <h3 className="text-lg font-semibold text-gray-900">{s.title}</h3>
                    <p className="mt-2 text-sm text-gray-600">{s.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Self-hosting: steps + quick start */}
        <div className="bg-gray-50 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="mx-auto max-w-2xl lg:text-center">
              <h2 className="text-base font-semibold leading-7 text-rose-600">Self-hosting</h2>
              <p className="mt-2 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                Getting Started
              </p>
              <p className="mt-4 text-lg text-gray-600">
                Run it on your laptop or server and keep your manga library, flashcards, and
                reading progress fully under your control.
              </p>
            </div>

            <div className="mx-auto mt-14 grid max-w-2xl grid-cols-1 gap-10 lg:max-w-none lg:grid-cols-2 lg:items-start">
              <ol className="space-y-8">
                {steps.map((step, i) => (
                  <li key={step.title} className="flex gap-4">
                    <div className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-rose-100 text-lg font-bold text-rose-600">
                      {i + 1}
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">{step.title}</h3>
                      <p className="mt-1 text-gray-600">{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <div>
                <p className="font-bold text-lg text-gray-600">Quick Start - Self-host with Docker</p>
                <div className="mt-4 bg-gray-600 text-white rounded-lg p-4 overflow-x-auto">
                  <pre className="text-xs whitespace-pre">{dockerQuickStart}</pre>
                </div>
                <p className="mt-3 text-sm text-gray-500">
                  <strong>Note:</strong> You need to prepare your manga with{' '}
                  <a
                    href={MOKURO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-rose-600 hover:text-rose-700 underline"
                  >
                    Mokuro OCR
                  </a>{' '}
                  first. See the{' '}
                  <a
                    href={`${REPO_URL}#readme`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-rose-600 hover:text-rose-700 underline"
                  >
                    README
                  </a>{' '}
                  for full setup instructions.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* FAQ - crawlable copy, mirrored in the layout's FAQPage JSON-LD.
            Both read ./faq.ts so the two cannot drift. */}
        <div className="py-16 sm:py-20 bg-gray-50">
          <div className="mx-auto max-w-3xl px-6 lg:px-8">
            <h2 className="text-base font-semibold leading-7 text-rose-600 text-center">
              Questions
            </h2>
            <p className="mt-2 text-2xl font-bold tracking-tight text-gray-900 text-center">
              Frequently asked questions
            </p>
            <dl className="mt-8 space-y-6">
              {mokuroFaq.map((f) => (
                <div key={f.q}>
                  <dt className="text-base font-semibold text-gray-900">{f.q}</dt>
                  <dd className="mt-1 text-sm leading-6 text-gray-600">{f.a}</dd>
                </div>
              ))}
            </dl>

          </div>
        </div>

        {/* Legal notice, open source & community */}
        <div className="py-16 sm:py-20">
          <div className="mx-auto max-w-3xl px-6 lg:px-8 text-center">
            <h2 className="text-base font-semibold leading-7 text-rose-600">Important Notice</h2>
            <p className="mt-2 text-2xl font-bold tracking-tight text-gray-900">Legal Manga Only</p>
            <p className="mt-4 text-gray-600">
              This application is designed for use with <strong>legally obtained manga only</strong>.
              Users are responsible for ensuring they have the legal right to use any manga content
              with this reader. A good place to buy digital manga is{' '}
              <a
                href="https://bookwalker.jp/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-rose-600 hover:text-rose-700 underline"
              >
                BookWalker Japan
              </a>
              .
            </p>

            <p className="mt-8 text-sm text-gray-600">
              The Mokuro Manga Reader is open source under the MIT License and part of the
              Hanabira.org Japanese learning platform - main project at{' '}
              <a
                href="https://github.com/tristcoil/hanabira.org"
                target="_blank"
                rel="noopener noreferrer"
                className="text-rose-600 hover:text-rose-700 underline"
              >
                github.com/tristcoil/hanabira.org
              </a>
              .
            </p>
            <p className="mt-3 text-sm text-gray-500">
              <strong>Experimental Release:</strong> This is an early version for early adopters.
              Expect bugs and incomplete features.
            </p>

            <div className="mt-6 flex justify-center gap-6 text-sm">
              <a
                href={`${REPO_URL}#readme`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-rose-600 hover:text-rose-700 font-medium"
              >
                Read Full Documentation →
              </a>
              <a
                href={`${REPO_URL}/issues`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-gray-600 hover:text-gray-700 font-medium"
              >
                Report Issues →
              </a>
            </div>

            <div className="mt-10 border-t border-gray-200 pt-8">
              <p className="text-lg text-gray-600">Join the Hanabira community.</p>
              <p className="mt-1 text-xs text-gray-500">Public Alpha feedback welcome</p>
              <div className="mt-4 flex justify-center gap-4">
                {community.map((c) => (
                  <a
                    key={c.href}
                    href={c.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:opacity-80 transition-opacity duration-200"
                    aria-label={c.label}
                    title={c.label}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="40"
                      height="40"
                      fill={c.color}
                      viewBox={c.viewBox}
                    >
                      <path d={c.path} />
                    </svg>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
