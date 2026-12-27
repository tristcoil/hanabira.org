/**
 * One fixed voice line, deliberately not randomized.
 *
 * This used to pick one of ten lines at random. Two problems: the message was
 * a lottery (nothing to remember, nothing to A/B test), and half the lines
 * audited the visitor instead of welcoming them ("Not for tourists", "Built
 * for the 1% who actually follow through", "There is no N1 without
 * suffering"). The voice stays sharp; the filtering moves out of the first
 * screen and into the depth of the product.
 */
export default function HeroTagline() {
  return (
    <p className="mt-4 text-base text-gray-500 border-l-2 border-rose-300 pl-3 italic">
      Built for people who&apos;d rather watch episode 12 than do lesson 12.
    </p>
  );
}
