"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowDownTrayIcon,
  BoltIcon,
  BookOpenIcon,
  ChatBubbleBottomCenterTextIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  FilmIcon,
  LinkIcon,
  MagnifyingGlassIcon,
} from "@heroicons/react/24/solid";

const GITHUB_URL = "https://github.com/tristcoil/hanabira.org-chrome-extension";

const FEATURES = [
  {
    icon: <ChatBubbleBottomCenterTextIcon className="h-5 w-5" />,
    title: "Dual subtitles",
    body: "Japanese subtitles with English translations side by side, with furigana, on YouTube, Netflix, and Disney+.",
    tint: "bg-blue-50 dark:bg-[#5e81ac]/30 text-indigo-600 dark:text-[#88c0d0]",
  },
  {
    icon: <MagnifyingGlassIcon className="h-5 w-5" />,
    title: "Hover dictionary & sentence mining",
    body: "Hover any word for readings and definitions; click a subtitle line to save it as a flashcard with context, translation, and audio.",
    tint: "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]",
  },
  {
    icon: <FilmIcon className="h-5 w-5" />,
    title: "Save videos to your library",
    body: "One click saves the current video with its subtitles to your Hanabira library - title, channel, and thumbnail included.",
    tint: "bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]",
  },
  {
    icon: <CheckCircleIcon className="h-5 w-5" />,
    title: "It knows your words",
    body: "Japanese subtitles are underlined from what you know on Hanabira - green known, blue in your reviews, dotted seen. A clicked word shows where it stands, and \"I know this\" updates your Words tab.",
    tint: "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]",
  },
];

const INSTALL_STEPS = [
  {
    title: "Download the extension",
    body: (
      <>
        Clone or download the extension from{" "}
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-indigo-600 hover:text-indigo-800 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]"
        >
          GitHub
        </a>
        . The extension files are in the{" "}
        <code className="rounded bg-gray-100 px-1 py-0.5 text-xs dark:bg-[#2e3440]">
          chrome-extension-hanabira-library
        </code>{" "}
        folder.
      </>
    ),
  },
  {
    title: "Open the Chrome extensions page",
    body: (
      <>
        Type{" "}
        <code className="rounded bg-gray-100 px-1 py-0.5 text-xs dark:bg-[#2e3440]">
          chrome://extensions/
        </code>{" "}
        into the address bar and press Enter.
      </>
    ),
  },
  {
    title: "Enable Developer Mode",
    body: <>Toggle <strong>Developer mode</strong> on in the top-right corner.</>,
  },
  {
    title: "Load the extension",
    body: (
      <>
        Click <strong>Load unpacked</strong> and select the{" "}
        <code className="rounded bg-gray-100 px-1 py-0.5 text-xs dark:bg-[#2e3440]">
          chrome-extension-hanabira-library
        </code>{" "}
        folder.
      </>
    ),
  },
  {
    title: "Connect it to Hanabira",
    body: (
      <>
        Click the extension icon - it opens{" "}
        <Link
          href="/extension-connect"
          className="text-indigo-600 hover:text-indigo-800 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]"
        >
          the connect page
        </Link>{" "}
        to link it, so mined sentences land in your flashcards.
      </>
    ),
  },
];

export default function ExtensionPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* Header */}
      <div className="bg-white shadow-sm dark:bg-[#3b4252] dark:shadow-lg">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
            Browser Extension
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
            Japanese immersion on YouTube, Netflix, and Disney+
          </p>
        </div>
      </div>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        {/* Hero */}
        <section className="overflow-hidden rounded-lg bg-white shadow dark:bg-[#3b4252] dark:shadow-lg">
          <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-2 md:items-center sm:p-8">
            <div>
              <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                Turn watching into studying
              </h2>
              <p className="mt-2 text-sm text-gray-700 dark:text-[#d8dee9]">
                The Hanabira extension overlays dual subtitles with a built-in
                dictionary on YouTube, Netflix, and Disney+. Every sentence you
                mine becomes a flashcard here - with the video&apos;s context,
                translation, and audio attached.
              </p>
              <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1] dark:focus:ring-[#88c0d0] dark:focus:ring-offset-[#3b4252]"
                >
                  <ArrowDownTrayIcon className="h-4 w-4" />
                  Get it on GitHub
                </a>
                <Link
                  href="/extension-connect"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a]"
                >
                  <LinkIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
                  Connect the extension
                </Link>
              </div>
            </div>
            <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-[#4c566a]">
              <Image
                src="/extension/netflix-immersion.webp"
                alt="Netflix immersion - dual subtitles with furigana overlaid on a show"
                width={1200}
                height={659}
                className="h-auto w-full"
                priority
              />
            </div>
          </div>
        </section>

        {/* Early alpha warning */}
        <section className="rounded-md bg-yellow-50 p-4 dark:bg-[#ebcb8b]/30">
          <div className="flex items-start gap-3">
            <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 flex-shrink-0 text-yellow-600 dark:text-[#ebcb8b]" />
            <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
              <span className="font-semibold">Early alpha - not yet on the Chrome Web Store.</span>{" "}
              The extension is installed manually in developer mode and is provided
              as-is for early testers. Review the open-source code on GitHub before
              installing, and expect rough edges.
            </p>
          </div>
        </section>

        {/* Features */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="rounded-lg bg-white p-5 shadow dark:bg-[#3b4252] dark:shadow-lg"
            >
              <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-lg ${f.tint}`}>
                {f.icon}
              </div>
              <h3 className="text-base font-semibold text-gray-900 dark:text-[#eceff4]">
                {f.title}
              </h3>
              <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">{f.body}</p>
            </div>
          ))}
        </section>

        {/* Install steps */}
        <section className="overflow-hidden rounded-lg bg-white shadow dark:bg-[#3b4252] dark:shadow-lg">
          <div className="border-b border-gray-200 px-4 py-5 dark:border-[#4c566a] sm:px-6">
            <h2 className="flex items-center text-lg font-medium text-gray-900 dark:text-[#eceff4]">
              <ArrowDownTrayIcon className="mr-2 h-5 w-5 text-indigo-600 dark:text-[#88c0d0]" />
              How to install
            </h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
              Takes about 30 seconds in Chrome&apos;s developer mode.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-6 px-4 py-5 sm:p-6 md:grid-cols-3">
            <ol className="space-y-4 md:col-span-2">
              {INSTALL_STEPS.map((step, i) => (
                <li key={step.title} className="flex gap-3">
                  <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]">
                    {i + 1}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-sm text-gray-600 dark:text-[#d8dee9]">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-[#4c566a] md:col-span-1">
              <Image
                src="/extension/chrome-extension.webp"
                alt="Hanabira Chrome extension popup"
                width={1200}
                height={802}
                className="h-auto w-full"
              />
            </div>
          </div>
        </section>

        {/* Where cards land */}
        <section className="rounded-lg bg-blue-50 p-4 shadow dark:bg-[#5e81ac]/30 dark:shadow-lg sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-white dark:bg-[#3b4252]">
                <BookOpenIcon className="h-5 w-5 text-indigo-600 dark:text-[#88c0d0]" />
              </div>
              <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
                <span className="font-medium text-gray-900 dark:text-[#eceff4]">
                  Everything you mine lands in your flashcards.
                </span>{" "}
                Netflix and Disney+ decks fill up as you watch - reviewed with
                spaced repetition alongside the rest of your cards.
              </p>
            </div>
            <Link
              href="/japanese/flashcards"
              className="inline-flex min-h-[44px] flex-shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1]"
            >
              <BoltIcon className="h-4 w-4" />
              Go to flashcards
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
