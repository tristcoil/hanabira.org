import { permanentRedirect } from "next/navigation";

// The comparison list is the "Compare" tab of the grammar list; the detail
// pages under /japanese/grammar-compare/<slug> stay as they are.
export default function JapaneseGrammarCompareIndex() {
  permanentRedirect("/japanese/grammarlist?tab=compare");
}
