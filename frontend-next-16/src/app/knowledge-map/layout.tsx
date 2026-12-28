import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Knowledge Map: Your Vocabulary Graph",
  description:
    "Visualize your Japanese vocabulary as an interactive knowledge graph. See word connections, track JLPT coverage, and discover how your vocabulary links together.",
  keywords: [
    "Japanese knowledge map",
    "vocabulary graph",
    "Japanese word connections",
    "JLPT vocabulary tracking",
    "Japanese learning visualization",
  ],
  openGraph: {
    title: "Knowledge Map | Hanabira",
    description:
      "Explore your Japanese vocabulary as an interactive knowledge graph.",
    type: "website",
    siteName: "Hanabira",
  },
  alternates: {
    canonical: "/knowledge-map",
  },
};

export default function KnowledgeMapLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
