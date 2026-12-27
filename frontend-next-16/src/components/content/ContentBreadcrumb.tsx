import Link from "next/link";
import { ChevronRightIcon } from "@heroicons/react/24/solid";

export type Crumb = { label: string; href?: string };

export default function ContentBreadcrumb({ items }: { items: Crumb[] }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center flex-wrap text-sm text-gray-400 dark:text-[#81a1c1]"
    >
      {items.map((item, i) => (
        <span key={i} className="flex items-center">
          {i > 0 && (
            <ChevronRightIcon className="w-3.5 h-3.5 mx-1.5 flex-shrink-0" />
          )}
          {item.href ? (
            <Link
              href={item.href}
              className="hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
            >
              {item.label}
            </Link>
          ) : (
            <span className="text-gray-600 dark:text-[#d8dee9] font-medium">
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}
