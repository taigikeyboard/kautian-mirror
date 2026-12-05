// 讀音 choices above a single-character search: each reading links to a 字=音 search (行 → 行=hîng)
import { normalizeLatin } from "../extension/src/search/normalize.js";
import { parseMixed } from "../extension/src/search/mixed.js";

const SINGLE_HAN_RE = /^\p{Script=Han}$/u;

// query: the ?q= text; readingsOf(char): the engine's readings of a one-character headword.
// → { char, readings: [tl], isPair, active: tl | null } when the query is one character or one
// 字=音 pair (行=hîng) and the character has two or more readings, else null. active = the chip
// the typed pair reading names (hing5 → hîng); a toneless or partial reading names none.
export function readingChoices(query, readingsOf) {
  const text = query.trim();
  const tokens = parseMixed(text)?.tokens;
  const pair = tokens?.length === 1 && tokens[0].reading ? tokens[0] : null;
  const char = pair ? pair.char : text;
  if (!SINGLE_HAN_RE.test(char)) return null;
  const readings = readingsOf(char);
  if (readings.length < 2) return null;
  const typed = pair?.reading.tonedTl;
  const active = pair?.reading.hasTone ? readings.find((tl) => normalizeLatin(tl).tonedTl === typed) ?? null : null;
  return { char, readings, isPair: Boolean(pair), active };
}
