// Families 音 訓 読 - words that sound alike or look alike in writing.
//   音 homophone: different words that share a sound (雨/飴, 以外/意外)
//   訓 dojikun:   one native word written with different kanji by nuance
//                 (暑い/熱い/厚い) - follows the Agency for Cultural Affairs
//                 report 「異字同訓」の漢字の使い分け例 (2014); explanations are ours
//   読 dokei:     one spelling, different readings and meanings (人気)
//   耳 minimal:   words one sound apart - a long vowel, っ, a dakuten, a small ゃゅょ
//                 (おばさん/おばあさん, 天気/電気); drilled by ear
//   自 tadoushi:  intransitive/transitive verb pairs (開く/開ける); the particle
//                 が or を next to the verb decides
//
// Every member has a sentence only it fits (hand-checked: "could the other
// word also fit here?" - groups where standard usage overlaps, like 固い/硬い/堅い
// or 探す/捜す, were left out on purpose). Sentences are bracket ruby; the
// build verifies every reading against Kanjium, the corpus and kanjidic.
// `surface` marks an inflected form (起こる → 起こりました). Pitch comes from
// Kanjium at build time, never from here.

import type { MixupFamily, MixupGroup, MixupMember, MixupSentence } from "./types";

const s = (jp: string, en: string, surface?: string): MixupSentence => ({ jp, en, ...(surface ? { surface } : {}) });

const w = (
  text: string,
  reading: string,
  meaning: string,
  hook: string,
  sentences: MixupSentence[],
  examples: string[] = []
): MixupMember => ({ text, reading, meaning, hook, sentences, examples });

const family =
  (f: MixupFamily) =>
  (slug: string, tell: string, members: MixupMember[], note?: string): MixupGroup => ({
    slug,
    family: f,
    members,
    tell,
    unambiguousReviewed: true,
    ...(note ? { note } : {}),
  });

const homophone = family("homophone");
const dojikun = family("dojikun");
const dokei = family("dokei");
const minimal = family("minimal");
const tadoushi = family("tadoushi");

// ---- 音 Same sound, different word ------------------------------------------

const HOMOPHONES: MixupGroup[] = [
  homophone("ame-rain-candy", "雨 falls from the sky (the dots are raindrops); 飴 is something you eat (food radical 飠).", [
    w("雨", "あめ", "rain", "Raindrops under a cloud", [s("今日[きょう]は雨[あめ]が降[ふ]っています。", "It is raining today.")]),
    w("飴", "あめ", "candy", "The food radical 飠 - you eat it", [s("子[こ]どもに飴[あめ]をあげました。", "I gave the child a piece of candy.")]),
  ]),
  homophone("hana-flower-nose", "花 grows under grass 艹; 鼻 has 自 (the nose) on top.", [
    w("花", "はな", "flower", "Grass on top - it grows", [s("庭[にわ]にきれいな花[はな]が咲[さ]いています。", "Beautiful flowers are blooming in the garden.")]),
    w("鼻", "はな", "nose", "自 was a picture of a nose", [s("象[ぞう]の鼻[はな]はとても長[なが]いです。", "An elephant's trunk is very long.")]),
  ]),
  homophone("hashi-bridge-chopsticks-edge", "Look at the radical: wood 木 for 橋 (bridge), bamboo ⺮ for 箸 (chopsticks), 立 for 端 (edge).", [
    w("橋", "はし", "bridge", "A wooden bridge", [s("川[かわ]に新[あたら]しい橋[はし]ができました。", "A new bridge was built over the river.")]),
    w("箸", "はし", "chopsticks", "Bamboo sticks", [s("日本[にほん]では箸[はし]でご飯[はん]を食[た]べます。", "In Japan people eat rice with chopsticks.")]),
    w("端", "はし", "edge, end", "Standing at the very edge", [s("道[みち]の端[はし]を歩[ある]いてください。", "Please walk at the edge of the road.")]),
  ], "Tokyo pitch is the textbook example: 箸 drops after the first mora, 橋 drops after the word, 端 stays flat."),
  homophone("ima-now-living-room", "今 is 'now'; 居間 is a room - 居 (stay) + 間 (room).", [
    w("今", "いま", "now", "A single moment", [s("今[いま]、何時[なんじ]ですか。", "What time is it now?")]),
    w("居間", "いま", "living room", "The room where you stay", [s("家族[かぞく]は居間[いま]でテレビを見[み]ています。", "The family is watching TV in the living room.")]),
  ]),
  homophone("igai-except-unexpected", "以外 means 'other than' (以 + 外 outside); 意外 means 'unexpected' (意 mind + 外: outside what you had in mind).", [
    w("以外", "いがい", "except, other than", "Everything outside the line", [s("日曜日[にちようび]以外[いがい]は毎日[まいにち]働[はたら]いています。", "I work every day except Sunday.")]),
    w("意外", "いがい", "unexpected", "Outside what you had in mind", [s("試験[しけん]は意外[いがい]に簡単[かんたん]でした。", "The exam was surprisingly easy.")]),
  ]),
  homophone("ijou-more-abnormal", "以上 is 'or more / that's all' (上 above); 異常 is 'abnormal' (異 different + 常 usual).", [
    w("以上", "いじょう", "or more; that's all", "At the line and above", [s("二十歳[はたち]以上[いじょう]の人[ひと]はお酒[さけ]が飲[の]めます。", "People aged twenty or over can drink alcohol.")]),
    w("異常", "いじょう", "abnormal", "Different from the usual", [s("今年[ことし]の夏[なつ]は異常[いじょう]に暑[あつ]いです。", "This summer is abnormally hot.")]),
  ]),
  homophone("kagaku-science-chemistry", "科学 is science in general; 化学 is chemistry - 化 'change', the science of substances changing.", [
    w("科学", "かがく", "science", "科 a field of study", [s("物理[ぶつり]や生物[せいぶつ]などの自然[しぜん]科学[かがく]に興味[きょうみ]があります。", "I'm interested in natural sciences such as physics and biology.")]),
    w("化学", "かがく", "chemistry", "化 change - substances changing", [s("H₂Oは水[みず]の化学[かがく]式[しき]です。", "H₂O is the chemical formula for water.")]),
  ], "Japanese speakers say ばけがく for 化学 when they need to be clear out loud."),
  homophone("kikai-chance-machine", "機会 is a chance (会 meet - a meeting with luck); 機械 is a machine (械 has 木, a wooden contraption).", [
    w("機会", "きかい", "opportunity", "When the moment meets you", [s("日本[にほん]に行[い]く機会[きかい]があったら、京都[きょうと]を見[み]たいです。", "If I get the chance to go to Japan, I want to see Kyoto.")]),
    w("機械", "きかい", "machine", "A wooden contraption", [s("この機械[きかい]は古[ふる]くて、よく壊[こわ]れます。", "This machine is old and often breaks down.")]),
  ]),
  homophone("kanshin-admire-interest", "感心 is being impressed (感 feel); 関心 is being interested (関 connected - your mind is linked to it).", [
    w("感心", "かんしん", "admiration", "Your heart feels it", [s("彼[かれ]の日本語[にほんご]の上手[じょうず]さに感心[かんしん]しました。", "I was impressed by how good his Japanese is.")]),
    w("関心", "かんしん", "interest", "Your mind is connected to it", [s("最近[さいきん]、環境[かんきょう]問題[もんだい]に関心[かんしん]を持[も]っています。", "Recently I've become interested in environmental issues.")]),
  ]),
  homophone("jishin-quake-confidence-self", "地震 is an earthquake (地 ground + 震 shake); 自信 is confidence (信 believe); 自身 is oneself (身 body).", [
    w("地震", "じしん", "earthquake", "The ground shakes", [s("昨日[きのう]の夜[よる]、大[おお]きい地震[じしん]がありました。", "There was a big earthquake last night.")]),
    w("自信", "じしん", "confidence", "Believing in yourself", [s("試験[しけん]にはあまり自信[じしん]がありません。", "I'm not very confident about the exam.")]),
    w("自身", "じしん", "oneself", "Your own body", [s("それは自分[じぶん]自身[じしん]で決[き]めてください。", "Please decide that yourself.")]),
  ]),
  homophone("shuukan-habit-week", "習慣 is a habit (習 learn + 慣 get used to); 週間 counts weeks (週 week).", [
    w("習慣", "しゅうかん", "habit, custom", "Something learned until it's natural", [s("毎朝[まいあさ]走[はし]るのが私[わたし]の習慣[しゅうかん]です。", "Running every morning is my habit.")]),
    w("週間", "しゅうかん", "week (span)", "A span of weeks", [s("二[に]週間[しゅうかん]日本[にほん]を旅行[りょこう]しました。", "I travelled around Japan for two weeks.")]),
  ]),
  homophone("seikaku-character-accurate", "性格 is personality (性 nature); 正確 is accurate (正 correct + 確 certain).", [
    w("性格", "せいかく", "personality", "Your nature", [s("姉[あね]は明[あか]るい性格[せいかく]です。", "My older sister has a cheerful personality.")]),
    w("正確", "せいかく", "accurate", "Correct and certain", [s("時間[じかん]を正確[せいかく]に教[おし]えてください。", "Please tell me the exact time.")]),
  ]),
  homophone("sentaku-laundry-choice", "洗濯 is laundry - both kanji have water 氵; 選択 is a choice (選 choose).", [
    w("洗濯", "せんたく", "laundry", "Water twice - washing", [s("週末[しゅうまつ]に洗濯[せんたく]をします。", "I do the laundry on weekends.")]),
    w("選択", "せんたく", "choice", "Choosing and picking", [s("次[つぎ]の中[なか]から正[ただ]しい答[こた]えを選択[せんたく]しなさい。", "Choose the correct answer from the following.")]),
  ]),
  homophone("kouen-park-lecture", "公園 is a park (園 garden); 講演 is a public lecture (講 lecture).", [
    w("公園", "こうえん", "park", "A public garden", [s("子[こ]どもたちが公園[こうえん]で遊[あそ]んでいます。", "The children are playing in the park.")]),
    w("講演", "こうえん", "lecture, talk", "Speaking in front of people", [s("有名[ゆうめい]な作家[さっか]の講演[こうえん]を聞[き]きに行[い]きました。", "I went to hear a famous writer's lecture.")]),
  ]),
  homophone("kaji-fire-housework", "火事 is a fire (火); 家事 is housework (家 house).", [
    w("火事", "かじ", "fire (a blaze)", "Fire - the thing itself", [s("近[ちか]くで火事[かじ]があって、消防車[しょうぼうしゃ]が来[き]ました。", "There was a fire nearby and fire engines came.")]),
    w("家事", "かじ", "housework", "The house's chores", [s("週末[しゅうまつ]は夫[おっと]と家事[かじ]を分[わ]けています。", "On weekends my husband and I share the housework.")]),
  ]),
  homophone("kisha-train-reporter", "汽車 is a steam train (汽 steam + 車 vehicle); 記者 is a reporter (記 write down + 者 person).", [
    w("汽車", "きしゃ", "steam train", "A vehicle run by steam", [s("昔[むかし]はこの駅[えき]にも汽車[きしゃ]が走[はし]っていました。", "Long ago steam trains ran to this station too.")]),
    w("記者", "きしゃ", "reporter", "A person who writes things down", [s("新聞[しんぶん]記者[きしゃ]が事故[じこ]について質問[しつもん]しました。", "A newspaper reporter asked about the accident.")]),
  ]),
  homophone("jinkou-population-artificial", "人口 is population (口 mouths to feed); 人工 is man-made (工 craft).", [
    w("人口", "じんこう", "population", "People counted as mouths", [s("日本[にほん]の人口[じんこう]は少[すこ]しずつ減[へ]っています。", "Japan's population is slowly decreasing.")]),
    w("人工", "じんこう", "artificial", "Made by human craft", [s("この湖[みずうみ]は人工[じんこう]の湖[みずうみ]です。", "This lake is an artificial one.")]),
  ]),
  homophone("chuusha-injection-parking", "注射 is an injection (注 pour + 射 shoot); 駐車 is parking (駐 stay + 車 car).", [
    w("注射", "ちゅうしゃ", "injection", "Pouring medicine in", [s("病院[びょういん]で注射[ちゅうしゃ]をしてもらいました。", "I got an injection at the hospital.")]),
    w("駐車", "ちゅうしゃ", "parking", "The car stays", [s("ここに車[くるま]を駐車[ちゅうしゃ]しないでください。", "Please do not park your car here.")]),
  ]),
  homophone("dentou-light-tradition", "電灯 is an electric light (灯 lamp); 伝統 is tradition (伝 pass on).", [
    w("電灯", "でんとう", "electric light", "An electric lamp", [s("暗[くら]くなったので、電灯[でんとう]をつけました。", "It got dark, so I turned on the light.")]),
    w("伝統", "でんとう", "tradition", "Passed down the line", [s("着物[きもの]は日本[にほん]の伝統[でんとう]的[てき]な服[ふく]です。", "The kimono is traditional Japanese clothing.")]),
  ]),
  homophone("kau-buy-keep", "買う is to buy (貝 money); 飼う is to keep an animal (飠 food - you feed it).", [
    w("買う", "かう", "buy", "Money in a net", [s("駅[えき]の前[まえ]の店[みせ]で、パンと牛乳[ぎゅうにゅう]を買[か]いました。", "I bought bread and milk at the shop in front of the station.", "買いました")]),
    w("飼う", "かう", "keep (a pet)", "Food radical - you feed it", [s("このマンションではペットを飼[か]うことができません。", "You can't keep pets in this apartment building.")]),
  ]),
  homophone("kiku-hear-work", "聞く is to hear or ask (耳 ear inside 門); 効く is to be effective (効 has 力, power).", [
    w("聞く", "きく", "hear, listen, ask", "An ear at the gate", [s("毎晩[まいばん]、寝[ね]る前[まえ]に音楽[おんがく]を聞[き]きます。", "I listen to music every night before bed.", "聞きます")]),
    w("効く", "きく", "be effective", "It has power", [s("この薬[くすり]は頭痛[ずつう]によく効[き]きます。", "This medicine works well for headaches.", "効きます")]),
  ]),
  homophone("haru-spring-stick", "春 is spring, the season (日 sun at the bottom); 貼る is to stick something on (貝 + 占).", [
    w("春", "はる", "spring", "The sun returns", [s("春[はる]になると、桜[さくら]が咲[さ]きます。", "When spring comes, the cherry trees bloom.")]),
    w("貼る", "はる", "stick, paste", "Sticking a label on", [s("封筒[ふうとう]に切手[きって]を貼[は]ってください。", "Please put a stamp on the envelope.", "貼って")]),
  ]),
  homophone("sumu-live-finish", "住む is to live somewhere (亻 person + 主); 済む is to be finished (氵 water).", [
    w("住む", "すむ", "live, reside", "A person who is master of the house", [s("兄[あに]は大阪[おおさか]に住[す]んでいます。", "My older brother lives in Osaka.", "住んで")]),
    w("済む", "すむ", "be finished", "Water that has settled", [s("宿題[しゅくだい]がやっと済[す]みました。", "My homework is finally done.", "済みました")]),
  ]),
  homophone("koi-love-strong", "恋 is romantic love (心 heart at the bottom); 濃い is thick or strong (氵 - a dense liquid).", [
    w("恋", "こい", "love", "The heart at the bottom", [s("彼[かれ]は隣[となり]の席[せき]の人[ひと]に恋[こい]をしました。", "He fell in love with the person in the next seat.")]),
    w("濃い", "こい", "thick, strong", "A dense liquid", [s("このコーヒーは少[すこ]し濃[こ]いです。", "This coffee is a little strong.")]),
  ]),
  homophone("seki-seat-cough", "席 is a seat (巾 cloth under a roof); 咳 is a cough (口 mouth).", [
    w("席", "せき", "seat", "A cushion under a roof", [s("電車[でんしゃ]でお年寄[としよ]りに席[せき]を譲[ゆず]りました。", "On the train I gave my seat to an elderly person.")]),
    w("咳", "せき", "cough", "Out of the mouth", [s("風邪[かぜ]をひいて、咳[せき]が止[と]まりません。", "I caught a cold and can't stop coughing.")]),
  ]),
  homophone("shita-below-tongue", "下 is 'below' (a line under a line); 舌 is the tongue (千 coming out of 口).", [
    w("下", "した", "below, under", "Something under the line", [s("猫[ねこ]が机[つくえ]の下[した]で寝[ね]ています。", "The cat is sleeping under the desk.")]),
    w("舌", "した", "tongue", "What comes out of the mouth", [s("熱[あつ]いスープで舌[した]をやけどしました。", "I burned my tongue on hot soup.")]),
  ]),
  homophone("okoru-angry-happen", "怒る is getting angry (心 heart at the bottom); 起こる is something happening (起 rise, with こ in the kana).", [
    w("怒る", "おこる", "get angry", "The heart boils", [s("約束[やくそく]を忘[わす]れて、友[とも]だちを怒[おこ]らせてしまいました。", "I forgot our promise and made my friend angry.", "怒らせて")]),
    w("起こる", "おこる", "happen", "Something rises up", [s("交差点[こうさてん]で事故[じこ]が起[お]こりました。", "An accident happened at the intersection.", "起こりました")]),
  ]),
  homophone("naka-inside-relationship", "中 is 'inside'; 仲 is the relationship between people (亻 person + 中).", [
    w("中", "なか", "inside", "A line through the middle", [s("かばんの中[なか]に財布[さいふ]があります。", "There's a wallet in the bag.")]),
    w("仲", "なか", "relationship", "What is between people", [s("私[わたし]と妹[いもうと]はとても仲[なか]がいいです。", "My younger sister and I get along very well.")]),
  ]),
  homophone("toshi-year-city", "年 is a year or age; 都市 is a city (都 capital + 市 market).", [
    w("年", "とし", "year, age", "A harvest a year", [s("祖母[そぼ]は年[とし]をとっても元気[げんき]です。", "My grandmother is still healthy as she gets older.")]),
    w("都市", "とし", "city", "Capital and market", [s("東京[とうきょう]のような大[おお]きい都市[とし]に住[す]みたいです。", "I want to live in a big city like Tokyo.")]),
  ]),
  homophone("kinou-yesterday-function", "昨日 is yesterday (昨 previous + 日 day); 機能 is a function or feature (機 machine + 能 ability).", [
    w("昨日", "きのう", "yesterday", "The previous day", [s("昨日[きのう]は一日中[いちにちじゅう]雨[あめ]でした。", "It rained all day yesterday.")]),
    w("機能", "きのう", "function, feature", "What a machine can do", [s("新[あたら]しい携帯[けいたい]には便利[べんり]な機能[きのう]がたくさんあります。", "The new phone has lots of handy features.")]),
  ]),
  homophone("ishi-stone-doctor-will", "石 is a stone; 医師 is a doctor (医 medicine + 師 expert); 意志 is willpower (意 mind + 志 aim).", [
    w("石", "いし", "stone", "A rock under a cliff", [s("川[かわ]に石[いし]を投[な]げてはいけません。", "You must not throw stones into the river.")]),
    w("医師", "いし", "doctor", "An expert in medicine", [s("父[ちち]は病院[びょういん]で医師[いし]として働[はたら]いています。", "My father works as a doctor at a hospital.")]),
    w("意志", "いし", "will, willpower", "Where the mind aims", [s("彼女[かのじょ]は意志[いし]が強[つよ]い人[ひと]です。", "She is a strong-willed person.")]),
  ]),
  homophone("kouka-effect-coin-costly", "効果 is an effect (効 + 果 result); 硬貨 is a coin (硬 hard + 貨 money); 高価 means expensive (高 high + 価 price).", [
    w("効果", "こうか", "effect", "The result of working", [s("この運動[うんどう]はダイエットに効果[こうか]があります。", "This exercise is effective for dieting.")]),
    w("硬貨", "こうか", "coin", "Hard money", [s("この自動販売機[じどうはんばいき]は百円[ひゃくえん]硬貨[こうか]しか使[つか]えません。", "This vending machine only takes 100-yen coins.")]),
    w("高価", "こうか", "expensive", "A high price", [s("これはとても高価[こうか]な時計[とけい]です。", "This is a very expensive watch.")]),
  ]),
  homophone("furu-fall-wave", "降る is rain or snow falling (阝 a slope down); 振る is to wave or shake (扌 hand).", [
    w("降る", "ふる", "fall (rain, snow)", "Coming down the slope", [s("明日[あした]は雪[ゆき]が降[ふ]るそうです。", "They say it will snow tomorrow.")]),
    w("振る", "ふる", "wave, shake", "Moved by the hand", [s("駅[えき]で友[とも]だちに手[て]を振[ふ]りました。", "I waved to my friend at the station.", "振りました")]),
  ]),
  homophone("shiro-white-castle", "白 is the colour white; 城 is a castle (土 earth + 成 build).", [
    w("白", "しろ", "white", "The sun's light", [s("壁[かべ]を白[しろ]に塗[ぬ]りました。", "I painted the wall white.")]),
    w("城", "しろ", "castle", "Built up from earth", [s("山[やま]の上[うえ]に古[ふる]い城[しろ]があります。", "There is an old castle on top of the mountain.")]),
  ]),
  homophone("tatsu-stand-pass", "立つ is to stand (a person on the ground); 経つ is time passing (経 pass through).", [
    w("立つ", "たつ", "stand", "A person standing on the ground", [s("先生[せんせい]が教室[きょうしつ]の前[まえ]に立[た]っています。", "The teacher is standing at the front of the classroom.", "立って")]),
    w("経つ", "たつ", "pass (time)", "Time passing through", [s("日本[にほん]に来[き]てから三年[さんねん]経[た]ちました。", "Three years have passed since I came to Japan.", "経ちました")]),
  ]),
  homophone("oku-put-hundred-million-inside", "置く is to put down (罒 over 直); 億 is a hundred million (亻 + 意); 奥 is the far inside (大 under a roof).", [
    w("置く", "おく", "put, place", "Set down straight", [s("鍵[かぎ]を机[つくえ]の上[うえ]に置[お]きました。", "I put the key on the desk.", "置きました")]),
    w("億", "おく", "hundred million", "More people than you can imagine", [s("その絵[え]は一[いち]億[おく]円[えん]で売[う]れました。", "The painting sold for 100 million yen.")]),
    w("奥", "おく", "far inside, back", "Deep under the roof", [s("部屋[へや]の奥[おく]に大[おお]きな本棚[ほんだな]があります。", "At the back of the room there is a big bookshelf.")]),
  ]),
  homophone("kanji-character-feeling", "漢字 is a Chinese character (字 letter); 感じ is a feeling or impression (感 feel, with じ in kana).", [
    w("漢字", "かんじ", "kanji, Chinese character", "Letters from Han China", [s("毎日[まいにち]漢字[かんじ]を十個[じゅっこ]覚[おぼ]えます。", "I learn ten kanji every day.")]),
    w("感じ", "かんじ", "feeling, impression", "What you feel", [s("あの店[みせ]はいい感[かん]じですね。", "That shop has a nice feel to it, doesn't it.")]),
  ]),
  homophone("kiru-wear-cut", "切る has the knife 刀: to cut. 着る is to wear what goes on over your shoulders - a shirt, a coat, a kimono.", [
    w("着る", "きる", "wear, put on (clothes)", "On over the shoulders", [s("寒[さむ]いので、コートを着[き]ました。", "It was cold, so I put on a coat.", "着ました")]),
    w("切る", "きる", "cut", "刀 - a blade", [s("ナイフでパンを切[き]りました。", "I cut the bread with a knife.", "切りました")]),
  ], "Trousers, skirts and shoes are はく, not 着る; a hat is かぶる. In Tokyo speech 切る falls after き, while 着る stays flat."),
  homophone("hi-sun-fire", "日 began as a picture of the sun: sun, day. 火 began as a picture of flames: fire.", [
    w("日", "ひ", "sun, day", "The sun's disc", [s("日[ひ]が長[なが]くなりました。", "The days have got longer.")]),
    w("火", "ひ", "fire", "Flames with sparks", [s("ガスの火[ひ]を消[け]してください。", "Please turn off the gas flame.")]),
  ]),
  homophone("ki-tree-spirit", "木 is a tree: trunk, branches and roots. 気 is spirit, mood, attention - the 気 in 天気 and 元気.", [
    w("木", "き", "tree, wood", "A tree with its roots", [s("公園[こうえん]に大[おお]きな木[き]があります。", "There is a big tree in the park.")]),
    w("気", "き", "spirit, mood, attention", "Rising steam - felt, not seen", [s("車[くるま]に気[き]をつけてください。", "Please watch out for cars.")]),
  ]),
  homophone("ha-tooth-leaf", "歯 shows teeth in an open mouth, under 止; 葉 grows under grass 艹: a leaf.", [
    w("歯", "は", "tooth", "Teeth in an open mouth", [s("毎日[まいにち]、歯[は]を磨[みが]きます。", "I brush my teeth every day.")]),
    w("葉", "は", "leaf", "Grass on top - it grows", [s("秋[あき]になると、葉[は]が赤[あか]くなります。", "In autumn the leaves turn red.")]),
  ]),
  homophone("kami-paper-hair-god", "Look at the radical: thread 糸 for 紙 (paper), long hair 髟 for 髪 (hair), the altar 礻 for 神 (god).", [
    w("紙", "かみ", "paper", "Fibres - thread 糸", [s("この紙[かみ]に名前[なまえ]を書[か]いてください。", "Please write your name on this sheet of paper.")]),
    w("髪", "かみ", "hair (on the head)", "Long flowing hair 髟", [s("妹[いもうと]は髪[かみ]が長[なが]いです。", "My younger sister has long hair.")]),
    w("神", "かみ", "god, gods", "礻 - the altar", [s("お正月[しょうがつ]に神[かみ]様[さま]にお願[ねが]いをしました。", "At New Year I made a wish to the gods.")]),
  ]),
];

// On'yomi compounds: the 漢字表記 staples from N3 up. Pitch rarely helps
// (most are flat), so the kanji that carries the meaning is the tell.
const HOMOPHONES_ONYOMI: MixupGroup[] = [
  homophone("taishou-target-contrast-symmetry", "The second kanji decides: 象 (phenomenon) in 対象 - the target of something; 照 (shine, compare) in 対照 - contrast; 称 (name, balance) in 対称 - symmetry.", [
    w("対象", "たいしょう", "target, object", "What something is aimed at", [s("この本[ほん]は子[こ]どもを対象[たいしょう]にしています。", "This book is aimed at children.")]),
    w("対照", "たいしょう", "contrast", "Two things shining against each other", [s("兄[あに]と弟[おとうと]は性格[せいかく]が対照[たいしょう]的[てき]です。", "The two brothers have contrasting personalities.")]),
    w("対称", "たいしょう", "symmetry", "Balanced, the same on both sides", [s("この建物[たてもの]は左右[さゆう]対称[たいしょう]に作[つく]られています。", "This building is built symmetrically.")]),
  ]),
  homophone("hoshou-guarantee-security-compensation", "保証 guarantees a thing is as promised (証 proof); 保障 protects a right or safety (障 barrier); 補償 makes up for a loss (補 make up, 償 repay).", [
    w("保証", "ほしょう", "guarantee, warranty", "Proof that it works", [s("このパソコンには一年[いちねん]の保証[ほしょう]が付[つ]いています。", "This computer comes with a one-year warranty.")]),
    w("保障", "ほしょう", "security, protection", "A barrier that keeps rights safe", [s("憲法[けんぽう]は国民[こくみん]の自由[じゆう]を保障[ほしょう]しています。", "The constitution protects the people's freedom.")]),
    w("補償", "ほしょう", "compensation", "Making up for a loss", [s("事故[じこ]の被害者[ひがいしゃ]に補償[ほしょう]金[きん]が支払[しはら]われました。", "Compensation was paid to the accident victims.")]),
  ]),
  homophone("koukai-release-regret-voyage", "公開 opens something to the public (公 public); 後悔 is regret (後 after + 悔 regret); 航海 is a sea voyage (航 sail + 海 sea).", [
    w("公開", "こうかい", "release, open to the public", "Opened to everyone", [s("その映画[えいが]は来月[らいげつ]公開[こうかい]されます。", "The film comes out next month.")]),
    w("後悔", "こうかい", "regret", "Feeling it afterwards", [s("あの時[とき]、本当[ほんとう]のことを言[い]わなかったのを後悔[こうかい]しています。", "I regret not telling the truth back then.")]),
    w("航海", "こうかい", "voyage", "Sailing the sea", [s("船[ふね]は一[いっ]か月[げつ]の航海[こうかい]を終[お]えて港[みなと]に戻[もど]りました。", "The ship returned to port after a month-long voyage.")]),
  ]),
  homophone("igi-significance-objection", "意義 is meaning or significance (意 meaning); 異議 is an objection (異 different + 議 discussion).", [
    w("意義", "いぎ", "significance", "What it means", [s("ボランティア活動[かつどう]には大[おお]きな意義[いぎ]があります。", "Volunteer work has great significance.")]),
    w("異議", "いぎ", "objection", "A different opinion in the discussion", [s("会議[かいぎ]で、部長[ぶちょう]の提案[ていあん]に異議[いぎ]を唱[とな]えました。", "At the meeting I objected to the manager's proposal.")]),
  ]),
  homophone("ikou-after-intention-transition", "以降 means 'from then on' (降 descend); 意向 is someone's intention (意 mind + 向 direction); 移行 is a shift to something new (移 move).", [
    w("以降", "いこう", "from then on, after", "Everything from that point down", [s("午後[ごご]六時[ろくじ]以降[いこう]は電話[でんわ]に出[で]られません。", "I can't take calls after six in the evening.")]),
    w("意向", "いこう", "intention", "Where the mind is heading", [s("社長[しゃちょう]の意向[いこう]を確認[かくにん]してから決[き]めます。", "We'll decide after checking the president's wishes.")]),
    w("移行", "いこう", "transition, shift", "Moving over", [s("来年[らいねん]から新[あたら]しいシステムに移行[いこう]します。", "We're moving to a new system from next year.")]),
  ]),
  homophone("iin-clinic-committee", "医院 is a doctor's clinic (医 medicine); 委員 is a committee member (委 entrust).", [
    w("医院", "いいん", "clinic", "Where the doctor is", [s("近[ちか]くの医院[いいん]で風邪[かぜ]の薬[くすり]をもらいました。", "I got cold medicine at a nearby clinic.")]),
    w("委員", "いいん", "committee member", "Someone entrusted with a job", [s("彼[かれ]はクラスの委員[いいん]に選[えら]ばれました。", "He was chosen as a class representative.")]),
  ]),
  homophone("idou-move-transfer", "移動 is moving from place to place (移 move); 異動 is being transferred to a different post at work (異 different).", [
    w("移動", "いどう", "moving, travel", "Going from place to place", [s("電車[でんしゃ]で東京[とうきょう]から大阪[おおさか]まで移動[いどう]しました。", "I travelled from Tokyo to Osaka by train.")]),
    w("異動", "いどう", "job transfer", "A different post", [s("四月[しがつ]から大阪[おおさか]支店[してん]に異動[いどう]になりました。", "From April I've been transferred to the Osaka branch.")]),
  ]),
  homophone("kaitou-solution-reply", "解答 answers a problem or exam question (解 solve); 回答 replies to a question or survey (回 turn back).", [
    w("解答", "かいとう", "answer, solution", "Solving the problem", [s("先生[せんせい]が試験[しけん]の解答[かいとう]を黒板[こくばん]に書[か]きました。", "The teacher wrote the exam answers on the blackboard.")]),
    w("回答", "かいとう", "reply, response", "Sending an answer back", [s("このアンケートに回答[かいとう]してください。", "Please fill in this questionnaire.")]),
  ]),
  homophone("kaihou-open-release-care", "開放 opens something up (開 open); 解放 frees someone (解 undo); 介抱 is looking after someone who is ill or drunk (介 help + 抱 hold).", [
    w("開放", "かいほう", "opening up", "The doors thrown open", [s("夏休[なつやす]みの間[あいだ]、学校[がっこう]のプールが開放[かいほう]されます。", "The school pool is opened to everyone during the summer holidays.")]),
    w("解放", "かいほう", "release, liberation", "Untied and set free", [s("人質[ひとじち]は無事[ぶじ]に解放[かいほう]されました。", "The hostages were released safely.")]),
    w("介抱", "かいほう", "looking after (the sick)", "Holding someone up", [s("飲[の]みすぎた友達[ともだち]を一晩中[ひとばんじゅう]介抱[かいほう]しました。", "I looked after a friend who drank too much all night.")]),
  ]),
  homophone("katei-process-course-home", "過程 is a process (過 pass through); 課程 is a course of study (課 lesson); 家庭 is a household, home (家 house + 庭 garden).", [
    w("過程", "かてい", "process", "The steps you pass through", [s("結果[けっか]だけでなく、過程[かてい]も大切[たいせつ]です。", "The process matters, not just the result.")]),
    w("課程", "かてい", "course (of study)", "A set of lessons", [s("大学院[だいがくいん]の博士[はくし]課程[かてい]に進[すす]みました。", "I went on to a doctoral programme.")]),
    w("家庭", "かてい", "home, household", "House and garden", [s("彼女[かのじょ]は明[あか]るい家庭[かてい]で育[そだ]ちました。", "She grew up in a cheerful home.")]),
  ]),
  homophone("kisei-homecoming-regulation", "帰省 is going back to your hometown (帰 return); 規制 is regulation, restriction (規 rule + 制 control).", [
    w("帰省", "きせい", "going home (to family)", "Returning home", [s("お正月[しょうがつ]に実家[じっか]へ帰省[きせい]します。", "I go back to my family's home for New Year.")]),
    w("規制", "きせい", "regulation, restriction", "Rules that control", [s("大雪[おおゆき]のため、高速道路[こうそくどうろ]で交通[こうつう]規制[きせい]が行[おこな]われています。", "Because of heavy snow, traffic restrictions are in place on the expressway.")]),
  ]),
  homophone("kyousou-competition-race", "競争 is competition (争 fight); 競走 is a running race (走 run).", [
    w("競争", "きょうそう", "competition", "Fighting to win", [s("この業界[ぎょうかい]は競争[きょうそう]が激[はげ]しいです。", "Competition in this industry is fierce.")]),
    w("競走", "きょうそう", "race (running)", "Running to win", [s("運動会[うんどうかい]の百[ひゃく]メートル競走[きょうそう]で一位[いちい]になりました。", "I came first in the 100-metre race at sports day.")]),
  ]),
  homophone("shiji-instruction-support", "指示 is an instruction (指 point + 示 show); 支持 is support, backing (支 support + 持 hold).", [
    w("指示", "しじ", "instruction", "Pointing the way", [s("先生[せんせい]の指示[しじ]に従[したが]ってください。", "Please follow the teacher's instructions.")]),
    w("支持", "しじ", "support, backing", "Holding someone up", [s("その政党[せいとう]は若[わか]い人[ひと]に支持[しじ]されています。", "That party is supported by young people.")]),
  ]),
  homophone("shuushuu-collection-control", "収集 is collecting (集 gather); 収拾 is getting a messy situation under control (拾 pick up).", [
    w("収集", "しゅうしゅう", "collecting", "Gathering things up", [s("趣味[しゅみ]は古[ふる]い切手[きって]の収集[しゅうしゅう]です。", "My hobby is collecting old stamps.")]),
    w("収拾", "しゅうしゅう", "bringing under control", "Picking up the pieces", [s("混乱[こんらん]した事態[じたい]を収拾[しゅうしゅう]するのに時間[じかん]がかかりました。", "It took time to get the chaos under control.")]),
  ]),
  homophone("tsuikyuu-pursue-investigate-press", "追求 pursues a goal - profit, happiness (求 seek); 追究 investigates the truth (究 research); 追及 presses someone on their responsibility (及 reach).", [
    w("追求", "ついきゅう", "pursuit (of a goal)", "Chasing what you want", [s("企業[きぎょう]は利益[りえき]を追求[ついきゅう]します。", "Companies pursue profit.")]),
    w("追究", "ついきゅう", "investigation (of truth)", "Chasing an answer", [s("科学者[かがくしゃ]は真理[しんり]を追究[ついきゅう]しています。", "Scientists are investigating the truth.")]),
    w("追及", "ついきゅう", "pressing (for answers)", "Chasing someone down", [s("記者[きしゃ]は大臣[だいじん]の責任[せきにん]を追及[ついきゅう]しました。", "The reporters pressed the minister on his responsibility.")]),
  ]),
  homophone("heikou-parallel-simultaneous", "平行 is parallel - lines that never meet (平 flat); 並行 is side by side at the same time (並 line up).", [
    w("平行", "へいこう", "parallel", "Flat lines that never meet", [s("この二本[にほん]の線[せん]は平行[へいこう]です。", "These two lines are parallel.")]),
    w("並行", "へいこう", "in parallel, at the same time", "Walking side by side", [s("仕事[しごと]と勉強[べんきょう]を並行[へいこう]して進[すす]めています。", "I'm doing my job and my studies at the same time.")]),
  ]),
  homophone("saigo-last-death", "最後 is the last, the end (後 after); 最期 is the moment of death (期 period - the final moment).", [
    w("最後", "さいご", "last, end", "What comes after everything", [s("最後[さいご]まであきらめないでください。", "Don't give up until the very end.")]),
    w("最期", "さいご", "last moments (death)", "The final period of a life", [s("祖父[そふ]の最期[さいご]を家族[かぞく]みんなで見送[みおく]りました。", "The whole family was with my grandfather at the end.")]),
  ]),
  homophone("hoken-health-insurance", "保健 is health care (健 health); 保険 is insurance (険 risk).", [
    w("保健", "ほけん", "health care", "Keeping healthy", [s("気分[きぶん]が悪[わる]くなったので、保健[ほけん]室[しつ]で休[やす]みました。", "I felt ill, so I rested in the school nurse's room.")]),
    w("保険", "ほけん", "insurance", "Protection against risk", [s("旅行[りょこう]の前[まえ]に保険[ほけん]に入[はい]りました。", "I took out insurance before the trip.")]),
  ]),
  homophone("youken-business-requirement", "用件 is the business you've come about (用 use); 要件 is a requirement, a necessary condition (要 need).", [
    w("用件", "ようけん", "business, matter", "What you came to use it for", [s("ご用件[ようけん]をお伺[うかが]いします。", "What can I help you with?")]),
    w("要件", "ようけん", "requirement", "What is needed", [s("私[わたし]は応募[おうぼ]の要件[ようけん]を満[み]たしていません。", "I don't meet the application requirements.")]),
  ]),
  homophone("kouza-account-course", "口座 is a bank account (口 opening); 講座 is a course of lectures (講 lecture).", [
    w("口座", "こうざ", "bank account", "An opening at the bank", [s("銀行[ぎんこう]で口座[こうざ]を作[つく]りました。", "I opened an account at the bank.")]),
    w("講座", "こうざ", "course, lecture series", "A seat at the lecture", [s("市民[しみん]センターで料理[りょうり]の講座[こうざ]を受[う]けています。", "I'm taking a cooking course at the community centre.")]),
  ]),
  homophone("kitai-expectation-gas-airframe", "期待 is expectation (期 period + 待 wait); 気体 is a gas (気 air + 体 body); 機体 is an aircraft's body (機 machine).", [
    w("期待", "きたい", "expectation", "Waiting for what's to come", [s("新[あたら]しい先生[せんせい]に期待[きたい]しています。", "I have high hopes for the new teacher.")]),
    w("気体", "きたい", "gas", "Air with a body", [s("水[みず]は温[あたた]めると気体[きたい]になります。", "Water turns into a gas when you heat it.")]),
    w("機体", "きたい", "airframe, fuselage", "The machine's body", [s("飛行機[ひこうき]の機体[きたい]に傷[きず]が見[み]つかりました。", "Damage was found on the plane's body.")]),
  ]),
  homophone("housou-broadcast-wrapping", "放送 is broadcasting (放 send out + 送 send); 包装 is wrapping (包 wrap + 装 dress).", [
    w("放送", "ほうそう", "broadcast", "Sent out over the air", [s("その番組[ばんぐみ]は毎週[まいしゅう]日曜日[にちようび]に放送[ほうそう]されます。", "That programme is broadcast every Sunday.")]),
    w("包装", "ほうそう", "wrapping", "Wrapped and dressed up", [s("プレゼント用[よう]に包装[ほうそう]してもらえますか。", "Could you gift-wrap it for me?")]),
  ]),
  homophone("shouka-digestion-firefighting", "消化 is digestion (化 change); 消火 is putting out a fire (火 fire).", [
    w("消化", "しょうか", "digestion", "Food changed and used up", [s("野菜[やさい]は消化[しょうか]にいいです。", "Vegetables are good for your digestion.")]),
    w("消火", "しょうか", "putting out a fire", "The fire goes out", [s("火事[かじ]はすぐに消火[しょうか]されました。", "The fire was put out quickly.")]),
  ]),
  homophone("izen-before-still", "以前 is 'before, formerly' (前 before); 依然 means 'still, as ever' (依 rely + 然).", [
    w("以前", "いぜん", "before, formerly", "In front, in time", [s("以前[いぜん]、この町[まち]に住[す]んでいました。", "I used to live in this town.")]),
    w("依然", "いぜん", "still, as ever", "Things staying as they were", [s("犯人[はんにん]は依然[いぜん]として見[み]つかっていません。", "The culprit still hasn't been found.")]),
  ]),
  homophone("kanshou-appreciation-viewing-interference", "鑑賞 is appreciating art (鑑 a mirror, judging); 観賞 is enjoying nature by looking at it (観 view); 干渉 is interfering (干 meddle + 渉 wade in).", [
    w("鑑賞", "かんしょう", "appreciation (of art)", "Judging the work closely", [s("趣味[しゅみ]は映画[えいが]鑑賞[かんしょう]です。", "My hobby is watching films.")]),
    w("観賞", "かんしょう", "viewing (nature)", "Looking and enjoying", [s("庭[にわ]の花[はな]を観賞[かんしょう]しながらお茶[ちゃ]を飲[の]みました。", "I drank tea while enjoying the flowers in the garden.")]),
    w("干渉", "かんしょう", "interference", "Wading into someone's business", [s("親[おや]に干渉[かんしょう]されるのが嫌[いや]です。", "I hate my parents interfering.")]),
  ]),
  homophone("seisan-production-settlement", "生産 is production (生 make + 産 produce); 精算 is settling a fare or bill exactly (精 precise + 算 calculate).", [
    w("生産", "せいさん", "production", "Making things", [s("この工場[こうじょう]では車[くるま]を生産[せいさん]しています。", "This factory produces cars.")]),
    w("精算", "せいさん", "settling up (a fare)", "Calculating it exactly", [s("乗[の]り越[こ]した分[ぶん]の運賃[うんちん]を駅[えき]で精算[せいさん]しました。", "I paid the extra fare at the station for riding past my stop.")]),
  ]),
  homophone("kaisei-fine-weather-revision", "快晴 is clear, fine weather (晴 clear); 改正 is a revision of a law or rule (改 reform + 正 correct).", [
    w("快晴", "かいせい", "clear weather", "A pleasant clear sky", [s("今日[きょう]は雲[くも]一[ひと]つない快晴[かいせい]です。", "Today there isn't a single cloud in the sky.")]),
    w("改正", "かいせい", "revision (of a law)", "Reformed and corrected", [s("来年[らいねん]、法律[ほうりつ]が改正[かいせい]されます。", "The law will be revised next year.")]),
  ]),
  homophone("shinkou-progress-faith", "進行 is progress, moving forward (進 advance); 信仰 is religious faith (信 believe + 仰 look up to).", [
    w("進行", "しんこう", "progress", "Moving forward", [s("会議[かいぎ]は予定[よてい]どおりに進行[しんこう]しています。", "The meeting is going as planned.")]),
    w("信仰", "しんこう", "faith", "Believing and looking up", [s("この村[むら]の人々[ひとびと]は古[ふる]い神[かみ]を信仰[しんこう]しています。", "The people of this village worship an old god.")]),
  ]),
  homophone("kyouryoku-cooperation-powerful", "協力 is cooperation (協 together); 強力 is powerful, strong (強 strong).", [
    w("協力", "きょうりょく", "cooperation", "Strength together", [s("みんなで協力[きょうりょく]して準備[じゅんび]しました。", "We all worked together to prepare.")]),
    w("強力", "きょうりょく", "powerful", "Strong strength", [s("この掃除機[そうじき]は吸[す]う力[ちから]がとても強力[きょうりょく]です。", "This vacuum cleaner has very strong suction.")]),
  ]),
  homophone("kankou-sightseeing-publication-custom", "観光 is sightseeing (観 view + 光 light); 刊行 is publication (刊 publish); 慣行 is established practice (慣 get used to).", [
    w("観光", "かんこう", "sightseeing", "Viewing the sights", [s("京都[きょうと]は観光[かんこう]客[きゃく]に人気[にんき]があります。", "Kyoto is popular with tourists.")]),
    w("刊行", "かんこう", "publication", "Printed and put out", [s("その雑誌[ざっし]は毎月[まいつき]刊行[かんこう]されています。", "That magazine is published every month.")]),
    w("慣行", "かんこう", "established practice", "What everyone is used to doing", [s("年末[ねんまつ]にボーナスを払[はら]うのが会社[かいしゃ]の慣行[かんこう]です。", "Paying a bonus at the end of the year is company practice.")]),
  ]),
  homophone("kouhyou-favourable-announcement", "好評 is a good reception (好 like + 評 review); 公表 is making something public (公 public + 表 show).", [
    w("好評", "こうひょう", "favourable reception", "Liked in the reviews", [s("新[あたら]しい商品[しょうひん]は客[きゃく]に好評[こうひょう]です。", "The new product is popular with customers.")]),
    w("公表", "こうひょう", "announcement, publication", "Shown to the public", [s("政府[せいふ]は調査[ちょうさ]の結果[けっか]を公表[こうひょう]しました。", "The government made the survey results public.")]),
  ]),
  homophone("shuuryou-end-completion", "終了 is ending (終 end); 修了 is completing a course of study (修 study).", [
    w("終了", "しゅうりょう", "end, closing", "It's over", [s("本日[ほんじつ]の営業[えいぎょう]は終了[しゅうりょう]しました。", "We are closed for today.")]),
    w("修了", "しゅうりょう", "completion (of a course)", "Study finished", [s("三年間[さんねんかん]の研修[けんしゅう]を修了[しゅうりょう]しました。", "I completed three years of training.")]),
  ]),
  homophone("kaisetsu-explanation-opening", "解説 is an explanation or commentary (解 solve + 説 explain); 開設 is opening something new (開 open + 設 set up).", [
    w("解説", "かいせつ", "explanation, commentary", "Untangling it in words", [s("先生[せんせい]が問題[もんだい]の解[と]き方[かた]を解説[かいせつ]してくれました。", "The teacher explained how to solve the problem.")]),
    w("開設", "かいせつ", "opening, establishment", "Setting up something new", [s("駅前[えきまえ]に新[あたら]しい病院[びょういん]が開設[かいせつ]されました。", "A new hospital has opened in front of the station.")]),
  ]),
  homophone("shikai-host-visibility", "司会 is the host or MC (司 manage + 会 meeting); 視界 is your field of vision (視 look + 界 boundary).", [
    w("司会", "しかい", "host, MC", "Running the meeting", [s("友達[ともだち]に結婚式[けっこんしき]の司会[しかい]を頼[たの]まれました。", "A friend asked me to MC their wedding.")]),
    w("視界", "しかい", "field of vision", "As far as you can see", [s("霧[きり]で視界[しかい]が悪[わる]くなっています。", "Visibility is poor because of the fog.")]),
  ]),
  homophone("seiki-century-regular", "世紀 is a century (世 generation + 紀 era); 正規 means official, regular (正 correct + 規 rule).", [
    w("世紀", "せいき", "century", "An era of generations", [s("今[いま]は二十一[にじゅういっ]世紀[せいき]です。", "We are in the twenty-first century.")]),
    w("正規", "せいき", "regular, official", "By the rules", [s("彼[かれ]は正規[せいき]の社員[しゃいん]として働[はたら]いています。", "He works as a regular employee.")]),
  ]),
  homophone("kousei-structure-fair", "構成 is structure, composition (構 build); 公正 is fair (公 public + 正 correct).", [
    w("構成", "こうせい", "structure, composition", "How it is built", [s("このレポートは三[みっ]つの章[しょう]で構成[こうせい]されています。", "This report is made up of three chapters.")]),
    w("公正", "こうせい", "fair, just", "Correct for everyone", [s("審判[しんぱん]は公正[こうせい]な判断[はんだん]をしなければなりません。", "A referee has to make fair decisions.")]),
  ]),
];

// ---- 訓 One word, different kanji ----------------------------------------------

const DOJIKUN: MixupGroup[] = [
  dojikun("atsui-hot-hot-thick", "暑い is hot weather (日 sun); 熱い is hot to the touch (灬 fire); 厚い is thick (厂 a cliff - a thick slab).", [
    w("暑い", "あつい", "hot (weather)", "The sun beating down", [s("今日[きょう]はとても暑[あつ]いですね。", "It's very hot today, isn't it.")]),
    w("熱い", "あつい", "hot (to the touch)", "Fire underneath", [s("熱[あつ]いお茶[ちゃ]を飲[の]みたいです。", "I want to drink some hot tea.")]),
    w("厚い", "あつい", "thick", "A thick slab of rock", [s("この辞書[じしょ]はとても厚[あつ]いです。", "This dictionary is very thick.")]),
  ]),
  dojikun("hayai-early-fast", "早い is early in time (日 sun rising); 速い is fast in speed (辶 movement).", [
    w("早い", "はやい", "early", "The sun just rising", [s("朝[あさ]早[はや]い時間[じかん]は電車[でんしゃ]が空[す]いています。", "Early in the morning the trains are empty.")]),
    w("速い", "はやい", "fast", "Movement on the road", [s("新幹線[しんかんせん]はとても速[はや]いです。", "The bullet train is very fast.")]),
  ]),
  dojikun("toru-take-photo", "取る is to take in general (耳 + 又 hand); 撮る is to take a photo or film (扌 + 最).", [
    w("取る", "とる", "take", "A hand takes it", [s("すみません、塩[しお]を取[と]ってください。", "Excuse me, please pass the salt.", "取って")]),
    w("撮る", "とる", "take (a photo)", "Pressing the shutter by hand", [s("旅行[りょこう]でたくさん写真[しゃしん]を撮[と]りました。", "I took lots of photos on the trip.", "撮りました")]),
  ]),
  dojikun("shimeru-close-fasten", "閉める is to close a door or window (門 gate); 締める is to fasten or tie (糸 thread).", [
    w("閉める", "しめる", "close", "A bar across the gate", [s("寒[さむ]いので窓[まど]を閉[し]めてください。", "It's cold, so please close the window.", "閉めて")]),
    w("締める", "しめる", "fasten, tie", "Pulling the thread tight", [s("車[くるま]に乗[の]ったらシートベルトを締[し]めましょう。", "Fasten your seatbelt when you get in the car.", "締めましょう")]),
  ]),
  dojikun("au-meet-fit-encounter", "会う is to meet a person (会 meeting); 合う is to fit or match (合 a lid on a pot); 遭う is to run into something bad (辶 - on the road).", [
    w("会う", "あう", "meet", "People gathering", [s("駅[えき]で友[とも]だちに会[あ]いました。", "I met a friend at the station.", "会いました")]),
    w("合う", "あう", "fit, match", "A lid that fits", [s("この靴[くつ]はサイズが合[あ]いません。", "These shoes don't fit.", "合いません")]),
    w("遭う", "あう", "run into (trouble)", "Trouble on the road", [s("帰[かえ]り道[みち]で事故[じこ]に遭[あ]いました。", "I was in an accident on my way home.", "遭いました")]),
  ]),
  dojikun("kaeru-change-exchange", "変える is to change how something is (変 change); 換える is to exchange one thing for another (扌 hand swapping).", [
    w("変える", "かえる", "change", "Making it different", [s("雨[あめ]なので、予定[よてい]を変[か]えました。", "It's raining, so I changed my plans.", "変えました")]),
    w("換える", "かえる", "exchange, replace", "Swapping by hand", [s("窓[まど]を開[あ]けて、部屋[へや]の空気[くうき]を換[か]えましょう。", "Let's open the window and air out the room.", "換えましょう")]),
  ]),
  dojikun("naku-cry-call", "泣く is people crying (氵 tears); 鳴く is animals and birds making their call (口 + 鳥).", [
    w("泣く", "なく", "cry, weep", "Water - tears", [s("赤[あか]ちゃんが泣[な]いています。", "The baby is crying.", "泣いて")]),
    w("鳴く", "なく", "sing, call (animals)", "A bird opening its mouth", [s("朝[あさ]から鳥[とり]が鳴[な]いています。", "Birds have been singing since morning.", "鳴いて")]),
  ]),
  dojikun("aku-open-free", "開く is to open (門 gate); 空く is to become empty or free (空 sky - nothing there).", [
    w("開く", "あく", "open", "The gate opens", [s("銀行[ぎんこう]は九時[くじ]に開[あ]きます。", "The bank opens at nine.", "開きます")]),
    w("空く", "あく", "become free, empty", "Empty like the sky", [s("席[せき]が空[あ]いたら、座[すわ]ってください。", "When a seat frees up, please sit down.", "空いたら")]),
  ]),
  dojikun("akeru-open-dawn-empty", "開ける is to open (門); 明ける is night or a season ending (明 bright); 空ける is to make empty or free (空).", [
    w("開ける", "あける", "open", "Opening the gate", [s("ドアを開[あ]けてください。", "Please open the door.", "開けて")]),
    w("明ける", "あける", "dawn, end", "It gets bright", [s("夜[よ]が明[あ]けて、外[そと]が明[あか]るくなりました。", "Night ended and it grew light outside.", "明けて")]),
    w("空ける", "あける", "make free, empty", "Leaving it empty", [s("来週[らいしゅう]の土曜日[どようび]を空[あ]けておいてください。", "Please keep next Saturday free.", "空けて")]),
  ]),
  dojikun("naoru-fixed-healed", "直る is things being repaired (直 straight); 治る is illness or injury healing (治).", [
    w("直る", "なおる", "be fixed", "Put straight again", [s("壊[こわ]れたパソコンがやっと直[なお]りました。", "The broken computer is finally fixed.", "直りました")]),
    w("治る", "なおる", "heal, get better", "Water that soothes", [s("薬[くすり]を飲[の]んだら、風邪[かぜ]が治[なお]りました。", "After I took the medicine, my cold got better.", "治りました")]),
  ]),
  dojikun("nakunaru-lost-die", "無くなる is things running out or going missing (無 nothing); 亡くなる is people dying (亡 lost).", [
    w("無くなる", "なくなる", "run out, go missing", "Becoming nothing", [s("冷蔵庫[れいぞうこ]の牛乳[ぎゅうにゅう]が無[な]くなりました。", "The milk in the fridge has run out.", "無くなりました")]),
    w("亡くなる", "なくなる", "pass away", "A life lost", [s("祖父[そふ]は去年[きょねん]亡[な]くなりました。", "My grandfather passed away last year.", "亡くなりました")]),
  ]),
  dojikun("tateru-stand-build", "立てる is to stand something up or make a plan (立); 建てる is to build a building (建).", [
    w("立てる", "たてる", "stand up, make (a plan)", "Standing it upright", [s("夏休[なつやす]みの計画[けいかく]を立[た]てました。", "I made plans for the summer holidays.", "立てました")]),
    w("建てる", "たてる", "build", "A long construction", [s("両親[りょうしん]は新[あたら]しい家[いえ]を建[た]てました。", "My parents built a new house.", "建てました")]),
  ]),
  dojikun("tomaru-stop-stay", "止まる is to stop moving (止 a footprint standing still); 泊まる is to stay the night (氵 + 白 - a harbour).", [
    w("止まる", "とまる", "stop", "A foot standing still", [s("急[きゅう]にバスが止[と]まりました。", "The bus suddenly stopped.", "止まりました")]),
    w("泊まる", "とまる", "stay overnight", "A boat in the harbour for the night", [s("京都[きょうと]では旅館[りょかん]に泊[と]まりました。", "In Kyoto I stayed at a ryokan.", "泊まりました")]),
  ]),
  dojikun("tazuneru-visit-ask", "訪ねる is to visit someone (訪 call on); 尋ねる is to ask a question (尋 inquire).", [
    w("訪ねる", "たずねる", "visit", "Calling on someone", [s("久[ひさ]しぶりに先生[せんせい]の家[いえ]を訪[たず]ねました。", "I visited my teacher's house for the first time in a long time.", "訪ねました")]),
    w("尋ねる", "たずねる", "ask", "Asking your way", [s("駅[えき]までの道[みち]を警察官[けいさつかん]に尋[たず]ねました。", "I asked a police officer the way to the station.", "尋ねました")]),
  ]),
  dojikun("yasashii-easy-kind", "易しい means easy (易 simple); 優しい means kind or gentle (亻 person).", [
    w("易しい", "やさしい", "easy", "Simple to do", [s("この問題[もんだい]は易[やさ]しいので、すぐ分[わ]かります。", "This question is easy, so you'll get it straight away.")]),
    w("優しい", "やさしい", "kind, gentle", "A gentle person", [s("田中[たなか]さんはだれにでも優[やさ]しいです。", "Mr. Tanaka is kind to everyone.")]),
  ]),
  dojikun("okuru-send-give", "送る is to send something on its way (辶); 贈る is to give a gift (貝 treasure).", [
    w("送る", "おくる", "send", "On its way", [s("友[とも]だちにメールを送[おく]りました。", "I sent a friend an email.", "送りました")]),
    w("贈る", "おくる", "give (a gift)", "A treasure given", [s("卒業式[そつぎょうしき]で先生[せんせい]に感謝[かんしゃ]の言葉[ことば]を贈[おく]りました。", "At graduation we gave our teacher words of thanks.", "贈りました")]),
  ]),
  dojikun("noboru-climb-go-up-rise", "登る is to climb with effort (登 - feet at the top); 上る is to go up something like a river (上); 昇る is the sun rising (日 on top).", [
    w("登る", "のぼる", "climb", "Feet working their way up", [s("夏[なつ]に富士山[ふじさん]に登[のぼ]りました。", "I climbed Mt. Fuji in the summer.", "登りました")]),
    w("上る", "のぼる", "go up", "Simply upward", [s("鮭[さけ]は秋[あき]になると川[かわ]を上[のぼ]ります。", "In autumn salmon swim up the river.", "上ります")]),
    w("昇る", "のぼる", "rise (the sun)", "The sun on top", [s("東[ひがし]の空[そら]に太陽[たいよう]が昇[のぼ]りました。", "The sun rose in the eastern sky.", "昇りました")]),
  ]),
  dojikun("hiku-pull-play", "引く is to pull (弓 a bow being drawn); 弾く is to play piano, guitar and other instruments (弓 + 単).", [
    w("引く", "ひく", "pull", "Drawing a bow", [s("このドアは押[お]さないで、引[ひ]いてください。", "Don't push this door, pull it.", "引いて")]),
    w("弾く", "ひく", "play (an instrument)", "Plucking a string", [s("妹[いもうと]はピアノを弾[ひ]くのが上手[じょうず]です。", "My younger sister is good at playing the piano.")]),
  ]),
  dojikun("sasu-umbrella-point-sting", "差す is to hold up an umbrella (差); 指す is to point (扌 - the finger); 刺す is to stab or sting (刂 knife).", [
    w("差す", "さす", "hold up (an umbrella)", "Raising it over you", [s("雨[あめ]が降[ふ]ってきたので、傘[かさ]を差[さ]しました。", "It started raining, so I put up my umbrella.", "差しました")]),
    w("指す", "さす", "point", "The finger", [s("先生[せんせい]は黒板[こくばん]の字[じ]を指[さ]しました。", "The teacher pointed at the writing on the blackboard.", "指しました")]),
    w("刺す", "さす", "stab, sting", "A knife", [s("蚊[か]に腕[うで]を刺[さ]されました。", "A mosquito bit me on the arm.", "刺されました")]),
  ]),
  dojikun("hanasu-separate-release", "離す is to put distance between (離 apart); 放す is to let go or release (放 release).", [
    w("離す", "はなす", "separate, take away", "Keeping apart", [s("子[こ]どもから目[め]を離[はな]さないでください。", "Please don't take your eyes off the children.", "離さない")]),
    w("放す", "はなす", "let go, release", "Setting free", [s("釣[つ]った魚[さかな]を川[かわ]に放[はな]しました。", "I released the fish I caught back into the river.", "放しました")]),
  ]),
  dojikun("kawa-skin-leather", "皮 is natural skin or peel; 革 is processed leather (革 'reform' - skin that has been changed).", [
    w("皮", "かわ", "skin, peel", "Skin as it grows", [s("りんごの皮[かわ]をむいてください。", "Please peel the apple.")]),
    w("革", "かわ", "leather", "Skin that has been worked", [s("この財布[さいふ]は革[かわ]でできています。", "This wallet is made of leather.")]),
  ]),
  dojikun("kage-shadow-shade", "影 is a shadow or silhouette (彡 rays of light); 陰 is shade, a place the sun doesn't reach (阝 hill).", [
    w("影", "かげ", "shadow", "The shape light makes", [s("夕方[ゆうがた]になると、影[かげ]が長[なが]くなります。", "In the evening shadows grow long.")]),
    w("陰", "かげ", "shade", "Behind the hill, out of the sun", [s("暑[あつ]いので、木[き]の陰[かげ]で休[やす]みましょう。", "It's hot, so let's rest in the shade of the tree.")]),
  ]),
  dojikun("susumeru-advance-recommend", "進める is to move something forward (辶); 勧める is to recommend (力 - urging with strength).", [
    w("進める", "すすめる", "advance, proceed", "Moving forward", [s("会議[かいぎ]を予定[よてい]どおりに進[すす]めます。", "We will proceed with the meeting as planned.", "進めます")]),
    w("勧める", "すすめる", "recommend", "Urging with strength", [s("医者[いしゃ]に運動[うんどう]を勧[すす]められました。", "The doctor recommended that I exercise.", "勧められました")]),
  ]),
  dojikun("tomeru-stop-lodge-fasten", "止める is to stop something (止); 泊める is to let someone stay the night (氵 + 白); 留める is to fasten or pin (留 stay in place).", [
    w("止める", "とめる", "stop", "Bringing it to a halt", [s("駅[えき]の前[まえ]に車[くるま]を止[と]めました。", "I stopped the car in front of the station.", "止めました")]),
    w("泊める", "とめる", "put someone up", "A harbour for the night", [s("友[とも]だちを家[いえ]に泊[と]めました。", "I let a friend stay the night at my house.", "泊めました")]),
    w("留める", "とめる", "fasten, pin", "Keeping it in place", [s("紙[かみ]をホッチキスで留[と]めてください。", "Please staple the papers together.", "留めて")]),
  ]),
  dojikun("hakaru-time-length-weight", "計る is for time and numbers (言 + 十); 測る is for length, depth and temperature (氵 - measuring water); 量る is for weight and volume (量 quantity).", [
    w("計る", "はかる", "measure (time)", "Counting", [s("走[はし]るのにかかった時間[じかん]を計[はか]りました。", "I timed how long it took to run.", "計りました")]),
    w("測る", "はかる", "measure (length, temperature)", "Measuring the water's depth", [s("熱[ねつ]があるかもしれないので、体温[たいおん]を測[はか]りました。", "I might have a fever, so I took my temperature.", "測りました")]),
    w("量る", "はかる", "weigh", "A quantity", [s("小麦粉[こむぎこ]を二百[にひゃく]グラム量[はか]ってください。", "Please weigh out 200 grams of flour.", "量って")]),
  ]),
];

// ---- 読 One spelling, different readings ----------------------------------------

const DOKEI: MixupGroup[] = [
  dokei("ninki-hitoke", "にんき is popularity; ひとけ is the sign of people being around - you'll mostly meet it as 人気がない (deserted).", [
    w("人気", "にんき", "popularity", "How people feel about it", [s("このラーメン屋[や]は若者[わかもの]に人気[にんき]があります。", "This ramen shop is popular with young people.")]),
    w("人気", "ひとけ", "sign of people", "Whether anyone is around", [s("夜[よる]の公園[こうえん]は人気[ひとけ]がなくて、少[すこ]し怖[こわ]いです。", "The park at night is deserted and a little scary.")]),
  ]),
  dokei("ichinichi-tsuitachi", "いちにち is one day or a whole day; ついたち is the first of the month - it comes after a month name.", [
    w("一日", "いちにち", "one day, all day", "A day counted", [s("昨日[きのう]は一日[いちにち]中[じゅう]家[いえ]にいました。", "Yesterday I stayed home all day.")]),
    w("一日", "ついたち", "the 1st (of a month)", "The month's first day", [s("四月[しがつ]一日[ついたち]から新[あたら]しい仕事[しごと]が始[はじ]まります。", "My new job starts on April 1st.")]),
  ]),
  dokei("kyou-konnichi", "きょう is today; こんにち means 'these days, the present era' - the こんにち in こんにちは.", [
    w("今日", "きょう", "today", "This very day", [s("今日[きょう]は何曜日[なんようび]ですか。", "What day of the week is it today?")]),
    w("今日", "こんにち", "nowadays", "The present age", [s("今日[こんにち]では、スマホを持[も]っていない人[ひと]は少[すく]ないです。", "Nowadays few people don't own a smartphone.")]),
  ]),
  dokei("jouzu-uwate", "じょうず means good at something; うわて means a cut above someone, often in 一枚上手.", [
    w("上手", "じょうず", "good at, skilful", "Good with your hands", [s("兄[あに]は料理[りょうり]が上手[じょうず]です。", "My older brother is good at cooking.")]),
    w("上手", "うわて", "a cut above", "One step higher than the other side", [s("交渉[こうしょう]では、相手[あいて]のほうが一枚[いちまい]上手[うわて]でした。", "In the negotiation, the other side was a cut above us.")]),
  ]),
  dokei("heta-shimote", "へた means bad at something; しもて is the left side of a stage as the audience sees it - a theatre word.", [
    w("下手", "へた", "bad at, unskilled", "A clumsy hand", [s("私[わたし]は歌[うた]が下手[へた]です。", "I'm bad at singing.")]),
    w("下手", "しもて", "stage left (audience view)", "The lower side of the stage", [s("役者[やくしゃ]は舞台[ぶたい]の下手[しもて]から出[で]てきました。", "The actor came on from the left side of the stage.")]),
  ]),
  dokei("ichiba-shijou", "いちば is a place where you go shopping; しじょう is 'the market' in business and economics.", [
    w("市場", "いちば", "marketplace", "Stalls you can walk through", [s("朝[あさ]、魚[さかな]の市場[いちば]で新鮮[しんせん]な魚[さかな]を買[か]いました。", "In the morning I bought fresh fish at the fish market.")]),
    w("市場", "しじょう", "the market (economics)", "Buyers and sellers in the abstract", [s("この会社[かいしゃ]はアジアの市場[しじょう]に進出[しんしゅつ]しました。", "This company expanded into the Asian market.")]),
  ]),
  dokei("seibutsu-namamono", "せいぶつ is a living thing (biology); なまもの is raw, perishable food - you'll see it on package labels.", [
    w("生物", "せいぶつ", "living thing", "Things that live", [s("海[うみ]にはたくさんの生物[せいぶつ]がいます。", "Many living things live in the sea.")]),
    w("生物", "なまもの", "perishable food", "Raw food that won't keep", [s("これは生物[なまもの]なので、今日[きょう]中[じゅう]に食[た]べてください。", "This is perishable, so please eat it today.")]),
  ]),
  dokei("ooya-taika", "おおや is your landlord; たいか is a great master of a field.", [
    w("大家", "おおや", "landlord", "Whoever owns the big house", [s("家賃[やちん]は毎月[まいつき]大家[おおや]さんに払[はら]います。", "I pay the rent to the landlord every month.")]),
    w("大家", "たいか", "great master", "A giant in the field", [s("彼[かれ]は日本[にほん]画[が]の大家[たいか]として知[し]られています。", "He is known as a master of Japanese-style painting.")]),
  ]),
  dokei("fuusha-kazaguruma", "ふうしゃ is a big windmill; かざぐるま is a small toy pinwheel.", [
    w("風車", "ふうしゃ", "windmill", "A big wheel turned by wind", [s("オランダには古[ふる]い風車[ふうしゃ]がたくさんあります。", "There are many old windmills in the Netherlands.")]),
    w("風車", "かざぐるま", "pinwheel", "A toy wheel for the wind", [s("子[こ]どもが風車[かざぐるま]を持[も]って走[はし]っています。", "A child is running with a pinwheel.")]),
  ]),
  dokei("irogami-shikishi", "いろがみ is coloured paper for origami; しきし is a stiff square board for autographs and messages.", [
    w("色紙", "いろがみ", "coloured paper", "Paper in colours", [s("色紙[いろがみ]で鶴[つる]を折[お]りました。", "I folded a crane out of coloured paper.")]),
    w("色紙", "しきし", "autograph board", "A square card to sign", [s("有名[ゆうめい]な選手[せんしゅ]に色紙[しきし]にサインをもらいました。", "A famous athlete signed an autograph board for me.")]),
  ]),
  dokei("bunbetsu-funbetsu", "ぶんべつ is sorting things, like rubbish; ふんべつ is good sense - a grown-up's judgment.", [
    w("分別", "ぶんべつ", "sorting (rubbish)", "Dividing into kinds", [s("ゴミはきちんと分別[ぶんべつ]して出[だ]してください。", "Please sort your rubbish properly before putting it out.")]),
    w("分別", "ふんべつ", "good sense, discretion", "Telling right from wrong", [s("もう大人[おとな]なんだから、分別[ふんべつ]のある行動[こうどう]をしなさい。", "You're an adult now, so act with some sense.")]),
  ]),
  dokei("saichuu-monaka", "さいちゅう means 'in the middle of' doing something; もなか is a wafer sweet filled with bean paste.", [
    w("最中", "さいちゅう", "in the middle of", "Right at the centre of it", [s("食事[しょくじ]の最中[さいちゅう]に電話[でんわ]が鳴[な]りました。", "The phone rang in the middle of the meal.")]),
    w("最中", "もなか", "monaka (a sweet)", "A wafer with bean paste", [s("お土産[みやげ]に最中[もなか]を買[か]いました。", "I bought monaka as a souvenir.")]),
  ]),
  dokei("jinji-hitogoto", "じんじ is personnel matters at work; ひとごと is someone else's business, as in 人事ではない.", [
    w("人事", "じんじ", "personnel", "The HR department's business", [s("四月[しがつ]に人事[じんじ]異動[いどう]があります。", "There are personnel transfers in April.")]),
    w("人事", "ひとごと", "someone else's problem", "Other people's affairs", [s("地震[じしん]のニュースは人事[ひとごと]とは思[おも]えません。", "I can't see earthquake news as someone else's problem.")]),
  ]),
  dokei("daiji-oogoto", "だいじ means important or precious; おおごと is a big, serious incident - 大事になる (it turns into a big deal).", [
    w("大事", "だいじ", "important, precious", "Something that matters", [s("これは祖母[そぼ]からもらった大事[だいじ]な指輪[ゆびわ]です。", "This is a precious ring I got from my grandmother.")]),
    w("大事", "おおごと", "a serious matter", "A big affair", [s("早[はや]く消[け]さないと、大事[おおごと]になるよ。", "If you don't put it out quickly, it'll become a serious problem.")]),
  ]),
  dokei("meshita-mokka", "めした is someone below you in rank or age; もっか means 'at present' in formal writing.", [
    w("目下", "めした", "one's junior", "Someone below your eye level", [s("目下[めした]の人[ひと]にも丁寧[ていねい]に話[はな]します。", "I speak politely even to people junior to me.")]),
    w("目下", "もっか", "at present", "Right under your eyes now", [s("事故[じこ]の原因[げんいん]は目下[もっか]調査[ちょうさ]中[ちゅう]です。", "The cause of the accident is currently under investigation.")]),
  ]),
  dokei("samuke-kanki", "さむけ is the shivery chill you feel when ill; かんき is cold air in weather reports.", [
    w("寒気", "さむけ", "a chill, shivers", "Cold you feel inside", [s("熱[ねつ]があって、寒気[さむけ]がします。", "I have a fever and feel chills.")]),
    w("寒気", "かんき", "cold air (weather)", "Cold air moving in", [s("北[きた]から強[つよ]い寒気[かんき]が来[き]ています。", "A strong mass of cold air is coming from the north.")]),
  ]),
  dokei("yuka-toko", "ゆか is the floor you stand on; とこ is a bed, mostly in set phrases like 床に就く (go to bed).", [
    w("床", "ゆか", "floor", "Under your feet", [s("床[ゆか]に本[ほん]が落[お]ちています。", "There's a book on the floor.")]),
    w("床", "とこ", "bed (set phrases)", "Where you lie down", [s("祖父[そふ]は毎晩[まいばん]九時[くじ]に床[とこ]に就[つ]きます。", "My grandfather goes to bed at nine every night.")]),
  ]),
  dokei("kata-hou", "かた is a polite 'person' (あの方); ほう is a direction or side, as in comparisons (こっちの方がいい).", [
    w("方", "かた", "person (polite)", "A respected someone", [s("あの方[かた]はどなたですか。", "Who is that person?")]),
    w("方", "ほう", "direction, side", "Which way", [s("駅[えき]はあちらの方[ほう]です。", "The station is in that direction.")]),
  ]),
  dokei("aida-ma", "あいだ means 'between' or 'during'; ま is a gap of time or space, as in 間に合う (to be in time).", [
    w("間", "あいだ", "between, during", "Sun seen through a gap", [s("駅[えき]と学校[がっこう]の間[あいだ]に本屋[ほんや]があります。", "There's a bookshop between the station and the school.")]),
    w("間", "ま", "gap, time (間に合う)", "A small pause", [s("急[いそ]げば、まだ間[ま]に合[あ]います。", "If you hurry, you'll still make it.")]),
  ]),
];

// ---- 耳 One sound apart ------------------------------------------------------

const MINIMAL: MixupGroup[] = [
  minimal("obasan-obaasan", "おばあさん has a long あ in the middle: grandmother, or an old woman. Short おばさん is an aunt or a middle-aged woman.", [
    w("おばさん", "おばさん", "aunt; middle-aged woman", "Short - a generation up", [s("隣[となり]のおばさんに野菜[やさい]をもらいました。", "The lady next door gave me some vegetables.")]),
    w("おばあさん", "おばあさん", "grandmother; old woman", "Long あ - two generations up", [s("おばあさんは今年[ことし]九十歳[きゅうじゅっさい]になります。", "Grandma turns ninety this year.")]),
  ]),
  minimal("ojisan-ojiisan", "おじいさん has a long い: grandfather, or an old man. Short おじさん is an uncle or a middle-aged man.", [
    w("おじさん", "おじさん", "uncle; middle-aged man", "Short - a generation up", [s("駅[えき]の前[まえ]で、知[し]らないおじさんに道[みち]を聞[き]かれました。", "In front of the station a man I didn't know asked me the way.")]),
    w("おじいさん", "おじいさん", "grandfather; old man", "Long い - two generations up", [s("おじいさんは毎朝[まいあさ]公園[こうえん]を散歩[さんぽ]します。", "Grandpa takes a walk in the park every morning.")]),
  ]),
  minimal("biru-biiru", "ビール has a long vowel (ー): beer. Short ビル is a building.", [
    w("ビル", "ビル", "building", "Short and square", [s("駅[えき]の前[まえ]に高[たか]いビルが建[た]ちました。", "A tall building went up in front of the station.")]),
    w("ビール", "ビール", "beer", "Stretch it out, like a long drink", [s("仕事[しごと]の後[あと]の冷[つめ]たいビールはおいしいです。", "A cold beer after work tastes great.")]),
  ]),
  minimal("tenki-denki", "天気 starts with a clear て: weather. 電気 starts with a voiced で: electricity, the lights.", [
    w("天気", "てんき", "weather", "Clear て, like a clear sky", [s("明日[あした]の天気[てんき]はどうですか。", "What's the weather like tomorrow?")]),
    w("電気", "でんき", "electricity, light", "Voiced で - a buzzing current", [s("部屋[へや]の電気[でんき]をつけてください。", "Please turn on the light in the room.")]),
  ]),
  minimal("jiyuu-juu", "自由 has three beats, じ-ゆ-う: freedom. 十 squeezes じゅ into one beat, じゅ-う: ten.", [
    w("自由", "じゆう", "freedom, free", "Three beats - room to move", [s("週末[しゅうまつ]は自由[じゆう]な時間[じかん]がたくさんあります。", "On weekends I have lots of free time.")]),
    w("十", "じゅう", "ten", "Two beats, じゅ squeezed together", [s("クラスには学生[がくせい]が十[じゅう]人[にん]います。", "There are ten students in the class.")]),
  ]),
  minimal("byouin-biyouin", "病院 squeezes びょ into one beat (びょ-う-い-ん): hospital. 美容院 has び-よ-う-い-ん, one beat longer: hair salon.", [
    w("病院", "びょういん", "hospital", "びょ in one beat", [s("熱[ねつ]があるので、病院[びょういん]に行[い]きます。", "I have a fever, so I'm going to the hospital.")]),
    w("美容院", "びよういん", "hair salon", "び-よ, one beat more - beauty takes time", [s("髪[かみ]を切[き]りに美容院[びよういん]へ行[い]きました。", "I went to the hair salon to get my hair cut.")]),
  ]),
  minimal("shujin-shuujin", "囚人 has a long う (しゅう): prisoner. Short 主人 is a husband or master - an easy one to get wrong about your spouse.", [
    w("主人", "しゅじん", "husband; master", "Short しゅ", [s("主人[しゅじん]は今[いま]、出張[しゅっちょう]中[ちゅう]です。", "My husband is away on a business trip now.")]),
    w("囚人", "しゅうじん", "prisoner", "Long しゅう - a long sentence", [s("映画[えいが]の中[なか]で、囚人[しゅうじん]が刑務所[けいむしょ]から逃[に]げました。", "In the film, a prisoner escaped from prison.")]),
  ]),
  minimal("oto-otto", "夫 has a small っ - a held pause before と: husband. 音 has no pause: sound.", [
    w("音", "おと", "sound", "No pause", [s("隣[となり]の部屋[へや]から変[へん]な音[おと]が聞[き]こえます。", "I can hear a strange sound from the next room.")]),
    w("夫", "おっと", "husband", "A held pause - おっ-と", [s("夫[おっと]は料理[りょうり]がとても上手[じょうず]です。", "My husband is a very good cook.")]),
  ]),
  minimal("saka-sakka", "作家 has a small っ - a pause before か: writer. 坂 has none: slope.", [
    w("坂", "さか", "slope, hill", "No pause", [s("この坂[さか]を上[のぼ]ると、駅[えき]が見[み]えます。", "Go up this slope and you'll see the station.")]),
    w("作家", "さっか", "writer, author", "A pause - さっ-か", [s("将来[しょうらい]は小説[しょうせつ]の作家[さっか]になりたいです。", "In the future I want to be a novelist.")]),
  ]),
  minimal("tori-toori", "通り has a long お (とおり): street. Short 鳥 is a bird.", [
    w("鳥", "とり", "bird", "Quick, like a bird", [s("窓[まど]の外[そと]で鳥[とり]が鳴[な]いています。", "Birds are singing outside the window.")]),
    w("通り", "とおり", "street, avenue", "Long お - a long road", [s("この通[とお]りは夜[よる]になると静[しず]かです。", "This street gets quiet at night.")]),
  ]),
  minimal("yuki-yuuki", "勇気 has a long う (ゆうき): courage. Short 雪 is snow.", [
    w("雪", "ゆき", "snow", "Short, like a snowflake", [s("北海道[ほっかいどう]は冬[ふゆ]に雪[ゆき]がたくさん降[ふ]ります。", "It snows a lot in Hokkaido in winter.")]),
    w("勇気", "ゆうき", "courage", "Long う - take a breath first", [s("勇気[ゆうき]を出[だ]して、先生[せんせい]に質問[しつもん]しました。", "I plucked up my courage and asked the teacher a question.")]),
  ]),
  minimal("kin-gin", "金 starts with a clear き: gold. 銀 starts with a voiced ぎ: silver.", [
    w("金", "きん", "gold", "Clear き - first place", [s("この指輪[ゆびわ]は金[きん]でできています。", "This ring is made of gold.")]),
    w("銀", "ぎん", "silver", "Voiced ぎ - second place", [s("オリンピックで銀[ぎん]メダルを取[と]りました。", "They won a silver medal at the Olympics.")]),
  ]),
  minimal("ryokou-rikou", "旅行 has a small ょ (りょ-こ-う): travel. 利口 has a plain り (り-こ-う): clever.", [
    w("旅行", "りょこう", "travel, trip", "りょ glides", [s("夏休[なつやす]みに家族[かぞく]で旅行[りょこう]します。", "I'm going on a trip with my family in the summer holidays.")]),
    w("利口", "りこう", "clever", "Plain り", [s("この犬[いぬ]はとても利口[りこう]です。", "This dog is very clever.")]),
  ]),
  minimal("chizu-chiizu", "地図 is short, ち-ず: a map. チーズ stretches ち into チー with the long mark ー: cheese.", [
    w("地図", "ちず", "map", "Two quick beats", [s("駅[えき]までの地図[ちず]を書[か]いてください。", "Please draw me a map to the station.")]),
    w("チーズ", "チーズ", "cheese", "Say cheese - hold the smile", [s("パンにチーズをのせて焼[や]きました。", "I put cheese on the bread and toasted it.")]),
  ]),
  minimal("toru-tooru", "取る is short, と-る: to take. 通る stretches the vowel, と-お-る: to pass through.", [
    w("取る", "とる", "take", "Short and quick - grab it", [s("棚[たな]の上[うえ]の本[ほん]を取[と]ってください。", "Please get the book from the shelf.", "取って")]),
    w("通る", "とおる", "pass through", "A long お, like a long road", [s("この道[みち]は車[くるま]がよく通[とお]ります。", "Cars often come along this road.", "通ります")]),
  ]),
  minimal("kako-kago", "過去 has a clear こ: the past. 籠 has a voiced ご: a basket or cage.", [
    w("過去", "かこ", "the past", "Clear こ", [s("過去[かこ]のことは忘[わす]れましょう。", "Let's forget the past.")]),
    w("籠", "かご", "basket, cage", "Voiced ご - woven bamboo ⺮", [s("籠[かご]にりんごがたくさん入[はい]っています。", "The basket is full of apples.")]),
  ]),
  minimal("gaka-gakka", "画家 is two quick beats, が-か: a painter. 学科 adds a small っ, a tiny catch - が-っ-か: a course of study.", [
    w("画家", "がか", "painter, artist", "Two quick beats", [s("ピカソは有名[ゆうめい]な画家[がか]です。", "Picasso is a famous painter.")]),
    w("学科", "がっか", "department, course of study", "A catch in the middle: っ", [s("どの学科[がっか]に入[はい]りたいですか。", "Which department do you want to join?")]),
  ]),
  minimal("daigaku-taigaku", "大学 starts with a voiced だ: university. 退学 starts with a clear た: leaving school for good.", [
    w("大学", "だいがく", "university", "Voiced だ - the big school 大", [s("兄[あに]は東京[とうきょう]の大学[だいがく]で勉強[べんきょう]しています。", "My older brother studies at a university in Tokyo.")]),
    w("退学", "たいがく", "dropping out of school", "Clear た - 退, stepping back out", [s("彼[かれ]は病気[びょうき]で高校[こうこう]を退学[たいがく]しました。", "He had to leave high school because of illness.")]),
  ]),
  minimal("kisoku-kizoku", "規則 has a clear そ: rules. 貴族 has a voiced ぞ: the nobility.", [
    w("規則", "きそく", "rule, regulation", "Clear そ", [s("学校[がっこう]の規則[きそく]を守[まも]ってください。", "Please follow the school rules.")]),
    w("貴族", "きぞく", "noble, aristocrat", "Voiced ぞ - 族, a family line", [s("昔[むかし]、この城[しろ]には貴族[きぞく]が住[す]んでいました。", "Long ago, nobles lived in this castle.")]),
  ]),
  minimal("sekai-seikai", "世界 is three beats, せ-か-い: the world. 正解 stretches せ into せい (said like せー), four beats: the right answer.", [
    w("世界", "せかい", "the world", "Three beats", [s("世界[せかい]で一番[いちばん]高[たか]い山[やま]はエベレストです。", "The highest mountain in the world is Everest.")]),
    w("正解", "せいかい", "correct answer", "A long せい - four beats", [s("この問題[もんだい]の正解[せいかい]はBです。", "The correct answer to this question is B.")]),
  ]),
];

// ---- 自 が or を ----------------------------------------------------------------

/** Intransitive (が - it happens) and transitive (を - someone does it) members. */
const pair = (
  slug: string,
  [iText, iReading, iMeaning, iJp, iEn, iSurface]: [string, string, string, string, string, string],
  [tText, tReading, tMeaning, tJp, tEn, tSurface]: [string, string, string, string, string, string]
) =>
  tadoushi(slug, `${iText} takes が - it happens by itself; ${tText} takes を - someone does it.`, [
    w(iText, iReading, iMeaning, `〜が${iText} - no one does it`, [s(iJp, iEn, iSurface)]),
    w(tText, tReading, tMeaning, `〜を${tText} - someone does it`, [s(tJp, tEn, tSurface)]),
  ]);

const TADOUSHI: MixupGroup[] = [
  pair("aku-akeru",
    ["開く", "あく", "open (by itself)", "風[かぜ]でドアが開[あ]きました。", "The door opened in the wind.", "開きました"],
    ["開ける", "あける", "open (something)", "暑[あつ]いので、窓[まど]を開[あ]けました。", "It was hot, so I opened the window.", "開けました"]),
  pair("shimaru-shimeru",
    ["閉まる", "しまる", "close (by itself)", "エレベーターのドアが閉[し]まります。", "The lift doors are closing.", "閉まります"],
    ["閉める", "しめる", "close (something)", "寒[さむ]いので、ドアを閉[し]めてください。", "It's cold, so please close the door.", "閉めて"]),
  pair("hajimaru-hajimeru",
    ["始まる", "はじまる", "begin (by itself)", "もうすぐ映画[えいが]が始[はじ]まります。", "The film is about to start.", "始まります"],
    ["始める", "はじめる", "begin (something)", "来月[らいげつ]から日本語[にほんご]の勉強[べんきょう]を始[はじ]めます。", "I'll start studying Japanese next month.", "始めます"]),
  pair("hairu-ireru",
    ["入る", "はいる", "go in, be inside", "箱[はこ]の中[なか]に何[なに]が入[はい]っていますか。", "What's in the box?", "入って"],
    ["入れる", "いれる", "put in", "コーヒーに砂糖[さとう]を入[い]れますか。", "Do you take sugar in your coffee?", "入れます"]),
  pair("deru-dasu",
    ["出る", "でる", "come out", "風邪[かぜ]をひいて、熱[ねつ]が出[で]ました。", "I caught a cold and ran a fever.", "出ました"],
    ["出す", "だす", "take out, hand in", "先生[せんせい]に宿題[しゅくだい]を出[だ]しました。", "I handed my homework in to the teacher.", "出しました"]),
  pair("kieru-kesu",
    ["消える", "きえる", "go out, disappear", "急[きゅう]に電気[でんき]が消[き]えました。", "The lights suddenly went out.", "消えました"],
    ["消す", "けす", "turn off, erase", "寝[ね]る前[まえ]に電気[でんき]を消[け]してください。", "Please turn off the light before you go to bed.", "消して"]),
  pair("tsuku-tsukeru",
    ["付く", "つく", "get stuck on", "シャツにコーヒーのしみが付[つ]いてしまいました。", "A coffee stain has got on my shirt.", "付いて"],
    ["付ける", "つける", "put on, attach", "料理[りょうり]にソースを付[つ]けて食[た]べます。", "I eat it with sauce on it.", "付けて"]),
  pair("tomaru-tomeru",
    ["止まる", "とまる", "stop (by itself)", "事故[じこ]で電車[でんしゃ]が止[と]まりました。", "The train stopped because of an accident.", "止まりました"],
    ["止める", "とめる", "stop (something)", "危[あぶ]ないので、ここで車[くるま]を止[と]めてください。", "It's dangerous, so please stop the car here.", "止めて"]),
  pair("ochiru-otosu",
    ["落ちる", "おちる", "fall", "木[き]から葉[は]が落[お]ちました。", "Leaves fell from the tree.", "落ちました"],
    ["落とす", "おとす", "drop", "電車[でんしゃ]の中[なか]で財布[さいふ]を落[お]としました。", "I dropped my wallet on the train.", "落としました"]),
  pair("okiru-okosu",
    ["起きる", "おきる", "happen, get up", "大[おお]きな地震[じしん]が起[お]きました。", "A big earthquake happened.", "起きました"],
    ["起こす", "おこす", "wake someone, cause", "明日[あした]の朝[あさ]、七時[しちじ]に私[わたし]を起[お]こしてください。", "Please wake me at seven tomorrow morning.", "起こして"]),
  pair("kowareru-kowasu",
    ["壊れる", "こわれる", "break (by itself)", "落[お]としたら、時計[とけい]が壊[こわ]れました。", "When I dropped my watch, it broke.", "壊れました"],
    ["壊す", "こわす", "break (something)", "弟[おとうと]が私[わたし]のおもちゃを壊[こわ]しました。", "My younger brother broke my toy.", "壊しました"]),
  pair("kimaru-kimeru",
    ["決まる", "きまる", "be decided", "旅行[りょこう]の日[ひ]がやっと決[き]まりました。", "The date of the trip is finally set.", "決まりました"],
    ["決める", "きめる", "decide", "自分[じぶん]で大学[だいがく]を決[き]めました。", "I chose my university myself.", "決めました"]),
  pair("atsumaru-atsumeru",
    ["集まる", "あつまる", "gather (by itself)", "駅[えき]の前[まえ]に人[ひと]がたくさん集[あつ]まっています。", "Lots of people have gathered in front of the station.", "集まって"],
    ["集める", "あつめる", "collect", "弟[おとうと]は切手[きって]を集[あつ]めています。", "My younger brother collects stamps.", "集めて"]),
  pair("kawaru-kaeru",
    ["変わる", "かわる", "change (by itself)", "信号[しんごう]が青[あお]に変[か]わりました。", "The traffic light turned green.", "変わりました"],
    ["変える", "かえる", "change (something)", "髪[かみ]の色[いろ]を変[か]えました。", "I changed my hair colour.", "変えました"]),
  pair("agaru-ageru",
    ["上がる", "あがる", "go up, rise", "来月[らいげつ]から電気[でんき]代[だい]が上[あ]がります。", "The electricity bill goes up from next month.", "上がります"],
    ["上げる", "あげる", "raise", "分[わ]かった人[ひと]は手[て]を上[あ]げてください。", "If you understand, please raise your hand.", "上げて"]),
  pair("sagaru-sageru",
    ["下がる", "さがる", "go down, fall", "薬[くすり]を飲[の]んで、熱[ねつ]が下[さ]がりました。", "I took medicine and my fever went down.", "下がりました"],
    ["下げる", "さげる", "lower", "うるさいので、音量[おんりょう]を下[さ]げてください。", "It's loud, so please turn the volume down.", "下げて"]),
  pair("naoru-naosu",
    ["直る", "なおる", "be fixed", "自転車[じてんしゃ]のブレーキが直[なお]りました。", "The bike's brakes have been fixed.", "直りました"],
    ["直す", "なおす", "fix", "父[ちち]が壊[こわ]れたいすを直[なお]しました。", "My father fixed the broken chair.", "直しました"]),
  pair("mitsukaru-mitsukeru",
    ["見つかる", "みつかる", "be found", "なくした鍵[かぎ]が見[み]つかりました。", "The key I lost has turned up.", "見つかりました"],
    ["見つける", "みつける", "find", "駅[えき]の近[ちか]くでいい店[みせ]を見[み]つけました。", "I found a good shop near the station.", "見つけました"]),
  pair("tsuzuku-tsuzukeru",
    ["続く", "つづく", "continue (by itself)", "雨[あめ]が一週間[いっしゅうかん]続[つづ]いています。", "It has been raining for a week.", "続いて"],
    ["続ける", "つづける", "continue (something)", "毎日[まいにち]日本語[にほんご]の勉強[べんきょう]を続[つづ]けています。", "I keep studying Japanese every day.", "続けて"]),
  pair("todoku-todokeru",
    ["届く", "とどく", "arrive, reach", "昨日[きのう]注文[ちゅうもん]した本[ほん]が届[とど]きました。", "The book I ordered yesterday has arrived.", "届きました"],
    ["届ける", "とどける", "deliver, hand in", "忘[わす]れ物[もの]を交番[こうばん]に届[とど]けました。", "I took the lost item to the police box.", "届けました"]),
  pair("nokoru-nokosu",
    ["残る", "のこる", "be left over", "冷蔵庫[れいぞうこ]にケーキが少[すこ]し残[のこ]っています。", "There's a little cake left in the fridge.", "残って"],
    ["残す", "のこす", "leave (something)", "野菜[やさい]を残[のこ]さないで食[た]べなさい。", "Eat your vegetables, don't leave them.", "残さないで"]),
  pair("narabu-naraberu",
    ["並ぶ", "ならぶ", "line up", "店[みせ]の前[まえ]に人[ひと]が並[なら]んでいます。", "People are lining up in front of the shop.", "並んで"],
    ["並べる", "ならべる", "line (things) up", "テーブルにお皿[さら]を並[なら]べてください。", "Please set out the plates on the table.", "並べて"]),
  pair("fueru-fuyasu",
    ["増える", "ふえる", "increase (by itself)", "最近[さいきん]、外国[がいこく]からの観光客[かんこうきゃく]が増[ふ]えています。", "Recently the number of tourists from abroad has been growing.", "増えて"],
    ["増やす", "ふやす", "increase (something)", "毎日[まいにち]覚[おぼ]える単語[たんご]の数[かず]を増[ふ]やしています。", "I'm raising the number of words I learn each day.", "増やして"]),
  pair("wareru-waru",
    ["割れる", "われる", "break, crack", "地震[じしん]で窓[まど]ガラスが割[わ]れました。", "The window glass broke in the earthquake.", "割れました"],
    ["割る", "わる", "break (something)", "子[こ]どもがボールで窓[まど]を割[わ]りました。", "A child broke the window with a ball.", "割りました"]),
  pair("taoreru-taosu",
    ["倒れる", "たおれる", "fall over", "強[つよ]い風[かぜ]で木[き]が倒[たお]れました。", "The tree fell over in the strong wind.", "倒れました"],
    ["倒す", "たおす", "knock over", "走[はし]っていて、自転車[じてんしゃ]を倒[たお]してしまいました。", "I was running and knocked a bike over.", "倒して"]),
  pair("sodatsu-sodateru",
    ["育つ", "そだつ", "grow up", "庭[にわ]のトマトが大[おお]きく育[そだ]ちました。", "The tomatoes in the garden have grown big.", "育ちました"],
    ["育てる", "そだてる", "raise, grow", "母[はは]は一人[ひとり]で三人[さんにん]の子[こ]どもを育[そだ]てました。", "My mother raised three children on her own.", "育てました"]),
  pair("yogoreru-yogosu",
    ["汚れる", "よごれる", "get dirty", "服[ふく]がどろで汚[よご]れました。", "My clothes got muddy.", "汚れました"],
    ["汚す", "よごす", "make dirty", "子[こ]どもがジュースで服[ふく]を汚[よご]しました。", "The child got juice on his clothes.", "汚しました"]),
  pair("hieru-hiyasu",
    ["冷える", "ひえる", "get cold", "冷蔵庫[れいぞうこ]でビールが冷[ひ]えています。", "The beer is chilling in the fridge.", "冷えて"],
    ["冷やす", "ひやす", "chill (something)", "暑[あつ]い日[ひ]は、スイカを冷[ひ]やして食[た]べます。", "On hot days I chill a watermelon before eating it.", "冷やして"]),
  pair("waku-wakasu",
    ["沸く", "わく", "boil", "お湯[ゆ]が沸[わ]きました。", "The water has boiled.", "沸きました"],
    ["沸かす", "わかす", "boil (something)", "お茶[ちゃ]をいれるので、お湯[ゆ]を沸[わ]かしてください。", "I'm making tea, so please boil some water.", "沸かして"]),
];

export const SOUND_MIXUPS: MixupGroup[] = [...HOMOPHONES, ...HOMOPHONES_ONYOMI, ...DOJIKUN, ...DOKEI, ...MINIMAL, ...TADOUSHI];
