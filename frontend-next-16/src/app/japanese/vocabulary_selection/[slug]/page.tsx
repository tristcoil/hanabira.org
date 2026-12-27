import type { Metadata } from "next";
import { totalItems, vocabularySeriesByParam } from "@/data/courseCatalog";
import SeriesSelectionView from "@/components/content/SeriesSelectionView";
import SeriesNotFound from "@/components/content/SeriesNotFound";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const series = vocabularySeriesByParam(params.slug);
  if (!series) return { title: "Vocabulary Courses" };
  return {
    title: `${series.title} - ${totalItems(series)} Words with Audio`,
    description: series.description,
    alternates: { canonical: `/japanese/vocabulary_selection/${params.slug}` },
  };
}

export default async function VocabularySelection(props: Props) {
  const params = await props.params;
  const series = vocabularySeriesByParam(params.slug);
  if (!series) return <SeriesNotFound group="Vocabulary" />;
  return <SeriesSelectionView series={series} />;
}
