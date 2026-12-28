"use client";

import Image, { type StaticImageData } from "next/image";
import { useRouter } from "next/navigation";

/**
 * Right-side hero visual: a real screenshot of the immersion player that
 * deep-links into the Japanese demo. Previews the aha moment and
 * doubles as a CTA.
 */
export default function HeroImageLink({ src }: { src: StaticImageData }) {
  const router = useRouter();

  const openDemo = () => {
    const params = new URLSearchParams({
      type: "youtube",
      url: "https://www.youtube.com/watch?v=J7BXhKSqH6o",
      lang: "ja",
    });
    router.push(`/text-parser?${params.toString()}`);
  };

  return (
    <button
      type="button"
      onClick={openDemo}
      className="relative block w-full text-left group cursor-pointer"
      aria-label="See the Japanese immersion player"
    >
      <Image
        alt="Hanabira immersion player - YouTube video with interactive dual-language transcript"
        className="transform transition duration-300 ease-in-out group-hover:scale-[1.02] w-full rounded-md shadow-xl ring-1 ring-black ring-opacity-5"
        src={src}
        // LCP element (above-the-fold hero visual): preload + eager-load it.
        priority
      />
      {/* Play overlay */}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex items-center justify-center w-16 h-16 rounded-full bg-black/45 group-hover:bg-black/60 transition-colors shadow-lg">
          <svg className="w-8 h-8 text-white translate-x-0.5" fill="currentColor" viewBox="0 0 24 24">
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
      </span>
    </button>
  );
}
