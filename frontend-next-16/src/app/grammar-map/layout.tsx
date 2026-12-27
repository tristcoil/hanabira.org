import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Grammar Map: Your Grammar Knowledge Graph",
  description:
    "Visualize your Japanese grammar as an interactive mind map. See grammar connections by function, formation, and JLPT level.",
  keywords: [
    "Japanese grammar map",
    "grammar knowledge graph",
    "JLPT grammar tracking",
    "Japanese grammar visualization",
  ],
  openGraph: {
    title: "Grammar Map | Hanabira",
    description:
      "Explore your Japanese grammar as an interactive knowledge graph.",
    type: "website",
    siteName: "Hanabira",
  },
  alternates: {
    canonical: "/grammar-map",
  },
};

export default function GrammarMapLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
