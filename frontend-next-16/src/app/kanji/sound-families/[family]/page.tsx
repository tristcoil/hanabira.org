import type { Metadata } from "next";
import { notFound } from "next/navigation";
import FamilyPage from "@/features/sound-families/FamilyPage";
import { familyHref, getFamily } from "@/features/sound-families/data";

type Params = { params: Promise<{ family: string }> };

// Built on the first visit, then cached. Building all of them in advance made
// the Docker image 100 MB larger.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const f = getFamily(decodeURIComponent((await params).family));
  if (!f) return {};
  const sounds = f.sounds.join("/");
  const keeps = f.members.filter((m) => m.fit === "keeps");
  const title = `${f.glyph} Sound Family: ${keeps.map((m) => m.k).join(" ")} Read ${sounds} | Kanji`;
  const description = `Kanji built on ${f.glyph} mostly read ${sounds}: ${f.members
    .map((m) => `${m.k} ${m.on[0]}`)
    .join(", ")}. See which keep the sound and which drifted, with example words and audio.`.slice(0, 300);
  return {
    title,
    description,
    alternates: { canonical: familyHref(f.id) },
    openGraph: { title, description, type: "article", siteName: "Hanabira" },
  };
}

export default async function SoundFamilyRoute({ params }: Params) {
  const family = getFamily(decodeURIComponent((await params).family));
  if (!family) notFound();
  return <FamilyPage family={family} isIndex={false} />;
}
