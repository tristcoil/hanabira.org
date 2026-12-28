// Hearing the manga.
//
// A bubble is read with the browser's own Japanese voice (the same route the
// webtoon and EPUB readers take - no paid TTS, no server). A single word plays
// the site's vocabulary audio first, which is better than any browser voice,
// and falls back to the browser voice when there is no clip for it.

let voiceCache: SpeechSynthesisVoice | null = null;

export function canSpeak(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance !== "undefined"
  );
}

function japaneseVoice(): SpeechSynthesisVoice | null {
  if (voiceCache) return voiceCache;
  const voices = window.speechSynthesis.getVoices();
  voiceCache =
    voices.find((v) => /^ja[-_]JP$/i.test(v.lang) && /google|kyoko|otoya|nanami|haruka|ayumi|ichiro/i.test(v.name)) ??
    voices.find((v) => v.lang?.toLowerCase().startsWith("ja")) ??
    null;
  return voiceCache;
}

/**
 * What a voice would read badly: runs of dots and dashes become a pause, the
 * wave dash that stretches a vowel becomes ー, and quote brackets go.
 */
export function speakableText(text: string): string {
  return text
    .replace(/[…‥]+|\u2014+|―+/g, "、")
    .replace(/[〜～]/g, "ー")
    .replace(/[「」『』（）()]/g, "")
    .replace(/、+/g, "、")
    .replace(/^、|、$/g, "")
    .trim();
}

/** Read a line aloud. Returns false when this browser cannot speak. */
export function speakJapanese(text: string, rate = 0.95): boolean {
  if (!canSpeak()) return false;
  const line = speakableText(text);
  if (!line) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(line);
  utterance.lang = "ja-JP";
  utterance.rate = rate;
  const voice = japaneseVoice();
  if (voice) utterance.voice = voice;
  synth.speak(utterance);
  return true;
}


/** The site's clip for a word, or the browser voice when there is none. */
export function playWord(word: string): void {
  try {
    const audio = new Audio(`/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`);
    audio.play().catch(() => {
      speakJapanese(word);
    });
  } catch {
    speakJapanese(word);
  }
}
