import { toZhuyin } from "../../../vendor/taigi-converter/src/zhuyin.js";

// Load-time derived search columns.
// These functions are the correctness foundation of data format v2: the build
// script does a full comparison of "derived result vs CSV column" as QA and
// fails the build on any mismatch — data or rule drift blows up loudly here
// instead of silently mis-matching at query time.
//
// TPS tone-mark set: ˊˇˋ˙ (tones 2/6/3/neutral), ˆ (tone 9, U+02C6),
// ˘ (U+02D8), ˪˫ (vertical tones 3/7), combining marks (incl. tone 8 U+0307),
// whitespace (tone 1), · (neutral-tone prefix, older converter output)
export const TPS_TONE_RE = /[ˊˇˋ˙ˆ˘˪˫̀-ͯ\s·]/g;
const TPS_EXPLICIT_TONE_RE = /[ˊˇˋ˙ˆ˘˪˫̀-ͯ·]/;

const COMBINING_RE = /[̀-ͯ]/g;
const JOIN_RE = /--|[-\s]+|[0-9]/g;
// syllable separators of a tl/poj form: hyphen, neutral-tone --, whitespace
export const SYLLABLE_SEP_RE = /--|[-\s]+/g;

// tl (with tones and hyphens) → toneless, hyphenless, lowercase (≡ CSV tl_notone)
export function deriveTlNotone(tl) {
  return tl
    .toLowerCase()
    .normalize("NFD")
    .replace(COMBINING_RE, "")
    .replace(JOIN_RE, "")
    .normalize("NFC");
}

// poj → toneless POJ spelling, lowercase (≡ CSV poj_notone; o͘→oo, ⁿ→nn)
export function derivePojNotone(poj) {
  return poj
    .toLowerCase()
    .normalize("NFD")
    .replaceAll("͘", "o") // U+0358: the right dot of o͘ → completes as oo
    .replaceAll("ⁿ", "nn")
    .replaceAll("ᴺ", "nn")
    .replace(COMBINING_RE, "")
    .replace(JOIN_RE, "")
    .normalize("NFC");
}

// tps (with tones) → toneless (≡ CSV tps_notone)
export function deriveTpsNotone(tps) {
  return tps.normalize("NFC").replace(TPS_TONE_RE, "");
}

// TPS typed with Tâi-lô tone digits (ㄒㄧ1, ㄒㄧㆷ4, ㄏㄛ2ㄙㆤ3), read as the converter writes the
// tones (vendor tables.js ZHUYIN_TONES): 1 and 4 carry no mark, 8 is the dot above (U+0307).
// A digit counts only where its tone can be: 4 after a stop coda ㆴㆵㆷㆻ, 8 after any letter,
// the rest after a non-stop letter (ㄒㄧ4 / ㄒㄧㆷ1 stay as typed and match nothing toned).
// → null without such a digit, else { tps: the marked form for the exact / toned lookups,
// scan: a regex over the fused tps column (≡ CSV tps_num), lookahead: the part of scan this
// function wrote (the regex length cap measures what was typed) }. Mid-query the next typed
// letter already pins a markless syllable; a final 1 / 4 gets a lookahead instead: 1 needs the
// end, a next initial or a non-Zhuyin character (ㄒㄧ1 skips ㄒㄧˊ, ㄒㄧㆷ, ㄒㄧㆫ; keeps
// ㄒㄧㄍㄨㄚ si-kua; loses a vowel-initial next syllable, ki1-á ㄍㄧㄚˋ, ambiguous when fused),
// 4 anything but the tone-8 dot (ㄒㄧㆷ4 skips ㄒㄧㆷ̇)
const TPS_LETTER = "\\u3100-\\u312f\\u31a0-\\u31bf";
const STOP_CODAS = "ㆴㆵㆷㆻ";
const TPS_DIGIT_SOURCE = `(?<=[${STOP_CODAS}])[48]|(?<=[${TPS_LETTER}])(?<![${STOP_CODAS}])[12356789]`;
const TPS_DIGIT_TONE_RE = new RegExp(TPS_DIGIT_SOURCE, "g");
const HAS_TPS_DIGIT_TONE_RE = new RegExp(TPS_DIGIT_SOURCE);
const FINAL_TPS_DIGIT_TONE_RE = new RegExp(`(?:${TPS_DIGIT_SOURCE})\\s*$`);
const TPS_DIGIT_MARKS = { 1: "", 2: "ˋ", 3: "˪", 4: "", 5: "ˊ", 6: "ˇ", 7: "˫", 8: "̇", 9: "ˆ" };
const TPS_INITIALS = "ㄅㄆㄇㆠㄉㄊㄋㄌㄍㄎㆣㄏㄗㄘㄙㄐㄑㄒㆡㆢㄫ";
const FINAL_LOOKAHEAD = {
  1: `(?=$|[${TPS_INITIALS}]|[^${TPS_LETTER}\\u0300-\\u036fˊˇˋ˪˫ˆ])`,
  4: "(?!\\u0307)",
};
export function tpsDigitTones(input) {
  if (!HAS_TPS_DIGIT_TONE_RE.test(input)) return null;
  const tps = input.replace(TPS_DIGIT_TONE_RE, (digit) => TPS_DIGIT_MARKS[digit]);
  const finalDigit = input.match(FINAL_TPS_DIGIT_TONE_RE)?.[0].trim();
  const lookahead = FINAL_LOOKAHEAD[finalDigit] ?? "";
  return { tps, scan: fuseTps(tps) + lookahead, lookahead };
}

export function hasExplicitTpsTone(tps) {
  return TPS_EXPLICIT_TONE_RE.test(tps.normalize("NFD"));
}

// tps (with tones) → toned key without syllable spaces or a neutral-tone mark, so the data's
// fused form (≡ CSV tps_num) and a typed "ㄏㄛˋ ㄙㆤ˪" / "ㄊㄧㆩ ·ㄉㄧㄛㆷ̇" compare equal.
// A typed ˙ (U+02D9, the Zhuyin keyboards' dot key) is tone 8 right after a stop coda
// ㆴㆵㆻㆷ — the data writes that as U+0307 — and the neutral-tone mark anywhere else
// ("ㄊㄧㆩ ˙ㄉㄧㄛㆷ˙" ≡ "ㄊㄧㆩㄉㄧㄛㆷ̇"). Unspaced after a stop coda it stays tone 8 — a neutral
// syllable there needs the space ("ㄑㄧㆵ ˙ㄚˋ").
export function fuseTps(tps) {
  return tps.normalize("NFC").replace(/([ㆴㆵㆻㆷ])˙/g, "$1\u0307").replace(/[\s·˙]+/g, "");
}

// converter TPS output → one space between syllables, clause punctuation attached:
// "ㄍㆤ  ， ㄒㄧㄣ" → "ㄍㆤ，ㄒㄧㄣ" (shared with the entry pages, scripts/build-entries.mjs toTps)
export function tidyTps(tps) {
  return tps.replace(/\s*([，。；？！、])\s*/g, "$1").replace(/\s+/g, " ").trim();
}

// per tl syllable: neutral-tone (after `--`, to the end of its word, as taigi-converter marks ˙)
function neutralSyllables(tl) {
  return tl.trim().split(/\s+/).flatMap((word) =>
    word.split("--").flatMap((segment, k) =>
      segment.split("-").filter(Boolean).map((t) => k > 0 && /\p{L}/u.test(t))));
}

// fused tps (≡ CSV tps_num) → spaced with neutral-tone ˙, as the entry page writes it
// ("ㄊㄧㆩㄉㄧㄛㆷ̇" → "ㄊㄧㆩ ˙ㄉㄧㄛㆷ̇"). Unchanged when the tl / tl_num syllables do not
// rebuild the fused form (0 rows of the current data).
export function spaceTps(tps, tl, tlNum) {
  const syllables = tlNum.trim().split(/\s+/);
  const neutral = neutralSyllables(tl);
  if (neutral.length !== syllables.length) return tps;
  const spaced = tidyTps(syllables.map((s, i) => (neutral[i] ? "˙" : "") + toZhuyin(s)).join(" "));
  return fuseTps(spaced) === fuseTps(tps) ? spaced : tps;
}
