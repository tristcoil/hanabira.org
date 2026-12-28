// kuroshiro maps a kana-only word's reading onto its surface letter by letter
// (furigana/okurigana modes). Kuromoji drops the middle dot from katakana names
// (レ・ミゼ reads レミゼ, フィナンシャル・タイムズ reads フィナンシャルタイムズ), so the
// reading is shorter than the surface, kuroshiro reads past its end and throws
// "undefined is not iterable". In Express 4 that rejection was unhandled and
// exited the whole dictionary service, which then restarted.
//
// A kana-only word's reading is its own surface, so use it whenever the two do
// not line up. Words with kanji are left alone, and so is the pronunciation:
// romaji is built from it, and kuroshiro only falls back to it, never indexes
// past it, so レ・ミゼラブル still romanises as "remizeraburu".
const Kuroshiro = require("kuroshiro");

function fixToken(token) {
  const surface = token.surface_form || "";
  if (Kuroshiro.Util.hasKanji(surface)) return token;
  if (typeof token.reading === "string" && token.reading.length === surface.length) return token;
  return { ...token, reading: surface };
}

// Wraps a kuroshiro analyzer (e.g. new KuromojiAnalyzer()) in place.
function withKanaReadingFix(analyzer) {
  const parse = analyzer.parse.bind(analyzer);
  analyzer.parse = async (text) => (await parse(text)).map(fixToken);
  return analyzer;
}

module.exports = { withKanaReadingFix, fixToken };
