"use client";

import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircleIcon,
  ForwardIcon,
  ArrowsRightLeftIcon,
  InformationCircleIcon,
  TrophyIcon,
  XMarkIcon,
  ComputerDesktopIcon
} from '@heroicons/react/24/outline';
import { JapaneseFlagIcon } from "@/components/ui/FlagIcons";

// Define character sets
const HIRAGANA = [
  ['あ', 'い', 'う', 'え', 'お'],
  ['か', 'き', 'く', 'け', 'こ'],
  ['さ', 'し', 'す', 'せ', 'そ'],
  ['た', 'ち', 'つ', 'て', 'と'],
  ['な', 'に', 'ぬ', 'ね', 'の'],
  ['は', 'ひ', 'ふ', 'へ', 'ほ'],
  ['ま', 'み', 'む', 'め', 'も'],
  ['や', 'ゆ', 'よ'],
  ['ら', 'り', 'る', 'れ', 'ろ'],
  ['わ', 'を', 'ん'],
  ['が', 'ぎ', 'ぐ', 'げ', 'ご'],
  ['ざ', 'じ', 'ず', 'ぜ', 'ぞ'],
  ['だ', 'ぢ', 'づ', 'で', 'ど'],
  ['ば', 'び', 'ぶ', 'べ', 'ぼ'],
  ['ぱ', 'ぴ', 'ぷ', 'ぺ', 'ぽ'],
  ['っ', 'ゃ', 'ゅ', 'ょ', '〜']
];

const KATAKANA = [
  ['ア', 'イ', 'ウ', 'エ', 'オ'],
  ['カ', 'キ', 'ク', 'ケ', 'コ'],
  ['サ', 'シ', 'ス', 'セ', 'ソ'],
  ['タ', 'チ', 'ツ', 'テ', 'ト'],
  ['ナ', 'ニ', 'ヌ', 'ネ', 'ノ'],
  ['ハ', 'ヒ', 'フ', 'ヘ', 'ホ'],
  ['マ', 'ミ', 'ム', 'メ', 'モ'],
  ['ヤ', 'ユ', 'ヨ'],
  ['ラ', 'リ', 'ル', 'レ', 'ロ'],
  ['ワ', 'ヲ', 'ン'],
  ['ガ', 'ギ', 'グ', 'ゲ', 'ゴ'],
  ['ザ', 'ジ', 'ズ', 'ゼ', 'ゾ'],
  ['ダ', 'ヂ', 'ヅ', 'デ', 'ド'],
  ['バ', 'ビ', 'ブ', 'ベ', 'ボ'],
  ['パ', 'ピ', 'プ', 'ペ', 'ポ'],
  ['ッ', 'ャ', 'ュ', 'ョ', 'ー']
];

// Romanization alphabet keyboard layout
const ROMAJI_KEYBOARD = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm']
];

// Sample words for practice
const SAMPLE_WORDS = [
  // Hiragana (35)
  { japanese: 'みず', meaning: 'water', type: 'hiragana' },
  { japanese: 'ねこ', meaning: 'cat', type: 'hiragana' },
  { japanese: 'でんわ', meaning: 'telephone', type: 'hiragana' },
  { japanese: 'いぬ', meaning: 'dog', type: 'hiragana' },
  { japanese: 'たまご', meaning: 'egg', type: 'hiragana' },
  { japanese: 'あさ', meaning: 'morning', type: 'hiragana' },
  { japanese: 'よる', meaning: 'night', type: 'hiragana' },
  { japanese: 'ゆき', meaning: 'snow', type: 'hiragana' },
  { japanese: 'そら', meaning: 'sky', type: 'hiragana' },
  { japanese: 'くも', meaning: 'cloud', type: 'hiragana' },
  { japanese: 'かぜ', meaning: 'wind', type: 'hiragana' },
  { japanese: 'はな', meaning: 'flower', type: 'hiragana' },
  { japanese: 'やま', meaning: 'mountain', type: 'hiragana' },
  { japanese: 'かわ', meaning: 'river', type: 'hiragana' },
  { japanese: 'うみ', meaning: 'sea', type: 'hiragana' },
  { japanese: 'こえ', meaning: 'voice', type: 'hiragana' },
  { japanese: 'ひと', meaning: 'person', type: 'hiragana' },
  { japanese: 'ともだち', meaning: 'friend', type: 'hiragana' },
  { japanese: 'たべもの', meaning: 'food', type: 'hiragana' },
  { japanese: 'のみもの', meaning: 'drink', type: 'hiragana' },
  { japanese: 'きょう', meaning: 'today', type: 'hiragana' },
  { japanese: 'あした', meaning: 'tomorrow', type: 'hiragana' },
  { japanese: 'きのう', meaning: 'yesterday', type: 'hiragana' },
  { japanese: 'おかね', meaning: 'money', type: 'hiragana' },
  { japanese: 'じかん', meaning: 'time', type: 'hiragana' },
  { japanese: 'え', meaning: 'picture', type: 'hiragana' },
  { japanese: 'えいが', meaning: 'movie', type: 'hiragana' },
  { japanese: 'おんがく', meaning: 'music', type: 'hiragana' },
  { japanese: 'せんせい', meaning: 'teacher', type: 'hiragana' },
  { japanese: 'がくせい', meaning: 'student', type: 'hiragana' },
  { japanese: 'うた', meaning: 'song', type: 'hiragana' },
  { japanese: 'みち', meaning: 'road', type: 'hiragana' },
  { japanese: 'まち', meaning: 'town', type: 'hiragana' },
  { japanese: 'ことば', meaning: 'word', type: 'hiragana' },
  { japanese: 'しつもん', meaning: 'question', type: 'hiragana' },

  // Kanji (35)
  { japanese: '本', reading: 'ほん', meaning: 'book', type: 'kanji' },
  { japanese: '学校', reading: 'がっこう', meaning: 'school', type: 'kanji' },
  { japanese: '日本', reading: 'にほん', meaning: 'Japan', type: 'kanji' },
  { japanese: '人', reading: 'ひと', meaning: 'person', type: 'kanji' },
  { japanese: '日', reading: 'ひ', meaning: 'sun; day', type: 'kanji' },
  { japanese: '月', reading: 'つき', meaning: 'moon; month', type: 'kanji' },
  { japanese: '火', reading: 'ひ', meaning: 'fire', type: 'kanji' },
  { japanese: '水', reading: 'みず', meaning: 'water', type: 'kanji' },
  { japanese: '木', reading: 'き', meaning: 'tree', type: 'kanji' },
  { japanese: '金', reading: 'かね', meaning: 'money; gold', type: 'kanji' },
  { japanese: '土', reading: 'つち', meaning: 'earth; soil', type: 'kanji' },
  { japanese: '山', reading: 'やま', meaning: 'mountain', type: 'kanji' },
  { japanese: '川', reading: 'かわ', meaning: 'river', type: 'kanji' },
  { japanese: '雨', reading: 'あめ', meaning: 'rain', type: 'kanji' },
  { japanese: '車', reading: 'くるま', meaning: 'car', type: 'kanji' },
  { japanese: '電車', reading: 'でんしゃ', meaning: 'train', type: 'kanji' },
  { japanese: '駅', reading: 'えき', meaning: 'station', type: 'kanji' },
  { japanese: '学生', reading: 'がくせい', meaning: 'student', type: 'kanji' },
  { japanese: '友達', reading: 'ともだち', meaning: 'friend', type: 'kanji' },
  { japanese: '時間', reading: 'じかん', meaning: 'time', type: 'kanji' },
  { japanese: '映画', reading: 'えいが', meaning: 'movie', type: 'kanji' },
  { japanese: '音楽', reading: 'おんがく', meaning: 'music', type: 'kanji' },
  { japanese: '新聞', reading: 'しんぶん', meaning: 'newspaper', type: 'kanji' },
  { japanese: '電話', reading: 'でんわ', meaning: 'telephone', type: 'kanji' },
  { japanese: '料理', reading: 'りょうり', meaning: 'cooking; cuisine', type: 'kanji' },
  { japanese: '食べ物', reading: 'たべもの', meaning: 'food', type: 'kanji' },
  { japanese: '飲み物', reading: 'のみもの', meaning: 'drink', type: 'kanji' },
  { japanese: '言葉', reading: 'ことば', meaning: 'word; language', type: 'kanji' },
  { japanese: '質問', reading: 'しつもん', meaning: 'question', type: 'kanji' },
  { japanese: '部屋', reading: 'へや', meaning: 'room', type: 'kanji' },
  { japanese: '病院', reading: 'びょういん', meaning: 'hospital', type: 'kanji' },
  { japanese: '日本語', reading: 'にほんご', meaning: 'Japanese language', type: 'kanji' },
  { japanese: '会社', reading: 'かいしゃ', meaning: 'company', type: 'kanji' },
  { japanese: '仕事', reading: 'しごと', meaning: 'work; job', type: 'kanji' },
  { japanese: '先生', reading: 'せんせい', meaning: 'teacher', type: 'kanji' },

  // Katakana (30)
  { japanese: 'コーヒー', meaning: 'coffee', type: 'katakana' },
  { japanese: 'パン', meaning: 'bread', type: 'katakana' },
  { japanese: 'テレビ', meaning: 'television', type: 'katakana' },
  { japanese: 'コンピューター', meaning: 'computer', type: 'katakana' },
  { japanese: 'タクシー', meaning: 'taxi', type: 'katakana' },
  { japanese: 'バス', meaning: 'bus', type: 'katakana' },
  { japanese: 'ホテル', meaning: 'hotel', type: 'katakana' },
  { japanese: 'レストラン', meaning: 'restaurant', type: 'katakana' },
  { japanese: 'ピザ', meaning: 'pizza', type: 'katakana' },
  { japanese: 'サッカー', meaning: 'soccer', type: 'katakana' },
  { japanese: 'テニス', meaning: 'tennis', type: 'katakana' },
  { japanese: 'チョコレート', meaning: 'chocolate', type: 'katakana' },
  { japanese: 'アイスクリーム', meaning: 'ice cream', type: 'katakana' },
  { japanese: 'ミルク', meaning: 'milk', type: 'katakana' },
  { japanese: 'ジュース', meaning: 'juice', type: 'katakana' },
  { japanese: 'スーパー', meaning: 'supermarket', type: 'katakana' },
  { japanese: 'カメラ', meaning: 'camera', type: 'katakana' },
  { japanese: 'ハンバーガー', meaning: 'hamburger', type: 'katakana' },
  { japanese: 'シャツ', meaning: 'shirt', type: 'katakana' },
  { japanese: 'ズボン', meaning: 'pants', type: 'katakana' },
  { japanese: 'メール', meaning: 'email', type: 'katakana' },
  { japanese: 'ゲーム', meaning: 'game', type: 'katakana' },
  { japanese: 'ニュース', meaning: 'news', type: 'katakana' },
  { japanese: 'ラジオ', meaning: 'radio', type: 'katakana' },
  { japanese: 'ペン', meaning: 'pen', type: 'katakana' },
  { japanese: 'ノート', meaning: 'notebook', type: 'katakana' },
  { japanese: 'バナナ', meaning: 'banana', type: 'katakana' },
  { japanese: 'オレンジ', meaning: 'orange', type: 'katakana' },
  { japanese: 'エレベーター', meaning: 'elevator', type: 'katakana' },
  { japanese: 'エスカレーター', meaning: 'escalator', type: 'katakana' }
];

// Common phrases and expressions
const SAMPLE_PHRASES = [
  { japanese: 'はじめまして', meaning: 'Nice to meet you', type: 'phrase' },
  { japanese: 'おはようございます', meaning: 'Good morning (polite)', type: 'phrase' },
  { japanese: 'こんにちは', meaning: 'Good afternoon/Hello', type: 'phrase' },
  { japanese: 'こんばんは', meaning: 'Good evening', type: 'phrase' },
  { japanese: 'おやすみなさい', meaning: 'Good night', type: 'phrase' },
  { japanese: 'ありがとうございます', meaning: 'Thank you very much', type: 'phrase' },
  { japanese: 'すみません', meaning: 'Excuse me/Sorry', type: 'phrase' },
  { japanese: 'いらっしゃいませ', meaning: 'Welcome (to a store)', type: 'phrase' },
  { japanese: 'お疲れさまでした', meaning: 'Thank you for your hard work', type: 'phrase' },
  { japanese: 'どういたしまして', meaning: 'You\'re welcome', type: 'phrase' },
  { japanese: 'いただきます', meaning: 'Let\'s eat (before meal)', type: 'phrase' },
  { japanese: 'ごちそうさまでした', meaning: 'Thank you for the meal', type: 'phrase' },
  { japanese: 'お元気ですか', meaning: 'How are you?', type: 'phrase' },
  { japanese: 'げんきです', meaning: 'I\'m fine', type: 'phrase' },
  { japanese: 'すこしまってください', meaning: 'Please wait a moment', type: 'phrase' },
  { japanese: 'わかりません', meaning: 'I don\'t understand', type: 'phrase' },
  { japanese: 'もういちど', meaning: 'Once more', type: 'phrase' },
  { japanese: 'そうですね', meaning: 'That\'s right/I see', type: 'phrase' },
  { japanese: 'きをつけて', meaning: 'Be careful/Take care', type: 'phrase' },
  { japanese: 'がんばって', meaning: 'Good luck/Do your best', type: 'phrase' }
];

// Conjugation practice
const CONJUGATION_PRACTICE = [
  // Verb conjugations
  { japanese: 'たべる', conjugated: 'たべます', meaning: 'to eat → eat (polite form)', type: 'conjugation' },
  { japanese: 'のむ', conjugated: 'のみます', meaning: 'to drink → drink (polite form)', type: 'conjugation' },
  { japanese: 'いく', conjugated: 'いきます', meaning: 'to go → go (polite form)', type: 'conjugation' },
  { japanese: 'みる', conjugated: 'みました', meaning: 'to see → saw (past polite)', type: 'conjugation' },
  { japanese: 'する', conjugated: 'しません', meaning: 'to do → don\'t do (negative)', type: 'conjugation' },
  { japanese: 'くる', conjugated: 'きませんでした', meaning: 'to come → didn\'t come', type: 'conjugation' },
  { japanese: 'かく', conjugated: 'かいて', meaning: 'to write → writing (te-form)', type: 'conjugation' },
  { japanese: 'よむ', conjugated: 'よんで', meaning: 'to read → reading (te-form)', type: 'conjugation' },
  { japanese: 'はなす', conjugated: 'はなした', meaning: 'to speak → spoke (past)', type: 'conjugation' },
  { japanese: 'きく', conjugated: 'ききたい', meaning: 'to listen → want to listen', type: 'conjugation' },
  
  // Adjective conjugations
  { japanese: 'おおきい', conjugated: 'おおきくない', meaning: 'big → not big', type: 'conjugation' },
  { japanese: 'たかい', conjugated: 'たかかった', meaning: 'expensive → was expensive', type: 'conjugation' },
  { japanese: 'あたらしい', conjugated: 'あたらしくて', meaning: 'new → new and...', type: 'conjugation' },
  { japanese: 'きれい', conjugated: 'きれいじゃない', meaning: 'pretty → not pretty', type: 'conjugation' },
  { japanese: 'げんき', conjugated: 'げんきでした', meaning: 'healthy → was healthy', type: 'conjugation' },
  { japanese: 'いそがしい', conjugated: 'いそがしくなかった', meaning: 'busy → wasn\'t busy', type: 'conjugation' },
  { japanese: 'やすい', conjugated: 'やすくて', meaning: 'cheap → cheap and...', type: 'conjugation' },
  { japanese: 'しずか', conjugated: 'しずかで', meaning: 'quiet → quiet and...', type: 'conjugation' },
  { japanese: 'むずかしい', conjugated: 'むずかしかった', meaning: 'difficult → was difficult', type: 'conjugation' },
  { japanese: 'ゆうめい', conjugated: 'ゆうめいじゃありません', meaning: 'famous → is not famous', type: 'conjugation' }
];

// Achievement definitions
const ACHIEVEMENTS = [
  { id: 'first_correct', name: 'First Step', description: 'Get your first answer correct!', icon: '🎯' },
  { id: 'score_10', name: 'Getting Started', description: 'Reach a score of 10', icon: '⭐' },
  { id: 'score_25', name: 'On a Roll', description: 'Reach a score of 25', icon: '🔥' },
  { id: 'score_50', name: 'Half Century', description: 'Reach a score of 50', icon: '💯' },
  { id: 'score_100', name: 'Centurion', description: 'Reach a score of 100!', icon: '👑' },
  { id: 'hiragana_master', name: 'Hiragana Master', description: 'Practice with hiragana mode', icon: 'あ' },
  { id: 'katakana_master', name: 'Katakana Master', description: 'Practice with katakana mode', icon: 'ア' },
  { id: 'romaji_master', name: 'Romaji Master', description: 'Practice with romaji mode', icon: '🔤' },
  { id: 'phrase_explorer', name: 'Phrase Explorer', description: 'Try phrase practice mode', icon: '💬' },
  { id: 'conjugation_scholar', name: 'Conjugation Scholar', description: 'Try conjugation practice', icon: '🔄' },
  { id: 'japanese_explorer', name: 'Japanese Explorer', description: 'Practice Japanese', icon: <JapaneseFlagIcon size={48} /> },
];

// Romanization mapping for converting romaji to hiragana
const ROMAJI_TO_KANA = {
  // Basic vowels
  'a': 'あ', 'i': 'い', 'u': 'う', 'e': 'え', 'o': 'お',
  
  // K group
  'ka': 'か', 'ki': 'き', 'ku': 'く', 'ke': 'け', 'ko': 'こ',
  
  // S group
  'sa': 'さ', 'shi': 'し', 'su': 'す', 'se': 'せ', 'so': 'そ',
  
  // T group
  'ta': 'た', 'chi': 'ち', 'tsu': 'つ', 'te': 'て', 'to': 'と',
  
  // N group - NOTE: For words like "neko", we'll match "ne" before "n"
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
  
  // W group and N
  'wa': 'わ', 'wo': 'を', 'n': 'ん', 'nn': 'ん',
  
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

// Reusable Tailwind class strings for keyboard and action buttons
const kbBtn = [
  'inline-flex items-center justify-center',
  'min-w-[28px] h-[28px] sm:min-w-[36px] sm:h-[36px] md:min-w-[44px] md:h-[44px]',
  'm-[1px] sm:m-[2px]',
  'text-sm sm:text-base md:text-lg',
  'rounded-lg border',
  'border-[#8B9DFF]/20 dark:border-[#88c0d0]/20',
  'text-gray-700 dark:text-[#eceff4]',
  'bg-white dark:bg-[#3b4252]',
  'hover:bg-[#8B9DFF]/10 dark:hover:bg-[#88c0d0]/10',
  'transition-colors cursor-pointer select-none'
].join(' ');

export default function TypewriterPage() {
  const [currentWord, setCurrentWord] = useState<any>(null);
  const [feedback, setFeedback] = useState('');
  const [score, setScore] = useState(0);
  const language = 'japanese' as const;
  const [keyboardType, setKeyboardType] = useState<'hiragana' | 'katakana' | 'romaji'>('hiragana');
  const [showKeyboard, setShowKeyboard] = useState(true);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [showMeaning, setShowMeaning] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Achievement system
  const [achievements, setAchievements] = useState<string[]>([]);
  const [showAchievementDialog, setShowAchievementDialog] = useState(false);
  const [newAchievement, setNewAchievement] = useState<any>(null);
  const [practiceMode, setPracticeMode] = useState<'words' | 'phrases' | 'conjugation'>('words');

  // New: raw romaji buffer and committed kana
  const [romajiBuffer, setRomajiBuffer] = useState('');
  const [kanaCommitted, setKanaCommitted] = useState('');
  // Track IME composition for mobile keyboards
  const [isComposing, setIsComposing] = useState(false);

  // Determine which script type to convert romaji into based on the toggle
  const getEffectiveScriptType = useCallback((): 'hiragana' | 'katakana' => {
    return keyboardType === 'romaji' ? 'hiragana' : keyboardType as 'hiragana' | 'katakana';
  }, [keyboardType]);

  // Helper to get the current displayed input (committed + converted buffer)
  const getCurrentInput = useCallback(() => {
    return kanaCommitted + convertRomajiToKana(romajiBuffer, getEffectiveScriptType());
  }, [kanaCommitted, romajiBuffer, getEffectiveScriptType]);

  // Initialize with a random word
  useEffect(() => {
    getNewWord();
  }, []);

  // Update word when practice mode changes
  useEffect(() => {
    getNewWord();
  }, [practiceMode]);

  // Check for achievements
  const checkAchievements = (newScore: number) => {
    const newAchievements = [];
    
    if (newScore === 1 && !achievements.includes('first_correct')) {
      newAchievements.push('first_correct');
    }
    if (newScore >= 10 && !achievements.includes('score_10')) {
      newAchievements.push('score_10');
    }
    if (newScore >= 25 && !achievements.includes('score_25')) {
      newAchievements.push('score_25');
    }
    if (newScore >= 50 && !achievements.includes('score_50')) {
      newAchievements.push('score_50');
    }
    if (newScore >= 100 && !achievements.includes('score_100')) {
      newAchievements.push('score_100');
    }

    // Mode-based achievements
    if (keyboardType === 'hiragana' && !achievements.includes('hiragana_master')) {
      newAchievements.push('hiragana_master');
    }
    if (keyboardType === 'katakana' && !achievements.includes('katakana_master')) {
      newAchievements.push('katakana_master');
    }
    if (keyboardType === 'romaji' && !achievements.includes('romaji_master')) {
      newAchievements.push('romaji_master');
    }

    // Language-based achievements
    if (language === 'japanese' && !achievements.includes('japanese_explorer')) {
      newAchievements.push('japanese_explorer');
    }
    

    // Mode-based practice achievements
    if (practiceMode === 'phrases' && !achievements.includes('phrase_explorer')) {
      newAchievements.push('phrase_explorer');
    }
    if (practiceMode === 'conjugation' && !achievements.includes('conjugation_scholar')) {
      newAchievements.push('conjugation_scholar');
    }

    if (newAchievements.length > 0) {
      setAchievements(prev => [...prev, ...newAchievements]);
      // Show the first new achievement
      const achievement = ACHIEVEMENTS.find(a => a.id === newAchievements[0]);
      if (achievement) {
        setNewAchievement(achievement);
        setShowAchievementDialog(true);
      }
    }
  };

  // Get a new random word based on practice mode
  const getNewWord = useCallback(() => {
    const wordPool =
      practiceMode === 'phrases' ? SAMPLE_PHRASES
      : practiceMode === 'conjugation' ? CONJUGATION_PRACTICE
      : SAMPLE_WORDS;
    const selectedWord = wordPool[Math.floor(Math.random() * wordPool.length)];

    setCurrentWord(selectedWord);
    setFeedback('');
    setIsCorrect(null);
    setShowMeaning(false);
    setRomajiBuffer('');
    setKanaCommitted('');
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, [practiceMode]);

  // Check if the user's input is correct
  const checkAnswer = () => {
    const currentInput = getCurrentInput();
    let targetAnswer = '';
    
    if (currentWord.type === 'kanji') {
        targetAnswer = currentWord.reading;
      } else if (currentWord.type === 'conjugation') {
        targetAnswer = currentWord.conjugated;
      } else {
        targetAnswer = currentWord.japanese;
      }

    if (currentInput === targetAnswer) {
      setFeedback('Correct!');
      setIsCorrect(true);
      const newScore = score + 1;
      setScore(newScore);
      checkAchievements(newScore);
      setTimeout(getNewWord, 1500);
    } else {
      setFeedback('Try again. The correct answer is: ' + targetAnswer);
      setIsCorrect(false);
    }

    setShowMeaning(true);
  };

  // Intercept typing to build romaji buffer and render converted kana (desktop-friendly)
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const key = e.key;

    // Enter submits
    if (key === 'Enter') {
      e.preventDefault();
      checkAnswer();
      return;
    }

    // Backspace deletes from buffer/committed
    if (key === 'Backspace') {
      e.preventDefault();
      if (romajiBuffer.length > 0) {
        setRomajiBuffer(romajiBuffer.slice(0, -1));
      } else if (kanaCommitted.length > 0) {
        // remove one unicode code point
        const arr = Array.from(kanaCommitted);
        setKanaCommitted(arr.slice(0, -1).join(''));
      }
      return;
    }

    // Ignore meta keys, arrows, etc.
    if (key.length !== 1) return;

    // Accept letters only for romaji input
    if (/^[a-zA-Z]$/.test(key)) {
      e.preventDefault();
      const nextBuffer = romajiBuffer + key.toLowerCase();
      setRomajiBuffer(nextBuffer);
      return;
    }

    // Optionally allow space to commit current buffer
    if (key === ' ') {
      e.preventDefault();
      const converted = convertRomajiToKana(romajiBuffer, getEffectiveScriptType() as 'hiragana' | 'katakana');
      setKanaCommitted(k => k + converted + ' ');
      setRomajiBuffer('');
      return;
    }

    // Prevent other printable characters from messing the controlled value
    if (/^.$/.test(key)) {
      e.preventDefault();
    }
  };

  // Mobile-friendly input handler: react to value changes (incl. soft keyboards)
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isComposing) return; // wait for IME to finish

    const prev = getCurrentInput();
    const next = e.target.value;
    if (next === prev) return;

    if (next.length > prev.length) {
      // Characters added at the end
      const added = next.slice(prev.length);
      for (const ch of Array.from(added)) {
        if (/^[a-zA-Z]$/.test(ch)) {
          setRomajiBuffer(b => b + ch.toLowerCase());
        } else if (ch === ' ') {
          const converted = convertRomajiToKana(romajiBuffer, getEffectiveScriptType() as 'hiragana' | 'katakana');
          setKanaCommitted(k => k + converted + ' ');
          setRomajiBuffer('');
        } else {
          // Any non-ASCII (e.g., kana from IME) gets committed directly
          const converted = convertRomajiToKana(romajiBuffer, getEffectiveScriptType() as 'hiragana' | 'katakana');
          setKanaCommitted(k => k + converted + ch);
          setRomajiBuffer('');
        }
      }
    } else {
      // Deletions from the end
      const toDelete = prev.length - next.length;
      if (toDelete <= 0) return;
      if (romajiBuffer.length >= toDelete) {
        setRomajiBuffer(romajiBuffer.slice(0, -toDelete));
      } else {
        const remaining = toDelete - romajiBuffer.length;
        setRomajiBuffer('');
        const arr = Array.from(kanaCommitted);
        setKanaCommitted(arr.slice(0, -remaining).join(''));
      }
    }
  };

  // Handle IME composition (e.g., Japanese keyboards on mobile)
  const handleCompositionStart = () => setIsComposing(true);
  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    setIsComposing(false);
    // After composition ends, commit whatever was added
    const prev = getCurrentInput();
    const next = (e.target as HTMLInputElement).value;
    if (next.length > prev.length) {
      const added = next.slice(prev.length);
      const converted = convertRomajiToKana(romajiBuffer, getEffectiveScriptType() as 'hiragana' | 'katakana');
      setKanaCommitted(k => k + converted + added);
      setRomajiBuffer('');
    }
  };
  
  // Convert romaji input to hiragana/katakana
  const convertRomajiToKana = (input: string, type: 'hiragana' | 'katakana'): string => {
    if (!input) return '';

    let result = '';
    let remaining = input.toLowerCase();

    // Process input from longest possible romaji to shortest
    while (remaining.length > 0) {
      let found = false;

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
  const hiraganaToKatakana = (text: string): string => {
    return text.replace(/[\u3041-\u3096]/g, match => 
      String.fromCharCode(match.charCodeAt(0) + 0x60)
    );
  };

  // Add character to input when keyboard button is clicked
  const addCharacter = (char: string) => {
    if (keyboardType === 'romaji') {
      // For romaji keyboard, add to the romaji buffer
      setRomajiBuffer(prev => prev + char);
    } else {
      // For script keyboards, commit any pending romaji buffer then add the clicked character
      const converted = convertRomajiToKana(romajiBuffer, getEffectiveScriptType() as 'hiragana' | 'katakana');
      setKanaCommitted(prev => prev + converted + char);
      setRomajiBuffer('');
    }
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  // Backspace and Clear helpers for buttons
  const handleBackspace = () => {
    if (romajiBuffer.length > 0) {
      setRomajiBuffer(romajiBuffer.slice(0, -1));
    } else if (kanaCommitted.length > 0) {
      const arr = Array.from(kanaCommitted);
      setKanaCommitted(arr.slice(0, -1).join(''));
    }
  };

  const handleClear = () => {
    setRomajiBuffer('');
    setKanaCommitted('');
  };

  // Toggle keyboard type
  const toggleKeyboardType = () => {
    setKeyboardType(prev => {
        if (prev === 'hiragana') return 'katakana';
        if (prev === 'katakana') return 'romaji';
        return 'hiragana';
      });
  };

  // Show instructions dialog
  const openInstructionsDialog = () => {
    setIsDialogOpen(true);
  };

  // Close instructions dialog
  const closeInstructionsDialog = () => {
    setIsDialogOpen(false);
  };

  return (
    <div className="min-h-screen w-full bg-[#FAFBFF] dark:bg-[#2e3440]">
      <div className="max-w-5xl mx-auto px-2 sm:px-4 lg:px-8 py-2 md:py-4">

        {/* Header */}
        <div className="text-center mb-1 md:mb-3">
          <div className="flex items-center justify-center gap-2 mb-1">
            <h1 className="text-2xl md:text-4xl lg:text-5xl font-semibold text-[#8B9DFF] dark:text-[#88c0d0]">
              Japanese Typewriter
            </h1>

          </div>

          <p className="hidden sm:block text-sm md:text-base text-gray-500 dark:text-[#d8dee9] mb-0.5">
            Practice typing Japanese characters
          </p>
        </div>

        {/* Main content panel */}
        <div className={`p-2 sm:p-4 md:p-6 mb-2 md:mb-4 rounded-xl md:rounded-2xl border shadow-none md:shadow transition-all
          ${isCorrect === true  ? 'bg-[#A8E6CF]/10 dark:bg-[#a3be8c]/10 border-[#A8E6CF]/30 dark:border-[#a3be8c]/30'
          : isCorrect === false ? 'bg-[#FFD3A5]/10 dark:bg-[#d08770]/10 border-[#FFD3A5]/30 dark:border-[#d08770]/30'
          : 'bg-white dark:bg-[#3b4252] border-gray-200/50 dark:border-[#4c566a]/50'}`}
        >
          {currentWord && (
            <>
              {/* Word display row */}
              <div className="relative flex items-center justify-center min-h-[50px] md:min-h-[120px] py-1 md:py-2 mb-2 md:mb-4">

                {/* Practice mode selector - right side */}
                <div className="absolute right-1 md:right-2 top-1/2 -translate-y-1/2 flex flex-col gap-0.5 md:gap-1 z-10">
                  {[
                    { mode: 'words', label: 'Words', icon: '📝' },
                    { mode: 'phrases', label: 'Phrases', icon: '💬' },
                    { mode: 'conjugation', label: 'Conjugation', icon: '🔄' }
                  ].map(({ mode, label, icon }) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPracticeMode(mode as 'words' | 'phrases' | 'conjugation')}
                      className={`flex flex-col items-center gap-0.5 p-0.5 md:p-1 rounded-md transition-all min-w-[24px] md:min-w-[28px] hover:-translate-x-0.5
                        ${practiceMode === mode
                          ? 'bg-[#8B9DFF]/15 dark:bg-[#88c0d0]/15 border border-[#8B9DFF] dark:border-[#88c0d0]'
                          : 'border border-transparent hover:bg-[#8B9DFF]/8 dark:hover:bg-[#88c0d0]/8'}`}
                    >
                      <span className="text-[0.6rem] md:text-xs leading-none">{icon}</span>
                      <span className={`text-[0.45rem] md:text-[0.5rem] leading-tight text-center
                        ${practiceMode === mode ? 'font-semibold text-[#8B9DFF] dark:text-[#88c0d0]' : 'text-gray-500 dark:text-[#d8dee9]'}`}>
                        {label}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Word */}
                <div className="flex flex-col items-center justify-center flex-1">
                  <p
                    className="text-4xl sm:text-5xl md:text-7xl text-center text-gray-700 dark:text-[#eceff4] mb-0.5 md:mb-1 leading-tight"
                    style={{ fontFamily: '"Noto Sans JP", sans-serif' }}
                  >
                    {currentWord.japanese}
                  </p>

                  

                  <p className="text-xs md:text-sm text-gray-500 dark:text-[#d8dee9] mb-2 opacity-80">
                    {currentWord.meaning}
                  </p>

                  {currentWord.type === 'kanji' && (
                    <span className="mb-1 inline-flex items-center px-2 py-0.5 rounded-full text-xs border bg-[#A8B8FF]/10 border-[#A8B8FF] text-[#8B9DFF] dark:bg-[#8fbcbb]/10 dark:border-[#8fbcbb] dark:text-[#88c0d0]">
                      Type the reading ({currentWord.reading})
                    </span>
                  )}

                  {currentWord.type === 'conjugation' && (
                    <span className="mb-1 inline-flex items-center px-2 py-0.5 rounded-full text-xs border bg-[#B8A9FF]/10 border-[#B8A9FF] text-[#B8A9FF] dark:bg-[#81a1c1]/10 dark:border-[#81a1c1] dark:text-[#81a1c1]">
                      {`Type the conjugated form (${currentWord.conjugated})`}
                    </span>
                  )}

                  {showMeaning && (
                    <motion.p
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.5 }}
                      className="text-base md:text-xl text-gray-500 dark:text-[#d8dee9]"
                    >
                      Meaning: {currentWord.meaning}
                    </motion.p>
                  )}
                </div>
              </div>

              {/* Input */}
              <div className="relative mb-2 md:mb-3">
                <label htmlFor="typewriter-input" className="block text-xs md:text-sm text-gray-500 dark:text-[#d8dee9] mb-1">
                  Type your answer
                </label>
                <input
                  id="typewriter-input"
                  ref={inputRef}
                  type="text"
                  value={getCurrentInput()}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                  onCompositionStart={handleCompositionStart}
                  onCompositionEnd={handleCompositionEnd}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  inputMode="text"
                  className="w-full px-3 md:px-4 py-2.5 md:py-3.5 text-xl md:text-3xl lg:text-4xl rounded-xl border-2 bg-white/30 dark:bg-[#2e3440]/30 border-gray-300 dark:border-[#4c566a] text-gray-800 dark:text-[#eceff4] focus:outline-none focus:border-[#8B9DFF] dark:focus:border-[#88c0d0] transition-colors"
                  style={{ fontFamily: '"Noto Sans JP", sans-serif' }}
                />
              </div>

              {/* Action buttons */}
              <div className="flex justify-center gap-2 md:gap-4 mb-2 md:mb-3 flex-wrap">
                <button
                  type="button"
                  onClick={checkAnswer}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 md:px-4 py-1.5 md:py-2 text-xs md:text-sm font-medium bg-[#8B9DFF] dark:bg-[#88c0d0] text-white hover:bg-[#A8B8FF] dark:hover:bg-[#8fbcbb] hover:-translate-y-0.5 transition-all"
                >
                  <CheckCircleIcon className="w-4 h-4" /> Check
                </button>
                <button
                  type="button"
                  onClick={getNewWord}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 md:px-4 py-1.5 md:py-2 text-xs md:text-sm font-medium border border-[#B8A9FF] dark:border-[#81a1c1] text-[#B8A9FF] dark:text-[#81a1c1] hover:bg-[#B8A9FF]/5 dark:hover:bg-[#81a1c1]/5 hover:-translate-y-0.5 transition-all"
                >
                  <ForwardIcon className="w-4 h-4" /> Next
                </button>
                <button
                  type="button"
                  onClick={toggleKeyboardType}
                  className="inline-flex items-center gap-1.5 rounded-xl px-2.5 md:px-3 py-1.5 md:py-2 text-xs md:text-sm font-medium border border-gray-400/40 dark:border-[#d8dee9]/40 text-gray-500 dark:text-[#d8dee9] hover:border-gray-500/60 dark:hover:border-[#d8dee9]/60 hover:-translate-y-0.5 transition-all"
                >
                  <ArrowsRightLeftIcon className="w-4 h-4" />
                  {(keyboardType === 'hiragana' ? 'Katakana' : keyboardType === 'katakana' ? 'Romaji' : 'Hiragana')}
                </button>
              </div>

              {feedback && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.3 }}
                  className={`text-center font-semibold mb-3 text-sm md:text-lg
                    ${isCorrect ? 'text-[#A8E6CF] dark:text-[#a3be8c]' : 'text-[#FFD3A5] dark:text-[#d08770]'}`}
                >
                  {feedback}
                </motion.p>
              )}
            </>
          )}

          {/* Footer row: score + mode chip + controls */}
          <div className="flex justify-between items-center mt-1 md:mt-2 gap-1 flex-nowrap">
            <div className="flex items-center gap-1 md:gap-2 min-w-0 flex-1">
              <div className="flex items-center gap-0.5 min-w-0">
                <TrophyIcon className="w-3.5 h-3.5 md:w-4 md:h-4 text-[#FFB3D1] dark:text-[#b48ead] flex-shrink-0" />
                <span className="text-sm md:text-base font-medium text-gray-700 dark:text-[#eceff4] whitespace-nowrap">{score}</span>
                {achievements.length > 0 && (
                  <span className="inline-flex items-center px-1 py-0.5 rounded-full text-[0.6rem] md:text-[0.65rem] bg-[#FFB3D1]/10 dark:bg-[#b48ead]/10 text-[#FFB3D1] dark:text-[#b48ead] ml-0.5">
                    🏆{achievements.length}
                  </span>
                )}
              </div>

              <span
                className="inline-flex items-center justify-center px-1 md:px-1.5 py-0.5 rounded-full text-xs border bg-[#8B9DFF]/5 dark:bg-[#88c0d0]/5 border-[#8B9DFF]/25 dark:border-[#88c0d0]/25 text-[#8B9DFF] dark:text-[#88c0d0] min-w-[24px] md:min-w-[28px] h-[18px] md:h-[22px]"
                style={{
                  fontFamily: keyboardType === 'romaji' ? 'monospace' : '"Noto Sans JP", sans-serif',
                  fontWeight: keyboardType === 'romaji' ? 600 : 400
                }}
              >
                {(keyboardType === 'hiragana' ? 'あ' : keyboardType === 'katakana' ? 'ア' : 'A')}
              </span>
            </div>

            <div className="flex items-center gap-0.5 flex-shrink-0">
              <button
                type="button"
                aria-label="Show instructions"
                onClick={openInstructionsDialog}
                className="p-1 md:p-2 rounded-md text-[#A8B8FF] dark:text-[#8fbcbb] hover:bg-[#8B9DFF]/10 dark:hover:bg-[#88c0d0]/10 transition-colors"
              >
                <InformationCircleIcon className="w-4 h-4 md:w-5 md:h-5" />
              </button>
              <button
                type="button"
                aria-label={showKeyboard ? 'Hide keyboard' : 'Show keyboard'}
                onClick={() => setShowKeyboard(!showKeyboard)}
                className={`p-1 md:p-2 rounded-md transition-colors hover:bg-gray-500/10 dark:hover:bg-[#d8dee9]/10
                  ${showKeyboard ? 'text-[#8B9DFF] dark:text-[#88c0d0]' : 'text-gray-500 dark:text-[#d8dee9]'}`}
              >
                <ComputerDesktopIcon className="w-4 h-4 md:w-5 md:h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Virtual keyboard */}
        {showKeyboard && (
          <div className="mx-0 sm:mx-auto max-w-full sm:max-w-5xl bg-[#FAFBFF]/70 dark:bg-[#2e3440]/70 rounded-2xl p-2 sm:p-3 md:p-6 mb-2 shadow-sm dark:shadow-md">
            {keyboardType === 'romaji' ? (
              <div className="flex flex-col items-center gap-1 sm:gap-2">
                {ROMAJI_KEYBOARD.map((row, rowIndex) => (
                  <div key={rowIndex} className="flex flex-row justify-center">
                    {row.map((char, charIndex) => (
                      <button key={`${rowIndex}-${charIndex}`} type="button" onClick={() => addCharacter(char)} className={kbBtn}>
                        {char.toUpperCase()}
                      </button>
                    ))}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => addCharacter(' ')}
                  className={`${kbBtn} !min-w-[140px] sm:!min-w-[200px] md:!min-w-[240px] mt-1 sm:mt-2`}
                >
                  Space
                </button>
              </div>
            ) : (
              /* Japanese kana keyboard */
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 justify-center gap-1 sm:gap-2 md:gap-4">
                {(keyboardType === 'hiragana' ? HIRAGANA : KATAKANA).map((row, rowIndex) => (
                  <div key={rowIndex} className="flex flex-row flex-nowrap justify-center">
                    {row.map((char, charIndex) => (
                      <button key={`${rowIndex}-${charIndex}`} type="button" onClick={() => addCharacter(char)} className={kbBtn}>
                        {char}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {/* Backspace / Clear */}
            <div className="mt-3 sm:mt-4 text-center flex justify-center gap-3 sm:gap-4">
              <button
                type="button"
                onClick={handleBackspace}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium bg-gray-500/10 dark:bg-[#d8dee9]/10 text-gray-600 dark:text-[#d8dee9] hover:bg-gray-500/20 dark:hover:bg-[#d8dee9]/20 transition-colors"
              >
                ⌫ Backspace
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium bg-gray-500/10 dark:bg-[#d8dee9]/10 text-gray-600 dark:text-[#d8dee9] hover:bg-gray-500/20 dark:hover:bg-[#d8dee9]/20 transition-colors"
              >
                <XMarkIcon className="w-4 h-4" /> Clear
              </button>
            </div>
          </div>
        )}

        {/* Achievement modal */}
        {showAchievementDialog && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="absolute inset-0 bg-black/50 dark:bg-black/70" onClick={() => setShowAchievementDialog(false)} />
            <div className="relative bg-white dark:bg-[#3b4252] rounded-2xl p-6 sm:p-8 text-center max-w-sm mx-4 shadow-2xl">
              {newAchievement && (
                <motion.div
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.5, type: 'spring' }}
                >
                  <div className="text-6xl mb-3">{newAchievement.icon}</div>
                  <p className="text-lg font-semibold text-[#8B9DFF] dark:text-[#88c0d0] mb-1">Achievement Unlocked!</p>
                  <p className="text-base font-medium text-gray-800 dark:text-[#eceff4] mb-1">{newAchievement.name}</p>
                  <p className="text-sm text-gray-500 dark:text-[#d8dee9] mb-4">{newAchievement.description}</p>
                  <button
                    type="button"
                    onClick={() => setShowAchievementDialog(false)}
                    className="px-6 py-2 rounded-xl bg-[#8B9DFF] dark:bg-[#88c0d0] text-white text-sm font-medium hover:bg-[#A8B8FF] dark:hover:bg-[#8fbcbb] transition-colors"
                  >
                    Continue
                  </button>
                </motion.div>
              )}
            </div>
          </div>
        )}

        {/* Instructions modal */}
        {isDialogOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="absolute inset-0 bg-black/50 dark:bg-black/70" onClick={closeInstructionsDialog} />
            <div className="relative bg-white dark:bg-[#3b4252] rounded-2xl max-w-2xl w-full mx-4 shadow-2xl max-h-[90vh] flex flex-col">
              <div className="px-4 sm:px-6 py-4 border-b border-gray-200 dark:border-[#4c566a]">
                <h2 className="text-lg sm:text-xl font-semibold text-[#8B9DFF] dark:text-[#88c0d0]">
                  How to Use the Japanese Typewriter
                </h2>
              </div>

              <div className="px-4 sm:px-6 py-4 overflow-y-auto flex-1 text-sm text-gray-700 dark:text-[#d8dee9] space-y-4">
                <p>
                  <strong>Welcome!</strong> This tool helps you practice typing Japanese characters.
                  
                </p>

                <div>
                  <p className="font-semibold text-[#8B9DFF] dark:text-[#88c0d0] mb-1">Basic Usage:</p>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>Choose your practice mode: Words, Phrases, or Conjugation.</li>
                    <li>You&apos;ll see Japanese content displayed based on your chosen mode.</li>
                    {(
                      <>
                        <li>For kanji words, type the reading shown in parentheses.</li>
                        <li>For conjugation practice, type the conjugated form shown.</li>
                      </>
                    )}
                    <li>Press &quot;Check&quot; to see if you&apos;re correct.</li>
                    <li>Press &quot;Next&quot; to move to another item.</li>
                    <li>Earn achievements as you practice!</li>
                  </ul>
                </div>

                <div>
                  <p className="font-semibold text-[#8B9DFF] dark:text-[#88c0d0] mb-1">Input Methods:</p>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><strong>Direct typing:</strong> Use the on-screen keyboard to click characters.</li>
                    <li><strong>Japanese Romanization:</strong> Type romaji (e.g., &quot;ka&quot; → か, &quot;tsu&quot; → つ) for automatic conversion.</li>
                    <li><strong>Keyboard Switching:</strong> Use the toggle button to change input methods.</li>
                  </ul>
                </div>

                <div>
                  <p className="font-semibold text-[#8B9DFF] dark:text-[#88c0d0] mb-1">Practice Modes:</p>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><strong>Words:</strong> Practice individual vocabulary words in hiragana, katakana, and kanji.</li>
                    <li><strong>Phrases:</strong> Learn common Japanese expressions and greetings.</li>
                    <li><strong>Conjugation:</strong> Practice verb and adjective conjugations.</li>
                  </ul>
                </div>

                

                <div>
                  <p className="font-semibold text-[#8B9DFF] dark:text-[#88c0d0] mb-1">Achievements:</p>
                  <p>Unlock achievements by reaching score milestones, trying different input modes, and exploring various practice modes.</p>
                </div>
              </div>

              <div className="px-4 sm:px-6 py-3 border-t border-gray-200 dark:border-[#4c566a] flex justify-end">
                <button
                  type="button"
                  onClick={closeInstructionsDialog}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-[#8B9DFF] dark:text-[#88c0d0] hover:bg-[#8B9DFF]/10 dark:hover:bg-[#88c0d0]/10 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
