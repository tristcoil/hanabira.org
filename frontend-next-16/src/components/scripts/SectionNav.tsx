"use client";

import React from "react";

interface SectionNavProps {
  sections: { id: string; label: string }[];
}

/**
 * Sticky horizontal chip row for jumping between the long page's sections.
 * Solid background on purpose: a backdrop-blur here re-blurs a full-width
 * strip on every scroll frame, which made the long kana pages stutter
 * on weaker GPUs.
 */
const SectionNav: React.FC<SectionNavProps> = ({ sections }) => (
  <nav className="sticky top-0 z-20 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-2 bg-gray-50 dark:bg-[#2e3440] border-b border-gray-200 dark:border-[#4c566a]">
    <div className="flex gap-2 overflow-x-auto no-scrollbar">
      {sections.map((s) => (
        <a
          key={s.id}
          href={`#${s.id}`}
          className="whitespace-nowrap px-3 py-1 rounded-full text-xs font-medium bg-white dark:bg-[#434c5e] border border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/30 hover:text-indigo-700 dark:hover:text-[#88c0d0] transition-colors"
        >
          {s.label}
        </a>
      ))}
    </div>
  </nav>
);

export default SectionNav;
