import type { Metadata } from "next";
import LearnClient from "./LearnClient";

// One canonical for the path hub, whatever ?lang= a link carries (title and
// description stay in ./layout.tsx). The page itself is client-only.
export const metadata: Metadata = {
  alternates: { canonical: "/learn" },
};

export default function LearnPage() {
  return <LearnClient />;
}
