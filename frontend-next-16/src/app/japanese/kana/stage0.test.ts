// npx tsx --test src/app/japanese/kana/stage0.test.ts
import assert from "node:assert/strict";
import test from "node:test";
import { STAGE0_KANA, pathKana } from "./stage0";
import { basicRows, compoundRows, dakutenRows } from "@/data/kana";
import { CURRICULUM } from "@/content/curriculum/registry";

test("every kana a Stage 0 unit teaches is a tile on the chart", () => {
  const chart = new Set<string>();
  for (const row of [...basicRows, ...dakutenRows, ...compoundRows]) {
    for (const cell of row.cells) if (cell) chart.add(cell.h).add(cell.k);
  }
  const taught = Object.values(STAGE0_KANA).flat();
  assert.ok(taught.length > 0);
  for (const ch of taught) assert.ok(chart.has(ch), ch);
});

test("the unit ids are the Japanese path's Stage 0 unit ids", () => {
  const ids = CURRICULUM.ja[0].units.map((u) => u.id);
  for (const id of Object.keys(STAGE0_KANA)) assert.ok(ids.includes(id), id);
});

test("kana known come from completed units only", () => {
  assert.equal(pathKana({}).size, 0);
  const first = pathKana({ "0.1": "x" });
  assert.equal(first.size, 15);
  assert.ok(first.has("あ") && first.has("そ") && !first.has("た"));
  const kata = pathKana({ "0.6": "x" });
  assert.ok(kata.has("ア") && !kata.has("あ"));
  assert.equal(pathKana({ "1.1": "x" }).size, 0);
});

test("the mixed review covers every kana before it", () => {
  const all = pathKana({ "0.10": "x" });
  assert.ok(all.has("あ") && all.has("ぴょ") && all.has("ア") && all.has("ピョ"));
  const units = Object.fromEntries(Object.keys(STAGE0_KANA).filter((id) => id !== "0.10").map((id) => [id, "x"]));
  assert.deepEqual([...all].sort(), [...pathKana(units)].sort());
});
