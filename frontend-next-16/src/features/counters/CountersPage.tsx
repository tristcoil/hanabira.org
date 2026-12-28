// Server shell shared by /japanese/counters and /japanese/counters/[counter],
// inside the Pattern Wheels frame (its seal rail is the way back and across).

import BreadcrumbJsonLd from "@/components/BreadcrumbJsonLd";
import WheelsShell from "@/features/wheels/WheelsShell";
import { ALL_COUNTERS, type Counter } from "./counters";
import CountersExplorer from "./CountersExplorer";

export default function CountersPage({ counter, isIndex }: { counter: Counter; isIndex: boolean }) {
  const crumbs = [
    { name: "Home", href: "/" },
    { name: "Counters", href: "/japanese/counters" },
    ...(isIndex ? [] : [{ name: counter.id === "youbi" ? "曜日" : counter.glyph, href: `/japanese/counters/${counter.id}` }]),
  ];
  return (
    <WheelsShell active="counting">
      <BreadcrumbJsonLd crumbs={crumbs} />
      <div>
        <header className="mb-3">
          <h1 className="text-3xl font-normal tracking-tight font-serif text-gray-900 dark:text-[#eceff4]">
            {isIndex ? (
              <>
                Counting in Japanese{" "}
                <span lang="ja" className="text-base font-normal text-gray-400 dark:text-[#81a1c1]">
                  数え方
                </span>
              </>
            ) : counter.id === "youbi" ? (
              <>
                Days of the week <span lang="ja" className="font-normal">曜日</span>
              </>
            ) : (
              <>
                Counting with <span lang="ja" className="font-normal">{counter.glyph}</span>{" "}
                <span lang="ja" className="font-normal text-indigo-600 dark:text-[#88c0d0]">
                  {counter.kana}
                </span>
              </>
            )}
          </h1>
          {!isIndex && (
            <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">{`${counter.gloss[0].toUpperCase()}${counter.gloss.slice(1)}: ${counter.examples}.`}</p>
          )}
          <p className="mt-2 max-w-3xl text-sm text-gray-700 dark:text-[#d8dee9] rounded-md bg-blue-50 dark:bg-[#5e81ac]/30 px-3 py-2">
            What to notice: every number keeps its place on the wheel, so the same slices change on every counter - 1, 6, 8 and 10 shrink to a
            small っ, 3 often voices (さんぼん), and 4, 7, 9 have special readings with time words (よじ, しちじ, くじ). Switch counters and watch
            which slices light up.
          </p>
        </header>

        <CountersExplorer key={counter.id} counters={ALL_COUNTERS} id={counter.id} />

        <p className="mt-6 text-xs text-gray-500 dark:text-[#81a1c1]">
          Readings follow standard modern Japanese; common alternatives are listed under &ldquo;also heard&rdquo;. Audio is AI-generated.
        </p>
      </div>
    </WheelsShell>
  );
}
