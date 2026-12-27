// Reference cheat sheet - always in the DOM (collapsed <details>) so the
// rules stay in the server-rendered HTML for reference and SEO.

import { BookOpenIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { GODAN } from "./conjugation";

const TH = "py-2 pr-3";
const ROW = "border-b border-gray-100 dark:border-[#434c5e] last:border-0";
const HEAD_ROW =
  "text-left text-xs uppercase tracking-wider text-gray-500 dark:text-[#81a1c1] border-b border-gray-200 dark:border-[#4c566a]";
// Phone-width tables scroll sideways: the first column stays put and the
// right edge fades so the scroll is visible.
const SCROLLER = "overflow-x-auto [mask-image:linear-gradient(to_right,#000_85%,transparent)] sm:[mask-image:none]";
const STICKY = "sticky left-0 bg-white dark:bg-[#3b4252]";
const MUTED_NOTE = "mt-2 text-xs text-gray-500 dark:text-[#81a1c1]";
const H3 = "font-semibold text-gray-800 dark:text-[#eceff4] mb-2";

const ADJ_ROWS: [string, string, string][] = [
  ["Negative", "高くない", "静かじゃない"],
  ["Past", "高かった", "静かだった"],
  ["Past negative", "高くなかった", "静かじゃなかった"],
  ["Polite", "高いです", "静かです"],
  ["Polite negative", "高くないです", "静かではありません"],
  ["Polite past", "高かったです", "静かでした"],
  ["Te-form", "高くて", "静かで"],
  ["Adverb", "高く", "静かに"],
  ["Conditional ば", "高ければ", "静かなら"],
  ["Conditional たら", "高かったら", "静かだったら"],
];

export default function CheatSheet() {
  return (
    <details className="group mt-6 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] overflow-hidden">
      <summary className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden [@media(hover:hover)]:hover:bg-gray-50 dark:[@media(hover:hover)]:hover:bg-[#434c5e] transition-colors">
        <span className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-[#d8dee9]">
          <BookOpenIcon className="w-4 h-4 text-gray-500 dark:text-[#81a1c1]" />
          Cheat sheet
          <span className="sr-only"> - Japanese verb and adjective conjugation</span>
        </span>
        <ChevronDownIcon className="w-4 h-4 text-gray-500 dark:text-[#81a1c1] transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-gray-100 dark:border-[#4c566a] px-4 py-4 sm:px-6 text-sm text-gray-600 dark:text-[#d8dee9] space-y-5">
        <p>
          Japanese verbs fall into three groups: <strong>godan</strong> (u-verbs),{" "}
          <strong>ichidan</strong> (ru-verbs), and the two irregulars する and 来る. Ichidan verbs
          simply drop る and attach the ending. Godan verbs shift their final syllable along the
          vowel rows before attaching the ending.
        </p>
        <div>
          <h3 className={H3}>Godan sound changes</h3>
          <div className={SCROLLER}>
            <table className="w-full text-sm border-collapse min-w-[480px]">
              <thead>
                <tr className={HEAD_ROW}>
                  <th className={`${TH} ${STICKY}`}>ends in</th>
                  <th className={TH}>ます-stem</th>
                  <th className={TH}>ない-stem</th>
                  <th className={TH}>て-form</th>
                  <th className={TH}>た-form</th>
                  <th className="py-2">volitional</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(GODAN).map(([end, row]) => (
                  <tr key={end} className={ROW}>
                    <td className={`py-1.5 pr-3 text-lg text-gray-800 dark:text-[#eceff4] ${STICKY}`}>{end}</td>
                    <td className="py-1.5 pr-3">{row.i}〜</td>
                    <td className="py-1.5 pr-3">{row.a}〜</td>
                    <td className="py-1.5 pr-3">〜{row.te}</td>
                    <td className="py-1.5 pr-3">〜{row.ta}</td>
                    <td className="py-1.5">〜{row.o}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={MUTED_NOTE}>
            Exceptions: 行く → 行って (not ×行いて); ある → negative ない (not ×あらない).
          </p>
        </div>
        <div>
          <h3 className={H3}>Watch out: godan verbs that look like ichidan</h3>
          <p>
            帰る (to return), 入る (to enter), 走る (to run), 知る (to know), 切る (to cut), 要る (to
            need), 限る (to limit), 喋る (to chat), 滑る (to slip), 蹴る (to kick), and 減る (to
            decrease) all end in る but conjugate as godan verbs: 帰ります, not ×帰ます. These traps
            show up often in this trainer on purpose - set the level filter to N3 in settings to
            drill them specifically.
          </p>
        </div>
        <div>
          <h3 className={H3}>Special case: honorific verbs (いらっしゃる, おっしゃる, くださる, なさる)</h3>
          <p>
            These four polite/honorific godan verbs are the one true exception in the whole system:
            their ます-stem and たい-form swap the expected り for い - くださります is wrong,
            くださいます is correct. Every other form (て, ない, た, ば) follows the regular godan
            pattern. Enable JLPT N3 in settings to practice these.
          </p>
        </div>
        <div>
          <h3 className={H3}>Irregular verbs する and 来る</h3>
          <div className={SCROLLER}>
            <table className="w-full text-sm border-collapse min-w-[420px]">
              <thead>
                <tr className={HEAD_ROW}>
                  <th className={`${TH} ${STICKY}`}>form</th>
                  <th className={TH}>する</th>
                  <th className="py-2">来る（くる）</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Polite ます", "します", "来ます（きます）"],
                    ["Negative ない", "しない", "来ない（こない）"],
                    ["Past た", "した", "来た（きた）"],
                    ["Te-form", "して", "来て（きて）"],
                    ["Potential", "できる", "来られる（こられる）"],
                    ["Volitional", "しよう", "来よう（こよう）"],
                  ] as const
                ).map(([label, suru, kuru]) => (
                  <tr key={label} className={ROW}>
                    <td className={`py-1.5 pr-3 text-gray-500 dark:text-[#81a1c1] ${STICKY}`}>{label}</td>
                    <td className="py-1.5 pr-3">{suru}</td>
                    <td className="py-1.5">{kuru}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <h3 className={H3}>Adjectives: い vs な</h3>
          <p className="mb-2">
            <strong>い-adjectives</strong> change their own ending: drop the final い and add
            くない, かった, くて. <strong>な-adjectives</strong> stay put and take the copula: じゃない,
            だった, で. The classic slip is putting でした on an い-adjective - 高かったです is
            right, ×高いでした is wrong.
          </p>
          <div className={SCROLLER}>
            <table className="w-full text-sm border-collapse min-w-[420px]">
              <thead>
                <tr className={HEAD_ROW}>
                  <th className={`${TH} ${STICKY}`}>form</th>
                  <th className={TH}>高い (い)</th>
                  <th className="py-2">静か (な)</th>
                </tr>
              </thead>
              <tbody>
                {ADJ_ROWS.map(([label, i, na]) => (
                  <tr key={label} className={ROW}>
                    <td className={`py-1.5 pr-3 text-gray-500 dark:text-[#81a1c1] ${STICKY}`}>{label}</td>
                    <td className="py-1.5 pr-3">{i}</td>
                    <td className="py-1.5">{na}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={MUTED_NOTE}>
            いい builds every form except いいです from its old form よい: よくない, よかった, よければ
            (かっこいい → かっこよくない too). きれい and 嫌い end in い but are な-adjectives:
            きれいじゃない, not ×きれくない.
          </p>
        </div>
      </div>
    </details>
  );
}
