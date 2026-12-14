import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from '../design/Icon.jsx';
import { useT } from '../i18n/index.js';
import { ColumnChooser, ViewsMenu } from './ViewsMenu.jsx';
import SortMenu from './SortMenu.jsx';
import FilterPanel from './FilterPanel.jsx';
import { ActiveFilters, QuickChips } from './QuickChips.jsx';

export const useMedia = (q) => {
  const [on, setOn] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q).matches : false));
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(q);
    const on2 = () => setOn(mq.matches);
    mq.addEventListener('change', on2);
    return () => mq.removeEventListener('change', on2);
  }, [q]);
  return on;
};

export function useMenuDismiss() {
  // the drop-down menus (views, columns, export, filters, row actions) close on a click outside them or on Escape
  useEffect(() => {
    const closeOthers = (target) => document.querySelectorAll('details.lr-menu[open]').forEach((d) => { if (!d.contains(target)) d.open = false; });
    const onDown = (e) => closeOthers(e.target);
    const onKey = (e) => { if (e.key !== 'Escape' || e.target.closest('dialog')) return;
      const current = document.querySelector('details.lr-menu[open]');
      closeOthers(null);
      current?.querySelector('summary').focus(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, []);
}

function Search({ title, q, update, draftSearch }) {
  const [value, setValue] = useState(q);
  const timer = useRef(null);
  useEffect(() => {
    setValue(q);
    return () => clearTimeout(timer.current);
  }, [q]);
  function search(text, immediate) {
    clearTimeout(timer.current);
    setValue(text);
    draftSearch(text);
    if (text === q) return;
    if (immediate) update({ q: text });
    else timer.current = setTimeout(() => update({ q: text }), 300);
  }
  return <SearchInput title={title} value={value} search={search} />;
}

function SearchInput({ title, value, search, label }) {
  const t = useT('plat');
  const input = useRef(null);
  return <div className="lr-search-box" role="search">
    <Icon name="erp.action.search" size={20} />
    <input ref={input} type="search" className="lr-search" aria-label={label ?? t('lr.searchFor', { title })} placeholder={t('lr.searchFor', { title: title.toLowerCase() })}
      value={value} onChange={e => search(e.target.value, false)}
      onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); search(value, true); } }} />
    {value && <button type="button" aria-label={t('lr.clearSearch')} onClick={() => { search('', true); input.current.focus(); }}><Icon name="erp.action.reject" size={16} /></button>}
  </div>;
}

// Measure available list space, including when the sidebar or the assistant changes width.
function useCompact(bar, phone) {
  const threshold = useRef(0);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    if (phone) return undefined;
    const row = bar.current;
    const observer = new ResizeObserver(() => {
      const search = row.querySelector('.lr-search-box');
      // Closed disclosures have no width. Remember the width needed before folding.
      if (compact) {
        if (row.clientWidth >= threshold.current) setCompact(false);
        return;
      }
      const min = parseFloat(getComputedStyle(row).getPropertyValue('--erp-list-search'));
      if (search.offsetWidth < min) {
        threshold.current = row.scrollWidth + min - search.offsetWidth;
        setCompact(true);
      }
    });
    observer.observe(row);
    if (!compact) observer.observe(row.querySelector('.lr-search-box'));
    return () => observer.disconnect();
  }, [bar, phone, compact]);
  return !phone && compact;
}

export default function Toolbar({ title, draftSearch, meta, phone, state, update, defaultSort, columns, statusKey, mineFilter, dateKey, user,
  newAction, viewProps, saveColumns, canExport, exportAs, exporting, exportFormats, groupable = [], local, searchLabel }) {
  const t = useT('plat');
  const bar = useRef(null);
  const compact = useCompact(bar, phone || Boolean(local));
  const [panel, setPanel] = useState(null);
  const opener = useRef(null);
  const [revision, resetSearch] = useState(0);
  const { filters, sort, groupBy = '' } = state;
  const clear = () => { resetSearch(n => n + 1); update({ filters: [], q: '', sort: defaultSort, groupBy: '' }); };
  const change = next => update({ filters: next });
  const open = (el, custom = false) => { opener.current = el; setPanel({ custom }); };
  const extras = !local && <>
    <ViewsMenu {...viewProps} onApply={v => { resetSearch(n => n + 1); viewProps.onApply(v); }} />
    {!phone && <ColumnChooser all={columns} order={state.columns} hidden={state.hidden}
      onChange={({ order, hidden }) => saveColumns({ columns: order, hidden })} onReset={() => saveColumns({ columns: [], hidden: [], widths: {} })} />}
  </>;
  const more = (compact || canExport || groupable.length > 0) && <details className="lr-menu lr-more" data-testid={canExport ? 'export-menu' : undefined}>
    <summary className="btn" data-testid="list-more" title={canExport ? t('listReport.export') : undefined}><Icon name="erp.action.more" size={20} /><span>{t('lr.more')}</span></summary>
    <div className="lr-pop lr-pop-right lr-pop-export">
      {compact && extras}
      {canExport && <div role="group" aria-label={t('listReport.exportTheCurrentView')}>
        <strong><Icon name="erp.action.export" size={16} /> {exporting ? t('lr.exporting', { format: exporting.toUpperCase() }) : t('listReport.export')}</strong>
        <p className="muted small">{t('listReport.theRowsOfThe')} {meta && t('lr.rowsCount', { count: meta.total })}</p>
        <div className="actions">{exportFormats.map(f => <button key={f} type="button" className="btn btn-small" disabled={Boolean(exporting) || !meta?.total} onClick={() => exportAs(f)}>{f.toUpperCase()}</button>)}</div>
      </div>}
      {groupable.length > 0 && <label className="lr-group">{t('listReport.groupBy')}<select value={groupBy} data-testid="list-group-by"
        onChange={e => update({ groupBy: e.target.value, ...(e.target.value ? { sort: e.target.value } : {}) })}>
        <option value="">{t('listReport.none')}</option>
        {groupable.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
      </select></label>}
    </div>
  </details>;
  return <div className="lr-controls">
    <div className="lr-heading">
      <p className="lr-title" data-testid="list-title"><strong>{title}</strong> <span className="muted" aria-live="polite" aria-atomic="true" data-testid="list-count">{meta && '(' + meta.total + ')'}</span></p>
      {newAction && <button type="button" className="btn btn-primary" onClick={newAction.onClick}><Icon name="erp.action.create" size={20} />{newAction.label}</button>}
      {phone && more}
    </div>
    <div className="lr-bar" ref={bar}>
      {local ? <SearchInput title={title} value={local.draft} search={local.setSearch} label={searchLabel} />
        : <Search key={revision} title={title} q={state.q} update={update} draftSearch={draftSearch} />}
      <SortMenu {...{ columns, statusKey, sort, defaultSort, phone, update }} />
      <button type="button" className="btn" aria-haspopup="dialog" data-testid="filter-sheet-open" onClick={e => open(e.currentTarget)}>
        <Icon name="erp.action.filter" size={20} />{t('listReport.filters')}{filters.length > 0 && <span className="lr-count">{filters.length}</span>}
      </button>
      {!compact && extras}
      {!phone && more}
    </div>
    <QuickChips {...{ columns, filters, statusKey, mineFilter, user, dateKey, change }} custom={el => open(el, true)} />
    <ActiveFilters {...{ columns, filters, statusKey, update, clear }} sort={sort === defaultSort ? '' : sort} />
    {panel && <FilterPanel {...{ title, columns, filters, statusKey, dateKey, opener }} custom={panel.custom} close={() => setPanel(null)} apply={change} />}
  </div>;
}
