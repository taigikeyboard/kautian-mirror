// Entry header actions: bookmark, copy the headword, share the entry link (Web Share, else clipboard),
// copy the word card image, the same entry on the official site (ids match: ?id=2379 ↔ sutian /su/2379/).
import { copyWordCard } from "./word-card.js";

const COPY_SVG = `<svg viewBox="0 0 20 20" aria-hidden="true">
  <rect x="7" y="7" width="9.5" height="9.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <path d="M13 4.5V4a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 4v6.5A1.5 1.5 0 0 0 5 12h.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;
const SHARE_SVG = `<svg viewBox="0 0 20 20" aria-hidden="true">
  <path d="M10 12.5V2.75M6.5 6 10 2.5 13.5 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M7 8.5H5.5a1.5 1.5 0 0 0-1.5 1.5v6a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-6a1.5 1.5 0 0 0-1.5-1.5H13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;
const CARD_SVG = `<svg viewBox="0 0 20 20" aria-hidden="true">
  <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <circle cx="7" cy="8" r="1.25" fill="currentColor"/>
  <path d="M3.5 14.5l4-3.75 2.75 2.5 2.75-3.25 4 4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
</svg>`;
// one star path; filled while the entry is bookmarked
const starSvg = (isFilled) => `<svg viewBox="0 0 20 20" aria-hidden="true">
  <path d="M10 2.75l2.2 4.6 5.05.65-3.7 3.5.95 5-4.5-2.45-4.5 2.45.95-5-3.7-3.5 5.05-.65z" fill="${isFilled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
</svg>`;
// arrow out of a box: opens the official page in a new tab
const SUTIAN_SVG = `<svg viewBox="0 0 20 20" aria-hidden="true">
  <path d="M11.5 3.5h5v5M16.5 3.5 9.5 10.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M14.5 11.5v3.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5h3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;
const SUTIAN_LABEL = "連去教典（開新分頁）";
const DONE_SVG = `<svg viewBox="0 0 20 20" aria-hidden="true">
  <path d="M4.5 10.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const CARD_LABEL = "複製字卡圖片";
const FEEDBACK_MS = 1500;

// one round icon control (button or link) with its label as tooltip and accessible name
function iconAction(tag, svg, label) {
  const node = document.createElement(tag);
  node.className = "entry-action";
  node.title = label;
  node.setAttribute("aria-label", label);
  node.innerHTML = svg;
  return node;
}

function iconButton(svg, label, onClick) {
  const button = iconAction("button", svg, label);
  button.type = "button";
  button.addEventListener("click", () => onClick(button));
  return button;
}

// a link styled as the icon buttons: navigation stays a real link (new tab, copy link address)
function sutianLink(id) {
  const link = iconAction("a", SUTIAN_SVG, SUTIAN_LABEL);
  link.href = `https://sutian.moe.edu.tw/und-hani/su/${id}/`;
  // new tab: SUTIAN_LABEL says so, as screen readers do not announce it
  link.target = "_blank";
  link.rel = "noopener";
  return link;
}

// swap the icon to a check mark for a moment, then restore it
function flashDone(button, svg, label, doneLabel) {
  button.innerHTML = DONE_SVG;
  // aria-label too, so a screen reader hears the result, not the action's name
  button.title = doneLabel;
  button.ariaLabel = doneLabel;
  setTimeout(() => {
    button.innerHTML = svg;
    button.title = label;
    button.ariaLabel = label;
  }, FEEDBACK_MS);
}

function copyText(text, button, svg, label, doneLabel) {
  navigator.clipboard.writeText(text).then(
    () => flashDone(button, svg, label, doneLabel),
    (err) => console.warn("clipboard.write.failed", err.name),
  );
}

// shows and flips the entry's 收藏 state
function bookmarkButton(entry, bookmarks) {
  const button = iconButton("", "", () => showState(bookmarks.toggle(entry)));
  function showState(isBookmarked) {
    const label = isBookmarked ? "取消收藏" : "收藏";
    button.innerHTML = starSvg(isBookmarked);
    button.title = label;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", String(isBookmarked));
  }
  showState(bookmarks.has(entry.id));
  return button;
}

// entry: { id, hanzi, tl }; bookmarks: createBookmarks() store
export function entryActions(entry, bookmarks) {
  const box = document.createElement("div");
  box.className = "entry-actions";
  // same "漢字 台羅" shape as the entry's tab title
  const headword = `${entry.hanzi} ${entry.tl.join("/")}`;
  box.append(
    bookmarkButton(entry, bookmarks),
    iconButton(COPY_SVG, "複製詞目", (button) => copyText(headword, button, COPY_SVG, "複製詞目", "已複製")),
    iconButton(SHARE_SVG, "分享連結", (button) => {
      const url = `${location.origin}${location.pathname}?id=${entry.id}`;
      if (!navigator.share) return copyText(url, button, SHARE_SVG, "分享連結", "連結已複製");
      navigator.share({ title: document.title, url }).catch((err) => {
        // AbortError: the user closed the share sheet
        if (err.name !== "AbortError") console.warn("share.failed", err.name);
      });
    }),
    iconButton(CARD_SVG, CARD_LABEL, (button) => {
      // disabled while drawing so a double click doesn't draw the card twice
      button.disabled = true;
      copyWordCard(entry)
        .then((isCopied) => isCopied && flashDone(button, CARD_SVG, CARD_LABEL, "字卡已複製"))
        .catch((err) => console.warn("word-card.failed", entry.id, err.name, err.message))
        .finally(() => (button.disabled = false));
    }),
    sutianLink(entry.id),
  );
  return box;
}
