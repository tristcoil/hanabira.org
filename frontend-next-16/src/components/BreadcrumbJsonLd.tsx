// Emits ONLY BreadcrumbList structured data (no visible markup). Use on pages
// that already render their own styled breadcrumb trail but lack the matching
// JSON-LD. Pages without an existing trail should use GrammarBreadcrumb, which
// renders both the visible trail and this structured data.

const SITE_URL = "https://hanabira.org";

export interface Crumb {
  name: string;
  href: string;
}

export default function BreadcrumbJsonLd({ crumbs }: { crumbs: Crumb[] }) {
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
    <script
      type="application/ld+json"
      // Escape "<" so a "</script>" inside a crumb name (e.g. a user-supplied
      // forum thread title) can't break out of the JSON-LD block (stored XSS).
      dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c") }}
    />
  );
}
