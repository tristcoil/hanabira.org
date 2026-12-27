#!/usr/bin/env node
// Invariant checks for src/data/jlpt/scramble_bank_japanese.json - run after
// any bank edit (npm run validate:scramble-bank). Exits non-zero on failure.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const BANK = path.resolve(here, "../../src/data/jlpt/scramble_bank_japanese.json");

const LEVELS = new Set(["N5", "N4", "N3", "N2", "N1"]);
const SUFFIXES = new Set(["", "。", "！", "？"]);
const MIN_PER_LEVEL = 20;

const bank = JSON.parse(fs.readFileSync(BANK, "utf8"));
const errors = [];
const ids = new Set();
const perLevel = {};

for (const item of bank) {
  const where = item.id || JSON.stringify(item).slice(0, 40);
  if (!item.id || ids.has(item.id)) errors.push(`${where}: missing/duplicate id`);
  ids.add(item.id);
  if (!LEVELS.has(item.level)) errors.push(`${where}: bad level ${item.level}`);
  perLevel[item.level] = (perLevel[item.level] || 0) + 1;
  if (!Array.isArray(item.pieces) || item.pieces.length !== 4)
    errors.push(`${where}: needs exactly 4 pieces`);
  else {
    if (new Set(item.pieces).size !== 4) errors.push(`${where}: duplicate pieces`);
    for (const p of item.pieces) {
      if (typeof p !== "string" || p.length < 2) errors.push(`${where}: piece too short: "${p}"`);
      if (/[。！？「」]/.test(p)) errors.push(`${where}: sentence punctuation inside piece: "${p}"`);
    }
  }
  if (!SUFFIXES.has(item.suffix ?? "")) errors.push(`${where}: odd suffix "${item.suffix}"`);
  if (!item.translation) errors.push(`${where}: missing translation`);
}

for (const [lvl, n] of Object.entries(perLevel)) {
  if (n < MIN_PER_LEVEL) errors.push(`level ${lvl}: only ${n} items (< ${MIN_PER_LEVEL})`);
}

if (errors.length) {
  for (const e of errors) console.error("FAIL", e);
  process.exit(1);
}
console.log(`OK - ${bank.length} items`, perLevel);
