/**
 * Curated YouTube video library (BEST_ON_MARKET_INSIGHTS §2).
 *
 * Extracted verbatim from app/podcasts/page.tsx, where ~1,900 lines of video
 * data lived inside the page component. Two consumers now need it - the
 * podcasts gallery and the "Ready for you" comprehensibility hub, which maps
 * the server's per-video coverage ranking back to titles - and curation should
 * never have required editing a React component.
 *
 * Shape is unchanged so both consumers keep working with getVideoData().
 */

export interface LibraryVideo {
  url: string;
  customTitle: string;
  customDescription?: string;
  internalLink?: string;
}

export const podcasts = [
  {
    url: "https://www.youtube.com/watch?v=-cbuS40rNSw",
    customTitle: "BSJ Podcast) 仕事",
    customDescription: "Bite Size Japanese",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=-cbuS40rNSw",
  },
  {
    url: "https://www.youtube.com/watch?v=UQ05S65tKPc",
    customTitle: "BSJ Podcast) 外国人",
    customDescription: "Bite Size Japanese",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=UQ05S65tKPc",
  },
  {
    url: "https://www.youtube.com/watch?v=1DdWT6cwcfE",
    customTitle:
      "日本語の「センス/Sense」とはなにか?? ( Japanese Radio for Listening Practice )",
    customDescription: "YUYUの日本語Podcast",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=1DdWT6cwcfE",
  },
  {
    url: "https://www.youtube.com/watch?v=-H-V4JRTmw0",
    customTitle:
      "#034 Watch this before you go to Onsen/「～してください・してはいけません」をたくさん使うよ/Japanese podcast",
    customDescription: "【Wasabi】Listening daily Japanese",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=-H-V4JRTmw0",
  },
  {
    url: "https://www.youtube.com/watch?v=wpVzpVojOxQ",
    customTitle:
      "【Japanese listening】Talking About Music♩",
    customDescription: "Daily Japanese with Naoko",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=wpVzpVojOxQ",
  },


  // Nihongo con Teppei
  {
    url: "https://www.youtube.com/watch?v=drTGtJEvRCA",
    customTitle: "Nihongo con Teppei #1 \"How are you?\"",
    customDescription: "Nihongo con Teppei",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=drTGtJEvRCA",
  },
  {
    url: "https://www.youtube.com/watch?v=e652Gs53vPE",
    customTitle: "Nihongo con Teppei #4 \"What time is it?\"",
    customDescription: "Nihongo con Teppei",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=e652Gs53vPE",
  },
  {
    url: "https://www.youtube.com/watch?v=m1LWkpPct2Y",
    customTitle: "Nihongo con Teppei #5 ひらがな、カタカナ、漢字について！",
    customDescription: "Nihongo con Teppei",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=m1LWkpPct2Y",
  },
  {
    url: "https://www.youtube.com/watch?v=SCtj3pm1GGQ",
    customTitle: "Nihongo con Teppei #8 音楽のジャンルについて！！",
    customDescription: "Nihongo con Teppei",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=SCtj3pm1GGQ",
  },
  // Sakura Tips
  {
    url: "https://www.youtube.com/watch?v=LX58jqjoVDk",
    customTitle: "Japanese Podcast #609 新しい挑戦 New Challenge",
    customDescription: "Sakura Tips",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=LX58jqjoVDk",
  },
  {
    url: "https://www.youtube.com/watch?v=VbYnfvxje6o",
    customTitle: "Japanese Podcast #624 ハワイの思い出 Memories in Hawaii",
    customDescription: "Sakura Tips",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=VbYnfvxje6o",
  },
  {
    url: "https://www.youtube.com/watch?v=Rq-P3YN4fjI",
    customTitle: "Japanese Podcast #599 桜 SAKURA",
    customDescription: "Sakura Tips",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=Rq-P3YN4fjI",
  },
  // Add more podcast data here
];


export const commonSituations = [
  {
    url: "https://www.youtube.com/watch?v=ihRjDwIyxk0",
    customTitle: "【日本語の会話】飲食店で注文したり会計したりするときの日本語",
    customDescription: "Japanese phrases for ordering food and paying the bill at a restaurant.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=ihRjDwIyxk0",
  },
  {
    url: "https://www.youtube.com/watch?v=X9auVKiZgsM",
    customTitle: "ホテルに泊まる時使う日本語ーチェックイン・部屋にあるものー",
    customDescription: "Key Japanese phrases for checking in at a hotel and discussing room amenities.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=X9auVKiZgsM",
  },
  {
    url: "https://www.youtube.com/watch?v=eShOGfMx9FI",
    customTitle:
      "【日本語の単語】日本の市場(マーケット)で買い物するときの日本語／野菜の名前も紹介します",
    customDescription: "Japanese vocabulary for shopping at a local market, including names of vegetables.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=eShOGfMx9FI",
  },
  {
    url: "https://www.youtube.com/watch?v=Loo_gHCBJoE",
    customTitle: "【日本語の会話】飛行機に乗るとき使う日本語",
    customDescription: "Common Japanese expressions used when boarding and flying on an airplane.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=Loo_gHCBJoE",
  },
  {
    url: "https://www.youtube.com/watch?v=faKYinAtlIo",
    customTitle: "Helpful Japanese When Ordering at a Restaurant",
    customDescription: "Useful Japanese phrases and expressions for ordering food in a restaurant.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=faKYinAtlIo",
  },
  {
    url: "https://www.youtube.com/watch?v=r20IdWOSBFE",
    customTitle:
      "【Japanese Conversation】 Cafe Conversation｜Entering, Ordering, and Accounting",
    customDescription: "Japanese conversation for going to a cafe, ordering, and settling the bill.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=r20IdWOSBFE",
  },
  {
    url: "https://www.youtube.com/watch?v=01xtlnL137o",
    customTitle:
      "Transportation Vocabulary in Japanese｜From Haneda Airport to Hamamatsucho",
    customDescription: "Essential Japanese transportation vocabulary for traveling from Haneda Airport to Hamamatsucho.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=01xtlnL137o",
  },
  {
    url: "https://www.youtube.com/watch?v=JcxtN746mwM",
    customTitle: "【千葉Vlog】旅行で使う日本語",
    customDescription: "Travel vlog featuring useful Japanese phrases for travelers in Chiba.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=JcxtN746mwM",
  },
  {
    url: "https://www.youtube.com/watch?v=1IfmD0xsye0",
    customTitle: "【日本語の会話】カフェで店員さんと話す／千葉Vlog",
    customDescription: "Conversational Japanese for interacting with cafe staff, featured in a Chiba vlog.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=1IfmD0xsye0",
  },
  {
    url: "https://www.youtube.com/watch?v=Wq4bP5CPd0c",
    customTitle: "【日本語の単語】旅行するとき持って行くもの",
    customDescription: "Japanese vocabulary for items to pack and bring on a trip.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=Wq4bP5CPd0c",
  },
  {
    url: "https://www.youtube.com/watch?v=W1BiwaKK5_I",
    customTitle: "KFCで注文するときの日本語",
    customDescription: "Japanese phrases for ordering food at KFC.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=W1BiwaKK5_I",
  },
  {
    url: "https://www.youtube.com/watch?v=YMPE08J4lTw",
    customTitle: "【千葉Vlog】カフェで注文するときの日本語",
    customDescription: "Japanese phrases for ordering at a cafe, featured in a Chiba vlog.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=YMPE08J4lTw",
  },
  {
    url: "https://www.youtube.com/watch?v=EiYp4IG528A",
    customTitle:
      "【日本語Vlog】羽田エアポートガーデンで食べる！買い物する！泊まる！Tokyo International Airport",
    customDescription: "Vlog showcasing dining, shopping, and staying experiences at Haneda Airport Garden.",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=EiYp4IG528A",
  },
  // Add more common situation data here
];








export const techReviews = [
  {
    url: "https://www.youtube.com/watch?v=w9vZpklqjqw",
    customTitle: "【何買う？】新製品ラッシュのMac、オススメモデルはどれだ？",
    customDescription: "平岡 雄太 / Yuta Hiraoka",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=w9vZpklqjqw",
  },
  {
    url: "https://www.youtube.com/watch?v=g1P8DtJIk2Q",
    customTitle:
      "【さすがソニー】新型PlayStation Portal買ったら想像よりめちゃよかったぞ…",
    customDescription: "ワタナベカズマサ",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=g1P8DtJIk2Q",
  },
  {
    url: "https://www.youtube.com/watch?v=liDg9kQ4sgk",
    customTitle: "荷物を軽くしたくてiPad miniを買う人の盲点。",
    customDescription: "平岡 雄太 / Yuta Hiraoka",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=liDg9kQ4sgk",
  },
  {
    url: "https://www.youtube.com/watch?v=rjDK-kAZRLU",
    customTitle: "理想のiPadスタンドがついに出ました【UUUK】",
    customDescription: "平岡 雄太 / Yuta Hiraoka",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=rjDK-kAZRLU",
  },
  {
    url: "https://www.youtube.com/watch?v=MdAihB8JCr4",
    customTitle: "開発からデザイン、高度な分析まで何でもできるAIツールがすごかった【Genspark】",
    customDescription: "平岡 雄太 / Yuta Hiraoka",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=MdAihB8JCr4",
  },
  {
    url: "https://www.youtube.com/watch?v=wtNenpVL_AA",
    customTitle: "Amazonで売れてるWindowsノートPC3台使ってみた。AI搭載ノートPCの選び方",
    customDescription: "ワタナベカズマサ",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=wtNenpVL_AA",
  },
  {
    url: "https://www.youtube.com/watch?v=U0UyVc3-rcU",
    customTitle: "【Google VS Apple】Pixel 10aとiPhone 17eを比較してみた",
    customDescription: "ワタナベカズマサ",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=U0UyVc3-rcU",
  },
  {
    url: "https://www.youtube.com/watch?v=GLAEQj3aCtI",
    customTitle: "ぶっちゃけどう？Xperia 1 VIIIを約2週間メインで使ってみた本音",
    customDescription: "ワタナベカズマサ",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=GLAEQj3aCtI",
  },
  {
    url: "https://www.youtube.com/watch?v=s6TQI-qM3Do",
    customTitle: "【吸音と防音は違う】遮音シート × 吸音パネルで賃貸防音リベンジ",
    customDescription: "トーマスガジェマガ",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=s6TQI-qM3Do",
  },
  {
    url: "https://www.youtube.com/watch?v=01d5NmhoVrw",
    customTitle: "【Pixel 10aレビュー】弱点改善。これでよくない？が再来",
    customDescription: "トーマスガジェマガ",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=01d5NmhoVrw",
  },
  // Add more tech review data here
];

export const study = [
  {
    url: "https://www.youtube.com/watch?v=cKPoIkyhODs",
    customTitle:
      "STUDY TIPS || 5 Good Anime for Learning Japanese || Is it good to learn Japanese from anime??",
    customDescription: "Sakina",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=cKPoIkyhODs",
  },
  {
    url: "https://www.youtube.com/watch?v=ZHrrkBLew1M",
    customTitle: "Conversation Practice [~ようとしない] Japanese Grammar",
    customDescription: "Let's speak Japanese with Yuki",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=ZHrrkBLew1M",
  },
  // Add more tech review data here
];

export const society = [
  {
    url: "https://www.youtube.com/watch?v=RiYhaYoMYhI",
    customTitle: "Is it Rude to Tip in Japan?",
    customDescription: "Interviewing Japan",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=RiYhaYoMYhI",
  },
  {
    url: "https://www.youtube.com/watch?v=-y02oM5ej0Q",
    customTitle: "What’s Wrong with Japan’s Economy? Locals explain",
    customDescription: "TAKASHii",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=-y02oM5ej0Q",
  },
  // Add more tech review data here
];



// ==================== COMPREHENSIBLE INPUT VIDEO DATA ====================

export const comprehensibleInput = [
  {
    url: "https://www.youtube.com/watch?v=85bkMU2vu2I",
    customTitle: "A Student Who Loves Wine - Complete Beginner Comprehensible Input",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=85bkMU2vu2I",
  },
  {
    url: "https://www.youtube.com/watch?v=Joe0XXO6pf4",
    customTitle: "Seika's Favorite Book - Complete Beginner Comprehensible Input",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=Joe0XXO6pf4",
  },
  {
    url: "https://www.youtube.com/watch?v=8FhnCK0q-3k",
    customTitle: "Calling an Izakaya to Make a Reservation - Beginner Comprehensible Input",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=8FhnCK0q-3k",
  },
  {
    url: "https://www.youtube.com/watch?v=UBUN2Yp1A6w",
    customTitle: "Unboxing New Earphones - Beginner Comprehensible Input",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=UBUN2Yp1A6w",
  },
  {
    url: "https://www.youtube.com/watch?v=YQFjianaWCw",
    customTitle: "Spring Events in Japan - Intermediate Comprehensible Input",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=YQFjianaWCw",
  },
  {
    url: "https://www.youtube.com/watch?v=0nxHl2AADqs",
    customTitle: "Seika's Tokyo Travel Guide: Yokohama Chinatown - Intermediate",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=0nxHl2AADqs",
  },
  {
    url: "https://www.youtube.com/watch?v=AbeID2pAoyg",
    customTitle: "Why Yoshito and Chieko Moved Abroad - Advanced Comprehensible Input",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=AbeID2pAoyg",
  },
  {
    url: "https://www.youtube.com/watch?v=LtxTmNykqhE",
    customTitle: "Language Learning for Introverts - Advanced Comprehensible Input",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=LtxTmNykqhE",
  },
  {
    url: "https://www.youtube.com/watch?v=GwJzqAceoGk",
    customTitle: "Complete Beginner Japanese - Where are My Glasses?",
    customDescription: "Comprehensible Japanese",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=GwJzqAceoGk",
  },
  {
    url: "https://www.youtube.com/watch?v=ROQByxjyXK4",
    customTitle: "Learn Japanese with Video Games (Fast Food Simulator) - Beginner",
    customDescription: "Comprehensible Japanese",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=ROQByxjyXK4",
  },
  {
    url: "https://www.youtube.com/watch?v=96mV35SXCys",
    customTitle: "Conversation at the Hospital - Beginner Comprehensible Input",
    customDescription: "Comprehensible Japanese",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=96mV35SXCys",
  },
  {
    url: "https://www.youtube.com/watch?v=75QLDPGnvVA",
    customTitle: "Asia vs. Europe - Different Perceptions of Time (Intermediate)",
    customDescription: "Comprehensible Japanese",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=75QLDPGnvVA",
  },
  {
    url: "https://www.youtube.com/watch?v=AQdI1o2D32I",
    customTitle: "Fuku (Wipe) and Fuku (Blow) - Complete Beginner Comprehensible Input",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=AQdI1o2D32I",
  },
  {
    url: "https://www.youtube.com/watch?v=3laL-a8sB_Q",
    customTitle: "Japanese Nursery Rhyme: Open Shut Them - Complete Beginner",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=3laL-a8sB_Q",
  },
  {
    url: "https://www.youtube.com/watch?v=mAUDiGmS6MY",
    customTitle: "Making Italian Onigiri - Complete Beginner Comprehensible Input",
    customDescription: "Natural Japanese (NIJ)",
    internalLink:
      "/text-parser?type=youtube&url=https://www.youtube.com/watch?v=mAUDiGmS6MY",
  },
];

// ==================== NEWS VIDEO DATA ====================

export const news = [
  {
    url: "https://www.youtube.com/watch?v=4UJVwjTIW-g",
    customTitle: "秋の3連休大混雑　京都は外国人殺到で日本人離れ",
    customDescription: "ANNnewsCH",
  },
  {
    url: "https://www.youtube.com/watch?v=ptRMEwI7L74",
    customTitle: "【速報】トランプ大統領来日 天皇陛下と面会",
    customDescription: "ANNnewsCH",
  },
  {
    url: "https://www.youtube.com/watch?v=fdYuCo01CPE",
    customTitle: "【緊急ライブ】青森震度6強の地震　津波注意報",
    customDescription: "ANNnewsCH",
  },
  {
    url: "https://www.youtube.com/watch?v=AFpXqfjX0n8",
    customTitle: "【速報】工場で火災 隣のマンションに燃え移る 消火活動続く 大阪市東淀川区",
    customDescription: "ANNnewsCH",
  },
  {
    url: "https://www.youtube.com/watch?v=2KuwpUxoSqk",
    customTitle: "【緊急ライブ】米トランプ大統領が会見",
    customDescription: "ANNnewsCH",
  },
  {
    url: "https://www.youtube.com/watch?v=4sfsVY97vuw",
    customTitle: "青森・岩手で震度5弱 住民「こういうふうに頻繁にあると…」【スーパーJチャンネル】",
    customDescription: "ANNnewsCH",
  },
  {
    url: "https://www.youtube.com/watch?v=AIcDtzFfXpo",
    customTitle: "“台風一過”とならず…すっきりしない空模様も 各地では【スーパーJチャンネル】",
    customDescription: "ANNnewsCH",
  },
  {
    url: "https://www.youtube.com/watch?v=ju9rb5kw6wo",
    customTitle: "Why are vending machines disappearing in Japan?",
    customDescription: "Nippon TV News 24 Japan",
  },
  {
    url: "https://www.youtube.com/watch?v=KS0EdqDsGh8",
    customTitle: "ドイツで41.5℃ 観測史上最高気温更新 警察は放水車で熱波対策",
    customDescription: "ANNnewsCH",
  },
];

// ==================== STREET INTERVIEW VIDEO DATA ====================

export const streetInterviews = [
  {
    url: "https://www.youtube.com/watch?v=hzR3DCTYDv8",
    customTitle: "What's Your Favorite Anime? - Japanese interview",
    customDescription: "TAKASHii (2.9M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=DHCjQ56LnaM",
    customTitle: "What Japanese Guys Find Attractive",
    customDescription: "TAKASHii (2.5M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=C0FSpSe50m0",
    customTitle: "Why Is Japan So Cheap Now? - Japanese interview",
    customDescription: "TAKASHii (2.4M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=JNO8RuBODvU",
    customTitle: "What Is Your Anime Hot Take? - Japanese interview",
    customDescription: "TAKASHii (1M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=ZTs9evwDyNA",
    customTitle: "Are Young Japanese People Giving up on the Dating Market?",
    customDescription: "Interviewing Japan",
  },
  {
    url: "https://www.youtube.com/watch?v=ewN-UXmlgho",
    customTitle: "What do Tokyo People Think of Osaka?",
    customDescription: "Interviewing Japan",
  },
  {
    url: "https://www.youtube.com/watch?v=drT61-bRMNk",
    customTitle: "JAPAN UNFILTERED - THOUGHTS ON FOREIGNERS",
    customDescription: "JulianSonOfJohn",
  },
];

// ==================== ENTERTAINMENT VIDEO DATA ====================

export const entertainment = [
  {
    url: "https://www.youtube.com/watch?v=MQfV81zMPBY",
    customTitle: "【密着】ヒカキンの1日 - A day in the life of Hikakin",
    customDescription: "HikakinTV (12M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=uLdvU-zRi8A",
    customTitle: "ぼくたち、休みます",
    customDescription: "HikakinTV (8.3M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=iMVzTtiizlw",
    customTitle: "『日本一のYouTuber』ってなんなのさ",
    customDescription: "HikakinTV (2.3M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=UWwlhqIKNc0",
    customTitle: "ヒカキン、俺は無限にキャベツを食う",
    customDescription: "はじめしゃちょー (9.3M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=ENfEb04B_5M",
    customTitle: "ヒカキンの家とはじめしゃちょーの家を交換しました",
    customDescription: "はじめしゃちょー (6.1M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=Xn8htp9Fj6c",
    customTitle: "1日ヒカキンさんの執事として働いてみた",
    customDescription: "はじめしゃちょー (5.6M views)",
  },
];

// ==================== DAILY LIFE & VLOGS VIDEO DATA ====================

export const dailyLife = [
  {
    url: "https://www.youtube.com/watch?v=QHj8BZ_xWms",
    customTitle: "Life in Japan 🇯🇵 I Just Turned 31 - No Job, No Friends... But I Love My Life",
    customDescription: "Gumi – daily life in Japan (4M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=qHtVUWaVmDI",
    customTitle: "Daily LIFE in Japan 🇯🇵 Real Morning Routine of a Japanese Working Woman",
    customDescription: "Gumi – daily life in Japan (1M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=SPBmRcC-8hk",
    customTitle: "Japanese Real Life 🇯🇵 Making Japanese Curry Rice｜Grocery Shopping",
    customDescription: "Gumi – daily life in Japan (263K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=fvB-jrKZpks",
    customTitle: "Daily Life in Japan 🇯🇵 A Peaceful Day Just for Me｜Solo Yakiniku",
    customDescription: "Gumi – daily life in Japan (135K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=JWmnFSM8ckA",
    customTitle: "Life in Japan 🇯🇵 My Routine as a Low-Income Salaryman",
    customDescription: "Yuki's Tokyo Overtime (758K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=KTxIcZpwjsY",
    customTitle: "Life in Japan 🇯🇵 Just turned 28, peaceful life",
    customDescription: "Rein – daily life in Japan (122K views)",
  },
];

// ==================== FOOD & COOKING VIDEO DATA ====================

export const foodCooking = [
  {
    url: "https://www.youtube.com/watch?v=p3GBYdLO28I",
    customTitle: "6 Easy 15-Minute Japanese Breakfast Recipes | 1-Minute Miso Soup",
    customDescription: "JAPANESE COOKING CHANNEL (2.8M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=osG3R8WWonc",
    customTitle: "How to Make Perfect Gyudon (Japanese Beef Bowl)",
    customDescription: "Japanese Cooking Ichie (1.3M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=239eQsXQyGs",
    customTitle: "6 Ways to Make Delish Japanese Bowls - Secret Recipes!",
    customDescription: "JAPANESE COOKING CHANNEL (1.1M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=aXaLuutY8VY",
    customTitle: "Addictive Everything Sauce: 5-Min Japanese Sauce Makes ANY Meal a 10/10",
    customDescription: "JAPANESE COOKING CHANNEL (610K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=0sxLFiCsPO4",
    customTitle: "A week of dinner 🍚🥕 Japanese style healthy dinner recipes",
    customDescription: "Yuka in Tokyo (277K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=Kv9b2eRVYb0",
    customTitle: "6 Ways to Make Healthy and Nutritious Japanese Dinner (BANGOHAN)",
    customDescription: "JAPANESE COOKING CHANNEL (99K views)",
  },
];

// ==================== J-DRAMA CLIPS VIDEO DATA ====================

export const dramaClips = [
  {
    url: "https://www.youtube.com/watch?v=Kt_71C4nUVU",
    customTitle: "【ドラマ名言集】「女王の教室」「ドラゴン桜2」「リーガルハイ」名ドラマの名言",
    customDescription: "名言から学ぶ (950K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=4LTtd37BUTQ",
    customTitle: "【mother】芦田愛菜の演技に涙😭 ドラマ名シーン",
    customDescription: "名言集 -lofi-Ai (1M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=y8UyGBNbHsI",
    customTitle: "『First Love 初恋』特別映像「初恋」ロング版 - Netflix",
    customDescription: "Netflix Japan (5.1M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=rtAHKmyhkOg",
    customTitle: "【ドラマ名言集】「女王の教室」阿久津真矢 命懸けの名言",
    customDescription: "名言から学ぶ (857K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=sArCHYPKcOk",
    customTitle: "頑張るあなたへ活力となる名言・名シーン集",
    customDescription: "ジャンピンラッシュ (1.3M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=bmqa1v8F3Bk",
    customTitle: "リーガルハイ Legal High 馴れ合いという文化",
    customDescription: "RH (154K views)",
  },
];

// ==================== JAPANESE MUKBANG & EATING SHOWS VIDEO DATA ====================

export const japaneseMukbang = [
  {
    url: "https://www.youtube.com/watch?v=icMYSiVvDOA",
    customTitle: "【大食い】久しぶりに牛角で食べ放題チャレンジ！",
    customDescription: "しのけん大食い (100K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=ohUkaZUUXNw",
    customTitle: "【大食い】かっぱ寿司食べ放題で何皿食べられる？🍣",
    customDescription: "食の変態 (79K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=cOLeXWUH-DY",
    customTitle: "【大食い】いつもの夜ごはん おかず10品と山盛りごはん食べる【モッパン】",
    customDescription: "高橋ちなり (417K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=4oVPLqLkLwc",
    customTitle: "【大食い】最高！全20種の餃子食べ放題！東京餃子あかり",
    customDescription: "はらぺこツインズ (111K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=HK6DHqF3gDU",
    customTitle: "大食いがゆず庵でしゃぶしゃぶ食べ放題したら元取れる！？",
    customDescription: "大食いTOKYO (21K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=FhSMXZ_tHgk",
    customTitle: "かっぱ寿司で食べ放題を限界まで食べてみた",
    customDescription: "飯友らん子ちゃん (95K views)",
  },
];

// ==================== J-BEAUTY & FASHION VIDEO DATA ====================

export const japaneseBeauty = [
  {
    url: "https://www.youtube.com/watch?v=pHl0GoRFYow",
    customTitle: "【GRWM】2026こだわりスキンケア＆最近のメイク事情を紹介♡",
    customDescription: "2nds-セカンズ- (94K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=oLKzky0V9Kw",
    customTitle: "【GRWM】スキンケアから大人メイクまで💄朝のルーティン",
    customDescription: "アオイの。 (48K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=tyufb6G0gfk",
    customTitle: "三吉彩花のツヤ肌＆モーヴカラーメイク術 | Beauty Secrets | VOGUE JAPAN",
    customDescription: "VOGUE JAPAN (1.8M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=gFBnI8O7xuM",
    customTitle: "【山田 優のビューティルーティン】すっぴんからフルメイクまで密着！| ELLE Japan",
    customDescription: "ELLE Japan (358K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=k8S5JPgGln0",
    customTitle: "【asmr】GRWM 大学生の休日メイク🛁 完璧ベースメイクの秘訣",
    customDescription: "きょうかちゃんねる (181K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=Pxlz3nTb9jE",
    customTitle: "【GRWM】毎日メイク完全ガイド💄スキンケアからメイクまで",
    customDescription: "びすこ visco (48K views)",
  },
];

// ==================== JAPANESE TRAVEL & TOURISM VIDEO DATA ====================

export const japaneseTravel = [
  {
    url: "https://www.youtube.com/watch?v=d8WWRZ54fGM",
    customTitle: "【静かな京都散歩🍁】秋の美しい田舎を巡る１泊２日の旅｜大原、美山かやぶきの里",
    customDescription: "Unique Japan Travel (1.5M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=jpKEklGb8vo",
    customTitle: "【関西穴場】大阪から１時間でタイムスリップ！ノスタルジックな穴場スポット５選",
    customDescription: "rootrip イケノウエノ旅ch (649K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=33qHuFF0nqI",
    customTitle: "【神戸旅行2024】神戸観光で絶対行くべき場所！3時間おすすめコース",
    customDescription: "ackyの休日散歩 (339K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=Jhvs5qE3i5A",
    customTitle: "関西で「海外」を感じるスポット10選！知られざる絶景",
    customDescription: "rootrip イケノウエノ旅ch (2.2M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=dnprW1iGlm4",
    customTitle: "【横浜観光】旅行前必見！みなとみらい中心に歩いて巡る最強モデルコース",
    customDescription: "ゆめたび全国版 (257K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=0-tsF1Tz1TI",
    customTitle: "【永久保存版】死ぬまでに行きたい！日本の絶景50選",
    customDescription: "BESTTRAVEL (858K views)",
  },
];

// ==================== JAPANESE DOCUMENTARY & HISTORY VIDEO DATA ====================

export const japaneseDocumentary = [
  {
    url: "https://www.youtube.com/watch?v=lEtBxabLARA",
    customTitle: "三池炭鉱の石炭採掘｜日本の近代産業を支えた炭鉱の記録映画",
    customDescription: "NPO法人科学映像館",
  },
  {
    url: "https://www.youtube.com/watch?v=K7moZHr0Kg4",
    customTitle: "太平洋戦争ラストミッション｜戦後日本の命運を分けた緑十字機",
    customDescription: "ABEMAニュース (6.2M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=IsRnadzitMc",
    customTitle: "弾丸鉄道 新丹那トンネル｜戦前の鉄道建設を記録した貴重なフィルム",
    customDescription: "NPO法人科学映像館",
  },
  {
    url: "https://www.youtube.com/watch?v=wBd6JoO2P1Y",
    customTitle: "文明の道「シルクロードの謎 隊商の民ソグド」ドキュメンタリー",
    customDescription: "monk qoph (26K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=Dt2H1c1luGo",
    customTitle: "文明の道「クビライの夢・ユーラシア帝国の完成」ドキュメンタリー",
    customDescription: "ドキュメンタリーNEW (9.4K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=6WKv_3F31GI",
    customTitle: "【NNNドキュメント】沖縄の現実 本土復帰50年とアメリカ統治下の高校生",
    customDescription: "日テレNEWS (77K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=xVZbPHnqMgs",
    customTitle: "真空の世界｜科学の不思議を映した教育映画",
    customDescription: "NPO法人科学映像館",
  },
  {
    url: "https://www.youtube.com/watch?v=_Pgsge_nyks",
    customTitle: "ふるさとの山々 ―大和の青垣―｜日本の風土を記録した映像",
    customDescription: "NPO法人科学映像館",
  },
  {
    url: "https://www.youtube.com/watch?v=zd6Ym4NKfbY",
    customTitle: "三井山野炭鉱の作業風景と鉱員施設｜炭鉱の暮らしの記録",
    customDescription: "NPO法人科学映像館",
  },
];

export const japaneseAnime = [
  {
    url: "https://www.youtube.com/watch?v=N0HSVmIGljg",
    customTitle: "【鋼の錬金術師】心に刺さる名言集",
    customDescription: "アニメ名言集 (8M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=RZYMMN_egPU",
    customTitle: "心に刺さる＆勇気が出るアニメの名言集",
    customDescription: "アニメ名言 (7.4M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=4wXXUyH7mnI",
    customTitle: "厳選アニメ名言集「かくれんぼ」",
    customDescription: "厳選名言集 (3.1M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=fF52NJsPG4s",
    customTitle: "アニメの名言・名シーン集 第2弾",
    customDescription: "名言名シーン (2.1M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=-7RhAFRuO_s",
    customTitle: "5分で泣かせます。アニメ感動シーン集",
    customDescription: "感動シーン (5.2M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=YBDUOU7wfMs",
    customTitle: "カッコ良すぎるアニメキャラ名言・名シーン",
    customDescription: "カッコいい名シーン (1.5M views)",
  },
];

export const japaneseGaming = [
  {
    url: "https://www.youtube.com/watch?v=TOjI9-DejnY",
    customTitle: "日本語喋らせろ！マリオカートで外国人と対戦",
    customDescription: "SAWAYAN GAMES (5M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=nMMapc0q36s",
    customTitle: "このゲーム笑わないで見れるやついんの？",
    customDescription: "キヨ。(2.9M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=BotBTit4Jyw",
    customTitle: "しょぼんのアクション実況プレイ",
    customDescription: "キヨ。(1.6M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=XhAhiu-QDms",
    customTitle: "205円で買った海外のゲームが色々ひどいw",
    customDescription: "キヨ。(1.4M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=V4Qy1HSo0Us",
    customTitle: "文字が小さすぎる手術ゲーム",
    customDescription: "キヨ。(1.2M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=SK7gcffYC6M",
    customTitle: "今年最も笑ったゲーム Burglin' Gnomes",
    customDescription: "いぬけんch (104K views)",
  },
];

export const japaneseMusicLyrics = [
  {
    url: "https://www.youtube.com/watch?v=L9LmcWNdH7Q",
    customTitle: "最近のJ-POP歌詞にツッコミを入れてみた",
    customDescription: "はなおでんがん (3.2M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=GtYNCAIhGVE",
    customTitle: "サカナクション「怪獣」徹底解説",
    customDescription: "楽曲解説 (578K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=tDWqGCa9rPQ",
    customTitle: "「ロキ」を分析する現役音楽ディレクター",
    customDescription: "歌詞分析 (215K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=1VGaMdWF_kY",
    customTitle: "藤井風「死ぬのがいいわ」歌詞を徹底分析",
    customDescription: "歌詞分析 (42K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=WHtm5zo92YM",
    customTitle: "星野源「光の跡」楽曲分析",
    customDescription: "楽曲分析 (15K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=FoYSmnLdgwM",
    customTitle: "Official髭男dism「Pretender」歌詞分析",
    customDescription: "歌詞分析 (2.5K views)",
  },
];

export const japaneseHorror = [
  {
    url: "https://www.youtube.com/watch?v=cDn5o73cqUM",
    customTitle: "きさらぎ駅【完全版】朗読",
    customDescription: "ヤミツキテレビ (956K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=EhQXkeOKpjE",
    customTitle: "八ヶ岳の廃村を探索してみた",
    customDescription: "ヤミツキテレビ (288K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=MBrU1HzDTkg",
    customTitle: "「今から行っていい？」怖い話",
    customDescription: "怪談朗読 (175K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=3okBXHGhCyY",
    customTitle: "オンマシラの儀 - 怪談朗読",
    customDescription: "ヤミツキテレビ (97K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=grFEso2Pp10",
    customTitle: "2階女 - 怪談朗読",
    customDescription: "怪談朗読 (24K views)",
  },
  {
    url: "https://www.youtube.com/watch?v=dbQ_YZuygcg",
    customTitle: "廃遊園地の噂を調べてみた",
    customDescription: "ヤミツキテレビ (23K views)",
  },
];

export const japaneseComedy = [
  {
    url: "https://www.youtube.com/watch?v=I1E2Tcv7gQo",
    customTitle: "NON STYLE「熱血教師」漫才",
    customDescription: "NON STYLE (11M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=hME8NF7dTyk",
    customTitle: "チョコレートプラネット「クレーム」コント",
    customDescription: "チョコプラ (10M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=rwX0IYU5AA8",
    customTitle: "NON STYLE「無人島」漫才",
    customDescription: "NON STYLE (10M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=Hze4KggzQg8",
    customTitle: "エバース「たばこ」漫才",
    customDescription: "エバース (5.5M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=LEvBGVsqvQk",
    customTitle: "タイムマシーン3号「合コン」漫才",
    customDescription: "タイムマシーン3号 (3.1M views)",
  },
  {
    url: "https://www.youtube.com/watch?v=gVIlbV349B8",
    customTitle: "令和ロマン「実家」漫才",
    customDescription: "令和ロマン (2.2M views)",
  },
];

export const martialArts = [
  {
    url: "https://www.youtube.com/watch?v=L2Sc5nURwh4",
    customTitle: "空手形「ジオン」JKF第一指定形（松濤館流）よくわかる解説",
    customDescription: "全日本空手道連盟 [JKF]",
  },
  {
    url: "https://www.youtube.com/watch?v=ZJxJ4slptyc",
    customTitle: "日本空手協会 中学生合宿 空手の稽古",
    customDescription: "日本空手協会 [JKA]",
  },
  {
    url: "https://www.youtube.com/watch?v=OxCLp5TAOHo",
    customTitle: "全日本少年少女空手道選抜大会 組手競技 決勝",
    customDescription: "全日本空手道連盟 [JKF]",
  },
  {
    url: "https://www.youtube.com/watch?v=UEqUHXT8iYQ",
    customTitle: "男子決勝 東海大相模 vs 大牟田「金鷲旗高校柔道大会」",
    customDescription: "柔道チャンネル",
  },
  {
    url: "https://www.youtube.com/watch?v=M6sBXMa9884",
    customTitle: "男子準決勝 大成 vs 大牟田「金鷲旗高校柔道大会」",
    customDescription: "柔道チャンネル",
  },
  {
    url: "https://www.youtube.com/watch?v=941J7vaaxYo",
    customTitle: "男子準決勝 木更津総合 vs 東海大相模「金鷲旗高校柔道大会」",
    customDescription: "柔道チャンネル",
  },
  {
    url: "https://www.youtube.com/watch?v=ldz-PJ9vrVA",
    customTitle: "女子決勝 富士学苑 vs 比叡山「金鷲旗高校柔道大会」",
    customDescription: "柔道チャンネル",
  },
  {
    url: "https://www.youtube.com/watch?v=tVMrRY8SiHc",
    customTitle: "日本空手協会 中学生合宿 稽古の様子⑥",
    customDescription: "日本空手協会 [JKA]",
  },
  {
    url: "https://www.youtube.com/watch?v=UiV8rvZfH9A",
    customTitle: "高崎親方が作るご当地料理・長崎ちゃんぽん！親方クッキング・相撲飯",
    customDescription: "親方ちゃんねる【日本相撲協会公式】",
  },
  {
    url: "https://www.youtube.com/watch?v=nqKtCUlV_J8",
    customTitle: "力士の身体の作り方！小野川式筋力鍛錬・腕立て伏せ編【親方講座】",
    customDescription: "親方ちゃんねる【日本相撲協会公式】",
  },
  {
    url: "https://www.youtube.com/watch?v=ZDwDo0w1FKQ",
    customTitle: "決まり手クイズに挑戦！親方講座・決まり手・掛け手編",
    customDescription: "親方ちゃんねる【日本相撲協会公式】",
  },
];
