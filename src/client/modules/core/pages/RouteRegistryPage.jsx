import { useState } from 'react';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { useRoutes, useSelfTest } from '../api/security.js';
import { Pager, QueryState, can, downloadCsv, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

const GUARD = { permission: ['chip-pass', 'Permission'], self: ['chip-not_applicable', 'Own account'], record: ['chip-not_applicable', 'Record rules'], public: ['chip-bad', 'Public'], infra: ['chip-never', 'Infrastructure'] };
const RESULT = { pass: ['chip-pass', 'Passed'], fail: ['chip-bad', 'Failed'], skipped: ['chip-never', 'Not applicable'] };

/** Every route of the application and how it is protected, with the result of its last test. */
export default function RouteRegistryPage({ session }) {
  const t = useT('core');
  usePageTitle(t('routeRegistry.routeRegistry'));
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({ module: '', guard: '', result: '', method: '' });
  const [notice, setNotice] = useState('');
  const [failures, setFailures] = useState([]);
  const list = useRoutes({ page, pageSize: 50, q, filters });
  const test = useSelfTest();
  const rows = list.data?.data ?? [];
  const s = list.data?.summary;
  const set = (name, value) => { setFilters((f) => ({ ...f, [name]: value })); setPage(1); };

  return (
    <section aria-labelledby="page-title">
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
        <label className="field field-inline"><span className="sr-only">{t('routeRegistry.searchRoutes')}</span><input type="search" placeholder={t('routeRegistry.searchPathOrPermission')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></label>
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
        <button type="button" className="btn" disabled={rows.length === 0} onClick={() => downloadCsv('route-registry.csv', toCsv(['Method', 'Path', 'Module', 'Protection', 'Permission', 'Scope', 'Rate class', 'Public', 'Audited', 'Last test', 'Detail'], rows.map((r) => [r.method, r.path, r.module, r.guard, r.permission ?? '', r.scope, r.rateClass, r.public ? 'Yes' : 'No', r.audit ? 'Yes' : 'No', r.lastTestResult ?? '', r.lastTestDetail ?? ''])))}>{t('routeRegistry.exportCsv')}</button>
        {can(session, 'core.security.configure') && (
          <button type="button" className="btn btn-primary" disabled={test.isPending} onClick={async () => {
            setNotice(''); setFailures([]);
            try { const r = await test.mutateAsync(); setFailures(r.failures); setNotice(`Tested ${r.tested} routes: ${r.passed} passed, ${r.failed} failed; ${r.skipped} need no test.`); } catch (err) { setNotice(errorInfo(err).form); }
          }}>{test.isPending ? t('routeRegistry.testing') : t('routeRegistry.runTheSelfTest')}</button>
        )}
      </div>
      {failures.length > 0 && <ul className="field-error" role="alert">{failures.map((f) => <li key={`${f.method}${f.path}`}>{f.method} {f.path}: {f.detail}</li>)}</ul>}
      <QueryState query={list} what="the routes" permission="core.routes.view" />
      {list.data && rows.length === 0 && <div className="state"><h2>{t('routeRegistry.noRoutes')}</h2><p>{t('routeRegistry.nothingMatchesThoseFilters')}</p></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('routeRegistry.routes2')}</caption>
              <thead><tr><th>{t('routeRegistry.method')}</th><th>{t('routeRegistry.path')}</th><th>{t('routeRegistry.protection')}</th><th>{t('routeRegistry.permission')}</th><th>{t('routeRegistry.scope')}</th><th>{t('routeRegistry.rateClass')}</th><th>{t('routeRegistry.audited')}</th><th>{t('routeRegistry.lastTest')}</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.method} ${r.path}`} data-testid={`route-${r.method}-${r.path}`}>
                    <td data-label="Method"><code>{r.method}</code></td>
                    <td data-label="Path"><code>{r.path}</code></td>
                    <td data-label="Protection"><span className={`chip ${GUARD[r.guard][0]}`}>{GUARD[r.guard][1]}</span></td>
                    <td data-label="Permission">{r.permission ? <code>{r.permission}</code> : <span className="muted">{t('routeRegistry.noneNeeded')}</span>}</td>
                    <td data-label="Scope">{r.scope}</td>
                    <td data-label="Rate class">{r.rateClass}</td>
                    <td data-label="Audited">{r.audit ? t('routeRegistry.yes') : t('routeRegistry.no')}</td>
                    <td data-label="Last test">{r.lastTestResult ? <span className={`chip ${RESULT[r.lastTestResult][0]}`} title={r.lastTestDetail ?? ''}>{RESULT[r.lastTestResult][1]}</span> : <span className="muted">{t('routeRegistry.notRun')}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="routes" />
        </>
      )}
    </section>
  );
}
