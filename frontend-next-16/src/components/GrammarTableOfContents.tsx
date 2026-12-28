"use client";

import { useEffect, useState } from "react";

type Heading = { id: string; text: string };

function slugify(text: string, i: number): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9぀-ヿ一-龯]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `sec-${i}-${base || "section"}`;
}

// Builds a sticky, scroll-spy table of contents from the <h2> headings inside
// the given container (the markdown lesson). Hidden on small screens.
export default function GrammarTableOfContents({ contentId }: { contentId: string }) {
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    const container = document.getElementById(contentId);
    if (!container) return;
    const els = Array.from(container.querySelectorAll("h2")) as HTMLElement[];
    const list: Heading[] = els.map((h, i) => {
      if (!h.id) h.id = slugify(h.textContent || `section-${i}`, i);
      h.style.scrollMarginTop = "6rem";
      return { id: h.id, text: (h.textContent || "").trim() };
    });
    setHeadings(list);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive((entry.target as HTMLElement).id);
        }
      },
      { rootMargin: "0px 0px -70% 0px", threshold: 0 }
    );
    els.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, [contentId]);

  if (headings.length === 0) return null;

  return (
    <nav aria-label="On this page" className="hidden lg:block w-60 shrink-0">
      <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pr-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-nord4/70 mb-2">
          On this page
        </p>
        <ul className="space-y-1 text-sm border-l border-gray-200 dark:border-nord3">
          {headings.map((h) => (
            <li key={h.id}>
              <a
                href={`#${h.id}`}
                className={`block pl-3 -ml-px border-l py-0.5 transition-colors ${
                  active === h.id
                    ? "border-blue-500 text-blue-600 dark:text-nord8 font-medium"
                    : "border-transparent text-gray-500 dark:text-nord4 hover:text-gray-800 dark:hover:text-nord6"
                }`}
              >
                {h.text}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
