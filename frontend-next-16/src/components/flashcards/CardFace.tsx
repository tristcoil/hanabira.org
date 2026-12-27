"use client";

import React from "react";

interface CardFaceProps {
  children: React.ReactNode;
  /** Center content vertically (used for sparse prompt faces). */
  centered?: boolean;
  /** Small helper line at the bottom of the face (e.g. "Tap to reveal"). */
  hint?: string;
}

/**
 * Shared card-face surface so front/back of every deck look consistent.
 * `h-full` matters: inside FlipCard both faces occupy the same grid cell, so
 * filling it keeps the sparse face (e.g. a lone kanji) the same height as the
 * dense one instead of floating above empty space.
 */
export default function CardFace({ children, centered = false, hint }: CardFaceProps) {
  return (
    <div
      className={`flex h-full min-h-[18rem] w-full flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow dark:border-[#4c566a] dark:bg-[#3b4252] dark:shadow-lg sm:min-h-[22rem] sm:p-8 ${
        centered ? "items-center" : ""
      }`}
    >
      {centered && <div className="mt-auto" aria-hidden />}
      {children}
      {hint ? (
        <div className="mt-auto pt-2 text-center text-xs text-gray-400 dark:text-[#81a1c1]">
          {hint}
        </div>
      ) : (
        centered && <div className="mt-auto" aria-hidden />
      )}
    </div>
  );
}
