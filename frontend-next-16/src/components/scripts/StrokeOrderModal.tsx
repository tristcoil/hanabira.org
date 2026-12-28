"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { XMarkIcon, ArrowPathIcon, PencilSquareIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { playAudio } from "./audio";

interface StrokeOrderModalProps {
  char: string | null;
  romaji?: string;
  mnemonic?: string;
  /** The character's clip: played once on open, replayed by the speaker button. */
  audioUrl?: string;
  /** Stroke paths in the 109×109 box, when the caller has them; otherwise fetched from KanjiVG. */
  strokes?: string[];
  /** The writing page, opened on this character ("Write it yourself"). */
  practiceHref: string;
  onClose: () => void;
}

/**
 * Looping stroke-order animation for a kana character. Kana come from the
 * same KanjiVG data (via /d-api/v1/kvg/) as the drawing page - KanjiVG uses a
 * 109×109 viewBox and includes all kana. "Write it yourself" opens the writing page on
 * this exact character.
 */
const StrokeOrderModal: React.FC<StrokeOrderModalProps> = ({
  char,
  romaji,
  mnemonic,
  audioUrl,
  strokes,
  practiceHref,
  onClose,
}) => {
  const [playing, setPlaying] = useState(false);

  const [paths, setPaths] = useState<string[] | null>(null);
  const [error, setError] = useState(false);
  const [step, setStep] = useState(1); // number of strokes visible
  const [starts, setStarts] = useState<{ x: number; y: number }[]>([]);
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);

  useEffect(() => {
    if (!char) return;
    setPaths(null);
    setError(false);
    setStep(1);
    setStarts([]);
    if (strokes) {
      setPaths(strokes);
      return;
    }
    fetch(`/d-api/v1/kvg/${encodeURIComponent(char)}`)
      .then((res) => {
        if (!res.ok) throw new Error("not found");
        return res.text();
      })
      .then((svgText) => {
        const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
        let els = Array.from(doc.querySelectorAll('g[id^="kvg:StrokePaths_"] path'));
        if (els.length === 0) els = Array.from(doc.querySelectorAll("svg path"));
        const ds = els.map((p) => p.getAttribute("d") || "").filter(Boolean);
        if (ds.length === 0) throw new Error("no strokes");
        setPaths(ds);
      })
      .catch(() => setError(true));
  }, [char, strokes]);

  // Opening the modal is a tap, so the sound comes with the strokes.
  useEffect(() => {
    if (char && audioUrl) playAudio(audioUrl, undefined, setPlaying);
  }, [char, audioUrl]);

  // Measure stroke start points for the numbered markers.
  useEffect(() => {
    if (!paths) return;
    const pts = pathRefs.current
      .slice(0, paths.length)
      .map((p) => {
        try {
          const pt = p?.getPointAtLength(0);
          return pt ? { x: pt.x, y: pt.y } : { x: 0, y: 0 };
        } catch {
          return { x: 0, y: 0 };
        }
      });
    setStarts(pts);
  }, [paths]);

  // Advance the animation loop.
  useEffect(() => {
    if (!paths) return;
    const timer = setTimeout(
      () => setStep((s) => (s >= paths.length ? 1 : s + 1)),
      step >= paths.length ? 1600 : 800
    );
    return () => clearTimeout(timer);
  }, [step, paths]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!char) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity"
        aria-hidden="true"
        onClick={onClose}
      />
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative bg-white dark:bg-[#3b4252] shadow-xl dark:shadow-lg rounded-lg overflow-hidden w-full sm:max-w-sm">
          <div className="px-4 py-4 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
            <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
              Stroke order - {char}
              {romaji && <span className="ml-2 text-sm text-indigo-600 dark:text-[#88c0d0]">[{romaji}]</span>}
            </h3>
            <div className="flex items-center gap-3">
              {audioUrl && (
                <button
                  onClick={() => playAudio(audioUrl, undefined, setPlaying)}
                  aria-label={`Play ${char}`}
                  className={`transition-colors ${
                    playing
                      ? "text-indigo-600 dark:text-[#88c0d0]"
                      : "text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                  }`}
                >
                  <SpeakerWaveIcon className="w-5 h-5" />
                </button>
              )}
              <button
                onClick={onClose}
                aria-label="Close"
                className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="px-4 py-5 sm:p-6 flex flex-col items-center">
            {error ? (
              <p className="text-gray-500 dark:text-[#81a1c1] italic text-sm py-10">
                Stroke data unavailable right now.
              </p>
            ) : !paths ? (
              <p className="text-sm text-blue-500 dark:text-[#88c0d0] py-10">Loading strokes…</p>
            ) : (
              <>
                <style>{`@keyframes kvgdash { to { stroke-dashoffset: 0; } }`}</style>
                <div className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-3">
                  <svg viewBox="0 0 109 109" className="w-52 h-52">
                    {/* guide grid */}
                    <line x1="54.5" y1="0" x2="54.5" y2="109" className="stroke-gray-200 dark:stroke-[#4c566a]" strokeWidth="0.5" strokeDasharray="3 3" />
                    <line x1="0" y1="54.5" x2="109" y2="54.5" className="stroke-gray-200 dark:stroke-[#4c566a]" strokeWidth="0.5" strokeDasharray="3 3" />
                    {/* ghost strokes */}
                    {paths.map((d, i) => (
                      <path
                        key={`ghost-${i}`}
                        ref={(el) => {
                          pathRefs.current[i] = el;
                        }}
                        d={d}
                        fill="none"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="stroke-gray-300 dark:stroke-[#4c566a]"
                      />
                    ))}
                    {/* drawn strokes */}
                    {paths.slice(0, step).map((d, i) => {
                      const isCurrent = i === step - 1;
                      return (
                        <path
                          key={isCurrent ? `anim-${i}-${step}` : `done-${i}`}
                          d={d}
                          fill="none"
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          pathLength={1}
                          className={isCurrent ? "stroke-indigo-600 dark:stroke-[#88c0d0]" : "stroke-gray-900 dark:stroke-[#eceff4]"}
                          style={
                            isCurrent
                              ? { strokeDasharray: 1, strokeDashoffset: 1, animation: "kvgdash 0.6s ease forwards" }
                              : undefined
                          }
                        />
                      );
                    })}
                    {/* stroke-number markers */}
                    {starts.map((pt, i) => (
                      <g key={`num-${i}`} className={i < step ? "opacity-100" : "opacity-40"}>
                        <circle cx={pt.x} cy={pt.y} r="4" className={i === step - 1 ? "fill-indigo-600 dark:fill-[#88c0d0]" : "fill-gray-400 dark:fill-[#81a1c1]"} />
                        <text x={pt.x} y={pt.y + 2.2} textAnchor="middle" fontSize="6" className="fill-white dark:fill-[#2e3440] font-bold">
                          {i + 1}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              </>
            )}
            <div className="mt-3 flex items-center gap-3">
              {paths && !error && (
                <button
                  onClick={() => setStep(1)}
                  className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                >
                  <ArrowPathIcon className="w-4 h-4 mr-1.5" />
                  Replay
                </button>
              )}
              <Link
                href={practiceHref}
                className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
              >
                <PencilSquareIcon className="w-4 h-4 mr-1.5" />
                Write it yourself
              </Link>
            </div>
            {mnemonic && (
              <p className="mt-4 text-sm text-gray-600 dark:text-[#d8dee9] text-center">{mnemonic}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StrokeOrderModal;
