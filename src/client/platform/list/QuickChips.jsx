import Icon from '../design/Icon.jsx';
import { useT } from '../i18n/index.js';
import { datePresets, describeFilters, OPERATOR_LABELS, optionValues, rangeValues, removeFilter, setFilter, setRange, sortLabels, toggleOption } from './state.js';
import { todayIst } from '../forms/dates.js';

export function DateChoice({ filters, field, change, custom, quick = false }) {
  const t = useT('plat');
  const [from, to] = rangeValues(filters, field);
  const presets = datePresets(todayIst());
  const active = from || to;
  const id = presets.find(p => p.from === from && p.to === to)?.id ?? (active ? 'custom' : '');
  return <label className={quick ? 'lr-date lr-chip' + (active ? ' is-on' : '') : 'lr-date-field'}>
    {quick && <><Icon name={active ? 'erp.action.approve' : 'erp.action.calendar'} size={16} />{t('lr.date')}</>}
    <select aria-label={t('listReport.dateRange')} value={quick && id === 'custom' ? 'selected' : id} onChange={e => {
      const preset = presets.find(p => p.id === e.target.value);
      if (e.target.value === 'custom') custom(e.target);
      else change(setRange(filters, field, preset?.from ?? '', preset?.to ?? ''));
    }}>
      {quick && id === 'custom' && <option hidden value="selected">{t('lr.custom')}</option>}
      <option value="">{t('listReport.anyDate')}</option>
      {presets.map(p => <option key={p.id} value={p.id}>{t('lr.' + p.id)}</option>)}
      <option value="custom">{t('lr.custom')}</option>
    </select>
  </label>;
}

export function QuickChips({ columns, filters, statusKey, mineFilter, user, dateKey, change, custom }) {
  const t = useT('plat');
  const status = columns.find(c => c.key === statusKey && c.filterable && c.operators.includes('in'));
  const selected = optionValues(filters, statusKey);
  const mine = mineFilter && filters.some(f => f.key === mineFilter.key && f.op === 'eq' && f.value === user);
  if (!status?.options?.length && !mineFilter && !dateKey) return null;
  const chip = (key, label, on, next, aria) => <button key={key} type="button" className={'lr-chip' + (on ? ' is-on' : '')} aria-label={aria} aria-pressed={on} onClick={() => change(next())}>
    {on && <Icon name="erp.action.approve" size={16} />}{label}
  </button>;
  return <div className="lr-quick" role="group" aria-label={t('listReport.quickFilters')}>
    {status?.options?.map(([v, label]) => chip(v, label, selected.includes(String(v)), () => toggleOption(filters, statusKey, String(v))))}
    {mineFilter && chip('mine', t('lr.mine'), mine, () => mine ? removeFilter(filters, mineFilter.key, 'eq') : setFilter(filters, { key: mineFilter.key, op: 'eq', value: user }), t('listReport.myRecords'))}
    {dateKey && <DateChoice quick field={dateKey} filters={filters} change={change} custom={custom} />}
  </div>;
}

export function ActiveFilters({ filters, columns, sort, statusKey, update, clear }) {
  const t = useT('plat');
  const sorted = sort && columns.find(c => c.key === sort.replace(/^-/, ''));
  if (!filters.length && !sorted) return null;
  const words = describeFilters(filters, columns, Object.fromEntries(Object.keys(OPERATOR_LABELS).map(op => [op, t('lr.' + op)])));
  const presets = datePresets(todayIst());
  const chip = (key, word, remove) => <li key={key} className="lr-chip is-on">{word}
    <button type="button" className="link" aria-label={t('lr.remove', { word })} onClick={remove}><Icon name="erp.action.reject" size={16} /></button>
  </li>;
  return <ul className="lr-active" aria-label={t('listReport.activeFilters')}>
    {filters.map((f, i) => {
      const preset = f.op === 'between' && presets.find(p => f.value === p.from + ',' + p.to);
      const word = preset ? (columns.find(c => c.key === f.key)?.label ?? f.key) + ': ' + t('lr.' + preset.id) : words[i];
      return chip(f.key + '-' + f.op, word, () => update({ filters: removeFilter(filters, f.key, f.op) }));
    })}
    {sorted && chip('sort', t('lr.sorted', { field: sorted.label, direction: t('lr.' + sortLabels(sorted, statusKey)[Number(sort.startsWith('-'))]) }), () => update({ sort: '' }))}
    {clear && <li><button type="button" className="link" onClick={clear}>{t('listReport.clearAll')}</button></li>}
  </ul>;
}
