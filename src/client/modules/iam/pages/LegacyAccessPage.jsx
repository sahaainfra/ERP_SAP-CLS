import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { iamLabel } from '../labels.js';
import PlainTable from '../../../platform/list/TableTools.jsx';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import '../iam.css';
import './LegacyAccessPage.css';
import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';
import { toCsv } from '../../../platform/format.js';
import { Pager, downloadCsv, usePageTitle } from '../../core/pages/ui.jsx';
import { useLegacyComparison } from '../api/access.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../../platform/design/Kpi.jsx';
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
  const { page, value, set, setPage, update } = useAuditListLocation();
  const pageSize = [25, 50, 100].includes(Number(value('pageSize'))) ? Number(value('pageSize')) : 25;
  const q = value('q');
  const result = Object.hasOwn(RESULT, value('filter[result]')) ? value('filter[result]') : '';
  const query = useLegacyComparison({ page, pageSize, q, filters: { result } });
  useAuditPageBounds(query, page, update);
  const d = query.data;
  const waiting = query.isPlaceholderData || (query.isSuccess && page > d.meta.totalPages);
  const confirmed = query.isSuccess && !waiting ? d : null;
  const rows = confirmed?.data ?? [];

  const exportCsv = () => downloadCsv('legacy-access-comparison.csv', toCsv(['User', 'Name', 'Roles', 'Permissions before', 'Permissions now', 'Result', 'Lost', 'Gained', 'New only'], rows.map((r) => [r.username, r.displayName, r.roles.join(' '), r.before, r.after, RESULT[r.result][0], r.lost.join(' '), r.gained.join(' '), r.newOnly.join(' ')])), undefined, rows.length);

  return (
    <section className="iam-page legacy-access-page" aria-labelledby="page-title">
      <nav aria-label={t('legacyAccess.breadcrumb')} className="breadcrumb">{t('legacyAccess.administrationLegacyAccessComparison')}</nav>
      <PageHeader id="page-title" title={t('legacyAccess.legacyAccessComparison')} subtitle={t('legacyAccess.beforeTheRoleEngine')} />
      {d && (
        <>
          <p role="status" className={`notice${d.clean ? '' : ' field-error'}`} data-testid="legacy-verdict">{d.clean ? t('legacyAccess.cleanNobodyLostAccess') : t('feedback.review', { lost: d.summary.lost, gained: d.summary.gained })}</p>
          <KpiRow>
            {[['Users', d.summary.users], ['Same', d.summary.same], ['New permissions only', d.summary.newOnly], ['Lost access', d.summary.lost], ['Gained access', d.summary.gained], ['Role not mapped', d.summary.unmapped]].map(([l, v]) => <KpiTile key={l} valueTestid={`legacy-${l.toLowerCase().replace(/ /g, '-')}`} label={iamLabel(t, l)} value={v} kind="count" />)}
          </KpiRow>
          <h2><Truncate lines={2} text={t('legacyAccess.whereEachOldRole')} /></h2>
          <PlainTable title={t('legacyAccess.mappingOfTheRoles')} rows={d.mapping} columns={[
            { key: 'legacyRole', label: t('legacyAccess.oldRole') },
            { key: 'roleName', label: t('legacyAccess.now'), value: row => [row.roleCode, row.roleName].join(' ') },
            { key: 'mappingType', label: t('legacyAccess.how'), value: row => row.mappingType === 'ALIAS' ? t('legacyAccess.sameRoleSameCode') : row.mappingType },
            { key: 'notes', label: t('legacyAccess.notes') },
          ]}>
            {(m) => <tr key={m.legacyRole}>
              <td data-label={t('legacyAccess.oldRole')}><code>{m.legacyRole}</code></td>
              <td data-label={t('legacyAccess.now')}>{m.roleCode} {m.roleName}</td>
              <td data-label={t('legacyAccess.how')}>{m.mappingType === 'ALIAS' ? t('legacyAccess.sameRoleSameCode') : m.mappingType}</td>
              <td data-label={t('legacyAccess.notes')}><Truncate lines={2} text={m.notes} /></td>
            </tr>}
          </PlainTable>
        </>
      )}
      <h2><Truncate lines={2} text={t('legacyAccess.users')} /></h2>
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('legacyAccess.searchUsers')}</span><input type="search" placeholder={t('legacyAccess.searchUsers')} value={q} maxLength={100} onChange={e => set('q', e.target.value)} /></label>
        <AuditListFilters>
          <div className="toolbar">
            <label className="field field-inline"><span className="sr-only">{t('legacyAccess.result')}</span>
              <select aria-label={t('legacyAccess.result')} value={result} onChange={e => set('filter[result]', e.target.value)}><option value="">{t('legacyAccess.resultAny')}</option>{Object.entries(RESULT).map(([k, [l]]) => <option key={k} value={k}>{iamLabel(t, l)}</option>)}</select>
            </label>
            <label className="field field-inline"><span className="sr-only">{t('legacyAccess.rowsPerPage')}</span>
              <select aria-label={t('legacyAccess.rowsPerPage')} value={pageSize} onChange={e => set('pageSize', e.target.value)}>{[25, 50, 100].map((n) => <option key={n} value={n}>{t('legacyAccess.perPage', { n: n ?? '' })}</option>)}</select>
            </label>
          </div>
        </AuditListFilters>
        <button type="button" className="btn" disabled={query.isFetching || rows.length === 0} onClick={exportCsv}><Truncate text={t('legacyAccess.exportCsv')} /></button>
      </div>
      <QueryState query={waiting ? { isPending: true } : query} what={t('query.theComparison')} permission="iam.role.view" />
      {confirmed && rows.length === 0 && <EmptyState title={t('legacyAccess.noUsers')} message={t('legacyAccess.nobodyMatchesThoseFilters')} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" tabIndex={0} aria-label={t('legacyAccess.accessBeforeAndNow')}>
            <table>
              <caption className="sr-only">{t('legacyAccess.accessBeforeAndNow')}</caption>
              <thead><tr><th>{t('legacyAccess.user')}</th><th>{t('legacyAccess.roles')}</th><th>{t('legacyAccess.before')}</th><th>{t('legacyAccess.now')}</th><th>{t('legacyAccess.result')}</th><th>{t('legacyAccess.differences')}</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const [label, cls, hint] = RESULT[r.result];
                  return (
                    <tr key={r.userId} data-testid={`legacy-row-${r.username}`}>
                      <td data-label={t('loginHistory.user')}>{r.displayName} <span className="muted">({r.username})</span></td>
                      <td data-label={t('loginHistory.roles')}>{r.roles.length ? r.roles.join(', ') : t('legacyAccess.none')}</td>
                      <td data-label={t('legacyAccess.before')}><Truncate text={r.before} /></td>
                      <td data-label={t('legacyAccess.now')}><Truncate text={r.after} /></td>
                      <td data-label={t('loginHistory.result')}><span className={`chip ${cls}`} title={iamLabel(t, hint)}>{iamLabel(t, label)}</span></td>
                      <td data-label={t('legacyAccess.differences')}>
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
          <Pager meta={confirmed.meta} page={page} setPage={setPage} noun={t('labels.users')} />
        </>
      )}
    </section>
  );
}
