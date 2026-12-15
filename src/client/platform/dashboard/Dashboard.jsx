import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Icon from '../design/Icon.jsx';
import Truncate from '../design/Truncate.jsx';
import IconBox from '../design/IconBox.jsx';
import { DashboardFilters, WidgetError } from './DashboardTools.jsx';
import { Skeleton } from '../feedback/states.jsx';
import WidgetBody from './WidgetBody.jsx';
import { useWidgetData } from './api.js';
import { useFlagOn } from '../shell/api.js';
import { moveBy, moveTo, periodOf, removeItem, requestRegisterHref, resizeItem, setParams, spanAt, updatedText, widgetQuery, withDashFilters } from './layout.js';
import { useT, translate } from '../i18n/index.js';

// The pieces a dashboard is made of (part 03.07): the global filter bar, a widget in its frame and the grid that lays the frames out.
// Used by My Work, the Requests Overview and the Dashboard Designer's preview.

/** Project, site and period (financial-year presets) that every widget of the dashboard follows (FR-04). */
export function FilterBar({ filters, onChange, options, presets, comparison }) {
  const t = useT('plat');
  const sites = (options?.sites ?? []).filter((s) => s.projectId === filters.projectId);
  const set = (patch) => onChange({ ...filters, ...patch });
  return (
    <DashboardFilters>
    <form className="dash-filters" aria-label={t('dashboard.dashboardFilters')} onSubmit={(e) => e.preventDefault()}>
      <label>{t('dashboard.project')}<select value={filters.projectId ?? ''} onChange={(e) => set({ projectId: e.target.value ? Number(e.target.value) : null, siteId: null })}>
          <option value="">{t('dashboard.allMyProjects')}</option>
          {(options?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}
        </select>
      </label>
      <label>{t('dashboard.site')}<select value={filters.siteId ?? ''} disabled={!filters.projectId} onChange={(e) => set({ siteId: e.target.value ? Number(e.target.value) : null })}>
          <option value="">{t('dashboard.allSites')}</option>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}
        </select>
      </label>
      <label className="db-date"><span className="sr-only">{t('dashboard.period')}</span>
        <span aria-hidden="true"><Icon name="erp.action.calendar" size={16} /> {t('lr.date')}</span>
        <select aria-label={t('dashboard.period')} value={filters.preset} onChange={(e) => set({ preset: e.target.value })}>
          {presets.map((p) => <option key={p.id} value={p.id}>{t('lr.' + p.id)}</option>)}
          <option value="custom">{t('dashboard.customDates')}</option>
        </select>
      </label>
      {filters.preset === 'custom' && (
        <>
          <label>{t('dashboard.from')}<input type="date" value={filters.from ?? ''} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} /></label>
          <label>{t('dashboard.to')}<input type="date" value={filters.to ?? ''} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} /></label>
        </>
      )}
      {comparison}
    </form>
    </DashboardFilters>
  );
}

const SETTINGS = {
  'notice.text': (params, set) => (
    <>
      <label>{translate('plat', 'dashboard.titleOptional')}<input value={params.title ?? ''} maxLength={80} onChange={(e) => set({ ...params, title: e.target.value })} /></label>
      <label>{translate('plat', 'dashboard.notice')}<textarea value={params.text ?? ''} maxLength={1000} rows={3} aria-invalid={!params.text} onChange={(e) => set({ ...params, text: e.target.value })} /></label>
      {!params.text && <span className="field-error">{translate('plat', 'dashboard.writeTheNotice')}</span>}
    </>
  ),
  'requests.top': (params, set) => (
    <label>{translate('plat', 'dashboard.howManyRows')}<input type="number" min={3} max={20} value={params.limit ?? 5} onChange={(e) => set({ ...params, limit: Math.min(20, Math.max(3, Number(e.target.value) || 5)) })} /></label>
  ),
};

/** A card that fails to draw says so in its own frame; the rest of the page stays (part 166.5). */
class CardBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(prev) {
    if (this.state.failed && prev.updatedAt !== this.props.updatedAt) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <WidgetError title={this.props.title} onRetry={() => {
      this.setState({ failed: false });
      this.props.retry();
    }} />;
  }
}

/** Card sizes on the 12-column grid (part 166.5, FR-01): S a quarter, M a half, L two thirds, XL the whole width. */
export const CARD_SIZES = [['S', 3], ['M', 6], ['L', 8], ['XL', 12]];

function widgetIcon(code, type) {
  if (code.includes('.hse.')) return 'erp.kpi.safety';
  if (code.includes('.hr.')) return 'erp.kpi.people';
  if (code.includes('.stores.')) return 'erp.kpi.quantity';
  if (/^ov\.(tower|qs|budget)\./.test(code)) return 'erp.kpi.money';
  return ({ calendar: 'erp.action.calendar', todo: 'erp.action.approve', alerts: 'erp.action.notify',
    list: 'erp.action.inbox', map: 'erp.action.location', actions: 'erp.action.create' })[type] ?? 'erp.kpi.count';
}

/** One widget: title, when it was last read, refresh and open, and its body in the standard states. In edit mode it also carries the move, size and remove controls. */
function WidgetFrame({ item, widget, filters, presets, edit, index, count, onChange, layout, onDrill, drag, currentResultsOnly, requestOptions, onMetric, compare }) {
  const tt = useT('plat');
  const [local, setLocal] = useState({});
  const [, tick] = useState(0);
  const params = useMemo(() => ({ ...item.params, ...local }), [item.params, local]);
  const query = widgetQuery(filters, presets, params);
  const q = useWidgetData(item.widget, query, { refreshSec: widget.refreshSec });
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const v5 = useFlagOn('ff.ui.p16605'); // part 166.5: card sizes S/M/L/XL and the source of each card
  const settings = widget.paramsKey && SETTINGS[widget.paramsKey];
  const label = widget.title;
  // Reuse only current, visible KPIs for comparison and the Home chart.
  const metric = widget.type === 'kpi' && !q.isPlaceholderData && !q.isError && !q.data?.data?.masked ? q.data?.data : null;
  useEffect(() => {
    if (!metric || !onMetric) return undefined;
    onMetric(item.id, metric);
    return () => onMetric(item.id, null);
  }, [item.id, metric, onMetric]);
  // Dashboard drilldowns must match the filter selection and the last successful read.
  const hideResult = currentResultsOnly && (q.isPlaceholderData || q.isError || !q.data);
  const list = ['list', 'todo', 'alerts', 'topn'].includes(widget.type);
  const destination = widget.drillRoute ?? (list && q.data?.data?.drill);
  const viewAll = requestOptions !== undefined && widget.drillRoute === '/admin/sample-requests'
    ? q.data?.data?.drill ?? requestRegisterHref(q.data?.filters, requestOptions)
    : destination && withDashFilters(destination, { ...filters, ...periodOf(filters, presets) });
  let body;
  if (q.isPending || (currentResultsOnly && q.isPlaceholderData)) body = <Skeleton label={`Loading ${label}`} rows={2} />;
  else if (q.isError) {
    body = q.error?.status === 403
      ? <p className="muted wd-masked" role="status"><Icon name="erp.action.lock" size={16} /> {q.error.message}</p>
      : <WidgetError title={label} onRetry={() => q.refetch()} />;
  } else body = <CardBoundary updatedAt={q.dataUpdatedAt} title={label} retry={q.refetch}><WidgetBody viewAll={viewAll} compare={compare} widget={widget} result={q.data} onDrill={onDrill} setLocal={setLocal} /></CardBoundary>;
  const btn = (text, onClick, disabled = false) => <button type="button" className="btn btn-small" aria-label={`${text}: ${label}`} onClick={onClick} disabled={disabled}>{text}</button>;
  return (
    <article
      className={`dash-item wd ui-card wd-${widget.type}${edit ? ' is-editing' : ''}${drag.over === item.id ? ' is-over' : ''}`} data-widget={item.widget} data-testid={`widget-${item.widget}`} aria-labelledby={`wd-${item.id}`}
      draggable={edit} onDragStart={edit ? (e) => drag.start(e, item.id) : undefined} onDragOver={edit ? (e) => drag.over_(e, item.id) : undefined} onDrop={edit ? (e) => drag.drop(e, index) : undefined} onDragEnd={edit ? drag.end : undefined}
    >
      <header className="wd-head ui-card-head">
        {edit && <span className="wd-grip" aria-hidden="true" title={tt('dashboard.dragToMove')}>⠿</span>}
        {!edit && <IconBox name={widgetIcon(item.widget, widget.type)} tint="blue" />}
        <h2 id={`wd-${item.id}`} className="wd-title"><Truncate text={label} lines={2} /></h2>
        <span className="wd-meta small muted" data-testid="widget-updated">{q.data && !hideResult ? updatedText(q.data.asOf) : ''}</span>
        <button type="button" className="btn btn-small wd-refresh" aria-label={`Refresh ${label}`} onClick={() => q.refetch()} disabled={q.isFetching}><Icon name="erp.action.refresh" size={14} /></button>
      </header>
      {edit && (
        <div className="wd-edit" role="group" aria-label={`Arrange ${label}`}>
          {btn('Move earlier', () => onChange(moveBy(layout, item.id, -1)), index === 0)}
          {btn('Move later', () => onChange(moveBy(layout, item.id, 1)), index === count - 1)}
          {v5 && (
            <span className="wd-sizes" role="group" aria-label={`Size of ${label}`}>
              {CARD_SIZES.map(([name, w]) => <button key={name} type="button" className="btn btn-small" aria-pressed={item.w === w} aria-label={`Size ${name}: ${label}`} onClick={() => onChange(resizeItem(layout, item.id, { w }))}>{name}</button>)}
            </span>
          )}
          {btn('Narrower', () => onChange(resizeItem(layout, item.id, { w: item.w - 1 })), item.w <= 1)}
          {btn('Wider', () => onChange(resizeItem(layout, item.id, { w: item.w + 1 })), item.w >= 12)}
          {btn('Shorter', () => onChange(resizeItem(layout, item.id, { h: item.h - 1 })), item.h <= 1)}
          {btn('Taller', () => onChange(resizeItem(layout, item.id, { h: item.h + 1 })), item.h >= 4)}
          {btn('Remove', () => onChange(removeItem(layout, item.id)))}
          <span className="muted small">{tt('dashboard.wideTall', { w: item.w ?? '', h: item.h ?? '' })}</span>
          {settings && <fieldset className="wd-settings"><legend>{tt('dashboard.settings')}</legend>{settings(item.params ?? {}, (p) => onChange(setParams(layout, item.id, p)))}</fieldset>}
        </div>
      )}
      <div className="wd-body ui-card-body" aria-busy={currentResultsOnly ? q.isFetching : undefined}>{body}</div>
      {/* the Fiori card footer (part 166.2, U-03): "View all" opens the list behind the widget with the dashboard's project and site */}
      {!hideResult && v5 && q.data?.data?.source && <p className="wd-source small muted" data-testid="widget-source">{tt('dashboard.source', { source: q.data.data.source ?? '' })}</p>}
      {!hideResult && viewAll && !edit && <div className="ui-card-foot wd-foot"><a href={viewAll} onClick={(e) => { e.preventDefault(); onDrill(viewAll); }} aria-label={`Open ${label}`} data-testid="widget-view-all">{tt('dashboard.viewAll')}{' '}<span aria-hidden="true">›</span></a></div>}
    </article>
  );
}

const useWidth = (ref) => {
  // the first frame takes the window's width (a phone draws the phone layout at once, not the desktop's and then the phone's: layout shift, 166.4)
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1280 : Math.max(320, Math.round(window.innerWidth))));
  useLayoutEffect(() => {
    // The sidebar can put the grid in a different column layout from the window.
    // Measure before the first paint, then follow resizes of the grid itself.
    if (!ref.current) return undefined;
    setW(ref.current.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return w;
};

/** The layout on its twelve-column grid. Phones get one column and tablets six; in edit mode a place is moved by drag-and-drop or by buttons. */
export function DashboardGrid({ layout, catalogue, filters, presets, edit = false, onChange = () => {}, onDrill, currentResultsOnly = false, requestOptions, onMetric, compare = true, afterKpis, reports }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
  const drag = {
    over,
    start: (e, id) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); setDragging(id); },
    over_: (e, id) => { e.preventDefault(); setOver(id); },
    drop: (e, index) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain') || dragging; if (id) onChange(moveTo(layout, id, index)); setDragging(null); setOver(null); },
    end: () => { setDragging(null); setOver(null); },
  };
  const byCode = new Map(catalogue.map((w) => [w.code, w]));
  const frames = layout.map((item, i) => {
    const widget = byCode.get(item.widget);
    if (!widget) return null;
    return <WidgetFrame key={item.id} onMetric={onMetric} compare={compare} requestOptions={requestOptions} currentResultsOnly={currentResultsOnly} item={item} widget={widget} filters={filters} presets={presets} edit={edit} index={i} count={layout.length} layout={layout} onChange={onChange} onDrill={onDrill} drag={drag} />;
  });
  // On the standard Home layout place a role's live cards beside their report links.
  // A widget is mounted once so refresh, decisions and drill-downs share one state.
  const placed = new Set();
  const take = (...codes) => {
    const i = layout.findIndex((item, index) => !placed.has(index) && codes.includes(item.widget));
    if (i < 0) return null;
    placed.add(i);
    return frames[i];
  };
  const home = reports?.(take);
  // Keep today's site indicators together at the head of the workforce overview.
  // DOM, tab and visual order agree, including when the filter sheet returns focus.
  const siteIndicators = ['ov.wf.attendance_today', 'ov.wf.present', 'ov.wf.labour_on_site'];
  const indicators = [];
  const charts = [];
  const lists = [];
  layout.forEach((item, i) => {
    if (placed.has(i) || !frames[i]) return;
    const kind = byCode.get(item.widget).type;
    const cell = (
      <div key={item.id} className="dash-cell" data-kind={kind}
        style={{ gridColumn: `span ${spanAt(item, width)}`, gridRow: `span ${item.h}` }}>
        {frames[i]}
      </div>
    );
    if (!afterKpis) charts.push(cell);
    else if (siteIndicators.includes(item.widget) || kind === 'kpi') indicators.push(cell);
    else if (['topn', 'alerts', 'todo', 'list', 'table'].includes(kind)) lists.push(cell);
    else charts.push(cell);
  });
  return (
    <div ref={ref} className="dash-grid" data-testid="dashboard-grid" data-edit={edit || undefined}>
      {home}
      {indicators}
      {afterKpis && <div className="db-between">{afterKpis}</div>}
      {charts}
      {lists}
    </div>
  );
}
