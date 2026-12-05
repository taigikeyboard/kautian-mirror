// 華語全文 search, after the official 用華語查全文: entries whose 詞彙比較 華語詞目 is the text, then
// those with a 解說 sentence that is only a 、 list of words, one of them the text (煮食: 「煮飯、烹飪。」
// for 煮飯), then those whose 解說 or 例句 華語 contain it; no DOM.
import { foldHanzi } from "../extension/src/search/normalize.js";
import { hasRegexSyntax } from "../extension/src/search/regex-mode.js";

// definitionRows: [entryId, definitions, mandarinWords] (data/definitions.json);
// exampleRows: [entryId, hanzi, tl, mandarin] (data/examples.json)
// → { search(query) → Map<entryId, MATCH> } best match per entry (ranking within one is the engine's)
export const MATCH = { WORD: 0, CLAUSE: 1, CONTAINS: 2 };
// sentence breaks inside a 解說 (。；？！ and line breaks). A word list is a sentence of short words
// (1–4 characters, no 的 / 之) joined by 、, with no other punctuation: 「煮飯、烹飪」, 「掃墓」 — not
// 「人、事、物的主要部分」 or 「通常用於祭祖、掃墓、中元普渡」, which are prose
const SENTENCE_SEP_RE = /[。；？！;?!\n]+/;
const PROSE_RE = /[，：,:「」『』（）()]/;
const isListWord = (word) => /^[^的之]{1,4}$/u.test(word);
function listWords(definitions) {
  return definitions.split(SENTENCE_SEP_RE).flatMap((sentence) => {
    const words = sentence.split("、");
    return !PROSE_RE.test(sentence) && words.every(isListWord) ? words : [];
  });
}
export function createFullTextSearch(definitionRows, exampleRows) {
  let words = null;
  let clauses = null;
  let texts = null;

  function search(query) {
    const text = query.trim();
    if (!text || hasRegexSyntax(text)) return new Map();
    const key = foldHanzi(text);
    words ??= definitionRows.map(([id, , mandarinWords]) => [id, mandarinWords ? foldHanzi(mandarinWords).split("\n") : []]);
    clauses ??= definitionRows.map(([id, definitions]) => [id, new Set(listWords(foldHanzi(definitions)))]);
    texts ??= [
      ...definitionRows.map(([id, definitions]) => [id, foldHanzi(definitions)]),
      ...exampleRows.map(([id, , , mandarin]) => [id, foldHanzi(mandarin)]),
    ];
    const found = new Map();
    for (const [id, list] of words) if (list.includes(key)) found.set(id, MATCH.WORD);
    for (const [id, set] of clauses) if (!found.has(id) && set.has(key)) found.set(id, MATCH.CLAUSE);
    for (const [id, body] of texts) if (!found.has(id) && body.includes(key)) found.set(id, MATCH.CONTAINS);
    return found;
  }

  return { search };
}
