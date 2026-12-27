// Cover photos for the /content tree - the hand-picked Unsplash set,
// layered under the kanji-glyph underlay in SeriesHeader/LessonGrid/SeriesList.

import type { StaticImageData } from "next/image";

import jlpt_n5_grammar from "@public/img/jlpt_n5_grammar.jpg";
import jlpt_n4_grammar from "@public/img/jlpt_n4_grammar.jpg";
import jlpt_n3_grammar from "@public/img/jlpt_n3_grammar.jpg";
import jlpt_n2_grammar from "@public/img/jlpt_n2_grammar.jpg";
import jlpt_n3_vocabulary from "@public/img/jlpt_n3_vocabulary.jpg";

import jlpt_universal_01 from "@public/img/jlpt_universal_01.jpg";
import jlpt_universal_02 from "@public/img/jlpt_universal_02.jpg";
import jlpt_universal_03 from "@public/img/jlpt_universal_03.jpg";
import jlpt_universal_04 from "@public/img/jlpt_universal_04.jpg";
import jlpt_universal_05 from "@public/img/jlpt_universal_05.jpg";
import jlpt_universal_06 from "@public/img/jlpt_universal_06.jpg";
import jlpt_universal_07 from "@public/img/jlpt_universal_07.jpg";
import jlpt_universal_08 from "@public/img/jlpt_universal_08.jpg";
import jlpt_universal_09 from "@public/img/jlpt_universal_09.jpg";
import jlpt_universal_10 from "@public/img/jlpt_universal_10.jpg";
import jlpt_universal_11 from "@public/img/jlpt_universal_11.jpg";
import jlpt_universal_12 from "@public/img/jlpt_universal_12.jpg";
import jlpt_universal_13 from "@public/img/jlpt_universal_13.jpg";
import jlpt_universal_14 from "@public/img/jlpt_universal_14.jpg";


/** One photo per series (jlpt_n1_grammar.jpg never existed - see memory). */
export const SERIES_COVER: Record<string, StaticImageData> = {
  "grammar-n5": jlpt_n5_grammar,
  "grammar-n4": jlpt_n4_grammar,
  "grammar-n3": jlpt_n3_grammar,
  "grammar-n2": jlpt_n2_grammar,
  "grammar-n1": jlpt_universal_02,
  "vocabulary-n3": jlpt_n3_vocabulary,
  "essential-verbs": jlpt_universal_01,
  "kanji-essentials": jlpt_universal_07,
};

const LESSON_COVERS = [
  jlpt_universal_01,
  jlpt_universal_02,
  jlpt_universal_03,
  jlpt_universal_04,
  jlpt_universal_05,
  jlpt_universal_06,
  jlpt_universal_07,
  jlpt_universal_08,
  jlpt_universal_09,
  jlpt_universal_10,
  jlpt_universal_11,
  jlpt_universal_12,
  jlpt_universal_13,
  jlpt_universal_14,
];

/** Rotating photo for the n-th lesson card of a series. */
export const lessonCover = (index: number, _seriesId?: string): StaticImageData =>
  LESSON_COVERS[index % LESSON_COVERS.length];
