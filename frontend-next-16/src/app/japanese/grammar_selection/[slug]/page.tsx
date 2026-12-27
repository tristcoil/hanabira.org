import type { Metadata } from "next";
import { grammarSeriesByParam, totalItems } from "@/data/courseCatalog";
import SeriesSelectionView from "@/components/content/SeriesSelectionView";
import SeriesNotFound from "@/components/content/SeriesNotFound";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const series = grammarSeriesByParam(params.slug);
  if (!series) return { title: "Grammar Courses" };
  return {
    title: `${series.title} - ${totalItems(series)} Grammar Points`,
    description: series.description,
    alternates: { canonical: `/japanese/grammar_selection/${params.slug}` },
  };
}

export default async function GrammarSelection(props: Props) {
  const params = await props.params;
  const series = grammarSeriesByParam(params.slug);
  if (!series) return <SeriesNotFound group="Grammar" />;
  return <SeriesSelectionView series={series} />;
}
