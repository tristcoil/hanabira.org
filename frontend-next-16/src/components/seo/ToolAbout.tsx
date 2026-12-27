import Link from "next/link";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

/**
 * A quiet, server-rendered "about this tool" section for pages whose tool is a
 * client component. Without it such a page ships only the site chrome in its
 * HTML, so a search engine sees an empty page (2026-09-27 SEO audit). The
 * pattern follows /mokuro-reader, the best-performing tool page: a short
 * explanation plus an FAQ, placed under the tool so the tool stays the hero.
 *
 * FAQ answers are collapsed (<details>) - still in the HTML, one tap to open -
 * and mirrored as FAQPage JSON-LD from the same data, so the two cannot drift.
 * Every claim must stay true of the tool; keep content in a co-located
 * about.ts next to the route.
 */

export type ToolAboutContent = {
  heading: string;
  intro: string[];
  faq: { q: string; a: string }[];
  related?: { href: string; label: string }[];
};

export default function ToolAbout({ content }: { content: ToolAboutContent }) {
  const { heading, intro, faq, related } = content;
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <section
      aria-labelledby="tool-about-heading"
      className="border-t border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440]"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <h2 id="tool-about-heading" className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
          {heading}
        </h2>
        {intro.map((p) => (
          <p key={p.slice(0, 40)} className="mt-3 text-sm leading-relaxed text-gray-600 dark:text-[#d8dee9]">
            {p}
          </p>
        ))}

        <div className="mt-6 divide-y divide-gray-200 dark:divide-[#4c566a] border-y border-gray-200 dark:border-[#4c566a]">
          {faq.map((f) => (
            <details key={f.q} className="group py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-gray-800 dark:text-[#eceff4] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors [&::-webkit-details-marker]:hidden">
                {f.q}
                <ChevronDownIcon
                  className="h-4 w-4 flex-shrink-0 text-gray-400 dark:text-[#81a1c1] transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-[#d8dee9]">{f.a}</p>
            </details>
          ))}
        </div>

        {related && related.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-2">
            {related.map((r) => (
              <Link
                key={r.href}
                href={r.href}
                className="inline-flex items-center px-3 py-1 rounded-full text-xs border border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
              >
                {r.label}
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
