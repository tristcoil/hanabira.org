"use client";

/**
 * Did you know? (Discover, Japanese learners): one fact about the language,
 * another on request. Every fact was checked; component explanations of
 * kanji are the traditional teaching ones (mnemonics), not etymology claims.
 */

import { useState, useEffect, useCallback } from "react";
import { LightBulbIcon, ArrowPathIcon } from "@heroicons/react/24/outline";
import { iconBtn, inset, muted, tint } from "@/features/dashboard/shared/ui";

interface JapaneseFact {
  text: string;
  category: "kanji" | "word" | "culture" | "grammar" | "fun";
}

const japaneseFacts: JapaneseFact[] = [
  // ═══════════════════════════════════════════
  // KANJI COMPOSITION FACTS
  // ═══════════════════════════════════════════
  { text: "The kanji 森 (mori, forest) is three trees 木 together: one tree 木, a grove 林, a whole forest 森.", category: "kanji" },
  { text: "The kanji 明 (akarui, bright) combines 日 (sun) and 月 (moon) - the two brightest things in the sky.", category: "kanji" },
  { text: "The kanji 休 (yasumu, to rest) shows a person 亻 leaning against a tree 木 - a break in the shade.", category: "kanji" },
  { text: "The kanji 男 (otoko, man) combines 田 (rice field) and 力 (strength): the one who works the fields.", category: "kanji" },
  { text: "The kanji 好 (suki, to like) combines 女 (woman) and 子 (child) - the affection between mother and child.", category: "kanji" },
  { text: "The kanji 岩 (iwa, rock) is 山 (mountain) over 石 (stone): a stone as big as a mountain.", category: "kanji" },
  { text: "The kanji 炎 (honoo, flame) is two fires 火 stacked - when fire meets fire, you get a blaze.", category: "kanji" },
  { text: "The kanji 信 (shin, trust) combines 亻 (person) and 言 (word). Trust is when a person keeps their word.", category: "kanji" },
  { text: "The kanji 鳴 (naku, to cry or chirp) combines 口 (mouth) and 鳥 (bird): the sound a bird makes with its mouth.", category: "kanji" },
  { text: "The kanji 峠 (touge, mountain pass) was made in Japan (国字): a mountain 山 where you go up 上 and then down 下.", category: "kanji" },
  { text: "The kanji 笑 (warau, to laugh) has bamboo 竹 on top and 夭 below - picture bamboo bending like a person doubled over with laughter.", category: "kanji" },
  { text: "The kanji 夢 (yume, dream) has 夕 (evening) at the bottom - dreams come at night.", category: "kanji" },
  { text: "The kanji 雷 (kaminari, thunder) is 雨 (rain) over 田 (field) - thunder rolling across rain-soaked paddies.", category: "kanji" },
  { text: "The kanji 泣 (naku, to cry) shows water 氵 beside a standing person 立: tears running down someone standing up.", category: "kanji" },
  { text: "The kanji 困 (komaru, troubled) shows a tree 木 trapped inside a box 囗, like feeling boxed in with no way out.", category: "kanji" },
  { text: "The kanji 品 (shina, goods) is three mouths 口口口, as if three people were discussing the quality of the products.", category: "kanji" },
  { text: "The kanji 囚 (shuu, prisoner) is a person 人 inside a box 囗: a person enclosed, a captive.", category: "kanji" },
  { text: "The kanji 畑 (hatake, field) was made in Japan from 火 (fire) and 田 (rice paddy) - farmers burned fields to clear them for planting.", category: "kanji" },
  { text: "The kanji 宝 (takara, treasure) has a roof 宀 over 玉 (jewel): precious things kept safe under a roof.", category: "kanji" },
  { text: "The kanji 忘 (wasureru, to forget) combines 亡 (to perish) and 心 (heart, mind) - something lost from the mind.", category: "kanji" },
  { text: "The kanji 思 (omou, to think) puts 田 (field) on top of 心 (heart): thoughts cultivated in the heart like crops in a field.", category: "kanji" },
  { text: "The kanji 鑑 (kagami, a mirror or model) takes 23 strokes, one of the heaviest kanji in everyday use. You'll meet it in 図鑑 (zukan, picture encyclopedia).", category: "kanji" },
  { text: "The kanji 薬 (kusuri, medicine) has the grass radical 艹 on top - most traditional medicines came from plants and herbs.", category: "kanji" },
  { text: "The kanji 親 (oya, parent) combines 立 (stand), 木 (tree) and 見 (see): a parent standing by a tree, watching over their child.", category: "kanji" },
  { text: "The kanji 聞 (kiku, to hear) puts 耳 (ear) inside 門 (gate): pressing your ear to the gate to listen.", category: "kanji" },
  { text: "The kanji 問 (tou, to ask) puts 口 (mouth) inside 門 (gate): speaking through the gate to ask a question.", category: "kanji" },
  { text: "The kanji 間 (ma or aida, space, between) puts 日 (sun) inside 門 (gate): sunlight peeking through a gap between doors.", category: "kanji" },
  { text: "The kanji 闇 (yami, darkness) puts 音 (sound) inside 門 (gate) - in the dark you can only hear what's behind the doors.", category: "kanji" },
  { text: "The kanji 涙 (namida, tears) combines 氵 (water) and 戻 (return): water that keeps returning to your eyes.", category: "kanji" },
  { text: "The kanji 災 (wazawai, disaster) combines 巛 (river) and 火 (fire), two of the most destructive natural forces.", category: "kanji" },
  { text: "The kanji 晴 (hareru, to clear up) combines 日 (sun) and 青 (blue): sun in a blue sky.", category: "kanji" },
  { text: "The kanji 嵐 (arashi, storm) puts 風 (wind) under 山 (mountain) - fierce winds sweeping down the mountainside.", category: "kanji" },
  { text: "The kanji 裏 (ura, back side) hides 里 inside 衣 (clothing). It first meant the lining, the side of a garment you don't see.", category: "kanji" },
  { text: "The word 凹凸 (outotsu, bumps and hollows) looks like what it means: 凹 is concave and 凸 is convex.", category: "kanji" },

  // ═══════════════════════════════════════════
  // WORDS, UNTRANSLATABLE & FASCINATING
  // ═══════════════════════════════════════════
  { text: "木漏れ日 (komorebi) means 'sunlight filtering through the leaves of trees', a word with no single English equivalent.", category: "word" },
  { text: "猫舌 (nekojita, literally 'cat tongue') describes someone who can't handle hot food or drinks.", category: "word" },
  { text: "積ん読 (tsundoku) means buying books and letting them pile up without reading them. We've all been there.", category: "word" },
  { text: "金継ぎ (kintsugi) is the art of repairing broken pottery with gold, embracing the cracks as part of the object's history.", category: "word" },
  { text: "侘び寂び (wabi-sabi) describes finding beauty in imperfection and transience. There's no direct English translation.", category: "word" },
  { text: "生きがい (ikigai) means 'a reason for being' - the thing that gets you out of bed each morning.", category: "word" },
  { text: "もったいない (mottainai) expresses regret over waste: the feeling that something is too good to waste.", category: "word" },
  { text: "懐かしい (natsukashii) describes fondly remembering the past - nostalgia with warmth rather than sadness.", category: "word" },
  { text: "しょうがない (shouganai) means 'it can't be helped' - accepting what you cannot change.", category: "word" },
  { text: "おつかれさま (otsukaresama) roughly means 'you must be tired'. Japanese people say it to acknowledge someone's effort at work.", category: "word" },
  { text: "物の哀れ (mono no aware) means 'the pathos of things' - a gentle sadness at the passing beauty of life, central to Japanese aesthetics.", category: "word" },
  { text: "木枯らし (kogarashi) is the cold wind that blows the last leaves off the trees in late autumn. It signals winter's arrival.", category: "word" },
  { text: "切ない (setsunai) describes a bittersweet ache - not quite sadness, not quite pain, a tightness in the chest that comes from longing.", category: "word" },
  { text: "甘える (amaeru) means to act spoiled, or to lean on someone's goodwill. English has no single word for it.", category: "word" },
  { text: "森林浴 (shinrinyoku, literally 'forest bathing') is the Japanese practice of walking in the forest for health and relaxation.", category: "word" },
  { text: "居留守 (irusu) means pretending not to be home when someone knocks on your door. Japanese has a single word for it.", category: "word" },
  { text: "食い倒れ (kuidaore) means 'to ruin oneself by extravagant eating'. Osaka has long been called 食い倒れの街, the city where people eat themselves broke.", category: "word" },
  { text: "本音 (honne) and 建前 (tatemae) are your true feelings and the face you show in public, a core contrast in Japanese society.", category: "word" },
  { text: "颯爽 (sassou) describes someone moving briskly and looking cool doing it - stylish confidence in motion.", category: "word" },
  { text: "読書の秋 (dokusho no aki) means 'autumn for reading'. Each season has its ideal activity in Japanese culture, and autumn is for books.", category: "word" },
  { text: "口寂しい (kuchisabishii) literally means 'lonely mouth' - eating not because you're hungry but because your mouth feels lonely.", category: "word" },
  { text: "逆ギレ (gyakugire) is when the person who is wrong gets angry at you instead. Japanese coined a word for this everyday annoyance.", category: "word" },
  { text: "空気を読む (kuuki wo yomu, 'to read the air') means understanding the unspoken mood of a situation. KY (空気読めない) is someone who can't.", category: "word" },
  { text: "ぼけっと (boketto) means staring vacantly into space without thinking. Sometimes the best thing to do is just... ぼけっと.", category: "word" },
  { text: "微妙 (bimyou) means 'subtle', but in everyday speech it often means 'meh'. When a friend says 微妙, they're not impressed.", category: "word" },
  { text: "幽玄 (yuugen) describes a profound, mysterious beauty too deep for words. It's a core aesthetic in Noh theater and Japanese poetry.", category: "word" },
  { text: "渋い (shibui) describes a refined, understated coolness - the opposite of flashy. Think aged whiskey, not neon lights.", category: "word" },
  { text: "粋 (iki) means stylish sophistication: the Edo-period ideal of being effortlessly cool and knowing the ways of the world.", category: "word" },
  { text: "三日坊主 (mikka bouzu, 'three-day monk') describes someone who starts things enthusiastically but gives up quickly. We all know one.", category: "word" },

  // ═══════════════════════════════════════════
  // CULTURE & LANGUAGE FACTS
  // ═══════════════════════════════════════════
  { text: "Japanese has three writing systems: hiragana, katakana and kanji. A typical newspaper sentence uses all three.", category: "culture" },
  { text: "The Japanese word for Japan is 日本 (nihon or nippon), meaning 'origin of the sun'. That's why it's called the Land of the Rising Sun.", category: "culture" },
  { text: "There are over 50,000 kanji in existence, but the 2,136 jōyō kanji cover everyday reading in Japan.", category: "culture" },
  { text: "Most Japanese nouns have no plural form: 猫 (neko) can mean one cat or many, and context tells you which. Suffixes like たち exist, mostly for people.", category: "culture" },
  { text: "Japanese uses counter words (助数詞) for flat things, long things, small animals, people and more. There are hundreds, though a few dozen cover daily life.", category: "culture" },
  { text: "お疲れ様 (otsukaresama) and お先に失礼します (osaki ni shitsurei shimasu) are phrases you'll hear in Japanese offices every day.", category: "culture" },
  { text: "Standard Japanese (標準語, hyōjungo) was built on Tokyo speech from the Meiji era on. Before that, speakers from distant regions could struggle to understand each other's dialects.", category: "culture" },
  { text: "さようなら (sayounara) comes from 左様ならば, 'if that is so'. It can sound final, so with friends people usually say またね or じゃあね instead.", category: "culture" },
  { text: "Katakana began as shorthand that Buddhist monks wrote beside Chinese texts to read them in Japanese. Today it's mostly used for loanwords, sound effects and emphasis.", category: "culture" },
  { text: "Japanese children learn hiragana first, then katakana, and start kanji in first grade. By the end of sixth grade they have learned 1,026 kanji.", category: "culture" },
  { text: "There are many ways to say 'I' in Japanese: 私, 僕, 俺, わたくし, あたし, うち... Each one says something about the speaker and the situation.", category: "culture" },
  { text: "Japanese schools teach kanji by grade. First graders learn 80, and by the end of high school students have met all 2,136 jōyō kanji.", category: "culture" },
  { text: "Kansai dialect (関西弁) replaces ない with へん, so 知らない becomes 知らへん. Manzai (漫才) comedy is closely tied to the Kansai dialect.", category: "culture" },
  { text: "Japanese business cards (名刺, meishi) are treated with respect. You receive one with both hands and never write on it in front of the giver.", category: "culture" },
  { text: "In Japanese your family name comes first: 田中太郎 is Tanaka (family) Tarou (given). Western order is mostly used in international contexts.", category: "culture" },
  { text: "Honorific language (敬語, keigo) is traditionally split into three kinds: 尊敬語 (sonkeigo, respectful), 謙譲語 (kenjougo, humble) and 丁寧語 (teineigo, polite).", category: "culture" },
  { text: "Cherry blossom viewing (花見, hanami) matters so much that weather forecasts track the 'cherry blossom front' (桜前線) as the blooms move across Japan.", category: "culture" },
  { text: "Japanese has seasonal greetings you're expected to use. 暑中見舞い (shochuu mimai) is the summer greeting card, sent during the hottest weeks.", category: "culture" },
  { text: "Haiku (俳句) count morae, not syllables: 5-7-5. とうきょう (Tokyo) is two syllables but four morae: と・う・きょ・う.", category: "culture" },
  { text: "The number 4 (四, shi) sounds like 死 (shi, death), so some hospitals and hotels in Japan skip room number 4.", category: "culture" },
  { text: "Haiku use seasonal words (季語, kigo): 蝉 (semi, cicada) means summer, 紅葉 (momiji, red leaves) means autumn.", category: "culture" },
  { text: "Choosing the kanji for a baby's name is an art. Parents weigh meaning, sound, stroke count and even name fortune-telling (姓名判断).", category: "culture" },
  { text: "About 125 million people speak Japanese, nearly all of them in Japan. Its only known relatives are the Ryukyuan languages of Okinawa and nearby islands.", category: "culture" },
  { text: "The word 'manga' (漫画) literally means 'whimsical pictures'. Katsushika Hokusai made it famous with his sketchbooks, the Hokusai Manga, from 1814.", category: "culture" },
  { text: "Japan's literacy rate is close to 99%. Kanji give the meaning at a glance, while kana show the pronunciation.", category: "culture" },
  { text: "Ainu, the indigenous language of Hokkaido, is unrelated to Japanese. It is critically endangered, with very few native speakers left.", category: "culture" },
  { text: "UNESCO lists the Ryukyuan languages of Okinawa (琉球語) as languages in their own right, not dialects of Japanese, and all of them as endangered.", category: "culture" },
  { text: "Most Japanese streets have no names. Addresses go by district and block numbers (番地) instead, so finding a house can be an art form.", category: "culture" },

  // ═══════════════════════════════════════════
  // GRAMMAR INSIGHTS
  // ═══════════════════════════════════════════
  { text: "In Japanese the verb comes at the end. 'I eat sushi' is 私は寿司を食べる (watashi wa sushi wo taberu), literally 'I sushi eat'.", category: "grammar" },
  { text: "Japanese has no articles (a, an, the). Whether 本 means 'a book' or 'the book' depends entirely on context.", category: "grammar" },
  { text: "The particle は is written with the hiragana は (ha) but pronounced 'wa'. It's one of the first things every learner trips over.", category: "grammar" },
  { text: "です (desu) makes a sentence polite. ねこ is 'cat'; ねこです is 'It is a cat', said politely. Politeness is built into the grammar.", category: "grammar" },
  { text: "Japanese verbs have casual, polite and honorific forms, and you choose between them by who you're talking to.", category: "grammar" },
  { text: "The て-form (te-form) is one of the most versatile grammar points - it links actions, makes requests, describes ongoing states and more.", category: "grammar" },
  { text: "Japanese adjectives conjugate like verbs. 高い (takai, expensive) becomes 高くない (takakunai, not expensive) and 高かった (takakatta, was expensive).", category: "grammar" },
  { text: "The particle の (no) is a Swiss Army knife: it shows possession, turns verbs into nouns, asks questions in casual speech and adds explanation or emphasis.", category: "grammar" },
  { text: "In Japanese you can drop the subject entirely. 食べた (tabeta) just means 'ate' - who ate? Context tells you.", category: "grammar" },
  { text: "The difference between は (wa) and が (ga) is one of the trickiest points in Japanese grammar. Even advanced learners debate it.", category: "grammar" },
  { text: "Japanese builds 'can' into the verb: 食べる (to eat) becomes 食べられる (can eat). No separate word needed.", category: "grammar" },
  { text: "The passive (受身形) can also express being troubled by something: 雨に降られた means 'I got rained on' (and I'm not happy about it).", category: "grammar" },
  { text: "~てしまう (te shimau) means doing something completely, often with regret. 食べてしまった = 'I ended up eating it all.' In casual speech: 食べちゃった.", category: "grammar" },
  { text: "~ば and ~たら both mean 'if'. ~ば leans toward general conditions (春になれば花が咲く), while ~たら suits one-off events and can also mean 'when' (家に帰ったら電話する).", category: "grammar" },
  { text: "The volitional form (~よう, ~おう) means 'let's' or 'I'll'. 行こう (ikou) = 'let's go.' Add か: 行こうか = 'shall we go?'", category: "grammar" },
  { text: "~ようにする means 'to make an effort to', while ~ことにする means 'to decide to'. 早く寝るようにする = 'I'll try to go to bed early.'", category: "grammar" },
  { text: "Japanese has no separate future tense. 食べる (taberu) means both 'I eat' and 'I will eat'; time words like 明日 (ashita, tomorrow) make it clear.", category: "grammar" },
  { text: "Double negatives are common in Japanese. 行かないわけではない = 'It's not that I won't go' - in other words, I might go.", category: "grammar" },
  { text: "The conditional なら (nara) is perfect for replying to what someone just said: 'If that's the case, then...' Very conversational.", category: "grammar" },
  { text: "Sentence-ending particles change everything. よ adds assertion, ね seeks agreement, な is self-reflection, and ぞ and ぜ add masculine emphasis.", category: "grammar" },
  { text: "Japanese has a causative form: 食べさせる (tabesaseru) = 'to make or let someone eat.' Combine it with the passive: 食べさせられる = 'to be made to eat.'", category: "grammar" },
  { text: "The ている (te iru) form doesn't always mean '-ing'. 知っている means 'I know' (a state), not 'I am knowing'. Context is everything.", category: "grammar" },
  { text: "~がち (gachi) means 'tend to', usually with a negative nuance. 忘れがち = 'tend to forget.' You rarely use it for good habits.", category: "grammar" },
  { text: "Quoting in Japanese uses と: 彼は「行く」と言った = 'He said \"I'll go.\"' The particle と marks the quotation.", category: "grammar" },

  // ═══════════════════════════════════════════
  // FUN & SURPRISING FACTS
  // ═══════════════════════════════════════════
  { text: "The word 'karaoke' comes from Japanese: 空 (kara, empty) + オーケストラ (ōkesutora, orchestra) = 'empty orchestra.'", category: "fun" },
  { text: "Japanese borrowed パン (pan, bread) from Portuguese, not English. The Portuguese were among the first Europeans in Japan.", category: "fun" },
  { text: "アルバイト (arubaito, part-time job) comes from the German word 'Arbeit' (work). Japanese borrows from many languages.", category: "fun" },
  { text: "ダサい (dasai) means 'uncool' or 'lame'. One popular story says it comes from mocking Saitama as 'Da-Saitama'.", category: "fun" },
  { text: "Emoji (絵文字) is a Japanese word: 絵 (e, picture) + 文字 (moji, character). Shigetaka Kurita's 1999 set for NTT Docomo phones made them famous.", category: "fun" },
  { text: "津波 (tsunami) is Japanese: 津 (tsu, harbor) + 波 (nami, wave). English has used the word since the 1890s.", category: "fun" },
  { text: "先輩 (senpai) and 後輩 (kouhai) don't just mean senior and junior - they define a whole social dynamic of mentorship in Japan.", category: "fun" },
  { text: "The phrase 一期一会 (ichi-go ichi-e) means 'one time, one meeting'. It reminds us that every encounter is unique and should be treasured.", category: "fun" },
  { text: "七転び八起き (nana korobi ya oki) means 'fall seven times, stand up eight' - the classic Japanese motto for perseverance.", category: "fun" },
  { text: "知らぬが仏 (shiranu ga hotoke) means 'not knowing is Buddha' - the Japanese version of 'ignorance is bliss.'", category: "fun" },
  { text: "花より団子 (hana yori dango) means 'dumplings over flowers' - substance over appearance. The manga 花より男子 (Boys Over Flowers) puns on it.", category: "fun" },
  { text: "Japanese onomatopoeia is rich. ゴロゴロ (gorogoro) is thunder rumbling or lounging around; ピカピカ (pikapika) is sparkling. Pikachu's name comes from ピカ.", category: "fun" },
  { text: "ありがとう (arigatou, thank you) comes from 有り難い (arigatai), 'rare, hard to come by' - gratitude for something precious.", category: "fun" },
  { text: "Japanese even has a word for the sound of silence: シーン (shiin). Manga uses it to show an awkward or empty silence.", category: "fun" },
  { text: "The days of the week are named after the sun, the moon and five planets: 月 (Moon), 火 (Mars), 水 (Mercury), 木 (Jupiter), 金 (Venus), 土 (Saturn), 日 (Sun).", category: "fun" },
  { text: "サボる (saboru, to skip or slack off) comes from the French word 'sabotage'. Even slacking off has a stylish origin.", category: "fun" },
  { text: "ランドセル (randoseru, school backpack) comes from the Dutch word 'ransel'. Japanese kids often use the same leather backpack for all six years of elementary school.", category: "fun" },
  { text: "カステラ (kasutera, sponge cake) comes from the Portuguese 'pão de Castela'. It has been a Japanese favorite since the 1500s.", category: "fun" },
  { text: "過労死 (karoushi, death from overwork) has been adopted into English as 'karoshi', a sign of how intense Japanese work culture can be.", category: "fun" },
  { text: "ズボン (zubon, trousers) comes from the French 'jupon' (petticoat). Somewhere along the way, a petticoat became pants.", category: "fun" },
  { text: "猫の手も借りたい (neko no te mo karitai) means 'I'd even borrow a cat's paws' - so busy that even a cat's help would be welcome.", category: "fun" },
  { text: "馬の耳に念仏 (uma no mimi ni nenbutsu) means 'Buddhist prayers in a horse's ear', the Japanese equivalent of 'pearls before swine.'", category: "fun" },
  { text: "猿も木から落ちる (saru mo ki kara ochiru) means 'even monkeys fall from trees.' Nobody's perfect, not even experts.", category: "fun" },
  { text: "蛙の子は蛙 (kaeru no ko wa kaeru) means 'a frog's child is a frog', the Japanese equivalent of 'the apple doesn't fall far from the tree.'", category: "fun" },
  { text: "二兎を追う者は一兎をも得ず (nito wo ou mono wa itto wo mo ezu) means 'one who chases two rabbits catches neither.' Focus on one thing.", category: "fun" },
  { text: "案ずるより産むが易し (anzuru yori umu ga yasushi) means 'giving birth is easier than worrying about it' - doing it is less scary than you think.", category: "fun" },
  { text: "The kanji 轟 (as in 轟く, todoroku, to roar) is three carts 車 piled up - the thunder of many wheels.", category: "fun" },
  { text: "Tokyo Tower (東京タワー) opened in 1958. Part of its steel came from scrapped U.S. tanks used in the Korean War.", category: "fun" },
  { text: "ツンデレ (tsundere: cold on the outside, warm on the inside) was coined online around 2002 and is now in Japanese dictionaries.", category: "fun" },
  { text: "和製英語 (wasei eigo) means 'Japanese-made English'. Words like サラリーマン (salaryman) and ノートパソコン (notebook PC, a laptop) sound English but aren't used that way in English.", category: "fun" },
  { text: "The English word 'tycoon' comes from 大君 (taikun), a title used for the shogun in dealings with foreign powers.", category: "fun" },
  { text: "マジ (maji, 'seriously?!') is short for 真面目 (majime, serious). It became everyday slang in the 1980s.", category: "fun" },
  { text: "やばい (yabai) originally meant 'dangerous', but young people now use it for everything: amazing, terrible, delicious, scary. Context is everything.", category: "fun" },
  { text: "The word 引きこもり (hikikomori) describes people who withdraw from society and stay home. It's now used worldwide.", category: "fun" },
  { text: "天ぷら (tempura) probably comes from Portuguese, either 'tempero' (seasoning) or 'têmporas' (fasting days without meat). Portuguese missionaries and traders brought the frying technique.", category: "fun" },
  { text: "Rice balls (おにぎり, onigiri) go back a long way: archaeologists have found a carbonized rice ball about 2,000 years old.", category: "fun" },
  { text: "お邪魔します (ojama shimasu, 'I'm intruding') is what you say when entering someone's home. Being polite about intruding is built into the language.", category: "fun" },
  { text: "居酒屋 (izakaya) literally means 'stay-drink-shop': 居 (stay), 酒 (alcohol) and 屋 (shop), a place to sit and drink.", category: "fun" },
  { text: "Bento (弁当, lunch box) culture runs deep. Some parents spend hours making character bentos (キャラ弁) for their kids.", category: "fun" },
  { text: "Blood type personality theory (血液型性格分類) is a popular belief in Japan: type A organized, type B creative, type O confident, type AB eccentric.", category: "fun" },
  { text: "もったいない (勿体無い, mottainai) became a global environmental slogan thanks to Kenyan Nobel Peace Prize laureate Wangari Maathai.", category: "fun" },
  { text: "Japanese has dozens of words for rain: 小雨 (light rain), 大雨 (heavy rain), 霧雨 (misty rain), 狐の嫁入り ('the fox's wedding', a sun shower) and many more.", category: "fun" },
  { text: "改善 (kaizen, continuous improvement) became a global business word, central to the Toyota Production System.", category: "fun" },
];

const categoryStyle: Record<JapaneseFact["category"], { className: string; label: string }> = {
  kanji: { className: tint.info, label: "Kanji" },
  word: { className: "bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]", label: "Word" },
  culture: { className: tint.warning, label: "Culture" },
  grammar: { className: tint.success, label: "Grammar" },
  fun: { className: "bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]", label: "Fun fact" },
};

export default function DidYouKnowWidget() {
  const [currentFact, setCurrentFact] = useState<JapaneseFact | null>(null);
  const [isSpinning, setIsSpinning] = useState(false);
  const [fadeIn, setFadeIn] = useState(false);

  const pickRandomFact = useCallback(() => {
    const randomIndex = Math.floor(Math.random() * japaneseFacts.length);
    return japaneseFacts[randomIndex];
  }, []);

  // Pick a fact on mount
  useEffect(() => {
    setCurrentFact(pickRandomFact());
    // Small delay to trigger fade-in animation
    const timer = setTimeout(() => setFadeIn(true), 50);
    return () => clearTimeout(timer);
  }, [pickRandomFact]);

  const handleRefresh = () => {
    setIsSpinning(true);
    setFadeIn(false);

    setTimeout(() => {
      let newFact = pickRandomFact();
      // Avoid showing the same fact twice in a row
      while (newFact.text === currentFact?.text && japaneseFacts.length > 1) {
        newFact = pickRandomFact();
      }
      setCurrentFact(newFact);
      setFadeIn(true);
      setIsSpinning(false);
    }, 300);
  };

  if (!currentFact) return null;

  const style = categoryStyle[currentFact.category];

  return (
    <section className={`${inset} p-4`} aria-labelledby="did-you-know">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 id="did-you-know" className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-[#eceff4]">
          <LightBulbIcon className={`h-4 w-4 ${muted}`} aria-hidden="true" />
          Did you know?
        </h3>
        <div className="flex items-center gap-1">
          <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${style.className}`}>{style.label}</span>
          <button type="button" onClick={handleRefresh} className={`${iconBtn} -my-2 -mr-2`} aria-label="Show another fact" title="Show another fact">
            <ArrowPathIcon className={`h-4 w-4 transition-transform duration-300 ${isSpinning ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className={`transition-all duration-300 ease-in-out ${fadeIn ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1"}`}>
        <p className="text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]">{currentFact.text}</p>
      </div>
    </section>
  );
}
