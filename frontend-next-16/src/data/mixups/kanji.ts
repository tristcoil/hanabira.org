// Family 形 - look-alike kanji. Candidates came from the KanjiVG similarity
// ranking (scripts/confusables/kanji_similarity.py) plus the classic pairs
// every teacher warns about; each group is authored and double-checked.
// `tell` states a visible difference (a stroke, a radical, a shared part).
// Hooks are mnemonics - memorable, not etymology.
// Levels, readings, example kana/glosses/audio and stroke diffs are generated.

import type { MixupGroup, MixupMember } from "./types";

const m = (text: string, meaning: string, hook: string, examples: string[]): MixupMember => ({
  text,
  meaning,
  hook,
  examples,
});

const g = (slug: string, tell: string, members: MixupMember[], note?: string): MixupGroup => ({
  slug,
  family: "kanji",
  members,
  tell,
  ...(note ? { note } : {}),
});

const GROUPS: MixupGroup[] = [
  // ---- Single-stroke and dot differences -------------------------------
  g("mi-matsu", "Compare the two horizontal strokes: in 末 the top one is longer, in 未 the top one is shorter.", [
    m("未", "not yet", "Short top branch - the tree hasn't grown yet", ["未来", "未満"]),
    m("末", "end, tip", "Long top branch - reaching the very end", ["月末", "末っ子"]),
  ]),
  g("tsuchi-shi", "土 has the longer stroke at the bottom; 士 has it at the top.", [
    m("土", "earth, soil", "Long line at the bottom - the ground", ["土曜日", "土地"]),
    m("士", "samurai, professional", "Long line on top - a warrior standing tall", ["博士", "武士"]),
  ]),
  g("hito-iru-hachi", "人: the left stroke is the long one. 入: the right stroke is the long one. 八: the two strokes don't touch.", [
    m("人", "person", "A person striding forward on the left leg", ["大人", "外国人"]),
    m("入", "enter", "The right stroke leads - stepping in through a door", ["入口", "入る"]),
    m("八", "eight", "Two strokes apart, like an open door", ["八つ", "八百屋"]),
  ]),
  g("dai-inu-futoi", "Watch the dot: none in 大, top right in 犬, bottom middle in 太.", [
    m("大", "big", "A person with arms spread wide", ["大学", "大きい"]),
    m("犬", "dog", "The dot is the dog's ear", ["犬"]),
    m("太", "fat, thick", "The dot sits low - a heavy belly", ["太い", "太陽"]),
  ]),
  g("hi-me-shiro-ji", "Count the bars and look for a tick: 日 has one bar, 目 two; 白 is 日 with a tick on top, 自 is 目 with a tick on top.", [
    m("日", "sun, day", "One bar - the sun", ["毎日", "日曜日"]),
    m("目", "eye", "Two bars - an eye turned upright", ["目", "目的"]),
    m("白", "white", "A ray of light above the sun", ["白い", "真っ白"]),
    m("自", "self", "A nose with a tick - point at your nose to say 'me'", ["自分", "自動車"]),
  ]),
  g("shiro-hyaku", "百 is 白 with a flat lid 一 on top.", [
    m("白", "white", "Just the white sun, a tick on top", ["白", "白い"]),
    m("百", "hundred", "One (一) lid over white - one hundred", ["百", "八百屋"]),
  ]),
  g("migi-ishi", "In 右 the falling stroke crosses above the top bar; in 石 it starts under the bar like a cliff edge.", [
    m("右", "right", "A hand (ナ) over a mouth - you eat with your right", ["右", "左右"]),
    m("石", "stone", "A rock 口 under a cliff 厂", ["石", "石油"]),
  ]),
  g("migi-hidari", "Both start with ナ. Underneath, 右 (right) has 口 and 左 (left) has 工.", [
    m("右", "right", "口 mouth - the hand you eat with", ["右", "左右"]),
    m("左", "left", "工 tool - the hand that holds the work", ["左", "左利き"]),
  ], "Stroke order differs too: 右 starts with the falling stroke ノ, 左 starts with the horizontal 一."),
  g("go-ushi", "牛 has a horn: its vertical stroke pokes out above the top. In 午 it doesn't.", [
    m("午", "noon", "No horn - the sun at its highest point, flat", ["午後", "午前"]),
    m("牛", "cow", "The vertical pokes up like a horn", ["牛乳", "牛肉"]),
  ]),
  g("sen-hosu", "The top stroke: slanted ノ in 千, flat 一 in 干.", [
    m("千", "thousand", "A slanted top", ["千"]),
    m("干", "dry", "A flat top, like laundry on a line", ["干す", "若干"]),
  ]),
  g("ten-otto", "In 夫 the vertical stroke pokes up through the top line; in 天 the top line caps it.", [
    m("天", "heaven, sky", "The sky is a lid over a big person 大", ["天気", "天候"]),
    m("夫", "husband", "His head (hairpin) sticks out above the line", ["夫婦", "大丈夫"]),
  ]),
  g("yasumu-karada", "休 is a person 亻 plus a tree 木; 体 adds one short bar across the trunk (本).", [
    m("休", "rest", "A person leaning on a tree 木", ["休み", "休む"]),
    m("体", "body", "Person + 本 (the root/origin) - the body", ["体", "全体"]),
  ]),
  g("ta-yu-shin", "Inside the box: 田 keeps the stroke inside, 由 lets it out the top, 申 lets it out both ends.", [
    m("田", "rice field", "A field, neatly fenced", ["田舎", "田"]),
    m("由", "reason", "A sprout growing out of the field", ["理由", "自由"]),
    m("申", "say (humble)", "A stroke straight through - to state", ["申す", "申し込む"]),
  ]),
  g("katana-chikara", "In 力 the falling stroke crosses above the hook; in 刀 it starts at the corner and doesn't cross.", [
    m("刀", "sword", "The blade stays under the hilt", ["刀"]),
    m("力", "power", "A flexed arm - the stroke punches through", ["力", "努力"]),
  ]),
  g("ya-ushinau", "Watch the long falling stroke: in 失 it pokes up through the top bar; in 矢 it stops at the bar.", [
    m("矢", "arrow", "The arrowhead sits on top", ["矢印"]),
    m("失", "lose", "Something slips out through the top", ["失敗", "失う"]),
  ]),
  g("ou-tama-shu", "Start from 王: a dot inside at the bottom right makes 玉, a dot on top makes 主.", [
    m("王", "king", "Three lines joined - heaven, people, earth", ["王様", "女王"]),
    m("玉", "ball, jewel", "The king's jewel tucked at his side", ["玉"]),
    m("主", "master, main", "A flame on top of a lamp stand - the master of the house", ["主に", "主婦"]),
  ]),
  g("mizu-koori-ei", "Watch the dot: 氷 has a dot on the left, 永 has it on top, 水 has none.", [
    m("水", "water", "Flowing water, no dot", ["水", "水道"]),
    m("氷", "ice", "A frozen drop stuck on the side", ["氷"]),
    m("永", "eternal", "A drop on top, flowing forever", ["永遠", "永久"]),
  ]),
  g("man-hou", "方 has a dot on top; 万 has a flat bar and no dot.", [
    m("万", "ten thousand", "Flat top, no dot", ["万", "万年筆"]),
    m("方", "direction, way", "The dot points the way", ["夕方", "両方"]),
  ]),
  g("haha-mai", "毎 is 母 wearing a hat 𠂉 on top.", [
    m("母", "mother", "Mother, no hat", ["お母さん", "母親"]),
    m("毎", "every", "Mother puts on her hat every day", ["毎日", "毎朝"]),
  ]),
  g("ima-rei", "Under the same roof: 今 ends in a single fold, 令 has マ with a vertical tail.", [
    m("今", "now", "A roof and one fold", ["今", "今日"]),
    m("令", "order, command", "The tail is someone kneeling to receive an order", ["命令"]),
  ]),
  g("ryo-zoku", "Same flag on the left. Under the flag: marching people in 旅, an arrow 矢 in 族.", [
    m("旅", "travel", "People marching under a flag", ["旅行", "旅館"]),
    m("族", "family, tribe", "A tribe gathered under a flag with arrows", ["家族", "民族"]),
  ]),
  g("kon-in", "Inside the box: a tree 木 in 困, 大 in 因.", [
    m("困", "troubled", "A tree boxed in with no room to grow", ["困る"]),
    m("因", "cause", "A big person on a mat - the cause", ["原因"]),
  ]),
  g("ken-maki", "Same top. Underneath: a knife 刀 in 券, a curl 己 in 巻.", [
    m("券", "ticket", "Cut with a knife - a ticket", ["券", "定期券"]),
    m("巻", "roll, volume", "The curl rolls up - a scroll", ["巻く"]),
  ]),

  // ---- One kanji inside another -----------------------------------------
  g("kan-kan-kan", "Start from 官 (official). Bamboo ⺮ on top makes 管 (pipe, manage); food 飠 on the left makes 館 (hall).", [
    m("官", "official", "An official under a roof", ["警官"]),
    m("管", "pipe, manage", "Bamboo on top - a bamboo pipe", ["管理", "管"]),
    m("館", "hall, building", "Where officials are fed - a hall", ["図書館", "旅館"]),
  ]),
  g("gi-gi-gi", "Start from 義 (justice). Add words 言 for 議 (discussion), a person 亻 for 儀 (ceremony), a cow 牛 for 犠 (sacrifice).", [
    m("義", "justice, duty", "The sheep 羊 on top - what is right", ["義務", "主義"]),
    m("議", "discussion", "Words about what is right - debate", ["会議", "議論"]),
    m("儀", "ceremony, manners", "A person doing what is right - manners", ["礼儀", "行儀"]),
    m("犠", "sacrifice", "The ox offered for what is right", ["犠牲"]),
  ]),
  g("tanoshii-kusuri", "薬 is 楽 with grass 艹 on top.", [
    m("楽", "fun, music, ease", "Music played on a wooden stand", ["楽しい", "音楽"]),
    m("薬", "medicine", "Herbs (艹) that make you feel good (楽)", ["薬", "薬局"]),
  ]),
  g("ugoku-hataraku", "働 is 動 with a person 亻 in front.", [
    m("動", "move", "Heavy 重 + power 力 - moving something", ["動く", "動物"]),
    m("働", "work", "A person who moves - working", ["働く", "労働"]),
  ]),
  g("zou-zou", "像 is 象 with a person 亻: an image made of someone.", [
    m("象", "elephant, phenomenon", "The elephant, drawn standing up", ["印象", "現象"]),
    m("像", "statue, image", "A person's likeness", ["想像", "映像"]),
  ]),
  g("sai-satsu", "撮 is 最 with a hand 扌.", [
    m("最", "most", "The sun 日 over the ear - the utmost", ["最近", "最初"]),
    m("撮", "take a photo", "You press the shutter by hand", ["撮る", "撮影"]),
  ]),
  g("michi-michibiku", "導 is 道 with 寸 (a hand) underneath.", [
    m("道", "road, way", "A head 首 moving along 辶", ["道", "水道"]),
    m("導", "guide, lead", "A hand leading you along the road", ["指導", "導く"]),
  ]),
  g("nou-koi", "濃 is 農 with water 氵.", [
    m("農", "farming", "The fields at dawn", ["農業", "農家"]),
    m("濃", "thick, strong", "Farm water - dense and thick", ["濃い"]),
  ]),
  g("zou-zou-zou", "臓 is 蔵 with the body radical 月.", [
    m("蔵", "storehouse", "A storehouse behind grass", ["冷蔵庫"]),
    m("臓", "internal organ", "The body's storehouses", ["心臓", "内臓"]),
  ]),
  g("kai-mina", "階 is 皆 with the hill 阝 on the left.", [
    m("皆", "everyone", "Everyone, side by side", ["皆さん", "皆"]),
    m("階", "floor, stairs", "Steps up a hill - floors", ["階段"]),
  ]),
  g("retsu-rei", "例 is 列 with a person 亻.", [
    m("列", "row, line", "A line of things, cut even with a knife 刂", ["列", "列車"]),
    m("例", "example", "One person from the line held up as an example", ["例えば", "例"]),
  ]),
  g("zen-nen", "燃 is 然 with fire 火 on the left.", [
    m("然", "so, like that", "Already has fire 灬 at the bottom", ["自然", "全然"]),
    m("燃", "burn", "Extra fire on the side - it burns", ["燃える"]),
  ]),
  g("ki-ki", "汽 adds water 氵 to 气; 気 has メ inside.", [
    m("気", "spirit, air", "Air with メ inside", ["天気", "電気"]),
    m("汽", "steam", "Air plus water - steam", ["汽車"]),
  ]),
  g("soku-soku-soku", "Start from 則 (rule). A person 亻 beside it makes 側 (side); water 氵 makes 測 (measure).", [
    m("則", "rule", "A rule cut into a bronze vessel", ["規則"]),
    m("側", "side", "A person standing at the side", ["両側"]),
    m("測", "measure", "Measuring how deep the water is", ["予測", "測る"]),
  ]),

  // ---- Same right side, different radical --------------------------------
  g("matsu-motsu-toku-toki", "Same right side 寺. The left side is the meaning: road 彳 for 待, hand 扌 for 持, cow 牛 for 特, sun 日 for 時.", [
    m("待", "wait", "Waiting on the road", ["待つ", "期待"]),
    m("持", "hold", "Held in the hand", ["持つ", "気持ち"]),
    m("特", "special", "A special cow", ["特に", "特別"]),
    m("時", "time", "The sun marks the time", ["時間", "時計"]),
  ]),
  g("tou-ma-kiku", "Look inside the gate 門: a mouth 口 in 問, the sun 日 in 間, an ear 耳 in 聞.", [
    m("問", "question", "A mouth at the gate asks", ["質問", "問題"]),
    m("間", "interval, between", "Sun shining through the gap", ["時間", "間に合う"]),
    m("聞", "hear, ask", "An ear at the gate listens", ["聞く", "新聞"]),
  ]),
  g("hiraku-shimeru-kan", "Inside the gate 門: 开 in 開 (open), 才 in 閉 (close), 关 in 関 (barrier, connection).", [
    m("開", "open", "Two hands pushing the doors apart", ["開ける", "開始"]),
    m("閉", "close", "A bar across the gate", ["閉める", "閉じる"]),
    m("関", "barrier, connection", "A checkpoint gate", ["関係", "玄関"]),
  ]),
  g("kau-kasu", "Both are money 貝. On top: a net 罒 in 買 (buy), 代 in 貸 (lend).", [
    m("買", "buy", "Catching goods in a net with money", ["買う", "買い物"]),
    m("貸", "lend", "Money given in place (代) of yours", ["貸す", "貸し出し"]),
  ], "The opposite of 貸す (lend) is 借りる (borrow) - a different kanji altogether."),
  g("gaku-ji", "Both have a child 子 under a roof. 学 has three strokes ⺍ over its roof; 字 has a plain roof 宀 with one dot.", [
    m("学", "study", "A child learning, with sparks of thought on top", ["学生", "学校"]),
    m("字", "character, letter", "A child at home writing letters", ["漢字", "文字"]),
  ]),
  g("yomu-tsuzuku", "Same right side 売. Words 言 make 読 (read); thread 糸 makes 続 (continue).", [
    m("読", "read", "Words you sell - reading aloud", ["読む", "読書"]),
    m("続", "continue", "A thread that keeps going", ["続く", "続ける"]),
  ]),
  g("hanasu-go", "Both are speech 言. 話 has 舌 (tongue); 語 has 吾 (五 over 口).", [
    m("話", "talk", "Words with a tongue - talking", ["話す", "電話"]),
    m("語", "language, word", "Five mouths - a language", ["英語", "単語"]),
  ]),
  g("sumu-sosogu-hashira", "Same right side 主. A person 亻 lives (住), water 氵 is poured (注), wood 木 makes a pillar (柱).", [
    m("住", "live, reside", "A person who is master of the house", ["住む", "住所"]),
    m("注", "pour, attention", "Water poured in", ["注意", "注文"]),
    m("柱", "pillar", "The main piece of wood", ["電柱", "柱"]),
  ]),
  g("sumu-ou", "往 has the double stroke 彳 (road); 住 has the single person 亻.", [
    m("住", "live, reside", "A person staying put", ["住む", "住所"]),
    m("往", "go", "Going along the road - there and back", ["往復"]),
  ]),
  g("tsukau-ben", "The right side decides: in 使 (吏) a stroke pokes up through the top bar and the box 口 is single; in 便 (更) the box has two rooms, like 日.", [
    m("使", "use", "A person using an official (吏)", ["使う", "大使館"]),
    m("便", "convenience, mail", "A person who makes things easier", ["便利", "郵便局"]),
  ]),
  g("yuki-kumo-den-kaminari", "All weather under rain 雨. Below it: ヨ for 雪 (snow), 云 for 雲 (cloud), 田 for 雷 (thunder), and 田 with a tail for 電 (electricity).", [
    m("雪", "snow", "Rain you can sweep with a broom (ヨ)", ["雪"]),
    m("雲", "cloud", "Rain rising (云) - a cloud", ["雲"]),
    m("電", "electricity", "The lightning escapes with a tail", ["電気", "電車"]),
    m("雷", "thunder", "Rain crashing onto the fields 田", ["雷"]),
  ]),
  g("kaeru-fu-sou", "Same broom 帚 on the right. Left: two short strokes for 帰 (return), woman 女 for 婦, hand 扌 for 掃 (sweep).", [
    m("帰", "return home", "Coming home to the broom", ["帰る", "帰り"]),
    m("婦", "woman, wife", "A woman with a broom (an old-fashioned picture)", ["主婦", "夫婦"]),
    m("掃", "sweep", "A hand holding the broom", ["掃除"]),
  ]),
  g("un-ren", "Both move along 辶. 連 carries a plain car 車; 運 carries 軍 (車 under a cover 冖).", [
    m("運", "carry, luck", "An army (軍) on the move - transport", ["運転", "運ぶ"]),
    m("連", "take along, link", "Cars in a row - linked", ["連れる", "連絡"]),
  ]),
  g("tori-shima-naku", "Start from 鳥 (bird): 島 sets it on a mountain (the four dots become 山), 鳴 gives it a mouth 口.", [
    m("鳥", "bird", "Four dots for the tail feathers", ["鳥", "小鳥"]),
    m("島", "island", "A bird resting on a mountain in the sea", ["島", "半島"]),
    m("鳴", "sing, cry, ring", "A bird opening its mouth", ["鳴く", "鳴る"]),
  ]),
  g("meshi-nomu-kan", "All start with food 飠. Right side: 反 for 飯 (meal), 欠 (an open mouth) for 飲 (drink), 官 for 館 (hall).", [
    m("飯", "meal, rice", "Food turned over (反) in the pot", ["御飯", "夕飯"]),
    m("飲", "drink", "An open mouth 欠", ["飲む", "飲み物"]),
    m("館", "hall, building", "Where officials (官) dine", ["図書館", "映画館"]),
  ]),
  g("hare-kiyoi-jou-sei", "Same right side 青 (blue). Left: sun 日 for 晴 (clear sky), water 氵 for 清 (pure), heart 忄 for 情 (feelings), rice 米 for 精 (refined, spirit).", [
    m("晴", "clear weather", "Sun and blue sky", ["晴れ", "晴れる"]),
    m("清", "pure, clean", "Clear blue water", ["清潔", "清掃"]),
    m("情", "feelings", "A heart feeling blue", ["感情", "情報"]),
    m("精", "refined, spirit", "Polished white rice", ["精神"]),
  ]),
  g("shiki-shoku-ori", "Same right side 戠. Left: words 言 for 識 (know), thread 糸 for 織 (weave), ear 耳 for 職 (job).", [
    m("識", "know", "Words you know", ["知識", "常識"]),
    m("織", "weave", "Thread on a loom", ["組織"]),
    m("職", "job, post", "Listening to the boss - your job", ["職業", "就職"]),
  ]),
  g("tsumu-seki", "Same right side 責. Grain 禾 for 積 (pile up); thread 糸 for 績 (achievements, results).", [
    m("積", "pile up", "Grain heaped in a pile", ["積もる", "面積"]),
    m("績", "achievements", "Thread spun day after day - results", ["成績", "実績"]),
  ]),
  g("fuku-return-double-belly", "Same right side 复, all read ふく. Road 彳 for 復 (return, again), clothing 衤 for 複 (double), body 月 for 腹 (belly).", [
    m("復", "return, again", "Back along the road", ["復習", "回復"]),
    m("複", "double, multiple", "Layers of clothing", ["複雑", "複数"]),
    m("腹", "belly", "The body part", ["お腹", "腹"]),
  ]),
  g("ken-steep-inspect-test", "Same right side, all read けん. Hill 阝 for 険 (steep, danger), wood 木 for 検 (inspect), horse 馬 for 験 (test).", [
    m("険", "steep, danger", "A dangerous hill", ["危険", "冒険"]),
    m("検", "inspect", "Checking the timber", ["検査", "検討"]),
    m("験", "test", "Testing the horse", ["試験", "経験"]),
  ]),
  g("yu-rin-ron", "輪 and 論 share 侖: with a car 車 it is 輪 (wheel), with words 言 it is 論 (argument). 輸 keeps the car but swaps in 俞: transport.", [
    m("輸", "transport", "Shipping cargo by vehicle", ["輸入", "輸出"]),
    m("輪", "wheel, ring", "The car's wheels in neat order", ["指輪", "車輪"]),
    m("論", "argument, theory", "Words in neat order - an argument", ["結論", "議論"]),
  ]),
  g("atsui-sho-cho", "Same body 者. On top: sun 日 for 暑 (hot), net 罒 for 署 (signature, office), grass 艹 for 著 (author).", [
    m("暑", "hot (weather)", "The sun beating down", ["暑い", "蒸し暑い"]),
    m("署", "signature, office", "A net of officials - the station", ["署名", "消防署"]),
    m("著", "author, notable", "A writer among the grass", ["著者"]),
  ]),
  g("kureru-haka-maku-bo", "Same top 莫. Underneath: sun 日 for 暮 (dusk, living), earth 土 for 墓 (grave), cloth 巾 for 幕 (curtain), power 力 for 募 (recruit).", [
    m("暮", "dusk, make a living", "The sun sinking into the grass", ["暮らす", "暮れる"]),
    m("墓", "grave", "Earth heaped over it", ["墓"]),
    m("幕", "curtain", "A cloth hung across the stage", ["幕"]),
    m("募", "recruit, collect", "Calling for strength (力)", ["募集"]),
  ]),
  g("oku-oku", "Same right side 意. A person 亻 for 億 (hundred million); a heart 忄 for 憶 (memory).", [
    m("億", "hundred million", "More people than you can imagine", ["億"]),
    m("憶", "memory", "What the heart remembers", ["記憶"]),
  ]),
  g("kou-structure-lecture-buy", "Same right side 冓, all read こう. Wood 木 for 構 (structure), words 言 for 講 (lecture), money 貝 for 購 (purchase).", [
    m("構", "structure", "A wooden frame", ["結構", "構成"]),
    m("講", "lecture", "Words in a structured talk", ["講義", "講演"]),
    m("購", "purchase", "Money exchanged", ["購入"]),
  ]),
  g("fuku-haba-fuku-tomi", "Same core 畐 (a full jar). Altar 礻 for 福 (fortune), cloth 巾 for 幅 (width), knife 刂 for 副 (vice-, sub-), roof 宀 for 富 (wealth).", [
    m("福", "fortune", "A full jar on the altar", ["幸福"]),
    m("幅", "width", "The width of a cloth", ["幅"]),
    m("副", "vice-, sub-", "Cut off - the second one", ["副詞"]),
    m("富", "wealth", "A full jar under your roof", ["豊富"]),
  ]),
  g("ba-yu-you", "Same right side 昜 (sunlight). Earth 土 for 場 (place), water 氵 for 湯 (hot water), hill 阝 for 陽 (sunshine).", [
    m("場", "place", "Sunny ground - a place", ["場所", "会場"]),
    m("湯", "hot water", "Sun-warmed water", ["湯"]),
    m("陽", "sunshine", "Sun on the hillside", ["太陽", "陽気"]),
  ]),
  g("ka-chin", "Both are money 貝. On top: 化 (change) for 貨 (currency, goods); 任 (entrust) for 賃 (rent, wages).", [
    m("貨", "currency, goods", "Money you change for goods", ["硬貨", "貨物"]),
    m("賃", "rent, fee", "Money entrusted to someone", ["家賃", "運賃"]),
  ]),
  g("hin-ka", "Both are money 貝. On top: 分 (divide) for 貧 (poor); 化 for 貨 (currency).", [
    m("貧", "poor", "Money split up until little is left", ["貧しい", "貧乏"]),
    m("貨", "currency, goods", "Money that changes hands", ["硬貨", "貨物"]),
  ]),
  g("midori-roku-en", "緑 and 録 share 录: thread 糸 for 緑 (green), metal 金 for 録 (record). 縁 keeps the thread 糸 but its right side is 彖: edge, fate.", [
    m("緑", "green", "Dyed green thread", ["緑"]),
    m("録", "record", "Carved into metal - a record", ["記録", "録音"]),
    m("縁", "edge, fate", "The thread that ties people together", ["縁", "縁側"]),
  ]),
  g("chi-shoku-chi", "Same part 直 (straight). Person 亻 for 値 (price), tree 木 for 植 (plant), net 罒 on top for 置 (put).", [
    m("値", "price, value", "What a person is worth", ["値段", "価値"]),
    m("植", "plant", "A tree set straight in the ground", ["植物", "植える"]),
    m("置", "put, place", "Set down straight", ["置く", "位置"]),
  ]),
  g("kou-kaku-kou-kou", "All built on 交 (cross). Tree 木 for 校 (school), car 車 for 較 (compare), power 力 for 効 (effect), town 阝 for 郊 (suburbs).", [
    m("校", "school", "Wooden school building", ["学校", "高校"]),
    m("較", "compare", "Cars side by side", ["比較"]),
    m("効", "effect", "Power that works", ["効果", "効く"]),
    m("郊", "suburbs", "Where town meets country", ["郊外"]),
  ]),
  g("kaesu-saka-ita-han", "Same 反 (turn over). Movement 辶 for 返 (return), earth 土 for 坂 (slope), wood 木 for 板 (board), food 飠 for 飯 (meal).", [
    m("返", "return", "Turn around and go back", ["返す", "返事"]),
    m("坂", "slope", "Earth that tilts", ["坂"]),
    m("板", "board", "A flat piece of wood", ["板", "黒板"]),
    m("飯", "meal, rice", "Food turned in the pot", ["御飯", "夕飯"]),
  ]),
  g("bu-to", "Both have 阝 on the right (a town). Left: 咅 (立 over 口) for 部 (section); 者 for 都 (capital).", [
    m("部", "section, part", "A section of town", ["部屋", "全部"]),
    m("都", "capital", "A town full of people 者", ["都合", "都会"]),
  ]),
  g("kan-kan-ken-kan", "Built on the same heron shape. See 見 for 観 (view), open mouth 欠 for 歓 (joy), tree 木 on the left for 権 (rights), power 力 for 勧 (recommend).", [
    m("観", "view", "Watching the heron", ["観光", "観客"]),
    m("歓", "joy, welcome", "An open mouth cheering", ["歓迎"]),
    m("権", "rights, power", "The tree on the left", ["権利"]),
    m("勧", "recommend", "Putting your strength behind it", ["勧める"]),
  ]),
  g("kei-kei-kei", "Same right side 圣, all read けい. Thread 糸 for 経 (pass through, economy), car 車 for 軽 (light), road 彳 for 径 (path, diameter).", [
    m("経", "pass through", "The warp thread runs through", ["経済", "経験"]),
    m("軽", "light (weight)", "A light cart", ["軽い"]),
    m("径", "path, diameter", "A straight path", ["直径", "半径"]),
  ]),
  g("yaku-tou-setsu", "Same right side 殳 (a hand with a stick). Road 彳 for 役 (role), hand 扌 for 投 (throw), words 言 for 設 (set up).", [
    m("役", "role, use", "A job to do on the road", ["役に立つ", "役割"]),
    m("投", "throw", "The hand throws", ["投げる", "投票"]),
    m("設", "set up", "Words that establish", ["設計", "建設"]),
  ]),
  g("kakari-mago", "Same right side 系 (lineage). A person 亻 for 係 (in charge, relation); a child 子 for 孫 (grandchild).", [
    m("係", "in charge, relation", "The person connected to it", ["関係", "係"]),
    m("孫", "grandchild", "The family line continues through a child", ["孫"]),
  ]),
  g("oru-seki", "Same axe 斤 on the right. Hand 扌 for 折 (fold, break), tree 木 for 析 (analyse), altar 礻 for 祈 (pray).", [
    m("折", "fold, break", "Breaking it by hand", ["折る", "骨折"]),
    m("析", "analyse", "Splitting wood apart", ["分析"]),
    m("祈", "pray", "At the altar", ["祈る"]),
  ]),
  g("rou-kou", "Same top 耂. Underneath: 匕 (a bent figure) for 老 (old); 丂 for 考 (think).", [
    m("老", "old", "A bent old figure", ["老人"]),
    m("考", "think", "Thinking it through", ["考える", "参考"]),
  ]),
  g("sei-sei", "Same right side 生 (birth). Heart 忄 for 性 (nature, gender); woman 女 for 姓 (family name).", [
    m("性", "nature, gender", "What you're born with in your heart", ["女性", "性格"]),
    m("姓", "surname", "The name you're born into", ["姓"]),
  ]),
  g("kou-kou-success-attack", "Same left side 工. Power 力 for 功 (achievement); a striking hand 攵 for 攻 (attack).", [
    m("功", "achievement", "Work plus effort", ["成功"]),
    m("攻", "attack", "Striking with a tool", ["攻撃", "専攻"]),
  ]),
  g("wakai-nigai", "Both have grass 艹 on top. Under it: 右 for 若 (young), crossed by a slanting ノ; 古 (old) for 苦 (bitter), crossed by a straight 十.", [
    m("若", "young", "Fresh shoots picked by the right hand", ["若い"]),
    m("苦", "bitter, painful", "Old grass tastes bitter", ["苦い", "苦手"]),
  ]),
  g("katachi-kata", "型 has earth 土 at the bottom (a mold); 形 has three strokes 彡 on the right (a shape).", [
    m("形", "shape", "Three strokes of a brush sketching a shape", ["形", "人形"]),
    m("型", "mold, type", "A mold pressed in clay", ["型", "典型"]),
  ]),
  g("fukai-sagasu", "Same right side. Water 氵 for 深 (deep); hand 扌 for 探 (search).", [
    m("深", "deep", "Deep water", ["深い", "深夜"]),
    m("探", "search", "Feeling around with your hand", ["探す"]),
  ]),
  g("zou-zou-niku-sou", "Same core 曽. Earth 土 for 増 (increase), money 貝 for 贈 (give), heart 忄 for 憎 (hate), 尸 overhead for 層 (layer).", [
    m("増", "increase", "Earth piling up", ["増える", "増加"]),
    m("贈", "give (a gift)", "Money for a present", ["贈り物", "贈る"]),
    m("憎", "hate", "A heart piling up resentment", ["憎む"]),
    m("層", "layer", "Layers under a roof", ["一層", "高層"]),
  ]),
  g("kai-ketsu", "Same right side 夬. Heart 忄 for 快 (pleasant); water 氵 for 決 (decide).", [
    m("快", "pleasant", "A heart set free", ["快適", "愉快"]),
    m("決", "decide", "Water breaking through the dam - no going back", ["決める", "解決"]),
  ]),
  g("gen-kon-gan-gin", "Same right side 艮. Hill 阝 for 限 (limit), tree 木 for 根 (root), eye 目 for 眼 (eye), metal 金 for 銀 (silver).", [
    m("限", "limit", "The hill you can't pass", ["制限", "限る"]),
    m("根", "root", "The root of the tree", ["屋根", "根"]),
    m("眼", "eye", "The eye itself", ["眼鏡"]),
    m("銀", "silver", "The metal", ["銀行", "銀"]),
  ]),
  g("hirou-suteru", "Opposites with the same hand 扌: 合 for 拾 (pick up); 舎 for 捨 (throw away), with an extra cross 十 above the 口.", [
    m("拾", "pick up", "Hand + 合 (fit together) - gathering up", ["拾う"]),
    m("捨", "throw away", "Hand + 舎 (a lodge) - left behind", ["捨てる"]),
  ]),
  g("shou-shou", "Same right side 召 (summon), both read しょう. Hand 扌 for 招 (invite); thread 糸 for 紹 (introduce).", [
    m("招", "invite", "Beckoning with your hand", ["招待", "招く"]),
    m("紹", "introduce", "A thread that connects two people", ["紹介"]),
  ]),
  g("kyuu-iki", "Both have a heart 心 at the bottom. On top: ⺈ and ヨ for 急 (hurry); 自 (nose) for 息 (breath).", [
    m("急", "hurry", "A racing heart", ["急ぐ", "急行"]),
    m("息", "breath", "Air from the nose to the heart", ["息", "息子"]),
  ]),
  g("to-juu", "Both walk on the road 彳. Top right: 土 in 徒 (on foot, pupil), ソ in 従 (follow).", [
    m("徒", "on foot, pupil", "Walking to school", ["生徒", "徒歩"]),
    m("従", "follow, obey", "Following along the road", ["従う"]),
  ]),
  g("so-kumi", "Same right side 且. Altar 礻 for 祖 (ancestor); thread 糸 for 組 (group, braid).", [
    m("祖", "ancestor", "Honoured at the altar", ["祖父", "祖母"]),
    m("組", "group, braid", "Threads braided together", ["番組", "組"]),
  ]),
  g("en-dan-kan", "Same right side 爰. Hand 扌 for 援 (help), sun 日 for 暖 (warm), thread 糸 for 緩 (loose).", [
    m("援", "help", "A helping hand", ["応援", "援助"]),
    m("暖", "warm", "Warmed by the sun", ["暖かい", "暖房"]),
    m("緩", "loose", "Thread that has slackened", ["緩い"]),
  ]),
  g("cha-sai", "Both have grass 艹 on top. 茶 has a roof 人 in the middle; 菜 has a picking hand 爫.", [
    m("茶", "tea", "Leaves under a roof", ["お茶", "茶色"]),
    m("菜", "vegetable", "Greens picked by hand", ["野菜"]),
  ]),

  // ---- N2 / N1 --------------------------------------------------------------
  g("kara-sachi", "One stroke apart: 辛 starts with a dot (立 on top), 幸 with a cross (土 on top). Japanese has a saying for it - add one line to hardship 辛 and you get happiness 幸.", [
    m("辛", "spicy; painful", "The dot on top stings", ["辛い", "辛抱"]),
    m("幸", "happiness", "One more line - and it turns to luck", ["幸せ", "幸福"]),
  ]),
  g("bou-defend-obstruct-boy", "Same right side 方. Hill 阝 for 防 (defend), woman 女 for 妨 (obstruct), earth 土 for 坊 (little boy, monk).", [
    m("防", "defend, prevent", "A wall on the hill", ["防ぐ", "予防"]),
    m("妨", "obstruct", "Someone standing in the way", ["妨げる", "妨害"]),
    m("坊", "boy, monk", "A child on the ground", ["寝坊", "赤ん坊"]),
  ]),
  g("kyou-gorge-narrow-pinch", "Same right side 夹. Mountain 山 for 峡 (gorge), animal 犭 for 狭 (narrow), hand 扌 for 挟 (pinch between).", [
    m("峡", "gorge, strait", "Squeezed between mountains", ["海峡"]),
    m("狭", "narrow", "A tight animal path", ["狭い"]),
    m("挟", "pinch between", "Held between the fingers", ["挟む", "挟まる"]),
  ]),
  g("gai-outline-emotion", "Same right side 既. Tree 木 for 概 (general, outline); heart 忄 for 慨 (deep feeling).", [
    m("概", "general, outline", "The rough shape of the timber", ["概念", "概論"]),
    m("慨", "deep feeling", "A full heart", ["感慨", "憤慨"]),
  ]),
  g("tei-bank-present", "Same right side 是. Earth 土 for 堤 (embankment); hand 扌 for 提 (present, submit).", [
    m("堤", "embankment", "Earth piled up by the river", ["堤防"]),
    m("提", "present, offer", "Holding it out by hand", ["提案", "提出"]),
  ]),
  g("ho-catch-supplement-pave", "Same right side 甫. Hand 扌 for 捕 (catch), clothing 衤 for 補 (make up for, patch), 舎 for 舗 (paving, shop).", [
    m("捕", "catch", "Grabbed by hand", ["捕まえる", "逮捕"]),
    m("補", "supplement", "A patch on the clothes", ["補う", "候補"]),
    m("舗", "paving, shop", "The lodge by the road", ["舗装"]),
  ]),
  g("ryou-treat-colleague-dorm", "Same core 尞. Sickness 疒 for 療 (treat), person 亻 for 僚 (colleague), roof 宀 for 寮 (dormitory).", [
    m("療", "treat, cure", "Care in the sickbed", ["治療", "医療"]),
    m("僚", "colleague", "A person beside you", ["同僚", "官僚"]),
    m("寮", "dormitory", "A roof over everyone", ["寮"]),
  ]),
  g("chou-notebook-stretch", "Same right side 長. Cloth 巾 for 帳 (notebook, curtain); bow 弓 for 張 (stretch).", [
    m("帳", "notebook", "A long cloth for writing", ["手帳", "通帳"]),
    m("張", "stretch", "Drawing a bow long", ["緊張", "主張"]),
  ]),
  g("seki-regret-borrow-measure", "Same right side 昔. Heart 忄 for 惜 (regret), person 亻 for 借 (borrow), hand 扌 for 措 (measure, step).", [
    m("惜", "regret, begrudge", "A heart holding onto the past", ["惜しい"]),
    m("借", "borrow", "A person taking what isn't theirs", ["借りる", "借金"]),
    m("措", "measure, step", "Put in place by hand", ["措置"]),
  ]),
  g("retsu-tear-row-fierce", "Start from 列 (a row). Clothing 衣 underneath gives 裂 (tear); fire 灬 underneath gives 烈 (fierce).", [
    m("列", "row, line", "Things cut into a line", ["列", "行列"]),
    m("裂", "tear, split", "Cloth ripped in a line", ["裂く", "分裂"]),
    m("烈", "fierce, intense", "Fire underneath", ["強烈", "猛烈"]),
  ]),
  g("kan-ring-return", "Same right side 睘. Jewel 王 for 環 (ring, surroundings); movement 辶 for 還 (return).", [
    m("環", "ring, surroundings", "A ring of jade", ["環境", "循環"]),
    m("還", "return", "Coming back along the road", ["返還", "還元"]),
  ]),
  g("ritsu-sotsu", "Both have 十 at the bottom. 卒 has two small 人 in the middle: graduate. 率 has 幺 (thread) with dots on both sides: rate, ratio.", [
    m("卒", "graduate, finish", "Two people at the end", ["卒業"]),
    m("率", "rate, lead", "Threads pulled with drops either side", ["確率", "効率"]),
  ]),
  g("kan-pierce-custom", "慣 is 貫 with a heart 忄: getting used to something - a habit that has gone right through you.", [
    m("貫", "pierce, go through", "A string through coins", ["貫く"]),
    m("慣", "get used to", "Pierced into the heart", ["慣れる", "習慣"]),
  ]),
  g("hi-criticise-compare", "批 is 比 with a hand 扌: criticise.", [
    m("比", "compare", "Two people side by side", ["比べる", "比較"]),
    m("批", "criticise", "A hand pointing out the difference", ["批判", "批評"]),
  ]),
  g("hou-cell-hug-bubble-cannon", "Same right side 包 (wrap). Body 月 for 胞 (cell), hand 扌 for 抱 (hug), water 氵 for 泡 (bubble), stone 石 for 砲 (cannon).", [
    m("胞", "cell", "Wrapped inside the body", ["細胞"]),
    m("抱", "hug, hold", "Wrapped in the arms", ["抱える", "辛抱"]),
    m("泡", "bubble, foam", "Air wrapped in water", ["泡"]),
    m("砲", "cannon, gun", "A stone wrapped and fired", ["鉄砲"]),
  ]),
  g("sui-ai-chuu", "All three are 衣 split open with something inside: a mouth 口 in 哀 (sorrow), 中 in 衷 (inner feelings), extra bars in 衰 (decline).", [
    m("哀", "sorrow", "A mouth crying into the sleeve", ["哀れ", "可哀想"]),
    m("衷", "inner feelings", "What is in the middle", ["折衷"]),
    m("衰", "decline, weaken", "Worn clothes", ["衰える", "老衰"]),
  ]),
  g("kyo-distance-refuse", "Same right side 巨. Foot 足 for 距 (distance); hand 扌 for 拒 (refuse).", [
    m("距", "distance", "Measured in footsteps", ["距離"]),
    m("拒", "refuse", "A hand held up", ["拒否", "拒絶"]),
  ]),
  g("kou-rope-net-steel", "綱 and 鋼 share 岡: thread 糸 gives 綱 (rope), metal 金 gives 鋼 (steel). 網 has 罔 on the right: net.", [
    m("綱", "rope", "Thread twisted strong", ["綱", "横綱"]),
    m("網", "net", "Thread in a mesh", ["網"]),
    m("鋼", "steel", "The strongest metal", ["鉄鋼"]),
  ]),
  g("ken-i-send-leave", "Both move along 辶. 遺 carries 貴 (precious), with the two legs of 貝 underneath: what is left behind (遺跡 ruins). 遣 has no legs: to send, to use (小遣い pocket money).", [
    m("遣", "send, use", "Sent off along the road", ["小遣い", "言葉遣い"]),
    m("遺", "leave behind", "Something precious left on the road", ["遺跡"]),
  ]),
  g("en-tei", "Both sit in 廴 (a long stride). 延 has a slanted stroke over its body: extend; 廷 has 壬: court.", [
    m("延", "extend, postpone", "The stride goes on", ["延期", "延長"]),
    m("廷", "court", "A royal hall", ["法廷"]),
  ]),
  g("sai-judge-plant-load", "Same frame 𢦏 (a halberd). Clothing 衣 inside for 裁 (cut, judge), tree 木 for 栽 (plant), vehicle 車 for 載 (load, print).", [
    m("裁", "cut, judge", "Cutting cloth to size", ["裁判", "裁縫"]),
    m("栽", "plant", "A young tree", ["栽培"]),
    m("載", "load, print", "Loaded onto a cart", ["載せる", "掲載"]),
  ]),
  g("fun-erupt-indignant", "Same right side 賁. Mouth 口 for 噴 (spout, erupt); heart 忄 for 憤 (indignation).", [
    m("噴", "spout, erupt", "Bursting out of a mouth", ["噴火", "噴水"]),
    m("憤", "indignation", "A heart about to burst", ["憤慨"]),
  ]),
  g("kan-kei-publish-punish", "Both end in a knife 刂. 刊 has 干: publish (cut printing blocks); 刑 has 开: punishment.", [
    m("刊", "publish", "Carving a printing block", ["夕刊", "刊行"]),
    m("刑", "punishment", "The knife of the law", ["刑事", "死刑"]),
  ]),
  g("shou-kou-collide-balance", "Both sit inside 行 (a crossroads). Heavy 重 inside 衝: collide. 衡 holds a balance beam: equilibrium.", [
    m("衝", "collide", "Something heavy at the crossroads", ["衝突", "衝撃"]),
    m("衡", "balance", "A beam level at the crossroads", ["均衡"]),
  ]),
  g("zan-zen", "Same top 斬 (cut). 暫 has 日 (sun) underneath: for a while; 漸 has water 氵 on the left: gradually.", [
    m("暫", "for a while", "A cut of the day", ["暫く"]),
    m("漸", "gradually", "Water wearing things down", ["漸く"]),
  ]),
  g("kou-resist-sail", "Same right side 亢. Hand 扌 for 抗 (resist); boat 舟 for 航 (sail).", [
    m("抗", "resist", "Pushing back by hand", ["抵抗", "反抗"]),
    m("航", "sail, fly", "A boat on its way", ["航空", "航海"]),
  ]),
  g("seki-sai-pile-debt", "Same right side 責. Grain 禾 for 積 (pile up); person 亻 for 債 (debt).", [
    m("積", "pile up", "Grain heaped high", ["積む", "面積"]),
    m("債", "debt", "What a person owes", ["負債"]),
  ]),
  g("bi-chou", "Same frame: 彳 on the left, 攵 on the right, 山 at the top. Underneath: 王 in 徴 (sign, levy); 一 over 几 in 微 (tiny, subtle).", [
    m("微", "tiny, subtle", "Something small on the road", ["微妙", "顕微鏡"]),
    m("徴", "sign, levy", "The king's mark", ["特徴", "象徴"]),
  ]),
  g("ki-i-season-entrust", "Both have grain 禾 on top. 季 has a child 子 underneath: season. 委 has a woman 女: entrust, committee.", [
    m("季", "season", "The harvest child", ["季節", "四季"]),
    m("委", "entrust", "Handed to someone", ["委員"]),
  ]),
  g("jun-ku", "Both are wrapped in 勹. 日 inside 旬 - a ten-day period; 口 inside 句 - a phrase.", [
    m("旬", "ten-day period", "Days wrapped together", ["下旬", "上旬"]),
    m("句", "phrase", "Words wrapped up", ["文句", "俳句"]),
  ]),
  g("ase-kitanai", "Both have water 氵. 汗 has 干, its last stroke straight: sweat. 汚 has 亏, the same stroke bent into a hook: dirty.", [
    m("汗", "sweat", "Water that dries on your skin", ["汗"]),
    m("汚", "dirty", "Water gone bad", ["汚い", "汚染"]),
  ]),
  g("hou-peak-bee-sew", "Same right side 夆. Mountain 山 for 峰 (peak), insect 虫 for 蜂 (bee), thread 糸 for 縫 (sew).", [
    m("峰", "peak", "The top of the mountain", ["峰"]),
    m("蜂", "bee", "The insect", ["蜂蜜"]),
    m("縫", "sew", "Thread going through", ["縫う", "裁縫"]),
  ]),
  g("kyou-hometown-echo", "響 is 郷 with a sound 音 underneath: echo, influence.", [
    m("郷", "hometown", "Where you come from", ["故郷"]),
    m("響", "echo", "The sound of home", ["影響", "響く"]),
  ]),
  g("kai-break-nostalgic", "Same right side 褱. Earth 土 for 壊 (break); heart 忄 for 懐 (nostalgic, bosom).", [
    m("壊", "break", "Ground crumbling", ["壊す", "破壊"]),
    m("懐", "nostalgic", "Held close to the heart", ["懐かしい"]),
  ]),
  g("kaku-shiboru", "Same right side 交. Vehicle 車 for 較 (compare); thread 糸 for 絞 (wring, squeeze).", [
    m("較", "compare", "Carts side by side", ["比較"]),
    m("絞", "wring, squeeze", "Twisting the thread", ["絞る"]),
  ]),
  g("hyou-vote-mark-drift", "Start from 票 (a ballot). Tree 木 in front gives 標 (mark, sign); water 氵 gives 漂 (drift).", [
    m("票", "ballot, ticket", "The slip itself", ["投票"]),
    m("標", "mark, sign", "A post in the ground", ["目標", "標識"]),
    m("漂", "drift", "Floating on water", ["漂う"]),
  ]),
  g("kaku-kou-expand-ore", "Same right side 広 (wide). Hand 扌 for 拡 (expand); metal 金 for 鉱 (ore, mine).", [
    m("拡", "expand", "Spreading it wide by hand", ["拡大", "拡張"]),
    m("鉱", "ore, mine", "Metal from a wide pit", ["鉱物", "鉱山"]),
  ]),
  g("fun-kona", "Same right side 分. Thread 糸 for 紛 (tangle, confuse - the 紛 of 紛らわしい); rice 米 for 粉 (powder, flour).", [
    m("紛", "tangle, confuse", "Threads split and knotted", ["紛争", "紛らわしい"]),
    m("粉", "powder, flour", "Rice ground apart", ["粉", "花粉"]),
  ]),
  g("haku-stay-press-clap", "Same right side 白. Water 氵 for 泊 (stay the night - a boat in harbour), movement 辶 for 迫 (press, draw near), hand 扌 for 拍 (clap).", [
    m("泊", "stay overnight", "A boat in harbour", ["泊まる", "宿泊"]),
    m("迫", "press, approach", "Closing in on the road", ["迫る", "圧迫"]),
    m("拍", "clap, beat", "Hands striking", ["拍手"]),
  ]),
  g("han-edition-board-sell", "Same right side 反. A slab 片 for 版 (printing, edition), tree 木 for 板 (board), money 貝 for 販 (sell).", [
    m("版", "edition, print", "A printing slab", ["出版", "版"]),
    m("板", "board", "A plank of wood", ["板", "黒板"]),
    m("販", "sell", "Money changing hands", ["販売"]),
  ]),
];

// Stroke-diff overrides (KanjiVG stroke indices), set after reviewing the
// contact sheet (build-mixups.mts --sheet). The computed diff is right for
// most groups; these are the ones where it lights the wrong strokes - the
// strokes are near-identical (刀/力), a shared part hides inside a bigger one
// (日 inside 者 for 暑, 莫 for 暮), or the tell names a single stroke.
const DIFF_OVERRIDES: Record<string, Record<string, number[]>> = {
  "mi-matsu": { 未: [0, 1], 末: [0, 1] }, // both horizontals change length
  "ya-ushinau": { 矢: [3], 失: [3] }, // the long stroke: stops at the bar (矢) or pokes through (失)
  "tsukau-ben": { 使: [6], 便: [5] }, // 吏's stroke pokes through the top bar; 更's box has two rooms
  "wakai-nigai": { 若: [3], 苦: [4] }, // 右's slanting ノ vs 古's straight vertical (the bar is shared)
  "hirou-suteru": { 拾: [], 捨: [6, 7] }, // 舎's extra cross 十 (合's bar is shared)
  "ase-kitanai": { 汗: [5], 汚: [5] }, // the last stroke: straight (干) or hooked (亏); both bars are shared
  "ken-i-send-leave": { 遣: [], 遺: [10, 11] }, // 貝's two legs (the long bar is shared)
  "katana-chikara": { 刀: [1], 力: [1] }, // where the falling stroke starts
  "hi-me-shiro-ji": { 白: [0], 自: [0] }, // the tick
  "migi-hidari": { 右: [2, 3, 4], 左: [2, 3, 4] }, // 口 vs 工
  "go-ushi": { 午: [3], 牛: [3] }, // the horn
  "ten-otto": { 天: [2], 夫: [2] }, // pokes through or not
  "ta-yu-shin": { 田: [2], 由: [2], 申: [4] }, // the middle vertical
  "man-hou": { 万: [0], 方: [0] }, // flat bar vs dot
  "haha-mai": { 母: [], 毎: [0, 1] }, // the hat
  "un-ren": { 運: [0, 1], 連: [] }, // the cover 冖
  "atsui-sho-cho": { 暑: [0, 1, 2, 3] }, // the sun on top
  "kureru-haka-maku-bo": { 暮: [10, 11, 12, 13] }, // the sun underneath
  "midori-roku-en": { 緑: [0, 1, 2, 3, 4, 5] }, // thread 糸
  "kan-kei-publish-punish": { 刊: [], 刑: [2] }, // the extra leg that makes 开 out of 干
  "kara-sachi": { 辛: [0, 1], 幸: [0, 1, 2] }, // 亠 vs 土 on top
  "sui-ai-chuu": { 哀: [2, 3, 4] }, // the mouth 口 inside
  "bi-chou": { 微: [6, 7, 8], 徴: [6, 7, 8, 9] }, // 兀 vs 王 under 山
};

// Who a member's telling strokes rule out, where the build's default is
// wrong: a hand-set diff in a group of three or more (a pair needs no entry),
// or a computed one that over-claims. An empty list (or a member left out of
// a listed 3+ group) means no tap-the-stroke question: 哀's 口 tells it from
// nothing here - 衷 has a 口 too, inside its 中.
const TELL_VS: Record<string, Record<string, string[]>> = {
  // 日 lacks a bar rather than having one; 白 is 日 + tick, 自 is 目 + tick
  // (the tick alone does not tell 白 from 目, which also differ by a bar).
  "hi-me-shiro-ji": { 日: [], 白: ["日"], 自: ["目"] },
  "ta-yu-shin": { 田: ["由", "申"], 由: ["田", "申"], 申: ["田", "由"] },
  "atsui-sho-cho": { 暑: ["署", "著"] },
  "kureru-haka-maku-bo": { 暮: ["墓", "幕", "募"] },
  "midori-roku-en": { 緑: ["録"] }, // 縁 has 糸 too
};

export const KANJI_MIXUPS: MixupGroup[] = GROUPS.map((grp) => ({
  ...grp,
  ...(DIFF_OVERRIDES[grp.slug] ? { diff: DIFF_OVERRIDES[grp.slug] } : {}),
  ...(TELL_VS[grp.slug] ? { tellVs: TELL_VS[grp.slug] } : {}),
}));
