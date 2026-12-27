import type { Metadata } from "next";
import fs from "fs";
import path from "path";
import { cache } from "react";
import ArticleRenderer from "@/components-markdown/ArticleRenderer";
import ContentBreadcrumb from "@/components/content/ContentBreadcrumb";
import KanjiLessonTable, {
  type KanjiRow,
} from "@/components/content/KanjiLessonTable";
import LessonPager from "@/components/content/LessonPager";
import SeriesHeader from "@/components/content/SeriesHeader";
import SeriesNotFound from "@/components/content/SeriesNotFound";
import StudyLessonActions from "@/components/content/StudyLessonActions";
import { findLesson, kanjiSeries } from "@/data/courseCatalog";

type Props = { params: Promise<{ slug: string }> };

// The lesson markdown is intro paragraphs followed by one pipe table
// (| kanji | (reading) | word | (reading) | translation |). Everything after
// the table is editor leftovers ("COMPLETED 1/1" etc.) and is dropped.
const loadLesson = cache((slug: string) => {
  try {
    const raw = fs.readFileSync(
      path.join(process.cwd(), "public", "markdown_kanji", `${slug}.md`),
      "utf8"
    );
    const lines = raw.split("\n");
    const firstTableLine = lines.findIndex((l) => l.trim().startsWith("|"));
    const intro =
      firstTableLine === -1
        ? raw
        : lines.slice(0, firstTableLine).join("\n").trim();

    const rows: KanjiRow[] = [];
    if (firstTableLine !== -1) {
      for (const line of lines.slice(firstTableLine)) {
        const t = line.trim();
        if (!t.startsWith("|")) continue;
        const cells = t
          .split("|")
          .slice(1, -1)
          .map((c) => c.trim().replace(/^（/, "").replace(/）$/, ""));
        if (cells.length < 5) continue;
        // skip header + separator rows
        if (cells[0].toLowerCase() === "kanji" || /^:?-+:?$/.test(cells[0]))
          continue;
        rows.push({
          kanji: cells[0],
          reading: cells[1],
          word: cells[2],
          wordReading: cells[3],
          meaning: cells[4],
        });
      }
    }
    return { intro, rows };
  } catch {
    return null;
  }
});

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const series = kanjiSeries();
  const found = findLesson(series, params.slug);
  if (!found) return { title: "JLPT Kanji | Hanabira" };
  return {
    title: `${found.lesson.title} - ${found.lesson.itemCount} Kanji with Readings & Examples`,
    description: `${found.lesson.title} from Hanabira's single-reading JLPT kanji series: each kanji with its required reading, an example word and translation.`,
    alternates: { canonical: `/japanese/kanji/${params.slug}` },
  };
}

export default async function KanjiLessonPage(props: Props) {
  const params = await props.params;
  const series = kanjiSeries();
  const found = findLesson(series, params.slug);
  const data = found ? loadLesson(params.slug) : null;

  if (!found || !data) return <SeriesNotFound group="Kanji" />;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <ContentBreadcrumb
          items={[
            { label: "Content", href: "/content" },
            { label: "Kanji", href: series.href },
            { label: found.lesson.title },
          ]}
        />
        <SeriesHeader series={series} lesson={found.lesson} />
        <StudyLessonActions series={series} lesson={found.lesson} />
        {data.intro && (
          <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg px-4 py-5 sm:p-6">
            <ArticleRenderer content={data.intro} />
          </div>
        )}
        <KanjiLessonTable rows={data.rows} />
        <LessonPager series={series} index={found.index} />
      </div>
    </div>
  );
}
