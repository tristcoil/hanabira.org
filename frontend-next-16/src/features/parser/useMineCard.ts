"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParserStore } from "@/features/parser/store";
import { makeAuthedRequest } from "@/features/parser/auth";
import * as parserCfg from "@/features/parser/config";
import { lookupVocabulary } from "@/features/parser/vocabLookup";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { extractYouTubeVideoId } from "@/lib/youtube-utils";
import { useToast } from "@/components/ui/ToastProvider";
import type { StudyLang } from "@/lib/studyLang";
import { miningContext } from "./miningContext";

/**
 * Everything needed to mine the word in the word card - shared by the Mine
 * tab (MineForm) and the one-tap Save on the Dict tab, so both save the same
 * card: YouTube words land in the YouTube deck with the thumbnail, a link to
 * the moment and the line's own timing (from the tapped line, not re-guessed
 * from the current subtitle).
 */
export function useMineCard(lang: StudyLang) {
  const { showToast } = useToast();
  const userId = useParserStore((s) => s.userId);
  const jaDetails = useParserStore((s) => s.clickedWordDetails);
  const jaSentence = useParserStore((s) => s.clickedWordSentence);
  const clickedLine = useParserStore((s) => s.clickedLine);
  const selectionFromTap = useParserStore((s) => s.selectionFromTap);
  const finalUrl = useParserStore((s) => s.finalInputUrl);
  const inputUrl = useParserStore((s) => s.inputUrl);
  const bumpSessionMined = useParserStore((s) => s.bumpSessionMined);
  const word = (jaDetails?.original) || "";
  const dictForm = (jaDetails?.dictionary) || word;
  const reading = jaDetails?.furigana && jaDetails.furigana !== "*" ? jaDetails.furigana : "";
  const sentenceText = useMemo(() => {
    if (!Array.isArray(jaSentence)) return "";
    return (jaSentence as { original?: string }[]).map((w) => w?.original ?? "").join("");
  }, [jaSentence]);

  // The tapped line (any engine) carries the cue timing + aligned English;
  // it applies when the word's sentence is part of it (Quick splits a cue
  // into MeCab sentences, the other engines hand over the whole cue). A video
  // card then keeps the whole cue, so every engine saves the same sentence; a
  // text host's line is a paragraph (or the whole paste), so its card keeps
  // the word's own sentence. Curated story lines explicitly keep the whole
  // line so the saved text matches their supplied translation and audio.
  const { line, cardSentence } = miningContext(sentenceText, clickedLine, selectionFromTap);
  const fromVideo = line?.source === "video";
  const videoUrl = fromVideo ? finalUrl || inputUrl || "" : "";
  const videoId = videoUrl ? extractYouTubeVideoId(videoUrl) : null;
  const startTime = fromVideo && line?.offset !== undefined ? line.offset : null;
  const endTime = fromVideo && line?.offset !== undefined && line?.duration !== undefined
    ? parseFloat((line.offset + line.duration).toFixed(2))
    : null;
  const momentUrl = videoId && startTime !== null ? `https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(startTime)}s` : "";

  // Meanings from JMdict (shared, deduplicated lookup).
  const [meanings, setMeanings] = useState<string[]>([]);
  const [dictOriginal, setDictOriginal] = useState("");
  const [dictKana, setDictKana] = useState("");
  const [meaningsLoading, setMeaningsLoading] = useState(false);
  useEffect(() => {
    setMeanings([]);
    setDictOriginal("");
    setDictKana("");
    setMeaningsLoading(false);
    if (!word) return;
    let cancelled = false;
    setMeaningsLoading(true);
    lookupVocabulary(dictForm, reading || undefined)
      .then((r) => {
        if (cancelled || !r.ok) return;
        setMeanings(r.data?.englishTranslations ?? []);
        setDictOriginal(r.data?.original ?? "");
        setDictKana(r.data?.hiragana ?? "");
      })
      .catch(() => { /* no entry - the card still saves the sentence */ })
      .finally(() => { if (!cancelled) setMeaningsLoading(false); });
    return () => { cancelled = true; };
  }, [word, dictForm, reading]);

  const [saving, setSaving] = useState(false);

  const save = useCallback(async ({ translation, notes, onUndo }: { translation: string; notes: string; onUndo?: () => void }): Promise<boolean> => {
    if (!userId || !word || saving) return false;
    setSaving(true);
    const sTag = fromVideo ? "youtube" : line?.deck ?? ("verbs-1");
    // A Save tapped before the dictionary answered must not store a card with
    // no meaning - wait for the (shared, cached) lookup instead.
    let english = meanings;
    let original = dictOriginal;
    let kana = dictKana;
    if (english.length === 0) {
      const r = await lookupVocabulary(dictForm, reading || undefined).catch(() => null);
      if (r?.ok) {
        english = r.data?.englishTranslations ?? [];
        original = r.data?.original ?? "";
        kana = r.data?.hiragana ?? "";
      }
    }
    const cardLang = "jp";
    const payload = {
      difficulty: "unknown",
      p_tag: "sentence_mining",
      // YouTube cards join the flashcards page's YouTube deck (same bucket as
      // the Chrome extension). Text hosts keep their existing buckets.
      s_tag: sTag,
      lang: cardLang,
      sentences: cardSentence
        ? [{
            key: `${word}_`,
            sentence_audio: fromVideo ? momentUrl : line?.audioUrl ?? "",
            sentence_english: translation.trim(),
            sentence_original: cardSentence,
            sentence_picture: videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : "",
            sentence_romaji: "",
            sentence_simplified: "",
            videoUrl,
            startTime,
            endTime,
            ...(line?.sourceUrl ? { source_url: line.sourceUrl, source_title: line.sourceTitle ?? "" } : {}),
          }]
        : [],
      userId,
      vocabulary_audio: `/audio/jitendex_audio/v_${word}.mp3`,
      vocabulary_english: english.join(", "),
      vocabulary_original: original || dictForm,
      vocabulary_simplified: kana,
      word_type: "",
      notes,
    };
    try {
      const res = await makeAuthedRequest<{ id?: string; updated?: boolean }>("POST", parserCfg.storeVocabUrl, payload);
      // Mined words join the learning tier - drop the familiarity caches
      notifyWordStatusWritten();
      if (res?.updated) {
        // The word already had a card: the backend appended this sentence to
        // it. No Undo - deleting would remove the learner's older card too.
        showToast({ type: "success", message: `${word} is already in your deck`, description: "Added this sentence to that card.", duration: 7000 });
      } else {
        bumpSessionMined(1);
        const createdId = res?.id;
        showToast({
          type: "success",
          message: `Saved ${word}`,
          description: fromVideo ? "Added to your YouTube deck in Flashcards." : "Added to your flashcards.",
          duration: 7000,
          ...(createdId
            ? {
                actionLabel: "Undo",
                onAction: () => {
                  makeAuthedRequest("DELETE", "/f-api/v1/text-parser-words", {
                    id: createdId, userId, collectionName: "vocabulary", p_tag: "sentence_mining", s_tag: sTag,
                  })
                    .then(() => {
                      bumpSessionMined(-1);
                      notifyWordStatusWritten();
                      onUndo?.();
                      showToast({ type: "info", message: `Removed ${word}`, duration: 4000 });
                    })
                    .catch(() => showToast({ type: "error", message: "Couldn't undo", description: "Remove it from My Vocabulary instead.", duration: 8000 }));
                },
              }
            : {}),
        });
      }
      return true;
    } catch (err: any) {
      showToast({
        type: "error",
        message: "Couldn't save the card",
        description: err?.response?.data?.error || err?.message || "Please try again.",
        duration: 10000,
      });
      return false;
    } finally {
      setSaving(false);
    }
  }, [userId, word, saving, fromVideo, line, cardSentence, momentUrl, videoId, reading, videoUrl, startTime, endTime, meanings, dictOriginal, dictForm, dictKana, showToast, bumpSessionMined]);

  return {
    word, dictForm, reading, cardSentence, line, fromVideo, videoId, startTime, momentUrl,
    meanings, meaningsLoading, defaultTranslation: line?.en ?? "", save, saving,
  };
}
