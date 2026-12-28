import type { Metadata } from "next";
import ContentBreadcrumb from "@/components/content/ContentBreadcrumb";
import LessonPager from "@/components/content/LessonPager";
import SeriesHeader from "@/components/content/SeriesHeader";
import SeriesNotFound from "@/components/content/SeriesNotFound";
import StudyLessonActions from "@/components/content/StudyLessonActions";
import VocabLesson from "@/components/content/VocabLesson";
import { findLesson, vocabularySeriesByRoutePTag } from "@/data/courseCatalog";

type Props = { params: Promise<{ slug: string; id: string }> };

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const series = vocabularySeriesByRoutePTag(params.slug);
  const found = series
    ? findLesson(series, params.id, params.slug)
    : undefined;
  if (!series || !found) return { title: "Japanese Vocabulary" };
  return {
    title: `${found.lesson.title} - ${series.title}`,
    description: `${found.lesson.itemCount} Japanese words with voiced example sentences, furigana and romaji - ${found.lesson.title} from ${series.title}.`,
    alternates: {
      canonical: `/japanese/vocabulary_dashboard/${params.slug}/${params.id}`,
    },
  };
}

export default async function VocabularyDashboard(props: Props) {
  const params = await props.params;
  const series = vocabularySeriesByRoutePTag(params.slug);
  const found = series
    ? findLesson(series, params.id, params.slug)
    : undefined;

  if (!series || !found) return <SeriesNotFound group="Vocabulary" />;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <ContentBreadcrumb
          items={[
            { label: "Content", href: "/content" },
            { label: series.title, href: series.href },
            { label: found.lesson.title },
          ]}
        />
        <SeriesHeader series={series} lesson={found.lesson} />
        <StudyLessonActions series={series} lesson={found.lesson} />
        <VocabLesson pTag={params.slug} sTag={params.id} />
        <LessonPager series={series} index={found.index} />
      </div>
    </div>
  );
}
