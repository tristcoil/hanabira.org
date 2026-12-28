'use client';

// Romanization mapping for converting romaji to hiragana
export const ROMAJI_TO_KANA = {
  // Basic vowels
  'a': 'あ', 'i': 'い', 'u': 'う', 'e': 'え', 'o': 'お',
  
  // K group
  'ka': 'か', 'ki': 'き', 'ku': 'く', 'ke': 'け', 'ko': 'こ',
  
  // S group
  'sa': 'さ', 'shi': 'し', 'su': 'す', 'se': 'せ', 'so': 'そ',
  
  // T group
  'ta': 'た', 'chi': 'ち', 'tsu': 'つ', 'te': 'て', 'to': 'と',
  
  // N group
  'na': 'な', 'ni': 'に', 'nu': 'ぬ', 'ne': 'ね', 'no': 'の',
  
  // H group
  'ha': 'は', 'hi': 'ひ', 'fu': 'ふ', 'he': 'へ', 'ho': 'ほ',
  'hu': 'ふ', // Alternative for fu
  
  // M group
  'ma': 'ま', 'mi': 'み', 'mu': 'む', 'me': 'め', 'mo': 'も',
  
  // Y group
  'ya': 'や', 'yu': 'ゆ', 'yo': 'よ',
  
  // R group
  'ra': 'ら', 'ri': 'り', 'ru': 'る', 're': 'れ', 'ro': 'ろ',
  
  // W group and N. The apostrophe is the standard IME escape for ん before a
  // vowel or y - without it きんようび (kin'youbi) can only be read as
  // き・にょ・う・び, so the word was impossible to type.
  'wa': 'わ', 'wo': 'を', 'n': 'ん', 'nn': 'ん', "n'": 'ん',
  
  // G group
  'ga': 'が', 'gi': 'ぎ', 'gu': 'ぐ', 'ge': 'げ', 'go': 'ご',
  
  // Z group
  'za': 'ざ', 'ji': 'じ', 'zu': 'ず', 'ze': 'ぜ', 'zo': 'ぞ',
  
  // D group
  'da': 'だ', 'di': 'ぢ', 'du': 'づ', 'de': 'で', 'do': 'ど',
  'dzu': 'づ', // Alternative for du
  
  // B group
  'ba': 'ば', 'bi': 'び', 'bu': 'ぶ', 'be': 'べ', 'bo': 'ぼ',
  
  // P group
  'pa': 'ぱ', 'pi': 'ぴ', 'pu': 'ぷ', 'pe': 'ぺ', 'po': 'ぽ',
  
  // Small Y combinations
  'kya': 'きゃ', 'kyu': 'きゅ', 'kyo': 'きょ',
  'sha': 'しゃ', 'shu': 'しゅ', 'sho': 'しょ',
  'cha': 'ちゃ', 'chu': 'ちゅ', 'cho': 'ちょ',
  'nya': 'にゃ', 'nyu': 'にゅ', 'nyo': 'にょ',
  'hya': 'ひゃ', 'hyu': 'ひゅ', 'hyo': 'ひょ',
  'mya': 'みゃ', 'myu': 'みゅ', 'myo': 'みょ',
  'rya': 'りゃ', 'ryu': 'りゅ', 'ryo': 'りょ',
  'gya': 'ぎゃ', 'gyu': 'ぎゅ', 'gyo': 'ぎょ',
  'ja': 'じゃ', 'ju': 'じゅ', 'jo': 'じょ',
  'bya': 'びゃ', 'byu': 'びゅ', 'byo': 'びょ',
  'pya': 'ぴゃ', 'pyu': 'ぴゅ', 'pyo': 'ぴょ',
  
  // Double consonants (small tsu)
  'tt': 'っt', 'kk': 'っk', 'ss': 'っs', 'pp': 'っp', 'mm': 'っm',
  'tte': 'って', 'kko': 'っこ', 'sshi': 'っし', 'ppa': 'っぱ',
  
  // Small tsu variations
  'xtu': 'っ', 'xtsu': 'っ', 'ltu': 'っ', 'ltsu': 'っ'
};

// Convert romaji input to hiragana/katakana
export const convertRomajiToKana = (input: string, type: 'hiragana' | 'katakana'): string => {
  if (!input) return '';

  let result = '';
  let remaining = input.toLowerCase();

  // Process input from longest possible romaji to shortest
  while (remaining.length > 0) {
    let found = false;

    // Sokuon (っ): any doubled consonant, not just the handful spelled out in
    // ROMAJI_TO_KANA. Without the general rule only the listed pairs worked,
    // so "tte" gave って but "tto" gave "っtお" - which made ちょっと, もっと,
    // きっと and いった impossible to type as answers. Runs before the table
    // lookup so it also covers the pairs listed there, identically.
    if (
      remaining.length >= 2 &&
      remaining[0] === remaining[1] &&
      remaining[0] !== 'n' &&
      /^[a-z]$/.test(remaining[0]) &&
      !['a', 'i', 'u', 'e', 'o'].includes(remaining[0])
    ) {
      result += type === 'hiragana' ? 'っ' : 'ッ';
      remaining = remaining.substring(1);
      continue;
    }

    // Try longer combinations first (checking for valid kana syllables)
    // Start with longest possible patterns (4 chars), then try shorter ones
    const maxLen = Math.min(4, remaining.length);
    for (let len = maxLen; len > 0; len--) {
      const chunk = remaining.substring(0, len);
      if (ROMAJI_TO_KANA[chunk]) {
        let kana = ROMAJI_TO_KANA[chunk];
        if (type === 'katakana') kana = hiraganaToKatakana(kana);
        result += kana;
        remaining = remaining.substring(len);
        found = true;
        break;
      }
    }

    // If no match found and the character is 'n' followed by a consonant (except 'y')
    // This is for the syllabic 'n' (ん)
    if (!found &&
        remaining.length >= 2 &&
        remaining[0] === 'n' &&
        remaining[1] !== 'y' &&
        !['a', 'i', 'u', 'e', 'o'].includes(remaining[1])) {
      result += type === 'hiragana' ? 'ん' : 'ン';
      remaining = remaining.substring(1);
      found = true;
    }

    // If still no conversion found, keep the character as-is (including a trailing 'n')
    if (!found) {
      result += remaining[0];
      remaining = remaining.substring(1);
    }
  }

  return result;
};

// Convert hiragana to katakana
export const hiraganaToKatakana = (text: string): string => {
  return text.replace(/[\u3041-\u3096]/g, match => 
    String.fromCharCode(match.charCodeAt(0) + 0x60)
  );
};

// Convert katakana to hiragana
export const katakanaToHiragana = (text: string): string => {
  return text.replace(/[\u30A1-\u30F6]/g, match => 
    String.fromCharCode(match.charCodeAt(0) - 0x60)
  );
};
