// 分類索引 / 聲韻調索引 data (build-entries browseData) on the full ODS, against counts read off
// the official index pages (crawl of sutian.moe.edu.tw on 2026-12-11).
import { test } from "node:test";
import assert from "node:assert/strict";
import { browseData, buildEntries, readComparisonLinks, readIndexLabels, readSheets, ODS_PATH } from "../scripts/build-entries.mjs";
import { isDialectSyllable } from "../src/index-extras.js";

const data = browseData(buildEntries(readSheets(ODS_PATH), readComparisonLinks()), readIndexLabels());
const subCategories = data.categories.flatMap(([, subs]) => subs);
const syllable = (reading) => data.syllables.find((row) => row[0] === reading);

test("fullData_categories_matchTheOfficialTree", () => {
  assert.equal(data.categories.length, 23);
  assert.equal(subCategories.length, 103);
  // official /hunlui/1/: 有55筆
  assert.deepEqual(subCategories.find(([moeId]) => moeId === 1).slice(0, 2), [1, "天文"]);
  assert.equal(subCategories.find(([moeId]) => moeId === 1)[2].length, 55);
  // official pages list 24,644 links; MOE ODS refresh of 2026-12-07 filled the last 4 empty 分類
  // (13701 → 46, 13916 → 45 + 46, 13943 → 48)
  assert.equal(subCategories.reduce((sum, [, , ids]) => sum + ids.length, 0), 24644);
});

test("fullData_category_listsMainEntriesBeforeSharedWords", () => {
  // 天文 on the official page: 主詞目 rows (牛郎 1254 …) before 臺華共同詞 rows (木星 23447 …)
  const ids = subCategories.find(([moeId]) => moeId === 1)[2];
  assert.ok(ids.indexOf(1254) < ids.indexOf(23447));
  // trace: toneless first readings gu-nng (牛郎 1254) < guat (月 802) < gueh (月 803)
  assert.deepEqual(ids.slice(0, 3), [1254, 802, 803]);
});

test("fullData_syllables_matchTheOfficialToneIndex", () => {
  // official 所有的第N調 pages, tones 1 2 3 4 5 7 8: 2,237 syllables, 6,358 characters
  const official = data.syllables.filter((row) => !isDialectSyllable(row[2], row[3]));
  assert.equal(official.length, 2237);
  assert.equal(official.reduce((sum, row) => sum + row[4].length, 0), 6358);
  // official /siannuntiau/siann/p/a/: pa → 吧 巴 疤 笆 羓 芭 𢼌; 巴 pa is the word and the surname (附錄)
  assert.deepEqual(syllable("pa").slice(0, 4), ["pa", "p", "a", 1]);
  assert.deepEqual(syllable("pa")[4].map(([hanzi]) => hanzi), ["吧", "巴", "疤", "笆", "羓", "芭", "𢼌"]);
  assert.deepEqual(syllable("pa")[4][1], ["巴", [14654, 21819]]);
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
  assert.deepEqual(syllable("hér"), ["hér", "h", "er", 2, [["火", [1211]]]]);
  assert.deepEqual(syllable("ge̍rh").slice(1, 4), ["g", "erh", 8]);
  // 混合腔 or / ionn: 刀 tor, 上 tsiōnn
  assert.deepEqual(syllable("tor").slice(1, 4), ["t", "or", 1]);
  assert.deepEqual(syllable("tsiōnn").slice(1, 4), ["ts", "ionn", 7]);
  // 第6調 with a MOE 韻母: 哺 5798 / 步 3275 pǒo (鹿港)
  assert.deepEqual(syllable("pǒo"), ["pǒo", "p", "oo", 6, [["哺", [5798]], ["步", [3275]]]]);
  // only syllables with an extra 韻母 or 第6調 come in: 語音差異 readings with a MOE 韻母 and
  // MOE tone add nothing, so every other syllable is an official one (count above)
  const dialect = data.syllables.filter((row) => isDialectSyllable(row[2], row[3]));
  assert.ok(dialect.length > 0);
  assert.equal(data.syllables.length - dialect.length, 2237);
});
