import Link from "next/link";

// Server-rendered, crawlable index of grammar-point links. The interactive
// grammar-list UI is a client component, so its per-point links are not in the
// initial HTML; this flat index guarantees crawlers (and no-JS users) always
// see direct links to every grammar point - strengthening internal linking to
// the site's top organic-traffic pages.

export interface GrammarIndexLevel {
  label: string;
  titles: string[];
}

// Build a grammar-point URL slug the same way the list/sitemap pages do.
function encodeTitle(title: string): string {
  return encodeURIComponent(title.replace(/\//g, "-"));
}

export default function GrammarLinkIndex({
  levels,
  basePath,
  heading = "Browse all grammar points",
  intro,
}: {
  levels: GrammarIndexLevel[];
  basePath: string;
  heading?: string;
  intro?: string;
}) {
  const total = levels.reduce((n, l) => n + l.titles.length, 0);
  if (total === 0) return null;

  const showLevelHeadings = levels.length > 1;

  return (
    <nav
      aria-label={heading}
      className="container mx-auto px-4 py-8 max-w-5xl"
    >
      <div className="bg-white dark:bg-nord1 shadow-md rounded-lg p-4 md:p-6 transition-colors">
        <h2 className="text-xl md:text-2xl font-semibold text-blue-600 dark:text-nord8 mb-1">
          {heading}
        </h2>
        {intro && <p className="text-sm text-gray-600 dark:text-nord4 mb-4">{intro}</p>}

        {levels.map((level) => (
          <div key={level.label} className={showLevelHeadings ? "mt-4" : ""}>
            {showLevelHeadings && (
              <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-nord4/70 mb-2">
                {level.label}
              </h3>
            )}
            <ul className="flex flex-wrap gap-2">
              {level.titles.map((title) => (
                <li key={title}>
                  <Link
                    href={`${basePath}/${encodeTitle(title)}`}
                    className="inline-block px-2.5 py-1 rounded-md text-sm bg-blue-50 dark:bg-nord2 text-gray-800 dark:text-nord6 hover:bg-blue-100 dark:hover:bg-nord3 transition-colors"
                  >
                    {title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
