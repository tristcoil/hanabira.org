"use client";

import React from 'react';
import { useState, useEffect, useCallback } from 'react';
import { 
  FiSearch, FiStar, FiBook, FiBookmark, 
  FiInfo, FiHeart, FiList,
  FiEdit, FiVolume2, FiChevronDown,
  FiChevronRight, FiX
} from 'react-icons/fi';
import { useUser } from '@/lib/localUser';
import { getTokens, makeAuthenticatedRequest, Tokens } from '@/utils/api';
import KanjiCollectionCard from '@/components/KanjiCollectionCard';
import { useKnownKanji } from '@/features/coverage/useKnownKanji';
import { KANJI_STATE_META, kanjiStateLabel, kanjiStatusOf } from '@/features/coverage/kanjiState';
import { useLexemeStates } from '@/features/knowledge/useLexemeStates';
import WordStateDot from '@/components/knowledge/WordStateDot';

// API Interfaces
interface KanjiApiResponse {
  literal: string;
  readings: { type: string; value: string }[];
  meanings: string[];
  radicals: { type: string; value: string }[];
  stroke_count: string;
  grade: string;
  jlpt_level: string;
  frequency: string;
  unicode: string;
}

interface RadicalInfo {
  radical: string;
  meaning: string;
}


interface VocabularyApiResponse {
  original: string;
  hiragana: string;
  englishTranslations: string[];
}

interface ReadingVocabItem {
  word: string;
  reading: string;
  meaning: string;
  sentence: string;
  romaji: string;
  translation: string;
}

type ReadingVocab = { on: ReadingVocabItem[]; kun: ReadingVocabItem[] };

interface KanjiData {
  character: string;
  meaning: string;
  jlptLevel: string; // e.g., 'N5', 'N4', 'N3', etc.
  sublevel: string; // e.g., 'part1', 'part2', etc.
  radicals: { character: string; meaning: string }[];
  mnemonic: string;
  onYomi: string[];
  kunYomi: string[];
  vocabulary: {
    word: string;
    reading: string;
    meaning: string;
    example: string;
    translation: string;
  }[];
}

// Simple lists of kanji by JLPT level and sublevel - easy to update manually
// N5 kanji (Basic level) - approx. 100 kanji total
const n5KanjiChars = {
  'part1': ['学', '本'], // Basic strokes and common characters
  'part2': ['文'],      // Common nouns and everyday objects
  'part3': ['話'],      // Daily activities and communication
  'part4': []          // School terms and education
};

// N4 kanji (Basic to lower intermediate) - approx. 300 kanji total
const n4KanjiChars = {
  'part1': ['字'],      // Common concepts and general terms
  'part2': ['語'],      // Descriptive terms and attributes
  'part3': [],         // Locations and directions
  'part4': []          // Actions and movements
};

// N3 kanji (Lower intermediate) - approx. 650 kanji total
const n3KanjiChars = {
  'part1': [],         // Abstract concepts and ideas
  'part2': [],         // Business and workplace terms
  'part3': [],         // Nature and environment
  'part4': ['漢']       // Technology and cultural terms
};

// N2 kanji (Upper intermediate) - approx. 1000 kanji total
const n2KanjiChars = {
  'part1': ['議'],      // Formal language and official terms
  'part2': [],         // Specialized fields and technical terms
  'part3': [],         // Complex concepts and abstract ideas
  'part4': []          // Literary terms and academic concepts
};

// N1 kanji (Advanced) - approx. 2000 kanji total
const n1KanjiChars = {
  'part1': ['校', '長'], // Government, politics, and institutions
  'part2': [],          // Academic and research terminology
  'part3': [],          // Literary expressions and formal writing
  'part4': []           // Rare usage and specialized fields
};

// Kanji data repository - contains detailed information for each kanji
const kanjiDataRepository: {[key: string]: Omit<KanjiData, 'jlptLevel'>} = {
  '学': {
    character: '学',
    meaning: 'study, learning, science',
    sublevel: 'part1',
    radicals: [
      { character: '冖', meaning: 'cover' },
      { character: '子', meaning: 'child' }
    ],
    mnemonic: 'A child under a roof studying represents learning.',
    onYomi: ['ガク (gaku)'],
    kunYomi: ['まな(ぶ) (mana(bu))'],
    vocabulary: [
      {
        word: '学校',
        reading: 'がっこう',
        meaning: 'school',
        example: '私は学校に行きます。',
        translation: 'I go to school.'
      },
      {
        word: '科学',
        reading: 'かがく',
        meaning: 'science',
        example: '科学は彼女の得意科目です。',
        translation: 'Science is her strong subject.'
      }
    ]
  },
  '本': {
    character: '本',
    meaning: 'book, present, main, origin, true',
    sublevel: 'part1',
    radicals: [
      { character: '木', meaning: 'tree' }
    ],
    mnemonic: 'Books are made from trees.',
    onYomi: ['ホン (hon)'],
    kunYomi: ['もと (moto)'],
    vocabulary: [
      {
        word: '本当',
        reading: 'ほんとう',
        meaning: 'truth, reality',
        example: 'それは本当ですか？',
        translation: 'Is that true?'
      },
      {
        word: '日本',
        reading: 'にほん',
        meaning: 'Japan',
        example: '私は日本に住んでいます。',
        translation: 'I live in Japan.'
      }
    ]
  },
  '文': {
    character: '文',
    meaning: 'sentence, literature, style, art',
    sublevel: 'part2',
    radicals: [
      { character: '文', meaning: 'sentence' }
    ],
    mnemonic: 'The character looks like a person with open arms expressing ideas.',
    onYomi: ['ブン (bun)', 'モン (mon)'],
    kunYomi: ['ふみ (fumi)'],
    vocabulary: [
      {
        word: '文化',
        reading: 'ぶんか',
        meaning: 'culture',
        example: '日本の文化に興味があります。',
        translation: 'I am interested in Japanese culture.'
      },
      {
        word: '文字',
        reading: 'もじ',
        meaning: 'letter, character',
        example: 'この文字はなんと読みますか？',
        translation: 'How do you read this character?'
      }
    ]
  },
  '話': {
    character: '話',
    meaning: 'talk, speak, story',
    sublevel: 'part3',
    radicals: [
      { character: '言', meaning: 'speech' },
      { character: '舌', meaning: 'tongue' }
    ],
    mnemonic: 'Speech comes from the tongue.',
    onYomi: ['ワ (wa)'],
    kunYomi: ['はな(す) (hana(su))'],
    vocabulary: [
      {
        word: '電話',
        reading: 'でんわ',
        meaning: 'telephone',
        example: '電話番号を教えてください。',
        translation: 'Please tell me your phone number.'
      },
      {
        word: '会話',
        reading: 'かいわ',
        meaning: 'conversation',
        example: '日本語で会話をしましょう。',
        translation: 'Let\'s have a conversation in Japanese.'
      }
    ]
  },
  '語': {
    character: '語',
    meaning: 'language, word, speech',
    sublevel: 'part2',
    radicals: [
      { character: '言', meaning: 'speech' },
      { character: '吾', meaning: 'I, self' }
    ],
    mnemonic: 'Words come from our own speech.',
    onYomi: ['ゴ (go)'],
    kunYomi: ['かた(る) (kata(ru))'],
    vocabulary: [
      {
        word: '日本語',
        reading: 'にほんご',
        meaning: 'Japanese language',
        example: '日本語を勉強しています。',
        translation: 'I am studying Japanese.'
      },
      {
        word: '英語',
        reading: 'えいご',
        meaning: 'English language',
        example: '彼は英語が上手です。',
        translation: 'He is good at English.'
      }
    ]
  },
  '字': {
    character: '字',
    meaning: 'character, letter, word',
    sublevel: 'part1',
    radicals: [
      { character: '宀', meaning: 'roof' },
      { character: '子', meaning: 'child' }
    ],
    mnemonic: 'A child under a roof learning to write characters.',
    onYomi: ['ジ (ji)'],
    kunYomi: ['あざ (aza)'],
    vocabulary: [
      {
        word: '漢字',
        reading: 'かんじ',
        meaning: 'kanji, Chinese character',
        example: '漢字を書くのが難しいです。',
        translation: 'Writing kanji is difficult.'
      },
      {
        word: '文字',
        reading: 'もじ',
        meaning: 'letter, character',
        example: 'この文字は何と読みますか？',
        translation: 'How do you read this character?'
      }
    ]
  },
  '漢': {
    character: '漢',
    meaning: 'Chinese character, China',
    sublevel: 'part4',
    radicals: [
      { character: '氵', meaning: 'water' },
      { character: '廴', meaning: 'stretching' },
      { character: '口', meaning: 'mouth' }
    ],
    mnemonic: 'Water flowing far reaching the mouth represents the spread of Chinese culture.',
    onYomi: ['カン (kan)'],
    kunYomi: [],
    vocabulary: [
      {
        word: '漢字',
        reading: 'かんじ',
        meaning: 'kanji, Chinese character',
        example: 'この漢字の読み方を覚えています。',
        translation: 'I remember how to read this kanji.'
      },
      {
        word: '漢文',
        reading: 'かんぶん',
        meaning: 'Chinese classics',
        example: '大学で漢文を勉強しています。',
        translation: 'I\'m studying Chinese classics at university.'
      }
    ]
  },
  '議': {
    character: '議',
    meaning: 'deliberation, discussion, consideration',
    sublevel: 'part1',
    radicals: [
      { character: '言', meaning: 'speech' },
      { character: '義', meaning: 'justice' }
    ],
    mnemonic: 'Combining "speech" and "justice" signifies a discussion to reach justice.',
    onYomi: ['ギ (gi)'],
    kunYomi: ['None'],
    vocabulary: [
      {
        word: '会議',
        reading: 'かいぎ',
        meaning: 'meeting, conference',
        example: '明日は重要な会議があります。',
        translation: 'There is an important meeting tomorrow.'
      },
      {
        word: '議論',
        reading: 'ぎろん',
        meaning: 'argument, discussion',
        example: '彼らはその問題について議論した。',
        translation: 'They discussed the problem.'
      },
      {
        word: '議員',
        reading: 'ぎいん',
        meaning: 'member of Diet, congress, or parliament',
        example: '彼女は議員に選ばれました。',
        translation: 'She was elected as a Diet member.'
      }
    ]
  }
};

// Combine all kanji lists with their appropriate JLPT levels
const kanjiData: KanjiData[] = [
  // Process N5 kanji
  ...Object.entries(n5KanjiChars).flatMap(([sublevel, chars]) => 
    chars.map(char => {
      // If the kanji has details in our repository, use them and override the sublevel
      // Otherwise, create a minimal placeholder with just the character
      if (kanjiDataRepository[char]) {
        return { ...kanjiDataRepository[char], jlptLevel: 'N5', sublevel };
      } else {
        return {
          character: char,
          meaning: 'Loading...',
          jlptLevel: 'N5',
          sublevel,
          radicals: [],
          mnemonic: '',
          onYomi: [],
          kunYomi: [],
          vocabulary: []
        };
      }
    })
  ),
  // Process N4 kanji
  ...Object.entries(n4KanjiChars).flatMap(([sublevel, chars]) => 
    chars.map(char => {
      if (kanjiDataRepository[char]) {
        return { ...kanjiDataRepository[char], jlptLevel: 'N4', sublevel };
      } else {
        return {
          character: char,
          meaning: 'Loading...',
          jlptLevel: 'N4',
          sublevel,
          radicals: [],
          mnemonic: '',
          onYomi: [],
          kunYomi: [],
          vocabulary: []
        };
      }
    })
  ),
  // Process N3 kanji
  ...Object.entries(n3KanjiChars).flatMap(([sublevel, chars]) => 
    chars.map(char => {
      if (kanjiDataRepository[char]) {
        return { ...kanjiDataRepository[char], jlptLevel: 'N3', sublevel };
      } else {
        return {
          character: char,
          meaning: 'Loading...',
          jlptLevel: 'N3',
          sublevel,
          radicals: [],
          mnemonic: '',
          onYomi: [],
          kunYomi: [],
          vocabulary: []
        };
      }
    })
  ),
  // Process N2 kanji
  ...Object.entries(n2KanjiChars).flatMap(([sublevel, chars]) => 
    chars.map(char => {
      if (kanjiDataRepository[char]) {
        return { ...kanjiDataRepository[char], jlptLevel: 'N2', sublevel };
      } else {
        return {
          character: char,
          meaning: 'Loading...',
          jlptLevel: 'N2',
          sublevel,
          radicals: [],
          mnemonic: '',
          onYomi: [],
          kunYomi: [],
          vocabulary: []
        };
      }
    })
  ),
  // Process N1 kanji
  ...Object.entries(n1KanjiChars).flatMap(([sublevel, chars]) => 
    chars.map(char => {
      if (kanjiDataRepository[char]) {
        return { ...kanjiDataRepository[char], jlptLevel: 'N1', sublevel };
      } else {
        return {
          character: char,
          meaning: 'Loading...',
          jlptLevel: 'N1',
          sublevel,
          radicals: [],
          mnemonic: '',
          onYomi: [],
          kunYomi: [],
          vocabulary: []
        };
      }
    })
  )
];

// Map JLPT level to file path
const jlptFilePaths = {
  N5: '/japanese/drawing/tanos_kanji_N5.txt',
  N4: '/japanese/drawing/tanos_kanji_N4.txt',
  N3: '/japanese/drawing/tanos_kanji_N3.txt',
  N2: '/japanese/drawing/tanos_kanji_N2.txt',
  N1: '/japanese/drawing/tanos_kanji_N1.txt',
};

// Helper to distribute a level's kanji into sublevels using the static structure
const distributeKanjiToSublevels = (level: string, kanjiChars: string[]): { [key: string]: string[] } => {
  const levelCharMap = {
    'N5': n5KanjiChars,
    'N4': n4KanjiChars,
    'N3': n3KanjiChars,
    'N2': n2KanjiChars,
    'N1': n1KanjiChars
  } as const;
  const sublevelGroups = levelCharMap[level as keyof typeof levelCharMap] || {};
  const sublevels: { [key: string]: string[] } = {};
  Object.keys(sublevelGroups).forEach((sublevel) => sublevels[sublevel] = []);
  // First assign known
  Object.entries(sublevelGroups).forEach(([sublevel, chars]) => {
    (chars as string[]).forEach((char) => {
      if (kanjiChars.includes(char)) sublevels[sublevel].push(char);
    });
  });
  // Distribute the rest evenly
  const assigned = new Set(Object.values(sublevels).flat());
  const remaining = kanjiChars.filter((c) => !assigned.has(c));
  const keys = Object.keys(sublevels);
  if (keys.length > 0) {
    remaining.forEach((char, i) => {
      const key = keys[i % keys.length];
      sublevels[key].push(char);
    });
  }
  return sublevels;
};

export default function KanjiDashboardV2() {
  const [selectedKanji, setSelectedKanji] = useState<KanjiData>(kanjiData[0]);
  // Unified portal kanji knowledge (flashcards + drawing) - tints
  // picker tiles/rows and badges the selected kanji. Null when anonymous.
  const knownKanji = useKnownKanji();
  const kanjiStatus = (ch: string) => kanjiStatusOf(knownKanji, ch);
  // Same label as the kanji page pill: the flashcard stage.
  const kanjiStatusLabel = (ch: string): string | null => kanjiStateLabel(knownKanji, ch);
  const [searchTerm, setSearchTerm] = useState('');
  const [favoriteKanji, setFavoriteKanji] = useState<string[]>([]);
  const [kanjiApiData, setKanjiApiData] = useState<KanjiApiResponse | null>(null);
  const [radicalApiData, setRadicalApiData] = useState<RadicalInfo[]>([]);
  const [vocabApiData, setVocabApiData] = useState<VocabularyApiResponse[]>([]);
  // The learner's state of each vocabulary row's word, one batched read.
  const vocabWords = React.useMemo(
    () =>
      vocabApiData.length > 0
        ? vocabApiData.map((v) => v.original)
        : (selectedKanji.vocabulary ?? []).map((v) => v.word),
    [vocabApiData, selectedKanji],
  );
  const vocabStates = useLexemeStates(vocabWords, 'ja', { flags: true });
  const [svgData, setSvgData] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [isStrokeModalOpen, setIsStrokeModalOpen] = useState<boolean>(false);
  const [expandedLevels, setExpandedLevels] = useState<{[key: string]: boolean}>({
    'N5': true,
    'N4': false,
    'N3': false,
    'N2': false,
    'N1': false
  });
  const [expandedSublevels, setExpandedSublevels] = useState<{[key: string]: boolean}>({});
  const [activeLevelFilter, setActiveLevelFilter] = useState<string | null>(null);
  const [activeSubLevelFilter, setActiveSubLevelFilter] = useState<string | null>(null);
  const [loadedMeanings, setLoadedMeanings] = useState<{[key: string]: string[]}>({});
  const [loadingMeanings, setLoadingMeanings] = useState<boolean>(false);
  // State for loaded kanji per JLPT level
  const [jlptKanji, setJlptKanji] = useState<{[level: string]: string[]}>({});
  // Cache: level -> sublevel -> characters, computed right after load
  const [distributedLevelChars, setDistributedLevelChars] = useState<{[level: string]: {[sub: string]: string[]}}>({});
  const { user } = useUser();
  const [tokens, setTokens] = useState<Tokens>({ idToken: '', accessToken: '' });
  const [generatingMnemonic, setGeneratingMnemonic] = useState(false);
  const [mnemonicCache, setMnemonicCache] = useState<{ [char: string]: string }>({});
  // State to hold search results
  const [searchResults, setSearchResults] = useState<KanjiData[]>([]);
  // LLM vocab-by-reading state
  const [readingVocab, setReadingVocab] = useState<ReadingVocab | null>(null);
  const [generatingReadingVocab, setGeneratingReadingVocab] = useState(false);
  const [readingVocabCache, setReadingVocabCache] = useState<{ [char: string]: ReadingVocab }>({});
  // Mobile sidebar open/close state (closed by default on small screens)
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Effect to get session tokens on user change
  useEffect(() => {
    getTokens(setTokens).catch(() => {});
  }, [user]);

  // Function to load kanji for a JLPT level
  const loadKanjiForLevel = useCallback(async (level: string): Promise<string[]> => {
    if (jlptKanji[level]) return jlptKanji[level]; // Already loaded
    try {
      const resp = await fetch(jlptFilePaths[level as keyof typeof jlptFilePaths]);
      if (!resp.ok) throw new Error('Failed to fetch kanji file');
      const text = await resp.text();
      const kanjiList = text.split('\n').map((k) => k.trim()).filter(Boolean);
      setJlptKanji((prev) => ({ ...prev, [level]: kanjiList }));
      // Also compute and cache the sublevel distribution immediately
      const distributed = distributeKanjiToSublevels(level, kanjiList);
      setDistributedLevelChars((prev) => ({ ...prev, [level]: distributed }));
      return kanjiList;
    } catch (err) {
      console.error(`Error loading kanji for level ${level}:`, err);
      setJlptKanji((prev) => ({ ...prev, [level]: [] }));
      setDistributedLevelChars((prev) => ({ ...prev, [level]: distributeKanjiToSublevels(level, []) }));
      return [];
    }
  }, [jlptKanji]);

  // When a JLPT level is expanded, load its kanji if not already loaded
  useEffect(() => {
    Object.entries(expandedLevels).forEach(([level, expanded]) => {
      if (expanded && !jlptKanji[level]) {
        loadKanjiForLevel(level);
      }
    });
  }, [expandedLevels, jlptKanji, loadKanjiForLevel]);

  // Helper to get kanji for a level (from state)
  const getKanjiForLevel = (level: string) => {
    return jlptKanji[level] || [];
  };

  // Label for kanji count per level: show '?' until the level is loaded
  const getKanjiCountLabel = (level: string): string => {
    const list = jlptKanji[level];
    return Array.isArray(list) ? String(list.length) : '?';
  };

  // Enhanced search function for finding kanji by character, meaning, or reading
  const searchKanji = (term: string) => {
    if (!term.trim()) return [];
    
    const normalizedTerm = term.toLowerCase().trim();
    return kanjiData.filter(kanji => 
      kanji.character === normalizedTerm ||
      kanji.meaning.toLowerCase().includes(normalizedTerm) ||
      kanji.onYomi.some(on => on.toLowerCase().includes(normalizedTerm)) ||
      kanji.kunYomi.some(kun => kun.toLowerCase().includes(normalizedTerm))
    );
  };


  // Update search results when searchTerm changes
  useEffect(() => {
    if (searchTerm.trim()) {
      const results = searchKanji(searchTerm);
      setSearchResults(results);
    } else {
      setSearchResults([]);
    }
  }, [searchTerm]);

  // Function to fetch kanji data from backend API
  const fetchKanjiData = useCallback(async (character: string) => {
    try {
      setLoading(true);
      const response = await fetch(`/d-api/v1/kanji/${encodeURIComponent(character)}`);
      if (!response.ok) throw new Error('Failed to fetch kanji data');
      const data = await response.json();
      setKanjiApiData(data);
      // Update meaning if needed, based on current selectedKanji safely
      if (data && Array.isArray(data.meanings) && data.meanings.length > 0) {
        setSelectedKanji(prev => {
          if (prev.character === character && prev.meaning === 'Loading...') {
            return { ...prev, meaning: data.meanings.join(', ') };
          }
          return prev;
        });
        setLoadedMeanings(prev => ({
          ...prev,
          [character]: data.meanings,
        }));
      }
      setLoading(false);
      return data;
    } catch (error) {
      console.error('Error fetching kanji data:', error);
      setLoading(false);
      return null;
    }
  }, []);

  // Function to fetch radical information
  const fetchRadicalInfo = async (character: string) => {
    try {
      const response = await fetch('/d-api/v1/radical-info', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ kanjiList: character }),
      });
      if (!response.ok) throw new Error('Failed to fetch radical info');
      const data = await response.json();
      if (data && data.length > 0 && data[0].radicals) {
        setRadicalApiData(data[0].radicals);
        return data[0].radicals;
      }
      return [];
    } catch (error) {
      console.error('Error fetching radical info:', error);
      return [];
    }
  };

  // Function to fetch vocabulary data
  const fetchVocabularyData = async (words: string[]) => {
    try {
      const vocabPromises = words.map(async (word) => {
        const response = await fetch(`/d-api/v1/simple-vocabulary/${encodeURIComponent(word)}`);
        if (!response.ok) throw new Error(`Failed to fetch vocabulary data for ${word}`);
        return response.json();
      });
      
      const vocabData = await Promise.all(vocabPromises);
      setVocabApiData(vocabData);
      return vocabData;
    } catch (error) {
      console.error('Error fetching vocabulary data:', error);
      return [];
    }
  };

  // Function to fetch SVG data for kanji stroke order
  const fetchSvgData = async (character: string) => {
    try {
      const response = await fetch(`/d-api/v1/kvg/${encodeURIComponent(character)}`);
      if (!response.ok) throw new Error('Failed to fetch SVG data');
      const data = await response.text();
      setSvgData(data);
      return data;
    } catch (error) {
      console.error('Error fetching SVG data:', error);
      return '';
    }
  };

  // Function to fetch meanings for multiple kanji characters
  const fetchKanjiMeanings = async (characters: string[]) => {
    try {
      setLoading(true);
      
      // Batch process the kanji to avoid too many parallel requests
      const batchSize = 10;
      const batchedResults = [];
      
      for (let i = 0; i < characters.length; i += batchSize) {
        const batch = characters.slice(i, i + batchSize);
        const batchPromises = batch.map(async (char) => {
          try {
            const response = await fetch(`/d-api/v1/kanji/${encodeURIComponent(char)}`);
            if (!response.ok) throw new Error(`Failed to fetch kanji data for ${char}`);
            const data = await response.json();
            return { character: char, meanings: data.meanings, success: true };
          } catch (error) {
            console.error(`Error fetching data for ${char}:`, error);
            return { character: char, success: false };
          }
        });
        
        const results = await Promise.all(batchPromises);
        batchedResults.push(...results);
      }
      
      setLoading(false);
      return batchedResults;
    } catch (error) {
      console.error('Error fetching kanji meanings:', error);
      setLoading(false);
      return [];
    }
  };

  // Load all data when selected kanji changes
  useEffect(() => {
    const loadAllData = async () => {
      setLoading(true);
      const character = selectedKanji.character;

      // Reset LLM reading-based vocabulary when kanji changes
      setReadingVocab(readingVocabCache[character] ?? null);
      setGeneratingReadingVocab(false);

      // Always fetch kanji data from API to get the most up-to-date information
      const kanjiData = await fetchKanjiData(character);
      // Fetch radical information
      await fetchRadicalInfo(character);
      // Handle vocabulary for kanji without hardcoded data
      let words: string[] = [];
      if (selectedKanji.vocabulary && selectedKanji.vocabulary.length > 0) {
        // If we have hardcoded vocabulary, use it
        words = selectedKanji.vocabulary.map(v => v.word);
      } else if (kanjiData && kanjiData.examples) {
        // If API returned examples, use those
        words = kanjiData.examples;
      } else {
        // Try to find common words with this kanji
        words = [character]; // Just use the kanji itself as fallback
      }
      await fetchVocabularyData(words);
      await fetchSvgData(character);
      setLoading(false);
    };
    loadAllData();
  }, [selectedKanji, fetchKanjiData]);

  // Load meanings for initial level on first render
  useEffect(() => {
    const loadInitialMeanings = async () => {
      if (kanjiByLevels['N5']) {
        const sublevels = getSublevelsForLevel('N5');
        if (sublevels.length > 0) {
          const firstSublevel = sublevels[0];
          const sublevelKey = `N5-${firstSublevel}`;

          const list = await loadKanjiForLevel('N5');

          // Functional update to avoid stale state
          setExpandedSublevels(prev => ({
            ...prev,
            [sublevelKey]: true,
          }));

          const distributed = distributeKanjiToSublevels('N5', list);
          const kanjiChars = (distributed[firstSublevel] || []).slice();

          if (kanjiChars.length > 0) {
            setLoadingMeanings(true);
            const results = await fetchKanjiMeanings(kanjiChars);

            // Functional update to avoid clobbering
            setLoadedMeanings(prev => {
              const newMeanings = { ...prev };
              results.forEach(r => { if (r.success) newMeanings[r.character] = r.meanings; });
              return newMeanings;
            });
            setLoadingMeanings(false);
          }
        }
      }
    };

    loadInitialMeanings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle URL parameter to auto-select kanji
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const kanjiParam = params.get('kanji');
      
      if (kanjiParam) {
        // Try to find the kanji in our data
        const foundKanji = kanjiData.find(k => k.character === kanjiParam);
        
        if (foundKanji) {
          setSelectedKanji(foundKanji);
        } else {
          // If not in hardcoded data, create a minimal kanji object
          const minimalKanji: KanjiData = {
            character: kanjiParam,
            meaning: 'Loading...',
            jlptLevel: 'Unknown',
            sublevel: 'unknown',
            radicals: [],
            mnemonic: '',
            onYomi: [],
            kunYomi: [],
            vocabulary: []
          };
          setSelectedKanji(minimalKanji);
        }
      }
    }
  }, []);

  // Apply styling to SVG when it's loaded into the modal
  useEffect(() => {
    if (isStrokeModalOpen && svgData) {
      // Add a small delay to ensure the SVG is in the DOM
      setTimeout(() => {
        const svgElement = document.querySelector('.kanji-svg-container svg');
        if (svgElement) {
          // Apply styles to make the SVG fill its container
          svgElement.setAttribute('width', '100%');
          svgElement.setAttribute('height', '100%');
          svgElement.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        }
      }, 50);
    }
  }, [isStrokeModalOpen, svgData]);

  // Group kanji by JLPT level and sublevel
  const getKanjiByLevels = () => {
    const levelGroups: {[key: string]: {[key: string]: KanjiData[]}} = {};
    
    // Directly use the sublevel structure already in our kanji lists
    const levelCharLists = {
      'N5': n5KanjiChars,
      'N4': n4KanjiChars,
      'N3': n3KanjiChars,
      'N2': n2KanjiChars,
      'N1': n1KanjiChars
    };
    
    Object.entries(levelCharLists).forEach(([level, sublevelGroups]) => {
      levelGroups[level] = {};
      
      // Process each sublevel
      Object.entries(sublevelGroups).forEach(([sublevel, chars]) => {
        if (!levelGroups[level][sublevel]) {
          levelGroups[level][sublevel] = [];
        }
        
        // Get full kanji data for each character
        chars.forEach(char => {
          // Use data from repository if available, otherwise create a minimal entry
          if (kanjiDataRepository[char]) {
            levelGroups[level][sublevel].push({
              ...kanjiDataRepository[char],
              jlptLevel: level as string,
              sublevel
            });
          } else {
            levelGroups[level][sublevel].push({
              character: char,
              meaning: 'Loading...',
              jlptLevel: level as string,
              sublevel,
              radicals: [],
              mnemonic: '',
              onYomi: [],
              kunYomi: [],
              vocabulary: []
            });
          }
        });
      });
    });
    
    return levelGroups;
  };

  const kanjiByLevels = getKanjiByLevels();
  
  // Get all unique JLPT levels
  const jlptLevels = Object.keys(kanjiByLevels).sort();
  
  // Get all sublevels for a specific JLPT level
  const getSublevelsForLevel = (level: string) => {
    return Object.keys(kanjiByLevels[level] || {}).sort();
  };

  // Utility functions to get kanji directly by level
  const getKanjiByLevel = (level: string): KanjiData[] => {
    // Prefer cached distribution if available
    const distributed = distributedLevelChars[level] || distributeKanjiToSublevels(level, getKanjiForLevel(level));
    const result: KanjiData[] = [];

    Object.entries(distributed).forEach(([sublevel, chars]) => {
      (chars as string[]).forEach((char) => {
        if (kanjiDataRepository[char]) {
          result.push({
            ...kanjiDataRepository[char],
            jlptLevel: level,
            sublevel,
          });
        } else {
          result.push({
            character: char,
            meaning: 'Loading...',
            jlptLevel: level,
            sublevel,
            radicals: [],
            mnemonic: '',
            onYomi: [],
            kunYomi: [],
            vocabulary: [],
          });
        }
      });
    });

    return result;
  };

  // Get kanji by sublevel
  const getKanjiBySublevel = (level: string, sublevel: string): KanjiData[] => {
    const distributed = distributedLevelChars[level];
    const chars = distributed && distributed[sublevel]
      ? distributed[sublevel]
      : distributeKanjiToSublevels(level, getKanjiForLevel(level))[sublevel] || [];

    return chars.map((char) => (
      kanjiDataRepository[char]
        ? { ...kanjiDataRepository[char], jlptLevel: level, sublevel }
        : {
            character: char,
            meaning: 'Loading...',
            jlptLevel: level,
            sublevel,
            radicals: [],
            mnemonic: '',
            onYomi: [],
            kunYomi: [],
            vocabulary: [],
          }
    ));
  };


  // Toggle expansion of a JLPT level
  const toggleLevelExpansion = async (level: string) => {
    const willExpand = !expandedLevels[level];

    // Functional update to avoid stale state
    setExpandedLevels(prev => ({
      ...prev,
      [level]: willExpand,
    }));

    if (willExpand) {
      const sublevels = getSublevelsForLevel(level);
      if (sublevels.length > 0) {
        const firstSublevel = sublevels[0];
        const sublevelKey = `${level}-${firstSublevel}`;

        const list = await loadKanjiForLevel(level);

        // Functional update
        setExpandedSublevels(prev => ({
          ...prev,
          [sublevelKey]: true,
        }));

        const distributed = distributeKanjiToSublevels(level, list);
        const kanjiChars = (distributed[firstSublevel] || [])
          .filter(char => !loadedMeanings[char]);

        if (kanjiChars.length > 0) {
          setLoadingMeanings(true);
          const results = await fetchKanjiMeanings(kanjiChars);

          setLoadedMeanings(prev => {
            const newMeanings = { ...prev };
            results.forEach(r => { if (r.success) newMeanings[r.character] = r.meanings; });
            return newMeanings;
          });
          setLoadingMeanings(false);
        }
      }
    }
  };

  // Toggle expansion of a sublevel
  const toggleSublevelExpansion = async (sublevelKey: string) => {
    const willExpand = !expandedSublevels[sublevelKey];

    // Functional update for toggle
    setExpandedSublevels(prev => ({
      ...prev,
      [sublevelKey]: willExpand,
    }));

    if (willExpand) {
      const [level, sublevel] = sublevelKey.split('-');
      const list = await loadKanjiForLevel(level);
      const distributed = distributeKanjiToSublevels(level, list);
      const kanjiChars = (distributed[sublevel] || [])
        .filter(char => !loadedMeanings[char]);

      if (kanjiChars.length > 0) {
        setLoadingMeanings(true);
        const results = await fetchKanjiMeanings(kanjiChars);

        setLoadedMeanings(prev => {
          const newMeanings = { ...prev };
          results.forEach(r => { if (r.success) newMeanings[r.character] = r.meanings; });
          return newMeanings;
        });
        setLoadingMeanings(false);
      }
    }
  };

  // Set active filters
  const setLevelFilter = async (level: string | null) => {
    setActiveLevelFilter(level);
    setActiveSubLevelFilter(null);

    if (level) {
      const list = await loadKanjiForLevel(level);
      const distributed = distributeKanjiToSublevels(level, list);
      const kanjiChars = Object.values(distributed).flat()
        .filter(char => !loadedMeanings[char]);

      if (kanjiChars.length > 0) {
        setLoadingMeanings(true);
        const results = await fetchKanjiMeanings(kanjiChars);

        setLoadedMeanings(prev => {
          const newMeanings = { ...prev };
          results.forEach(r => { if (r.success) newMeanings[r.character] = r.meanings; });
          return newMeanings;
        });
        setLoadingMeanings(false);
      }
    }
  };


  // Filter kanji based on search term and/or level filters
  const sourceKanjiForFilter: KanjiData[] = activeLevelFilter ? getKanjiByLevel(activeLevelFilter) : kanjiData;
  const filteredKanji = sourceKanjiForFilter.filter(kanji => {
    // Filter by search term
    let matchesSearch = searchTerm === '' || 
      kanji.character.includes(searchTerm);
      
    // Check if the search term matches the meaning from our hardcoded data
    if (!matchesSearch) {
      matchesSearch = kanji.meaning.toLowerCase().includes(searchTerm.toLowerCase());
    }
    
    // Check if the search term matches the meaning from the backend
    if (!matchesSearch && loadedMeanings[kanji.character]) {
      matchesSearch = loadedMeanings[kanji.character].some(meaning => 
        meaning.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }
    
    // Filter by JLPT level and sublevel if active
    const matchesLevel = activeLevelFilter === null || kanji.jlptLevel === activeLevelFilter;
    const matchesSublevel = activeSubLevelFilter === null || 
      (kanji.jlptLevel === activeLevelFilter && kanji.sublevel === activeSubLevelFilter);
    
    return matchesSearch && matchesLevel && (activeSubLevelFilter === null || matchesSublevel);
  });

  // Get color for JLPT level
  const getLevelColor = (level: string) => {
    switch(level) {
      case 'N5': return 'bg-green-100 dark:bg-[#a3be8c]/30 text-green-800 dark:text-[#a3be8c]';
      case 'N4': return 'bg-blue-100 dark:bg-[#5e81ac]/30 text-blue-800 dark:text-[#88c0d0]';
      case 'N3': return 'bg-yellow-100 dark:bg-[#ebcb8b]/30 text-yellow-800 dark:text-[#ebcb8b]';
      case 'N2': return 'bg-orange-100 dark:bg-[#d08770]/30 text-orange-800 dark:text-[#d08770]';
      case 'N1': return 'bg-red-100 dark:bg-[#bf616a]/30 text-red-800 dark:text-[#bf616a]';
      default: return 'bg-gray-100 dark:bg-[#4c566a]/30 text-gray-800 dark:text-[#d8dee9]';
    }
  };

  const getLevelBorderColor = (level: string) => {
    switch(level) {
      case 'N5': return 'border-green-200 dark:border-[#a3be8c]';
      case 'N4': return 'border-blue-200 dark:border-[#5e81ac]';
      case 'N3': return 'border-yellow-200 dark:border-[#ebcb8b]';
      case 'N2': return 'border-orange-200 dark:border-[#d08770]';
      case 'N1': return 'border-red-200 dark:border-[#bf616a]';
      default: return 'border-gray-200 dark:border-[#4c566a]';
    }
  };

  const toggleFavorite = (character: string) => {
    if (favoriteKanji.includes(character)) {
      setFavoriteKanji(favoriteKanji.filter(k => k !== character));
    } else {
      setFavoriteKanji([...favoriteKanji, character]);
    }
  };

  // Export kanji data as JSON file
  const exportKanjiData = (levelFilter?: string) => {
    let dataToExport;
    
    if (levelFilter) {
      dataToExport = getKanjiByLevel(levelFilter);
    } else {
      dataToExport = kanjiData;
    }
    
    const dataStr = JSON.stringify(dataToExport, null, 2);
    const dataUri = `data:application/json;charset=utf-8,${encodeURIComponent(dataStr)}`;
    
    const exportFileDefaultName = levelFilter 
      ? `kanji-data-${levelFilter}-${new Date().toISOString().slice(0, 10)}.json` 
      : `kanji-data-all-${new Date().toISOString().slice(0, 10)}.json`;
    
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
  };


  const playAudio = (text: string) => {
    // Play audio from the jitendex audio API
    const playJitendexAudio = async (word: string) => {
      try {
        // The filename format would be based on your backend implementation
        const filename = `${encodeURIComponent(word)}.mp3`;
        const audio = new Audio(`/d-api/v1/audio/${filename}`);
        
        // Add error handling to log failures
        audio.onerror = () => {
          console.log(`Failed to play audio for: ${word}`);
        };
        
        await audio.play();
      } catch (error) {
        console.error("Error playing Jitendex audio:", error);
      }
    };
    
    // Play audio from API without fallback
    playJitendexAudio(text);
  };

  // Generate mnemonic for the selected kanji
  const generateMnemonic = async () => {
    try {
      if (!tokens.idToken) {
        return;
      }
      const character = selectedKanji.character;

      // Serve from cache if available
      if (mnemonicCache[character]) {
        setSelectedKanji(prev => ({ ...prev, mnemonic: mnemonicCache[character] }));
        return;
      }

      setGeneratingMnemonic(true);

      // Meanings: prefer API meanings, then loaded meanings, else fallback
      const meanings = (kanjiApiData?.meanings?.length ? kanjiApiData.meanings :
        (loadedMeanings[character]?.length ? loadedMeanings[character] :
          (selectedKanji.meaning ? selectedKanji.meaning.split(',').map(s => s.trim()) : [])));

      // Radicals: prefer API radicals, else preset
      const radicalsPayload = (radicalApiData && radicalApiData.length > 0)
        ? radicalApiData.map(r => ({ character: r.radical || '', meaning: r.meaning || '' }))
        : (selectedKanji.radicals || []).map(r => ({ character: r.character, meaning: r.meaning }));

      // Readings: prefer API readings, else from selectedKanji arrays
      const onReadings = (kanjiApiData?.readings || [])
        .filter(r => r.type === 'ja_on')
        .map(r => r.value);
      const kunReadings = (kanjiApiData?.readings || [])
        .filter(r => r.type === 'ja_kun')
        .map(r => r.value);

      const readings = {
        on: onReadings.length ? onReadings : (selectedKanji.onYomi || []).map(s => s.split(' ')[0]),
        kun: kunReadings.length ? kunReadings : (selectedKanji.kunYomi || []).map(s => s.split(' ')[0])
      };

      const payload = {
        kanji: character,
        meanings,
        radicals: radicalsPayload,
        readings
      };

      const data = await makeAuthenticatedRequest(
        'POST',
        '/llm-api/v1/kanji-mnemonic',
        tokens.idToken,
        payload
      );

      const newMnemonic: string = data?.mnemonic || data?.story || 'No mnemonic generated.';
      setMnemonicCache(prev => ({ ...prev, [character]: newMnemonic }));
      setSelectedKanji(prev => ({ ...prev, mnemonic: newMnemonic }));
    } catch (e) {
      console.error('Error generating mnemonic:', e);
      alert('Failed to generate mnemonic. Please try again.');
    } finally {
      setGeneratingMnemonic(false);
    }
  };

  // Generate reading-based vocabulary and example sentences
  const generateReadingVocab = async () => {
    try {
      if (!tokens.idToken) {
        return;
      }
      const character = selectedKanji.character;

      // Serve from cache if available
      if (readingVocabCache[character]) {
        setReadingVocab(readingVocabCache[character]);
        return;
      }

      setGeneratingReadingVocab(true);

      // Meanings: prefer API meanings, then loaded meanings, else fallback
      const meanings = (kanjiApiData?.meanings?.length ? kanjiApiData.meanings :
        (loadedMeanings[character]?.length ? loadedMeanings[character] :
          (selectedKanji.meaning ? selectedKanji.meaning.split(',').map(s => s.trim()) : [])));

      // Readings: prefer API readings, else from selectedKanji arrays
      const onReadings = (kanjiApiData?.readings || [])
        .filter(r => r.type === 'ja_on')
        .map(r => r.value);
      const kunReadings = (kanjiApiData?.readings || [])
        .filter(r => r.type === 'ja_kun')
        .map(r => r.value);

      const readings = {
        on: onReadings.length ? onReadings : (selectedKanji.onYomi || []).map(s => s.split(' ')[0]),
        kun: kunReadings.length ? kunReadings : (selectedKanji.kunYomi || []).map(s => s.split(' ')[0])
      };

      const payload = {
        kanji: character,
        meanings,
        readings,
        jlptLevel: selectedKanji.jlptLevel
      };

      const data = await makeAuthenticatedRequest(
        'POST',
        '/llm-api/v1/kanji-reading-vocab',
        tokens.idToken,
        payload
      );

      const result: ReadingVocab = {
        on: Array.isArray(data?.on) ? data.on : [],
        kun: Array.isArray(data?.kun) ? data.kun : []
      };

      setReadingVocabCache(prev => ({ ...prev, [character]: result }));
      setReadingVocab(result);
    } catch (e) {
      console.error('Error generating reading-based vocabulary:', e);
      alert('Failed to generate vocabulary. Please try again.');
    } finally {
      setGeneratingReadingVocab(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* Header */}
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex justify-between items-center">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">Hanabira</h1>
            <div className="flex items-center space-x-4">
              {/* Mobile: Open sidebar button */}
              <button
                onClick={() => setIsSidebarOpen(true)}
                className="inline-flex items-center px-3 py-1 border border-gray-300 dark:border-[#4c566a] rounded text-sm text-gray-700 dark:text-[#d8dee9] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] md:hidden"
                aria-label="Open kanji list"
              >
                <FiList className="mr-2" /> Kanji List
              </button>
              {/* Desktop buttons */}
              <button
                onClick={() => exportKanjiData()}
                className="hidden sm:inline-flex items-center px-3 py-1 border border-transparent text-xs font-medium rounded shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
              >
                Export All Kanji
              </button>
              <div className="hidden md:flex space-x-2">
                {jlptLevels.map(level => (
                  <button
                    key={level}
                    onClick={() => setLevelFilter(activeLevelFilter === level ? null : level)}
                    className={`inline-flex items-center px-2.5 py-1.5 rounded-md text-sm font-medium 
                      ${activeLevelFilter === level 
                        ? getLevelColor(level) + ' ring-2 ring-offset-1' 
                        : 'bg-white dark:bg-[#434c5e] border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]'}`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Backdrop for mobile sidebar */}
        {isSidebarOpen && (
          <div
            className="fixed inset-0 bg-black/40 dark:bg-black/60 z-30 lg:hidden"
            onClick={() => setIsSidebarOpen(false)}
            aria-hidden="true"
          />
        )}
        <div className="flex flex-col lg:flex-row gap-8">
          {/* Kanji List (Sidebar) */}
          <div className={`w-full lg:w-1/4 ${isSidebarOpen ? 'block' : 'hidden'} lg:block`}>
            <div className={`bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden ${isSidebarOpen ? 'fixed inset-0 z-40 h-full overflow-y-auto lg:static lg:h-auto lg:overflow-visible' : ''}`}>
              <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] relative">
                <h3 className="text-lg font-medium leading-6 text-gray-900 dark:text-[#eceff4] flex items-center">
                  <FiList className="mr-2" />
                  Kanji List
                  {loadingMeanings && <span className="ml-2 text-sm text-blue-500 dark:text-[#88c0d0]">Loading meanings...</span>}
                </h3>
                {/* Mobile close button inside sidebar header */}
                <button
                  onClick={() => setIsSidebarOpen(false)}
                  className="lg:hidden absolute top-4 right-4 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                  aria-label="Close kanji list"
                >
                  <FiX />
                </button>
                <div className="mt-2 relative rounded-md shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <FiSearch className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
                  </div>
                  <input
                    type="text"
                    className="focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0] block w-full pl-10 pr-12 sm:text-sm border-gray-300 dark:border-[#4c566a] rounded-md py-2 bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1]"
                    placeholder="Search kanji, meaning, or reading"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                  {searchTerm && (
                    <button 
                      className="absolute inset-y-0 right-0 pr-3 flex items-center"
                      onClick={() => setSearchTerm('')}
                    >
                      <span className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-500 dark:hover:text-[#88c0d0]">×</span>
                    </button>
                  )}
                </div>
              </div>
              
              {/* Active filters display */}
              {(activeLevelFilter || searchTerm) && (
                <div className="px-4 py-2 bg-gray-50 dark:bg-[#2e3440] border-b border-gray-200 dark:border-[#4c566a]">
                  <div className="flex flex-wrap items-center gap-2">
                    {activeLevelFilter && (
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getLevelColor(activeLevelFilter)}`}>
                        {activeLevelFilter}
                        {activeSubLevelFilter && ` (${activeSubLevelFilter})`}
                        <button 
                          onClick={() => {
                            setActiveLevelFilter(null); 
                            setActiveSubLevelFilter(null);
                          }}
                          className="ml-1.5 text-gray-400 dark:text-gray-300 hover:text-gray-600 dark:hover:text-gray-100"
                        >
                          ×
                        </button>
                      </span>
                    )}
                    {searchTerm && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 dark:bg-[#5e81ac]/30 text-indigo-800 dark:text-[#eceff4]">
                        Search: {searchTerm}
                        <button 
                          onClick={() => setSearchTerm('')}
                          className="ml-1.5 text-gray-400 dark:text-gray-300 hover:text-gray-600 dark:hover:text-gray-100"
                        >
                          ×
                        </button>
                      </span>
                    )}
                    {(activeLevelFilter || searchTerm) && (
                      <button 
                        onClick={() => {
                          setActiveLevelFilter(null);
                          setActiveSubLevelFilter(null);
                          setSearchTerm('');
                        }}
                        className="text-xs flex items-center text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                      >
                        <FiX className="mr-1" /> Clear all
                      </button>
                    )}
                  </div>
                </div>
              )}
              
              <div className="max-h-[calc(100vh-250px)] overflow-y-auto">
                {/* Search Results Section */}
                {searchResults.length > 0 && searchTerm && (
                  <div className="px-4 py-3 border-b border-gray-200 dark:border-[#4c566a]">
                    <h3 className="text-sm font-medium text-gray-700 dark:text-[#d8dee9] mb-2">
                      Search Results ({searchResults.length})
                    </h3>
                    <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2">
                      {searchResults.map((kanji) => (
                        <button
                          key={kanji.character}
                          className={`flex flex-col items-center justify-center p-2 rounded border transition-colors ${
                            selectedKanji.character === kanji.character
                              ? 'bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-300 dark:border-[#5e81ac] hover:bg-gray-50 dark:hover:bg-[#434c5e]'
                              : kanjiStatus(kanji.character) === 'known'
                                ? 'bg-green-50 dark:bg-[#a3be8c]/15 border-green-200 dark:border-[#a3be8c]/40 hover:bg-green-100 dark:hover:bg-[#a3be8c]/25'
                                : kanjiStatus(kanji.character) === 'learning'
                                  ? 'bg-yellow-50 dark:bg-[#ebcb8b]/10 border-yellow-200 dark:border-[#ebcb8b]/40 hover:bg-yellow-100 dark:hover:bg-[#ebcb8b]/20'
                                  : 'border-gray-200 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#434c5e]'
                          }`}
                          onClick={() => setSelectedKanji(kanji)}
                        >
                          <span className="text-2xl mb-1 dark:text-[#eceff4]">{kanji.character}</span>
                          <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{kanji.jlptLevel}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                
                {/* Show JLPT levels when no filter is active */}
                {!activeLevelFilter && !searchTerm && (
                  <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
                    {jlptLevels.map((level) => (
                      <div key={level} className={`border-l-4 ${getLevelBorderColor(level)}`}>
                        <button
                          onClick={() => toggleLevelExpansion(level)}
                          className="w-full px-4 py-3 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-[#434c5e]"
                        >
                          <div className="flex items-center">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${getLevelColor(level)}`}>
                              {level}
                            </span>
                            <span className="ml-2 text-sm text-gray-500 dark:text-[#81a1c1]">
                              {getKanjiCountLabel(level)} kanji
                            </span>
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                exportKanjiData(level);
                              }}
                              className="ml-3 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] cursor-pointer"
                            >
                              Export
                            </span>
                          </div>
                          <span className="text-gray-400 dark:text-[#81a1c1]">
                            {expandedLevels[level] ? <FiChevronDown /> : <FiChevronRight />}
                          </span>
                        </button>
                        
                        {/* Show sublevels when level is expanded */}
                        {expandedLevels[level] && (
                          <div className="bg-gray-50 dark:bg-[#2e3440]">
                            {getSublevelsForLevel(level).map((sublevel) => {
                              const sublevelKey = `${level}-${sublevel}`;
                              // Use dynamically loaded kanji distributed into sublevels
                              const kanjiInSublevel = getKanjiBySublevel(level, sublevel);
                              
                              return (
                                <div key={sublevelKey} className="border-t border-gray-100 dark:border-[#4c566a]">
                                  <button
                                    onClick={() => toggleSublevelExpansion(sublevelKey)}
                                    className="w-full px-4 py-2 flex items-center justify-between hover:bg-gray-100 dark:hover:bg-[#434c5e]"
                                  >
                                    <div className="flex items-center">
                                      <span className="text-sm text-gray-600 dark:text-[#d8dee9] ml-4">
                                        {sublevel} ({kanjiInSublevel.length})
                                      </span>
                                    </div>
                                    <span className="text-gray-400 dark:text-[#81a1c1]">
                                      {expandedSublevels[sublevelKey] ? <FiChevronDown /> : <FiChevronRight />}
                                    </span>
                                  </button>
                                  
                                  {/* Show kanji list when sublevel is expanded */}
                                  {expandedSublevels[sublevelKey] && (
                                    <div className="pl-8 pr-4 py-2 divide-y divide-gray-100 dark:divide-[#4c566a]">
                                      {kanjiInSublevel.map((kanji) => (
                                        <button
                                          key={kanji.character}
                                          onClick={() => setSelectedKanji(kanji)}
                                          className={`w-full py-2 flex items-center justify-between rounded ${
                                            selectedKanji.character === kanji.character
                                              ? 'bg-indigo-50 dark:bg-[#5e81ac]/30 hover:bg-gray-100 dark:hover:bg-[#434c5e]'
                                              : kanjiStatus(kanji.character) === 'known'
                                                ? 'bg-green-50 dark:bg-[#a3be8c]/15 hover:bg-green-100 dark:hover:bg-[#a3be8c]/25'
                                                : kanjiStatus(kanji.character) === 'learning'
                                                  ? 'bg-yellow-50 dark:bg-[#ebcb8b]/10 hover:bg-yellow-100 dark:hover:bg-[#ebcb8b]/20'
                                                  : 'hover:bg-gray-100 dark:hover:bg-[#434c5e]'
                                          }`}
                                        >
                                          <div className="flex items-center">
                                            <span className="text-xl mr-2 dark:text-[#eceff4]">{kanji.character}</span>
                                            <span className="text-xs text-gray-500 dark:text-[#81a1c1] truncate max-w-[120px]">
                                              {loadedMeanings[kanji.character] 
                                                ? loadedMeanings[kanji.character].join(', ') 
                                                : kanji.meaning}
                                            </span>
                                          </div>
                                          <span 
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              toggleFavorite(kanji.character);
                                            }}
                                            className="text-gray-400 dark:text-[#81a1c1] hover:text-yellow-500 dark:hover:text-[#ebcb8b] cursor-pointer"
                                          >
                                            <FiStar 
                                              className={favoriteKanji.includes(kanji.character) ? "fill-yellow-400 text-yellow-400 dark:fill-[#ebcb8b] dark:text-[#ebcb8b]" : ""} 
                                            />
                                          </span>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                            
                            {/* Show all button for this level */}
                            <button
                              onClick={() => setLevelFilter(level)}
                              className="w-full px-4 py-2 text-left text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/20"
                            >
                              View all {level} kanji →
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                
                {/* Show filtered kanji list when search or filter is active */}
                {(!!searchTerm || !!activeLevelFilter) && (
                  <ul className="divide-y divide-gray-200 dark:divide-[#4c566a]">
                    {filteredKanji.length === 0 ? (
                      <li className="px-4 py-4 text-center text-gray-500 dark:text-[#81a1c1]">
                        No kanji found matching your criteria
                      </li>
                    ) : (
                      filteredKanji.map((kanji) => (
                        <li key={kanji.character}>
                          <button
                            onClick={() => setSelectedKanji(kanji)}
                            className={`w-full px-4 py-3 flex items-center justify-between ${
                              selectedKanji.character === kanji.character
                                ? 'bg-indigo-50 dark:bg-[#5e81ac]/30 hover:bg-gray-50 dark:hover:bg-[#434c5e]'
                                : kanjiStatus(kanji.character) === 'known'
                                  ? 'bg-green-50 dark:bg-[#a3be8c]/15 hover:bg-green-100 dark:hover:bg-[#a3be8c]/25'
                                  : kanjiStatus(kanji.character) === 'learning'
                                    ? 'bg-yellow-50 dark:bg-[#ebcb8b]/10 hover:bg-yellow-100 dark:hover:bg-[#ebcb8b]/20'
                                    : 'hover:bg-gray-50 dark:hover:bg-[#434c5e]'
                            }`}
                          >
                            <div className="flex items-center">
                              <span className="text-2xl mr-3 dark:text-[#eceff4]">{kanji.character}</span>
                              <div className="flex flex-col">
                                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">
                                  {loadedMeanings[kanji.character] 
                                    ? loadedMeanings[kanji.character].join(', ') 
                                    : kanji.meaning}
                                </span>
                                <span className={`text-xs ${getLevelColor(kanji.jlptLevel)} px-1.5 py-0.5 rounded mt-1 inline-block w-fit`}>
                                  {kanji.jlptLevel} ({kanji.sublevel})
                                </span>
                              </div>
                            </div>
                            <span 
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(kanji.character);
                              }}
                              className="text-gray-400 dark:text-[#81a1c1] hover:text-yellow-500 dark:hover:text-[#ebcb8b] cursor-pointer"
                            >
                              <FiStar 
                                className={favoriteKanji.includes(kanji.character) ? "fill-yellow-400 text-yellow-400 dark:fill-[#ebcb8b] dark:text-[#ebcb8b]" : ""} 
                              />
                            </span>
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </div>
              
              {/* Favorites quick access */}
              {favoriteKanji.length > 0 && (
                <div className="px-4 py-3 bg-gray-50 dark:bg-[#2e3440] border-t border-gray-200 dark:border-[#4c566a]">
                  <h4 className="text-sm font-medium text-gray-700 dark:text-[#d8dee9] mb-2">Favorites</h4>
                  <div className="flex flex-wrap gap-2">
                    {favoriteKanji.map((character) => {
                      const kanji = kanjiData.find(k => k.character === character);
                      return kanji && (
                        <button
                          key={character}
                          onClick={() => setSelectedKanji(kanji)}
                          className={`w-8 h-8 flex items-center justify-center rounded-md text-lg
                            ${selectedKanji.character === character
                              ? 'bg-indigo-100 dark:bg-[#5e81ac]/40 text-indigo-800 dark:text-[#eceff4]'
                              : kanjiStatus(character) === 'known'
                                ? 'bg-green-50 dark:bg-[#a3be8c]/20 border border-green-200 dark:border-[#a3be8c]/40 hover:bg-green-100 dark:hover:bg-[#a3be8c]/30'
                                : kanjiStatus(character) === 'learning'
                                  ? 'bg-yellow-50 dark:bg-[#ebcb8b]/15 border border-yellow-200 dark:border-[#ebcb8b]/40 hover:bg-yellow-100 dark:hover:bg-[#ebcb8b]/25'
                                  : 'bg-white dark:bg-[#3b4252] border border-gray-300 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#434c5e]'}`}
                        >
                          {character}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Kanji Details */}
          <div className="w-full lg:w-3/4">
            <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
              <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
                <div className="flex justify-between items-center">
                  <h3 className="text-lg font-medium leading-6 text-gray-900 dark:text-[#eceff4] flex items-center">
                    <FiInfo className="mr-2" />
                    Kanji Details
                    {loading && <span className="ml-2 text-sm text-blue-500 dark:text-[#88c0d0]">Loading data...</span>}
                  </h3>
                  <button 
                    onClick={() => toggleFavorite(selectedKanji.character)}
                    className="flex items-center text-sm text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0]"
                  >
                    <FiHeart 
                      className={`mr-1 ${favoriteKanji.includes(selectedKanji.character) ? "fill-red-400 text-red-400 dark:fill-[#bf616a] dark:text-[#bf616a]" : ""}`} 
                    />
                    {favoriteKanji.includes(selectedKanji.character) ? 'Favorited' : 'Add to Favorites'}
                  </button>
                </div>
              </div>
              
              <div className="px-4 py-5 sm:p-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Character and Meaning */}
                  <div className="md:col-span-1 flex flex-col items-center justify-center bg-gray-50 dark:bg-[#2e3440] rounded-lg p-6">
                    <div className="text-8xl mb-4 font-bold dark:text-[#eceff4]">{selectedKanji.character}</div>
                    <div className="text-lg text-center text-gray-700 dark:text-[#d8dee9] mb-2">
                      {kanjiApiData ? kanjiApiData.meanings.join(', ') : 
                        loadedMeanings[selectedKanji.character] ? 
                          loadedMeanings[selectedKanji.character].join(', ') : 
                          selectedKanji.meaning}
                    </div>
                    <div className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-sm font-medium mb-4 ${getLevelColor(selectedKanji.jlptLevel)}`}>
                      {selectedKanji.jlptLevel} ({selectedKanji.sublevel})
                    </div>
                    {kanjiStatusLabel(selectedKanji.character) && (
                      <div
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium -mt-2 mb-4 ${
                          KANJI_STATE_META[kanjiStatus(selectedKanji.character) ?? 'queued'].chip
                        }`}
                        title="Your status portal-wide - flashcards and drawing practice"
                      >
                        {kanjiStatusLabel(selectedKanji.character)}
                      </div>
                    )}
                    {/* Button to open stroke order modal */}
                    {svgData && (
                      <button 
                        onClick={() => setIsStrokeModalOpen(true)}
                        className="mt-2 flex items-center justify-center px-4 py-2 border border-gray-300 dark:border-[#4c566a] shadow-sm text-sm font-medium rounded-md text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                      >
                        View Stroke Order
                      </button>
                    )}
                    {/* Display additional info from API */}
                    {kanjiApiData && (
                      <div className="mt-4 w-full">
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="bg-blue-50 dark:bg-[#5e81ac]/30 p-2 rounded">
                            <span className="font-semibold dark:text-[#eceff4]">Strokes:</span> <span className="dark:text-[#d8dee9]">{kanjiApiData.stroke_count}</span>
                          </div>
                          {kanjiApiData.grade && (
                            <div className="bg-green-50 dark:bg-[#a3be8c]/30 p-2 rounded">
                              <span className="font-semibold dark:text-[#eceff4]">Grade:</span> <span className="dark:text-[#d8dee9]">{kanjiApiData.grade}</span>
                            </div>
                          )}
                          {kanjiApiData.jlpt_level && (
                            <div className="bg-purple-50 dark:bg-[#b48ead]/30 p-2 rounded">
                              <span className="font-semibold dark:text-[#eceff4]">JLPT:</span> <span className="dark:text-[#d8dee9]">N{kanjiApiData.jlpt_level}</span>
                            </div>
                          )}
                          {kanjiApiData.frequency && (
                            <div className="bg-yellow-50 dark:bg-[#ebcb8b]/30 p-2 rounded">
                              <span className="font-semibold dark:text-[#eceff4]">Frequency:</span> <span className="dark:text-[#d8dee9]">{kanjiApiData.frequency}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Radicals and Mnemonic */}
                  <div className="md:col-span-2">
                    {/* Radicals */}
                    <div className="mb-6">
                      <h4 className="text-md font-medium text-gray-900 dark:text-[#eceff4] mb-2 flex items-center">
                        <FiBookmark className="mr-2" />
                        Radicals
                      </h4>
                      <div className="flex flex-wrap gap-3">
                        {loading ? (
                          <div className="text-gray-500 dark:text-[#81a1c1]">Loading radicals...</div>
                        ) : radicalApiData.length > 0 ? (
                          radicalApiData.map((radical, idx) => (
                            <div key={idx} className="flex items-center bg-blue-50 dark:bg-[#5e81ac]/30 rounded-md px-3 py-2">
                              <span className="text-xl mr-2 dark:text-[#eceff4]">{radical.radical}</span>
                              <span className="text-sm text-gray-600 dark:text-[#d8dee9]">({radical.meaning})</span>
                            </div>
                          ))
                        ) : selectedKanji.radicals && selectedKanji.radicals.length > 0 ? (
                          selectedKanji.radicals.map((radical, idx) => (
                            <div key={idx} className="flex items-center bg-blue-50 dark:bg-[#5e81ac]/30 rounded-md px-3 py-2">
                              <span className="text-xl mr-2 dark:text-[#eceff4]">{radical.character}</span>
                              <span className="text-sm text-gray-600 dark:text-[#d8dee9]">({radical.meaning})</span>
                            </div>
                          ))
                        ) : (
                          <div className="text-gray-500 dark:text-[#81a1c1]">No radical information available</div>
                        )}
                      </div>
                    </div>

                    <div className="mb-6">
                      <h4 className="text-md font-medium text-gray-900 dark:text-[#eceff4] mb-2 flex items-center justify-between">
                        <span className="flex items-center">
                          <FiBook className="mr-2" />
                          Mnemonic
                        </span>
                        <button
                          onClick={generateMnemonic}
                          disabled={generatingMnemonic}
                          className={`px-3 py-1.5 text-sm rounded-md border ${
                            generatingMnemonic 
                              ? 'bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed' 
                              : 'bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] text-gray-700 dark:text-[#eceff4] border-gray-300 dark:border-[#4c566a]'
                          }`}
                          title="Generate mnemonic for this kanji"
                        >
                          {generatingMnemonic ? 'Generating…' : 'Generate mnemonic'}
                        </button>
                      </h4>
                      {selectedKanji.mnemonic ? (
                        <p className="text-gray-700 dark:text-[#d8dee9] whitespace-pre-wrap">{selectedKanji.mnemonic}</p>
                      ) : (
                        <p className="text-gray-500 dark:text-[#81a1c1] italic">No mnemonic available for this kanji yet</p>
                      )}
                    </div>

                    {/* Readings */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                      <div className="bg-orange-50 dark:bg-[#d08770]/30 rounded-md p-4">
                        <h4 className="text-md font-medium text-gray-900 dark:text-[#eceff4] mb-2">On&#39;yomi</h4>
                        {loading ? (
                          <div className="text-gray-500 dark:text-[#81a1c1]">Loading...</div>
                        ) : (
                          <ul>
                            {kanjiApiData && kanjiApiData.readings 
                              ? kanjiApiData.readings
                                  .filter(r => r.type === 'ja_on')
                                  .map((reading, idx) => (
                                    <li key={idx} className="flex items-center justify-between dark:text-[#d8dee9]">
                                      <span>{reading.value} (on)</span>
                                      <button 
                                        onClick={() => playAudio(reading.value)}
                                        className="text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0]"
                                      >
                                        <FiVolume2 className="h-4 w-4" />
                                      </button>
                                    </li>
                                  ))
                              : selectedKanji.onYomi && selectedKanji.onYomi.length > 0
                                ? selectedKanji.onYomi.map((reading, idx) => (
                                    <li key={idx} className="flex items-center justify-between dark:text-[#d8dee9]">
                                      <span>{reading}</span>
                                      <button 
                                        onClick={() => playAudio(reading.split(' ')[0])}
                                        className="text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0]"
                                      >
                                        <FiVolume2 className="h-4 w-4" />
                                      </button>
                                    </li>
                                  ))
                                : <li className="text-gray-500 dark:text-[#81a1c1] italic">No on&#39;yomi readings available</li>
                            }
                          </ul>
                        )}
                      </div>
                      <div className="bg-green-50 dark:bg-[#a3be8c]/30 rounded-md p-4">
                        <h4 className="text-md font-medium text-gray-900 dark:text-[#eceff4] mb-2">Kun&#39;yomi</h4>
                        {loading ? (
                          <div className="text-gray-500 dark:text-[#81a1c1]">Loading...</div>
                        ) : (
                          <ul>
                            {kanjiApiData && kanjiApiData.readings 
                              ? kanjiApiData.readings
                                  .filter(r => r.type === 'ja_kun')
                                  .map((reading, idx) => (
                                    <li key={idx} className="flex items-center justify-between dark:text-[#d8dee9]">
                                      <span>{reading.value} (kun)</span>
                                      <button 
                                        onClick={() => playAudio(reading.value)}
                                        className="text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0]"
                                      >
                                        <FiVolume2 className="h-4 w-4" />
                                      </button>
                                    </li>
                                  ))
                              : selectedKanji.kunYomi && selectedKanji.kunYomi.length > 0
                                ? selectedKanji.kunYomi.map((reading, idx) => (
                                    <li key={idx} className="flex items-center justify-between dark:text-[#d8dee9]">
                                      <span>{reading}</span>
                                      <button 
                                        onClick={() => playAudio(reading.split(' ')[0])}
                                        className="text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0]"
                                      >
                                        <FiVolume2 className="h-4 w-4" />
                                      </button>
                                    </li>
                                  ))
                                : <li className="text-gray-500 dark:text-[#81a1c1] italic">No kun&#39;yomi readings available</li>
                            }
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* Reading-based Vocabulary (LLM) */}
                    <div className="mb-6">
                      <h4 className="text-md font-medium text-gray-900 dark:text-[#eceff4] mb-2 flex items-center justify-between">
                        <span className="flex items-center">
                          <FiBook className="mr-2" />
                          Reading-based Vocabulary
                        </span>
                        <button
                          onClick={generateReadingVocab}
                          disabled={generatingReadingVocab}
                          className={`px-3 py-1.5 text-sm rounded-md border ${
                            generatingReadingVocab 
                              ? 'bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed' 
                              : 'bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] text-gray-700 dark:text-[#eceff4] border-gray-300 dark:border-[#4c566a]'
                          }`}
                          title="Generate vocabulary using this kanji's readings"
                        >
                          {generatingReadingVocab ? 'Generating…' : 'Generate vocab & examples'}
                        </button>
                      </h4>
                      {readingVocab ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="bg-white dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] rounded-md p-3">
                            <h5 className="text-sm font-semibold text-orange-700 dark:text-[#d08770] mb-2">On&#39;yomi</h5>
                            {readingVocab.on.length === 0 ? (
                              <div className="text-sm text-gray-500 dark:text-[#81a1c1]">No items</div>
                            ) : (
                              <ul className="space-y-2">
                                {readingVocab.on.map((item, idx) => (
                                  <li key={idx} className="text-sm">
                                    <div className="flex items-center justify-between">
                                      <span className="font-medium dark:text-[#eceff4]">{item.word}</span>
                                      <span className="text-gray-500 dark:text-[#81a1c1] ml-2">{item.reading}</span>
                                    </div>
                                    <div className="text-gray-700 dark:text-[#d8dee9]">{item.meaning}</div>
                                    {item.sentence && (
                                      <div className="mt-1 text-gray-700 dark:text-[#d8dee9]">
                                        <div className="border-l-2 border-gray-300 dark:border-[#4c566a] pl-2">{item.sentence}</div>
                                        {item.romaji && <div className="text-xs text-gray-500 dark:text-[#81a1c1] italic">{item.romaji}</div>}
                                        {item.translation && <div className="text-xs text-gray-500 dark:text-[#81a1c1]">{item.translation}</div>}
                                      </div>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                          <div className="bg-white dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] rounded-md p-3">
                            <h5 className="text-sm font-semibold text-green-700 dark:text-[#a3be8c] mb-2">Kun&#39;yomi</h5>
                            {readingVocab.kun.length === 0 ? (
                              <div className="text-sm text-gray-500 dark:text-[#81a1c1]">No items</div>
                            ) : (
                              <ul className="space-y-2">
                                {readingVocab.kun.map((item, idx) => (
                                  <li key={idx} className="text-sm">
                                    <div className="flex items-center justify-between">
                                      <span className="font-medium dark:text-[#eceff4]">{item.word}</span>
                                      <span className="text-gray-500 dark:text-[#81a1c1] ml-2">{item.reading}</span>
                                    </div>
                                    <div className="text-gray-700 dark:text-[#d8dee9]">{item.meaning}</div>
                                    {item.sentence && (
                                      <div className="mt-1 text-gray-700 dark:text-[#d8dee9]">
                                        <div className="border-l-2 border-gray-300 dark:border-[#4c566a] pl-2">{item.sentence}</div>
                                        {item.romaji && <div className="text-xs text-gray-500 dark:text-[#81a1c1] italic">{item.romaji}</div>}
                                        {item.translation && <div className="text-xs text-gray-500 dark:text-[#81a1c1]">{item.translation}</div>}
                                      </div>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className="text-gray-500 dark:text-[#81a1c1] italic">No generated vocabulary yet</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Vocabulary */}
                <div className="mt-8">
                  <h4 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] mb-4 flex items-center">
                    <FiEdit className="mr-2" />
                    Vocabulary
                  </h4>
                  {loading ? (
                    <div className="text-gray-500 dark:text-[#81a1c1] p-4">Loading vocabulary...</div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {vocabApiData && vocabApiData.length > 0 ? (
                        vocabApiData.map((vocab, idx) => (
                          <div key={idx} className="border border-gray-200 dark:border-[#4c566a] rounded-lg overflow-hidden">
                            <div className="bg-indigo-50 dark:bg-[#5e81ac]/30 px-4 py-2 flex justify-between items-center">
                              <div className="flex items-center gap-2 min-w-0">
                                <WordStateDot word={vocab.original} lang="ja" state={vocabStates.get(vocab.original)} dossier />
                                <span className="text-lg font-medium dark:text-[#eceff4]">{vocab.original}</span>
                                <span className="text-sm text-gray-600 dark:text-[#d8dee9]">{vocab.hiragana}</span>
                              </div>
                              <button 
                                onClick={() => playAudio(vocab.original)}
                                className="text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0]"
                              >
                                <FiVolume2 className="h-5 w-5" />
                              </button>
                            </div>
                            <div className="px-4 py-3">
                              <p className="text-sm font-medium text-gray-700 dark:text-[#d8dee9] mb-2">
                                {vocab.englishTranslations?.join(', ') || 'No translation available'}
                              </p>
                            </div>
                          </div>
                        ))
                      ) : selectedKanji.vocabulary && selectedKanji.vocabulary.length > 0 ? (
                        selectedKanji.vocabulary.map((vocab, idx) => (
                          <div key={idx} className="border border-gray-200 dark:border-[#4c566a] rounded-lg overflow-hidden">
                            <div className="bg-indigo-50 dark:bg-[#5e81ac]/30 px-4 py-2 flex justify-between items-center">
                              <div className="flex items-center gap-2 min-w-0">
                                <WordStateDot word={vocab.word} lang="ja" state={vocabStates.get(vocab.word)} dossier />
                                <span className="text-lg font-medium dark:text-[#eceff4]">{vocab.word}</span>
                                <span className="text-sm text-gray-600 dark:text-[#d8dee9]">{vocab.reading}</span>
                              </div>
                              <button 
                                onClick={() => playAudio(vocab.word)}
                                className="text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0]"
                              >
                                <FiVolume2 className="h-5 w-5" />
                              </button>
                            </div>
                            <div className="px-4 py-3">
                              <p className="text-sm font-medium text-gray-700 dark:text-[#d8dee9] mb-2">{vocab.meaning}</p>
                              {vocab.example && (
                                <>
                                  <div className="text-sm text-gray-600 dark:text-[#d8dee9] border-l-2 border-gray-300 dark:border-[#4c566a] pl-3 mb-2">
                                    {vocab.example}
                                  </div>
                                  <div className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
                                    {vocab.translation}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="col-span-full text-gray-500 dark:text-[#81a1c1] bg-gray-50 dark:bg-[#2e3440] p-4 rounded-md">
                          No hard-coded vocabulary examples available for this kanji.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Kanji collection (W5.3) */}
            <div className="mt-8">
              <KanjiCollectionCard />
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-[#3b4252] border-t border-gray-200 dark:border-[#4c566a] mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <p className="text-center text-sm text-gray-500 dark:text-[#81a1c1]">
            © {new Date().getFullYear()} Hanabira - Japanese Learning Platform
          </p>
        </div>
      </footer>

      {/* Stroke Order Modal */}
      {isStrokeModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto" aria-labelledby="modal-title" role="dialog" aria-modal="true">
          <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
            {/* Background overlay */}
            <div className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity" aria-hidden="true" onClick={() => setIsStrokeModalOpen(false)}></div>

            {/* Modal panel */}
            <div className="inline-block align-bottom bg-white dark:bg-[#3b4252] rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-3xl sm:w-full">
              <div className="bg-white dark:bg-[#3b4252] px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
                <div className="sm:flex sm:items-start">
                  <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left w-full">
                    <h3 className="text-lg leading-6 font-medium text-gray-900 dark:text-[#eceff4]" id="modal-title">
                      Stroke Order for {selectedKanji.character}
                    </h3>
                    <div className="mt-4 flex justify-center">
                      <div 
                        dangerouslySetInnerHTML={{ __html: svgData }} 
                        className="w-full h-[500px] mx-auto kanji-svg-container" 
                        style={{ maxWidth: '500px' }}
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="bg-gray-50 dark:bg-[#2e3440] px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse">
                <button
                  type="button"
                  className="mt-3 w-full inline-flex justify-center rounded-md border border-gray-300 dark:border-[#4c566a] shadow-sm px-4 py-2 bg-white dark:bg-[#434c5e] text-base font-medium text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
                  onClick={() => setIsStrokeModalOpen(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
