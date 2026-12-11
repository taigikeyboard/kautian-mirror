// 分類索引 / 聲韻調索引 pages (data/browse.json, see build-entries browseData), shown in the
// main column. URLs: ?index=hunlui, ?lui=<MOE id>, ?index=siannuntiau, ?siann= / ?un= / ?tiau=.
import { el, entryHref, resultRow, rowList, searchHref } from "./render.js";

const CATEGORY_INDEX = "分類索引";
const PHONOLOGY_INDEX = "聲韻調索引";
// the empty initial's label and URL value (MOE links 零聲母 as ling too)
const ZERO_INITIAL = "ling";
const ZERO_INITIAL_LABEL = "零聲母";

// the index page a URL names, or null for any other page
export function browseRoute(params) {
  if (params.has("index")) return { index: params.get("index") };
  if (params.has("lui")) return { lui: Number(params.get("lui")) };
  for (const kind of ["siann", "un", "tiau"]) {
    if (params.has(kind)) return { kind, value: params.get(kind) };
  }
  return null;
}

function linkList(className, links) {
  const nav = el("div", className);
  for (const [label, href] of links) {
    const link = el("a", "", label);
    link.href = href;
    nav.append(link);
  }
  return nav;
}

// page heading with a way back to the index it belongs to
function pageHead(title, parent) {
  const head = el("div", "index-head");
  if (parent) {
    const [label, href] = parent;
    const crumb = el("a", "index-crumbs", label);
    crumb.href = href;
    head.append(crumb);
  }
  head.append(el("h2", "index-title", title));
  return head;
}

function categoryTree(categories) {
  const frag = document.createDocumentFragment();
  frag.append(pageHead(CATEGORY_INDEX));
  for (const [parent, subs] of categories) {
    frag.append(el("h3", "index-group", parent),
      linkList("index-links", subs.map(([moeId, name]) => [name, `?lui=${moeId}`])));
  }
  return frag;
}

// rowsFor(ids): engine result rows for the entry ids, in the ids' order
function categoryPage(categories, moeId, rowsFor) {
  const sub = categories.flatMap(([, subs]) => subs).find(([id]) => id === moeId);
  if (!sub) return null;
  const [, name, ids] = sub;
  const frag = document.createDocumentFragment();
  frag.append(pageHead(name, [CATEGORY_INDEX, "?index=hunlui"]), el("p", "index-count", `${ids.length} 筆`),
    rowList(rowsFor(ids).map(resultRow)));
  return { node: frag, title: name };
}

const initialLabel = (initial) => initial || ZERO_INITIAL_LABEL;
const initialValue = (initial) => initial || ZERO_INITIAL;

function phonologyTree({ initials, rhymes, tones }) {
  const frag = document.createDocumentFragment();
  frag.append(pageHead(PHONOLOGY_INDEX),
    el("h3", "index-group", "聲母"),
    linkList("index-links", initials.map((initial) => [initialLabel(initial), `?siann=${initialValue(initial)}`])),
    el("h3", "index-group", "韻母"),
    linkList("index-links", rhymes.map((rhyme) => [rhyme, `?un=${encodeURIComponent(rhyme)}`])),
    el("h3", "index-group", "聲調"),
    linkList("index-links", tones.map((tone) => [`第${tone}調`, `?tiau=${tone}`])));
  return frag;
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
// (a 聲母 page by 韻母, the others by 聲母)
function syllablePage(syllables, { kind, value }) {
  const page = {
    siann: { matches: (s) => initialValue(s[1]) === value, groupOf: (s) => s[2],
      title: (s) => (s[1] ? `聲母 ${s[1]}` : ZERO_INITIAL_LABEL) },
    un: { matches: (s) => s[2] === value, groupOf: (s) => initialLabel(s[1]), title: () => `韻母 ${value}` },
    tiau: { matches: (s) => String(s[3]) === value, groupOf: (s) => initialLabel(s[1]), title: () => `第${value}調` },
  }[kind];
  const rows = syllables.filter(page.matches);
  if (!rows.length) return null;
  const title = page.title(rows[0]);
  const frag = document.createDocumentFragment();
  frag.append(pageHead(title, [PHONOLOGY_INDEX, "?index=siannuntiau"]));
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

// { node, title } for the route, or null when it names nothing (unknown index, category or syllable part)
export function browsePage(route, { categories, initials, rhymes, tones, syllables }, rowsFor) {
  if (route.index === "hunlui") return { node: categoryTree(categories), title: CATEGORY_INDEX };
  if (route.index === "siannuntiau") return { node: phonologyTree({ initials, rhymes, tones }), title: PHONOLOGY_INDEX };
  if (route.lui !== undefined) return categoryPage(categories, route.lui, rowsFor);
  if (route.kind) return syllablePage(syllables, route);
  return null;
}
