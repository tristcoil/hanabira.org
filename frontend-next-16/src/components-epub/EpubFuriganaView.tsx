"use client";

import { useEffect, useState } from "react";
import DOMPurify from "dompurify";
import { fetchFurigana } from "@/features/epub/furigana";

interface Props {
  text: string;
  vertical: boolean;
  showFurigana: boolean;
}

export default function EpubFuriganaView({ text, vertical, showFurigana }: Props) {
  const [html, setHtml] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchFurigana(text)
      .then((h) => {
        if (cancelled) return;
        setHtml(
          DOMPurify.sanitize(h, { ADD_TAGS: ["ruby", "rt", "rp"] })
        );
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [text]);

  if (loading) {
    return <p className="text-sm text-gray-500 dark:text-[#81a1c1]">Adding furigana…</p>;
  }

  return (
    <div
      className={`epub-furigana ${vertical ? "vertical" : ""} ${showFurigana ? "" : "hide-rt"}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
