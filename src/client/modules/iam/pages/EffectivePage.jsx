import { useMemo, useState } from 'react';
import { toCsv } from '../../../platform/format.js';
import { Field, QueryState, downloadCsv, usePageTitle } from '../../core/pages/ui.jsx';
import { useEffective } from '../api/access.js';
import { useUsers } from '../api/users.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

const where = (s) => (s.scopeType === 'COMPANY' ? 'whole company' : s.scopeType === 'OWN' ? 'own records' : `${s.scopeType.toLowerCase()} ${s.scopeIds.join(', ')}`);

/** Effective Permissions: pick a person (and perhaps a record), see what they may do and which grant decides it. */
export default function EffectivePage() {
  const tt = useT('iam');
  usePageTitle(tt('effective.effectivePermissions2'));
  const params = new URLSearchParams(window.location.search);
  const users = useUsers({ pageSize: 200, sort: 'displayName' });
  const [userId, setUserId] = useState(params.get('userId') ?? '');
  const [recordType, setRecordType] = useState('');
  const [recordId, setRecordId] = useState('');
  const [show, setShow] = useState('all');
  const [q, setQ] = useState('');
  const query = useEffective({ userId: userId ? Number(userId) : null, recordType: recordType && recordId ? recordType : null, recordId: recordType && recordId ? Number(recordId) : null });
  const d = query.data;
  const rows = useMemo(() => (d?.permissions ?? []).filter((p) => (show === 'all' || (show === 'allowed') === p.allowed) && (!q || p.key.includes(q.toLowerCase()) || p.description.toLowerCase().includes(q.toLowerCase()))), [d, show, q]);
  const allowed = d?.permissions.filter((p) => p.allowed).length ?? 0;

  const exportCsv = () => downloadCsv('effective-permissions.csv', toCsv(['Permission', 'Result', 'Why', 'Granted by'], rows.map((p) => [p.key, p.allowed ? 'Allowed' : 'Refused', p.reason, p.sources.map((s) => `${s.effect} ${s.role} (${where(s)})`).join('; ')])));

  return (
    <section aria-labelledby="page-title">
      <nav aria-label={tt('effective.breadcrumb')} className="breadcrumb">{tt('effective.administrationEffectivePermissions')}</nav>
      <PageHeader id="page-title" title={tt('effective.effectivePermissions2')} subtitle={tt('effective.whyCanOrCan')} />
      <div className="toolbar" role="group" aria-label={tt('effective.whoAndWhat')}>
        <label className="field field-inline"><span className="sr-only">{tt('effective.person')}</span>
          <select aria-label={tt('effective.person')} value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">{tt('effective.chooseAPerson')}</option>
            {(users.data?.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.displayName} ({u.username})</option>)}
          </select>
        </label>
        <label className="field field-inline"><span className="sr-only">{tt('effective.recordType')}</span>
          <select aria-label={tt('effective.recordType')} value={recordType} onChange={(e) => setRecordType(e.target.value)}>
            <option value="">{tt('effective.anyRecordNoRecord')}</option>
            {(d?.recordTypes ?? ['project', 'site', 'department', 'user']).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        {recordType && <label className="field field-inline"><span className="sr-only">{tt('effective.recordNumber')}</span><input aria-label={tt('effective.recordNumber')} type="number" min="1" placeholder={tt('effective.recordNumber')} value={recordId} onChange={(e) => setRecordId(e.target.value)} /></label>}
      </div>
      {!userId && <div className="state"><h2>{tt('effective.chooseAPerson2')}</h2><p>{tt('effective.thePermissionsTheyHold')}</p></div>}
      {userId && <QueryState query={query} what="the effective permissions" permission="iam.role.view" />}
      {d && (
        <>
          <KpiRow>
            <div className="tile"><span className="tile-value" data-testid="eff-allowed">{allowed}</span><span className="tile-label">{tt('effective.allowed')}{d.record ? " " + tt('effective.onThisRecord') : ''}</span></div>
            <div className="tile"><span className="tile-value">{d.permissions.length - allowed}</span><span className="tile-label">{tt('effective.refused')}</span></div>
            <div className="tile"><span className="tile-value">{d.holdings.length}</span><span className="tile-label">{tt('effective.rolesHeld')}</span></div>
            <div className="tile"><span className="tile-value">{d.clearance}</span><span className="tile-label">{tt('effective.highestConfidentialityRead')}</span></div>
          </KpiRow>
          <div className="card">
            <h2>{tt('effective.holds', { displayName: d.user.displayName ?? '' })}</h2>
            {d.holdings.length === 0 ? <p className="muted">{tt('effective.noRoleThisPerson')}</p> : <ul>{d.holdings.map((h, i) => <li key={i}><strong>{h.role}</strong> {h.roleName}{' '}{tt('effective.for')}{' '}{where(h)} <span className="muted">({h.via})</span></li>)}</ul>}
            {d.record && <p>{tt('effective.testedAgainst')}{' '}<strong data-testid="eff-record">{d.record.label}</strong>{d.record.projectId ? ` (project ${d.record.projectId})` : ''}</p>}
          </div>
          <div className="toolbar">
            <label className="field field-inline"><span className="sr-only">{tt('effective.searchPermissions')}</span><input type="search" placeholder={tt('effective.searchPermissions')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
            <label className="field field-inline"><span className="sr-only">{tt('effective.show')}</span>
              <select aria-label={tt('effective.show')} value={show} onChange={(e) => setShow(e.target.value)}><option value="all">{tt('effective.showAll')}</option><option value="allowed">{tt('effective.allowedOnly')}</option><option value="refused">{tt('effective.refusedOnly')}</option></select>
            </label>
            <button type="button" className="btn" disabled={rows.length === 0} onClick={exportCsv}>{tt('effective.exportCsv')}</button>
          </div>
          {rows.length === 0 && <div className="state"><h2>{tt('effective.nothingToShow')}</h2><p>{tt('effective.noPermissionMatchesThat')}</p></div>}
          {rows.length > 0 && (
            <div className="table-wrap">
              <table>
                <caption className="sr-only">{tt('effective.effectivePermissions')}</caption>
                <thead><tr><th>{tt('effective.permission')}</th><th>{tt('effective.result')}</th><th>{tt('effective.why')}</th><th>{tt('effective.grantedOrDeniedBy')}</th></tr></thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.key} data-testid={`eff-${p.key}`}>
                      <td data-label="Permission"><code>{p.key}</code>{p.sensitive ? ' *' : ''}<div className="muted small">{p.description}</div></td>
                      <td data-label="Result"><span className={`chip ${p.allowed ? 'chip-pass' : 'chip-fail'}`}>{p.allowed ? tt('effective.allowed') : tt('effective.refused')}</span></td>
                      <td data-label="Why">{p.reason}</td>
                      <td data-label="Granted by">{p.sources.length === 0 ? <span className="muted">{tt('effective.noRole')}</span> : p.sources.map((s, i) => <div key={i}><span className={`chip ${s.effect === 'allow' ? 'chip-pass' : 'chip-fail'}`}>{s.effect}</span> {s.role} <span className="muted">({where(s)})</span></div>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Field label="" name="x"><span className="muted small">{tt('effective.aSensitivePermissionA')}</span></Field>
        </>
      )}
    </section>
  );
}
