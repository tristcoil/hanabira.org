import assert from "node:assert/strict";
import { test } from "node:test";
import { RANKS } from "@/data/shareCards";
import { MILESTONES, MILESTONE_THRESHOLDS, milestoneFor } from "./milestones";

test("every share-card rank has a threshold, rising", () => {
  assert.equal(MILESTONE_THRESHOLDS.length, RANKS.length);
  assert.equal(MILESTONES.length, 19);
  for (let i = 1; i < MILESTONE_THRESHOLDS.length; i++) {
    assert.ok(MILESTONE_THRESHOLDS[i] > MILESTONE_THRESHOLDS[i - 1]);
  }
  assert.equal(MILESTONES[5].jp, "実践者");
  assert.equal(MILESTONES[5].number, 6);
});

test("the milestone is the highest threshold reached", () => {
  assert.equal(milestoneFor(0).current.en, "Seedling");
  assert.equal(milestoneFor(49).current.en, "Seedling");
  assert.equal(milestoneFor(50).current.en, "Novice");
  // 3,140 flips: 実践者 Practitioner (2,500), 25% of the way to 中級者 (5,000)
  const p = milestoneFor(3140);
  assert.equal(p.current.number, 6);
  assert.equal(p.current.jp, "実践者");
  assert.equal(p.next?.jp, "中級者");
  assert.equal(p.pctToNext, 25);
  assert.equal(p.toNext, 1860);
});

test("progress never shows 100% before the milestone is reached", () => {
  assert.equal(milestoneFor(4999).pctToNext, 99);
  assert.equal(milestoneFor(5000).current.en, "Intermediate");
  assert.equal(milestoneFor(5000).pctToNext, 0);
});

test("the top of the ladder and bad input", () => {
  const top = milestoneFor(2_000_000);
  assert.equal(top.current.en, "Immortal");
  assert.equal(top.next, null);
  assert.equal(top.pctToNext, 100);
  assert.equal(milestoneFor(-5).current.number, 1);
  assert.equal(milestoneFor(Number.NaN).current.number, 1);
});
