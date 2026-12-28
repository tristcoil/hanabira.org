import type { Series } from "@/data/courseCatalog";
import { totalItems } from "@/data/courseCatalog";
import ContentBreadcrumb from "./ContentBreadcrumb";
import LessonGrid from "./LessonGrid";
import SeriesHeader from "./SeriesHeader";

/** Shared layout for series selection pages (grammar levels, vocab sets, kanji). */
export default function SeriesSelectionView({
  series,
  hubHref = "/content",
}: {
  series: Series;
  hubHref?: string;
}) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: series.title,
    description: series.description,
    provider: { "@type": "Organization", name: "Hanabira", sameAs: "https://hanabira.org" },
    isAccessibleForFree: true,
    numberOfCredits: totalItems(series),
    hasPart: series.lessons.map((l) => ({
      "@type": "LearningResource",
      name: `${series.title} - ${l.title}`,
      url: `https://hanabira.org${l.href}`,
    })),
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <ContentBreadcrumb
          items={[
            { label: "Content", href: hubHref },
            { label: series.group },
            { label: series.title },
          ]}
        />
        <SeriesHeader series={series} />
        <LessonGrid series={series} />
      </div>
    </div>
  );
}
