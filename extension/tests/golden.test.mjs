// Golden tests: verify end-to-end query behavior against the real built data.
// Requires npm run build:data first.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createEngine, TIER } from "../src/search/engine.js";
import { spaceTps } from "../src/search/derive.js";
import { toTps } from "../../scripts/build-entries.mjs";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "kautian.min.json");
if (!existsSync(DATA)) {
  throw new Error("missing data/kautian.min.json — run npm run build:data first");
}
const packed = JSON.parse(readFileSync(DATA, "utf8"));
const engine = createEngine(packed);
const tlNums = packed.tlNum.split("\n");

const tls = (r) => r.results.map((x) => x.tl);
const hanzis = (r) => r.results.map((x) => x.hanzi);

test("entry ids: kan-tann / kan-ta / 干焦 all resolve to entry 448", () => {
  for (const q of ["kan-tann", "kan-ta", "kan-na", "干焦"]) {
    const r = engine.query(q);
    assert.ok(r.results.length > 0, `no results for ${q}`);
    assert.equal(r.results[0].id, 448, `top result for ${q} should be entry 448`);
  }
  // variant hanzi spelling (異用字) also resolves to the parent entry
  const v = engine.query("乾焦");
  assert.equal(v.results[0].id, 448);
});

test("entry 16685 (寬/緩 khuann): every input system reaches it", () => {
  // a typed tone 1 → toned-exact puts 16685 on top
  for (const q of ["khoann1", "khoaⁿ1"]) {
    const r = engine.query(q);
    assert.equal(r.results[0]?.id, 16685, `top result for ${JSON.stringify(q)} should be entry 16685`);
  }
  // unmarked input is an exact hit too, behind the more used 看 khuànn (corpus 15048 vs 寬 17)
  for (const q of ["khuaⁿ", "khuann", "ㄎㄨㆩ", "KHUANN"]) {
    const r = engine.query(q);
    assert.equal(r.results[0]?.hanzi, "看", `top result for ${JSON.stringify(q)} should be 看`);
    assert.equal(r.results.find((x) => x.id === 16685)?.tier, TIER.EXACT, q);
  }
  // Hanzi lookups share the surface form with other entries (寬 khuan, 緩 uān)
  // but 16685 must be present
  for (const q of ["寬", "緩"]) {
    const r = engine.query(q);
    assert.ok(r.results.some((x) => x.id === 16685), `${q} should include entry 16685`);
  }
});

test("語音差異 alias: khìr ranks 去 + 課 toned-exact, shown with the typed reading", () => {
  // trace: 語音差異 去(1395) 鹿港 khìr, 課(16827) 新竹 khìr → alias rows → headRow hanzi + alias tl
  const r = engine.query("khìr");
  assert.deepEqual(
    r.results.slice(0, 2).map((x) => [x.id, x.hanzi, x.tl, x.tier]),
    [[1395, "去", "khìr", TIER.TONED], [16827, "課", "khìr", TIER.TONED]]
  );
});

test("詞彙比較 alias: 人仔書 / lâng-á-tsir find 尪仔冊 as a partial match, shown as the typed word", () => {
  // trace: 詞彙比較 table 23 漫畫書, 鹿港 人仔書 lâng-á-tsir → linked entry 3073 尪仔冊
  for (const q of ["人仔書", "lâng-á-tsir"]) {
    const r = engine.query(q);
    assert.deepEqual(r.results.map((x) => [x.id, x.hanzi, x.tl, x.tier]), [[3073, "人仔書", "lâng-á-tsir", TIER.SUBSTR]], q);
  }
});

test("詞彙比較 alias: a same-hanzi word replaces the headword reading (弓蕉 kin-tsio)", () => {
  // trace: 詞彙比較 table 香蕉, 宜蘭 弓蕉 kin-tsio → linked entry 529 弓蕉 king-tsio
  const hit = engine.query("kin-tsio").results[0];
  assert.deepEqual([hit.id, hit.hanzi, hit.tl, hit.via], [529, "弓蕉", "kin-tsio", { kind: "comparison", text: "弓蕉", tl: "king-tsio" }]);
});

test("詞彙比較 alias: never outranks the headword it duplicates", () => {
  // 頭路 is its own headword and a word in the 工作 table linked to 工課 / 穡頭
  const r = engine.query("頭路");
  assert.deepEqual([r.results[0].id, r.results[0].tier], [12076, TIER.EXACT]);
  const linked = r.results.filter((x) => x.id === 519 || x.id === 12539);
  assert.deepEqual(linked.map((x) => x.tier), [TIER.SUBSTR, TIER.SUBSTR]);
});

test("via: 語音差異 / 詞彙比較 hits show the typed form, hinting the headword", () => {
  const top = (q) => engine.query(q, { limit: 3 }).results[0];
  // trace: 語音差異 去(1395) 鹿港 khìr; 詞彙比較 人仔書 → 3073 尪仔冊; 去 typed as its own headword has no hint
  assert.deepEqual([top("khìr").hanzi, top("khìr").tl, top("khìr").tps], ["去", "khìr", "ㄎㆨ˪"]);
  assert.deepEqual(top("khìr").via, { kind: "dialect", text: "khì", poj: "khì", tps: "ㄎㄧ˪" });
  assert.deepEqual(top("人仔書").via, { kind: "comparison", text: "尪仔冊", tl: "ang-á-tsheh" });
  assert.equal(top("khì").via, null);
});

test("proverb: fullwidth-punctuated headwords are flagged 俗諺", () => {
  const top = (q) => engine.query(q, { limit: 3 }).results[0];
  // trace: 26848 一人一家代，公媽隨人祀。 has ，。; 2607 行 has none
  assert.deepEqual([top("一人一家代").id, top("一人一家代").proverb], [26848, true]);
  assert.deepEqual([top("kiânn").id, top("kiânn").proverb], [2607, false]);
});

test("readings: a typed 又唸作-type reading replaces the headword one, hinting only it", () => {
  const top = (q) => engine.query(q, { limit: 3 }).results[0];
  // trace: 俗唸作 sheet 避免 phiah-bián; 又唸作 sheet 欲(7469) bueh; 合音唸作 就按呢(8306) tsua̋n,
  // headword rows tsiū-án-ne / tsiū-án-ni → first wins; other 唸作 readings stay on the entry page
  assert.deepEqual([top("phiah-bián").hanzi, top("phiah-bián").tl, top("phiah-bián").via?.text], ["避免", "phiah-bián", "pī-bián"]);
  assert.equal(top("pī-bián").via, null);
  assert.deepEqual([top("bueh").id, top("bueh").tl, top("bueh").via], [7469, "bueh", { kind: "reading", text: "beh", poj: "beh", tps: "ㆠㆤㆷ" }]);
  assert.deepEqual([top("tsua̋n").hanzi, top("tsua̋n").tl, top("tsua̋n").via.text], ["就按呢", "tsua̋n", "tsiū-án-ne"]);
  assert.equal(top("就按呢").via, null);
});

test("異用字: an exact variant spelling hints its 正字 and sits between 正字 exact and prefix hits", () => {
  // trace: 異用字 sheet 甲 → 到(3592) kàu, 佮(3524) kah; 甲 is also headword 1848 / 1847 / 14726,
  // and 甲子 … 甲馬 are 正字 prefix hits; 大甲 / 指甲 are substring hits
  const r = engine.query("甲", { limit: 200 }).results;
  assert.deepEqual(r.slice(0, 3).map((x) => x.id), [1848, 1847, 14726]);
  assert.deepEqual(r.slice(3, 5).map((x) => [x.id, x.via?.text, x.tier]), [[3592, "到", TIER.VARIANT_EXACT], [3524, "佮", TIER.VARIANT_EXACT]]);
  assert.equal(r[5].tier, TIER.PREFIX, "正字 prefix words follow the 異用字 rows");
  assert.ok(r.some((x) => x.hanzi === "大甲" && x.tier === TIER.SUBSTR), "substrings still listed");

  // a recent 異用字 row moves within its own tier only: ahead of 到, still below 正字 甲
  const boosted = engine.query("甲", { limit: 200, recencyRank: (id) => (id === 3524 ? 0 : undefined) }).results;
  assert.deepEqual(boosted.slice(0, 5).map((x) => x.id), [1848, 1847, 14726, 3524, 3592]);
});

test("異用字: a non-exact variant spelling ranks below every 正字 exact / prefix hit, above substrings", () => {
  // trace: 乾 is the 異用字 of 焦(8565) exactly and of 干焦(448) as a prefix (乾焦)
  const r = engine.query("乾", { limit: 200 }).results;
  const prefixVariant = r.findIndex((x) => x.id === 448);
  assert.equal(r[prefixVariant].tier, TIER.VARIANT);
  assert.ok(r.slice(0, prefixVariant).every((x) => x.tier <= TIER.PREFIX), "only exact / prefix rows above");
  assert.ok(r.slice(prefixVariant + 1).every((x) => x.tier >= TIER.VARIANT), "substrings below");
  assert.equal(r.find((x) => x.id === 8565)?.tier, TIER.VARIANT_EXACT);
});

test("shared form: 恩 un / 除 tû reach both the 白 and the 文 entry", () => {
  // trace: 詞目 5952 恩 【白】in/un + 5953 【文】un share key "un恩"; 6794 除 【白】tî/tû + 6795 【文】tû
  for (const [q, want] of [["恩", [5952, 5953]], ["un", [5952, 5953]], ["除", [6794, 6795]], ["tû", [6794, 6795]]]) {
    const ids = engine.query(q).results.map((x) => x.id);
    for (const id of want) assert.ok(ids.includes(id), `${q} should include entry ${id}`);
  }
});

test("gloss: first 華語釋義 tells the five 東區 Tang-khu apart", () => {
  // trace: 義項 21235 "新竹市行政區(附錄－地名－臺灣縣市行政區名)" → first 30 chars; 23465 has no 義項
  const gloss = Object.fromEntries(engine.query("東區").results.map((x) => [x.id, x.gloss]));
  assert.equal(gloss[23465], "");
  assert.equal(gloss[21235], "新竹市行政區(附錄－地名－臺灣縣市行政區名)".slice(0, 30));
  const appendix = [21235, 21240, 21248, 21251].map((id) => gloss[id].slice(0, 3));
  assert.deepEqual(appendix, ["新竹市", "臺中市", "嘉義市", "臺南市"]);
});

test("entry dedup: one row per entry id", () => {
  const r = engine.query("kanna");
  const ids = r.results.map((x) => x.id);
  assert.equal(ids.length, new Set(ids).size);
});

test("toned exact: tone digits / tone diacritics", () => {
  const a = engine.query("si7");
  assert.equal(a.results[0].hanzi, "是");
  assert.equal(a.results[0].tier, TIER.TONED);
  const b = engine.query("sī");
  assert.equal(b.results[0].hanzi, "是");
  const c = engine.query("tong5-ku1");
  assert.ok(hanzis(c).includes("同居"));
});

test("explicit tone does not fall back to toneless search", () => {
  const r = engine.query("tsa2", { limit: 200 });
  assert.ok(r.results.length > 0);
  assert.equal(r.results[0].hanzi, "早");
  assert.ok(r.results.every((x) => tlNums[x.i].includes("tsa2")));
  assert.ok(!hanzis(r).includes("在"));
});

test("case-insensitive + toneless: SI → high-frequency si* words", () => {
  const r = engine.query("SI");
  // every tone of "si" is an exact hit; 是 sī (corpus 59309) outranks 詩 si (698)
  assert.equal(r.results[0].hanzi, "是");
  assert.equal(r.results[0].tier, TIER.EXACT);
  assert.ok(hanzis(r).includes("詩"));
});

test("POJ input: chhiau→tshiau, soa-lak-khu→沙鹿區", () => {
  const a = engine.query("chhiau");
  assert.ok(tls(a).some((t) => t.toLowerCase().startsWith("tshiau")));
  const b = engine.query("soalakkhu");
  assert.ok(hanzis(b).includes("沙鹿區"));
});

test("POJ and TL tone-number equivalents return the same results", () => {
  const poj = engine.query("teng2", { limit: 200 });
  const tl = engine.query("ting2", { limit: 200 });
  assert.deepEqual(poj.results.map((x) => x.id), tl.results.map((x) => x.id));
  const tps = engine.query("ㄉㄧㄥˋ", { limit: 200 });
  assert.deepEqual(tps.results.map((x) => x.id), tl.results.map((x) => x.id));
});

test("POJ, TL, and TPS equivalents preserve nasalization and tone", () => {
  const inputs = ["khuánn", "khuann2", "khóaⁿ", "khoann2", "khoaⁿ2", "ㄎㄨㆩˋ"];
  const expected = engine.query(inputs[0], { limit: 200 }).results.map((x) => x.id);
  for (const input of inputs.slice(1)) {
    const actual = engine.query(input, { limit: 200 }).results.map((x) => x.id);
    assert.deepEqual(actual, expected, `${input} should match ${inputs[0]}`);
  }
});

test("prefix: sutia* completion", () => {
  const r = engine.query("sutia");
  assert.ok(r.results.length > 0);
  assert.ok(r.results.every((x) => x.tier <= TIER.SPLIT_PREFIX || x.tier >= TIER.SUBSTR));
});

test("prefix: stopping on a syllable boundary beats stopping inside a later syllable", () => {
  // trace: guat = gua̍t | -tâi (boundary) vs gua | t·ē (inside the 2nd syllable of guā-tē);
  // POJ goat folds the same way
  for (const q of ["guat", "goat"]) {
    const r = engine.query(q);
    assert.deepEqual(hanzis(r).slice(0, 2), ["月", "月台"], q);
    const lastBoundary = r.results.findLastIndex((x) => x.tier === TIER.PREFIX);
    const firstSplit = r.results.findIndex((x) => x.tier === TIER.SPLIT_PREFIX);
    assert.ok(r.results[firstSplit].tl.startsWith("guā-t"), q);
    assert.ok(lastBoundary < firstSplit, q);
  }
  // stopping inside the first syllable is ordinary typing: gua → 阮 guán stays a PREFIX hit
  const gua = engine.query("gua");
  assert.equal(gua.results.find((x) => x.hanzi === "阮")?.tier, TIER.PREFIX);
});

test("ranking: toneless input puts the most used word first", () => {
  // the corpus is recounted upstream, so only pairs far apart are pinned (食 / 才 tsiah swapped once)
  // trace (corpus counts): 人 lâng 132977 > 籠 lang 58; 予 hōo 80824 > 呼 hoo 462;
  // 看 khuànn 42906 > 寬 khuann 25; 我 guá 194935 > 外 guā 6403
  for (const [q, top] of [["lang", "人"], ["hoo", "予"], ["khuann", "看"], ["gua", "我"]]) {
    assert.equal(engine.query(q).results[0].hanzi, top, q);
  }
  // within one tier too: 外面 guā-bīn 1275 > 外移 guā-î 14; 出來 tshut-lâi 7679 > 出世 tshut-sì 2542
  for (const [q, more, less] of [["gua", "外面", "外移"], ["tshut", "出來", "出世"]]) {
    const list = hanzis(engine.query(q, { limit: 200 }));
    assert.ok(list.indexOf(more) < list.indexOf(less), `${q}: ${more} before ${less}`);
  }
  // short prefixes (tsh, kh) rank their whole key range, not just its alphabetical head
  for (const [q, word] of [["tsh", "出"], ["kh", "去"]]) {
    assert.ok(hanzis(engine.query(q)).slice(0, 3).includes(word), `${q}: ${word} in the top 3`);
  }
});

test("abbreviation: tk (many collisions)", () => {
  const r = engine.query("tk");
  assert.ok(r.results.length > 0);
  assert.equal(r.results[0].tier, TIER.ABBREV);
  // 同居 is in the full abbreviation hit set
  const all = engine.query("tk", { limit: 2000 });
  assert.ok(hanzis(all).includes("同居"));
});

test("Hanzi: exact / prefix / 台→臺 folding", () => {
  const a = engine.query("同居");
  assert.equal(a.results[0].hanzi, "同居");
  // the data itself mixes 台/臺 (臺北 vs 舞台) — verify two-sided folding
  const b = engine.query("台北");
  assert.ok(hanzis(b).includes("臺北"));
  const b2 = engine.query("舞臺");
  assert.ok(hanzis(b2).includes("舞台"));
  const c = engine.query("沙鹿");
  assert.ok(hanzis(c).includes("沙鹿區"));
});

test("Hanzi substring: 早 can find 𠢕早 within the dropdown limit", () => {
  const r = engine.query("早", { limit: 200 });
  assert.ok(hanzis(r).includes("𠢕早"));

  const common = engine.query("人", { limit: 200 });
  const internal = common.results.find((x) => x.hanzi === "世人");
  assert.equal(internal?.tier, TIER.SUBSTR);
});

test("mixed Hanji and romanization: 袂赴 matches either position, tones, and separators", () => {
  for (const q of ["bē赴", "be7赴", "BE7-赴", "bē 赴", "袂hù", "袂hu3", "袂-hu3"]) {
    const r = engine.query(q);
    assert.deepEqual([r.results[0]?.hanzi, r.results[0]?.tl, r.results[0]?.tier], ["袂赴", "bē-hù", TIER.TONED], q);
    assert.equal(r.results.find((x) => x.hanzi === "袂赴市")?.tier, TIER.PREFIX, q);
  }
  for (const q of ["be赴", "袂hu"]) {
    assert.equal(engine.query(q).results[0]?.hanzi, "袂赴", q);
    assert.equal(engine.query(q).results[0]?.tier, TIER.EXACT, q);
  }
  for (const q of ["bé赴", "be2赴", "袂hú", "b赴", "赴bē"]) {
    assert.ok(!hanzis(engine.query(q)).includes("袂赴"), q);
  }
});

test("mixed Hanji and romanization: POJ, multi-syllable runs, variant folding and Unicode", () => {
  for (const [q, word] of [["hoé車", "火車"], ["hoe2車", "火車"], ["火chhia", "火車"], ["tai5pak4車站", "臺北車站"], ["台pak", "臺北"], ["𠢕tsa2", "𠢕早"], ["gâu早", "𠢕早"]]) {
    assert.equal(engine.query(q).results[0]?.hanzi, word, q);
  }
  assert.deepEqual(engine.query("be\u0304赴").results, engine.query("bē赴").results);
  assert.equal(engine.query("袂h").results.find((x) => x.hanzi === "袂赴")?.tier, TIER.SPLIT_PREFIX);
  assert.equal(engine.query("hù市").results.find((x) => x.hanzi === "袂赴市")?.tier, TIER.SUBSTR);
});

test("mixed Hanji and romanization: partially toned runs, and TONED needs every run toned", () => {
  assert.deepEqual(engine.query("tai5pak車站").results[0]?.hanzi, "臺北車站");
  const r = engine.query("bē赴tshi").results.find((x) => x.hanzi === "袂赴市");
  assert.equal(r?.tier, TIER.EXACT);
  assert.equal(engine.query("bē赴tshī").results.find((x) => x.hanzi === "袂赴市")?.tier, TIER.TONED);
});

test("字=音: 行=hîng pins 行 to hîng at any position, never another reading of 行", () => {
  const r = engine.query("行=hîng", { limit: 200 }).results;
  assert.deepEqual([r[0].hanzi, r[0].tl, r[0].tier], ["行", "hîng", TIER.TONED]);
  const tl = (hanzi) => r.find((x) => x.hanzi === hanzi)?.tl;
  assert.equal(tl("行為"), "hîng-uî");
  assert.equal(tl("旅行"), "lú-hîng");
  assert.equal(tl("草山行館"), "tsháu-suann hîng-kuán");
  for (const other of ["行路", "銀行", "德行"]) assert.equal(tl(other), undefined, other); // kiânn / hâng / hīng
  // toneless = any tone; TL digits; spaces around =; a pair after a Hanji run; a pair before more text
  assert.ok(engine.query("行=hing", { limit: 200 }).results.some((x) => x.hanzi === "德行"));
  assert.equal(engine.query("行=hing5").results[0]?.tl, "hîng");
  assert.equal(engine.query("行 = hîng").results[0]?.tl, "hîng");
  assert.deepEqual(engine.query("銀行=hâng").results.map((x) => x.tl), ["gîn-hâng"]);
  assert.deepEqual(engine.query("行=hîng為").results.map((x) => x.tl), ["hîng-uî"]);
});

test("mixed Hanji and romanization: headwords spelled with Latin keep literal Hanzi matching", () => {
  for (const q of ["gat-lá油", "ló-lí仔", "xx姊仔"]) {
    const tier = engine.query(q).results.find((x) => x.hanzi === q)?.tier;
    assert.ok(tier !== undefined && tier <= TIER.SUBSTR, `${q}: ${tier}`);
  }
});

test("TPS input: ㆠㄨㄣˊ → 文", () => {
  const r = engine.query("ㆠㄨㄣˊ");
  assert.ok(hanzis(r).includes("文"));
  // with the tone mark present this is now a toned-exact hit
  assert.equal(r.results[0].tier, TIER.TONED);
  assert.equal(r.results[0].hanzi, "文");
});

test("Zhuyin approximate sound: ㄙㄨㄉㄧㄚ, ㄒㄧ", () => {
  const a = engine.query("ㄙㄨㄉㄧㄚ");
  assert.ok(tls(a).some((t) => t.toLowerCase().replace(/[-]/g, "").startsWith("su")));
  const b = engine.query("ㄒㄧ");
  assert.ok(hanzis(b).length > 0);
});

test("fuzzy: sualakku (missing h) → 沙鹿區", () => {
  const r = engine.query("sualakku");
  assert.ok(hanzis(r).includes("沙鹿區"));
  const hit = r.results.find((x) => x.hanzi === "沙鹿區");
  assert.equal(hit.tier, TIER.FUZZY);
});

test("raw regex is merged into ordinary search", () => {
  const a = engine.query("^tshiau");
  assert.ok(a.results.length > 0);
  // the engine's regex scan includes tlNotone (toneless AND hyphenless); a 又唸作-type reading
  // hit shows the matched reading as its tl (操煩 又唸作 tshiau-huân)
  const notone = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[-\s]+/g, "");
  const matches = (tl) => /^tshiau/i.test(tl) || /^tshiau/i.test(notone(tl));
  assert.ok(
    a.results.every(
      (x) => matches(x.tl) || /^tshiau/i.test(x.poj) || /^tshiau/i.test(x.hanzi)
    )
  );
  const b = engine.query("[");
  assert.equal(b.error, "invalid");
  const c = engine.query("^臺.語$");
  assert.ok(c.results.every((x) => /^臺.語$/.test(x.hanzi)));

  const ordinary = engine.query("tshiau");
  assert.ok(ordinary.results.some((x) => x.tier <= TIER.PREFIX));
});

test("raw regex matches the site's spaced numeric Tâi-lô format", () => {
  const ending = engine.query("iat4$", { limit: 200 });
  assert.ok(ending.results.length > 0);
  assert.ok(hanzis(ending).includes("結"));

  const syllables = engine.query("^si[aptk][14]$", { limit: 200 });
  assert.ok(syllables.results.length > 0);

  const alternatives = engine.query("h(ue|e)2 tshia", { limit: 200 });
  assert.ok(hanzis(alternatives).includes("火車"));
});

test("recency: boosts within a tier, never across tiers", () => {
  // "tk" abbreviation hits share one tier — a recent entry moves to the front
  const base = engine.query("tk", { limit: 50 });
  assert.ok(base.results.length > 5);
  const target = base.results[5];
  const boosted = engine.query("tk", {
    limit: 50,
    recencyRank: (id) => (id === target.id ? 0 : undefined),
  });
  assert.equal(boosted.results[0].id, target.id);
  assert.equal(boosted.results[0].recent, true);
  assert.equal(boosted.results[1].recent, false);

  // a recent prefix-tier hit must not overtake the exact hits (是 sī, 詩 si)
  const si = engine.query("si", { limit: 200 });
  const prefixHit = si.results.find((x) => x.tier === TIER.PREFIX);
  assert.ok(prefixHit);
  const siBoosted = engine.query("si", {
    limit: 200,
    recencyRank: (id) => (id === prefixHit.id ? 0 : undefined),
  });
  assert.equal(siBoosted.results[0].tier, TIER.EXACT);
  const boostedPos = siBoosted.results.findIndex((x) => x.id === prefixHit.id);
  const firstPrefixPos = siBoosted.results.findIndex((x) => x.tier === TIER.PREFIX);
  assert.equal(boostedPos, firstPrefixPos); // first within its own tier
});

test("randomMainId: deterministic with injected rand, main entries only", () => {
  const first = engine.randomMainId(() => 0);
  assert.equal(engine.randomMainId(() => 0), first);
  const last = engine.randomMainId(() => 0.999999);
  assert.notEqual(first, last);
  // both picks must belong to a row flagged as a main entry
  const ids = packed.id;
  const flags = packed.flags;
  for (const id of [first, last]) {
    assert.ok(ids.some((x, i) => x === id && (flags[i] & 1)), `id ${id} should be a main entry`);
  }
});

test("randomProverbId: deterministic, only fullwidth-punctuated main entries", () => {
  const ids = packed.id;
  const flags = packed.flags;
  const hanzi = packed.hanzi.split("\n");
  const first = engine.randomProverbId(() => 0);
  assert.equal(engine.randomProverbId(() => 0), first);
  const last = engine.randomProverbId(() => 0.999999);
  assert.notEqual(first, last);
  for (const id of [first, last]) {
    assert.ok(
      ids.some((x, i) => x === id && (flags[i] & 1) && /[，。；？]/.test(hanzi[i])),
      `id ${id} should be a proverb-like main entry`
    );
  }
});

test("empty input", () => {
  assert.equal(engine.query("").results.length, 0);
  assert.equal(engine.query("   ").results.length, 0);
});

test("ranking: a typed tone puts its toned-exact hit first", () => {
  const r = engine.query("e5");
  assert.ok(r.results.length > 0);
  assert.equal(r.results[0].tier, TIER.TONED);
  assert.equal(r.results[0].tl.toLowerCase(), "ê");
});

test("TPS results show syllables space-separated, like the entry page", () => {
  const top = engine.query("hó-sè").results[0];
  // trace: tps_num "ㄏㄛˋㄙㆤ˪" cut at tl_num "ho2 se3" → toZhuyin "ㄏㄛˋ" + "ㄙㆤ˪"
  assert.deepEqual([top.hanzi, top.tps], ["好勢", "ㄏㄛˋ ㄙㆤ˪"]);
  // neutral tone: ˙ before every syllable after `--` (tl thiann--tio̍h), as the entry page
  const neutral = engine.query("thiann--tio̍h").results[0];
  assert.deepEqual([neutral.hanzi, neutral.tps], ["聽著", "ㄊㄧㆩ ˙ㄉㄧㄛㆷ̇"]);
  // a sentence keeps its word spaces, so a neutral run ends at the next word
  const sentence = engine.query("Tshit--á khah hìng peh--á.").results[0];
  assert.equal(sentence.tps, "ㄑㄧㆵ ˙ㄚˋ ㄎㄚㆷ ㄏㄧㄥ˪ ㄅㆤㆷ ˙ㄚˋ。");
});

test("every row's result TPS equals the entry page's TPS", () => {
  const tps = packed.tps.split("\n");
  const tl = packed.tl.split("\n");
  const differ = tps.map((t, i) => [tl[i], spaceTps(t, tl[i], tlNums[i]), toTps(tl[i])]).filter(([, got, want]) => got !== want);
  assert.deepEqual(differ, []);
});

test("toned TPS with syllable spaces or the neutral-tone · finds the fused entry", () => {
  for (const q of ["ㄏㄛˋㄙㆤ˪", "ㄏㄛˋ ㄙㆤ˪", "ㄏㄛˋ　ㄙㆤ˪"]) {
    assert.equal(engine.query(q).results[0]?.hanzi, "好勢", q);
  }
  // partial input mid-typing reaches the fused column through the scan, spaced or not
  for (const q of ["ㄏㄛˋㄙ", "ㄏㄛˋ ㄙ"]) {
    assert.ok(hanzis(engine.query(q)).includes("好勢"), q);
  }
  // ˙ (U+02D9): neutral before a syllable, tone 8 after a stop coda (data: U+0307)
  for (const q of ["ㄊㄧㆩㄉㄧㄛㆷ̇", "ㄊㄧㆩ ㄉㄧㄛㆷ̇", "ㄊㄧㆩ ·ㄉㄧㄛㆷ̇", "ㄊㄧㆩ ˙ㄉㄧㄛㆷ̇", "ㄊㄧㆩ˙ㄉㄧㄛㆷ̇", "ㄊㄧㆩ ˙ㄉㄧㄛㆷ˙", "ㄊㄧㆩㄉㄧㄛㆷ˙"]) {
    assert.equal(engine.query(q).results[0]?.hanzi, "聽著", q);
  }
});

test("partial toned TPS reaches rows whose reading has a neutral tone", () => {
  // the scanned tps column stays fused (no ·), so a prefix across `--` still matches
  assert.ok(hanzis(engine.query("ㄉㆭˋㄎㆨ")).includes("轉去"));
  assert.ok(hanzis(engine.query("ㄌㄠ˫ㄎㄧ˪ㄚ")).includes("老去矣"));
});

test("TPS with Tâi-lô tone digits reads as the marked form; 1 / 4 name their tone", () => {
  const ids = (q) => engine.query(q, { limit: 2000 }).results.map((x) => x.i);
  for (const [digits, marks] of [["ㄒㄧ5", "ㄒㄧˊ"], ["ㄒㄧ7", "ㄒㄧ˫"], ["ㄒㄧㆷ8", "ㄒㄧㆷ̇"], ["ㄏㄛ2ㄙㆤ3", "ㄏㄛˋㄙㆤ˪"], ["ㄏㄛ2 ㄙㆤ3", "ㄏㄛˋ ㄙㆤ˪"], ["ㄏㄛ2ㄙ", "ㄏㄛˋㄙ"], ["ㄍㄧ1ㄚ2", "ㄍㄧㄚˋ"]]) {
    assert.deepEqual(ids(digits), ids(marks), digits);
  }
  // tone 1 / 4 have no mark: every hit, toned-exact or scanned, holds a si1 / sih4 syllable
  const syllables = (x) => x.tl.toLowerCase().split(/[-\s]+/);
  for (const [q, syllable] of [["ㄒㄧ1", "si"], ["ㄒㄧㆷ4", "sih"]]) {
    const r = engine.query(q, { limit: 2000 });
    assert.equal(r.results[0].tier, TIER.TONED, q);
    assert.ok(r.results.every((x) => syllables(x).includes(syllable)), q);
  }
  assert.ok(engine.query("ㄒㄧ1", { limit: 2000 }).results.some((x) => x.hanzi === "詩"));
  // two tone-1 syllables: only the last needs a lookahead, so the regex length cap holds
  assert.equal(engine.query("ㄒㄧ1ㄍㄨㄚ1").results[0]?.hanzi, "詩歌");
  // a digit where its tone cannot be (4 after an open syllable) stays as typed
  assert.ok(engine.query("ㄒㄧ4").results.every((x) => x.tier !== TIER.TONED));
});

test("zhuyinOrVowel off: a typed Zhuyin ㄜ reads as ㄛ and rows read with ㄜ (or / er aliases) stay out", () => {
  // the switch leaves out ㄜ rows: safe only while every one is an alias, never a main entry
  const tpsColumn = packed.tps.split("\n");
  const aliasBit = 4; // FLAG.ALIAS
  assert.ok(tpsColumn.every((tps, i) => !tps.includes("ㄜ") || packed.flags[i] & aliasBit));
  const top = (q, options) => engine.query(q, { limit: 2000, ...options }).results;
  // trace: default ㄏㄜˋ → 好 hór (語音差異, tps ㄏㄜˋ) toned-exact; off → ㄏㄛˋ → 好 hó
  assert.equal(top("ㄏㄜˋ")[0].tl, "hór");
  const off = top("ㄏㄜˋ", { zhuyinOrVowel: false });
  assert.equal(off[0].tl, "hó");
  for (const q of ["ㄏㄜ", "ㄏㄜ2", "ㄜ."]) assert.ok(top(q, { zhuyinOrVowel: false }).every((x) => !x.tps.includes("ㄜ")), q);
  assert.deepEqual(top("ㄏㄜ2", { zhuyinOrVowel: false }).map((x) => x.i), off.map((x) => x.i));
  // a Zhuyin query that types no ㄜ is untouched, ㄜ aliases it reaches included (ㄐㄧㆵㄌㆦㆠ)
  for (const q of ["ㄏㄛˋ", "ㄐㄧㆵㄌㆦㆠ"]) assert.deepEqual(top(q, { zhuyinOrVowel: false }), top(q), q);
  // romanization is untouched: hor still finds the or readings
  assert.ok(top("hor", { zhuyinOrVowel: false }).some((x) => x.tl === "hór"));
});
