// Filter links atop the search dropdown, each a 字=音 search: a character lists its readings
// (行 → 行=kiânn, 行=hîng …), a syllable lists the characters read so (kiann → 行=kiann, 驚=kiann …)
import { normalizeLatin } from "../extension/src/search/normalize.js";
import { parseMixed } from "../extension/src/search/mixed.js";

const SINGLE_HAN_RE = /^\p{Script=Han}$/u;
// one romanized syllable: no hyphen or space (kiânn, kiann5, kiâⁿ)
const SINGLE_SYLLABLE_RE = /^[\p{Script=Latin}\p{M}0-9ⁿᴺ]+$/u;
// most-used characters only: a common syllable reads as dozens (si → 27)
const MAX_CHARS = 8;

const option = (label, query) => ({ label, query });

// the bar with 全部 alone, for text with nothing to filter by (also the 例句 search types)
export const allOnly = (text) => ({ options: [option("全部", text)], current: text });

// query: the box text; engine: { readingsOf, charsOf }.
// → { options: [{ label, query }], current: query | null } — options[0] is 全部 (the unfiltered
// text), always there so the bar never comes and goes; it stands alone unless the text is one
// character / one 字=音 pair with two or more readings or one syllable with two or more
// characters. current = the option the text is; a typed pair names its reading's option
// (行=hing5 → 行=hîng), a toneless or partial one none.

export function filterChoices(query, { readingsOf, charsOf }) {
  const text = query.trim();
  const tokens = parseMixed(text)?.tokens;
  const pair = tokens?.length === 1 && tokens[0].reading ? tokens[0] : null;
  const char = pair ? pair.char : text;
  if (SINGLE_HAN_RE.test(char)) {
    const readings = readingsOf(char);
    if (readings.length < 2) return allOnly(text);
    const typed = pair?.reading;
    const named = typed?.hasTone ? readings.find((tl) => normalizeLatin(tl).tonedTl === typed.tonedTl) : undefined;
    return {
      options: [option("全部", char), ...readings.map((tl) => option(tl, `${char}=${tl}`))],
      current: !pair ? char : named ? `${char}=${named}` : null,
    };
  }
  if (SINGLE_SYLLABLE_RE.test(text)) {
    const chars = charsOf(text).slice(0, MAX_CHARS);
    if (chars.length < 2) return allOnly(text);
    return { options: [option("全部", text), ...chars.map((hanzi) => option(hanzi, `${hanzi}=${text}`))], current: text };
  }
  return allOnly(text);
}
