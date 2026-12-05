// 讀音 choices on the results page, against the real search index
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEngine } from "../extension/src/search/engine.js";
import { readingChoices } from "../src/reading-filter.js";

const engine = createEngine(JSON.parse(readFileSync(new URL("../extension/data/kautian.min.json", import.meta.url), "utf8")));
const choicesFor = (query) => readingChoices(query, engine.readingsOf);

test("readingChoices: one character lists every headword reading, 全部 current", () => {
  const choices = choicesFor("行");
  assert.equal(choices.char, "行");
  assert.deepEqual([...choices.readings].sort(), ["hâng", "hîng", "hīng", "kiânn", "lîng"]);
  assert.deepEqual([choices.isPair, choices.active], [false, null]);
});

test("readingChoices: a second reading of one entry counts (做 tsò / tsuè, 人 lîn)", () => {
  // trace: entry 6913 has forms 做 tsò + 做 tsuè; query() keeps one row per entry, readingsOf both
  assert.deepEqual([...choicesFor("做").readings].sort(), ["tsuè", "tsò"]);
  assert.ok(choicesFor("人").readings.includes("lîn"));
});

test("readingChoices: 語音差異 / 詞彙比較 aliases and 異用字 spellings stay out", () => {
  // trace: 去 khìr / khù are 語音差異 aliases of 1395; 到 kàu reaches 甲 as a 異用字 spelling;
  // 老 lǎu is a 詞彙比較 word of another entry
  assert.equal(choicesFor("去"), null); // khì alone
  assert.ok(!choicesFor("甲").readings.includes("kàu"));
  assert.ok(!(choicesFor("老")?.readings ?? []).includes("lǎu"));
});

test("readingChoices: a 字=音 query marks its chip; toneless or partial marks none, 全部 neither", () => {
  for (const query of ["行=hîng", " 行＝hîng ", "行=hing5"]) {
    assert.deepEqual([choicesFor(query).isPair, choicesFor(query).active], [true, "hîng"], query);
  }
  for (const query of ["行=hing", "行=hî"]) {
    assert.deepEqual([choicesFor(query).isPair, choicesFor(query).active], [true, null], query);
  }
});

test("readingChoices: words, romanization, multi-pair queries and one-reading characters show none", () => {
  for (const query of ["行為", "hîng", "行=hîng為=uî", "", "台", "臺=tâi"]) assert.equal(choicesFor(query), null, query);
});
