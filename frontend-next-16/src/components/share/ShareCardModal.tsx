"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  CheckIcon,
  ClipboardDocumentIcon,
  LinkIcon,
  ShareIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  ShareCard,
  SITE_URL,
  shareCardImagePath,
  shareCardPagePath,
  shareCardText,
  shareCardTitle,
} from "@/data/shareCards";

// Share modal: previews the server-rendered PNG (/api/share-card) and offers
// download / copy-image / copy-link / native share / X / Reddit. Image-first
// on purpose - in learner communities (Discord, Reddit, forums) progress is
// shared as image posts, so the PNG is the primary artifact and intent links
// are secondary. Links point at the public /share landing page, which unfurls
// the same image.

const CARD_LABEL: Record<ShareCard["type"], string> = {
  progress: "Profile",
  streak: "Streak",
  quiz: "Quiz result",
  achievement: "Achievement",
  vocab_milestone: "Vocab milestone",
  comprehension: "Gap closed",
  level_up: "Level",
  stage_complete: "Certificate",
};

interface Props {
  /** One or more card styles; with several, the user picks via chips. */
  cards: ShareCard[];
  onClose: () => void;
}

export default function ShareCardModal({ cards, onClose }: Props) {
  const [active, setActive] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Escape closes - parity with the other modals wherever this mounts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const card = cards[active];
  const imagePath = shareCardImagePath(card);
  const pageUrl = `${SITE_URL}${shareCardPagePath(card)}`;
  const text = shareCardText(card);

  // navigator features - read once on mount (modal only renders client-side).
  const canNativeShare = useMemo(
    () => typeof navigator !== "undefined" && !!navigator.share,
    []
  );
  const canCopyImage = useMemo(
    () =>
      typeof ClipboardItem !== "undefined" &&
      typeof navigator !== "undefined" &&
      !!navigator.clipboard?.write,
    []
  );

  useEffect(() => {
    setImgLoaded(false);
  }, [imagePath]);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 2000);
    return () => clearTimeout(t);
  }, [feedback]);

  const fetchPng = async (): Promise<Blob> => {
    const res = await fetch(imagePath);
    if (!res.ok) throw new Error("card fetch failed");
    return res.blob();
  };

  const handleDownload = async () => {
    try {
      const blob = await fetchPng();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `hanabira-${card.type}.png`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback("download");
    } catch {
      setFeedback("error");
    }
  };

  const handleCopyImage = async () => {
    try {
      const blob = await fetchPng();
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
      setFeedback("image");
    } catch {
      setFeedback("error");
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${text}\n${pageUrl}`);
      setFeedback("link");
    } catch {
      setFeedback("error");
    }
  };

  const handleNativeShare = async () => {
    try {
      const blob = await fetchPng();
      const file = new File([blob], `hanabira-${card.type}.png`, {
        type: "image/png",
      });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text}\n${pageUrl}` });
      } else {
        await navigator.share({ text, url: pageUrl });
      }
    } catch {
      // User cancelled the share sheet - not an error.
    }
  };

  const xHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    text
  )}&url=${encodeURIComponent(pageUrl)}`;
  const redditHref = `https://www.reddit.com/submit?url=${encodeURIComponent(
    pageUrl
  )}&title=${encodeURIComponent(shareCardTitle(card))}`;

  const secondaryBtn =
    "flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors";

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Share your progress"
    >
      <div className="flex items-center justify-center min-h-screen p-4">
        <div
          className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />

        <div className="relative bg-white dark:bg-[#3b4252] rounded-lg shadow-xl dark:shadow-lg w-full max-w-lg overflow-hidden dark:border dark:border-[#4c566a]">
          {/* Header */}
          <div className="px-4 py-4 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
            <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
              <ShareIcon className="w-5 h-5 mr-2" />
              Share your progress
            </h3>
            <button
              onClick={onClose}
              aria-label="Close"
              className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>

          <div className="px-4 py-4 sm:px-6 space-y-4">
            {/* Card style picker */}
            {cards.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {cards.map((c, i) => (
                  <button
                    key={c.type}
                    onClick={() => setActive(i)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      i === active
                        ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                        : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                    }`}
                  >
                    {CARD_LABEL[c.type]}
                  </button>
                ))}
              </div>
            )}

            {/* Preview */}
            <div className="relative w-full aspect-[1200/630] rounded-lg overflow-hidden bg-gray-100 dark:bg-[#2e3440]">
              {!imgLoaded && (
                <div className="absolute inset-0 animate-pulse bg-gray-200 dark:bg-[#434c5e]" />
              )}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imagePath}
                alt={shareCardTitle(card)}
                className="w-full h-full object-cover"
                onLoad={() => setImgLoaded(true)}
              />
            </div>

            {/* Actions */}
            <button
              onClick={handleDownload}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            >
              {feedback === "download" ? (
                <CheckIcon className="w-4 h-4" />
              ) : (
                <ArrowDownTrayIcon className="w-4 h-4" />
              )}
              {feedback === "download" ? "Saved!" : "Download image"}
            </button>

            <div className="flex gap-2">
              {canCopyImage && (
                <button onClick={handleCopyImage} className={secondaryBtn}>
                  {feedback === "image" ? (
                    <CheckIcon className="w-4 h-4" />
                  ) : (
                    <ClipboardDocumentIcon className="w-4 h-4" />
                  )}
                  {feedback === "image" ? "Copied!" : "Copy image"}
                </button>
              )}
              <button onClick={handleCopyLink} className={secondaryBtn}>
                {feedback === "link" ? (
                  <CheckIcon className="w-4 h-4" />
                ) : (
                  <LinkIcon className="w-4 h-4" />
                )}
                {feedback === "link" ? "Copied!" : "Copy link"}
              </button>
              {canNativeShare && (
                <button onClick={handleNativeShare} className={secondaryBtn}>
                  <ShareIcon className="w-4 h-4" />
                  Share…
                </button>
              )}
            </div>

            {feedback === "error" && (
              <p className="text-xs text-red-600 dark:text-[#bf616a]">
                That didn&apos;t work - try downloading the image instead.
              </p>
            )}

            <div className="flex items-center justify-between pt-1">
              <div className="flex gap-4">
                <a
                  href={xHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                >
                  Post to X <ArrowTopRightOnSquareIcon className="w-3 h-3" />
                </a>
                <a
                  href={redditHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                >
                  Post to Reddit{" "}
                  <ArrowTopRightOnSquareIcon className="w-3 h-3" />
                </a>
              </div>
              <span className="text-xs text-gray-400 dark:text-[#81a1c1]">
                Link unfurls into this card
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
