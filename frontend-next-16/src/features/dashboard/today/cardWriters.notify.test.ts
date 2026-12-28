import assert from "node:assert/strict";
import { test } from "node:test";
import { addMediaWordsToReviews, type CardWriterDeps } from "./cardWriters";

const base = (notify: () => void, post: CardWriterDeps["post"]): CardWriterDeps => ({
  post,
  lookupJapanese: async () => ({ ok: true, status: 200, data: { hiragana: "けっきょく", englishTranslations: ["after all"] }, notFound: false, failed: false }),
  notify,
});

test("a write that saved a card tells the knowledge caches once", async () => {
  let calls = 0;
  await addMediaWordsToReviews("ja", [{ word: "結局", encounters: 3 }, { word: "雰囲気", encounters: 2 }], base(() => calls++, async () => ({})));
  assert.equal(calls, 1);
});

test("nothing saved, nothing to tell", async () => {
  let calls = 0;
  await addMediaWordsToReviews("ja", [{ word: "結局", encounters: 3 }], base(() => calls++, async () => {
    throw new Error("down");
  }));
  assert.equal(calls, 0);
});
