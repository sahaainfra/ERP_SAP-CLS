import { useCallback, useEffect, useMemo, useState } from 'react';
import { DashboardGrid, FilterBar } from './Dashboard.jsx';
import { useCatalogue, useDashboard, useResetPersonal, useSavePersonal } from './api.js';
import { addWidget, sameLayout } from './layout.js';
import { datePresets } from '../list/state.js';
import { todayIst } from '../forms/dates.js';
import { useContextOptions } from '../shell/api.js';
import { Banner } from '../feedback/Feedback.jsx';
import { QueryState, errorInfo, navigateTo } from '../../modules/core/pages/ui.jsx';
import PageHeader from '../design/PageHeader.jsx';
import { useShellWidth } from '../shell/useShellWidth.js';
import { EmptyState, Skeleton } from '../feedback/states.jsx';
import { useT } from '../i18n/index.js';

// Keep the page links below the fold while the role, filters and layout resolve.
export function HomeSkeleton() {
  const t = useT('plat');
  return <div className="db-home-loading" aria-busy="true">
    <Skeleton label={t('board.insights')} rows={3} />
    <div className="tiles kpi-row db-summary" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} rows={3} />)}
    </div>
    <div className="db-reports" aria-hidden="true">
      {Array.from({ length: 3 }, (_, i) => <div className="db-report" key={i}><Skeleton rows={6} /></div>)}
    </div>
  </div>;
}

/** The filters a dashboard opens with: what its layout saved, else this financial year, with the person's working project if they have one. */
const startFilters = (saved, selected) => ({ projectId: saved.projectId ?? selected?.projectId ?? null, siteId: saved.siteId ?? (saved.projectId ? null : selected?.siteId) ?? null, preset: saved.preset ?? 'this-fy', from: saved.from, to: saved.to });

/**
 * A dashboard of widgets for the signed-in person (part 03.07, FR-03/04/06): the filter bar, the grid, and "Customise" to arrange their own copy.
 * The copy is kept on the server, so it follows the person to any device (T-03); "Reset" gives it up for the default of their role.
 */
export default function DashboardView({ code, heading, crumb, intro, embedded = false, currentResultsOnly = false, summary, reports }) {
  const t = useT('plat');
  const phone = !useShellWidth(600);
  const [compare, setCompare] = useState(true);
  const [metrics, setMetrics] = useState({});
  const onMetric = useCallback((id, metric) => {
    setMetrics(previous => {
      const next = { ...previous };
      if (metric) next[id] = metric;
      else delete next[id];
      return next;
    });
  }, []);
  const dash = useDashboard(code);
  const cat = useCatalogue();
  const ctx = useContextOptions(true);
  const presets = useMemo(() => datePresets(todayIst()), []);
  const [filters, setFilters] = useState(null);
  const [draft, setDraft] = useState(null); // the layout being arranged; null when not customising
  const [message, setMessage] = useState(null);
  const save = useSavePersonal(code);
  const reset = useResetPersonal(code);

  useEffect(() => {
    if (dash.data && !ctx.isPending && !filters) setFilters(startFilters(dash.data.filters ?? {}, ctx.data?.selected));
  }, [dash.data, ctx.data, filters]);

  const pending = [dash, cat].find((q) => q.isPending || q.isError);
  heading ??= t('board.insights');
  const headId = embedded ? `dash-${code}-h` : 'page-title';
  const plainHead = embedded ? <h2 id={headId}>{heading}</h2> : <PageHeader id={headId} title={heading} />;
  if (summary && !pending?.isError && (pending || !filters)) return <HomeSkeleton />;
  if (pending) return <section aria-labelledby={headId}>{plainHead}{summary}<QueryState query={pending} what={heading} /></section>;
  if (!filters) return <section aria-labelledby={headId}>{plainHead}{summary}</section>;

  const view = dash.data;
  const layout = draft ?? view.layout;
  const dirty = draft !== null && !sameLayout(draft, view.layout);
  const incomplete = draft?.some((i) => i.widget === 'notice.text' && !i.params?.text?.trim());
  const drill = (to) => { navigateTo(to); };
  const doSave = async () => {
    setMessage(null);
    try {
      await save.mutateAsync({ layout: draft, filters: { ...(filters.projectId ? { projectId: filters.projectId } : {}), ...(filters.siteId ? { siteId: filters.siteId } : {}), preset: filters.preset, ...(filters.preset === 'custom' ? { from: filters.from, to: filters.to } : {}) }, ...(view.version ? { version: view.version } : {}) });
      setDraft(null);
      setMessage({ tone: 'success', text: 'Your layout is saved. It follows you to every device.' });
    } catch (err) {
      const info = errorInfo(err);
      setMessage({ tone: 'error', text: `${info.form}${info.correlationId ? ` (Correlation ID ${info.correlationId})` : ''}` });
    }
  };
  const doReset = async () => {
    if (!window.confirm('Go back to the default dashboard of your role? Your own arrangement will be removed.')) return;
    try { await reset.mutateAsync(); setDraft(null); setMessage({ tone: 'success', text: 'Your own layout is removed. You see the default of your role.' }); } catch (err) { setMessage({ tone: 'error', text: errorInfo(err).form }); }
  };
  const comparison = Object.values(metrics).some(m => m.trendPct != null) && (
    <label className="db-compare"><input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} />
      {t('board.compare')}</label>
  );
  const bar = <FilterBar filters={filters} onChange={setFilters} options={ctx.data} presets={presets} comparison={comparison} />;
  const kpisFirst = ['ov-hr', 'ov-hse', 'ov-workforce'].includes(code) && view.source === 'system' && !draft && layout.length > 0;
  const homeReports = reports && !draft ? take => reports({
    filters, layout, metrics, catalogue: cat.data, take: view.source === 'personal' ? undefined : take,
  }) : undefined;
  const origin = { system: 'the standard layout', role: `the default of your role ${view.roleCode ?? ''}`.trim(), personal: 'your own layout' }[view.source];
  return (
    <section aria-labelledby={headId} className={`dash${embedded ? ' dash-embedded' : ''}`} data-dashboard={code} data-testid="dashboard" data-source={view.source}>
      {(() => { const actions = (<>{draft === null ? (
          <>
            {view.hasPersonal && <button type="button" className="btn" onClick={doReset} disabled={reset.isPending}>{t('dashboardView.resetToDefault')}</button>}
            <button type="button" className="btn" onClick={() => { setDraft(view.layout); setMessage(null); }} data-testid="customise">{t('dashboardView.customise')}</button>
          </>
        ) : (
          <>
            <label className="dash-add">{t('dashboardView.addAWidget')}<select value="" onChange={(e) => { const w = cat.data.find((c) => c.code === e.target.value); if (w) setDraft(addWidget(draft, w, w.paramsKey === 'notice.text' ? { text: '' } : w.paramsKey === 'requests.top' ? { limit: 5 } : {})); }} data-testid="add-widget">
                <option value="">{t('dashboardView.choose')}</option>
                {cat.data.map((w) => <option key={w.code} value={w.code}>{w.title}</option>)}
              </select>
            </label>
            <button type="button" className="btn btn-primary" onClick={doSave} disabled={!dirty || incomplete || save.isPending} data-testid="save-layout">{t('dashboardView.saveMyLayout')}</button>
            <button type="button" className="btn" onClick={() => { if (!dirty || window.confirm('Discard your changes to the layout?')) setDraft(null); }}>{t('dashboardView.cancel')}</button>
          </>
        )}</>);
        if (phone && !embedded) return <>
          <PageHeader id={headId} title={view.name ?? heading} crumb={crumb} subtitle={intro} />
          <div className="dash-embedded-actions">{actions}</div>
        </>;
        return embedded
          ? <div className="dash-embedded-head"><h2 id={headId}>{heading}</h2><span className="dash-embedded-actions">{actions}</span></div>
          : <PageHeader id={headId} title={view.name ?? heading} crumb={crumb} subtitle={intro} actions={actions} />; })()}
      {message && <Banner tone={message.tone === 'error' ? 'error' : 'success'} testId="dash-message" onClose={() => setMessage(null)}>{message.text}</Banner>}
      {view.omitted > 0 && <p className="muted small" data-testid="dash-omitted">{t('dashboardView.widget', { omitted: view.omitted ?? '' })}{view.omitted === 1 ? " " + t('dashboardView.is') : t('dashboardView.sAre')}{' '}{t('dashboardView.notShownBecauseYour')}{' '}{view.omitted === 1 ? t('dashboardView.itNeeds') : t('dashboardView.theyNeed')}.</p>}
      {(!embedded || draft !== null) && <p className="muted small" data-testid="dash-origin">{t('dashboardView.showing', { origin: origin ?? '' })}.{draft !== null ? " " + t('dashboardView.dragAWidgetBy') : ''}</p>}
      {!kpisFirst && bar}
      {summary}
      {layout.length === 0
        ? <>{homeReports?.()}<div data-testid="dash-empty"><EmptyState compact title={t('dashboardView.thisDashboardHasNo')} /></div></>
        : <DashboardGrid reports={homeReports} onMetric={onMetric} compare={compare} afterKpis={kpisFirst && bar} requestOptions={code === 'requests-overview' ? ctx.data ?? null : undefined} currentResultsOnly={currentResultsOnly} layout={layout} catalogue={cat.data} filters={filters} presets={presets} edit={draft !== null} onChange={setDraft} onDrill={drill} />}
    </section>
  );
}
