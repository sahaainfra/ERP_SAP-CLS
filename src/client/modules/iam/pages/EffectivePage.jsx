import './EffectivePage.css';
import { useAuditListLocation } from '../../core/pages/useAuditListLocation.js';
import { useMemo } from 'react';
import { toCsv } from '../../../platform/format.js';
import { QueryState, downloadCsv, usePageTitle } from '../../core/pages/ui.jsx';
import { useEffective } from '../api/access.js';
import { useUsers } from '../api/users.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

const validId = (id) => /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0;

const where = (s) => (s.scopeType === 'COMPANY' ? 'whole company' : s.scopeType === 'OWN' ? 'own records' : `${s.scopeType.toLowerCase()} ${s.scopeIds.join(', ')}`);

/** Effective Permissions: pick a person (and perhaps a record), see what they may do and which grant decides it. */
export default function EffectivePage() {
  const tt = useT('iam');
  usePageTitle(tt('effective.effectivePermissions2'));
  const { value, update } = useAuditListLocation();
  const users = useUsers({ pageSize: 200, sort: 'displayName' });
  const userId = value('userId');
  const recordType = value('recordType');
  const recordId = value('recordId');
  const show = ['allowed', 'refused'].includes(value('show')) ? value('show') : 'all';
  const q = value('q');
  const ready = validId(userId) && (recordType ? validId(recordId) : !recordId);
  const query = useEffective({ userId: ready ? Number(userId) : null, recordType: recordType || null, recordId: recordType && ready ? Number(recordId) : null });
  const d = ready && query.isSuccess ? query.data : null;
  const people = users.data?.data ?? [];
  const rows = useMemo(() => (d?.permissions ?? []).filter((p) => (show === 'all' || (show === 'allowed') === p.allowed) && (!q || p.key.includes(q.toLowerCase()) || p.description.toLowerCase().includes(q.toLowerCase()))), [d, show, q]);
  const allowed = d?.permissions.filter((p) => p.allowed).length ?? 0;

  const exportCsv = () => downloadCsv('effective-permissions.csv', toCsv(['Permission', 'Result', 'Why', 'Granted by'], rows.map((p) => [p.key, p.allowed ? 'Allowed' : 'Refused', p.reason, p.sources.map((s) => `${s.effect} ${s.role} (${where(s)})`).join('; ')])), undefined, rows.length);

  return (
    <section className="effective-permissions" aria-labelledby="page-title">
      <nav aria-label={tt('effective.breadcrumb')} className="breadcrumb">{tt('effective.administrationEffectivePermissions')}</nav>
      <PageHeader id="page-title" title={tt('effective.effectivePermissions2')} subtitle={tt('effective.whyCanOrCan')} />
      <div className="toolbar" role="group" aria-label={tt('effective.whoAndWhat')}>
        <label className="field field-inline"><span>{tt('effective.person')}</span>
          <select aria-label={tt('effective.person')} value={userId} onChange={(e) => update({ userId: e.target.value })}>
            <option value="">{tt('effective.chooseAPerson')}</option>
            {validId(userId) && !people.some(u => String(u.id) === userId) && <option value={userId}>{d?.user.displayName ?? `#${userId}`}</option>}
            {people.map((u) => <option key={u.id} value={u.id}>{u.displayName} ({u.username})</option>)}
          </select>
        </label>
        <label className="field field-inline"><span>{tt('effective.recordType')}</span>
          <select aria-label={tt('effective.recordType')} value={recordType} onChange={(e) => update({ recordType: e.target.value, recordId: '' })}>
            <option value="">{tt('effective.anyRecordNoRecord')}</option>
            {(d?.recordTypes ?? ['project', 'site', 'department', 'user']).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        {recordType && <label className="field field-inline"><span>{tt('effective.recordNumber')}</span><input aria-label={tt('effective.recordNumber')} type="number" min="1" step="1" aria-invalid={Boolean(recordId && !validId(recordId)) || undefined} aria-describedby={!validId(recordId) ? 'record-id-hint' : undefined} placeholder={tt('effective.recordNumber')} value={recordId} onChange={(e) => update({ recordId: e.target.value })} /></label>}
      </div>
      {users.isError && <QueryState query={users} what="the list of people" permission="iam.user.view" />}
      {!recordType && recordId && <p role="alert" className="field-error">{tt('effective.chooseRecordType')}</p>}
      {userId && !validId(userId) && <p role="alert" className="field-error">{tt('effective.invalidPerson')}</p>}
      {recordType && !validId(recordId) && <p id="record-id-hint" role={recordId ? 'alert' : 'status'}>{tt('effective.recordHint')}</p>}
      {!userId && <div className="state"><h2>{tt('effective.chooseAPerson2')}</h2><p>{tt('effective.thePermissionsTheyHold')}</p></div>}
      {ready && <QueryState query={query} what="the effective permissions" permission="iam.role.view" />}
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
            <label className="field field-inline"><span>{tt('effective.searchPermissions')}</span><input type="search" placeholder={tt('effective.searchPermissions')} value={q} onChange={(e) => update({ q: e.target.value })} /></label>
            <label className="field field-inline"><span>{tt('effective.show')}</span>
              <select aria-label={tt('effective.show')} value={show} onChange={(e) => update({ show: e.target.value === 'all' ? '' : e.target.value })}><option value="all">{tt('effective.showAll')}</option><option value="allowed">{tt('effective.allowedOnly')}</option><option value="refused">{tt('effective.refusedOnly')}</option></select>
            </label>
            <button type="button" className="btn" disabled={rows.length === 0} onClick={exportCsv}>{tt('effective.exportCsv')}</button>
          </div>
          {rows.length === 0 && <div className="state"><h2>{tt('effective.nothingToShow')}</h2><p>{tt('effective.noPermissionMatchesThat')}</p></div>}
          {rows.length > 0 && (
            <div className="table-wrap" role="region" aria-label={tt('effective.effectivePermissions')} tabIndex={0}>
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
          <p className="muted small">{tt('effective.aSensitivePermissionA')}</p>
        </>
      )}
    </section>
  );
}
