// Entry-page data build: fixture-level joins + full-data coverage against the search index.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildEntries, readSheets, serializeShard, shardEntries, ODS_PATH, ROOT, SEARCH_INDEX_PATH,
} from "../scripts/build-entries.mjs";
import { audioPath, bucketOf } from "../src/data-paths.js";
import { FLAG } from "../extension/src/search/engine.js";
import { parseComparisons } from "../scripts/fetch-comparisons.mjs";

const header = ["header"];
const fixture = {
  詞目: [header,
    ["1", "主詞目", "一【替】", "tsi̍t", "數詞、量詞"],
    ["49", "主詞目", "八", "【白】peh/pueh", ""],
    ["50", "近反義詞不單列詞目者", "刀仔", "to-á", ""],
    ["60", "臺華共同詞", "電腦", "tiān-náu", ""],
  ],
  義項: [header, ["1", "100", "數詞", "數目。"], ["1", "101", "形容詞", "全部的。"], ["49", "200", "數詞", "數字。"]],
  例句: [header,
    ["1", "100", "2", "一隻貓", "tsi̍t tsiah niau", "一隻貓"],
    ["1", "100", "1", "一蕊花", "tsi̍t luí hue", "一朵花"],
    ["50", "999", "1", "x", "x", "x"],
  ],
  又唸作: [header, ["49", "八", "pat/pueh"]],
  異用字: [header, ["1", "一", "蜀"], ["1", "一", "蜀"]],
  義項tuì義項近義: [header, ["101", "一", "全部的。", "200", "八", "數字。"]],
  義項tuì詞目反義: [header, ["100", "一", "數目。", "50", "刀仔"]],
  詞目tuì詞目近義: [header, ["1", "一", "49", "八"], ["1", "一", "49", "八"]],
};

// MOE's zip holds a file for every 羅馬字音檔檔名 cell; a much smaller dist/audio means a broken or
// partial release, which must not deploy with most play buttons gone
test("fullData_audio_coversTheOdsRecordings", { skip: !existsSync(join(ROOT, "dist/audio")) && "run `npm run build:audio` first" }, () => {
  const recorded = readSheets(ODS_PATH)["詞目"].slice(1).filter((r) => (r[5] || "").trim() === `${r[0]}(1)`);
  const missing = recorded.filter((r) => !existsSync(join(ROOT, "dist", audioPath(Number(r[0])))));
  assert.ok(missing.length <= recorded.length * 0.01, `dist/audio lacks ${missing.length} of ${recorded.length} recordings, first ${missing[0]?.[0]}`);
});

test("buildEntries_publishedTypesOnly_skipsUnlistedSynonymEntries", () => {
  const entries = buildEntries(fixture);
  assert.deepEqual([...entries.keys()], [1, 49, 60]);
});

test("buildEntries_markedHeadword_splitsMarksFromTextAndReadings", () => {
  const entries = buildEntries(fixture);
  assert.equal(entries.get(1).hanzi, "一");
  assert.equal(entries.get(1).isSubstitute, true);
  assert.equal(entries.get(49).readingMark, "白");
  assert.deepEqual(entries.get(49).tl, ["peh", "pueh"]);
  // trace: taigi-converter tl→poj: pueh → poeh
  assert.deepEqual(entries.get(49).poj, ["peh", "poeh"]);
  // trace: taigi-converter tl→zhuyin: peh → ㄅㆤㆷ, pueh → ㄅㄨㆤㆷ
  assert.deepEqual(entries.get(49).tps, ["ㄅㆤㆷ", "ㄅㄨㆤㆷ"]);
  assert.deepEqual(entries.get(49).altReadings, [["又唸作", ["pat", "pueh"]]]);
});

test("buildEntries_examples_joinBySenseInListedOrder", () => {
  const [first] = buildEntries(fixture).get(1).senses;
  // trace: taigi-converter tl→poj / tl→zhuyin (tidyTps) of each 例句 reading
  assert.deepEqual(first.examples, [
    ["一蕊花", "tsi̍t luí hue", "一朵花", "chi̍t lúi hoe", "ㄐㄧㆵ̇ ㄌㄨㄧˋ ㄏㄨㆤ"],
    ["一隻貓", "tsi̍t tsiah niau", "一隻貓", "chi̍t chiah niau", "ㄐㄧㆵ̇ ㄐㄧㄚㆷ ㄋㄧㄠ"],
  ]);
});

test("buildEntries_relations_linkPublishedTargetsOnlyAndDeduplicate", () => {
  const entry = buildEntries(fixture).get(1);
  // linked targets use the target's label, marks included (official: 頭 白 thâu)
  assert.deepEqual(entry.senses[1].synonyms, [[49, "八 【白】peh/pueh", "peh/poeh", "ㄅㆤㆷ/ㄅㄨㆤㆷ"]]);
  assert.deepEqual(entry.senses[0].antonyms, [[null, "刀仔 to-á", "", "ㄉㄛ ㄚˋ"]]);
  assert.deepEqual(entry.synonyms, [[49, "八 【白】peh/pueh", "peh/poeh", "ㄅㆤㆷ/ㄅㄨㆤㆷ"]]);
  assert.deepEqual(entry.variants, ["蜀"]);
});

test("buildEntries_unlinkedRelation_readingFromUnlistedRowWhenPresent", () => {
  // trace: 1065 木麻黃 → 17951 木麻 (no 羅馬字) stays hanzi-only; 50 刀仔 carries to-á
  const entry = buildEntries({
    ...fixture,
    詞目: [...fixture.詞目, ["17951", "近反義詞不單列詞目者", "木麻", ""]],
    詞目tuì詞目反義: [header, ["1", "一", "17951", "木麻"], ["1", "一", "50", "刀仔"]],
  }).get(1);
  assert.deepEqual(entry.antonyms, [[null, "木麻"], [null, "刀仔 to-á", "", "ㄉㄛ ㄚˋ"]]);
});

test("buildEntries_sameHanzi_linkedAsSeeAlsoWithSourceMarks", () => {
  const entries = buildEntries({
    ...fixture,
    詞目: [header,
      ["45", "主詞目", "人", "jîn/lîn", ""],
      ["46", "主詞目", "人【替】", "lâng", ""],
      ["21807", "附錄", "人", "Jîn/Lîn", ""],
      ["42", "主詞目", "九", "【文】kiú", ""],
    ],
  });
  // trace: official 人 jîn page lists 又見音 「人 替 lâng」「人 Jîn/Lîn」
  assert.deepEqual(entries.get(45).seeAlso, [[46, "人【替】 lâng"], [21807, "人 Jîn/Lîn"]]);
  assert.deepEqual(entries.get(46).seeAlso, [[45, "人 jîn/lîn"], [21807, "人 Jîn/Lîn"]]);
  assert.deepEqual(entries.get(42).seeAlso, []);
});

test("buildEntries_dialectSheet_readingsPerAccentInColumnOrder", () => {
  const entries = buildEntries({
    ...fixture,
    語音差異: [["詞目id", "漢字", "鹿港偏泉腔", "宜蘭偏漳腔", "臺中偏漳腔"],
      ["49", "八", "pueh", "moo,mn̂g", ""], ["50", "刀仔", "to", "to", "to"]],
  });
  // trace: official 毛 page splits "moo,mn̂g" into two rows; 頭 omits its empty 臺中偏漳腔;
  // converter: pueh→poeh ㄅㄨㆤㆷ, moo→mo͘ ㄇㆦ, mn̂g→mn̂g (same as tl, so "") ㄇㆭˊ
  assert.deepEqual(entries.get(49).dialectReadings, [
    ["鹿港偏泉腔", [["pueh", "poeh", "ㄅㄨㆤㆷ"]]],
    ["宜蘭偏漳腔", [["moo", "mo͘", "ㄇㆦ"], ["mn̂g", "", "ㄇㆭˊ"]]],
  ]);
  assert.deepEqual(entries.get(1).dialectReadings, []);
});

test("buildEntries_comparisonLinks_attachTablesWithRowsInAccentOrder", () => {
  const entries = buildEntries({
    ...fixture,
    語音差異: [["詞目id", "漢字", "鹿港偏泉腔", "臺北偏泉腔", "臺中偏漳腔"]],
    詞彙比較: [header,
      ["16", "一百零一", "臺中偏漳腔", "一百空一", "tsi̍t-pah khòng it"],
      ["16", "一百零一", "鹿港偏泉腔", "一百空一", "tsi̍t-pah khòng tsi̍t"],
      ["118", "工具", "臺北偏泉腔", "家私", "ke-si"],
      ["118", "工具", "臺北偏泉腔", "家私頭仔", "ke-si-thâu-á"],
    ],
  }, { 1: [118, 16], 50: [16] });
  // trace: official 一百空一 page lists 鹿港 before 臺中 though the sheet has 臺中 first;
  // converter: ke-si / ke-si-thâu-á POJ same as tl (""), tsi̍t → chi̍t
  assert.deepEqual(entries.get(1).comparisons, [
    { mandarin: "工具", rows: [
      ["臺北偏泉腔", "家私", "ke-si", "", "ㄍㆤ ㄒㄧ"],
      ["臺北偏泉腔", "家私頭仔", "ke-si-thâu-á", "", "ㄍㆤ ㄒㄧ ㄊㄠˊ ㄚˋ"],
    ] },
    { mandarin: "一百零一", rows: [
      ["鹿港偏泉腔", "一百空一", "tsi̍t-pah khòng tsi̍t", "chi̍t-pah khòng chi̍t", "ㄐㄧㆵ̇ ㄅㄚㆷ ㄎㆲ˪ ㄐㄧㆵ̇"],
      ["臺中偏漳腔", "一百空一", "tsi̍t-pah khòng it", "chi̍t-pah khòng it", "ㄐㄧㆵ̇ ㄅㄚㆷ ㄎㆲ˪ ㄧㆵ"],
    ] },
  ]);
  assert.deepEqual(entries.get(49).comparisons, []);
  assert.throws(() => buildEntries(fixture, { 1: [999] }), /missing 華語詞目id 999/);
});

test("serializeShard_emptyFields_omittedButTupleNullsKept", () => {
  const json = serializeShard(Object.fromEntries(buildEntries(fixture)));
  const shard = JSON.parse(json);
  // poj omitted: identical to tl; trace: tl→zhuyin tiān-náu → "ㄉㄧㄢ˫ ㄋㄠˋ"
  assert.deepEqual(shard[60], { id: 60, type: "臺華共同詞", hanzi: "電腦", tl: ["tiān-náu"], tps: ["ㄉㄧㄢ˫ ㄋㄠˋ"] });
  assert.deepEqual(shard[1].senses[0].antonyms, [[null, "刀仔 to-á", "", "ㄉㄛ ㄚˋ"]]);
});

test("bucketOf_idsShareShardPer500", () => {
  assert.equal(bucketOf(1), 0);
  assert.equal(bucketOf(499), 0);
  assert.equal(bucketOf(500), 1);
  const buckets = shardEntries(buildEntries(fixture));
  assert.deepEqual(Object.keys(buckets.get(0)), ["1", "49", "60"]);
});

test("fullData_everySearchIndexId_hasAnEntryPage", { skip: !existsSync(SEARCH_INDEX_PATH) && "run `npm run build:index` first" }, () => {
  const entries = buildEntries(readSheets(ODS_PATH));
  const index = JSON.parse(readFileSync(SEARCH_INDEX_PATH, "utf8"));
  const missing = [...new Set(index.id)].filter((id) => !entries.has(id));
  assert.deepEqual(missing, []);
});

// entries sharing a form (恩 【白】in/un + 【文】un, five 附錄 東區) each need their own row
test("fullData_everyEntryPage_hasAnOwnSearchIndexRow", { skip: !existsSync(SEARCH_INDEX_PATH) && "run `npm run build:index` first" }, () => {
  const entries = buildEntries(readSheets(ODS_PATH));
  const index = JSON.parse(readFileSync(SEARCH_INDEX_PATH, "utf8"));
  const indexed = new Set(index.id.filter((_, i) => !(index.flags[i] & FLAG.ALIAS)));
  assert.deepEqual([...entries.keys()].filter((id) => !indexed.has(id)), []);
});

test("parseComparisons_entities_decodedOnce", () => {
  // trace: "&amp;lt;" → &lt; and &gt; untouched first, then &amp; → "&lt;" (not "<")
  const html = '<section id="詞彙比較"><table><caption>華語詞目：A&amp;lt;B</caption>' +
    '<tr><th rowspan="1">鹿港偏泉腔</th><td>&#20154;</td><td>lâng</td></tr></table></section>';
  assert.deepEqual(parseComparisons(html), [{ mandarin: "A&lt;B", rows: [["鹿港偏泉腔", "人", "lâng"]] }]);
});
