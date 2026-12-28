import { Metadata } from "next";
import WordWebClient from "./WordWebClient";

interface Props {
  params: Promise<{ word: string }>;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const word = decodeURIComponent(params.word);
  return {
    title: `${word} - Japanese Word Map: Conjugations & Related Words`,
    description: `Interactive vocabulary map for ${word}: conjugation forms, synonyms, antonyms and idioms with readings, meanings and example sentences. Free Japanese learning on Hanabira.`,
    keywords: [
      `${word} conjugation`,
      `${word} meaning`,
      `${word} Japanese`,
      "Japanese verb conjugation map",
      "Japanese word relations",
      "vocabulary network",
    ],
    openGraph: {
      title: `${word} - Japanese Word Map | Hanabira`,
      description: `Explore ${word} as an interactive map of conjugations and related words.`,
      type: "website",
      siteName: "Hanabira",
    },
    alternates: { canonical: `/word-web/${encodeURIComponent(word)}` },
  };
}

export default async function WordWebPage(props: Props) {
  const params = await props.params;
  const word = decodeURIComponent(params.word);
  return <WordWebClient word={word} />;
}
