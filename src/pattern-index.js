// 疊字索引: headwords grouped by how their characters repeat (白鑠鑠 = ABB). Shared by
// build-entries browseData (which lists the ids and fails the build when a pattern has none) and
// the sidebar (src/browse.js browseNav: one link per pattern, this order). Shapes with only a
// handful of entries (AABC, ABCC) are left out.
export const PATTERNS = ["AA", "ABB", "AAB", "ABA", "AABB", "ABAC", "ABCB"];

// the repetition shape of an all-Han headword ("白鑠鑠" → "ABB": each new character takes the
// next letter), or null for one with no repeated character or a non-Han character
export function patternOf(hanzi) {
  const chars = [...hanzi];
  if (!/^\p{Script=Han}+$/u.test(hanzi) || new Set(chars).size === chars.length) return null;
  const letters = new Map();
  for (const char of chars) if (!letters.has(char)) letters.set(char, String.fromCharCode(65 + letters.size));
  return chars.map((char) => letters.get(char)).join("");
}
