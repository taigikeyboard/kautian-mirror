// App entry: URL routing (?q= / ?id= / index pages), lazy data loading, search-as-you-type.
import { TIER, createEngine } from "../extension/src/search/engine.js";
import { CONFIG } from "../extension/src/content/config.js";
import { createRecency } from "../extension/src/content/recency.js";
import { visibleResults } from "../extension/src/content/settings.js";
import { createSuggest } from "./suggest.js";
import { bookmarkRows, entryView, loadingView, resultsView, searchHref, statusView } from "./render.js";
import { createBookmarks } from "./bookmarks.js";
import { createExampleSearch } from "./example-search.js";
import { MATCH, createFullTextSearch } from "./fulltext-search.js";
import { DEFINITIONS_PATH, EXAMPLES_PATH, BROWSE_PATH, INDEX_PATH, bucketOf, shardPath } from "./data-paths.js";
import { browseNav, browsePage, browseRoute, routeParams } from "./browse.js";
import { initSettings } from "./settings.js";
import { initSidebar } from "./sidebar.js";
import { allOnly, filterChoices } from "./reading-filter.js";

const RESULTS_LIMIT = 200;
const EXAMPLES_LIMIT = 5;
const SUGGEST_EXAMPLES_LIMIT = 3;
const SITE_TITLE = "教典備援網站";
const HOME_TITLE = "教典備援網站";

// chrome.storage-shaped adapter over localStorage, so the extension's recency LRU runs
// unchanged; storage may throw (private mode, blocked site data) — recency then lasts the page view
const localArea = {
  get(defaults, callback) {
    const stored = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      try {
        const raw = localStorage.getItem(key);
        stored[key] = raw === null ? fallback : JSON.parse(raw);
      } catch {
        stored[key] = fallback;
      }
    }
    callback(stored);
  },
  set(items) {
    try {
      for (const [key, value] of Object.entries(items)) localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  },
};
const recency = createRecency(localArea);

// sidebar 收藏 list: re-rendered on every toggle and navigation (marks the open entry)
const bookmarkNav = document.getElementById("bookmarks");
let currentEntryId = null;
function renderBookmarks() {
  const items = bookmarks.list();
  bookmarkNav.hidden = !items.length;
  bookmarkNav.replaceChildren(...bookmarkRows(items, currentEntryId));
}
const bookmarks = createBookmarks(localArea, renderBookmarks);

// sidebar 分類索引 / 聲韻調索引 / 疊字索引 links (a few KB, bundled); the open page's link is marked on every navigation
const { categoryLinks, phonology, patternLinks } = browseNav();
document.getElementById("category-index").append(categoryLinks);
document.getElementById("phonology-index").append(phonology);
document.getElementById("pattern-index").append(patternLinks);
// each sidebar link with its parameters, parsed once
const indexLinks = [...document.querySelectorAll(".index-nav a")]
  .map((link) => [link, [...new URLSearchParams(link.getAttribute("href"))]]);
// a link is current when the index page shown (browse: its route, null on any other page) has all
// its parameters: ?siann=p&un=a marks 聲母 p and 韻母 a
function markIndexLinks(browse) {
  const shown = browse ? routeParams(browse) : new URLSearchParams();
  for (const [link, linkParams] of indexLinks) {
    if (linkParams.every(([key, value]) => shown.get(key) === value)) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

const input = document.getElementById("q");
const form = input.form;
const settingsForm = document.getElementById("settings");
const view = document.getElementById("view");
// search type select in the box: "" 全部, entry 詞目, taigi 台語例句, mandarin 華語例句, fulltext 華語全文. It drives the
// dropdown and the results page; a results page sets it from its ?mode=
const modeSelect = document.getElementById("search-mode");
let searchMode = "";
function setSearchMode(mode) {
  searchMode = [...modeSelect.options].some((option) => option.value === mode) ? mode : "";
  modeSelect.value = searchMode;
}
const isExampleMode = (mode) => mode === "taigi" || mode === "mandarin";
// a results page's type, from its URL (the buttons may name a type picked since, for the dropdown)
const pageMode = () => new URLSearchParams(location.search).get("mode") ?? "";

// missingAs: value to resolve with on HTTP 404 instead of failing
function fetchJson(url, { missingAs } = {}) {
  return fetch(url).then((response) => {
    if (response.status === 404 && missingAs !== undefined) return missingAs;
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
    return response.json();
  });
}

// Memoized loaders; a failure clears the memo so the next call retries.
let engine = null;
let enginePromise = null;
function loadEngine() {
  enginePromise ??= fetchJson(INDEX_PATH)
    .then((data) => (engine = createEngine(data)))
    .catch((err) => {
      enginePromise = null;
      throw err;
    });
  return enginePromise;
}

let exampleSearch = null;
let exampleSearchPromise = null;
function loadExampleSearch() {
  exampleSearchPromise ??= fetchJson(EXAMPLES_PATH)
    .then((rows) => (exampleSearch = createExampleSearch(rows)))
    .catch((err) => {
      exampleSearchPromise = null;
      throw err;
    });
  return exampleSearchPromise;
}

// 華語全文: the definitions file plus the 例句 rows (their 華語 side), ranked by the engine
let fullTextSearch = null;
let fullTextPromise = null;
function loadFullTextSearch() {
  fullTextPromise ??= Promise.all([fetchJson(DEFINITIONS_PATH), loadExampleSearch(), loadEngine()])
    .then(([rows, examples]) => (fullTextSearch = createFullTextSearch(rows, examples.rows)))
    .catch((err) => {
      fullTextPromise = null;
      throw err;
    });
  return fullTextPromise;
}
// 華語詞目 hits rank with exact matches, 解說 word-list hits with prefixes, the rest with substrings
const MATCH_TIER = { [MATCH.WORD]: TIER.EXACT, [MATCH.CLAUSE]: TIER.PREFIX, [MATCH.CONTAINS]: TIER.SUBSTR };
function fullTextResults(query, limit) {
  const tiers = new Map([...fullTextSearch.search(query)].map(([id, match]) => [id, MATCH_TIER[match]]));
  return engine.entryResults(tiers, { limit, recencyRank: recency.rankOf });
}

// 分類索引 / 聲韻調索引 / 疊字索引 ids, fetched on the first index page
let browsePromise = null;
function loadBrowse() {
  browsePromise ??= fetchJson(BROWSE_PATH).catch((err) => {
    browsePromise = null;
    throw err;
  });
  return browsePromise;
}

const shardPromises = new Map();
function loadEntry(id) {
  const bucket = bucketOf(id);
  if (!shardPromises.has(bucket)) {
    // ids past the last shard 404 — that is "no such entry", not a load failure
    const promise = fetchJson(shardPath(bucket), { missingAs: {} }).catch((err) => {
      shardPromises.delete(bucket);
      throw err;
    });
    shardPromises.set(bucket, promise);
  }
  return shardPromises.get(bucket).then((shard) => shard[id] ?? null);
}

// --- views; navSeq drops results of a navigation that has been superseded ---
let navSeq = 0;

// only home and entry pages belong in search engines; search results, misses and errors get noindex
const robotsMeta = document.createElement("meta");
robotsMeta.name = "robots";
robotsMeta.content = "noindex";

function show(node, { title = HOME_TITLE, isIndexable = false } = {}) {
  document.title = title;
  if (isIndexable) robotsMeta.remove();
  else document.head.append(robotsMeta);
  view.replaceChildren(...(node ? [node] : []));
}

// search switches in the settings panel (src/settings.js → <html data-*>), for both the dropdown
// and the results page
const searchSettings = () => ({ zhuyinOrVowel: document.documentElement.dataset.zhuyinOrVowel !== "off" });

// mode: "" headwords then 例句; entry headwords only; taigi / mandarin 例句 only, matched on that side;
// fulltext entries found by their 華語 (src/fulltext-search.js)
async function showResults(query, mode = "") {
  const seq = ++navSeq;
  const title = `${query}｜${SITE_TITLE}`;
  input.value = query;
  show(loadingView(), { title });
  if (isExampleMode(mode)) return showExamples(query, mode, seq, title);
  if (mode === "fulltext") return showFullText(query, seq, title);
  // 例句 load alongside the index; headword results show first, 例句 join them once loaded
  // (詞目 lists none, so it leaves the file unfetched)
  if (mode !== "entry") loadExampleSearch().catch(() => {});
  let headwords;
  try {
    const loaded = await loadEngine();
    if (seq !== navSeq) return;
    headwords = loaded.query(query, { limit: RESULTS_LIMIT, recencyRank: recency.rankOf, ...searchSettings() });
    show(resultsView(query, headwords), { title });
  } catch (err) {
    if (seq !== navSeq) return;
    console.warn("index.load.failed", err.message);
    show(statusView("詞典資料載入失敗", () => showResults(query, mode)));
    return;
  }
  if (mode === "entry") return;
  try {
    const examples = (await loadExampleSearch()).search(query, EXAMPLES_LIMIT);
    if (seq !== navSeq || !examples.length) return;
    show(resultsView(query, headwords, examples), { title });
  } catch (err) {
    // headword results stay; the next search retries the 例句 load
    console.warn("examples.load.failed", err.message);
  }
}

// 例句 as the whole result: same cap as headword results
async function showExamples(query, side, seq, title) {
  try {
    const examples = (await loadExampleSearch()).search(query, RESULTS_LIMIT, { side });
    if (seq !== navSeq) return;
    show(resultsView(query, { results: [] }, examples, { isExamplesOnly: true }), { title });
  } catch (err) {
    if (seq !== navSeq) return;
    console.warn("examples.load.failed", err.message);
    show(statusView("例句資料載入失敗", () => showResults(query, side)));
  }
}

async function showFullText(query, seq, title) {
  try {
    await loadFullTextSearch();
    if (seq !== navSeq) return;
    show(resultsView(query, { results: fullTextResults(query, RESULTS_LIMIT) }), { title });
  } catch (err) {
    if (seq !== navSeq) return;
    console.warn("fulltext.load.failed", err.message);
    show(statusView("資料載入失敗", () => showResults(query, "fulltext")));
  }
}

async function showEntry(rawId) {
  const seq = ++navSeq;
  const id = Number(rawId);
  show(loadingView());
  try {
    const entry = Number.isInteger(id) && id > 0 ? await loadEntry(id) : null;
    if (seq !== navSeq) return;
    if (!entry) {
      show(statusView("揣無這个詞目"));
      return;
    }
    recency.record(id);
    show(entryView(entry, bookmarks), { title: `${entry.hanzi} ${entry.tl.join("/")}｜${SITE_TITLE}`, isIndexable: true });
    window.scrollTo(0, 0);
  } catch (err) {
    if (seq !== navSeq) return;
    console.warn("entry.load.failed", id, err.message);
    show(statusView("詞目載入失敗", () => showEntry(rawId)));
  }
}

// a 分類 / 疊字 page lists its entries as result rows, in the index's order (entryResults sorts by
// popularity; recency is left out so a page reads the same for everyone)
function rowsFor(ids) {
  const byId = new Map(engine.entryResults(ids.map((id) => [id, TIER.EXACT]), { limit: ids.length })
    .map((res) => [res.id, res]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

// a pushed navigation opens an index page at its top; Back / Forward keep the browser's restored
// scroll, so a long 分類 list returns where the reader left it
async function showBrowse(browseRouteParams, { scrollsToTop = false } = {}) {
  const seq = ++navSeq;
  show(loadingView());
  try {
    // only 分類 and 疊字 pages list result rows, which need the search index
    const listsRows = browseRouteParams.lui !== undefined || browseRouteParams.tiap !== undefined;
    const [data] = await Promise.all([loadBrowse(), listsRows && loadEngine()]);
    if (seq !== navSeq) return;
    const page = browsePage(browseRouteParams, data, rowsFor);
    if (!page) return show(statusView("揣無這个索引"));
    show(page.node, { title: `${page.title}｜${SITE_TITLE}` });
    if (scrollsToTop) window.scrollTo(0, 0);
  } catch (err) {
    if (seq !== navSeq) return;
    console.warn("browse.load.failed", err.message);
    show(statusView("索引資料載入失敗", () => showBrowse(browseRouteParams)));
  }
}

function route({ isPush = false } = {}) {
  suggest.hide();
  isPreviewingSettings = false;
  const params = new URLSearchParams(location.search);
  currentEntryId = params.has("id") ? Number(params.get("id")) : null;
  renderBookmarks();
  const query = params.get("q")?.trim();
  const browse = params.has("id") || query ? null : browseRoute(params);
  markIndexLinks(browse);
  if (params.has("id")) return showEntry(params.get("id"));
  if (query) {
    setSearchMode(pageMode());
    return showResults(query, searchMode);
  }
  if (browse) {
    input.value = "";
    return showBrowse(browse, { scrollsToTop: isPush });
  }
  navSeq++;
  input.value = "";
  show(null, { isIndexable: true });
}

function navigate(href) {
  history.pushState(null, "", href);
  route({ isPush: true });
}

// --- search-as-you-type ---
// filter links: the row last rendered, and the row kept after a pick (kiann → 驚=kiann keeps the
// 漢字 row rather than switching to 驚's readings)
let shownChoices = null;
let pinnedChoices = null;
let typingTimer = 0;
let suggestSeq = 0; // bumped on dismiss/typing so a slow index load cannot reopen the list
function cancelSuggestions() {
  clearTimeout(typingTimer);
  suggestSeq++;
}

const suggest = createSuggest({
  input,
  onDismiss: cancelSuggestions,
  box: document.getElementById("suggest"),
  keepOpenWithin: [settingsForm, modeSelect],
  onOpen: (row) => navigate(row.getAttribute("href")),
  // the picked link's row stays as it was, only marking the pick, until the text changes
  onFilter: (query) => {
    pinnedChoices = { ...shownChoices, current: query };
    input.value = query;
    input.focus();
    cancelSuggestions();
    suggest.clearActive();
    updateSuggestions();
  },
  onSubmit: () => {
    const query = input.value.trim();
    if (query) navigate(searchHref(query, searchMode));
  },
});

// 台語例句 / 華語例句: the dropdown lists 例句 matched on that side, under a bare 全部 bar. The
// 選單顯示 例句 switch does not apply: the type asks for 例句. Rows of another type never linger
// under the pressed button while the 例句 file loads
async function suggestExampleRows(query, side, seq) {
  if (!exampleSearch) {
    // hide() dismisses, which bumps suggestSeq: this load's turn is the one after it
    suggest.hide();
    seq = suggestSeq;
    try {
      await loadExampleSearch();
    } catch {
      return;
    }
    if (seq !== suggestSeq) return;
  }
  const examples = exampleSearch.search(query, CONFIG.LIMIT, { side });
  shownChoices = allOnly(query);
  suggest.render({ results: [] }, examples, shownChoices, { isExamplesOnly: true });
}

// 華語全文: entries whose 解說 / 例句 華語 hold the text, under a bare 全部 bar
async function suggestFullText(query, seq) {
  if (!fullTextSearch) {
    suggest.hide(); // bumps suggestSeq, as in suggestExampleRows
    seq = suggestSeq;
    try {
      await loadFullTextSearch();
    } catch {
      return;
    }
    if (seq !== suggestSeq) return;
  }
  shownChoices = allOnly(query);
  suggest.render({ results: fullTextResults(query, CONFIG.LIMIT) }, [], shownChoices);
}

async function updateSuggestions() {
  const query = input.value.trim();
  if (!query) return suggest.hide();
  const seq = suggestSeq;
  if (isExampleMode(searchMode)) return suggestExampleRows(query, searchMode, seq);
  if (searchMode === "fulltext") return suggestFullText(query, seq);
  if (!engine) {
    try {
      await loadEngine();
    } catch {
      return;
    }
    if (seq !== suggestSeq) return;
  }
  const headwords = engine.query(query, { limit: CONFIG.LIMIT, recencyRank: recency.rankOf, ...searchSettings() });
  const choices = pinnedChoices?.current === query ? pinnedChoices : filterChoices(query, engine);
  shownChoices = choices;
  // 選單顯示 俗語 / 異用字 / 例句 switches (src/settings.js → <html data-*>); the ?q= results page
  // ignores them (its 全部 lists 俗諺, 異用字 hits and 例句). 詞目 lists headwords only.
  const { suggestProverbs, suggestVariants, suggestExamples } = document.documentElement.dataset;
  headwords.results = visibleResults(headwords.results,
    { showProverbs: suggestProverbs !== "off", showVariants: suggestVariants !== "off" });
  if (suggestExamples === "off" || searchMode === "entry") return suggest.render(headwords, [], choices);
  if (exampleSearch) return suggest.render(headwords, exampleSearch.search(query, SUGGEST_EXAMPLES_LIMIT), choices);
  // 例句 still loading: headwords show now, the list re-renders once 例句 arrive
  suggest.render(headwords, [], choices);
  try {
    await loadExampleSearch();
  } catch {
    return;
  }
  const examples = exampleSearch.search(query, SUGGEST_EXAMPLES_LIMIT);
  if (seq !== suggestSeq || !examples.length) return;
  suggest.render(headwords, examples, choices);
}

// picking a type: on a results page whose query is still in the box it reloads that page in the
// new type; otherwise it re-lists the dropdown for what is typed, and the box takes focus back
modeSelect.addEventListener("change", () => {
  setSearchMode(modeSelect.value);
  // a 讀音 / 漢字 pick belongs to the headword list it was made in
  pinnedChoices = null;
  const query = input.value.trim();
  const pageQuery = new URLSearchParams(location.search).get("q")?.trim();
  if (query && query === pageQuery) return navigate(searchHref(query, searchMode));
  input.focus();
  cancelSuggestions();
  updateSuggestions();
});

// the 例句 file loads only once someone starts searching, never on the bare home page
input.addEventListener("focus", () => {
  loadEngine().catch(() => {});
  loadExampleSearch().catch(() => {});
});
input.addEventListener("input", () => {
  pinnedChoices = null;
  cancelSuggestions();
  suggest.clearActive();
  typingTimer = setTimeout(updateSuggestions, CONFIG.DEBOUNCE_MS);
});
form.addEventListener("submit", (ev) => ev.preventDefault());

// "/" jumps to the search field from anywhere outside a text field (hint: .search-hint)
document.addEventListener("keydown", (ev) => {
  if (ev.key !== "/" || ev.metaKey || ev.ctrlKey || ev.altKey || ev.isComposing) return;
  const target = ev.target;
  if (target.isContentEditable || target.closest("input, textarea, select")) return;
  ev.preventDefault();
  input.focus();
  input.select();
});

// in-app links (?id= / ?q= / index pages / ./) navigate without a page load
document.addEventListener("click", (ev) => {
  const link = ev.target.closest("a[href]");
  if (!link || ev.defaultPrevented || ev.button !== 0) return;
  if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  const href = link.getAttribute("href");
  if (!href.startsWith("?") && !link.hasAttribute("data-nav")) return;
  ev.preventDefault();
  navigate(href);
});

initSettings(settingsForm, localArea);
// settings changes re-render an open dropdown in place; the flag keeps that going after a filter
// empties (and so hides) the list, until the reader clicks elsewhere or types. ㄜ 對應 or also
// changes what a results page lists, so that page searches again
let isPreviewingSettings = false;
settingsForm.addEventListener("change", (ev) => {
  const resultsQuery = new URLSearchParams(location.search).get("q")?.trim();
  if (ev.target.name === "zhuyinOrVowel" && resultsQuery) showResults(resultsQuery, pageMode());
  if (!isPreviewingSettings && !suggest.isOpen()) return;
  isPreviewingSettings = true;
  updateSuggestions();
});
document.addEventListener("pointerdown", (ev) => {
  if (!settingsForm.contains(ev.target)) isPreviewingSettings = false;
});
input.addEventListener("keydown", () => (isPreviewingSettings = false));
initSidebar(document.querySelector(".sidebar-toggle"), document.getElementById("sidebar"), localArea);
window.addEventListener("popstate", () => route());
route();
// warm the search index while the home page sits idle, so the first keystroke is instant
if (!location.search) {
  (window.requestIdleCallback ?? setTimeout)(() => loadEngine().catch(() => {}));
}
