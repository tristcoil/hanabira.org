// Shared audio playback for the kana script pages.

let current: { audio: HTMLAudioElement; done: () => void } | null = null;

// One element per clip, kept for the page's lifetime: a repeat tap replays
// from memory instead of waiting on another network round trip.
const clips = new Map<string, HTMLAudioElement>();

function clip(src: string): HTMLAudioElement {
  let audio = clips.get(src);
  if (!audio) {
    audio = new Audio(src);
    audio.preload = "auto";
    clips.set(src, audio);
  }
  return audio;
}

/** Starts downloading a clip ahead of the tap (call on hover / focus). */
export function primeAudio(url: string | undefined): void {
  if (url && typeof window !== "undefined") clip(url);
}

/**
 * Play an audio URL, optionally falling back to a second URL (e.g. the d-api
 * vocabulary audio) if the primary file is missing. Only one clip plays at a
 * time. `onStateChange(true)` fires when playback starts, `(false)` when it
 * ends or fails.
 */
export function playAudio(
  url: string,
  fallbackUrl?: string,
  onStateChange?: (playing: boolean) => void
): void {
  if (current) {
    // the interrupted tile drops its "playing" ring (a paused clip never fires ended)
    current.audio.pause();
    current.done();
    current = null;
  }
  const done = () => onStateChange?.(false);
  const tryPlay = (src: string, fallback?: string) => {
    let audio = clip(src);
    if (audio.error) {
      clips.delete(src); // a failed load never retries on its own
      audio = clip(src);
    }
    current = { audio, done };
    audio.currentTime = 0;
    audio.onended = done;
    audio.onerror = () => {
      if (fallback) tryPlay(fallback);
      else done();
    };
    audio
      .play()
      .then(() => onStateChange?.(true))
      .catch(() => {
        if (fallback) tryPlay(fallback);
        else done();
      });
  };
  tryPlay(url, fallbackUrl);
}
