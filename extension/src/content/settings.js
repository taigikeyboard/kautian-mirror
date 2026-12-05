// User-facing display settings, persisted in chrome.storage.sync.
// The options page writes; the content script reads and live-updates.
export const DEFAULT_SETTINGS = {
  showPoj: true, // show 白話字 (POJ) in dropdown rows
  showTps: false, // show 方音符號 (TPS) in dropdown rows
  // the site's 選單顯示 switches (src/index.html); default on, as there
  showGloss: true, // 釋義: first 華語釋義 at the row's end
  showProverbs: true, // 俗語: proverb-like entries
  showVariants: true, // 異用字: entries matched by a 異用字 spelling
  showReadingHint: true, // 又唸作／合音唸作: the headword reading beside a typed 又唸作-type reading
  zhuyinOrVowel: true, // ㄜ 對應 or: a typed ㄜ also finds the or / er vowel (engine query option)
  showRandomWord: true, // show the random-word button beside 「搜尋」
  showRandomProverb: true, // show the random-proverb button beside 「搜尋」
  fontScale: 85, // dropdown font size, percent of the host site's base size
  rememberRecent: true, // rank recently opened entries first (stored locally)
};

// Drops the rows the 俗語 / 異用字 switches hide; the site's dropdown (src/main.js) uses it too.
// A result is the best-ranked form of its entry, so an entry whose 異用字 spelling outranks
// its 正字 hit goes with it.
export function visibleResults(results, settings) {
  return results.filter((res) =>
    (settings.showProverbs || !res.proverb) && (settings.showVariants || res.via?.kind !== "variant"));
}

// Returns a live settings object plus a getter. `onChange` fires after the
// stored values arrive and whenever the user flips a switch in the options page.
export function watchSettings(storageArea, onChange) {
  const current = { ...DEFAULT_SETTINGS };
  if (storageArea?.get) {
    storageArea.get(DEFAULT_SETTINGS, (stored) => {
      Object.assign(current, stored);
      onChange?.();
    });
    storageArea.onChanged?.addListener((changes) => {
      for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (key in changes) current[key] = changes[key].newValue;
      }
      onChange?.();
    });
  }
  return () => current;
}
