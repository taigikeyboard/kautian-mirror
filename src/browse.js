// 分類索引 / 聲韻調索引 / 疊字索引: the sidebar links (data/index-labels.json, the 語音差異-only
// 韻母 / 聲調 of src/index-extras.js, the patterns of src/pattern-index.js) and the pages they open
// in the main column (data/browse.json, see build-entries browseData).
// URLs: ?lui=<MOE id>, ?siann= / ?un= / ?tiau=, ?tiap=<pattern>.
import { el, entryHref, resultRow, rowList, searchHref } from "./render.js";
import { DIALECT_RHYMES, DIALECT_TONES } from "./index-extras.js";
import { PATTERNS } from "./pattern-index.js";

// the empty initial's label and URL value (MOE links 零聲母 as ling too)
const ZERO_INITIAL = "ling";
const ZERO_INITIAL_LABEL = "零聲母";
const initialLabel = (initial) => initial || ZERO_INITIAL_LABEL;
const initialValue = (initial) => initial || ZERO_INITIAL;

// the index page a URL names, or null for any other page
export function browseRoute(params) {
  if (params.has("lui")) return { lui: Number(params.get("lui")) };
  if (params.has("tiap")) return { tiap: params.get("tiap") };
  for (const kind of ["siann", "un", "tiau"]) {
    if (params.has(kind)) return { kind, value: params.get(kind) };
  }
  return null;
}

function linkList(className, links) {
  const list = el("div", className);
  for (const [label, href] of links) {
    const link = el("a", "", label);
    link.href = href;
    list.append(link);
  }
  return list;
}

// sidebar contents: the 分類 under their 大類 labels (not foldable), the 聲母 / 韻母 / 聲調
// (MOE's lists plus the 語音差異-only ones), and the 疊字 patterns
export function browseNav({ categories, initials, rhymes: moeRhymes, tones: moeTones }) {
  const rhymes = [...moeRhymes, ...DIALECT_RHYMES];
  const tones = [...moeTones, ...DIALECT_TONES].sort((a, b) => a - b);
  const categoryLinks = document.createDocumentFragment();
  for (const [parent, subs] of categories) {
    categoryLinks.append(el("div", "index-nav-label", parent),
      linkList("index-links", subs.map(([moeId, name]) => [name, `?lui=${moeId}`])));
  }
  const phonology = document.createDocumentFragment();
  phonology.append(
    el("div", "index-nav-label", "聲母"),
    linkList("index-links", [...initials, ""].map((initial) => [initialLabel(initial), `?siann=${initialValue(initial)}`])),
    el("div", "index-nav-label", "韻母"),
    linkList("index-links", rhymes.map((rhyme) => [rhyme, `?un=${encodeURIComponent(rhyme)}`])),
    el("div", "index-nav-label", "聲調"),
    linkList("index-links", tones.map((tone) => [`第${tone}調`, `?tiau=${tone}`])));
  const patternLinks = linkList("index-links", PATTERNS.map((pattern) => [pattern, `?tiap=${pattern}`]));
  return { categoryLinks, phonology, patternLinks };
}

// a page of entry rows; rowsFor(ids): engine result rows for the entry ids, in the ids' order
function entryListPage(title, ids, rowsFor) {
  const frag = document.createDocumentFragment();
  frag.append(el("h2", "index-title", title), rowList(rowsFor(ids).map(resultRow)));
  return { node: frag, title };
}

function categoryPage(categories, moeId, rowsFor) {
  const sub = categories.flatMap(([, subs]) => subs).find(([id]) => id === moeId);
  return sub ? entryListPage(sub[1], sub[2], rowsFor) : null;
}

function patternPage(patterns, pattern, rowsFor) {
  const row = patterns.find(([name]) => name === pattern);
  return row ? entryListPage(`疊字 ${pattern}`, row[1], rowsFor) : null;
}

// a character goes straight to its entry; one spelled the same for several entries (巴 pa: the
// word and the surname) to a 字=音 search listing them
const charHref = (hanzi, reading, ids) => (ids.length === 1 ? entryHref(ids[0]) : searchHref(`${hanzi}=${reading}`));

function syllableRow([reading, , , , chars]) {
  const row = el("div", "syllable-row");
  row.append(el("span", "syllable-reading", reading),
    linkList("syllable-chars", chars.map(([hanzi, ids]) => [hanzi, charHref(hanzi, reading, ids)])));
  return row;
}

// every syllable with one 聲母 / 韻母 / 聲調, grouped by the part the page does not fix
// (a 聲母 page by 韻母, the others by 聲母). 語音差異 syllables list on every page they fit; the
// pages of the 韻母 / 聲調 MOE does not index (all 語音差異) say so.
function syllablePage(syllables, { kind, value }) {
  const page = {
    siann: { matches: (s) => initialValue(s[1]) === value, groupOf: (s) => s[2],
      title: (s) => (s[1] ? `聲母 ${s[1]}` : ZERO_INITIAL_LABEL) },
    un: { matches: (s) => s[2] === value, groupOf: (s) => initialLabel(s[1]), title: () => `韻母 ${value}` },
    tiau: { matches: (s) => String(s[3]) === value, groupOf: (s) => initialLabel(s[1]), title: () => `第${value}調` },
  }[kind];
  const isDialectPage = (kind === "un" && DIALECT_RHYMES.includes(value)) ||
    (kind === "tiau" && DIALECT_TONES.includes(Number(value)));
  const rows = syllables.filter(page.matches);
  if (!rows.length) return null;
  const title = page.title(rows[0]);
  const frag = document.createDocumentFragment();
  frag.append(el("h2", "index-title", title));
  if (isDialectPage) frag.append(el("p", "index-note", "音讀來自詞目的「語音差異」"));
  let group = null;
  for (const syllable of rows) {
    if (page.groupOf(syllable) !== group) {
      group = page.groupOf(syllable);
      frag.append(el("h3", "index-group", group));
    }
    frag.append(syllableRow(syllable));
  }
  return { node: frag, title };
}

// { node, title } for the route, or null when it names nothing (unknown category, syllable part or pattern)
export function browsePage(route, { categories, syllables, patterns }, rowsFor) {
  if (route.lui !== undefined) return categoryPage(categories, route.lui, rowsFor);
  if (route.tiap !== undefined) return patternPage(patterns, route.tiap, rowsFor);
  return syllablePage(syllables, route);
}
