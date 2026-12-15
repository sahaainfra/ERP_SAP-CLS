import { useEffect } from 'react';
import { fillLabels, headerNames, installTableLabels } from '../design/tableLabels.js';

// PACK-10: phone cards for every table. Below 600 px the stylesheet turns each table row into a card and writes a cell's `data-label`
// above its value (styles.css, `td::before`). Tables built by the List Report or written with `data-label` already read well; the many
// pages with a plain <table> showed bare values with no captions. This fills in the missing labels from the column headers, for every
// table on the page and for rows added later, without changing any page. It never overwrites a label a page set itself.

export const PHONE = '(max-width: 599.98px)';

/** The text of each column of a table, by position, from the last header row (a header cell spanning n columns names all n). */
export function headerLabels(table) {
  const head = table.tHead?.rows?.[table.tHead.rows.length - 1];
  return head ? headerNames(head).map((name) => name.replace(/\s+/g, ' ')) : [];
}

/** PACK-10 also handles multi-row headers and row headings. */
export function labelTable(table) {
  const labels = headerLabels(table);
  return labels.some(Boolean) ? fillLabels(table, labels, true) : 0;
}

/** Label every table in a part of the page. */
export function labelTables(root) {
  let n = 0;
  for (const t of root.querySelectorAll('table')) n += labelTable(t);
  return n;
}

/** While `enabled` and the screen is phone-sized, keep the tables of the page labelled as they are drawn and redrawn. */
export function useTableCardLabels(enabled) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.matchMedia || typeof MutationObserver === 'undefined') return undefined;
    const mq = window.matchMedia(PHONE);
    // Watch only changed tables instead of scanning the whole document per mutation.
    let stop;
    const sync = () => {
      stop?.();
      stop = mq.matches ? installTableLabels(document, labelTable) : undefined;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => { stop?.(); mq.removeEventListener('change', sync); };
  }, [enabled]);
}
