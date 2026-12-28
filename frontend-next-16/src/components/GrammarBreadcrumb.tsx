// Server component: renders the visible breadcrumb trail AND the matching
// BreadcrumbList structured data from a single source of truth, so the two can
// never drift. Each crumb's href is a site-relative path; the JSON-LD uses
// absolute URLs. The last crumb is the current page (rendered as plain text).

const SITE_URL = "https://hanabira.org";

export interface Crumb {
  name: string;
  href: string;
}

interface GrammarBreadcrumbProps {
  crumbs: Crumb[];
}

const GrammarBreadcrumb: React.FC<GrammarBreadcrumbProps> = ({ crumbs }) => {
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: `${SITE_URL}${crumb.href}`,
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
      />
      <nav className="mb-6 text-gray-700 dark:text-nord4" aria-label="breadcrumb">
        <ol className="list-reset flex flex-wrap">
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <li key={crumb.href} className="flex items-center">
                {isLast ? (
                  <span className="text-gray-500 dark:text-nord5">{crumb.name}</span>
                ) : (
                  <>
                    <a
                      href={crumb.href}
                      className="text-blue-600 hover:text-blue-800 dark:text-nord8 dark:hover:text-nord9 font-semibold"
                    >
                      {crumb.name}
                    </a>
                    <span className="mx-2">›</span>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
};

export default GrammarBreadcrumb;
