import Link from "next/link";

const TABS = [
  { href: "/about", label: "About" },
] as const;

/** Quiet tab strip shared by the About pages. */
export default function AboutTabs({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="About" className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 flex gap-1 text-sm overflow-x-auto whitespace-nowrap">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.href === current ? "page" : undefined}
          className={`px-3 py-1.5 rounded-md transition-colors ${
            t.href === current
              ? "bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0] font-medium"
              : "text-gray-500 dark:text-[#81a1c1] hover:bg-gray-100 dark:hover:bg-[#434c5e]"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
