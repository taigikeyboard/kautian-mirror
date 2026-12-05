// 進階 panel: 漢字 + 讀音 fields compose a shareable ?q= 字=音 query (行為 + hîng-uî → 行=hîng為=uî)

const HAN_RE = /\p{Script=Han}/u;
// one 字=音 pair, as extension/src/search/mixed.js TOKEN_RE reads it
const PAIR_RE = /\s*(\p{Script=Han})\s*[=＝]\s*([\p{Script=Latin}\p{M}0-9ⁿᴺ]+)/uy;
const SYLLABLE_SPLIT_RE = /[-\s]+/;

// 漢字 / 讀音 → query; either side may be empty. Both filled → one pair per character, so the
// character and syllable counts must match: null when they do not.
export function composeQuery(hanzi, reading) {
  hanzi = hanzi.trim();
  reading = reading.trim();
  if (!hanzi || !reading) return hanzi || reading;
  const chars = Array.from(hanzi);
  const syllables = reading.split(SYLLABLE_SPLIT_RE).filter(Boolean);
  if (!chars.every((char) => HAN_RE.test(char)) || chars.length !== syllables.length) return null;
  return chars.map((char, i) => `${char}=${syllables[i]}`).join("");
}

// a query made only of 字=音 pairs → [漢字, 讀音] (the inverse of composeQuery), else null
export function splitQuery(query) {
  const chars = [];
  const syllables = [];
  const text = query.trim();
  PAIR_RE.lastIndex = 0;
  while (PAIR_RE.lastIndex < text.length) {
    const pair = PAIR_RE.exec(text);
    if (!pair) return null;
    chars.push(pair[1]);
    syllables.push(pair[2]);
  }
  return chars.length ? [chars.join(""), syllables.join("-")] : null;
}

// group: the element holding toggle + panel; onSearch(query): run the search;
// searchInput: the main box, read to prefill the fields
export function initAdvancedSearch({ group, toggle, panel, searchInput, onSearch }) {
  const { hanzi, reading } = panel.elements;
  const preview = panel.querySelector(".advanced-preview");
  const submit = panel.querySelector("[type=submit]");

  // the query the fields make, or why they make none
  const showPreview = () => {
    const query = composeQuery(hanzi.value, reading.value);
    preview.textContent = query ?? "字數佮音節數愛仝款";
    preview.hidden = query === "";
    submit.disabled = !query;
  };
  const open = () => {
    panel.reset();
    const pair = splitQuery(searchInput.value);
    if (pair) [hanzi.value, reading.value] = pair;
    showPreview();
    panel.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    hanzi.focus();
  };
  const close = ({ refocus = false } = {}) => {
    if (panel.hidden) return;
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    if (refocus) toggle.focus();
  };

  toggle.addEventListener("click", () => (panel.hidden ? open() : close()));
  panel.addEventListener("input", showPreview);
  panel.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = composeQuery(hanzi.value, reading.value);
    if (!query) return;
    close({ refocus: true });
    onSearch(query);
  });
  // same IME guard as suggest.js: Safari ends a composition with a keyCode 229 keydown
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229) close({ refocus: true });
  });
  // focus moving out of the 進階 group (Tab past 搜揣, the "/" shortcut), a click elsewhere or
  // Back closes it. A null relatedTarget is a click, which pointerdown judges: Safari does not
  // focus a clicked button, so clicking 進階 itself would otherwise close and reopen the panel
  group.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !group.contains(event.relatedTarget)) close();
  });
  document.addEventListener("pointerdown", (event) => {
    if (!group.contains(event.target)) close();
  });
  window.addEventListener("popstate", () => close());
}
