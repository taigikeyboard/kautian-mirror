// DOM builders for result rows, the result list, and entry pages (textContent only).
import { playButton } from "./audio.js";
import { entryActions } from "./entry-actions.js";

export const entryHref = (id) => `?id=${id}`;
// mode: one of SEARCH_MODES' keys; "" (全部) stays out of the URL
export const searchHref = (query, mode = "") =>
  `?q=${encodeURIComponent(query)}${mode ? `&mode=${mode}` : ""}`;

// results-page search types, after the official site's 用臺灣台語查詞目 / 查用例 / 用華語查用例
// (its 用華語查全文 needs a definition index the site does not ship)
export const SEARCH_MODES = { "": "全部", entry: "詞目", taigi: "台語例句", mandarin: "華語例句" };

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// a reading's 台羅, then POJ (when it differs) and 方音符號; poj / tps classes: hidden by
// the 白話字 / 方音符號 settings (styles.css)
function romanSpans(tl, poj, tps) {
  const spans = [el("span", "", tl)];
  if (poj && poj !== tl) spans.push(el("span", "poj", poj));
  if (tps) spans.push(el("span", "tps", tps));
  return spans;
}

// match hint naming the headword form a typed form replaced (engine matchedVia): the headword
// reading for a 又唸作-type / 語音差異 hit, hanzi + 台羅 for 詞彙比較, the 正字 for 異用字;
// kind class: the reading hint is hidden in the dropdown by its 選單顯示 switch (styles.css)
function viaHint({ kind, text, tl, poj, tps }) {
  const hint = el("span", `row-via ${kind}`);
  if (kind === "reading" || kind === "dialect") hint.append(...romanSpans(text, poj, tps));
  else hint.textContent = tl ? `${text} ${tl}` : text;
  return hint;
}

// res: engine result { id, hanzi, tl, poj, tps, gloss, via }
export function resultRow(res) {
  const row = el("a", "row");
  row.href = entryHref(res.id);
  row.append(el("span", "row-hanzi", res.hanzi), el("span", "row-roman", res.tl));
  // poj / tps classes: hidden by the 白話字 / 方音符號 settings (styles.css)
  if (res.poj && res.poj !== res.tl) row.append(el("span", "row-roman poj", res.poj));
  if (res.tps) row.append(el("span", "row-roman tps", res.tps));
  if (res.via) row.append(viaHint(res.via));
  // source 華語釋義, ellipsized by CSS: tells look-alike rows apart (five 東區 Tang-khu)
  if (res.gloss) row.append(el("span", "row-gloss", res.gloss));
  return row;
}

const RETRY_LABEL = "閣試一擺";
const RETRY_SVG = `<svg viewBox="0 0 20 20" aria-hidden="true">
  <path d="M15.5 10a5.5 5.5 0 1 1-1.6-3.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M14.5 2.75V6.5h-3.75" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

// message text stays; the retry action is an icon button
export function statusView(text, retry) {
  const box = el("p", "status", text);
  if (retry) {
    const button = el("button", "retry");
    button.type = "button";
    button.title = RETRY_LABEL;
    button.setAttribute("aria-label", RETRY_LABEL);
    button.innerHTML = RETRY_SVG;
    button.addEventListener("click", retry);
    box.append(button);
  }
  return box;
}

// spinner; the card holding it shows only after a short delay (CSS), so fast loads don't flash
export function loadingView() {
  const spinner = el("div", "loading");
  spinner.setAttribute("role", "status");
  spinner.setAttribute("aria-label", "載入中");
  return spinner;
}

// engine query() error message
const regexErrorText = (error) =>
  error === "too-long" ? "正規表達式傷長（上濟 64 字）" : "正規表達式無正確";

// example: { entryId, hanzi, tl, mandarin } from example-search.js; opens its entry
// isCompact: dropdown row, the sentence alone on one ellipsized line
export function exampleRow(example, { isCompact = false } = {}) {
  const row = el("a", isCompact ? "row example-row compact" : "row example-row");
  row.href = entryHref(example.entryId);
  row.append(el("span", "ex-hanzi", example.hanzi));
  if (isCompact) return row;
  row.append(el("span", "ex-roman", example.tl));
  if (example.mandarin) row.append(el("span", "ex-zh", example.mandarin));
  return row;
}

// sidebar 收藏 rows (bookmarks.js items, newest first); the open entry is marked current
export function bookmarkRows(items, currentId) {
  return items.map(({ id, hanzi, tl }) => {
    const row = el("a", "bookmark");
    row.href = entryHref(id);
    if (id === currentId) row.setAttribute("aria-current", "page");
    row.append(el("span", "bookmark-hanzi", hanzi), el("span", "bookmark-tl", tl));
    return row;
  });
}

function rowList(rows) {
  const list = el("ul", "results");
  for (const row of rows) {
    const item = el("li");
    item.append(row);
    list.append(item);
  }
  return list;
}

// filter links above the dropdown's rows (reading-filter.js; suggest.js filters in place).
// Presentational: it sits inside the listbox
export function filterLinks({ options, current }) {
  const nav = el("div", "filter-links");
  nav.setAttribute("role", "presentation");
  for (const { label, query } of options) {
    const link = el("a", "", label);
    link.href = searchHref(query);
    link.dataset.query = query;
    if (query === current) link.setAttribute("aria-current", "true");
    nav.append(link);
  }
  return nav;
}

// the results page's type links (main.js keeps the bar under the search box); current: a mode key
export function searchModeLinks(query, current) {
  return Object.entries(SEARCH_MODES).map(([mode, label]) => {
    const link = el("a", "", label);
    link.href = searchHref(query, mode);
    if (mode === current) link.setAttribute("aria-current", "true");
    return link;
  });
}

// examples: 例句 hits listed under the headword results (empty until data/examples.json loads);
// isExamplesOnly: a 台語例句 / 華語例句 page, where the 例句 label would only repeat the type
export function resultsView(query, { results, error }, examples = [], { isExamplesOnly = false } = {}) {
  if (error) return statusView(regexErrorText(error));
  if (!results.length && !examples.length) return statusView(`「${query}」揣無`);
  const frag = document.createDocumentFragment();
  if (results.length) frag.append(rowList(results.map(resultRow)));
  if (examples.length && !isExamplesOnly) frag.append(el("h2", "results-heading", "例句"));
  if (examples.length) frag.append(rowList(examples.map((example) => exampleRow(example))));
  return frag;
}

// 【詞】 cross-references inside definitions become search links
const CROSS_REF_RE = /【([^】]+)】/g;

function definitionNode(text) {
  const node = el("p", "def");
  let last = 0;
  for (const match of text.matchAll(CROSS_REF_RE)) {
    node.append(text.slice(last, match.index), "【");
    const link = el("a", "", match[1]);
    link.href = searchHref(match[1]);
    node.append(link, "】");
    last = match.index + match[0].length;
  }
  node.append(text.slice(last));
  return node;
}

function relationLinks(relations) {
  const dd = el("dd", "relation-list");
  for (const [entryId, label, poj, tps] of relations) {
    let target = el("span", "", label);
    if (entryId !== null) {
      target = el("a", "", label);
      target.href = entryHref(entryId);
    }
    // one target per line; a target with readings shows them like a 語音差異 reading
    const item = el("div", "relation-item");
    item.append(poj || tps ? readingSet(target, poj, tps) : target);
    dd.append(item);
  }
  return dd;
}

function relationsList(synonyms = [], antonyms = []) {
  if (!synonyms.length && !antonyms.length) return null;
  const dl = el("dl", "relations");
  if (synonyms.length) dl.append(el("dt", "", "近義"), relationLinks(synonyms));
  if (antonyms.length) dl.append(el("dt", "", "反義"), relationLinks(antonyms));
  return dl;
}

function readingsLine(entry) {
  const line = el("p", "readings");
  const tl = el("span", "reading-tl");
  // source marks shown verbatim, where the dictionary data puts them
  if (entry.readingMark) tl.append(el("span", "mark", `【${entry.readingMark}】`));
  tl.append(entry.tl.join(" / "));
  // official site places the play icon right after the romanization
  if (entry.audio) tl.append(playButton(entry.id));
  line.append(tl);
  // site UI labels, not source text: POJ and 方音符號 are converted from 台羅
  if (entry.poj) line.append(altReading("POJ:", entry.poj, "poj"));
  if (entry.tps) line.append(altReading("TPS:", entry.tps, "tps"));
  return line;
}

function altReading(label, readings, kind) {
  const span = el("span", `reading-alt ${kind}`);
  span.append(el("span", "reading-label", label), readings.join(" / "));
  return span;
}

// table cell for a 語音差異 / 詞彙比較 reading: source 台羅, then converted POJ (when it
// differs) and 方音符號, unlabeled like the search result rows
// head node, then grey POJ / 方音符號 kept together on one wrapping line
function readingSet(head, poj, tps) {
  const set = el("span", "reading-set");
  set.append(head);
  if (poj) set.append(el("span", "reading-alt poj", poj));
  if (tps) set.append(el("span", "reading-alt tps", tps));
  return set;
}

function readingCell(tl, poj, tps) {
  const td = el("td");
  td.append(readingSet(el("span", "", tl), poj, tps));
  return td;
}

// 語音差異: accent → reading rows, as the official table lists them
function dialectTable(dialectReadings) {
  const dd = el("dd");
  const table = el("table", "dialects");
  const body = el("tbody");
  for (const [accent, readings] of dialectReadings) {
    readings.forEach((reading, i) => {
      const row = el("tr");
      if (i === 0) {
        const th = el("th", "", accent);
        th.rowSpan = readings.length;
        row.append(th);
      }
      row.append(readingCell(...reading));
      body.append(row);
    });
  }
  table.append(body);
  dd.append(table);
  return dd;
}

// 詞彙比較: one table per 華語詞目, accent cells spanning their word rows, as the official site
function comparisonTables(comparisons) {
  const dd = el("dd");
  for (const { mandarin, rows } of comparisons) {
    const table = el("table", "comparison");
    table.append(el("caption", "", `華語詞目：${mandarin}`));
    const head = el("thead");
    const headRow = el("tr");
    for (const label of ["腔", "詞彙", "音讀"]) headRow.append(el("th", "", label));
    head.append(headRow);
    table.append(head);
    const body = el("tbody");
    rows.forEach(([accent, hanzi, ...reading], i) => {
      const row = el("tr");
      if (accent !== rows[i - 1]?.[0]) {
        const th = el("th", "", accent);
        th.scope = "rowgroup";
        let span = 1;
        while (rows[i + span]?.[0] === accent) span++;
        th.rowSpan = span;
        row.append(th);
      }
      row.append(el("td", "", hanzi), readingCell(...reading));
      body.append(row);
    });
    table.append(body);
    dd.append(table);
  }
  return dd;
}

// facts: [term, text | <dd>] rows, in the official site's order
function factsList(entry) {
  const facts = (entry.altReadings || []).map(([kind, readings]) => [kind, readings.join("、")]);
  if (entry.variants?.length) facts.push(["異用字", entry.variants.join("、")]);
  if (entry.seeAlso?.length) facts.push(["又見音", relationLinks(entry.seeAlso)]);
  // 附錄 entries carry their appendix listing in the category column; the official site labels it 附錄
  if (entry.category) facts.push([entry.type === "附錄" ? "附錄" : "分類", entry.category.replaceAll(",", "、")]);
  if (entry.synonyms?.length) facts.push(["近義", relationLinks(entry.synonyms)]);
  if (entry.antonyms?.length) facts.push(["反義", relationLinks(entry.antonyms)]);
  if (entry.dialectReadings?.length) facts.push(["語音差異", dialectTable(entry.dialectReadings)]);
  if (entry.comparisons?.length) facts.push(["詞彙比較", comparisonTables(entry.comparisons)]);
  if (!facts.length) return null;
  const dl = el("dl", "facts");
  for (const [term, value] of facts) {
    dl.append(el("dt", "", term), typeof value === "string" ? el("dd", "", value) : value);
  }
  return dl;
}

// number: 1-based sense number, or null when the entry has a single sense
function senseItem(sense, number) {
  const item = el("li", "sense");
  const head = el("div", "sense-head");
  const label = [number, sense.pos].filter(Boolean).join("  ");
  if (label) head.append(el("span", "pos", label));
  head.append(definitionNode(sense.definition || ""));
  item.append(head);
  if (sense.examples?.length) {
    const list = el("ul", "examples");
    for (const [hanzi, tl, mandarin, poj, tps] of sense.examples) {
      const example = el("li", "example");
      example.append(el("div", "ex-hanzi", hanzi), el("div", "ex-roman", tl));
      // poj / tps classes: hidden by the 白話字 / 方音符號 settings (styles.css)
      if (poj) example.append(el("div", "ex-roman poj", poj));
      if (tps) example.append(el("div", "ex-roman tps", tps));
      if (mandarin) example.append(el("div", "ex-zh", mandarin));
      list.append(example);
    }
    item.append(list);
  }
  const relations = relationsList(sense.synonyms, sense.antonyms);
  if (relations) item.append(relations);
  return item;
}

// bookmarks: createBookmarks() store, for the header's 收藏 button
export function entryView(entry, bookmarks) {
  const article = el("article", "entry");
  const head = el("header", "entry-head");
  const hanzi = el("h1", "entry-hanzi", entry.hanzi);
  if (entry.isSubstitute) hanzi.append(el("span", "mark", "【替】"));
  head.append(entryActions(entry, bookmarks), hanzi, readingsLine(entry), el("p", "entry-meta", entry.type));
  article.append(head);

  if (entry.senses?.length) {
    const list = el("ol", "senses");
    const isNumbered = entry.senses.length > 1;
    entry.senses.forEach((sense, i) => list.append(senseItem(sense, isNumbered ? i + 1 : null)));
    article.append(list);
  }
  const facts = factsList(entry);
  if (facts) article.append(facts);
  return article;
}
