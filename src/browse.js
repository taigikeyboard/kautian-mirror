// 分類索引 / 聲韻調索引 / 疊字索引: the sidebar links (data/index-labels.json, the 語音差異-only
// 韻母 / 聲調 of src/index-extras.js, the patterns of src/pattern-index.js) and the pages they open
// in the main column (data/browse.json, see build-entries browseData).
// URLs: ?lui=<MOE id>, ?tiap=<pattern>, and any of ?siann= / ?un= / ?tiau= combined
// (?siann=p&un=a), with &all=1 for the whole list of one part.
import { el, entryHref, resultRow, rowList, searchHref } from "./render.js";
import { DIALECT_RHYMES, DIALECT_TONES } from "./index-extras.js";
import { PATTERNS } from "./pattern-index.js";
import indexLabels from "../data/index-labels.json" with { type: "json" };

// the empty initial's label and URL value (MOE links 零聲母 as ling too)
const ZERO_INITIAL = "ling";
const ZERO_INITIAL_LABEL = "零聲母";
const initialLabel = (initial) => initial || ZERO_INITIAL_LABEL;
const initialValue = (initial) => initial || ZERO_INITIAL;

// syllable parts in URL and title order; each one's value in a browse.json syllable row
// [reading, initial, rhyme, tone, chars], and its page title
const SYLLABLE_PARTS = ["siann", "un", "tiau"];
const PART_VALUE = { siann: (s) => initialValue(s[1]), un: (s) => s[2], tiau: (s) => String(s[3]) };
const PART_TITLE = {
  siann: (value) => (value === ZERO_INITIAL ? ZERO_INITIAL_LABEL : `聲母 ${value}`),
  un: (value) => `韻母 ${value}`,
  tiau: (value) => `第${value}調`,
};

// ?siann=p&un=a for { siann: "p", un: "a" }, parts in SYLLABLE_PARTS order
const syllableHref = (parts) =>
  `?${SYLLABLE_PARTS.filter((kind) => kind in parts).map((kind) => `${kind}=${encodeURIComponent(parts[kind])}`).join("&")}`;

// the index page a URL names, or null for any other page
export function browseRoute(params) {
  if (params.has("lui")) return { lui: Number(params.get("lui")) };
  if (params.has("tiap")) return { tiap: params.get("tiap") };
  const parts = Object.fromEntries(SYLLABLE_PARTS.filter((kind) => params.has(kind)).map((kind) => [kind, params.get(kind)]));
  const count = Object.keys(parts).length;
  // &all=1 means something on a one-part page only; a combined page is a whole list already
  return count ? { parts, all: count === 1 && params.has("all") } : null;
}

// a route's URL parameters, as the sidebar links spell them (marking the open page's links)
export const routeParams = (route) => new URLSearchParams(route.parts ?? route);

// MOE's 韻母 then the 語音差異-only ones: sidebar order and 韻母 chip order
const RHYMES = [...indexLabels.rhymes, ...DIALECT_RHYMES];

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
export function browseNav() {
  const { categories, initials } = indexLabels;
  const tones = [...indexLabels.tones, ...DIALECT_TONES].sort((a, b) => a - b);
  const categoryLinks = document.createDocumentFragment();
  for (const [parent, subs] of categories) {
    categoryLinks.append(el("div", "index-nav-label", parent),
      linkList("index-links", subs.map(([moeId, name]) => [name, `?lui=${moeId}`])));
  }
  const phonology = document.createDocumentFragment();
  phonology.append(
    el("div", "index-nav-label", "聲母"),
    linkList("index-links", [...initials, ""].map((initial) => [initialLabel(initial), syllableHref({ siann: initialValue(initial) })])),
    el("div", "index-nav-label", "韻母"),
    linkList("index-links", RHYMES.map((rhyme) => [rhyme, syllableHref({ un: rhyme })])),
    el("div", "index-nav-label", "聲調"),
    linkList("index-links", tones.map((tone) => [`第${tone}調`, syllableHref({ tiau: tone })])));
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

// one part's page, as on MOE: the part it combines with as chips, each opening the two-part list,
// then a link to the whole list. Per page kind: the chip part, its noun, its chip order, and the
// chip label from a sample syllable — plain 韻母 on a 聲母 page; elsewhere with the tone mark
// (the sample's reading less its 聲母: pā → ā)
const withToneMark = ([reading, initial]) => reading.slice(initial.length);
const CHIP = {
  siann: { part: "un", noun: "韻母", order: (rhyme) => RHYMES.indexOf(rhyme), label: (s) => s[2] },
  un: { part: "tiau", noun: "聲調", order: Number, label: withToneMark },
  tiau: { part: "un", noun: "韻母", order: (rhyme) => RHYMES.indexOf(rhyme), label: withToneMark },
};
const allTitle = (title) => `所有的${title}`;

function chipPage(rows, kind, value, title) {
  const chip = CHIP[kind];
  const samples = new Map();
  for (const syllable of rows) {
    const chipValue = PART_VALUE[chip.part](syllable);
    if (!samples.has(chipValue)) samples.set(chipValue, syllable);
  }
  const chips = [...samples].sort(([a], [b]) => chip.order(a) - chip.order(b)).map(([chipValue, sample]) =>
    [chip.label(sample), syllableHref({ [kind]: value, [chip.part]: chipValue })]);
  const frag = document.createDocumentFragment();
  frag.append(el("p", "index-summary", `符合「${title}」的字詞攏總${chips.length}種${chip.noun}`),
    linkList("syllable-chips", chips));
  const all = el("a", "index-all", allTitle(title));
  all.href = `${syllableHref({ [kind]: value })}&all=1`;
  frag.append(all);
  return frag;
}

// syllable rows; one part's whole list (&all=1) grouped by the part it does not fix (a 聲母 page
// by 韻母, the others by 聲母), a two- or three-part list as is
function syllableList(rows, kinds) {
  const groupOf = kinds.length > 1 ? null : kinds[0] === "siann" ? (s) => s[2] : (s) => initialLabel(s[1]);
  const frag = document.createDocumentFragment();
  let group = null;
  for (const syllable of rows) {
    if (groupOf && groupOf(syllable) !== group) {
      group = groupOf(syllable);
      frag.append(el("h3", "index-group", group));
    }
    frag.append(syllableRow(syllable));
  }
  return frag;
}

// the syllables with the route's parts: chips for one part, else the list. 語音差異 syllables list
// on every page they fit; pages of a 韻母 / 聲調 MOE does not index (all 語音差異) say so.
function syllablePage(syllables, { parts, all }) {
  const kinds = SYLLABLE_PARTS.filter((kind) => kind in parts);
  const rows = syllables.filter((syllable) => kinds.every((kind) => PART_VALUE[kind](syllable) === parts[kind]));
  if (!rows.length) return null;
  const title = kinds.map((kind) => PART_TITLE[kind](parts[kind])).join(" ");
  const pageTitle = all ? allTitle(title) : title;
  const frag = document.createDocumentFragment();
  frag.append(el("h2", "index-title", pageTitle));
  if (DIALECT_RHYMES.includes(parts.un) || DIALECT_TONES.includes(Number(parts.tiau))) {
    frag.append(el("p", "index-note", "音讀來自詞目的「語音差異」"));
  }
  frag.append(kinds.length === 1 && !all ? chipPage(rows, kinds[0], parts[kinds[0]], title) : syllableList(rows, kinds));
  return { node: frag, title: pageTitle };
}

// { node, title } for the route, or null when it names nothing (unknown category, syllable part or
// pattern)
export function browsePage(route, { categories, syllables, patterns }, rowsFor) {
  if (route.lui !== undefined) return categoryPage(categories, route.lui, rowsFor);
  if (route.tiap !== undefined) return patternPage(patterns, route.tiap, rowsFor);
  return syllablePage(syllables, route);
}
