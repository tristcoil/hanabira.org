// Verb conjugation cheat sheet - original hanabira content (standard
// Japanese conjugation paradigms, authored in-repo).

const { esc, link, docHeader, CREDITS, creditsBlock, htmlShell, LOGO_SVG } = require("./lib");

// [form, hint, 書く(G), 飲む(G), 食べる(I), する, 来る]  - cell = [kana, romaji]
const ROWS = [
  ["Dictionary", "", ["書く", "kaku"], ["飲む", "nomu"], ["食べる", "taberu"], ["する", "suru"], ["来る", "kuru"]],
  ["Polite", "〜ます", ["書きます", "kakimasu"], ["飲みます", "nomimasu"], ["食べます", "tabemasu"], ["します", "shimasu"], ["来ます", "kimasu"]],
  ["Negative", "〜ない", ["書かない", "kakanai"], ["飲まない", "nomanai"], ["食べない", "tabenai"], ["しない", "shinai"], ["来ない", "konai"]],
  ["Past", "〜た", ["書いた", "kaita"], ["飲んだ", "nonda"], ["食べた", "tabeta"], ["した", "shita"], ["来た", "kita"]],
  ["Te-form", "〜て", ["書いて", "kaite"], ["飲んで", "nonde"], ["食べて", "tabete"], ["して", "shite"], ["来て", "kite"]],
  ["Potential", "can do", ["書ける", "kakeru"], ["飲める", "nomeru"], ["食べられる", "taberareru"], ["できる", "dekiru"], ["来られる", "korareru"]],
  ["Passive", "〜れる", ["書かれる", "kakareru"], ["飲まれる", "nomareru"], ["食べられる", "taberareru"], ["される", "sareru"], ["来られる", "korareru"]],
  ["Causative", "make/let", ["書かせる", "kakaseru"], ["飲ませる", "nomaseru"], ["食べさせる", "tabesaseru"], ["させる", "saseru"], ["来させる", "kosaseru"]],
  ["Volitional", "let's", ["書こう", "kakō"], ["飲もう", "nomō"], ["食べよう", "tabeyō"], ["しよう", "shiyō"], ["来よう", "koyō"]],
  ["Imperative", "command", ["書け", "kake"], ["飲め", "nome"], ["食べろ", "tabero"], ["しろ", "shiro"], ["来い", "koi"]],
  ["Conditional", "〜ば", ["書けば", "kakeba"], ["飲めば", "nomeba"], ["食べれば", "tabereba"], ["すれば", "sureba"], ["来れば", "kureba"]],
  ["Conditional", "〜たら", ["書いたら", "kaitara"], ["飲んだら", "nondara"], ["食べたら", "tabetara"], ["したら", "shitara"], ["来たら", "kitara"]],
  ["Desire", "〜たい", ["書きたい", "kakitai"], ["飲みたい", "nomitai"], ["食べたい", "tabetai"], ["したい", "shitai"], ["来たい", "kitai"]],
];

// Godan て/た sound changes, by dictionary-form ending.
const TE_RULES = [
  ["う・つ・る", "って / った", "買う → 買って", "kau → katte"],
  ["む・ぶ・ぬ", "んで / んだ", "飲む → 飲んで", "nomu → nonde"],
  ["く", "いて / いた", "書く → 書いて", "kaku → kaite"],
  ["ぐ", "いで / いだ", "泳ぐ → 泳いで", "oyogu → oyoide"],
  ["す", "して / した", "話す → 話して", "hanasu → hanashite"],
];

const CSS = `
  table.conj { border-collapse: collapse; width: 100%; margin-top: 4px; }
  table.conj th, table.conj td { border: 0.6pt solid #e4e5ef; padding: 4px 7px; text-align: left; vertical-align: top; }
  table.conj tr:nth-child(odd) td { background: #fbfbfd; }
  table.conj th { background: #eef0fe; color: #3730a3; font-size: 8.5pt; }
  table.conj th .romaji, td .romaji { display: block; font-weight: 400; font-size: 6.5pt; color: #9ca3af; }
  td.form { font-size: 8pt; font-weight: 600; color: #3d4354; white-space: nowrap; }
  td.form .hint { display: block; font-weight: 400; font-size: 6.5pt; color: #9ca3af; }
  td.cell { font-size: 9.5pt; }
    .two-col { display: flex; gap: 12px; margin-top: 4px; }
  .two-col > div { flex: 1; }
  .rule-box { background: #fafafc; border: 0.6pt solid #e4e5ef; border-left: 3px solid #4f46e5; border-radius: 6px; padding: 9px 12px; font-size: 8.5pt; line-height: 1.65; color: #4b5163; }
  .rule-box b { color: #4338ca; }
  .warn-box { background: #fdf9ee; border: 0.6pt solid #f0e3bc; border-left: 3px solid #e5c56b; border-radius: 6px; padding: 9px 12px; font-size: 8.5pt; color: #6b5d33; line-height: 1.65; }
  table.te { border-collapse: collapse; width: 100%; }
  table.te td { border: 0.6pt solid #e4e5ef; padding: 3.5px 7px; font-size: 8.5pt; }
  table.te td:first-child { font-weight: 600; background: #f6f7fb; }
  .romaji-inline { color: #9ca3af; font-size: 7pt; }
`;

function cell([kana, romaji]) {
  return `<td class="cell"><span class="jp">${esc(kana)}</span><span class="romaji">${esc(romaji)}</span></td>`;
}

function build() {
  const table = `<table class="conj">
    <tr><th>Form</th>
      <th>Godan (う-verb)<span class="romaji">書く · to write</span></th>
      <th>Godan (う-verb)<span class="romaji">飲む · to drink</span></th>
      <th>Ichidan (る-verb)<span class="romaji">食べる · to eat</span></th>
      <th>Irregular<span class="romaji">する · to do</span></th>
      <th>Irregular<span class="romaji">来る · to come</span></th></tr>
    ${ROWS.map(
      ([form, hint, ...cells]) =>
        `<tr><td class="form">${esc(form)}${hint ? `<span class="hint">${esc(hint)}</span>` : ""}</td>${cells.map(cell).join("")}</tr>`
    ).join("")}
  </table>`;

  const teTable = `<table class="te">${TE_RULES.map(
    ([ending, becomes, example, romaji]) =>
      `<tr><td class="jp">${esc(ending)}</td><td class="jp">${esc(becomes)}</td><td><span class="jp">${esc(example)}</span> <span class="romaji-inline">${esc(romaji)}</span></td></tr>`
  ).join("")}</table>`;

  const body = `
    ${docHeader("Japanese Verb Conjugation Cheat Sheet", "The three verb groups and every core conjugation on one page.")}
    ${table}
    <div class="section-title">${LOGO_SVG(11)} Godan て/た sound changes</div>
    <div class="two-col">
      <div>${teTable}</div>
      <div class="warn-box">
        <b>Exceptions to know</b><br/>
        ・ 行く → <span class="jp">行って</span> (itte), not ×いいて<br/>
        ・ ある → negative is <span class="jp">ない</span>, not ×あらない<br/>
        ・ Polite set: 〜ます / 〜ません / 〜ました / 〜ませんでした
      </div>
    </div>
    <div class="section-title">${LOGO_SVG(11)} Which group is my verb?</div>
    <div class="rule-box">
      <b>Ichidan (る-verbs):</b> end in <b>-iru / -eru</b> - drop る and attach endings (食べる → 食べ〜).
      <b>Godan (う-verbs):</b> everything else - the final syllable shifts along the vowel row (書く → 書か・書き・書け・書こ).
      <b>Watch out:</b> some -iru/-eru verbs are secretly godan: 帰る (to return), 入る (to enter), 走る (to run), 知る (to know), 切る (to cut), 要る (to need).
      Only two true irregulars exist: する and 来る.
      Conjugation drills, SRS &amp; grammar lessons: ${link("/", "hanabira.org")}
    </div>
    ${creditsBlock([CREDITS.hanabira, CREDITS.ccBy])}
  `;
  return htmlShell({ title: "Hanabira Japanese Verb Conjugation Cheat Sheet", css: CSS, body });
}

module.exports = {
  docs: [
    {
      id: "verbs",
      outFile: "hanabira_verb_conjugation_cheat_sheet.pdf",
      license: "CC BY 4.0",
      html: build,
    },
  ],
};
