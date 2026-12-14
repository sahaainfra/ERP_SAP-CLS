// Only for complete datasets already in the browser. If the API pages rows (page,
// pageSize, limit or offset), use its documented sort/q instead. Disable unsupported
// controls and record the table under "Tables that need server sort" in NOTES-ui.md.
import { useEffect, useMemo, useRef, useState } from 'react';
import { todayIST } from '../../../shared/dates.js';
import { useLang, useT } from '../i18n/index.js';

const read = (row, col) => col.value ? col.value(row) : row[col.key];
const blank = value => value == null || String(value).trim() === '';
const fold = (value, lang) => String(value ?? '').normalize().toLocaleLowerCase(lang);
const range = ['gte', 'lte', 'between'];

export function tableColumns(rows, columns, t) {
  return columns.map(column => {
    const col = { type: 'text', sortable: true, filterable: true, ...column };
    if (col.type === 'status') {
      const values = new Set(rows.map(row => read(row, col)).filter(v => !blank(v)).map(String));
      col.quick = values.size > 0 && values.size <= 12;
      const order = [...new Set([...(col.order ?? []).map(String), ...values])];
      col.rank = new Map(order.map((v, i) => [v, i]));
      col.options = order.filter(v => values.has(v)).map(v => [v, col.labels?.[v] ?? v]);
      col.operators = col.options.length ? ['in', 'eq'] : [];
    } else if (['boolean', 'yes/no'].includes(col.type)) {
      col.options = [['true', t('lr.yes')], ['false', t('lr.no')]];
      col.operators = ['eq'];
    } else col.operators = col.type === 'text' ? ['contains', 'eq'] : range;
    return col;
  });
}

function comparable(value, col) {
  if (blank(value)) return null;
  switch (col.type) {
    case 'number':
    case 'money': return Number.isFinite(Number(value)) ? Number(value) : null;
    case 'date': {
      const ms = new Date(value).getTime();
      return Number.isFinite(ms) ? ms : null;
    }
    case 'status': return col.rank.get(String(value));
    case 'boolean':
    case 'yes/no': return Number(['true', '1', 'yes'].includes(String(value).toLowerCase()));
    default: return String(value);
  }
}

function predicate(col, { op, value }, lang) {
  if (op === 'contains') {
    const needle = fold(value, lang);
    return row => fold(read(row, col), lang).includes(needle);
  }
  if (op === 'in') {
    const selected = new Set(String(value).split(','));
    return row => selected.has(String(read(row, col)));
  }
  const [from, to] = op === 'between' ? String(value).split(',') : [value, value];
  const lower = comparable(from, col), upper = comparable(to, col);
  return row => {
    const raw = comparable(read(row, col), col);
    if (raw == null) return false;
    if (op === 'eq') return raw === lower;
    const date = col.type === 'date';
    const current = date ? todayIST(raw) : raw;
    return (op === 'lte' || current >= (date ? from : lower)) && (op === 'gte' || current <= (date ? to : upper));
  };
}

export function selectRows(rows, columns, { q = '', filters = [], sort = '' }, lang) {
  const needle = fold(q.trim(), lang);
  const text = columns.filter(c => c.type === 'text');
  const tests = [];
  if (needle) tests.push(row => text.some(c => fold(read(row, c), lang).includes(needle)));
  for (const f of filters) {
    const col = columns.find(c => c.key === f.key && c.filterable);
    if (col) tests.push(predicate(col, f, lang));
  }
  const matches = tests.length ? rows.filter(row => tests.every(test => test(row))) : rows;
  const col = sort && columns.find(c => c.key === sort.replace(/^-/, '') && c.sortable);
  if (!col) return matches;
  const direction = sort.startsWith('-') ? -1 : 1;
  const collator = new Intl.Collator(lang, { sensitivity: 'base', numeric: true });
  // Decorate once so accessors and date parsing don't run for every comparison.
  return matches.map(row => ({ row, key: comparable(read(row, col), col) })).sort((a, b) => {
    if (a.key == null || b.key == null) return Number(a.key == null) - Number(b.key == null);
    return direction * (col.type === 'text' ? collator.compare(a.key, b.key) : a.key - b.key);
  }).map(item => item.row);
}

export function tableWindow(matches, size, limit = 100) {
  const large = size > 300;
  const rows = large ? matches.slice(0, limit) : matches;
  return { rows, large, total: matches.length, hasMore: rows.length < matches.length };
}

export function useTableControls(rows, columns, options = {}) {
  const language = useLang();
  const lang = options.lang ?? language;
  const t = useT('plat');
  const [state, setState] = useState({ q: '', filters: [], sort: '' });
  const [draft, setDraft] = useState('');
  const [limit, setLimit] = useState(100);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  function update(patch) {
    if ('q' in patch) {
      clearTimeout(timer.current);
      setDraft(patch.q);
    }
    setState(prev => ({ ...prev, ...patch }));
    setLimit(100);
  }
  function setSearch(q, immediate = false) {
    clearTimeout(timer.current);
    setDraft(q);
    if (immediate) update({ q });
    else timer.current = setTimeout(() => update({ q }), 200);
  }
  const fields = useMemo(() => tableColumns(rows, columns, t), [rows, columns, t]);
  const matches = useMemo(() => selectRows(rows, fields, state, lang), [rows, fields, state, lang]);
  const page = useMemo(() => tableWindow(matches, rows.length, limit), [matches, rows.length, limit]);
  return { ...page, columns: fields, state, update, draft, setSearch, lang,
    setSort: sort => update({ sort }), setFilters: filters => update({ filters }),
    clear: () => update({ q: '', sort: '', filters: [] }), showMore: () => setLimit(n => n + 100) };
}
