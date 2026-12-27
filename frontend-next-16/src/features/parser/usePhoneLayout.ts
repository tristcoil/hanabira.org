"use client";

import { useEffect, useState } from "react";

export type PhoneLayout = {
  /** Phone UI: portrait below md, or a phone held sideways. */
  isPhone: boolean;
  /** A phone held sideways - short and wide, but narrower than a laptop. */
  isPhoneLandscape: boolean;
  /** Tablet portrait width (not a phone, under 1024px): the desktop layout,
      but a 480px word side panel would cover the whole video there. */
  isTablet: boolean;
};

// A landscape phone is 640-932px wide, which is past the md breakpoint, so a
// width check alone handed it the desktop layout (video taller than the
// screen, subtitles below the fold). Height is what tells it apart.
function measure(): PhoneLayout {
  if (typeof window === "undefined") return { isPhone: false, isPhoneLandscape: false, isTablet: false };
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isPhoneLandscape = w > h && h <= 500 && w < 1024;
  const isPhone = w < 768 || isPhoneLandscape;
  return { isPhone, isPhoneLandscape, isTablet: !isPhone && w < 1024 };
}

/**
 * JS-gated phone detection for the immersion page. JS (not CSS) so the phone
 * and desktop subtitle views never mount at the same time and double-fetch
 * segmentation or furigana.
 */
export function usePhoneLayout(): PhoneLayout {
  const [layout, setLayout] = useState<PhoneLayout>(measure);
  useEffect(() => {
    const update = () =>
      setLayout((prev) => {
        const next = measure();
        return prev.isPhone === next.isPhone && prev.isPhoneLandscape === next.isPhoneLandscape && prev.isTablet === next.isTablet ? prev : next;
      });
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return layout;
}
