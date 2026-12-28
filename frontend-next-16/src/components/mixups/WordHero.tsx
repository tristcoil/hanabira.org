// Hero for the word families (音 訓 読): the words side by side with their
// Kanjium pitch drawn on the reading, and one honest chip about whether the
// ear can tell them apart. No hooks - renders on the server group page and
// inside the client hub alike.

import PitchAccent, { pitchFromAccentString } from "@/components/PitchAccent";
import type { MixupGroup } from "@/data/mixups/types";
import { GENERATED, pitchOf } from "@/features/mixups/data";
import { mincho } from "./fonts";

function Reading({ text, reading, raw }: { text: string; reading: string; raw?: string }) {
  const pitch = raw ? pitchFromAccentString(reading, raw) : null;
  return (
    <span className="text-sm sm:text-base text-gray-600 dark:text-[#d8dee9]" lang="ja" title={pitch ? undefined : `${text}: ${reading}`}>
      {pitch ? (
        <PitchAccent pitch={pitch} showNumber={false} lineClass="border-indigo-400 dark:border-[#88c0d0]" />
      ) : (
        reading
      )}
    </span>
  );
}

export default function WordHero({ group, size = "lg" }: { group: MixupGroup; size?: "lg" | "md" }) {
  const big = size === "lg" ? "text-5xl sm:text-6xl" : "text-4xl sm:text-5xl";

  if (group.family === "dokei") {
    // One spelling: show it once, the readings underneath.
    return (
      <div className="flex flex-col items-center">
        <span className={`${big} font-bold text-gray-900 dark:text-[#eceff4] ${mincho.className}`} lang="ja">
          {group.members[0].text}
        </span>
        <div className="mt-4 flex flex-wrap justify-center gap-x-8 gap-y-3">
          {group.members.map((m) => (
            <div key={m.reading} className="flex flex-col items-center">
              <Reading text={m.text} reading={m.reading ?? ""} raw={pitchOf(m)} />
              <span className="mt-0.5 text-xs sm:text-sm text-gray-500 dark:text-[#81a1c1]">{m.meaning}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const separates = GENERATED.pitchDisambiguates[group.slug];
  const chip =
    group.family === "minimal"
      ? { text: "One sound apart - listen for it", tone: "info" }
      : group.family === "tadoushi"
        ? { text: "が or を decides", tone: "info" }
        : separates
          ? { text: "Pitch tells them apart", tone: "yes" }
          : { text: "Same sound - context decides", tone: "no" };
  return (
    <div className="flex flex-col items-center">
      <div className="flex flex-wrap items-end justify-center gap-x-8 gap-y-4">
        {group.members.map((m) => (
          <div key={m.text} className="flex flex-col items-center">
            <span className={`${big} font-bold text-gray-900 dark:text-[#eceff4] ${mincho.className}`} lang="ja">
              {m.text}
            </span>
            <span className="mt-2">
              <Reading text={m.text} reading={m.reading ?? ""} raw={pitchOf(m)} />
            </span>
            <span className="mt-0.5 text-xs sm:text-sm text-gray-500 dark:text-[#81a1c1]">{m.meaning}</span>
          </div>
        ))}
      </div>
      <span
        className={`mt-4 inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${
          chip.tone === "yes"
            ? "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
            : chip.tone === "info"
              ? "bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]"
              : "bg-gray-100 dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9]"
        }`}
        title={group.family === "homophone" || group.family === "dojikun" ? "Tokyo pitch accent from Kanjium" : undefined}
      >
        {chip.text}
      </span>
    </div>
  );
}
