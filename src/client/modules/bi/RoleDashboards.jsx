import { DashboardFilters } from '../../platform/dashboard/DashboardTools.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import DashboardView from '../../platform/dashboard/DashboardView.jsx';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from './api.js';
import { FormErrors, Scroll, useAct } from './biParts.jsx';

// Part 27.10: the role dashboard (the default dashboard of each role, on the 03.07 framework: a person's own copy, then the role default approved
// in the Dashboard Designer, then the layout of the role) and the Dashboard Inventory (technical console report: every widget with its source,
// use and status, the dashboards, the role coverage and the scan for hard-coded figures).

const read = async (path) => (await api.get(path)).data;
const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)); const s = p.toString(); return s ? `?${s}` : ''; };

export function RoleDashboard() {
  const t = useT('rd');
  const { number } = useFormat();
  usePageTitle(t('title'));
  const q = useQuery({ queryKey: ['bi', 'role-dashboard'], queryFn: () => read('/bi/role-dashboard'), retry: false });
  const roles = q.data?.roles ?? [];
  return <section aria-labelledby="rd-h" data-testid="bi-role-dashboard" className="fin-page fin-masters bi-rd">
    <PageHeader id="rd-h" title={t('title')} subtitle={roles.length ? t('for', { roles: roles.map((r) => r.name).join(', ') }) : t('subtitle')} />
    {q.error && q.error.status !== 404 && <ErrorState error={q.error} onRetry={q.refetch} />}
    {q.data && (roles.length
      ? <p className="muted" data-testid="rd-scope">{t('scope', { roles: roles.map((r) => t('scopeRole', { name: r.name, n: number(String(r.widgets), { decimals: 0 }) })).join('; ') })}</p>
      : <p className="muted" role="note" data-testid="rd-none">{t('none')}</p>)}
    <DashboardView code="role-dashboard" embedded />
  </section>;
}

const STATUS_TONE = { OK: 'APPROVED', REVIEW: 'AT_RISK', RETIRED: 'DRAFT', NO_PROVIDER: 'REJECTED' };
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/bi/dashboard-inventory${p.toString() ? `?${p}` : ''}`);
};

const NO_FILTER = { module: '', status: '', source: '' };
export function DashboardInventory() {
  const t = useT('rd');
  const { number, dateTime } = useFormat();
  const search = useSearch();
  usePageTitle(t('inv.title'));
  const filters = { module: search.get('module') ?? '', status: search.get('status') ?? '', source: search.get('source') ?? '' };
  const filtered = Boolean(filters.module || filters.status || filters.source);
  const view = search.get('view') === 'roles' ? 'roles' : search.get('view') === 'dashboards' ? 'dashboards' : 'widgets';
  const q = useQuery({ queryKey: ['bi', 'inventory', filters], queryFn: () => read(`/bi/dashboard-inventory${qs(filters)}`), retry: false, placeholderData: (p) => p });
  // the whole inventory (the same query when no filter is set): the modules to choose from and the count the filtered one is part of
  const all = useQuery({ queryKey: ['bi', 'inventory', NO_FILTER], queryFn: () => read('/bi/dashboard-inventory'), retry: false });
  const [format, setFormat] = useState('xlsx');
  const exp = useAct(); const [exported, setExported] = useState(null);
  const scan = useAct(); const [scanned, setScanned] = useState(null);
  if (q.error?.status === 403) return <NoPermission what={t('inv.noPermission')} permission="bi.dashboard_inventory.view" />;
  if (q.isPending) return <section><PageHeader title={t('inv.title')} /><Skeleton label={t('inv.title')} rows={8} /></section>;
  if (q.error) return <section><PageHeader title={t('inv.title')} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const d = q.data; const T = d.totals;
  const n = (v) => number(String(v), { decimals: 0 });
  const modules = (all.data?.byModule ?? d.byModule).map((m) => m.module).sort();
  const clear = <button type="button" className="btn" onClick={() => go({ module: '', status: '', source: '' })} data-testid="inv-clear">{t('inv.clear')}</button>;
  const chart = { categories: d.byModule.map((m) => m.module), series: [{ name: t('inv.widgets'), values: d.byModule.map((m) => m.count), drill: d.byModule.map((m) => `/bi/dashboard-inventory?module=${m.module}`) }] };
  const scope = [filters.module && t('inv.scopeModule', { m: filters.module }), filters.status && t('inv.scopeStatus', { s: t(`st.${filters.status}`) }), filters.source && t('inv.scopeSource', { s: t(`src.${filters.source}`) })].filter(Boolean);
  const download = async () => {
    setExported(null);
    if (await exp.go(() => downloadReport(`/api/v1/bi/dashboard-inventory/export${qs({ ...filters, format })}`, `dashboard-inventory.${format}`).then(() => true))) setExported(t('inv.exported', { n: n(d.widgets.length), format: format.toUpperCase() }));
  };
  const rescan = async () => {
    setScanned(null);
    const r = await scan.go(() => api.post('/bi/dashboard-inventory/scans', {}, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } }).then((x) => x.data ?? x));
    if (r) setScanned(r.available === false ? t('inv.scanNone') : t('inv.scanned', { files: n(r.files ?? 0), n: n(r.findings?.length ?? 0) }));
  };
  const sum = (rows, k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
  return <section aria-labelledby="inv-h" data-testid="bi-dashboard-inventory" className="fin-page fin-masters bi-inv db-detail" data-view={view}>
    <PageHeader id="inv-h" title={t('inv.title')} subtitle={t('inv.subtitle', { at: dateTime(d.asOf) })}
      actions={<span className="actions-row"><label className="sr-only" htmlFor="inv-format">{t('format')}</label><select id="inv-format" value={format} onChange={(e) => setFormat(e.target.value)} data-testid="inv-format">{['xlsx', 'csv', 'pdf'].map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select>
        <button type="button" className="btn" onClick={download} disabled={exp.busy} aria-busy={exp.busy || undefined} data-testid="inv-export">{exp.busy ? t('inv.exporting') : t('export')}</button></span>} />
    <FormErrors error={exp.error} testid="inv-errors" />
    {exported && <p role="status" data-testid="inv-exported">{exported}</p>}
    <p className="muted" data-testid="inv-scope">{t('inv.scope', { n: n(T.widgets), all: n(all.data?.totals?.widgets ?? T.widgets) })} {scope.length ? scope.join(' · ') : t('inv.scopeAll')} {t('inv.scopeExport', { n: n(T.widgets) })}</p>
    <DashboardFilters>
    <div className="actions-row" data-testid="inv-params">
      <Field name="inv-module" label={t('inv.module')}><select id="inv-module" value={filters.module} onChange={(e) => go({ module: e.target.value })} data-testid="inv-f-module"><option value="">{t('all')}</option>{[...new Set([...modules, ...(filters.module ? [filters.module] : [])])].map((m) => <option key={m} value={m}>{m}</option>)}</select></Field>
      <Field name="inv-status" label={t('inv.status')}><select id="inv-status" value={filters.status} onChange={(e) => go({ status: e.target.value })} data-testid="inv-f-status"><option value="">{t('all')}</option>{['OK', 'REVIEW', 'RETIRED', 'NO_PROVIDER'].map((s) => <option key={s} value={s}>{t(`st.${s}`)}</option>)}</select></Field>
      <Field name="inv-source" label={t('inv.source')}><select id="inv-source" value={filters.source} onChange={(e) => go({ source: e.target.value })} data-testid="inv-f-source"><option value="">{t('all')}</option>{['CERTIFIED_METRIC', 'OVERVIEW_SERVICE', 'OWNER_SERVICE', 'FRAMEWORK'].map((s) => <option key={s} value={s}>{t(`src.${s}`)}</option>)}</select></Field>
      {filtered && clear}
    </div>
    </DashboardFilters>
    <KpiRow testid="inv-tiles" label={t('inv.title')}>
      <KpiTile testid="inv-total" label={t('inv.widgets')} kind="count" value={n(T.widgets)} to="/bi/dashboard-inventory">{t('inv.statusSum')}</KpiTile>
      <KpiTile testid="inv-ok" label={t('st.OK')} kind="count" value={n(T.ok)} tone="success" to="/bi/dashboard-inventory?status=OK" />
      <KpiTile testid="inv-review" label={t('st.REVIEW')} kind="count" value={n(T.review)} tone={T.review ? 'warning' : 'success'} to="/bi/dashboard-inventory?status=REVIEW" />
      <KpiTile testid="inv-retired" label={t('st.RETIRED')} kind="count" value={n(T.retired)} to="/bi/dashboard-inventory?status=RETIRED" />
      <KpiTile testid="inv-noprovider" label={t('st.NO_PROVIDER')} kind="count" value={n(T.noProvider)} tone={T.noProvider ? 'error' : 'success'} to="/bi/dashboard-inventory?status=NO_PROVIDER" />
      <KpiTile testid="inv-certified" label={t('src.CERTIFIED_METRIC')} kind="count" value={n(T.certified)} to="/bi/dashboard-inventory?source=CERTIFIED_METRIC" />
      <KpiTile testid="inv-roles" label={t('inv.rolesCovered')} kind="people" value={`${n(T.rolesCovered)} / ${n(T.roles)}`} tone={T.rolesCovered === T.roles ? 'success' : 'warning'} to="/bi/dashboard-inventory?view=roles">{t('inv.coveredRule')}</KpiTile>
      <KpiTile testid="inv-scan" label={t('inv.scan')} kind="risk" value={d.scan.available ? n(d.scan.findings.length) : '—'} tone={!d.scan.available ? 'neutral' : d.scan.findings.length ? 'error' : 'success'}>{d.scan.available ? t('inv.scanFiles', { n: n(d.scan.files) }) : t('inv.scanNone')}</KpiTile>
    </KpiRow>
    <Card title={t('inv.byModule')} subtitle={t('inv.byModuleSub')} testid="inv-chart">{d.byModule.length ? <Chart type="bar" data={chart} title={t('inv.byModule')} onDrill={(to) => navigateTo(to)} exportName="widgets-by-module" /> : <EmptyState compact title={t('inv.empty')} />}</Card>
    <div role="tablist" aria-label={t('inv.views')} className="tabs" data-testid="inv-views">
      {['widgets', 'roles', 'dashboards'].map((k) => <button key={k} type="button" role="tab" aria-selected={view === k} aria-controls="inv-panel" data-view={k} className={`btn${view === k ? ' btn-primary' : ''}`} onClick={() => go({ view: k === 'widgets' ? '' : k })}>{t(`view.${k}`)}</button>)}
    </div>
    <div id="inv-panel" role="tabpanel" aria-label={t(`view.${view}`)}>
      {view === 'widgets' && (!d.widgets.length ? <div data-testid="inv-empty"><EmptyState title={t('inv.empty')} message={filtered ? t('inv.emptyBody') : undefined} action={filtered ? clear : null} /></div> : <Scroll label={t('view.widgets')}><table className="data-table" data-testid="inv-widgets">
        <thead><tr><th scope="col">{t('inv.widget')}</th><th scope="col">{t('inv.module')}</th><th scope="col">{t('inv.source')}</th><th scope="col">{t('inv.permission')}</th><th scope="col">{t('inv.usedIn')}</th><th scope="col">{t('inv.status')}</th></tr></thead>
        <tbody>{d.widgets.map((w) => <tr key={w.code} data-testid="inv-widget-row" data-code={w.code} data-status={w.status}>
          <td data-label={t('inv.widget')}><strong>{w.title}</strong><br /><span className="muted small">{w.code} · {w.type}</span></td>
          <td data-label={t('inv.module')}>{w.module}</td>
          <td data-label={t('inv.source')}>{t(`src.${w.source}`)}{w.sourceRef ? <><br /><span className="muted small">{w.sourceRef}</span></> : null}</td>
          <td data-label={t('inv.permission')} className="small">{w.permission}</td>
          <td data-label={t('inv.usedIn')} className="small">{w.dashboards.join(', ') || '—'}{w.roles.length ? <><br /><span className="muted">{t('inv.rolesN', { n: w.roles.length })}</span></> : null}</td>
          <td data-label={t('inv.status')}><StatusBadge status={STATUS_TONE[w.status]} label={t(`st.${w.status}`)} size="sm" />{w.supersededBy ? <><br /><span className="muted small">{t('inv.by', { code: w.supersededBy })}</span></> : null}{w.issues.length && w.status !== 'RETIRED' ? <><br /><span className="muted small">{w.issues.map((i) => t(`issue.${i}`)).join(', ')}</span></> : null}{w.drill ? <><br /><Link to={w.drill} aria-label={t('inv.drillOf', { title: w.title })}>{t('inv.drill')}</Link></> : null}</td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row" colSpan={5}>{t('inv.total')}</th><td data-label={t('inv.total')} data-testid="inv-widget-total">{n(d.widgets.length)}</td></tr></tfoot>
      </table></Scroll>)}
      {view === 'roles' && <Scroll label={t('view.roles')}><table className="data-table" data-testid="inv-role-table">
        <thead><tr><th scope="col">{t('inv.role')}</th><th scope="col" className="num">{t('inv.cards')}</th><th scope="col" className="num">{t('inv.visible')}</th><th scope="col">{t('inv.hidden')}</th></tr></thead>
        <tbody>{d.roles.map((r) => <tr key={r.role} data-testid="inv-role-row" data-role={r.role} data-covered={r.visible >= 2 ? '1' : '0'}>
          <td data-label={t('inv.role')}><strong>{r.role}</strong> {r.name}</td><td data-label={t('inv.cards')} className="num">{r.widgets}</td>
          <td data-label={t('inv.visible')} className="num">{r.visible}</td><td data-label={t('inv.hidden')} className="small">{r.hidden.join(', ') || '—'}</td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">{t('inv.rolesTotal', { n: n(d.roles.length), covered: n(T.rolesCovered) })}</th><td className="num" data-label={t('inv.cards')}>{n(sum(d.roles, 'widgets'))}</td><td className="num" data-label={t('inv.visible')}>{n(sum(d.roles, 'visible'))}</td><td /></tr></tfoot>
      </table></Scroll>}
      {view === 'dashboards' && <Scroll label={t('view.dashboards')}><table className="data-table" data-testid="inv-dashboards">
        <thead><tr><th scope="col">{t('inv.dashboard')}</th><th scope="col" className="num">{t('inv.layouts')}</th><th scope="col" className="num">{t('inv.roleDefaults')}</th><th scope="col" className="num">{t('inv.personal')}</th></tr></thead>
        <tbody>{d.dashboards.map((x) => <tr key={x.code} data-testid="inv-dashboard-row" data-code={x.code}><td data-label={t('inv.dashboard')}><strong>{x.name}</strong><br /><span className="muted small">{x.code}</span></td><td data-label={t('inv.layouts')} className="num">{x.layouts}</td><td data-label={t('inv.roleDefaults')} className="num">{x.roleDefaults}</td><td data-label={t('inv.personal')} className="num">{x.personal}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">{t('inv.dashTotal', { n: n(d.dashboards.length) })}</th><td className="num" data-label={t('inv.layouts')}>{n(sum(d.dashboards, 'layouts'))}</td><td className="num" data-label={t('inv.roleDefaults')}>{n(sum(d.dashboards, 'roleDefaults'))}</td><td className="num" data-label={t('inv.personal')}>{n(sum(d.dashboards, 'personal'))}</td></tr></tfoot>
      </table></Scroll>}
    </div>
    <Card title={t('inv.scanTitle')} subtitle={d.scan.scannedAt ? t('inv.scannedAt', { at: dateTime(d.scan.scannedAt) }) : t('inv.notScanned')} testid="inv-scan-card"
      menu={<button type="button" className="btn" onClick={rescan} disabled={scan.busy} aria-busy={scan.busy || undefined} data-testid="inv-rescan">{scan.busy ? t('inv.scanning') : t('inv.rescan')}</button>}>
      <FormErrors error={scan.error} testid="inv-scan-errors" />
      {scanned && <p role="status" data-testid="inv-scanned">{scanned}</p>}
      {!d.scan.available ? <EmptyState compact title={t('inv.scanNone')} message={t('inv.scanNoneBody')} /> : !d.scan.findings.length ? <EmptyState compact title={t('inv.clean')} message={t('inv.cleanBody')} /> : <ul className="wd-todo" data-testid="inv-findings">{d.scan.findings.map((f) => <li key={`${f.file}:${f.line}:${f.rule}`}>{f.why}: <code>{f.file}:{f.line}</code></li>)}</ul>}
    </Card>
  </section>;
}
