import { useState } from 'react';
import { toCsv } from '../../../platform/format.js';
import { Pager, QueryState, downloadCsv, usePageTitle } from '../../core/pages/ui.jsx';
import { useLegacyComparison } from '../api/access.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

const RESULT = {
  SAME: ['Same', 'chip-pass', 'Exactly the access they had before'],
  NEW_ONLY: ['New permissions only', 'chip-pass', 'The same as before, plus the role and assignment permissions this part adds'],
  LOST: ['Lost access', 'chip-fail', 'Had access before that the role engine no longer gives: fix before going live'],
  GAINED: ['Gained access', 'chip-fail', 'Has access the role did not give before: fix before going live'],
  UNMAPPED: ['Role not mapped', 'chip-not_applicable', 'Holds a role the engine does not know; it grants nothing now, as before'],
};

/** Legacy Access Comparison: for every user, the access before the role engine and now, with every difference classed. */
export default function LegacyAccessPage() {
  const t = useT('iam');
  usePageTitle(t('legacyAccess.legacyAccessComparison'));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [q, setQ] = useState('');
  const [result, setResult] = useState('');
  const query = useLegacyComparison({ page, pageSize, q, filters: { result } });
  const d = query.data;
  const rows = d?.data ?? [];

  const exportCsv = () => downloadCsv('legacy-access-comparison.csv', toCsv(['User', 'Name', 'Roles', 'Permissions before', 'Permissions now', 'Result', 'Lost', 'Gained', 'New only'], rows.map((r) => [r.username, r.displayName, r.roles.join(' '), r.before, r.after, RESULT[r.result][0], r.lost.join(' '), r.gained.join(' '), r.newOnly.join(' ')])));

  return (
    <section aria-labelledby="page-title">
      <nav aria-label={t('legacyAccess.breadcrumb')} className="breadcrumb">{t('legacyAccess.administrationLegacyAccessComparison')}</nav>
      <PageHeader id="page-title" title={t('legacyAccess.legacyAccessComparison')} subtitle={t('legacyAccess.beforeTheRoleEngine')} />
      <QueryState query={query} what="the comparison" permission="iam.role.view" />
      {d && (
        <>
          <p role="status" className={`notice${d.clean ? '' : ' field-error'}`} data-testid="legacy-verdict">{d.clean ? t('legacyAccess.cleanNobodyLostAccess') : `Not clean: ${d.summary.lost} user(s) lost access and ${d.summary.gained} gained access they did not have. Review them below.`}</p>
          <KpiRow>
            {[['Users', d.summary.users], ['Same', d.summary.same], ['New permissions only', d.summary.newOnly], ['Lost access', d.summary.lost], ['Gained access', d.summary.gained], ['Role not mapped', d.summary.unmapped]].map(([l, v]) => <div key={l} className="tile"><span className="tile-value" data-testid={`legacy-${l.toLowerCase().replace(/ /g, '-')}`}>{v}</span><span className="tile-label">{l}</span></div>)}
          </KpiRow>
          <h2>{t('legacyAccess.whereEachOldRole')}</h2>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('legacyAccess.mappingOfTheRoles')}</caption>
              <thead><tr><th>{t('legacyAccess.oldRole')}</th><th>{t('legacyAccess.now')}</th><th>{t('legacyAccess.how')}</th><th>{t('legacyAccess.notes')}</th></tr></thead>
              <tbody>{d.mapping.map((m) => <tr key={m.legacyRole}><td data-label="Old role"><code>{m.legacyRole}</code></td><td data-label="Now">{m.roleCode} {m.roleName}</td><td data-label="How">{m.mappingType === 'ALIAS' ? t('legacyAccess.sameRoleSameCode') : m.mappingType}</td><td data-label="Notes">{m.notes}</td></tr>)}</tbody>
            </table>
          </div>
          <h2>{t('legacyAccess.users')}</h2>
          <div className="toolbar">
            <label className="field field-inline"><span className="sr-only">{t('legacyAccess.searchUsers')}</span><input type="search" placeholder={t('legacyAccess.searchUsers')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></label>
            <label className="field field-inline"><span className="sr-only">{t('legacyAccess.result')}</span>
              <select aria-label={t('legacyAccess.result')} value={result} onChange={(e) => { setResult(e.target.value); setPage(1); }}><option value="">{t('legacyAccess.resultAny')}</option>{Object.entries(RESULT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
            </label>
            <label className="field field-inline"><span className="sr-only">{t('legacyAccess.rowsPerPage')}</span>
              <select aria-label={t('legacyAccess.rowsPerPage')} value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>{[25, 50, 100].map((n) => <option key={n} value={n}>{t('legacyAccess.perPage', { n: n ?? '' })}</option>)}</select>
            </label>
            <button type="button" className="btn" disabled={rows.length === 0} onClick={exportCsv}>{t('legacyAccess.exportCsv')}</button>
          </div>
          {rows.length === 0 && <div className="state"><h2>{t('legacyAccess.noUsers')}</h2><p>{t('legacyAccess.nobodyMatchesThoseFilters')}</p></div>}
          {rows.length > 0 && (
            <>
              <div className="table-wrap">
                <table>
                  <caption className="sr-only">{t('legacyAccess.accessBeforeAndNow')}</caption>
                  <thead><tr><th>{t('legacyAccess.user')}</th><th>{t('legacyAccess.roles')}</th><th>{t('legacyAccess.before')}</th><th>{t('legacyAccess.now')}</th><th>{t('legacyAccess.result')}</th><th>{t('legacyAccess.differences')}</th></tr></thead>
                  <tbody>
                    {rows.map((r) => {
                      const [label, cls, hint] = RESULT[r.result];
                      return (
                        <tr key={r.userId} data-testid={`legacy-row-${r.username}`}>
                          <td data-label="User">{r.displayName} <span className="muted">({r.username})</span></td>
                          <td data-label="Roles">{r.roles.length ? r.roles.join(', ') : t('legacyAccess.none')}</td>
                          <td data-label="Before">{r.before}</td>
                          <td data-label="Now">{r.after}</td>
                          <td data-label="Result"><span className={`chip ${cls}`} title={hint}>{label}</span></td>
                          <td data-label="Differences">
                            {r.lost.length > 0 && <div>{t('legacyAccess.lost', { v: r.lost.join(', ') })}</div>}
                            {r.gained.length > 0 && <div>{t('legacyAccess.gained', { v: r.gained.join(', ') })}</div>}
                            {r.newOnly.length > 0 && <div className="muted small">{t('legacyAccess.new', { v: r.newOnly.join(', ') })}</div>}
                            {r.unmapped.length > 0 && <div>{t('legacyAccess.notMapped', { v: r.unmapped.join(', ') })}</div>}
                            {!r.lost.length && !r.gained.length && !r.newOnly.length && !r.unmapped.length && <span className="muted">{t('legacyAccess.none')}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pager meta={d.meta} page={page} setPage={setPage} noun="users" />
            </>
          )}
        </>
      )}
    </section>
  );
}
