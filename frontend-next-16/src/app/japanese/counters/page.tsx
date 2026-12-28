import type { Metadata } from "next";
import CountersPage from "@/features/counters/CountersPage";
import { DEFAULT_COUNTER, getCounter } from "@/features/counters/counters";

const title = "Japanese Counters: いっぽん, にほん, さんぼん - Sound Changes, Time and Dates";
const description =
  "Count in Japanese on a turning wheel: why 本 becomes いっぽん and さんぼん, 時 becomes よじ and くじ, and dates run ついたち, ふつか, みっか. 18 counters with audio.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/japanese/counters" },
  openGraph: { title, description, type: "website", siteName: "Hanabira" },
};

export default function CountersIndex() {
  return <CountersPage counter={getCounter(DEFAULT_COUNTER)!} isIndex />;
}
