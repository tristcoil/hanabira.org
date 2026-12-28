// Default demo trees shown on /word-relations before the first analysis.
import type { VocabNode } from "@/utils/wordRelations";

export const DEFAULT_MAP_JP: VocabNode = {
  "word": "食べる",
  "meaning": "to eat",
  "readings": [
    "たべる"
  ],
  "usage": "A common verb used to express eating.",
  "children": [
    {
      "word": "食べます",
      "meaning": "to eat (polite form)",
      "example": "ご飯を食べます (I eat rice)",
      "readings": [
        "たべます"
      ],
      "usage": "Polite non-past form.",
      "children": [
        {
          "word": "食べません",
          "meaning": "do not eat (polite negative form)",
          "example": "野菜を食べません (I do not eat vegetables)",
          "readings": [
            "たべません"
          ],
          "usage": "Polite present negative form.",
          "children": []
        },
        {
          "word": "食べました",
          "meaning": "ate (polite past form)",
          "example": "ケーキを食べました (I ate cake)",
          "readings": [
            "たべました"
          ],
          "usage": "Polite past form.",
          "children": [
            {
              "word": "食べませんでした",
              "meaning": "did not eat (polite past negative form)",
              "example": "お寿司を食べませんでした (I did not eat sushi)",
              "readings": [
                "たべませんでした"
              ],
              "usage": "Polite past negative form."
            }
          ]
        }
      ]
    },
    {
      "word": "食べること",
      "meaning": "the act of eating",
      "example": "食べることが好きです (I like eating)",
      "readings": [
        "たべること"
      ],
      "usage": "Used to nominalize the verb.",
      "children": []
    },
    {
      "word": "食べたい",
      "meaning": "want to eat",
      "example": "ケーキを食べたい (I want to eat cake)",
      "readings": [
        "たべたい"
      ],
      "usage": "Used to express desire to eat.",
      "children": [
        {
          "word": "食べたくない",
          "meaning": "do not want to eat",
          "example": "辛いものを食べたくない (I do not want to eat spicy food)",
          "readings": [
            "たべたくない"
          ],
          "usage": "Negative form of 食べたい."
        },
        {
          "word": "食べたかった",
          "meaning": "wanted to eat",
          "example": "寿司を食べたかった (I wanted to eat sushi)",
          "readings": [
            "たべたかった"
          ],
          "usage": "Past form of 食べたい.",
          "children": [
            {
              "word": "食べたくなかった",
              "meaning": "did not want to eat",
              "example": "辛いものを食べたくなかった (I did not want to eat spicy food)",
              "readings": [
                "たべたくなかった"
              ],
              "usage": "Negative past form of 食べたい."
            }
          ]
        }
      ]
    },
    {
      "word": "食べられる",
      "meaning": "can eat, to be eaten",
      "example": "刺身が食べられる (I can eat sashimi)",
      "readings": [
        "たべられる"
      ],
      "usage": "Potential and passive form.",
      "children": [
        {
          "word": "食べられない",
          "meaning": "cannot eat",
          "example": "刺身が食べられない (I cannot eat sashimi)",
          "readings": [
            "たべられない"
          ],
          "usage": "Negative potential form."
        },
        {
          "word": "食べられた",
          "meaning": "could eat, was eaten",
          "example": "ご飯が全部食べられた (The rice was all eaten)",
          "readings": [
            "たべられた"
          ],
          "usage": "Past potential/passive form.",
          "children": [
            {
              "word": "食べられなかった",
              "meaning": "could not eat, was not eaten",
              "example": "お寿司が食べられなかった (The sushi was not eaten)",
              "readings": [
                "たべられなかった"
              ],
              "usage": "Negative past potential/passive form."
            }
          ]
        }
      ]
    },
    {
      "word": "食べよう",
      "meaning": "let's eat, will eat",
      "example": "一緒に昼ご飯を食べよう (Let's eat lunch together)",
      "readings": [
        "たべよう"
      ],
      "usage": "Volitional form, used to express intention or suggestion.",
      "children": []
    },
    {
      "word": "食べさせる",
      "meaning": "to make/let someone eat",
      "example": "子供に野菜を食べさせる (Make the child eat vegetables)",
      "readings": [
        "たべさせる"
      ],
      "usage": "Causative form.",
      "children": [
        {
          "word": "食べさせられる",
          "meaning": "to be made to eat",
          "example": "子供が野菜を食べさせられる (The child is made to eat vegetables)",
          "readings": [
            "たべさせられる"
          ],
          "usage": "Causative passive form."
        }
      ]
    },
    {
      "word": "食べて",
      "meaning": "eat (te-form)",
      "example": "早く食べてください (Please eat quickly)",
      "readings": [
        "たべて"
      ],
      "usage": "Te-form, used for requests, connections, or commands.",
      "children": [
        {
          "word": "食べている",
          "meaning": "eating",
          "example": "今、昼ご飯を食べている (I am eating lunch now)",
          "readings": [
            "たべている"
          ],
          "usage": "Continuous form.",
          "children": [
            {
              "word": "食べていない",
              "meaning": "not eating",
              "example": "昼ご飯を食べていない (I am not eating lunch)",
              "readings": [
                "たべていない"
              ],
              "usage": "Negative continuous form."
            }
          ]
        }
      ]
    }
  ]
} as VocabNode;
