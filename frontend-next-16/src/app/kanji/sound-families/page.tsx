import type { Metadata } from "next";
import { notFound } from "next/navigation";
import FamilyPage from "@/features/sound-families/FamilyPage";
import { DEFAULT_FAMILY_ID, FAMILIES, getFamily } from "@/features/sound-families/data";

const title = "Kanji Sound Families - Learn On'yomi by Phonetic Component (形声)";
const description = `${FAMILIES.length} kanji families that share a sound part: 清 晴 精 請 all read セイ because they carry 青. See which members keep the sound, which drifted, with example words and audio.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/kanji/sound-families" },
  openGraph: { title, description, type: "website", siteName: "Hanabira" },
};

export default function SoundFamiliesIndex() {
  const family = getFamily(DEFAULT_FAMILY_ID);
  if (!family) notFound();
  return <FamilyPage family={family} isIndex />;
}
