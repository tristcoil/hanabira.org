import { Metadata } from "next";
import Link from "next/link";
import {
  BoltIcon,
  ChatBubbleLeftRightIcon,
  AdjustmentsHorizontalIcon,
  DocumentArrowDownIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";
import { conversationCatalog } from "@/data/conversationCatalog";
import ConversationIndexGrid from "@/components/conversations/ConversationIndexGrid";
import { conversationScenarios, keyWordsBySlug } from "@/data/conversations";

export const metadata: Metadata = {
  title:
    "Japanese Conversation Practice - Real Situations, Real Complications",
  description:
    "Interactive Japanese conversation practice where things go wrong on purpose: the limited express needs a ticket ICOCA can't buy, the ramen machine rejects your 10,000-yen note, the onsen asks about tattoos, your bag rides the Yamanote loop without you. Branching dialogues with voiced audio, furigana, collectible endings and a live difficulty dial.",
  keywords: [
    "Japanese conversation practice",
    "survival Japanese",
    "Japanese dialogues",
    "learn Japanese conversation",
    "Japanese listening practice",
    "IC card Japan",
    "limited express ticket ICOCA",
    "konbini Japanese phrases",
    "ramen ticket machine Japanese",
    "onsen tattoo rules",
    "lost item Japan train",
    "nomikai etiquette",
    "日本語会話練習",
  ],
  alternates: { canonical: "/japanese/conversations" },
  openGraph: {
    title: "Japanese Conversation Practice - every conversation has a twist",
    description:
      "Branching Japanese dialogues where the happy path fails, exactly like real life. Audio, furigana, choices with consequences, collectible endings.",
    type: "website",
    url: "/japanese/conversations",
    siteName: "Hanabira",
    images: [
      { url: "/img/og/og-conversations.png", width: 1200, height: 630 },
    ],
  },
  robots: { index: true, follow: true },
};

const PILLARS = [
  {
    icon: BoltIcon,
    title: "Every conversation has a twist",
    body: "The happy path always breaks - sold out, wrong ticket, missing phone number - so you drill the repair phrases real life actually demands.",
  },
  {
    icon: AdjustmentsHorizontalIcon,
    title: "The difficulty dial",
    body: "Every scene exists in Survival (N5–N4) and Natural (N3+) Japanese. Switch live, mid-conversation, and hear what the clerk really sounds like.",
  },
  {
    icon: SparklesIcon,
    title: "Choices with consequences",
    body: "Answer too casually and staff switch to tourist mode. Bluff and pay for it. Every scenario hides multiple endings - one of them secret.",
  },
];

export default function ConversationsIndexPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Japanese Conversation Practice scenarios",
    itemListElement: conversationCatalog.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.title,
      url: `/japanese/conversations/${c.slug}`,
    })),
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] flex items-center">
              <ChatBubbleLeftRightIcon className="w-7 h-7 mr-2 text-indigo-600 dark:text-[#88c0d0]" />
              Conversation Practice
            </h1>
            <p className="mt-0.5 text-sm text-gray-500 dark:text-[#81a1c1]">
              Real situations. Real complications. Safe place to fail.
            </p>
          </div>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* The three ideas as one quiet line - the photos below carry the
            page; the full explanation lives in "Why conversations with a twist". */}
        <ul className="hidden sm:flex flex-wrap gap-x-5 gap-y-2 mb-6 text-sm text-gray-600 dark:text-[#d8dee9]">
          {PILLARS.map((p) => (
            <li key={p.title} className="inline-flex items-center" title={p.body}>
              <p.icon className="w-4 h-4 mr-1.5 text-indigo-600 dark:text-[#88c0d0]" />
              {p.title}
            </li>
          ))}
        </ul>

        {/* §3: the open-ended partner, above the scripted scenarios - it is the
            one thing here no competitor can offer. */}
        <Link
          href="/japanese/conversations/practice"
          className="group block mb-8 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-xl overflow-hidden transition-all hover:shadow-xl hover:-translate-y-1 dark:border dark:border-[#4c566a]"
        >
          <div className="px-4 py-5 sm:p-6 flex items-center gap-5">
            <div className="hidden sm:flex shrink-0 w-20 h-20 items-center justify-center rounded-lg bg-gray-50 dark:bg-[#2e3440] text-5xl font-bold text-gray-900 dark:text-[#eceff4]">
              話
            </div>
            <div className="min-w-0">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c] mb-1.5">
                New
              </span>
              <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                Talk freely - in only the words you know
              </h2>
              <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
                An open-ended partner that reads your vocabulary profile and never uses
                a word you have not learned. It introduces new ones only when you are
                ready for them.
              </p>
              <span className="mt-2 inline-block text-sm text-indigo-600 dark:text-[#88c0d0] group-hover:text-indigo-800 dark:group-hover:text-[#5e81ac]">
                Start talking →
              </span>
            </div>
          </div>
        </Link>

        <h2 className="sr-only">Scenarios</h2>
        <ConversationIndexGrid entries={conversationCatalog} lang="ja" keyWords={keyWordsBySlug(conversationScenarios)} />

        <div className="mt-8 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg px-4 py-4 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <DocumentArrowDownIcon className="w-6 h-6 shrink-0 text-indigo-600 dark:text-[#88c0d0]" />
            <div>
              <p className="text-base font-semibold text-gray-900 dark:text-[#eceff4]">
                The Survival Toolkit - free PDF
              </p>
              <p className="text-sm text-gray-600 dark:text-[#d8dee9]">
                Every repair phrase from these scenarios on one printable page.
                Fold it into your passport.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <a
              href="/downloads/pdf/hanabira_japanese_survival_toolkit.pdf"
              className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
            >
              Download PDF
            </a>
            <Link
              href="/resources"
              className="text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
            >
              All study PDFs →
            </Link>
          </div>
        </div>

        <div className="mt-8 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
            <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
              Why conversations with a twist?
            </h2>
          </div>
          <div className="px-4 py-5 sm:p-6 text-sm text-gray-700 dark:text-[#d8dee9] space-y-3">
            <p>
              Textbook dialogues rehearse the happy path - and then Japan
              happens. The dish is sold out, your IC card covers the gate but
              not the train you&apos;re sitting on, the form wants a phone
              number you don&apos;t have. What gets you through isn&apos;t
              more vocabulary; it&apos;s <em>repair language</em>: asking
              someone to slow down, asking what a word means, offering an
              alternative, recovering gracefully.
            </p>
            <p>
              Every scenario here breaks on purpose, so you can practice the
              recovery until it&apos;s boring. Collect the endings, switch the
              difficulty dial, and steal the survival toolkit from each
              debrief - the same ~15 phrases carry you through all of them.
            </p>
            <dl className="pt-1 space-y-3">
              {PILLARS.map((p) => (
                <div key={p.title}>
                  <dt className="font-semibold text-gray-900 dark:text-[#eceff4] flex items-center">
                    <p.icon className="w-4 h-4 mr-1.5 text-indigo-600 dark:text-[#88c0d0]" />
                    {p.title}
                  </dt>
                  <dd className="mt-0.5">{p.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <p className="mt-6 text-xs text-gray-500 dark:text-[#81a1c1]">
          Photography:{" "}
          {conversationCatalog
            .filter((c) => c.image)
            .map((c, i, all) => (
              <span key={c.slug}>
                <a
                  href={c.image!.creditUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-indigo-600 dark:hover:text-[#88c0d0] underline-offset-2 hover:underline"
                >
                  {c.image!.credit}
                </a>
                {i < all.length - 1 ? ", " : "."}
              </span>
            ))}
        </p>
      </main>
    </div>
  );
}
