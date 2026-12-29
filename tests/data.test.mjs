// Completeness of whatever data was just built (`npm run test:data`). The daily deploy runs only this
// file on fresh upstream data, so nothing here may depend on a word's exact content, count or rank:
// those expectations belong in the other tests, which CI runs on the committed snapshot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildEntries, readSheets, ODS_PATH, ROOT, SEARCH_INDEX_PATH } from "../scripts/build-entries.mjs";
import { audioPath } from "../src/data-paths.js";
import { FLAG, createEngine } from "../extension/src/search/engine.js";

const sheets = readSheets(ODS_PATH);
const entries = buildEntries(sheets);
const index = JSON.parse(readFileSync(SEARCH_INDEX_PATH, "utf8"));

test("data_isNotTruncated", () => {
  // 26,575 entries in 2026-12; far fewer means a broken upstream file, not an edit by MOE
  assert.ok(entries.size > 20000, `only ${entries.size} entries`);
  // 73,815 counted words in 2026-12; the index builds without them, but search results lose their ranking
  const words = readFileSync(join(ROOT, "extension/word_unigrams.tsv"), "utf8").split("\n").length;
  assert.ok(words > 20000, `only ${words} corpus words`);
});

test("data_everySearchIndexId_hasAnEntryPage", () => {
  assert.deepEqual([...new Set(index.id)].filter((id) => !entries.has(id)), []);
});

// entries sharing a form (恩 【白】in/un + 【文】un, five 附錄 東區) each need their own row
test("data_everyEntryPage_hasAnOwnSearchIndexRow", () => {
  const indexed = new Set(index.id.filter((_, i) => !(index.flags[i] & FLAG.ALIAS)));
  assert.deepEqual([...entries.keys()].filter((id) => !indexed.has(id)), []);
});

test("data_basicWords_areFoundByHanziAndRomanization", () => {
  const engine = createEngine(index);
  for (const [hanzi, tl] of [["人", "lâng"], ["食", "tsia̍h"], ["看", "khuànn"]]) {
    for (const query of [hanzi, tl]) {
      assert.ok(engine.query(query).results.some((result) => result.hanzi === hanzi), `${query} should find ${hanzi}`);
    }
  }
});

// MOE's zip holds a file for every 羅馬字音檔檔名 cell; a much smaller dist/audio means a broken or
// partial release, which must not deploy with most play buttons gone
test("data_audio_coversTheOdsRecordings", { skip: !existsSync(join(ROOT, "dist/audio")) && "run `npm run build:audio` first" }, () => {
  const recorded = sheets["詞目"].slice(1).filter((r) => (r[5] || "").trim() === `${r[0]}(1)`);
  const missing = recorded.filter((r) => !existsSync(join(ROOT, "dist", audioPath(Number(r[0])))));
  assert.ok(missing.length <= recorded.length * 0.01, `dist/audio lacks ${missing.length} of ${recorded.length} recordings, first ${missing[0]?.[0]}`);
});
