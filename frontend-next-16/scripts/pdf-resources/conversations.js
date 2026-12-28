// The Japanese Survival Toolkit - the repair phrases drilled by the
// Conversation Practice scenarios (/japanese/conversations), curated onto
// one printable page. Original hanabira content.

const { esc, link, docHeader, CREDITS, creditsBlock, htmlShell, LOGO_SVG } = require("./lib");

// [jp (may contain <ruby>), romaji, en, when-to-use]
const GROUPS = [
  {
    title: "When you don't understand",
    phrases: [
      [
        "すみません、ゆっくり<ruby>話<rt>はな</rt></ruby>してください。",
        "Sumimasen, yukkuri hanashite kudasai.",
        "Please speak slowly.",
        "The moment a reply turns into static. Everyone slows down - happily.",
      ],
      [
        "もう<ruby>一度<rt>いちど</rt></ruby>お<ruby>願<rt>ねが</rt></ruby>いします。",
        "Mō ichido onegai shimasu.",
        "One more time, please.",
        "Two seconds spent, full understanding purchased. Cheaper than nodding and hoping.",
      ],
      [
        "〜というのは<ruby>何<rt>なん</rt></ruby>ですか。",
        "… to iu no wa nan desu ka.",
        "What is a ~?",
        "When one unknown word is deciding your fate - a ticket type, a dish, a card. Asking beats guessing.",
      ],
      [
        "どんな<ruby>料理<rt>りょうり</rt></ruby>ですか。",
        "Donna ryōri desu ka.",
        "What kind of dish is it?",
        "Interrogate the menu before it enters your body.",
      ],
      [
        "<ruby>日本語<rt>にほんご</rt></ruby>がまだ<ruby>上手<rt>じょうず</rt></ruby>じゃないので、ゆっくりお<ruby>願<rt>ねが</rt></ruby>いできますか。",
        "Nihongo ga mada jōzu ja nai node, yukkuri onegai dekimasu ka.",
        "My Japanese isn't great yet - could you go slowly?",
        "Names the problem before it happens. Staff melt for this.",
      ],
    ],
  },
  {
    title: "When you don't have something",
    phrases: [
      [
        "〜がないんですが、<ruby>大丈夫<rt>だいじょうぶ</rt></ruby>ですか。",
        "… ga nain desu ga, daijōbu desu ka.",
        "I don't have a ~ - is that okay?",
        "The honest pre-emptive strike: phone numbers, reservations, exact change. Say it before the form finds out.",
      ],
      [
        "〜でもいいですか。",
        "… demo ii desu ka.",
        "Would ~ be alright?",
        "Offer your alternative - a foreign number, a credit card, tomorrow instead of today.",
      ],
      [
        "〜のアレルギーがあります。",
        "… no arerugī ga arimasu.",
        "I have a ~ allergy.",
        "Every order, every time, even when it seems obvious. Shared fry oil doesn't read menus.",
      ],
      [
        "これは<ruby>大丈夫<rt>だいじょうぶ</rt></ruby>ですか。",
        "Kore wa daijōbu desu ka.",
        "Is this one okay (for me)?",
        "Pairs with the allergy sentence - points the question at a specific dish.",
      ],
    ],
  },
  {
    title: "Deciding & asking for options",
    phrases: [
      [
        "おすすめは<ruby>何<rt>なん</rt></ruby>ですか。",
        "Osusume wa nan desu ka.",
        "What do you recommend?",
        "Unlocks the staff's real opinion and instantly upgrades your table's status.",
      ],
      [
        "<ruby>何<rt>なに</rt></ruby>が<ruby>違<rt>ちが</rt></ruby>いますか。",
        "Nani ga chigaimasu ka.",
        "What's the difference?",
        "Two products, three plans, four IC cards. One question sorts them all.",
      ],
      [
        "<ruby>他<rt>ほか</rt></ruby>にいい<ruby>方法<rt>ほうほう</rt></ruby>がありますか。",
        "Hoka ni ii hōhō ga arimasu ka.",
        "Is there another good way?",
        "When the first door closes. Staff almost always know a second door.",
      ],
      [
        "それにします。",
        "Sore ni shimasu.",
        "I'll go with that.",
        "The decision phrase for menus, plans and train cards alike.",
      ],
      [
        "やっぱり〜をお<ruby>願<rt>ねが</rt></ruby>いします。",
        "Yappari … o onegai shimasu.",
        "Actually, I'll take ~ after all.",
        "Reverses course gracefully - no face lost on either side of the counter.",
      ],
    ],
  },
  {
    title: "Fixing & recovering",
    phrases: [
      [
        "〜はどこで<ruby>買<rt>か</rt></ruby>えますか。",
        "… wa doko de kaemasu ka.",
        "Where can I buy ~?",
        "The pattern that finds things: express tickets, medicine, umbrellas.",
      ],
      [
        "チャージできますか。",
        "Chāji dekimasu ka.",
        "Can I top up (my IC card)?",
        "The two-word fix for the 残高不足 beep - every konbini register can charge your card.",
      ],
      [
        "じゃあ、<ruby>現金<rt>げんきん</rt></ruby>で。",
        "Jā, genkin de.",
        "Cash, then.",
        "The universal payment fallback. で alone carries the whole sentence.",
      ],
      [
        "すみません、<ruby>知<rt>し</rt></ruby>りませんでした。",
        "Sumimasen, shirimasen deshita.",
        "I'm sorry, I didn't know.",
        "The graceful recovery. Instantly resets any misunderstanding to friendly.",
      ],
    ],
  },
];

const CSS = `
  .intro { font-size: 9pt; color: #4b5163; line-height: 1.6; margin: 2px 0 10px; }
  .group-title { margin: 12px 0 6px; font-size: 10.5pt; font-weight: 700; color: #3730a3; }
  .cards { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
  .card {
    background: #fbfbfd; border: 0.6pt solid #e4e5ef; border-left: 3px solid #4f46e5;
    border-radius: 6px; padding: 7px 10px; break-inside: avoid;
  }
  .card .jp { font-size: 11.5pt; line-height: 1.9; color: #1c2130; }
  .card .jp rt { font-size: 5.5pt; color: #9ca3af; }
  .card .romaji { font-size: 7pt; color: #9ca3af; margin-top: 1px; }
  .card .en { font-size: 8pt; font-weight: 600; color: #3d4354; margin-top: 2px; }
  .card .when { font-size: 7.5pt; font-style: italic; color: #6b7280; margin-top: 3px; line-height: 1.5; }
`;

function phraseCard([jp, romaji, en, when]) {
  return `<div class="card">
    <div class="jp">${jp}</div>
    <div class="romaji">${esc(romaji)}</div>
    <div class="en">${esc(en)}</div>
    <div class="when">${esc(when)}</div>
  </div>`;
}

function build() {
  const body = `
    ${docHeader(
      "The Japanese Survival Toolkit",
      "18 repair phrases for when real Japan goes off-script - sold-out menus, surprise tickets, forms you can't finish."
    )}
    <div class="intro">
      Textbooks rehearse the happy path; these phrases handle everything else. They repeat across
      every situation in Japan - stations, konbini, izakaya, service counters - so learn them once
      and deploy them everywhere. Practice each one inside an interactive twist scenario at
      ${link("/japanese/conversations", "hanabira.org/japanese/conversations")}.
    </div>
    ${GROUPS.map(
      (g) => `
      <div class="group-title">${LOGO_SVG(11)} ${esc(g.title)}</div>
      <div class="cards">${g.phrases.map(phraseCard).join("")}</div>`
    ).join("")}
    ${creditsBlock([CREDITS.hanabira, CREDITS.ccBy])}
  `;
  return htmlShell({ title: "Hanabira - The Japanese Survival Toolkit", css: CSS, body });
}

module.exports = {
  docs: [
    {
      id: "survival-toolkit",
      outFile: "hanabira_japanese_survival_toolkit.pdf",
      license: "CC BY 4.0",
      html: build,
    },
  ],
};
