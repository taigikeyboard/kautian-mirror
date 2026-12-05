import test from "node:test";
import assert from "node:assert/strict";
import { composeQuery, splitQuery } from "../src/advanced-search.js";

test("composeQuery: 漢字 + 讀音 pair up character by syllable, one field searches as typed", () => {
  assert.equal(composeQuery("行", "hîng"), "行=hîng");
  assert.equal(composeQuery(" 行 ", " hîng "), "行=hîng");
  assert.equal(composeQuery("行為", "hîng-uî"), "行=hîng為=uî");
  assert.equal(composeQuery("行為", "hîng uî"), "行=hîng為=uî");
  assert.equal(composeQuery("行", ""), "行");
  assert.equal(composeQuery("", "hîng"), "hîng");
  assert.equal(composeQuery(" ", " "), "");
});

test("composeQuery: mismatched counts or non-Han 漢字 make no query", () => {
  for (const [hanzi, reading] of [["行為", "hîng"], ["行", "hîng-uî"], ["ab", "a-b"]]) {
    assert.equal(composeQuery(hanzi, reading), null, `${hanzi} ${reading}`);
  }
});

test("splitQuery: a query of 字=音 pairs refills the fields, anything else leaves none", () => {
  assert.deepEqual(splitQuery("行=hîng"), ["行", "hîng"]);
  assert.deepEqual(splitQuery("行=hîng為=uî"), ["行為", "hîng-uî"]);
  assert.deepEqual(splitQuery("行 ＝ hîng 為=uî"), ["行為", "hîng-uî"]);
  for (const query of ["行", "hîng", "行hîng", "a=b", "行=", "品行=hīng", "行=hîng為"]) {
    assert.equal(splitQuery(query), null, query);
  }
});

test("splitQuery inverts composeQuery", () => {
  for (const [hanzi, reading] of [["行", "hîng"], ["行為", "hîng-uî"], ["食飯", "tsia̍h-pn̄g"]]) {
    assert.deepEqual(splitQuery(composeQuery(hanzi, reading)), [hanzi, reading]);
  }
});
