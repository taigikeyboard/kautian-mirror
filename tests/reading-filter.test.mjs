// Dropdown filter links, against the real search index
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEngine } from "../extension/src/search/engine.js";
import { filterChoices } from "../src/reading-filter.js";

const engine = createEngine(JSON.parse(readFileSync(new URL("../extension/data/kautian.min.json", import.meta.url), "utf8")));
const choicesFor = (query) => filterChoices(query, engine);
const labels = (choices) => choices.options.map((option) => option.label);
// 全部 alone: nothing to filter by, the text itself current
const assertOnlyAll = (query) => assert.deepEqual(choicesFor(query), { options: [{ label: "全部", query: query.trim() }], current: query.trim() }, query);

test("a character lists every headword reading, each a 字=音 query; 全部 current", () => {
  const choices = choicesFor("行");
  assert.equal(choices.options[0].query, "行");
  assert.deepEqual(labels(choices).slice(1).sort(), ["hâng", "hîng", "hīng", "kiânn", "lîng"]);
  assert.ok(choices.options.some((option) => option.query === "行=hîng"));
  assert.equal(choices.current, "行");
});

test("readings: a second reading of one entry counts (做 tsò / tsuè, 人 lîn)", () => {
  // trace: entry 6913 has forms 做 tsò + 做 tsuè; query() keeps one row per entry, readingsOf both
  assert.deepEqual(labels(choicesFor("做")).slice(1).sort(), ["tsuè", "tsò"]);
  assert.ok(labels(choicesFor("人")).includes("lîn"));
});

test("readings: 語音差異 / 詞彙比較 aliases and 異用字 spellings stay out", () => {
  // trace: 去 khìr / khù are 語音差異 aliases of 1395; 到 kàu reaches 甲 as a 異用字 spelling;
  // 老 lǎu is a 詞彙比較 word of another entry
  assertOnlyAll("去"); // khì alone
  assert.ok(!labels(choicesFor("甲")).includes("kàu"));
  assert.ok(!labels(choicesFor("老")).includes("lǎu"));
});

test("a typed 字=音 pair marks its reading; toneless or partial marks none", () => {
  for (const query of ["行=hîng", " 行＝hîng ", "行=hing5"]) assert.equal(choicesFor(query).current, "行=hîng", query);
  for (const query of ["行=hing", "行=hî"]) assert.equal(choicesFor(query).current, null, query);
});

test("a syllable lists the characters read so, most used first, at most 8", () => {
  // toneless: any tone. The corpus is recounted upstream, so only characters far apart are pinned
  // trace (corpus counts): 行 kiânn 25796 > 驚 kiann 9866 > 件 kiānn 1391 > 健 kiānn 32
  const choices = choicesFor("kiann");
  const chars = labels(choices);
  assert.deepEqual(chars.slice(0, 2), ["全部", "行"]);
  assert.ok(chars.includes("囝"));
  assert.deepEqual(chars.filter((char) => ["驚", "件", "健"].includes(char)), ["驚", "件", "健"]);
  assert.ok(choices.options.some((option) => option.query === "驚=kiann"));
  assert.equal(choices.current, "kiann");
  assert.deepEqual(labels(choicesFor("kiânn")), ["全部", "行", "檠"]); // toned: kiânn only
  assert.deepEqual(labels(choicesFor("kiann5")), ["全部", "行", "檠"]);
  assert.equal(choicesFor("si").options.length, 9); // 27 characters, capped
});

test("words, multi-syllable romanization, multi-pair queries and single matches show 全部 alone", () => {
  for (const query of ["行為", "kiânn-lōo", "kiann lōo", "行=hîng為=uî", "台", "臺=tâi", "ㄎㄧㄚ", " 行為 "]) assertOnlyAll(query);
});

test("syllables: POJ, ⁿ, capitals and NFD find the same characters; 臺 / 台 count once", () => {
  for (const reading of ["kiâⁿ", "Kiânn", "kiânn".normalize("NFD")]) assert.deepEqual(labels(choicesFor(reading)), ["全部", "行", "檠"], reading);
  assert.ok(labels(choicesFor("chia̍h")).includes("食"));
  const tai = labels(choicesFor("tâi"));
  assert.equal(tai.filter((label) => label === "臺" || label === "台").length, 1);
  assertOnlyAll("kiánn"); // 囝 alone
  assertOnlyAll("tk"); // abbreviation, not a syllable
});

test("every 漢字 link finds its character: 驚=kiann lists 驚 first", () => {
  for (const { label, query } of choicesFor("kiann").options.slice(1)) {
    assert.equal(engine.query(query).results[0]?.hanzi, label, query);
  }
});
