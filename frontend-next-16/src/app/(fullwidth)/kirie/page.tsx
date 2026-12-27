import type { Metadata } from "next";
import "./kirie.css";
import KirieClient from "./KirieClient";

export const metadata: Metadata = {
  title: "Kirie 切り絵 - The Fox's Wedding, a paper-cut Japanese diorama",
  description:
    "Ten sheets of cut washi stacked into a Japanese spring scene: Mount Fuji, a pagoda, a vermilion drum bridge, cherry trees, a torii and a white fox. Move to look around, turn day to night, and tap anything to learn its Japanese name. Part of Hanabira.",
  // prototype - keep it out of search until it ships
  robots: { index: false, follow: false },
};

export default function KiriePage() {
  return <KirieClient />;
}
