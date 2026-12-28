import Link from "next/link";
import { COURSE_CATALOG, type Series } from "@/data/courseCatalog";
import ContentBreadcrumb from "./ContentBreadcrumb";

/** Friendly empty state for series that don't exist (yet). */
export default function SeriesNotFound({
  group,
  suggestions: suggestionsProp,
  hubHref = "/content",
}: {
  group: string;
  suggestions?: Series[];
  hubHref?: string;
}) {
  const suggestions =
    suggestionsProp ?? COURSE_CATALOG.filter((s) => s.group === group);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <ContentBreadcrumb
          items={[{ label: "Content", href: hubHref }, { label: group }]}
        />
        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg p-8 text-center">
          <p className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
            This course isn&apos;t available yet
          </p>
          <p className="mt-2 text-sm text-gray-500 dark:text-[#81a1c1]">
            We&apos;re working on it. In the meantime, these {group.toLowerCase()}{" "}
            series are ready to study:
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {suggestions.map((s) => (
              <Link
                key={s.id}
                href={s.href}
                className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
              >
                {s.title}
              </Link>
            ))}
            <Link
              href={hubHref}
              className="inline-flex items-center px-3 py-1.5 rounded-md text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
            >
              Browse all content →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
