import type { Metadata } from "next";
import SubtitleLibraryClient from "./SubtitleLibraryClient";

export const metadata: Metadata = {
  title: "Movies at your Japanese level",
  description: "Find films and episodes you can follow, with personal vocabulary and likely grammar gaps calculated from Japanese subtitles.",
  alternates: { canonical: "/subtitle-library" },
};

export default function SubtitleLibraryPage() {
  return <SubtitleLibraryClient />;
}
