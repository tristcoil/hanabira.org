// layout.tsx

import "./globals.css";
import { Inter } from "next/font/google";

import PathRibbon from "@/components/PathRibbon";
import LayoutWrapper from "@/components/LayoutWrapper";


import { Providers } from "./providers";
import DevSwCleanup from "@/components/DevSwCleanup";
import SwRegister from "@/components/SwRegister";
import { ToastProvider } from "@/components/ui/ToastProvider";

// latin-ext carries the macron vowels of romaji (ā ō ū).
const inter = Inter({ subsets: ["latin", "latin-ext"] });

// Japanese font for flashcards/reader content - loaded as a runtime Google
// Fonts stylesheet (see <head>) rather than next/font: next/font would fetch
// all ~370 CJK unicode-range subset files at build time, which is fragile.
// The --font-noto-jp CSS variable (used by Tailwind's `font-jp`) is defined
// in globals.css via the `font-noto-jp-var` class on <body>.

export const metadata = {
  title: {
    default: "Hanabira - Learn Japanese from the Anime, Manga and YouTube You Already Watch",
    template: "%s | Hanabira",
  },
  description: "Paste a YouTube link, open a manga, load a book - every word becomes tappable, and what you look up is remembered so every part of the site knows what you already know. Free JLPT study tools from N5 to N1: grammar guides, kanji stroke order, vocabulary flashcards, hiragana & katakana charts. Open-source, no ads.",
  keywords: [
    "learn Japanese",
    "Japanese learning",
    "JLPT",
    "JLPT N5",
    "JLPT N4", 
    "JLPT N3",
    "JLPT N2",
    "JLPT N1",
    "Japanese grammar",
    "kanji",
    "hiragana",
    "katakana",
    "Japanese vocabulary",
    "free Japanese",
    "Hanabira",
    "Japanese flashcards",
    "learn kanji",
  ],
  author: "hanabira.org",
  applicationName: "Hanabira",
  robots: "noindex, nofollow",
  metadataBase: new URL("http://localhost:8888"),
  
  // Open Graph
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Hanabira",
    title: "Learn Japanese from the anime, manga and YouTube you already watch",
    description: "Every word becomes tappable, every sentence explained - and what you look up is remembered, so every part of the site knows what you already know. Free JLPT prep. Open-source, no ads.",
    images: [
      {
        url: "/img/screenshots/hanabira_landing.png",
        width: 2190,
        height: 1488,
        alt: "Hanabira - Japanese Learning Platform",
      },
    ],
  },

  // Twitter
  twitter: {
    card: "summary_large_image",
    title: "Learn Japanese from the anime, manga and YouTube you already watch",
    description: "Every word becomes tappable, every sentence explained - and what you look up is remembered, so every part of the site knows what you already know. Free JLPT prep.",
    images: ["/img/screenshots/hanabira_landing.png"],
  },
  
  // PWA
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Hanabira",
  },
  
  // Icons
  icons: {
    icon: "/favicon.ico",
    apple: [
      { url: "/hanabira-icon-152.png", sizes: "152x152" },
      { url: "/hanabira-icon-167.png", sizes: "167x167" },
      { url: "/hanabira-icon-180.png", sizes: "180x180" },
    ],
  },
  
  manifest: "/manifest.json",
  
  other: {
    "mobile-web-app-capable": "yes",
    "theme-color": "#4F46E5",
    "msapplication-TileColor": "#4F46E5",
    "msapplication-tap-highlight": "no",
    "format-detection": "telephone=no",
  }
};

// Viewport configuration (separated from metadata in Next.js 14+)
export const viewport = {
  width: "device-width",
  initialScale: 1.0,
  maximumScale: 5.0,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Providers>
      {/* suppressHydrationWarning: the beforeInteractive theme script adds the
          `dark` class before React hydrates, so the class attribute is
          expected to differ from the server HTML. */}
      <html lang="en" suppressHydrationWarning>
        <head>
          {/* Apply the theme before the first paint. A plain inline script on
              purpose: next/script's beforeInteractive is only queued here and
              runs once the framework has loaded, i.e. after the page has
              already been painted in the light theme. */}
          <script
            id="theme-mode"
            dangerouslySetInnerHTML={{
              __html: `
              try {
                const saved = localStorage.getItem('darkMode');
                if (saved === 'true') {
                  document.documentElement.classList.add('dark');
                } else {
                  document.documentElement.classList.remove('dark');
                }
              } catch (e) {}
              // A link straight to an immersion video: lay the page out as the
              // player from that same first paint (skeleton, and on phones no app bar
              // above the video) - see globals.css and text-parser/page.tsx.
              try {
                const q = new URLSearchParams(location.search);
                if (location.pathname === '/text-parser' && q.get('type') === 'youtube' && q.get('url')) {
                  const w = window.innerWidth, h = window.innerHeight;
                  document.documentElement.classList.add('parser-boot');
                  if (w < 768 || (w > h && h <= 500 && w < 1024)) document.documentElement.classList.add('parser-phone-player');
                }
              } catch (e) {}
            `,
            }}
          />
          {/* Noto Sans JP (and the other JP display fonts) load via the
              Google Fonts @imports in globals.css; preconnect speeds that up. */}
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        </head>
          <body suppressHydrationWarning className={`${inter.className} font-noto-jp-var overflow-x-clip w-full max-w-[100vw]`}>
            {/* Dev only: removes service workers left by prod builds, which
                otherwise serve stale cached chunks (old UI) in development */}
            <DevSwCleanup />
            <SwRegister />
            <ToastProvider>
              <LayoutWrapper>
                {children}
              </LayoutWrapper>
              {/* Learning-path ribbon - renders only with ?path=<unitId> */}
              <PathRibbon />
            </ToastProvider>
          </body>
      </html>
    </Providers>
  );
}

