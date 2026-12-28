"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useParserStore } from "@/features/parser/store";
import { normalizeYouTubeUrl } from "@/lib/youtube-utils";
import { parseStudyLang } from "@/lib/studyLang";

/**
 * Hook that handles all URL query-parameter-driven initialization for the text-parser page.
 *
 * Responsibilities:
 *  - Reading search params (type, url, lang, source, t)
 *  - Setting up video mode from YouTube URLs
 *  - Setting initial video timestamp from ?t= param
 *  - Tracking video views for streak
 *  - Loading text content from the library (sessionStorage)
 *  - Triggering subtitle fetch when finalInputUrl changes
 *  - Populating inputText when subtitles arrive
 */
export function useParserUrlParams(setActiveTabIndex: (idx: number) => void) {
  const searchParams = useSearchParams();
  const type = searchParams.get("type");
  const url = searchParams.get("url");
  const langParam = searchParams.get("lang");
  const sourceParam = searchParams.get("source");
  const timeParam = searchParams.get("t");

  // Store actions
  const setViewMode = useParserStore((s) => s.setViewMode);
  const setInputUrl = useParserStore((s) => s.setYouTubeUrl);
  const setFinalInputUrl = useParserStore((s) => s.setFinalInputUrl);
  const setInitialVideoTime = useParserStore((s) => s.setInitialVideoTime);
  const setInputText = useParserStore((s) => s.setInputText);
  const setDraftInputText = useParserStore((s) => s.setDraftInputText);
  const setTargetLanguage = useParserStore((s) => s.setTargetLanguage);
  const fetchAndStoreSubtitles = useParserStore((s) => s.fetchAndStoreSubtitles);
  const resumeSubtitleJobs = useParserStore((s) => s.resumeSubtitleJobs);

  // Store state (read-only for effects)
  const finalInputUrl = useParserStore((s) => s.finalInputUrl);
  const storePlainSubs = useParserStore((s) => s.subtitlesPlainTextByLang);
  const targetLanguage = useParserStore((s) => s.targetLanguage);

  // Set initial video time from ?t= URL parameter
  useEffect(() => {
    if (timeParam) {
      const time = parseFloat(timeParam);
      if (!isNaN(time) && time >= 0) {
        setInitialVideoTime(time);
      }
    }
  }, [timeParam, setInitialVideoTime]);

  // Note: videosWatched_<date> streak tracking now lives in YouTubeComponent,
  // tied to actual playback start - counting it here on page load inflated the
  // streak on every reload (and double-counted in React StrictMode).

  // Handle YouTube URL setup + text/video mode switching
  useEffect(() => {
    if (type === "youtube") {
      if (url) {
        const normalizedUrl = normalizeYouTubeUrl(url as string);
        setInputUrl(normalizedUrl);
        setFinalInputUrl(normalizedUrl);
      }
      setActiveTabIndex(1);
      setViewMode("video");
      setInputText("");
      setDraftInputText("");
    } else {
      setViewMode("text");
      useParserStore.setState({
        subtitlesPlainTextByLang: { ja: "", en: "", },
        subtitlesTimedByLang: { ja: [], en: [], },
        currentJapaneseSubtitle: "",
        finalInputUrl: "",
      });
    }
  }, [type, url, setViewMode, setInputUrl, setFinalInputUrl, setInputText, setDraftInputText, setActiveTabIndex]);

  // Load text from library when source=library + handle lang param
  useEffect(() => {
    if (sourceParam === "library" && type === "custom_text") {
      try {
        const storedData = sessionStorage.getItem("readerText");
        if (storedData) {
          const parsed = JSON.parse(storedData);
          setTargetLanguage(parseStudyLang(parsed.lang) ?? "ja");
          if (parsed.text) {
            setInputText(parsed.text);
            setDraftInputText(parsed.text);
          }
          sessionStorage.removeItem("readerText");
        }
      } catch (error) {
        console.error("Error loading text from library:", error);
      }
    }
    // Accepts ja/jp (legacy spelling via parseStudyLang).
    const fromUrl = parseStudyLang(langParam);
    if (fromUrl) {
      setTargetLanguage(fromUrl);
    }
  }, [sourceParam, type, langParam, setTargetLanguage, setInputText, setDraftInputText]);

  // Trigger subtitle fetch when finalInputUrl changes - for authenticated users,
  // and, while the FREE_DEMO_VIDEOS switch is on, for anyone on the two demo
  // videos (backend allows those anonymously). With the switch off an
  // anonymous fetch would just 401, so don't make it.
  useEffect(() => {
    if (!finalInputUrl) return;
    // Errors are handled gracefully in the store - sets subtitleFetchError state
    fetchAndStoreSubtitles(finalInputUrl);
  }, [finalInputUrl, fetchAndStoreSubtitles]);

  // Resume any in-progress subtitle translation/segmentation jobs when page loads
  useEffect(() => {
    if (finalInputUrl) {
      resumeSubtitleJobs(finalInputUrl);
    }
  }, [finalInputUrl, resumeSubtitleJobs]);

  // Populate input text from fetched subtitles
  useEffect(() => {
    const primarySubs = storePlainSubs.ja;
    if (primarySubs) {
      setInputText(primarySubs);
      setDraftInputText(primarySubs);
    }
  }, [storePlainSubs.ja, targetLanguage, setInputText, setDraftInputText]);

  return { type };
}
