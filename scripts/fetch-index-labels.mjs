// 分類索引 / 聲韻調索引 labels the open data lacks: the 23 parent category names with MOE's
// sub-category ids (the ODS 分類 column holds only sub-category names), and MOE's order of the
// 18 聲母, the 韻母 and the 聲調 (the sidebar lists them as the 聲韻調索引). Read off the two official index pages once and commit
// data/index-labels.json; rerun if MOE changes either index (build-entries fails loudly on a
// 分類 name or a syllable the labels do not cover).
// The official cert has expired before; if fetch fails on TLS, rerun with
// NODE_TLS_REJECT_UNAUTHORIZED=0 (read-only public pages).
import { writeFileSync } from "node:fs";
import { INDEX_LABELS_PATH } from "./build-entries.mjs";
import { text } from "./fetch-comparisons.mjs";

const BASE = "https://sutian.moe.edu.tw/zh-hant";

async function page(path) {
  const response = await fetch(`${BASE}${path}`);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${BASE}${path}`);
  const html = await response.text();
  // the sidebar repeats the index; only the main column is read
  const main = html.indexOf('id="main"');
  if (main < 0) throw new Error(`no main column in ${BASE}${path}: page layout changed, update this script`);
  return html.slice(main);
}

// [[parent, [[moeId, name]]]] in page order; a parent heading carries title="<parent>索引標題"
function parseCategories(html) {
  const groups = [];
  for (const match of html.matchAll(/title="([^"]+)索引標題"|href="\/zh-hant\/hunlui\/(\d+)\/"[^>]*>([\s\S]*?)<\/a>/g)) {
    if (match[1]) groups.push([match[1], []]);
    else groups.at(-1)[1].push([Number(match[2]), text(match[3])]);
  }
  return groups;
}

// link targets under one /siannuntiau/<kind>/ prefix, page order, deduplicated
const codes = (html, kind) =>
  [...new Set([...html.matchAll(new RegExp(`href="/zh-hant/siannuntiau/${kind}/([^/"]+)/"`, "g"))]
    .map((match) => decodeURIComponent(match[1])))];

const categories = parseCategories(await page("/hunlui/"));
const phonology = await page("/siannuntiau/");
// 零聲母 links as "ling"; the site keeps it as the empty initial
const initials = codes(phonology, "siann").filter((code) => code !== "ling");
const rhymes = codes(phonology, "un");
const tones = codes(phonology, "tiau").map(Number);
if (categories.length !== 23 || initials.length !== 17 || !rhymes.length || !tones.length) {
  throw new Error(`unexpected index shape: ${categories.length} categories, ${initials.length} initials, ` +
    `${rhymes.length} rhymes, ${tones.length} tones; check the official pages and update this script`);
}
// one category group per line, so a MOE change shows up as a readable diff
writeFileSync(INDEX_LABELS_PATH, [
  '{"categories": [',
  categories.map((group) => JSON.stringify(group)).join(",\n"),
  `], "initials": ${JSON.stringify(initials)},`,
  `"rhymes": ${JSON.stringify(rhymes)},`,
  `"tones": ${JSON.stringify(tones)}}`,
  "",
].join("\n"));
console.log(`categories: ${categories.length} groups, ${categories.flatMap(([, subs]) => subs).length} ` +
  `sub-categories; initials: ${initials.length} + 零聲母; rhymes: ${rhymes.length}; tones: ${tones.length}`);
