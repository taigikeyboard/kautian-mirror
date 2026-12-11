// kautian.ods → dist/data/entries/<bucket>.json (entry pages, sharded by id)
//   + dist/data/examples.json (例句 search, see exampleRows)
//   + dist/data/definitions.json (華語全文 search, see definitionRows)
// Zero-dependency data build for Node 22+. Reads the ODS shipped in the
// extension's copy so headword search and entry pages share one source.
//
// Entry shape (empty/false fields are omitted from the JSON; the UI defaults them):
//   { id, type, hanzi, isSubstitute (【替】 substitute character),
//     readingMark (文/白/俗 from a 【文】-style reading prefix), tl: [reading],
//     poj: [reading] (only when some reading differs from tl),
//     tps: [reading] (方音符號, syllables space-separated), category,
//     audio (dist/audio/ has its word mp3; run `npm run build:audio` first),
//     altReadings: [[kind, [tl]]], variants: [hanzi],
//     seeAlso: [[entryId, label]] (又見音: other entries with the same hanzi),
//     dialectReadings: [[accent, [[tl, poj, tps]]]] (語音差異, sheet column order; empty accents dropped),
//     comparisons: [{ mandarin, rows: [[accent, hanzi, tl, poj, tps]] }] (詞彙比較 tables linked to this
//       entry by data/comparison-links.json, see scripts/fetch-comparisons.mjs; rows in accent order;
//       table poj is "" when it equals tl, like the entry's own poj),
//     synonyms/antonyms: [[entryId | null, label, poj, tps]] (linked: entryLabel of the target;
//       unlinked: hanzi, plus the 詞目 sheet reading when it has one; poj / tps: see relationLabel,
//       absent for a hanzi-only label),
//     senses: [{ pos, definition, examples: [[hanzi, tl, mandarin, poj, tps]] (poj "" when equal to tl),
//       synonyms, antonyms }] }
// Relation targets whose entry is not published (近反義詞不單列詞目者) keep their
// text but get entryId null, so the UI never links to a missing entry.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { PUBLISHED_TYPES, UNLISTED_TYPE, readZipEntry, sheetRows } from "../extension/scripts/ods.mjs";
import { convert } from "../vendor/taigi-converter/src/index.js";
import { tidyTps } from "../extension/src/search/derive.js";
import { normalizeLatin } from "../extension/src/search/normalize.js";
import { DEFINITIONS_PATH, ENTRIES_DIR, EXAMPLES_PATH, BROWSE_PATH, audioPath, bucketOf, shardPath } from "../src/data-paths.js";
import { DIALECT_RHYMES, DIALECT_TONES, isDialectSyllable } from "../src/index-extras.js";
import { PATTERNS, patternOf } from "../src/pattern-index.js";

const SUBSTITUTE_MARK = "【替】";
const READING_MARK_RE = /^【([^】]+)】/;
const ALT_READING_SHEETS = ["又唸作", "俗唸作", "合音唸作"];
const RELATION_SHEETS = {
  senseToSense: [["義項tuì義項近義", "synonyms"], ["義項tuì義項反義", "antonyms"]],
  senseToEntry: [["義項tuì詞目近義", "synonyms"], ["義項tuì詞目反義", "antonyms"]],
  entryToEntry: [["詞目tuì詞目近義", "synonyms"], ["詞目tuì詞目反義", "antonyms"]],
};

function parseId(cell, sheet) {
  const id = Number(cell);
  if (!Number.isInteger(id) || id <= 0) throw new Error(`${sheet}: bad id ${JSON.stringify(cell)}`);
  return id;
}

const splitReadings = (text) => text.split("/").map((s) => s.trim()).filter(Boolean);

// 詞目 row → { hanzi, isSubstitute, readingMark (文/白/俗), tl: [reading] }
function parseHeadword(r) {
  const reading = r[3] || "";
  return {
    hanzi: r[2].replace(SUBSTITUTE_MARK, "").trim(),
    isSubstitute: r[2].includes(SUBSTITUTE_MARK),
    readingMark: READING_MARK_RE.exec(reading)?.[1] || "",
    tl: splitReadings(reading.replace(READING_MARK_RE, "")),
  };
}

// "" when taigi-converter cannot parse the reading
function convertReading(tl, target) {
  try {
    return convert(tl, "tl", target);
  } catch {
    return "";
  }
}

export const toTps = (tl) => tidyTps(convertReading(tl, "zhuyin"));

// [poj, tps] shown beside a 語音差異 / 詞彙比較 reading
function altRomanizations(tl) {
  const poj = convertReading(tl, "poj");
  return [poj === tl ? "" : poj, toTps(tl)];
}

// target: [label, poj?, tps?] (relationLabel, or the bare hanzi); deduplicated by id + label
function addRelation(list, entryId, [label, ...romans]) {
  if (!list.some(([id, l]) => id === entryId && l === label)) list.push([entryId, label, ...romans]);
}

// sheets: { sheetName: string[][] including the header row } → Map<entryId, entry>
// comparisonLinks: { entryId: [華語詞目id] } (data/comparison-links.json)
export function buildEntries(sheets, comparisonLinks = {}) {
  const rows = (name) => (sheets[name] || []).slice(1);
  const entries = new Map();
  // 近反義詞不單列詞目者: never published, but an unlinked relation label shows its reading
  const unlisted = new Map(); // entryId → headword

  for (const r of rows("詞目")) {
    if (r[1] === UNLISTED_TYPE) unlisted.set(Number(r[0]), parseHeadword(r));
    if (!PUBLISHED_TYPES.has(r[1])) continue;
    const id = parseId(r[0], "詞目");
    if (entries.has(id)) throw new Error(`詞目: duplicate id ${id}`);
    const { hanzi, isSubstitute, readingMark, tl } = parseHeadword(r);
    const poj = tl.map((reading) => convertReading(reading, "poj"));
    const tps = tl.map(toTps);
    entries.set(id, {
      id,
      type: r[1],
      hanzi,
      isSubstitute,
      readingMark,
      tl,
      poj: poj.some((reading, i) => reading && reading !== tl[i]) ? poj : [],
      tps: tps.some(Boolean) ? tps : [],
      category: r[4] || "",
      altReadings: [],
      seeAlso: [],
      dialectReadings: [],
      comparisons: [],
      variants: [],
      synonyms: [],
      antonyms: [],
      senses: [],
    });
  }
  const linkableId = (id) => (entries.has(id) ? id : null);
  // an unlinked target keeps its hanzi, plus its reading when the 詞目 sheet has one (official: 下頭 ē-thâu)
  const unlinkedTarget = (id, hanzi) => {
    const head = unlisted.get(id);
    return head?.tl.length ? relationLabel(head) : [hanzi];
  };

  const senses = new Map(); // senseId → { entryId, sense }
  for (const r of rows("義項")) {
    const entry = entries.get(parseId(r[0], "義項"));
    if (!entry) continue;
    const sense = { pos: r[2] || "", definition: r[3] || "", examples: [], synonyms: [], antonyms: [] };
    entry.senses.push(sense);
    senses.set(parseId(r[1], "義項"), { entryId: entry.id, sense });
  }

  const examples = rows("例句")
    .map((r) => ({ senseId: Number(r[1]), order: Number(r[2]), r }))
    .filter(({ senseId }) => senses.has(senseId))
    .sort((a, b) => a.senseId - b.senseId || a.order - b.order);
  for (const { senseId, r } of examples) senses.get(senseId).sense.examples.push([r[3], r[4], r[5], ...altRomanizations(r[4])]);

  for (const kind of ALT_READING_SHEETS) {
    for (const r of rows(kind)) {
      const entry = entries.get(parseId(r[0], kind));
      if (!entry) continue;
      let group = entry.altReadings.find(([k]) => k === kind);
      if (!group) entry.altReadings.push((group = [kind, []]));
      group[1].push(...splitReadings(r[2]));
    }
  }
  for (const r of rows("異用字")) {
    const entry = entries.get(parseId(r[0], "異用字"));
    if (entry && !entry.variants.includes(r[2])) entry.variants.push(r[2]);
  }

  for (const [sheet, key] of RELATION_SHEETS.senseToSense) {
    for (const r of rows(sheet)) {
      const from = senses.get(Number(r[0]));
      if (!from) continue;
      const target = senses.get(Number(r[3]));
      addRelation(from.sense[key], target ? target.entryId : null, [r[4]]);
    }
  }
  for (const [sheet, key] of RELATION_SHEETS.senseToEntry) {
    for (const r of rows(sheet)) {
      const from = senses.get(Number(r[0]));
      if (from) addRelation(from.sense[key], linkableId(Number(r[3])), unlinkedTarget(Number(r[3]), r[4]));
    }
  }
  for (const [sheet, key] of RELATION_SHEETS.entryToEntry) {
    for (const r of rows(sheet)) {
      const entry = entries.get(Number(r[0]));
      if (entry) addRelation(entry[key], linkableId(Number(r[2])), unlinkedTarget(Number(r[2]), r[3]));
    }
  }
  // 語音差異: keyed by entry id; the header row names the accent columns
  const [dialectHeader = [], ...dialectRows] = sheets["語音差異"] || [];
  const accents = dialectHeader.slice(2);
  for (const r of dialectRows) {
    const entry = entries.get(Number(r[0]));
    if (!entry) continue;
    // a cell lists several readings as "moo,mn̂g"; the official table gives each its own row
    entry.dialectReadings = accents
      .map((accent, i) => [accent, splitDialectReadings(r[i + 2]).map((tl) => [tl, ...altRomanizations(tl)])])
      .filter(([, readings]) => readings.length);
  }
  // 詞彙比較: keyed by 華語詞目id; which entries show a table comes from comparisonLinks
  const tables = new Map();
  for (const [id, mandarin, accent, hanzi, tl] of rows("詞彙比較")) {
    const key = parseId(id, "詞彙比較");
    if (!tables.has(key)) tables.set(key, { mandarin, rows: [] });
    tables.get(key).rows.push([accent, hanzi, tl, ...altRomanizations(tl)]);
  }
  // official tables list accents in 語音差異 column order (stable within an accent)
  const accentOrder = (accent) => {
    const i = accents.indexOf(accent);
    if (i < 0) throw new Error(`詞彙比較: unknown accent ${accent}`);
    return i;
  };
  for (const table of tables.values()) table.rows.sort(([a], [b]) => accentOrder(a) - accentOrder(b));
  for (const [entryId, tableIds] of Object.entries(comparisonLinks)) {
    const entry = entries.get(Number(entryId));
    if (!entry) continue;
    entry.comparisons = tableIds.map((id) => {
      if (!tables.has(id)) throw new Error(`comparison-links: entry ${entryId} → missing 華語詞目id ${id}`);
      return tables.get(id);
    });
  }
  addSeeAlso(entries);
  labelLinkedRelations(entries);
  return entries;
}

const splitDialectReadings = (cell = "") => cell.split(",").map((s) => s.trim()).filter(Boolean);

// How the official site labels a link to an entry, marks included:
// 人【替】 lâng, 頭 【白】thâu, 傷本 siong-pún
function entryLabel(entry) {
  const hanzi = entry.isSubstitute ? `${entry.hanzi}${SUBSTITUTE_MARK}` : entry.hanzi;
  const mark = entry.readingMark ? `【${entry.readingMark}】` : "";
  return `${hanzi} ${mark}${entry.tl.join("/")}`;
}

// [label, poj, tps] of a 近義 / 反義 target: entryLabel, then its readings in POJ and 方音符號,
// "/"-joined like the label; poj is "" when every reading equals its 台羅, tps "" when one throws
// (taigi-converter leaves some syllables unconverted instead, e.g. after an opening “)
// memoized per headword: a target is linked from many entries
const relationLabels = new WeakMap();
function relationLabel(head) {
  if (relationLabels.has(head)) return relationLabels.get(head);
  const romans = head.tl.map(altRomanizations);
  const poj = romans.some(([p]) => p) ? romans.map(([p], i) => p || head.tl[i]).join("/") : "";
  const tps = romans.every(([, t]) => t) ? romans.map(([, t]) => t).join("/") : "";
  const label = [entryLabel(head), poj, tps];
  relationLabels.set(head, label);
  return label;
}

// Linked synonyms/antonyms carry the target's label; unlinked ones were labeled when added
function labelLinkedRelations(entries) {
  for (const entry of entries.values()) {
    for (const list of [entry.synonyms, entry.antonyms, ...entry.senses.flatMap((s) => [s.synonyms, s.antonyms])]) {
      for (const relation of list) {
        if (relation[0] !== null) relation.splice(1, Infinity, ...relationLabel(entries.get(relation[0])));
      }
    }
  }
}

// 又見音: every other published entry sharing this hanzi
function addSeeAlso(entries) {
  const byHanzi = new Map();
  for (const entry of entries.values()) {
    byHanzi.set(entry.hanzi, [...(byHanzi.get(entry.hanzi) || []), entry]);
  }
  for (const group of byHanzi.values()) {
    if (group.length < 2) continue;
    for (const entry of group) {
      for (const other of group) {
        if (other !== entry) entry.seeAlso.push([other.id, entryLabel(other)]);
      }
    }
  }
}

// Drop empty object fields; array items stay positional.
function omitEmpty(key, value) {
  if (Array.isArray(this)) return value;
  if (value === false || value === "" || (Array.isArray(value) && !value.length)) return undefined;
  return value;
}

export function shardEntries(entries) {
  const buckets = new Map();
  for (const entry of entries.values()) {
    const bucket = bucketOf(entry.id);
    if (!buckets.has(bucket)) buckets.set(bucket, {});
    buckets.get(bucket)[entry.id] = entry;
  }
  return buckets;
}

export const serializeShard = (shard) => JSON.stringify(shard, omitEmpty);

// every published 例句 as [entryId, hanzi, tl, mandarin], by entry id then sense order
export function exampleRows(entries) {
  return [...entries.values()]
    .sort((a, b) => a.id - b.id)
    .flatMap((entry) => entry.senses.flatMap((sense) => sense.examples.map(([hanzi, tl, mandarin]) => [entry.id, hanzi, tl, mandarin])));
}

// a 華語詞目 as plain words: a trailing note dropped, a 、 list split
// (「母親（面稱）」 → 母親, 「父親 (敘述)」 → 父親, 「么兒、么子」 → 么兒, 么子)
const mandarinWords = (word) => word.replace(/\s*[（(][^（）()]*[）)]\s*$/, "").split("、").map((w) => w.trim()).filter(Boolean);

// per entry with a 解說 or a 詞彙比較 table: [entryId, 解說 joined by "\n", 華語詞目 words joined by
// "\n"], by entry id — the 華語全文 search (the open data has no 對應華語 column; a table's 華語詞目 stands in)
export function definitionRows(entries) {
  return [...entries.values()]
    .sort((a, b) => a.id - b.id)
    .map((entry) => [
      entry.id,
      entry.senses.map((sense) => sense.definition).filter(Boolean).join("\n"),
      entry.comparisons.flatMap((table) => mandarinWords(table.mandarin)).join("\n"),
    ])
    .filter(([, definitions, words]) => definitions || words);
}

// 分類索引 page order: entry type group as on the official pages, then the first reading,
// toneless and lowercased with separators folded, then id. (The official within-group order is
// not reproducible from open data — lâm comes after lâm-á-tē there.)
const INDEX_TYPE_ORDER = ["主詞目", "臺華共同詞", "單字不成詞者"];
const sortKey = (entry) => (entry.tl[0] ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/^-+/, "").replace(/[\s-]+/g, "-");
const byIndexOrder = (a, b) => INDEX_TYPE_ORDER.indexOf(a.type) - INDEX_TYPE_ORDER.indexOf(b.type) ||
  (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0) || a.id - b.id;

// one-syllable TL reading → numbered key, the search's own conversion (pá → pa2; an unmarked
// checked syllable → tone 4)
const syllableKey = (reading) => normalizeLatin(reading).tonedTlNumber;

// 聲韻調索引 rows as on the official pages: every published entry spelled with one character and
// read as one syllable (a light-tone -- dropped); each syllable → its characters in code point
// order, each with its entry ids. Syllables follow MOE's 聲母 order, then 韻母 order, then tone.
// Added beyond MOE: 語音差異 readings of such entries with a 韻母 or 聲調 of src/index-extras.js.
function syllableRows(entries, { initials, rhymes, tones }) {
  const allRhymes = [...rhymes, ...DIALECT_RHYMES];
  const longestFirst = ["", ...initials].sort((a, b) => b.length - a.length);
  // headword syllables split on MOE's 韻母 and 聲調 only (so an extra stays 語音差異-only),
  // 語音差異 ones on MOE's plus the extras
  const splitter = (rhymeList, toneList, fix) => (key) => {
    const base = key.slice(0, -1);
    const tone = Number(key.at(-1));
    const initial = longestFirst.find((i) => base.startsWith(i) && rhymeList.includes(base.slice(i.length)));
    if (initial === undefined || !toneList.includes(tone)) {
      throw new Error(`聲韻調索引: syllable "${key}" fits no indexed 聲母 + 韻母 + 聲調; ${fix}`);
    }
    return [initial, base.slice(initial.length), tone];
  };
  const splitHeadword = splitter(rhymes, tones, "rerun scripts/fetch-index-labels.mjs");
  const splitDialect = splitter(allRhymes, [...tones, ...DIALECT_TONES], "add its 語音差異-only 韻母 / 聲調 to src/index-extras.js");
  const syllables = new Map();
  // one-syllable readings only: a light-tone -- dropped, multi-syllable readings skipped
  const addReadings = (entry, rawReadings, split, keeps = () => true) => {
    for (const raw of rawReadings) {
      const reading = raw.replace(/^--/, "");
      if (!reading || /[\s-]/.test(reading)) continue;
      const key = syllableKey(reading);
      const parts = syllables.get(key)?.parts ?? split(key);
      if (!keeps(parts)) continue;
      if (!syllables.has(key)) syllables.set(key, { reading: reading.toLowerCase().normalize("NFC"), parts, chars: new Map() });
      const { chars } = syllables.get(key);
      if (!chars.has(entry.hanzi)) chars.set(entry.hanzi, []);
      // several 腔口 share one 語音差異 reading (火 hér); an id counts once per syllable
      if (!chars.get(entry.hanzi).includes(entry.id)) chars.get(entry.hanzi).push(entry.id);
    }
  };
  const singleChar = [...entries.values()].filter((entry) => [...entry.hanzi].length === 1);
  for (const entry of singleChar) addReadings(entry, entry.tl, splitHeadword);
  for (const entry of singleChar) {
    const readings = entry.dialectReadings.flatMap(([, rows]) => rows.map(([tl]) => tl));
    addReadings(entry, readings, splitDialect, ([, rhyme, tone]) => isDialectSyllable(rhyme, tone));
  }
  // 零聲母 last, as in MOE's 聲母 list
  const order = (list, value) => (value === "" ? list.length : list.indexOf(value));
  return [...syllables.values()].map(({ reading, parts, chars }) =>
    [reading, ...parts, [...chars].sort(([a], [b]) => a.codePointAt(0) - b.codePointAt(0))])
    .sort((a, b) => order(initials, a[1]) - order(initials, b[1]) || order(allRhymes, a[2]) - order(allRhymes, b[2]) || a[3] - b[3]);
}

// dist/data/browse.json: { categories: [[parent, [[moeId, name, [entryId]]]]] (MOE's tree; ids in
// 分類索引 order), syllables: [[reading (pá), initial ("" = 零聲母), rhyme, tone, [[hanzi, [entryId]]]]],
// patterns: [[pattern (ABB), [entryId]]] }. Ids only: the pages take hanzi / readings / gloss from the search index.
export function browseData(entries, labels) {
  const byName = new Map();
  for (const entry of entries.values()) {
    if (!entry.category || entry.type === "附錄") continue;
    const item = { id: entry.id, type: entry.type, sortKey: sortKey(entry) };
    for (const name of entry.category.split(",")) {
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(item);
    }
  }
  const categories = labels.categories.map(([parent, subs]) => [parent, subs.map(([moeId, name]) => {
    if (!byName.has(name)) throw new Error(`分類索引: no entry carries 分類 "${name}"; rerun scripts/fetch-index-labels.mjs`);
    return [moeId, name, byName.get(name).sort(byIndexOrder).map((item) => item.id)];
  })]);
  // a 分類 MOE added after the labels were fetched would otherwise drop out of the index unseen
  const labelled = new Set(labels.categories.flatMap(([, subs]) => subs.map(([, name]) => name)));
  const unlabelled = [...byName.keys()].filter((name) => !labelled.has(name));
  if (unlabelled.length) throw new Error(`分類索引: 分類 ${unlabelled.join(", ")} not in data/index-labels.json; rerun scripts/fetch-index-labels.mjs`);
  // an extra MOE starts indexing would show twice in the sidebar and be labelled 語音差異
  const overlap = [...labels.rhymes.filter((rhyme) => DIALECT_RHYMES.includes(rhyme)),
    ...labels.tones.filter((tone) => DIALECT_TONES.includes(tone))];
  if (overlap.length) throw new Error(`聲韻調索引: MOE now indexes ${overlap.join(", ")}; drop it from src/index-extras.js`);
  const syllables = syllableRows(entries, labels);
  const isDialectRow = (row) => isDialectSyllable(row[2], row[3]);
  const headwordRows = syllables.filter((row) => !isDialectRow(row));
  const dialectRows = syllables.filter(isDialectRow);
  // the sidebar links every 聲母 / 韻母 / 聲調 (src/browse.js browseNav): none may lead nowhere —
  // MOE's through headword syllables (so a stale MOE list still shows), the extras through
  // 語音差異 syllables. Every syllable is reachable: the splitters throw on anything unlisted.
  const refetch = "rerun scripts/fetch-index-labels.mjs";
  const dropExtra = "drop it from src/index-extras.js";
  const checks = [
    [headwordRows, 1, labels.initials, refetch],
    [headwordRows, 2, labels.rhymes, refetch],
    [headwordRows, 3, labels.tones, refetch],
    [dialectRows, 2, DIALECT_RHYMES, dropExtra],
    [dialectRows, 3, DIALECT_TONES, dropExtra],
  ];
  for (const [rows, index, list, fix] of checks) {
    const used = new Set(rows.map((row) => row[index]));
    const unused = list.filter((value) => !used.has(value));
    if (unused.length) throw new Error(`聲韻調索引: no syllable has ${unused.join(", ")}; ${fix}`);
  }
  return { categories, syllables, patterns: patternRows(entries) };
}

// 疊字索引: [[pattern, [entryId]]] in src/pattern-index.js order, ids in 分類索引 order; 附錄
// left out as in 分類索引
function patternRows(entries) {
  const byPattern = new Map(PATTERNS.map((pattern) => [pattern, []]));
  for (const entry of entries.values()) {
    if (entry.type === "附錄") continue;
    byPattern.get(patternOf(entry.hanzi))?.push({ id: entry.id, type: entry.type, sortKey: sortKey(entry) });
  }
  return PATTERNS.map((pattern) => {
    const items = byPattern.get(pattern);
    // the sidebar links every pattern: none may lead nowhere
    if (!items.length) throw new Error(`疊字索引: no headword has pattern ${pattern}; drop it from src/pattern-index.js`);
    return [pattern, items.sort(byIndexOrder).map((item) => item.id)];
  });
}

// published site root, same as og:url in src/index.html
export const SITE_URL = "https://taigikeyboard.tw/kautian-mirror/";

// home + one ?id= URL per entry; entry pages are client-rendered, so crawlers can't find them by links
export function sitemapXml(entryIds) {
  const urls = [SITE_URL, ...entryIds.map((id) => `${SITE_URL}?id=${id}`)];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => `<url><loc>${url}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
}

const SHEETS = [
  "詞目", "義項", "例句", ...ALT_READING_SHEETS, "異用字", "語音差異", "詞彙比較",
  ...Object.values(RELATION_SHEETS).flat().map(([sheet]) => sheet),
];

export function readSheets(odsPath) {
  const xml = readZipEntry(odsPath, "content.xml").toString("utf8");
  return Object.fromEntries(SHEETS.map((name) => [name, sheetRows(xml, name)]));
}

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const ODS_PATH = join(ROOT, "extension/kautian.ods");
export const COMPARISON_LINKS_PATH = join(ROOT, "data/comparison-links.json");
export const readComparisonLinks = () => JSON.parse(readFileSync(COMPARISON_LINKS_PATH, "utf8"));
// MOE category tree + 聲母 / 韻母 order, scraped by scripts/fetch-index-labels.mjs
export const INDEX_LABELS_PATH = join(ROOT, "data/index-labels.json");
export const readIndexLabels = () => JSON.parse(readFileSync(INDEX_LABELS_PATH, "utf8"));
// search index produced by extension/scripts/build-data.mjs (copied into dist/ by esbuild.config.mjs)
export const SEARCH_INDEX_PATH = join(ROOT, "extension/data/kautian.min.json");

function main() {
  const distDir = join(ROOT, "dist");
  const outDir = join(distDir, ENTRIES_DIR);
  const t0 = performance.now();
  const entries = buildEntries(readSheets(ODS_PATH), readComparisonLinks());
  for (const entry of entries.values()) entry.audio = existsSync(join(distDir, audioPath(entry.id)));
  const buckets = shardEntries(entries);

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  let rawBytes = 0;
  let gzipBytes = 0;
  let largestGzip = 0;
  for (const [bucket, shard] of buckets) {
    const json = serializeShard(shard);
    writeFileSync(join(distDir, shardPath(bucket)), json);
    const size = gzipSync(json).length;
    rawBytes += Buffer.byteLength(json);
    gzipBytes += size;
    largestGzip = Math.max(largestGzip, size);
  }
  writeFileSync(join(distDir, "sitemap.xml"), sitemapXml([...entries.keys()].sort((a, b) => a - b)));
  const examples = exampleRows(entries);
  writeFileSync(join(distDir, EXAMPLES_PATH), JSON.stringify(examples));
  writeFileSync(join(distDir, DEFINITIONS_PATH), JSON.stringify(definitionRows(entries)));
  writeFileSync(join(distDir, BROWSE_PATH), JSON.stringify(browseData(entries, readIndexLabels())));
  const withoutSenses = [...entries.values()].filter((e) => !e.senses.length).length;
  const withAudio = [...entries.values()].filter((e) => e.audio).length;
  console.log([
    `entries: ${entries.size} (without senses: ${withoutSenses}, with audio: ${withAudio}) in ${buckets.size} shards`,
    `raw ${(rawBytes / 1048576).toFixed(2)} MB, gzip ${(gzipBytes / 1048576).toFixed(2)} MB, ` +
      `largest shard gzip ${(largestGzip / 1024).toFixed(0)} KB`,
    `examples: ${examples.length}`,
    `build time: ${(performance.now() - t0).toFixed(0)} ms`,
  ].join("\n"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
