import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n/index.js';
import PhoneDialog from '../shell/PhoneDialog.jsx';
import { DateChoice, ActiveFilters } from './QuickChips.jsx';
import { NO_VALUE, optionValues, rangeValues, removeFilter, setFilter, setRange, toggleOption } from './state.js';

function FilterBuilder({ columns, onAdd }) {
  const t = useT('plat');
  const filterable = columns.filter((c) => c.filterable && c.operators.length);
  const [key, setKey] = useState(filterable[0]?.key ?? '');
  const col = filterable.find((c) => c.key === key);
  const [op, setOp] = useState(col?.operators[0] ?? 'eq');
  const [value, setValue] = useState('');
  const [to, setTo] = useState('');
  useEffect(() => { if (col && !col.operators.includes(op)) setOp(col.operators[0]); }, [col, op]);
  if (!col) return null;
  const input = (v, set, label) => (col.options
    ? <select aria-label={label} value={v} onChange={(e) => set(e.target.value)}><option value="">{t('listReport.choose')}</option>{col.options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>
    : <input aria-label={label} type={col.type === 'date' || col.type === 'datetime' ? 'date' : 'text'} inputMode={['money', 'number'].includes(col.type) ? 'decimal' : undefined} value={v} onChange={(e) => set(e.target.value)} />);
  return (
    <form className="lr-builder" onSubmit={(e) => { e.preventDefault(); onAdd({ key, op, value: NO_VALUE.has(op) ? '1' : op === 'between' ? `${value},${to}` : value }); setValue(''); setTo(''); }} aria-label={t('listReport.addAFilter')}>
      <select aria-label={t('listReport.field')} value={key} onChange={(e) => { setKey(e.target.value); setValue(''); setTo(''); }}>{filterable.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
      <select aria-label={t('listReport.operator')} value={op} onChange={(e) => setOp(e.target.value)}>{col.operators.map((o) => <option key={o} value={o}>{t('lr.' + o)}</option>)}</select>
      {!NO_VALUE.has(op) && input(value, setValue, t('lr.value'))}
      {op === 'between' && input(to, setTo, t('lr.upTo'))}
      <button type="submit" className="btn btn-small" disabled={!NO_VALUE.has(op) && (value === '' || (op === 'between' && to === ''))}>{t('listReport.addFilter')}</button>
    </form>
  );
}

function Field({ col, filters, change }) {
  const t = useT('plat');
  const { type, key, options, operators } = col;
  const [search, setSearch] = useState('');
  const start = useRef(null);
  const date = ['date', 'datetime'].includes(type);
  const value = op => filters.find(f => f.key === key && f.op === op)?.value ?? '';
  const set = (op, v) => change(setFilter(filters, { key, op, value: v }));
  if (options?.length) {
    const selected = optionValues(filters, key);
    const bool = options.length === 2 && options.every(([, label]) => /^(yes|no|true|false)$/i.test(label));
    if (bool || !operators.includes('in')) return <select aria-label={col.label} value={selected[0] ?? ''}
      onChange={e => change(setFilter(removeFilter(filters, key, 'in'), { key, op: 'eq', value: e.target.value }))}>
      <option value="">{t('lr.any')}</option>
      {options.map(([v, l]) => <option key={v} value={v}>{bool ? t(/^(yes|true)$/i.test(l) ? 'lr.yes' : 'lr.no') : l}</option>)}
    </select>;
    return <>
      {options.length > 8 && <input type="search" aria-label={t('lr.searchFor', { title: col.label })} placeholder={t('listReport.search')} value={search} onChange={e => setSearch(e.target.value)} />}
      <div className="lr-options">
        {options.filter(([, l]) => String(l).toLowerCase().includes(search.trim().toLowerCase())).map(([v, l]) =>
          <label key={v}><input type="checkbox" checked={selected.includes(String(v))} onChange={() => change(toggleOption(filters, key, String(v)))} />{l}</label>)}
      </div>
    </>;
  }
  if (date || ['money', 'number'].includes(type)) {
    const [from, to] = rangeValues(filters, key);
    return <>
      {date && <DateChoice field={key} filters={filters} change={change} custom={() => start.current.focus()} />}
      <div className="lr-range">
        <label>{t(date ? 'lr.from' : 'lr.min')}<input ref={start} type={date ? 'date' : 'number'} step={date ? 1 : 'any'} value={from} onChange={e => change(setRange(filters, key, e.target.value, to))} /></label>
        <label>{t(date ? 'lr.to' : 'lr.max')}<input type={date ? 'date' : 'number'} step={date ? 1 : 'any'} value={to} onChange={e => change(setRange(filters, key, from, e.target.value))} /></label>
      </div>
    </>;
  }
  const op = operators.includes('contains') ? 'contains' : 'eq';
  return <input aria-label={col.label} placeholder={t('lr.' + op)} value={value(op)} onChange={e => set(op, e.target.value)} />;
}

export default function FilterPanel({ title, columns, filters, statusKey, dateKey, custom, opener, close, apply }) {
  const t = useT('plat');
  const [draft, change] = useState(filters);
  const [all, showAll] = useState(false);
  const drag = useRef(null);
  const trap = e => {
    if (e.key !== 'Tab') return;
    const items = [...e.currentTarget.querySelectorAll('button:enabled, input:enabled, select:enabled, summary')]
      .filter(el => el.getClientRects().length);
    const first = items[0], last = items.at(-1);
    if (e.shiftKey && e.target === first) { e.preventDefault(); last.focus(); }
    if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus(); }
  };
  const priority = c => custom && c.key === dateKey ? 0 : filters.some(f => f.key === c.key) ? 1
    : [statusKey, dateKey].includes(c.key) ? 2 : c.options?.length || c.type === 'money' ? 3 : 4;
  const fields = columns.filter(c => c.filterable && c.operators?.length).sort((a, b) => priority(a) - priority(b));
  return <PhoneDialog open returnFocus={opener} className="lr-sheet lr-panel is-open" label={t('lr.filtersOf', { title })} onClose={close}>
    <div className="lr-panel-content" data-testid="filter-sheet" onKeyDown={trap}>
      <div className="lr-grip" aria-hidden="true" onPointerDown={e => { drag.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerUp={e => { if (drag.current !== null && e.clientY - drag.current > e.currentTarget.offsetHeight * 2) close(); drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }} />
      <div className="lr-sheet-head">
        <strong>{t('listReport.filters')}</strong>
        <button className="btn" type="button" onClick={close} data-testid="filter-sheet-close">{t('listReport.done')}</button>
      </div>
      <div className="lr-panel-body">
        {fields.slice(0, all ? fields.length : 6).map(col => <fieldset key={col.key}>
          <legend>{col.label}</legend>
          <Field col={col} filters={draft} change={change} />
        </fieldset>)}
        {!all && fields.length > 6 && <button type="button" className="link" onClick={() => showAll(true)}>{t('lr.allFields')}</button>}
        <details><summary className="btn" aria-label={t('listReport.moreFilters')}>{t('lr.conditions')}</summary>
          <FilterBuilder columns={columns} onAdd={f => change(setFilter(draft, f))} />
          <ActiveFilters filters={draft} columns={columns} update={patch => change(patch.filters)} />
        </details>
      </div>
      <div className="lr-sheet-foot">
        <button type="button" className="btn" onClick={() => change([])}>{t('listReport.clearAll')}</button>
        <button type="button" className="btn btn-primary" onClick={() => { apply(draft); close(); }}>{t('lr.apply')}</button>
      </div>
    </div>
  </PhoneDialog>;
}
