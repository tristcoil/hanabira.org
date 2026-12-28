// Lightweight catalog for the Conversation Practice section - drives the
// index page, sitemap and per-scenario metadata without pulling the full
// dialogue graphs into every bundle. Mirrors the readingStories.ts pattern.
// Keep in sync with src/data/conversations/index.ts when adding scenarios.

export type ConversationCategory = "getting-around" | "eating-out" | "shops-services" | "stays" | "social";

/** Filter chips on the index page, in display order. */
export const CONVERSATION_CATEGORIES: { id: ConversationCategory; label: string }[] = [
  { id: "getting-around", label: "Getting around" },
  { id: "eating-out", label: "Eating out" },
  { id: "shops-services", label: "Shops & services" },
  { id: "stays", label: "Stays" },
  { id: "social", label: "Social" },
];

/** Self-hosted under public/img/conversations/ - credits in CREDITS.md there. */
export interface ConversationImage {
  src: string;
  alt: string;
  credit: string;
  creditUrl: string;
}

export interface ConversationCatalogEntry {
  slug: string;
  title: string;
  titleJp: string;
  setting: string;
  heroEmoji: string;
  tags: string[];
  jlptBand: string;
  estMinutes: number;
  endings: number;
  description: string;
  /** Index filter group; entries without one only show under "All". */
  category?: ConversationCategory;
  /** Card + briefing photo; entries without one fall back to heroEmoji. */
  image?: ConversationImage;
  // Rendered as a visible "Traveler FAQ" on the scenario page and emitted as
  // FAQPage JSON-LD - questions phrased the way people actually search.
  faq: { q: string; a: string }[];
}

/** A scenario the debrief can send the learner to next. */
export interface NextScenarioCandidate {
  slug: string;
  title: string;
  heroEmoji: string;
  /** The scenario's key vocabulary (dictionary forms). */
  keyWords: string[];
}

/** Known key words of one scenario, for a "9/14 words" fit. */
export function keyWordFit(keyWords: readonly string[], known: (word: string) => boolean): { known: number; total: number } {
  const unique = Array.from(new Set(keyWords));
  return { known: unique.filter(known).length, total: unique.length };
}

/**
 * The best-fitting unfinished scenario after `current`: the one whose key
 * words the learner already knows the largest share of (the easiest next
 * step), ties broken by catalog order starting after `current`. Null when
 * every other scenario is finished.
 */
export function bestFitScenario<T extends { slug: string; keyWords: readonly string[] }>(
  candidates: readonly T[],
  current: string,
  known: (word: string) => boolean,
  finished: (slug: string) => boolean
): T | null {
  const at = candidates.findIndex((c) => c.slug === current);
  const ordered = at < 0 ? [...candidates] : [...candidates.slice(at + 1), ...candidates.slice(0, at)];
  let best: T | null = null;
  let bestShare = -1;
  for (const c of ordered) {
    if (c.slug === current || finished(c.slug)) continue;
    const fit = keyWordFit(c.keyWords, known);
    const share = fit.total ? fit.known / fit.total : 0;
    if (share > bestShare) {
      best = c;
      bestShare = share;
    }
  }
  return best;
}

export const conversationCatalog: ConversationCatalogEntry[] = [
  {
    slug: "train-ticket-transfer",
    title: "The Ticket That Wasn't Enough",
    titleJp: "特急券がない！",
    setting: "JR Kobe Line → Kinosaki Onsen, with an ICOCA card and misplaced confidence",
    heroEmoji: "🚄",
    tags: ["transport", "tickets", "IC cards"],
    jlptBand: "N5–N3",
    estMinutes: 8,
    endings: 4,
    category: "getting-around",
    image: {
      src: "/img/conversations/train-ticket-transfer.jpg",
      alt: "Inside a Japanese train carriage, a conductor in uniform walking down the aisle",
      credit: "Photo by Tuan P. on Unsplash",
      creditUrl: "https://unsplash.com/photos/Xmxl7sk1efg",
    },
    description:
      "Local train, special rapid - no problem with ICOCA. Then the conductor of the limited express asks for a ticket you've never heard of. Learn Japan's two-ticket system the way everyone learns it: the hard way, but in a safe place.",
    faq: [
      {
        q: "Can I ride a limited express train with just an ICOCA or Suica card?",
        a: "Only partly. Your IC card covers the base fare (乗車券), which is all that local, rapid and special rapid trains need. A limited express (特急) additionally requires a separate limited express ticket (特急券) - the IC card does not include it, even though the ticket gates let you through.",
      },
      {
        q: "Where do I buy a 特急券 (limited express ticket)?",
        a: "At the green JR ticket machines (みどりの券売機, English menu available), at a staffed みどりの窓口 counter, or from the conductor on board. Buying before boarding is the intended flow - on board works, but expect a patient explanation of the system.",
      },
      {
        q: "What is the difference between 乗車券 and 特急券?",
        a: "乗車券 is the base fare for the distance you travel - what your IC card pays automatically. 特急券 is the speed surcharge for riding a limited express. For a limited express trip you need both; for local and rapid trains the base fare alone is enough.",
      },
    ],
  },
  {
    slug: "ic-card-shopping",
    title: "ICOCA, Suica, or PASMO?",
    titleJp: "どのICカード？",
    setting: "A Tokyo Metro pass office, day two in Japan, zero Japanese phone numbers",
    heroEmoji: "💳",
    tags: ["transport", "IC cards", "paperwork"],
    jlptBand: "N5–N3",
    estMinutes: 7,
    endings: 4,
    category: "getting-around",
    image: {
      src: "/img/conversations/ic-card-shopping.jpg",
      alt: "A row of automatic ticket gates in a Japanese station, under an IC ticket sign",
      credit: "Photo by Buddy AN on Unsplash",
      creditUrl: "https://unsplash.com/photos/dTFScuWegHQ",
    },
    description:
      "You pick a card, start the form, and hit the field that stops every traveler cold: a Japanese phone number you don't have. Practice forms, deposits, and finding the option that actually fits you.",
    faq: [
      {
        q: "Do I need a Japanese phone number to buy a Suica or PASMO?",
        a: "Only for the registered (記名式) version, whose application form asks for a domestic phone number. The unregistered (無記名式) card needs no personal information at all - you just pay the 500円 deposit. Tourists can also get a Welcome Suica (no deposit, valid 28 days) at JR East stations.",
      },
      {
        q: "What is the difference between ICOCA, Suica and PASMO?",
        a: "Functionally almost nothing. Suica is sold by JR East (Tokyo), PASMO by Tokyo Metro and private railways, ICOCA by JR West (Osaka/Kyoto) - but all major IC cards are interoperable nationwide on trains, buses, vending machines and konbini. Which one you own is mostly a souvenir decision.",
      },
      {
        q: "What is Welcome Suica?",
        a: "A tourist-only Suica with no 500円 deposit that expires after 28 days. Leftover balance is not refunded, so spend it down before you leave. Also worth knowing: iPhones can add a digital Suica via Apple Pay with no Japanese phone number or paperwork at all.",
      },
    ],
  },
  {
    slug: "konbini-rapid-fire",
    title: "Konbini Speedrun",
    titleJp: "コンビニの朝",
    setting: "A Lawson at 8:59 AM, four questions per second, a queue of salarymen behind you",
    heroEmoji: "🏪",
    tags: ["shopping", "daily life", "IC cards"],
    jlptBand: "N5–N3",
    estMinutes: 6,
    endings: 4,
    category: "shops-services",
    image: {
      src: "/img/conversations/konbini-rapid-fire.jpg",
      alt: "A Lawson convenience store on a quiet Osaka street corner in daylight",
      credit: "Photo by Manoa Angelo on Unsplash",
      creditUrl: "https://unsplash.com/photos/gq-oOTp9Tx4",
    },
    description:
      "Point card? Bag? Warm the bento? Chopsticks? Survive the fastest formula-Japanese in the country - and then the register beeps: your IC card is out of balance, with six people behind you.",
    faq: [
      {
        q: "What do konbini clerks ask you at the register?",
        a: "Almost always the same four questions, in roughly this order: do you have a point card (ポイントカードはお持ちですか), do you want the bento warmed (温めますか), do you need chopsticks or a spoon (お箸はおつけしますか), and do you want a bag (袋はご利用ですか). Learn these four and every konbini in Japan becomes predictable.",
      },
      {
        q: "Can I top up my IC card at a convenience store?",
        a: "Yes - every konbini register can charge your Suica/ICOCA/PASMO. Say チャージお願いします (chāji onegai shimasu) and hand over cash. If the reader beeps 残高不足 (insufficient balance) mid-payment, ask チャージできますか and fix it on the spot.",
      },
      {
        q: "Why do plastic bags cost money in Japan?",
        a: "A national law from July 2020 requires stores to charge for plastic bags, usually 3–5円. Declining is completely normal - say 袋は要りません, or そのままで大丈夫です ('as it is, it's fine'). Many locals carry a reusable マイバッグ.",
      },
    ],
  },
  {
    slug: "restaurant-sold-out",
    title: "Sold Out at the Izakaya",
    titleJp: "売り切れです",
    setting: "A packed izakaya on Friday night, one rehearsed order, one shellfish allergy",
    heroEmoji: "🏮",
    tags: ["food", "restaurants", "allergies"],
    jlptBand: "N5–N3",
    estMinutes: 7,
    endings: 4,
    category: "eating-out",
    image: {
      src: "/img/conversations/restaurant-sold-out.jpg",
      alt: "A narrow Tokyo alley of izakaya at night, lit by red paper lanterns",
      credit: "Photo by Denys Nevozhai on Unsplash",
      creditUrl: "https://unsplash.com/photos/D68ADLeMh5Q",
    },
    description:
      "You rehearsed your order all the way there - and it's sold out. The server recommends something you can't parse, and you have a shellfish allergy to communicate. Order like it's no big deal.",
    faq: [
      {
        q: "What is otōshi (お通し) and why was I charged for it?",
        a: "The small dish that appears at an izakaya without being ordered is お通し - a compulsory appetizer that works as the seat charge, typically 300–500円 per person. It's not a mistake, and sending it back doesn't remove the charge. Think of it as the cover charge, with a snack attached.",
      },
      {
        q: "How do I say I have a food allergy in Japanese?",
        a: "〜のアレルギーがあります (… no arerugī ga arimasu) - e.g. エビとカニのアレルギーがあります for shrimp and crab. Then point the question at the dish: これは大丈夫ですか. Say it with every order, even when it seems obvious - izakaya menus rarely carry allergy labels, and fried dishes often share oil.",
      },
      {
        q: "What do I say when a dish is sold out?",
        a: "You'll hear 売り切れです (sold out) or the softer 切らしちゃってまして. The counter-move is to ask for a recommendation: おすすめは何ですか. If they suggest something you don't recognize, ask 〜は何ですか before agreeing - never order a mystery word with an allergy in play.",
      },
    ],
  },
  {
    slug: "ramen-ticket-machine",
    title: "Ticket First, Ramen Second",
    titleJp: "食券制です",
    setting: "A twelve-seat iekei ramen counter in Yokohama, weekday lunch rush, one 10,000-yen note",
    heroEmoji: "🍜",
    tags: ["food", "restaurants", "ordering"],
    jlptBand: "N5–N3",
    estMinutes: 7,
    endings: 4,
    category: "eating-out",
    image: {
      src: "/img/conversations/ramen-ticket-machine.jpg",
      alt: "A bowl of iekei-style ramen with spinach, nori, chashu and soft-boiled eggs",
      credit: "Photo by Susann Schuster on Unsplash",
      creditUrl: "https://unsplash.com/photos/5x8dUGe-7Fo",
    },
    description:
      "You order ramen out loud and the master points at the door: tickets first. Then the machine spits out your 10,000-yen note. Break it, find the right button, and answer the iekei question - firm, strong, extra oil?",
    faq: [
      {
        q: "How do I order at a ramen shop with a ticket machine in Japan?",
        a: "Buy before you sit: put money into the 券売機 (ticket machine) by the entrance, press the button for your dish and take the 食券 (meal ticket) that drops out. Hand it to the staff or set it on the counter when you sit down - ordering out loud won't work. The top-left button is usually the shop's signature bowl, and toppings and extras are sold as separate tickets.",
      },
      {
        q: "What if a ramen ticket machine won't take my 10,000-yen note?",
        a: "Many older machines accept only coins and 1,000-yen notes - look for a 千円札のみ sticker - and some still can't read the banknotes issued in July 2024. Ask the staff to break your note: 一万円札を崩してもらえますか (ichiman'en-satsu o kuzushite moraemasu ka). Most shops will gladly do it for a customer, and it beats leaving for a konbini and losing your seat to the lunch queue.",
      },
      {
        q: "What do 硬め, 濃いめ and 多め mean at iekei ramen shops?",
        a: "At iekei (Yokohama-style pork-bone and soy-sauce ramen) shops, staff ask お好みは? when you hand over your ticket. You choose noodle firmness (硬め firm / 普通 / 柔らかめ soft), soup strength (濃いめ strong / 普通 / 薄め light) and amount of chicken oil (多め more / 普通 / 少なめ less). 全部普通で ('everything normal') is always fine; 硬め濃いめ多め is the regulars' classic order.",
      },
    ],
  },
  {
    slug: "ryokan-tattoo-onsen",
    title: "The Onsen Has a Rule",
    titleJp: "タトゥーはございますか",
    setting: "A family-run ryokan in Hakone, check-in at 3 PM, and a small tattoo on your shoulder you haven't thought about once",
    heroEmoji: "♨️",
    tags: ["lodging", "onsen", "etiquette"],
    jlptBand: "N5–N3",
    estMinutes: 8,
    endings: 4,
    category: "stays",
    image: {
      src: "/img/conversations/ryokan-tattoo-onsen.jpg",
      alt: "Steam rising from a private open-air bath at a ryokan in Kinosaki",
      credit: "Photo by Roméo A. on Unsplash",
      creditUrl: "https://unsplash.com/photos/8X3IMf4W8Ew",
    },
    description:
      "Ryokan check-in goes perfectly - dinner time chosen, yukata explained - until the okami asks whether you have tattoos. You have a small one, and the big bath has a rule: find the private bath, the sticker, or the honest sentence.",
    faq: [
      {
        q: "Can I go to an onsen in Japan if I have a tattoo?",
        a: "Often, but not everywhere. Many onsen and ryokan still refuse guests with visible tattoos in the shared bath (大浴場), a legacy of tattoos' association with the yakuza, though policies vary and have been loosening. The usual workarounds are a private reservable bath (貸切風呂), a skin-coloured cover sticker for small tattoos, or a tattoo-friendly facility. Check the website or ask at check-in (タトゥーがありますが、大丈夫ですか) - never try to hide it.",
      },
      {
        q: "What is a kashikiri buro (private onsen bath)?",
        a: "A 貸切風呂 is a bath you reserve for a time slot - often 40 to 60 minutes - so you can bathe alone, as a couple or with family. Many ryokan have one, sometimes free for guests and sometimes for a fee, and since no other guests share it, tattoos are usually not an issue. Book at the front desk as soon as you check in: evening slots go fast.",
      },
      {
        q: "What are the rules for bathing in an onsen?",
        a: "Wash your whole body at the shower stations (sitting on the stool) and rinse off before you get in. No swimsuits - baths are separated by gender and everyone bathes naked. Keep your small towel out of the water (folding it on your head is fine), tie long hair up, and don't swim or splash. At a ryokan, wear the yukata left side over right; right over left is how the deceased are dressed.",
      },
    ],
  },
  {
    slug: "lost-bag-yamanote",
    title: "Which Way Does a Circle Go?",
    titleJp: "外回り？内回り？",
    setting: "Shinjuku Station's staffed ticket gate, 6:40 PM, your tote bag still riding the Yamanote Line without you",
    heroEmoji: "🚃",
    tags: ["transport", "emergencies", "lost and found"],
    jlptBand: "N5–N3",
    estMinutes: 7,
    endings: 4,
    category: "getting-around",
    image: {
      src: "/img/conversations/lost-bag-yamanote.jpg",
      alt: "A green Yamanote Line train curving between Tokyo buildings",
      credit: "Photo by Md Samir Sayek on Unsplash",
      creditUrl: "https://unsplash.com/photos/frA33yfQf3c",
    },
    description:
      "Your tote bag stays on the Yamanote Line when you step off at Shinjuku, and the attendant at the staffed gate can still catch it. First you have to answer the one question no phrasebook covers: 外回り or 内回り?",
    faq: [
      {
        q: "What should I do if I leave something on a train in Japan?",
        a: "Go straight to station staff - the staffed window at the end of the ticket gates (有人改札) is easiest - and say 電車に忘れ物をしました (I left something on the train). Staff will ask which line, roughly what time you got off, which car (前から何両目), which direction and what the item looks like, then contact stations ahead so the train can be checked. If it isn't found right away, they file a lost-item report so it can be matched once someone hands it in.",
      },
      {
        q: "What do 外回り and 内回り mean on the Yamanote Line?",
        a: "The Yamanote Line is a loop, so its two directions have no terminus to be named after. 外回り (outer loop) runs clockwise on the map and 内回り (inner loop) runs counterclockwise. At Shinjuku, 外回り heads north toward Ikebukuro and 内回り south toward Shibuya and Shinagawa. If you don't know which one you rode, tell staff the station where you got on - they can work out the direction from that.",
      },
      {
        q: "Where do items lost on JR East trains in Tokyo end up?",
        a: "Items found on JR East trains are first kept at a station, and items from the Tokyo area are later moved to JR East's lost-property center at Tokyo Station (東京忘れ物センター). JR East also accepts lost-item inquiries online. Bring photo ID such as your passport when you go to collect anything, and expect to sign for it.",
      },
    ],
  },
  {
    slug: "pharmacist-gone-home",
    title: "The Pharmacist Has Gone Home",
    titleJp: "薬剤師がいません",
    setting: "A giant Osaka drugstore at 9:30 PM, a pounding headache, and one painkiller name: Loxonin",
    heroEmoji: "💊",
    tags: ["health", "pharmacy", "shopping"],
    jlptBand: "N5–N3",
    estMinutes: 7,
    endings: 4,
    category: "shops-services",
    image: {
      src: "/img/conversations/pharmacist-gone-home.jpg",
      alt: "A Japanese drugstore at night, shelves of medicine and daily goods spilling onto the pavement",
      credit: "Photo by nagi usano, CC BY 4.0, via Wikimedia Commons",
      creditUrl: "https://commons.wikimedia.org/wiki/File:Filiaal_van_OS_drug_in_Minami-saiwai_2-ch%C5%8Dme,_Yokohama,_-14_februari_2026_18%EF%BC%9A35.jpg",
    },
    description:
      "A pounding headache, 9:30 PM in Osaka, and the one painkiller you know is locked away because the pharmacist has gone home. Describe your symptoms, ask for an alternative, and learn to ask about drowsiness and dose before you swallow anything.",
    faq: [
      {
        q: "Can I buy Loxonin in Japan without a prescription?",
        a: "Yes - the over-the-counter version is ロキソニンS (loxoprofen); plain ロキソニン is the prescription brand. As of October 2026 it is still a Class 1 drug (第1類医薬品), so it can only be sold while a licensed pharmacist (薬剤師) is on duty, with a written explanation. A 2026 expert panel backed moving it to designated Class 2, so check the class printed on the box.",
      },
      {
        q: "Why can't a Japanese drugstore sell me some medicine at night?",
        a: "Class 1 OTC drugs may only be sold while a pharmacist is working, and when the pharmacist's shift ends the store closes off that shelf. Staff licensed as 登録販売者 (registered sellers) can still sell Class 2, designated Class 2 and Class 3 drugs, which include many ibuprofen and acetaminophen painkillers. Ask 代わりになる薬はありますか (is there an alternative?).",
      },
      {
        q: "What is the Japanese equivalent of Advil or Tylenol?",
        a: "Ask by ingredient rather than brand: ibuprofen is イブプロフェン (the EVE/イブ range is ibuprofen-based) and acetaminophen is アセトアミノフェン (Tylenol A is sold in Japan, at a different strength from many foreign versions). Every box lists its active ingredients under 成分. Japanese OTC doses are often lower than abroad, so follow the Japanese box, not your habit from home.",
      },
    ],
  },
  {
    slug: "post-office-shipping",
    title: "What's in the Box?",
    titleJp: "中身は何ですか",
    setting: "A neighborhood post office in Kyoto at 4:30 PM, one box of souvenirs, a flight home in two days",
    heroEmoji: "📮",
    tags: ["errands", "post office", "shopping"],
    jlptBand: "N5–N3",
    estMinutes: 8,
    endings: 4,
    category: "shops-services",
    image: {
      src: "/img/conversations/post-office-shipping.jpg",
      alt: "A red Japan Post mailbox standing beside a railway fence",
      credit: "Photo by Kamaruld Salleh on Unsplash",
      creditUrl: "https://unsplash.com/photos/n2lpfqwPIDg",
    },
    description:
      "A box of Kyoto souvenirs, a flight home in two days, and a clerk who needs to know exactly what's inside. Pick EMS, airmail or sea mail, write a customs list that passes - and remember the power bank you packed.",
    faq: [
      {
        q: "Can I send a power bank or lithium batteries from Japan by international mail?",
        a: "No. Japan Post refuses power banks (モバイルバッテリー) and loose lithium batteries in international mail by every route, sea mail included. Lithium batteries can go only when installed in a device, within quantity limits and to some destinations. Carry a power bank on the plane instead - airlines do not allow it in checked baggage, and since April 2026 Japan's rules also limit you to two (160 Wh max each) with no charging on board.",
      },
      {
        q: "What is the cheapest way to send a parcel home from a Japanese post office?",
        a: "Sea mail (船便) is the cheapest, but Japan Post's own estimate is two to four months. EMS is the fastest and fully tracked; airmail sits in between. Ask for both EMS and airmail prices before choosing: EMS is priced in finer weight steps, so at some weights it costs less than airmail - on the 2025-2026 tables, a 2.3 kg box to Europe is 7,750円 by EMS and 8,150円 by airmail.",
      },
      {
        q: "What do I write on a Japan Post customs label for souvenirs?",
        a: "Name each item specifically - for example 'sweets x3, T-shirt x2, folding fan x3' - with its quantity and approximate value, preferably in English. Vague words like 'souvenirs' or 'gift' can delay customs or get the parcel returned. Since March 2024, labels for parcels containing goods must be created electronically (Japan Post's International Mail My Page works on a smartphone), and counter staff can often walk you through it.",
      },
    ],
  },
  {
    slug: "nomikai-first-pour",
    title: "Your First Nomikai",
    titleJp: "今日は無礼講だ！",
    setting: "A Shinjuku izakaya, your own welcome party, a section manager holding a beer bottle and a 9 AM meeting tomorrow",
    heroEmoji: "🍻",
    tags: ["social", "work", "etiquette"],
    jlptBand: "N5–N3",
    estMinutes: 7,
    endings: 4,
    category: "social",
    image: {
      src: "/img/conversations/nomikai-first-pour.jpg",
      alt: "Glasses of beer and highball on an izakaya table at night",
      credit: "Photo by Arisa Chattasa on Unsplash",
      creditUrl: "https://unsplash.com/photos/5z1vcz24MFs",
    },
    description:
      "Your first week at a Japanese company ends at your own welcome party, and the section manager is holding a beer bottle. Sit, pour, toast and introduce yourself - then survive 今日は無礼講だ, the friendliest trap in office life.",
    faq: [
      {
        q: "What are the basic drinking etiquette rules at a Japanese work party?",
        a: "Pour for others, not for yourself: when a colleague's glass - especially a senior's - runs low, offer お注ぎします (o-tsugi shimasu). When someone pours for you, hold your glass with both hands and take a small sip before setting it down. Wait for the kanpai before drinking, and keep your glass slightly lower than your boss's when glasses clink. Not drinking alcohol is fine - ordering oolong tea (ウーロン茶) is completely normal.",
      },
      {
        q: "What does 無礼講 (bureikō) mean at a Japanese company party?",
        a: "Literally 'a gathering without courtesy': the host's announcement that rank is set aside for the evening. In practice it means relax - talk freely, joke, skip the stiff formality. It does not mean switching to casual タメ口 with your boss or dropping です/ます; 'don't take 無礼講 at face value' is standard advice for new employees.",
      },
      {
        q: "Is it rude to skip the 二次会 (after-party) in Japan?",
        a: "No. The 二次会 is optional and plenty of people go home after the first party. Decline with a short reason and thanks - 明日は朝が早いので、今日はこれで失礼します。ありがとうございました - and say お先に失礼します ('excuse me for leaving first') as you go. The only real faux pas is disappearing without a word.",
      },
    ],
  },
  {
    slug: "sword-shop-export",
    title: "The Sword Can't Fly Yet",
    titleJp: "今日は持って帰れません",
    setting: "A sword dealer's shop on a Ginza side street, one Edo-period katana, a flight home to Prague in four days",
    heroEmoji: "🗡️",
    tags: ["shopping", "nihonto", "shipping"],
    jlptBand: "N5–N3",
    estMinutes: 8,
    endings: 4,
    category: "shops-services",
    image: {
      src: "/img/conversations/sword-shop-export.jpg",
      alt: "A Japanese sword blade and its black lacquered mounts resting on a clear display stand",
      credit: "Photo by Seiya Maeda on Unsplash",
      creditUrl: "https://unsplash.com/photos/NP8GAo1UpBA",
    },
    description:
      "A three-hundred-year-old katana in a Ginza sword shop, a flight home in four days. Ask to see it the right way, learn which paper makes it legal - then find out why it can't fly with you, and ship it to Europe properly.",
    faq: [
      {
        q: "Can a tourist buy a real katana in Japan and take it home?",
        a: "Yes, legally - but rarely on the same day. A real Japanese sword must have a registration certificate (登録証) to be sold at all, and taking it out of Japan needs an export certificate from the Agency for Cultural Affairs (古美術品輸出鑑査証明), which usually takes a few weeks to a month or more. Most buyers let the dealer apply for it and ship the sword once it is issued. Unsharpened alloy iaitō need no registration and can go home in checked luggage.",
      },
      {
        q: "What is the difference between a sword's 登録証 and its 鑑定書 (NBTHK papers)?",
        a: "The 登録証 (tōrokushō) is the legal registration certificate issued by a prefectural board of education; it belongs to the sword, and without it the sword cannot be owned or sold in Japan. The 鑑定書 (kanteisho) is a private appraisal, most often from the NBTHK, grading authenticity and quality: Hozon, Tokubetsu Hozon, Jūyō and Tokubetsu Jūyō. When the sword leaves Japan, the registration certificate becomes void and is returned to the issuing board.",
      },
      {
        q: "What taxes do I pay when a Japanese sword is shipped to the EU?",
        a: "No Japanese consumption tax is charged on an export. On arrival you pay import VAT at your country's rate (21% standard in Czechia) plus any customs duty, usually collected by the post or courier before delivery; antiques over 100 years old are normally duty-free and some countries apply a reduced VAT rate to them. Since 28 June 2025, cultural goods over 200 years old worth €18,000 or more also need an importer statement in the EU's ICG system. Always declare the real value - under-declaring is customs fraud and caps the insurance payout.",
      },
    ],
  },
  {
    slug: "ukiyoe-print-shop",
    title: "One Print, Three Prices",
    titleJp: "同じ絵が三枚あります",
    setting: "A woodblock-print dealer in Jimbōchō, Tokyo's old book town, a Hiroshige in the window, a flight home to Prague in two days",
    heroEmoji: "🖼️",
    tags: ["shopping", "ukiyo-e", "art"],
    jlptBand: "N5–N3",
    estMinutes: 8,
    endings: 4,
    category: "shops-services",
    image: {
      src: "/img/conversations/ukiyoe-print-shop.jpg",
      alt: "Hiroshige's woodblock print Mishima, Morning Mist: travellers, a rider and palanquin bearers passing a shrine gate in fog",
      credit: "Utagawa Hiroshige, Mishima: Morning Mist (1833-34), Rijksmuseum, CC0",
      creditUrl: "https://commons.wikimedia.org/wiki/File:Mishima_in_ochtendmist_Mishima_asagiri_(titel_op_object)_De_53_stations_van_de_Tokaido_(serietitel)_Tokaido_gojusan_tsugi_no_uchi_(serietitel_op_object),_RP-P-1960-376.jpg",
    },
    description:
      "The same Hiroshige three times, at 12,000, 90,000 and 550,000 yen. Learn what separates a modern reproduction from an early or late Edo impression, hear a dealer's honest condition report - then carry the print home flat and get the taxes right at both ends.",
    faq: [
      {
        q: "How can the same ukiyo-e print cost 12,000 or 550,000 yen?",
        a: "Because they are different objects sharing one design. A 復刻版 (fukkokuban) is a modern reproduction, re-carved and hand-printed by today's craftsmen. Among Edo-period sheets, an early impression (初摺, shozuri) printed from fresh blocks has crisp lines and careful colour gradation, while a later impression (後摺, atozuri) comes from worn blocks. Condition - backing, trimmed margins, fading, stains - moves the price further.",
      },
      {
        q: "Can I take an antique ukiyo-e print home from Japan in my luggage?",
        a: "Yes. Ordinary prints need no export permit - only designated cultural property does. Carry it flat between boards in your hand luggage, never rolled or folded. Since November 2026 Japan's tourist tax exemption works as a refund at departure, and on arrival in the EU goods over €430 (by air) must be declared and import VAT paid.",
      },
      {
        q: "Is a backed (裏打ち) ukiyo-e print bad?",
        a: "Not necessarily. Backing - a sheet of Japanese paper pasted behind a weakened print - is common on old ukiyo-e and can be removed by a paper conservator. It usually lowers the price a little, and a good dealer mentions it before you ask.",
      },
    ],
  },
];


