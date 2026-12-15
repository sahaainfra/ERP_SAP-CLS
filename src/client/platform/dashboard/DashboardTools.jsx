import { useEffect, useRef, useState } from 'react';
import Icon from '../design/Icon.jsx';
import { useT } from '../i18n/index.js';
import { datePresets } from '../list/state.js';
import { todayIst } from '../forms/dates.js';
import PhoneDialog from '../shell/PhoneDialog.jsx';
import { useShellWidth } from '../shell/useShellWidth.js';
import './dashboard.css';

// Keep the original filter inputs, selected values and change handlers on both layouts.
export function DashboardFilters({ children }) {
  const t = useT('plat');
  const wide = useShellWidth(600);
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  useEffect(() => { if (wide) setOpen(false); }, [wide]);
  if (wide) return <div className="db-tools">{children}</div>;
  return <div className="db-tools">
    <button ref={trigger} type="button" className="btn db-trigger" aria-haspopup="dialog" aria-expanded={open}
      data-testid="dashboard-filters-button" onClick={() => setOpen(true)}>
      <Icon name="erp.action.filter" />{t('board.filters')}
    </button>
    <PhoneDialog open={open} onClose={() => setOpen(false)} label={t('dashboard.dashboardFilters')} returnFocus={trigger} className="db-sheet">
      <div className="db-sheet-body">
        <h2>{t('dashboard.dashboardFilters')}</h2>
        {children}
        <button type="button" className="btn btn-primary" data-testid="dashboard-filters-done" onClick={() => setOpen(false)}>{t('board.done')}</button>
      </div>
    </PhoneDialog>
  </div>;
}

// Detailed dashboards already own their date range. Choose both ends together.
export function RangePresets({ from, to, onChange, max, precision = 'range' }) {
  const t = useT('plat');
  const presets = datePresets(todayIst()).flatMap(p => {
    if (precision === 'day' && p.from !== p.to) return [];
    if (precision === 'month') {
      if (!['this-month', 'last-month'].includes(p.id)) return [];
      return [{ ...p, from: p.from.slice(0, 7), to: p.to.slice(0, 7) }];
    }
    return [max && p.to > max ? { ...p, to: max } : p];
  });
  const current = presets.find(p => p.from === from && p.to === to);
  return <label className="db-date">{t('lr.date')}
    <select value={current?.id ?? ''} onChange={event => {
      const next = presets.find(p => p.id === event.target.value);
      if (next) onChange({ from: next.from, to: next.to });
    }}>
      <option value="" disabled>{t('lr.custom')}</option>
      {presets.map(p => <option key={p.id} value={p.id}>{t('lr.' + p.id)}</option>)}
    </select>
  </label>;
}

export function MonthPresets({ month, onChange }) {
  return <RangePresets precision="month" from={month} to={month} onChange={range => onChange(range.from)} />;
}

export function WidgetError({ title, onRetry }) {
  const t = useT('plat');
  return <div role="alert" className="db-failure" data-testid="card-failed">
    <span>{t('board.failed', { title })}</span>
    <button type="button" className="btn" onClick={onRetry}><Icon name="erp.action.refresh" size={16} />{t('board.retry')}</button>
  </div>;
}
