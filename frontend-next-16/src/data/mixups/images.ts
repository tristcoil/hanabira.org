// Photos for concrete members of the sound-alike families: the member
// panels on group pages and the drill's "Which word is this?" question.
// Unsplash License, self-hosted under public/img/mixups/ (credits there in
// CREDITS.md, and shown on each group page). A member without a photo simply
// gets none - 端 (edge) has no honest picture.

import type { MixupImage } from "./types";

const img = (file: string, alt: string, credit: string, creditUrl: string): MixupImage => ({
  src: `/img/mixups/${file}`,
  alt,
  credit,
  creditUrl,
});

/** group slug → member text → photo */
export const MIXUP_IMAGES: Record<string, Record<string, MixupImage>> = {
  "ame-rain-candy": {
    "雨": img("rain.jpg", "Raindrops running down a window", "Clay LeConey", "https://unsplash.com/photos/a-window-with-rain-drops-on-it-akJnQnyvyeM"),
    "飴": img("candy.jpg", "A wrapped amber hard candy", "Graphic Wanderings", "https://unsplash.com/photos/yellow-plastic-pack-on-white-table-umW5cMNqvO0"),
  },
  "hana-flower-nose": {
    "花": img("flower.jpg", "A branch of pink cherry blossoms against a blue sky", "Waldemar Brandt", "https://unsplash.com/photos/a-branch-of-a-tree-with-pink-flowers-4Bij5NXwIeI"),
    "鼻": img("nose.jpg", "Close-up of a dog's nose", "Anastassia Anufrieva", "https://unsplash.com/photos/a-close-up-of-a-dogs-nose-with-a-blurry-background-Q2mv5oq6W54"),
  },
  "hashi-bridge-chopsticks-edge": {
    "橋": img("bridge.jpg", "A red arched bridge over a pond in a green garden", "Nic Y-C", "https://unsplash.com/photos/red-bridge-near-trees-raiiC47ZV7E"),
    "箸": img("chopsticks.jpg", "A pair of chopsticks resting on a ceramic bowl", "Juan Encalada", "https://unsplash.com/photos/pair-of-brown-chopsticks-on-round-ceramic-bowl-7dfAtYPFJIk"),
  },
  "atsui-hot-hot-thick": {
    "暑い": img("hot-weather.jpg", "A thermometer in the sand reading over 40 degrees under a blazing sun", "Immo Wegmann", "https://unsplash.com/photos/the-thermometer-shows-a-very-hot-temperature-qs5HR1dG7h4"),
    "熱い": img("hot-tea.jpg", "Steam rising from a black teacup", "Ioann-Mark Kuznietsov", "https://unsplash.com/photos/black-ceramic-teacup-on-table-_S6eV1Uz5A8"),
    "厚い": img("thick-toast.jpg", "Thick slices of toast in a toast rack", "Seriously Low Carb", "https://unsplash.com/photos/brown-bread-on-white-table-MIbQuo8EWCo"),
  },
  "hakaru-time-length-weight": {
    "計る": img("stopwatch.jpg", "An analog stopwatch", "Stanislav", "https://unsplash.com/photos/silver-and-white-round-analog-watch-2Yj6MBvJ0sg"),
    "測る": img("tape-measure.jpg", "A cloth tape measure", "Siora Photography", "https://unsplash.com/photos/selective-focus-photography-of-tape-measure-cixohzDpNIo"),
    "量る": img("kitchen-scale.jpg", "A vintage kitchen scale", "Angelo Casto", "https://unsplash.com/photos/a-scale-and-fabric-in-a-softly-lit-setting-e0U-l9hNnjA"),
  },
  "kawa-skin-leather": {
    "皮": img("peel.jpg", "A spiral of orange peel", "Alicia Christin Gerald", "https://unsplash.com/photos/orange-peel-spiral-against-dark-background-qOQBVaHRryo"),
    "革": img("leather.jpg", "Layered sheets of leather in different colours", "Kelly Sikkema", "https://unsplash.com/photos/selective-focus-of-photography-of-assorted-color-of-leather-qATevUkntlo"),
  },
  "biru-biiru": {
    "ビル": img("building.jpg", "A curved glass office building", "Kenrick Baksh", "https://unsplash.com/photos/white-and-blue-glass-walled-building-Wm8opOd-MDE"),
    "ビール": img("beer.jpg", "A mug of beer", "engin akyurt", "https://unsplash.com/photos/clear-glass-beer-mug-with-beer-3ORoQEJY9LA"),
  },
  "tori-toori": {
    "鳥": img("sparrow.jpg", "A sparrow on a mossy branch", "Viktor Friesen", "https://unsplash.com/photos/a-sparrow-perched-on-a-lichen-covered-branch-_Q0b7UJzivs"),
    "通り": img("street.jpg", "A quiet narrow street in Tokyo", "Mylène Larnaud", "https://unsplash.com/photos/narrow-street-in-tokyo-with-vending-machine-TeNP4a_hJzQ"),
  },
  "byouin-biyouin": {
    "病院": img("hospital.jpg", "Hospital beds in a bright ward", "Hush Naidoo Jade Photography", "https://unsplash.com/photos/white-hospital-bed-near-window-XwguHkKQqSA"),
    "美容院": img("hair-salon.jpg", "Salon chairs facing round mirrors", "Greg Trowman", "https://unsplash.com/photos/salon-chairs-with-mirrors-and-products-jsuWg7IXx1k"),
  },
  "chuusha-injection-parking": {
    "注射": img("syringe.jpg", "A syringe", "Олег Мороз", "https://unsplash.com/photos/a-blue-and-silver-medical-instrument-on-a-white-surface-JnJylmuVofU"),
    "駐車": img("parking.jpg", "Cars in a parking lot", "Nick Nice", "https://unsplash.com/photos/a-parking-lot-filled-with-lots-of-parked-cars-I1GC6vQQ_S8"),
  },
  "tenki-denki": {
    "天気": img("sky.jpg", "White clouds in a blue sky", "Ankur Verma", "https://unsplash.com/photos/white-clouds-and-blue-sky-during-daytime-vXU_wJ7YmNc"),
    "電気": img("light-bulb.jpg", "A glowing light bulb", "Johannes Plenio", "https://unsplash.com/photos/close-up-photography-of-light-bulb-voQ97kezCx0"),
  },
  "hayai-early-fast": {
    "早い": img("dawn.jpg", "Dawn over calm water", "Hide Obara", "https://unsplash.com/photos/body-of-water-under-cloudy-sky-TeX_yWATaBA"),
    "速い": img("shinkansen.jpg", "A shinkansen bullet train pulling into a station", "Fikri Rasyid", "https://unsplash.com/photos/shinkansen-bullet-train-at-station-3ba59K57wE4"),
  },
  "chizu-chiizu": {
    "地図": img("map.jpg", "An old map", "Alex Boyd", "https://unsplash.com/photos/geographical-map-sketch-HA0Rgl-ISko"),
    "チーズ": img("cheese.jpg", "Wedges of cheese on a wooden board", "David Foodphototasty", "https://unsplash.com/photos/a-couple-of-pieces-of-cheese-sitting-on-top-of-a-wooden-cutting-board-JJcT6VJWDlg"),
  },
  "ha-tooth-leaf": {
    "葉": img("leaf.jpg", "A single green leaf", "Kwang Javier", "https://unsplash.com/photos/green-leaf-on-white-surface-qcRMfoIWxRo"),
  },
  "kami-paper-hair-god": {
    "紙": img("paper.jpg", "A blank sheet of paper with a pencil", "Kelly Sikkema", "https://unsplash.com/photos/white-printer-paper-4JxV3Gs42Ks"),
  },
  "ki-tree-spirit": {
    "木": img("tree.jpg", "A lone tree in a misty field", "Tim Foster", "https://unsplash.com/photos/green-trees-on-grassland-kSJMF4AKyO0"),
  },
  "hi-sun-fire": {
    "火": img("fire.jpg", "A crackling campfire at night", "Luke Porter", "https://unsplash.com/photos/burning-firewood-at-night-TRys9NU8GiQ"),
    "日": img("sun.jpg", "The sun shining in a blue sky", "CHUTTERSNAP", "https://unsplash.com/photos/white-and-blue-cloudy-sky-TSgwbumanuE"),
  },
  "kako-kago": {
    "籠": img("basket.jpg", "A basket full of red apples", "Julia Kicova", "https://unsplash.com/photos/a-basket-filled-with-lots-of-red-apples-q5WIzvahWG4"),
  },
};
