import type { Metadata } from "next";
import { findLesson, grammarSeriesByParam } from "@/data/courseCatalog";

// The lesson page is a client component, so its tab title lives here. Without
// it every lesson showed the homepage title. (Noindexed in proxy.ts - the
// series page, grammar_selection, is the indexable one.)
export async function generateMetadata(props: {
  params: Promise<{ slug: string; id: string }>;
}): Promise<Metadata> {
  const { slug, id } = await props.params;
  const series = grammarSeriesByParam(slug);
  const found = series ? findLesson(series, id) : undefined;
  if (!series || !found) return { title: "Japanese Grammar Lesson" };
  return {
    title: `${series.title} - ${found.lesson.rangeLabel ?? found.lesson.title}`,
    description: `${found.lesson.itemCount} ${series.title} points with formation, explanations and voiced example sentences.`,
  };
}

export default function GrammarLessonLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
