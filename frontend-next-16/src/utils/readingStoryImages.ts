// Shared hero-image mapping for Japanese reading stories. Imported by both the
// story listing (ReadingCards) and the story page (JapaneseStoryClient) so the
// two never drift out of sync.

export const storyImages: Record<string, string> = {
  // N5
  "jlpt_n5_reading_01": "/img/best_pictures/jlpt_universal_01.jpg",
  "jlpt_n5_reading_02": "/img/best_pictures/jlpt_universal_02.jpg",
  "jlpt_n5_reading_03": "/img/best_pictures/jlpt_universal_07.jpg",
  "jlpt_n5_reading_04": "/img/best_pictures/jlpt_universal_08.jpg",
  "jlpt_n5_reading_05": "/img/best_pictures/jlpt_universal_09.jpg",
  "jlpt_n5_reading_06": "/img/best_pictures/jlpt_universal_10.jpg",
  "jlpt_n5_reading_07": "/img/best_pictures/jlpt_universal_11.jpg",
  "jlpt_n5_reading_08": "/img/best_pictures/jlpt_universal_12.jpg",
  // N4
  "jlpt_n4_reading_01": "/img/best_pictures/jlpt_universal_03.jpg",
  "jlpt_n4_reading_02": "/img/best_pictures/jlpt_universal_04.jpg",
  "jlpt_n4_reading_03": "/img/best_pictures/jlpt_universal_13.jpg",
  "jlpt_n4_reading_04": "/img/best_pictures/jlpt_universal_14.jpg",
  "jlpt_n4_reading_05": "/img/best_pictures/clay-banks-u27Rrbs9Dwc-unsplash.jpg",
  "jlpt_n4_reading_06": "/img/best_pictures/denise-metz-TZzs-tSPK2c-unsplash.jpg",
  "jlpt_n4_reading_07": "/img/best_pictures/jj-ying-9Qwbfa_RM94-unsplash.jpg",
  "jlpt_n4_reading_08": "/img/best_pictures/juliana-barquero-GptJ5L7niVk-unsplash.jpg",
  // N3
  "jlpt_n3_reading_01": "/img/best_pictures/jlpt_universal_05.jpg",
  "jlpt_n3_reading_02": "/img/best_pictures/jlpt_universal_06.jpg",
  "jlpt_n3_reading_03": "/img/best_pictures/louis-zhang-ASv7FfA6qcw-unsplash.jpg",
  "jlpt_n3_reading_04": "/img/best_pictures/redd-f-gXZ_hbfpMjo-unsplash.jpg",
  "jlpt_n3_reading_05": "/img/best_pictures/guus-baggermans-oWsy_TQAScI-unsplash.jpg",
  "jlpt_n3_reading_06": "/img/best_pictures/june-wong-ymDkStTS3do-unsplash.jpg",
  "jlpt_n3_reading_07": "/img/best_pictures/gio-almonte-Qnf_JasnPoM-unsplash.jpg",
  "jlpt_n3_reading_08": "/img/best_pictures/nicki-eliza-schinow-BjJP2TN8WoI-unsplash.jpg",
  // N2
  "jlpt_n2_reading_01": "/img/best_pictures/jezael-melgoza-CudNrzbsyZw-unsplash.jpg",
  "jlpt_n2_reading_02": "/img/best_pictures/susann-schuster-YFUTzI9lY5Q-unsplash.jpg",
  "jlpt_n2_reading_03": "/img/best_pictures/tianshu-liu-aqZ3UAjs_M4-unsplash.jpg",
  "jlpt_n2_reading_04": "/img/best_pictures/christian-joudrey-9bdt03k4ujw-unsplash.jpg",
  "jlpt_n2_reading_05": "/img/best_pictures/hu-chen-A7asc8TrnY4-unsplash.jpg",
  "jlpt_n2_reading_06": "/img/best_pictures/tianshu-liu-khQY5Eu-aa0-unsplash.jpg",
  "jlpt_n2_reading_07": "/img/best_pictures/shoichiro-kono-UjMtt61cwvc-unsplash.jpg",
  "jlpt_n2_reading_08": "/img/best_pictures/tianshu-liu-SBK40fdKbAg-unsplash.jpg",
  "jlpt_n2_reading_09": "/img/best_pictures/juniperphoton-E0bj4Q53_Dw-unsplash.jpg",
  "jlpt_n2_reading_10": "/img/best_pictures/daniel-tseng-W9kq9suABY4-unsplash.jpg",
  // Misc
  "reading_0": "/img/best_pictures/zhaoli-jin-e4I2ktXz5cA-unsplash.jpg",
  "reading_1": "/img/best_pictures/andre-benz-MsMISAIe8Qw-unsplash.jpg",
};

export const defaultImage =
  "/img/best_pictures/jezael-melgoza-alY6_OpdwRQ-unsplash.jpg";

export const getStoryImage = (key: string): string =>
  storyImages[key] || defaultImage;
