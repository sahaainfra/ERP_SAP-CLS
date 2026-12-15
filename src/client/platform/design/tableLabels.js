// Labels for the phone cards of tables (UI v3). Below 600 px every table reads as cards (styles.css, ui-v3.css): each cell shows
// its column name from data-label above the value. Many tables were written before that and name only some cells, so on a phone
// their values appear without a name. This fills in the data-label that a cell lacks from its column header, once for the whole
// application, by watching the page. A label written by the page (often translated or shorter) is never changed, and a table
// that stays a table on a phone (data-no-cards: matrices, registers, Gantt) or has more than one header row is left alone.
// Ported from the first UI v3 layer (closed PR #8, responsiveTables.js); there it also decided which tables became cards,
// which main's layer does in CSS.

/** The header names of a table, one per column (a header spanning columns names each of them), or null to leave it alone. */
export function columnNames(table) {
  if (table.closest('[data-no-cards]')) return null;
  const head = table.tHead;
  if (!head || head.rows.length !== 1) return null;
  return headerNames(head.rows[0]);
}

export function headerNames(row) {
  const names = [];
  for (const cell of row.cells) {
    const name = (cell.getAttribute('aria-label') || cell.textContent || '').trim();
    for (let i = 0; i < (cell.colSpan || 1); i += 1) names.push(name);
  }
  return names;
}

/** Fill the missing data-label of the body cells; returns how many were filled. */
export function labelTable(table) {
  const names = columnNames(table);
  return names ? fillLabels(table, names) : 0;
}

export function fillLabels(table, names, includeRowHeaders = false) {
  let filled = 0;
  for (const body of table.tBodies) {
    for (const row of body.rows) {
      let col = 0;
      for (const cell of row.cells) {
        const name = names[col];
        col += cell.colSpan || 1;
        // only data cells: a row header (th) is the card's title; a cell spanning the row (an empty or total row) has no column
        if ((!includeRowHeaders && cell.tagName !== 'TD') || cell.hasAttribute('data-label') || !name || (cell.colSpan || 1) > 1) continue;
        cell.setAttribute('data-label', name);
        filled += 1;
      }
    }
  }
  return filled;
}

const tablesIn = (el) => (el.tagName === 'TABLE' ? [el] : [...el.querySelectorAll('table'), ...(el.closest?.('table') ? [el.closest('table')] : [])]);

/** Watch the page and label tables as they appear or change; returns a function that stops watching. */
export function installTableLabels(doc = document, label = labelTable) {
  if (typeof MutationObserver === 'undefined' || !doc.body) return () => {};
  let queued = new Set();
  let frame = 0;
  const flush = () => {
    frame = 0;
    const items = queued;
    queued = new Set();
    for (const el of items) if (el.isConnected) for (const t of tablesIn(el)) label(t);
  };
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (el) queued.add(el);
    }
    if (!frame) frame = (window.requestAnimationFrame ?? setTimeout)(flush);
  });
  observer.observe(doc.body, { childList: true, subtree: true });
  for (const t of doc.querySelectorAll('table')) label(t);
  return () => {
    observer.disconnect();
    if (frame) (window.cancelAnimationFrame ?? clearTimeout)(frame);
  };
}
