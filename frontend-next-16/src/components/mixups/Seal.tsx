"use client";

// A vermilion 済 ("done") seal - the mark a told-apart group earns, like the
// stamps collected in a 御朱印帳. Small and slightly askew, as a real stamp is.
// `stamp` (a delay in ms) presses it down once: it drops from above, lands a
// touch too far and settles, with a soft thud on impact. Reduced motion just
// shows it.

import { useEffect, useRef } from "react";
import { sfx } from "@/components/quiz/sfx";
import { mincho } from "./fonts";

interface Props {
  size?: "sm" | "md" | "lg";
  className?: string;
  stamp?: number;
  /** Thud on impact (only with `stamp`). */
  sound?: boolean;
}

const PRESS_MS = 420;

export default function Seal({ size = "md", className = "", stamp, sound = false }: Props) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (stamp === undefined || !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const anim = el.animate(
      [
        { transform: "scale(2.4) rotate(-16deg)", opacity: 0 },
        { transform: "scale(0.9) rotate(-5deg)", opacity: 1, offset: 0.72 },
        { transform: "scale(1) rotate(-6deg)", opacity: 1 },
      ],
      { duration: PRESS_MS, delay: stamp, easing: "cubic-bezier(.3,.7,.3,1)", fill: "backwards" }
    );
    const thud = sound ? window.setTimeout(() => sfx.stamp(), stamp + PRESS_MS * 0.72) : undefined;
    return () => {
      anim.cancel();
      window.clearTimeout(thud);
    };
  }, [stamp, sound]);

  const box = size === "sm" ? "w-5 h-5 text-[11px]" : size === "lg" ? "w-10 h-10 text-xl" : "w-7 h-7 text-sm";
  return (
    <span
      ref={ref}
      role="img"
      aria-label="Told apart"
      title="Told apart"
      className={`inline-flex items-center justify-center shrink-0 rounded-[3px] -rotate-6 bg-red-600 dark:bg-[#bf616a] text-white font-bold shadow-sm ${mincho.className} ${box} ${className}`}
    >
      済
    </span>
  );
}
