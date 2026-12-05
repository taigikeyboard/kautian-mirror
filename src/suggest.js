// Accessible suggestion dropdown (ARIA combobox), adapted from the extension's
// content/ui.js: <a href> rows, textContent only, listeners bound once,
// IME-safe keyboard handling. Positioned by CSS inside the search form.
import { dropdownMaxHeight } from "../extension/src/content/ui.js";
import { el, exampleRow, filterLinks, resultRow } from "./render.js";

const BOX_GAP = 8; // matches .suggest top: calc(100% + 8px)

// onDismiss runs on every hide (Escape, outside click, navigation) so the caller
// can cancel pending suggestion updates that would otherwise reopen the list.
// keepOpenWithin: elements whose clicks leave the list open (the settings panel, the search type)
// onFilter(query): a filter link was picked — the caller puts query in the box and re-renders
export function createSuggest({ input, box, onOpen, onSubmit, onDismiss, onFilter, keepOpenWithin }) {
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", box.id);
  input.setAttribute("aria-expanded", "false");

  let rows = [];
  let active = -1;

  function setActive(idx, { scroll = false } = {}) {
    rows[active]?.classList.remove("active");
    rows[active]?.setAttribute("aria-selected", "false");
    active = idx;
    const row = rows[active];
    if (!row) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    row.classList.add("active");
    row.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", row.id);
    if (scroll) row.scrollIntoView({ block: "nearest" });
  }

  function clear() {
    setActive(-1);
    box.replaceChildren();
    rows = [];
  }

  function hide() {
    onDismiss();
    if (box.hidden) return;
    box.hidden = true;
    input.setAttribute("aria-expanded", "false");
    setActive(-1);
  }

  function show() {
    // shrink to the viewport space below the input, like the extension
    box.style.maxHeight = `${dropdownMaxHeight(input.getBoundingClientRect().bottom + BOX_GAP, window.innerHeight)}px`;
    box.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function addOption(row) {
    row.id = `suggest-${rows.length}`;
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", "false");
    box.append(row);
    rows.push(row);
  }

  // out: engine query() result { results, error }; errors show on the results page only
  // examples: 例句 hits listed after the headwords, under a non-selectable 例句 label
  // choices: filterChoices() — 讀音 / 漢字 links pinned to the list's top edge (CSS sticky), where
  // filters usually sit; the bar is always there (全部 at least), so rows never shift when links
  // come and go. Picking one filters this list in place (onFilter).
  // Links, not options, so arrow keys still walk the rows only
  // isExamplesOnly: a 例句 search type, where the 例句 label would only repeat the type
  function render({ results, error }, examples = [], choices, { isExamplesOnly = false } = {}) {
    clear();
    // a new list starts at its top, not where the previous one was scrolled to
    box.scrollTop = 0;
    if (error || (!results.length && !examples.length)) return hide();
    box.append(filterLinks(choices));
    results.forEach((res) => addOption(resultRow(res)));
    if (examples.length) {
      if (!isExamplesOnly) {
        const heading = el("div", "suggest-heading", "例句");
        heading.setAttribute("role", "presentation");
        box.append(heading);
      }
      examples.forEach((example) => addOption(exampleRow(example, { isCompact: true })));
    }
    show();
    // arrow-key scrolling keeps the active row clear of the sticky links bar
    box.style.scrollPaddingTop = `${box.firstElementChild.offsetHeight}px`;
  }

  input.addEventListener("keydown", (ev) => {
    // let an in-progress IME composition own arrows/Enter
    if (ev.isComposing || ev.keyCode === 229) return;
    if (ev.key === "Escape") return hide();
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (!box.hidden && rows[active]) onOpen(rows[active]);
      else onSubmit();
      hide();
      return;
    }
    if (box.hidden || !rows.length) return;
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      setActive((active + 1) % rows.length, { scroll: true });
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      setActive((active - 1 + rows.length) % rows.length, { scroll: true });
    }
  });

  box.addEventListener("mousemove", (ev) => {
    const idx = rows.indexOf(ev.target.closest(".row"));
    if (idx >= 0 && idx !== active) setActive(idx);
  });
  // row clicks are plain <a href> links the app's link router follows; a filter link filters the
  // list instead (default prevented, so the router skips it). A tap between links (the filter
  // gaps, the 例句 label) leaves the list open
  box.addEventListener("click", (ev) => {
    const choice = ev.target.closest(".filter-links a");
    if (choice) {
      ev.preventDefault();
      onFilter(choice.dataset.query);
    } else if (ev.target.closest("a")) {
      hide();
    }
  });
  // Escape from a Tab-focused link inside the list, as from the input
  box.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    hide();
    input.focus();
  });

  document.addEventListener("pointerdown", (ev) => {
    if (ev.target !== input && !box.contains(ev.target) && !keepOpenWithin.some((area) => area.contains(ev.target))) hide();
  });

  // clearActive: typing invalidates the highlighted row before new results arrive
  return { render, hide, clearActive: () => setActive(-1), isOpen: () => !box.hidden };
}
