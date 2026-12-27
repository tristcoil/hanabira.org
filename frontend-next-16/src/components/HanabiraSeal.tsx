/**
 * Hanabira's seal: 花 stamped in a square frame, like a hanko pressed after a signature.
 *
 * public/hanabira-seal.svg is a mask with the stamped texture traced into its shape, so the
 * ink colour comes from CSS: seal red in light mode, Nord red in dark mode. The slight tilt
 * is the hand-stamped look. Decorative only - place it next to text that already says Hanabira.
 */
const MASK = "url(/hanabira-seal.svg)";

export default function HanabiraSeal({ className = "w-9 h-9" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 -rotate-[1.5deg] bg-[#b5352c] dark:bg-[#bf616a] ${className}`}
      style={{
        WebkitMaskImage: MASK,
        maskImage: MASK,
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
      }}
    />
  );
}
