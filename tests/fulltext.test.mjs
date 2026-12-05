// 華語全文 search: definitions rows from entries, matching, and the engine's ranking by entry id.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildEntries, definitionRows } from "../scripts/build-entries.mjs";
import { MATCH, createFullTextSearch } from "../src/fulltext-search.js";
import { TIER, createEngine } from "../extension/src/search/engine.js";

test("definitionRows_publishedEntries_joinSensesAnd華語詞目Words", () => {
  const header = ["header"];
  const entries = buildEntries({
    詞目: [header,
      ["1", "主詞目", "一", "tsi̍t", ""],
      ["2", "主詞目", "二", "jī", ""],
      ["3", "主詞目", "阿母", "a-bú", ""],
      ["4", "主詞目", "囝", "kiánn", ""],
      ["50", "近反義詞不單列詞目者", "刀仔", "to-á", ""],
    ],
    義項: [header, ["1", "100", "數詞", "數目。"], ["1", "101", "形容詞", "全部、整個。"], ["50", "999", "名詞", "刀子。"]],
    語音差異: [["詞目id", "漢字", "鹿港偏泉腔"]],
    詞彙比較: [header,
      ["900", "母親（面稱）", "鹿港偏泉腔", "阿母", "a-bú"],
      ["901", "么兒、么子", "鹿港偏泉腔", "屘囝", "ban-kiánn"],
    ],
  }, { 3: [900], 4: [901] });
  // 二 has neither a 解說 nor a 詞彙比較 table: left out; 刀仔 is never published; a table alone counts,
  // its 華語詞目 as plain words (note dropped, 、 list split)
  assert.deepEqual(definitionRows(entries), [
    [1, "數目。\n全部、整個。", ""],
    [3, "", "母親"],
    [4, "", "么兒\n么子"],
  ]);
});

test("fullTextSearch_華語詞目_then解說Clause_then解說Or例句華語", () => {
  const search = createFullTextSearch(
    [[10, "燒火煮食。", "煮飯"], [20, "鍋子底部燒焦的飯。", ""], [30, "", "台灣"], [50, "煮飯、烹飪。", ""]],
    [[40, "伊咧煮飯。", "I leh tsú-pn̄g.", "他在煮飯。"], [20, "x", "x", "x"]],
  );
  // 煮飯: 10's 華語詞目; 50's 解說 clause 「煮飯」; 40's 例句 華語 holds it
  assert.deepEqual([...search.search("煮飯")], [[10, MATCH.WORD], [50, MATCH.CLAUSE], [40, MATCH.CONTAINS]]);
  // 飯: no 華語詞目 or whole clause is 飯; 20's 解說, 40's 例句 and 50's 解說 hold it
  assert.deepEqual([...search.search("飯")], [[20, MATCH.CONTAINS], [50, MATCH.CONTAINS], [40, MATCH.CONTAINS]]);
  // 臺/台 folded on both sides
  assert.deepEqual([...search.search("臺灣")], [[30, MATCH.WORD]]);
  // a word-list sentence only: 「燒火煮食」 has no 、 list, prose with ， is no list
  const prose = createFullTextSearch([[60, "人、事、物的主要部分。", ""], [80, "通常用於祭祖、掃墓。", ""], [70, "媽媽、母親。", "母親"]], []);
  // 「物的主要部分」, 「通常用於祭祖」: prose, not short words
  assert.deepEqual([...prose.search("人")], [[60, MATCH.CONTAINS]]);
  assert.deepEqual([...prose.search("掃墓")], [[80, MATCH.CONTAINS]]);
  // an entry hit as a 華語詞目 and in its word list keeps the better match
  assert.deepEqual([...prose.search("母親")], [[70, MATCH.WORD]]);
  assert.deepEqual([...prose.search("媽媽")], [[70, MATCH.CLAUSE]]);
  assert.deepEqual([...search.search("  ")], []);
  assert.deepEqual([...search.search("煮.")], []);
});

test("engineEntryResults_rankByTier_skipUnknownIds", () => {
  const engine = createEngine(JSON.parse(readFileSync(new URL("../extension/data/kautian.min.json", import.meta.url), "utf8")));
  const results = engine.entryResults(new Map([[2379, TIER.SUBSTR], [99999999, TIER.EXACT], [477, TIER.EXACT]]));
  // trace: 477 下跤 (exact) before 2379 好勢 (substring); the unknown id is skipped
  assert.deepEqual(results.map((res) => [res.id, res.hanzi, res.tier]), [[477, "下跤", TIER.EXACT], [2379, "好勢", TIER.SUBSTR]]);
});
