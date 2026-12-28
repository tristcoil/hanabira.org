// Shared JLPT level badge styling for the reading section (cards, story hero,
// reader header). Light mode uses Tailwind tints; dark mode uses Nord colors.

// Solid badge for overlaying images (level color at /90 + white text).
export function jlptBadgeSolidClass(level: string): string {
  const l = level?.toLowerCase() || "";
  if (l.includes("n5")) return "bg-emerald-500/90 text-white";
  if (l.includes("n4")) return "bg-sky-500/90 text-white";
  if (l.includes("n3")) return "bg-amber-500/90 text-white";
  if (l.includes("n2")) return "bg-orange-500/90 text-white";
  if (l.includes("n1")) return "bg-rose-500/90 text-white";
  return "bg-gray-500/90 text-white";
}

// Tinted badge for regular surfaces.
export function jlptBadgeTintClass(level: string): string {
  const levelMap: Record<string, string> = {
    jlpt_n5: "bg-emerald-100 dark:bg-[#a3be8c]/30 text-emerald-800 dark:text-[#a3be8c]",
    jlpt_n4: "bg-sky-100 dark:bg-[#88c0d0]/30 text-sky-800 dark:text-[#88c0d0]",
    jlpt_n3: "bg-amber-100 dark:bg-[#ebcb8b]/30 text-amber-800 dark:text-[#ebcb8b]",
    jlpt_n2: "bg-orange-100 dark:bg-[#d08770]/30 text-orange-800 dark:text-[#d08770]",
    jlpt_n1: "bg-rose-100 dark:bg-[#bf616a]/30 text-rose-800 dark:text-[#bf616a]",
  };
  return levelMap[level?.toLowerCase()] || levelMap.jlpt_n3;
}

// "jlpt_n5" → "JLPT N5"
export function jlptLevelLabel(level: string): string {
  return level?.replace("jlpt_", "JLPT ").replace("_", " ").toUpperCase() || "JLPT";
}
