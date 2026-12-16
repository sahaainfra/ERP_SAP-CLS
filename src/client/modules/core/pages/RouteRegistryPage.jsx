import { EmptyState } from '../../../platform/feedback/states.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { useRoutes, useSelfTest } from '../api/security.js';
import { Pager, QueryState, can, downloadCsv, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useLayout } from '../../../platform/device/layout.js';
import './route-registry.css';
import { useT } from '../../../platform/i18n/index.js';

const GUARD = { permission: ['chip-pass', 'Permission'], self: ['chip-not_applicable', 'Own account'], record: ['chip-not_applicable', 'Record rules'], public: ['chip-bad', 'Public'], infra: ['chip-never', 'Infrastructure'] };
const RESULT = { pass: ['chip-pass', 'Passed'], fail: ['chip-bad', 'Failed'], skipped: ['chip-never', 'Not applicable'] };

const FILTERS = ['module', 'guard', 'result', 'method'];
const SORTS = ['path', '-path', 'module', '-module', 'result', '-result'];

function readView() {
  const query = new URLSearchParams(window.location.search);
  const page = Number(query.get('page'));
  const sort = query.get('sort');
  return {
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    q: query.get('q') ?? '',
    sort: SORTS.includes(sort) ? sort : 'path',
    filters: Object.fromEntries(FILTERS.map((key) => [key, query.get(`filter[${key}]`) ?? ''])),
  };
}

/** Every route of the application and how it is protected, with the result of its last test. */
export default function RouteRegistryPage({ session }) {
  const t = useT('core');
  usePageTitle(t('routeRegistry.routeRegistry'));
  const phone = useLayout() === 'phone';
  const common = useT('plat');
  const sheet = useRef(null);
  const [view, setView] = useState(readView);
  const { page, q, sort, filters } = view;
  useEffect(() => {
    const restore = () => setView(readView());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  const update = (patch) => {
    const next = { ...view, page: 1, ...patch };
    const url = new URL(window.location.href);
    const values = { q: next.q, page: next.page === 1 ? '' : next.page, sort: next.sort === 'path' ? '' : next.sort };
    for (const name of FILTERS) values[`filter[${name}]`] = next.filters[name];
    for (const [name, value] of Object.entries(values)) {
      if (value) url.searchParams.set(name, value);
      else url.searchParams.delete(name);
    }
    window.history.replaceState(window.history.state, '', url);
    setView(next);
  };
  const [notice, setNotice] = useState('');
  const [failures, setFailures] = useState([]);
  const list = useRoutes({ page, pageSize: 50, q, sort, filters });
  const test = useSelfTest();
  const rows = list.isPlaceholderData || list.isError ? [] : list.data?.data ?? [];
  const s = list.data?.summary;
  const set = (name, value) => update({ filters: { ...filters, [name]: value } });
  const filterControls = (
    <>
      <label className="field field-inline"><span className="sr-only">{t('routeRegistry.module')}</span>
        <select aria-label={t('routeRegistry.module')} value={filters.module} onChange={(e) => set('module', e.target.value)}><option value="">{t('routeRegistry.moduleAny')}</option>{(list.data?.modules ?? []).map((m) => <option key={m.module} value={m.module}>{m.module} ({m.routes})</option>)}</select>
      </label>
      <label className="field field-inline"><span className="sr-only">{t('routeRegistry.protection')}</span>
        <select aria-label={t('routeRegistry.protection')} value={filters.guard} onChange={(e) => set('guard', e.target.value)}><option value="">{t('routeRegistry.protectionAny')}</option>{Object.entries(GUARD).map(([v, [, l]]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
      <label className="field field-inline"><span className="sr-only">{t('routeRegistry.method')}</span>
        <select aria-label={t('routeRegistry.method')} value={filters.method} onChange={(e) => set('method', e.target.value)}><option value="">{t('routeRegistry.methodAny')}</option>{['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => <option key={m} value={m}>{m}</option>)}</select>
      </label>
      <label className="field field-inline"><span className="sr-only">{t('routeRegistry.lastTest')}</span>
        <select aria-label={t('routeRegistry.lastTest')} value={filters.result} onChange={(e) => set('result', e.target.value)}><option value="">{t('routeRegistry.lastTestAny')}</option>{Object.entries(RESULT).map(([v, [, l]]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
      <label className="field field-inline">
        <span>{t('routeRegistry.sortBy')}</span>
        <select value={sort} onChange={(e) => update({ sort: e.target.value })}>
          {SORTS.map((value) => {
            const label = { path: 'path', module: 'module', result: 'lastTest' }[value.replace('-', '')];
            return <option key={value} value={value}>{t(`routeRegistry.${label}`)} ({t(value.startsWith('-') ? 'routeRegistry.descending' : 'routeRegistry.ascending')})</option>;
          })}
        </select>
      </label>
    </>
  );

  return (
    <section data-setup-page="" className="route-registry" aria-labelledby="page-title">
      <nav aria-label={t('routeRegistry.breadcrumb')} className="breadcrumb">{t('routeRegistry.administrationSecurityRouteRegistry')}</nav>
      <PageHeader id="page-title" title={t('routeRegistry.routeRegistry')} subtitle={t('routeRegistry.everyRouteOfThe')} />
      <p role="status" className="notice" data-testid="route-notice">{notice}</p>
      {s && (
        <KpiRow data-testid="route-summary">
          <div className={`tile ${s.undeclared ? 'tile-bad' : 'tile-ok'}`}><span>{t('routeRegistry.routesDeclared')}</span><strong>{s.declaredPct}%</strong><span className="muted small">{t('routeRegistry.routes', { total: s.total ?? '' })}{s.undeclared ? `, ${s.undeclared} missing` : ''}</span></div>
          <div className="tile"><span>{t('routeRegistry.withAPermission')}</span><strong>{s.permission}</strong></div>
          <div className="tile"><span>{t('routeRegistry.ownAccountOrRecord')}</span><strong>{s.self + s.record}</strong></div>
          <div className="tile"><span>{t('routeRegistry.public')}</span><strong>{s.public}</strong></div>
          <div className={`tile ${s.failed ? 'tile-bad' : s.passed ? 'tile-ok' : ''}`}><span>{t('routeRegistry.lastSelfTest')}</span><strong>{s.passed + s.failed ? `${s.passed} passed, ${s.failed} failed` : t('routeRegistry.notRun')}</strong><span className="muted small">{s.testedAt ? formatDateTime(s.testedAt) : ''}</span></div>
        </KpiRow>
      )}
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('routeRegistry.searchRoutes')}</span><input type="search" placeholder={t('routeRegistry.searchPathOrPermission')} value={q} onChange={(e) => update({ q: e.target.value })} /></label>
        {phone ? <button type="button" className="btn" aria-haspopup="dialog" onClick={() => sheet.current.showModal()}>{common('listReport.filters')}</button> : filterControls}
        <button type="button" className="btn" disabled={rows.length === 0} onClick={() => downloadCsv('route-registry.csv', toCsv(['Method', 'Path', 'Module', 'Protection', 'Permission', 'Scope', 'Rate class', 'Public', 'Audited', 'Last test', 'Detail'], rows.map((r) => [r.method, r.path, r.module, r.guard, r.permission ?? '', r.scope, r.rateClass, r.public ? 'Yes' : 'No', r.audit ? 'Yes' : 'No', r.lastTestResult ?? '', r.lastTestDetail ?? ''])))}><Truncate text={t('routeRegistry.exportCsv')} /></button>
        {can(session, 'core.security.configure') && (
          <button type="button" className="btn btn-primary" disabled={test.isPending} onClick={async () => {
            setNotice(''); setFailures([]);
            try { const r = await test.mutateAsync(); setFailures(r.failures); setNotice(t('routeRegistry.selfTestResults', { tested: r.tested, passed: r.passed, failed: r.failed, skipped: r.skipped })); } catch (err) { setNotice(errorInfo(err).form); }
          }}>{test.isPending ? t('routeRegistry.testing') : t('routeRegistry.runTheSelfTest')}</button>
        )}
      </div>
      {phone && <dialog ref={sheet} className="route-registry-sheet" aria-labelledby="route-registry-filters">
        <h2 id="route-registry-filters">{common('listReport.filters')}</h2>
        <div className="route-registry-filter-fields">{filterControls}</div>
        <form method="dialog"><button type="submit" className="btn">{common('listReport.done')}</button></form>
      </dialog>}

      {failures.length > 0 && <ul className="field-error" role="alert">{failures.map((f) => <li key={`${f.method}${f.path}`}>{f.method} {f.path}: {f.detail}</li>)}</ul>}
      <QueryState query={list.isPlaceholderData ? { isPending: true } : list} what={t('ui.theRoutes')} permission="core.routes.view" />
      {list.isSuccess && !list.isPlaceholderData && rows.length === 0 && <EmptyState title={t('routeRegistry.noRoutes')} message={t('routeRegistry.nothingMatchesThoseFilters')} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={t('routeRegistry.routes2')} tabIndex={0}>
            <table>
              <caption className="sr-only">{t('routeRegistry.routes2')}</caption>
              <thead><tr><th>{t('routeRegistry.method')}</th><th>{t('routeRegistry.path')}</th><th>{t('routeRegistry.protection')}</th><th>{t('routeRegistry.permission')}</th><th>{t('routeRegistry.scope')}</th><th>{t('routeRegistry.rateClass')}</th><th>{t('routeRegistry.audited')}</th><th>{t('routeRegistry.lastTest')}</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.method} ${r.path}`} data-testid={`route-${r.method}-${r.path}`}>
                    <td data-label={t('routeRegistry.method')}><code>{r.method}</code></td>
                    <td data-label={t('routeRegistry.path')}><code>{r.path}</code></td>
                    <td data-label={t('routeRegistry.protection')}><span className={`chip ${GUARD[r.guard][0]}`}>{GUARD[r.guard][1]}</span></td>
                    <td data-label={t('routeRegistry.permission')}>{r.permission ? <code>{r.permission}</code> : <span className="muted">{t('routeRegistry.noneNeeded')}</span>}</td>
                    <td data-label={t('routeRegistry.scope')}>{r.scope}</td>
                    <td data-label={t('routeRegistry.rateClass')}>{r.rateClass}</td>
                    <td data-label={t('routeRegistry.audited')}>{r.audit ? t('routeRegistry.yes') : t('routeRegistry.no')}</td>
                    <td data-label={t('routeRegistry.lastTest')}>{r.lastTestResult ? <span className={`chip ${RESULT[r.lastTestResult][0]}`} title={r.lastTestDetail ?? ''}>{RESULT[r.lastTestResult][1]}</span> : <span className="muted">{t('routeRegistry.notRun')}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {list.isSuccess && !list.isPlaceholderData && <Pager meta={list.data.meta} page={page} setPage={(next) => update({ page: Math.min(next, list.data.meta.totalPages) })} noun="routes" />}
    </section>
  );
}
