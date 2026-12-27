import type { Metadata } from "next";
import { kanjiSeries, totalItems } from "@/data/courseCatalog";
import SeriesSelectionView from "@/components/content/SeriesSelectionView";

export function generateMetadata(): Metadata {
  const series = kanjiSeries();
  return {
    title: `${series.title} - ${totalItems(series)} Kanji with Examples`,
    description: series.description,
    alternates: { canonical: "/japanese/kanji" },
  };
}

export default function KanjiHub() {
  return <SeriesSelectionView series={kanjiSeries()} />;
}
