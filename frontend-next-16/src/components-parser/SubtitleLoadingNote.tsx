
/**
 * "Subtitles are on their way": two quiet bars and what to expect. New videos
 * are downloaded and processed server-side, which can take ~15 s - without
 * the note learners assume subtitles are broken and leave (top piece of user
 * feedback). Shared by the player's caption area and the page's loading
 * skeleton, so one replaces the other without a pixel moving.
 */
export default function SubtitleLoadingNote() {
  return (
    <div className="py-2" role="status" aria-live="polite">
      <div className="mx-auto max-w-md space-y-1.5 animate-pulse" aria-hidden="true">
        <div className="h-3 rounded bg-gray-200 dark:bg-nord3" />
        <div className="h-3 w-2/3 mx-auto rounded bg-gray-200 dark:bg-nord3" />
      </div>
      <p className="mt-2 text-center text-sm italic text-gray-400 dark:text-nord4/60">
        Fetching subtitles… new videos can take up to ~15 s to process
      </p>
    </div>
  );
}
