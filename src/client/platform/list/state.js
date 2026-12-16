import english from '../../../shared/i18n/locales/en/plat.js';

// The pure rules of the List Report (part 03.03): the query string a list state asks for (the server's filter contract), date presets
// for quick filters (this month, last financial year, ...), what a saved view holds, and how column choices combine. No React here,
// so Node tests drive the same code the browser runs.

export const PAGE_SIZES = [25, 50, 100, 200];
export const OPERATOR_LABELS = { eq: 'is', ne: 'is not', in: 'is one of', gte: 'from / at least', lte: 'up to / at most', between: 'between', contains: 'contains', empty: 'is empty', notempty: 'is not empty' };
export const NO_VALUE = new Set(['empty', 'notempty']);

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** Date ranges for quick filters, from today in India. The financial year runs April to March. */
export function datePresets(today) {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  const fyStart = m >= 3 ? y : y - 1;
  const prevMonth = m === 0 ? [y - 1, 11] : [y, m - 1];
  const q = Math.floor(m / 3);
  const day = new Date(today);
  const shift = (offset) => new Date(day.getTime() + offset * 86400000).toISOString().slice(0, 10);
  const monday = -((day.getUTCDay() + 6) % 7);
  return [
    { id: 'today', label: english['lr.today'], from: today, to: today },
    { id: 'yesterday', label: english['lr.yesterday'], from: shift(-1), to: shift(-1) },
    { id: 'this-week', label: english['lr.this-week'], from: shift(monday), to: shift(monday + 6) },
    { id: 'this-month', label: english['lr.this-month'], from: iso(y, m, 1), to: iso(y, m, lastDay(y, m)) },
    { id: 'last-month', label: english['lr.last-month'], from: iso(prevMonth[0], prevMonth[1], 1), to: iso(prevMonth[0], prevMonth[1], lastDay(prevMonth[0], prevMonth[1])) },
    { id: 'this-quarter', label: english['lr.this-quarter'], from: iso(y, q * 3, 1), to: iso(y, q * 3 + 2, lastDay(y, q * 3 + 2)) },
    { id: 'this-fy', label: `This FY (${fyStart}-${pad((fyStart + 1) % 100)})`, from: `${fyStart}-04-01`, to: `${fyStart + 1}-03-31` },
    { id: 'last-fy', label: `Last FY (${fyStart - 1}-${pad(fyStart % 100)})`, from: `${fyStart - 1}-04-01`, to: `${fyStart}-03-31` },
  ];
}

/** The query string for a list state: q, sort, page, pageSize and filter[key][op]=value. */
export function toQuery({ q = '', sort = '', page = 1, pageSize = 25, filters = [] } = {}, extra = {}) {
  const p = new URLSearchParams();
  if (q.trim()) p.set('q', q.trim());
  if (sort) p.set('sort', sort);
  p.set('page', String(page));
  p.set('pageSize', String(pageSize));
  for (const f of filters) {
    if (!f.key || !f.op) continue;
    if (!NO_VALUE.has(f.op) && (f.value === '' || f.value === undefined || f.value === null)) continue;
    p.set(f.op === 'eq' ? `filter[${f.key}]` : `filter[${f.key}][${f.op}]`, NO_VALUE.has(f.op) ? '1' : String(f.value));
  }
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== '') p.set(k, String(v));
  return p.toString();
}

/** One filter per key and operator: setting one replaces the earlier one with the same key and operator. */
export function setFilter(filters, next) {
  const rest = filters.filter((f) => !(f.key === next.key && f.op === next.op));
  return next.value === '' || next.value === null || next.value === undefined ? rest : [...rest, next];
}
export const removeFilter = (filters, key, op) => filters.filter((f) => !(f.key === key && (!op || f.op === op)));

/**
 * The filters an address carries (part 03.07, FR-05): `?filter[status][in]=DRAFT,SUBMITTED&filter[projectCode]=ALP` becomes
 * [{ key, op, value }], the form a list state holds, so a widget's drill-down opens the list with the same filters it counted.
 */
export function filtersFromSearch(search) {
  const out = [];
  for (const [name, value] of new URLSearchParams(search ?? '')) {
    const m = /^filter\[([A-Za-z][A-Za-z0-9_]*)\](?:\[([a-z]+)\])?$/.exec(name);
    if (!m) continue;
    const op = m[2] ?? 'eq';
    if (!(op in OPERATOR_LABELS) || (value === '' && !NO_VALUE.has(op))) continue;
    out.push({ key: m[1], op, value: NO_VALUE.has(op) ? '' : value });
  }
  return out.filter((f, i) => !out.slice(i + 1).some((g) => g.key === f.key && g.op === f.op)); // the later one of a key and operator wins
}

/** Cycle a column's sort: none -> ascending -> descending -> none, keeping it as the only sort. */
export function nextSort(current, key) {
  if (current === key) return `-${key}`;
  if (current === `-${key}`) return '';
  return key;
}

/** What a saved view stores (FR-03): columns (order and hidden), widths, filters, sort, page size, search. */
export const viewConfig = (state) => ({ columns: state.columns, hidden: state.hidden, widths: state.widths, filters: state.filters, sort: state.sort, pageSize: state.pageSize, q: state.q, ...(state.groupBy ? { groupBy: state.groupBy } : {}) }); // part 166.7: a view keeps its group-by

/** The visible columns in order: saved order first (unknown keys dropped), new columns appended, hidden ones left out. */
export function visibleColumns(all, { columns = [], hidden = [] } = {}) {
  const byKey = new Map(all.map((c) => [c.key, c]));
  const order = [...columns.filter((k) => byKey.has(k)), ...all.map((c) => c.key).filter((k) => !columns.includes(k))];
  return order.filter((k) => !hidden.includes(k)).map((k) => byKey.get(k));
}

/** Move a column one place left or right in the saved order. */
export function moveColumn(order, key, by) {
  const list = order.slice();
  const i = list.indexOf(key);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return list;
  [list[i], list[j]] = [list[j], list[i]];
  return list;
}

/** The rows to draw for a scroll position when a page is long (virtual scrolling, FR-01). */
export function windowOf({ count, rowHeight, viewport, scrollTop, overscan = 8 }) {
  if (count <= 0) return { start: 0, end: 0, before: 0, after: 0 };
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const end = Math.min(count, Math.ceil((scrollTop + viewport) / rowHeight) + overscan);
  return { start, end, before: start * rowHeight, after: (count - end) * rowHeight };
}

/** Plain words for the active filters ("Status is Draft; Total from 1000"), for chips and for the export footer. */
export function describeFilters(filters, columns, labels = OPERATOR_LABELS) {
  const label = (k) => columns.find((c) => c.key === k)?.label ?? k;
  const value = (f) => {
    const col = columns.find((c) => c.key === f.key);
    const opt = (v) => col?.options?.find(([o]) => o === v)?.[1] ?? v;
    return String(f.value).split(',').map(opt).join(', ');
  };
  return filters.map((f) => `${label(f.key)} ${labels[f.op] ?? f.op}${NO_VALUE.has(f.op) ? '' : ` ${value(f)}`}`);
}

/**
 * A list's own place in the address (opt-in, `address` on ListReport): search, sort, page, page size and the person's filters, so a reload, a shared link or Back from a record
 * opens the list as it was. Other parameters of the page are kept. `listFromSearch` reads them back; filters come from `filtersFromSearch`.
 */
export function writeListAddress(search, { q = '', sort = '', page = 1, pageSize = 25, filters = [] }, defaults = {}) {
  const p = new URLSearchParams(search ?? '');
  for (const k of [...p.keys()]) if (['q', 'sort', 'page', 'pageSize'].includes(k) || /^filter\[/.test(k)) p.delete(k);
  if (q.trim()) p.set('q', q.trim());
  if (sort && sort !== (defaults.sort ?? '')) p.set('sort', sort);
  if (page > 1) p.set('page', String(page));
  if (pageSize !== (defaults.pageSize ?? 25)) p.set('pageSize', String(pageSize));
  for (const f of filters) {
    if (!f.key || !f.op) continue;
    if (!NO_VALUE.has(f.op) && (f.value === '' || f.value === undefined || f.value === null)) continue;
    p.set(f.op === 'eq' ? `filter[${f.key}]` : `filter[${f.key}][${f.op}]`, NO_VALUE.has(f.op) ? '1' : String(f.value));
  }
  return p.toString();
}
export function listFromSearch(search) {
  const p = new URLSearchParams(search ?? '');
  const out = {};
  if (p.get('q')) out.q = p.get('q');
  if (p.get('sort')) out.sort = p.get('sort');
  const page = Number(p.get('page'));
  if (Number.isInteger(page) && page > 1) out.page = page;
  const size = Number(p.get('pageSize'));
  if (PAGE_SIZES.includes(size)) out.pageSize = size;
  return out;
}

// Keep the same wire representation for the quick chips, the panel and saved views.
export function rangeValues(filters, key) {
  const read = (op) => filters.find(f => f.key === key && f.op === op)?.value;
  const [from, to] = String(read('between') ?? '').split(',');
  return [read('gte') ?? from, read('lte') ?? to ?? ''];
}

export function setRange(filters, key, from, to) {
  const rest = filters.filter(f => f.key !== key || !['between', 'gte', 'lte'].includes(f.op));
  if (from !== '' && to !== '') return [...rest, { key, op: 'between', value: [from, to].join(',') }];
  if (from === '' && to === '') return rest;
  return [...rest, { key, op: from !== '' ? 'gte' : 'lte', value: from !== '' ? from : to }];
}

export function optionValues(filters, key) {
  return String(filters.find(f => f.key === key && ['eq', 'in'].includes(f.op))?.value ?? '').split(',').filter(Boolean);
}

export function toggleOption(filters, key, value) {
  const values = optionValues(filters, key);
  const next = values.includes(value) ? values.filter(x => x !== value) : [...values, value];
  return setFilter(removeFilter(filters, key, 'eq'), { key, op: 'in', value: next.join(',') });
}

export function sortLabels(col, statusKey) {
  if (col.type === 'status' || (statusKey && col.key === statusKey) || col.key === 'status') return ['statusAsc', 'statusDesc'];
  if (['date', 'datetime'].includes(col.type)) return ['oldest', 'newest'];
  if (['number', 'money', 'id'].includes(col.type)) return ['low', 'high'];
  return ['az', 'za'];
}
