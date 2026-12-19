// 分類索引 / 聲韻調索引 / 疊字索引 data (build-entries browseData) on the full ODS. MOE data refreshes
// daily, so expected contents are counted from the entries or name known members, never pinned totals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { browseData, buildEntries, readComparisonLinks, readIndexLabels, readSheets, ODS_PATH } from "../scripts/build-entries.mjs";
import { normalizeLatin } from "../extension/src/search/normalize.js";
import { isDialectSyllable } from "../src/index-extras.js";
import { PATTERNS, patternOf } from "../src/pattern-index.js";

const entries = buildEntries(readSheets(ODS_PATH), readComparisonLinks());
const data = browseData(entries, readIndexLabels());
const subCategories = data.categories.flatMap(([, subs]) => subs);
const syllable = (reading) => data.syllables.find((row) => row[0] === reading);
const idsOf = (reading, hanzi) => syllable(reading)[4].find(([char]) => char === hanzi)?.[1] ?? [];

test("fullData_categories_matchTheOfficialTree", () => {
  assert.equal(data.categories.length, 23);
  assert.equal(subCategories.length, 103);
  assert.deepEqual(subCategories.find(([moeId]) => moeId === 1).slice(0, 2), [1, "天文"]);
  // every non-附錄 entry is listed under each 分類 it carries; counted from the entries because
  // MOE keeps filling in 分類, so a pinned total fails the daily build on correct data
  for (const [, name, ids] of subCategories) {
    const expected = [...entries.values()].filter((entry) => entry.type !== "附錄" && entry.category?.split(",").includes(name));
    assert.deepEqual([...ids].sort((a, b) => a - b), expected.map((entry) => entry.id).sort((a, b) => a - b), name);
  }
});

test("fullData_category_listsMainEntriesBeforeSharedWords", () => {
  // 天文 on the official page: 主詞目 rows (牛郎 1254 …) before 臺華共同詞 rows (木星 23447 …)
  const ids = subCategories.find(([moeId]) => moeId === 1)[2];
  assert.ok(ids.indexOf(1254) < ids.indexOf(23447));
  // trace: toneless first readings gu-nng (牛郎 1254) < guat (月 802) < gueh (月 803)
  assert.deepEqual(ids.filter((id) => [1254, 802, 803].includes(id)), [1254, 802, 803]);
});

test("fullData_syllables_listEveryOneSyllableHeadwordReading", () => {
  // every one-character entry is listed under each of its one-syllable readings (light-tone --
  // dropped), and nothing else is: 語音差異 readings with a MOE 韻母 and MOE tone add nothing
  const key = (reading) => normalizeLatin(reading).tonedTlNumber;
  const expected = [...entries.values()].filter((entry) => [...entry.hanzi].length === 1)
    .flatMap((entry) => entry.tl.map((reading) => reading.replace(/^--/, ""))
      .filter((reading) => reading && !/[\s-]/.test(reading))
      .map((reading) => `${key(reading)} ${entry.hanzi} ${entry.id}`));
  const listed = data.syllables.filter((row) => !isDialectSyllable(row[2], row[3]))
    .flatMap(([reading, , , , chars]) => chars.flatMap(([hanzi, ids]) => ids.map((id) => `${key(reading)} ${hanzi} ${id}`)));
  assert.ok(listed.length > 0);
  assert.deepEqual(listed.sort(), [...new Set(expected)].sort());
});

test("fullData_syllable_listsCharactersInCodePointOrder", () => {
  assert.deepEqual(syllable("pa").slice(0, 4), ["pa", "p", "a", 1]);
  // official /siannuntiau/siann/p/a/ order: 吧 巴 疤 笆 羓 芭 𢼌
  const official = ["吧", "巴", "疤", "笆", "羓", "芭", "𢼌"];
  assert.deepEqual(syllable("pa")[4].map(([hanzi]) => hanzi).filter((hanzi) => official.includes(hanzi)), official);
  // 巴 pa is the word and the surname (附錄)
  for (const id of [14654, 21819]) assert.ok(idsOf("pa", "巴").includes(id));
});

test("fullData_syllables_splitIntoOfficialInitialAndRhyme", () => {
  // nĝ is the bare rhyme ng (零聲母 ""), sng the initial s + ng, ngá the initial ng + a
  assert.deepEqual(syllable("n̂g").slice(1, 4), ["", "ng", 5]);
  assert.deepEqual(syllable("sng").slice(1, 4), ["s", "ng", 1]);
  assert.deepEqual(syllable("ngá").slice(1, 4), ["ng", "a", 2]);
  // a light-tone reading (--ah) lists without its -- and as tone 4, as on the official page
  assert.ok(syllable("ah")[4].some(([hanzi]) => hanzi === "啊"));
  assert.equal(data.syllables[0][1], "p");
});

test("fullData_dialectSyllables_addTheRhymesAndToneMoeDoesNotIndex", () => {
  // 語音差異 of 火 1211 (four 偏泉腔 list hér; the id counts once), 月 803 gue̍h → ge̍rh
  assert.deepEqual(syllable("hér").slice(0, 4), ["hér", "h", "er", 2]);
  assert.equal(idsOf("hér", "火").filter((id) => id === 1211).length, 1);
  assert.deepEqual(syllable("ge̍rh").slice(1, 4), ["g", "erh", 8]);
  // 混合腔 or / ionn: 刀 tor, 上 tsiōnn
  assert.deepEqual(syllable("tor").slice(1, 4), ["t", "or", 1]);
  assert.deepEqual(syllable("tsiōnn").slice(1, 4), ["ts", "ionn", 7]);
  // 第6調 with a MOE 韻母: 哺 5798 / 步 3275 pǒo (鹿港)
  assert.deepEqual(syllable("pǒo").slice(0, 4), ["pǒo", "p", "oo", 6]);
  assert.ok(idsOf("pǒo", "哺").includes(5798));
  assert.ok(idsOf("pǒo", "步").includes(3275));
});

test("patternOf_namesTheRepetitionShape", () => {
  assert.equal(patternOf("白鑠鑠"), "ABB");
  assert.equal(patternOf("有頭有尾"), "ABAC");
  assert.equal(patternOf("無閒𩑾𩑾"), "ABCC"); // a supplementary-plane character counts as one
  assert.equal(patternOf("白色"), null); // no repeat
  assert.equal(patternOf("A仔A"), null); // not all Han
});

test("fullData_patterns_listEveryHeadwordOfEachShape", () => {
  assert.deepEqual(data.patterns.map(([pattern]) => pattern), PATTERNS);
  // every non-附錄 headword of each shape is listed
  for (const [pattern, ids] of data.patterns) {
    const expected = [...entries.values()].filter((entry) => entry.type !== "附錄" && patternOf(entry.hanzi) === pattern);
    assert.equal(ids.length, expected.length, pattern);
  }
  for (const [pattern, ids] of data.patterns) {
    assert.ok(ids.length > 0, pattern);
    assert.ok(ids.every((id) => patternOf(entries.get(id).hanzi) === pattern && entries.get(id).type !== "附錄"), pattern);
  }
  // 了了 is two entries (liáu-liáu, --liáu-liáu); both list under AA
  const aa = data.patterns.find(([pattern]) => pattern === "AA")[1];
  assert.ok(aa.filter((id) => entries.get(id).hanzi === "了了").length >= 2);
});
