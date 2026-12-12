# 分類索引 + 聲韻調索引 (sidebar)

Status: implemented on branch feat/sidebar-indexes 2026-12-11 (pre-impl review: revise → applied).
Follow-up 2026-12-11 (user): 分類索引 and 聲韻調索引 are two sidebar sections that open straight to the
index; categories one flat list, no parent groups → then (user, same day) 大類 shown as plain labels above their 分類, not foldable. Overview pages ?index= and crumbs removed; sidebar links
built from bundled data/index-labels.json (now with tones); open page's link marked aria-current. User: add MOE's 分類索引 (sutian /hunlui/) and 聲韻調索引
(/siannuntiau/) to the LEFT sidebar (2026-12-11, 「左邊」). 附錄 index not asked → out of this round.

## Data audit (grounded, scratch scripts, 2026-12-11)

- 詞目 col 5 `分類` (`scripts/build-entries.mjs:110` → entry.category), comma-separated multi-values.
  103 MOE sub-category names all occur, unique; crawl of all 103 MOE pages (24,644 links) vs ODS:
  membership identical except 4 links (13701, 13916 ×2, 13943 have MOE category, ODS column empty).
- 23 parent names + MOE ids (1–102, 207) not in open data → scraped once into `data/index-labels.json`.
- 聲韻調: syllable list = published entries, hanzi 1 code point (【替】 stripped), reading split on `/`,
  leading `--` stripped, no hyphen/space; key = TL + tone digit (unmarked checked → 4, else 1).
  Matches MOE crawl of all 7 `/tsong/tiau/N/` pages exactly: 2,237 syllables, 6,358 chars, 0 diff.
  Chars within a syllable: code point order (= MOE). Initial/rhyme split: longest MOE initial whose
  remainder is a MOE rhyme → 0 unsplittable / 0 ambiguous. Initial (18) + rhyme (81 linked) order from MOE.
- MOE category-page order NOT reproducible (type group then mostly TL alpha, exceptions e.g. lâm after
  lâm-á-tē). This site: type group (主詞目, 臺華共同詞, 單字不成詞者) → toneless TL, separators folded → id.

## Changes

1. `scripts/fetch-index-labels.mjs` (new, rerunnable like fetch-comparisons): MOE /hunlui/ +
   /siannuntiau/ → `data/index-labels.json` { categories: [[parent, [[moeId, name]]]], initials, rhymes, tones }.
2. `scripts/build-entries.mjs`: `browseData(entries, labels)` → `dist/data/browse.json`
   { categories: [[parent, [[moeId, name, [entryId…]]]]], syllables: [[reading (pá),
   initial, rhyme, tone, [[hanzi, [entryId…]]]]] } in display order (283 KB, 113 KB gzip). 附錄 entries
   excluded from categories (their 分類 is the appendix listing), kept in syllables (MOE lists them).
   `src/data-paths.js` BROWSE_PATH.
3. `src/browse.js` (new): sidebar links via `browseNav(labels)` (flat 分類 list; 聲母 / 韻母 / 聲調), views for `?lui=<moeId>` (entry rows
   via `engine.entryResults`, reordered to index order, `resultRow`), `?siann=<initial>` / `?un=<rhyme>` / `?tiau=<n>` (syllables grouped, each char → `?id=`
   when one entry, else `?q=巴=pa` 字=音 search with the toned reading, 262 such pairs). Unknown route → 揣無這个索引.
   零聲母 URL value `ling` (as MOE). Pages noindex like search results (show() default).
4. `src/main.js` route(): new params, after ?id= / ?q=; lazy `loadBrowse()` memo like loadExampleSearch.
5. `src/index.html`: sidebar `<details class="sidebar-section"><summary>索引</summary>` with two links,
   above 其他資源 (links are in-app `?` hrefs → existing click handler + drawer close).
6. `src/styles.css`: link grid + group headings, reuse `.row` lists.
7. Tests: `tests/browse.test.mjs` on full data: category counts (天文 55), syllable totals 2,237 / 6,358,
   pa1 = 吧 巴 疤 笆 羓 芭 𢼌, split of ng5 / nga / sng.

## Best practices alignment

- planning.md grounded-in-code: build-time derivation in the existing entry build; one lazy JSON like
  examples.json / definitions.json; rows reuse engine `entryResults` + render `resultRow`.
- code-review-rules §2: no second copy of hanzi/tl/gloss — index file holds ids only.
- Deliberately not adopted: runtime scraping of MOE; 附錄 categories; sitemap entries.
- MOE's page levels adopted 2026-12-12 (user: 照建議做): `?siann=p` = chips of its 韻母 (`?un=` → 聲調,
  `?tiau=` → 韻母), each chip → `?siann=p&un=a` list; `&all=1` = the grouped list (MOE 「所有的聲母p」).

# Independent dictionary updates

Status: implemented and verified locally; user explicitly authorized push on 2026-10-27.

User schedule decision (2026-10-27): both CI and extension use daily09:00 Asia/Taipei.
Extension checks on use once per window starting at01:00 UTC, including first use after an
inactive period; no separate rolling24-hour interval or browser wake-up timer.

## Scope (grounded in code)

- `extension/scripts/build-data.mjs:31` joins CSV, ODS and shared corpus counts; preserve upstream formats and local comparison links.
- `extension/src/search/engine.js:40` accepts format 6. Publish a format-specific descriptor and content-addressed JSON alongside existing site data.
- `extension/src/content/main.js` currently fetches packaged JSON. Move dataset ownership to the service worker: seed persistent cache from package, check daily, validate before activation, retain current data on update failure.
- `.github/workflows/pages.yml` builds/deploys the site. Add scheduled upstream fetch, pinned to one commit, without commits, tags or extension releases.
- Follow-up approved: scheduled runs compare each source blob SHA and the site commit against the live published descriptor. Skip all data downloads/build/deploy when identical; pushes/manual runs still build. Matching local files are reused individually and downloads verified against their Git blob SHA. Published descriptor, rather than an Actions cache, records successful deployment state so failures retry.

## Best practices alignment

- Shared `rules/planning.md` / grounded code: reuse existing builders and site hosting; no upstream schema changes.
- Shared `rules/code-review-rules.md` sections 1–5: one dataset owner, shared validation, targeted update failure tests and existing site/extension regression suite.
- Chrome network requests documentation: cross-origin requests in service worker with explicit host permission: https://developer.chrome.com/docs/extensions/develop/concepts/network-requests
- Chrome remote hosted code documentation: fetch dictionary JSON only; package all executable code: https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code
- Deliberately not adopted: browser-side ODS parsing, remote JavaScript, upstream generated-file commits, separate backend, automatic store releases. Existing comparison-link capture remains an independent maintained input.

## Verification

Build/package and full existing tests; update tests cover offline seed, cached start, unchanged version, corrupted/incompatible updates, successful activation and retry. Inspect generated metadata, workflow and ZIP. Browser extension real-device dogfood remains user verification.

- 80/80 tests passed. Chrome headless smoke exercised the actual background module with mocked Chrome event registration and real Cache Storage, loading 40,519 rows and persisting an update check. This does not replace testing an installed extension.
- Live fetch script downloaded upstream d2a32afbaa1c2b49155415691a4bd1240447bb50 into an isolated temporary directory; all three inputs exactly match local sources.
- Codex simplification checklist: one owner for cached data; shared build/runtime validation; no remote executable code or extra backend. Project preference skips independent Codex review.
- Follow-up verification: 88/88 tests pass; unchanged/new input, site-code change, manual run, first deploy, failed deployment retry and corrupt download covered. Live upstream check reused all three local files without downloading. Rechecking the real upstream against an isolated published descriptor returned deploy=false with five metadata requests and zero raw downloads. Workflow YAML parses; hosted Actions execution remains unverified until push.
- Audio cache now holds only its ZIP so restoring it cannot overwrite fresh upstream provenance.
- Shared09:00 schedule verification: 90/90 tests pass, including exact boundary and late-use cases; package rebuilt, ZIP integrity checked, and workflow cron asserted as0 1 * * *.
