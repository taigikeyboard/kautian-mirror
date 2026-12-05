// 例句 search: hanzi / 華語 substring, or a run of whole toneless TL syllables; no DOM.
import { classify } from "../extension/src/search/detect.js";
import { foldHanzi, tlSyllables } from "../extension/src/search/normalize.js";
import { hasRegexSyntax } from "../extension/src/search/regex-mode.js";

// rows: [entryId, hanzi, tl, mandarin] (data/examples.json)
// → { rows, search(query, limit, { side }) → [{ entryId, hanzi, tl, mandarin }] }
// side: "taigi" (the sentence and its romanization), "mandarin" (the 華語 translation) or both
export function createExampleSearch(rows) {
  let taigiKeys = null;
  let mandarinKeys = null;
  let syllableKeys = null;

  function matchesHanzi(query, side) {
    const key = foldHanzi(query);
    taigiKeys ??= rows.map(([, hanzi]) => foldHanzi(hanzi));
    if (side === "taigi") return (i) => taigiKeys[i].includes(key);
    mandarinKeys ??= rows.map(([, , , mandarin]) => foldHanzi(mandarin));
    if (side === "mandarin") return (i) => mandarinKeys[i].includes(key);
    return (i) => taigiKeys[i].includes(key) || mandarinKeys[i].includes(key);
  }

  // space-padded so "sin khu" matches whole syllables, never "tsin-khuì"
  function matchesSyllables(query) {
    syllableKeys ??= rows.map(([, , tl]) => ` ${tlSyllables(tl).join(" ")} `);
    const syllables = tlSyllables(query);
    if (!syllables.length) return null;
    const key = ` ${syllables.join(" ")} `;
    return (i) => syllableKeys[i].includes(key);
  }

  function search(query, limit, { side } = {}) {
    const text = query.trim();
    // regex input belongs to headword search; 例句 have no 注音 to match
    if (!text || hasRegexSyntax(text)) return [];
    const mode = classify(text);
    // romanization is Taiwanese only: the 華語 side never matches a Latin query
    const isMatch = mode === "hanzi" ? matchesHanzi(text, side)
      : mode === "latin" && side !== "mandarin" ? matchesSyllables(text) : null;
    if (!isMatch) return [];
    const found = [];
    for (let i = 0; i < rows.length && found.length < limit; i++) {
      if (!isMatch(i)) continue;
      const [entryId, hanzi, tl, mandarin] = rows[i];
      found.push({ entryId, hanzi, tl, mandarin });
    }
    return found;
  }

  return { rows, search };
}
