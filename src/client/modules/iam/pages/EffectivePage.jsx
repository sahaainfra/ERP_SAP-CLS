import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { SortableTh, TableTools } from '../../../platform/list/TableTools.jsx';
import { useTableControls, selectRows } from '../../../platform/list/useTableControls.js';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import '../iam.css';
import './EffectivePage.css';
import { useAuditListLocation } from '../../core/pages/useAuditListLocation.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toCsv } from '../../../platform/format.js';
import { downloadCsv, usePageTitle } from '../../core/pages/ui.jsx';
import { useEffective } from '../api/access.js';
import { useUsers } from '../api/users.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

const validId = (id) => /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0;

const where = (s, t) => (s.scopeType === 'COMPANY' ? (t ? t('detail.company') : 'whole company') : s.scopeType === 'OWN' ? (t ? t('detail.own') : 'own records') : `${s.scopeType.toLowerCase()} ${s.scopeIds.join(', ')}`);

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

  // Preserve the URL-backed search and result filter. Sort their complete matches.
  const controls = useTableControls(rows, useMemo(() => [
    { key: 'key', label: tt('effective.permission') },
    { key: 'allowed', type: 'boolean', label: tt('effective.result') },
    { key: 'reason', label: tt('effective.why') },
    { key: 'sources', label: tt('effective.grantedOrDeniedBy'), value: p => p.sources.map(s => s.role).join(', ') },
  ], [tt]));
  // The existing URL search matches permission keys and descriptions only.
  // Apply the shared column filters to that set and export all matching rows.
  const [draft, setDraft] = useState(q);
  const timer = useRef(null);
  useEffect(() => {
    setDraft(q);
    return () => clearTimeout(timer.current);
  }, [q, userId]);
  function setSearch(text, immediate) {
    clearTimeout(timer.current);
    setDraft(text);
    if (immediate) update({ q: text });
    else timer.current = setTimeout(() => update({ q: text }), 200);
  }
  const tools = { ...controls, draft, setSearch, state: { ...controls.state, q },
    clear: () => { controls.clear(); setSearch('', true); } };
  const exportCsv = () => {
    const matches = selectRows(rows, controls.columns, controls.state, controls.lang);
    return downloadCsv('effective-permissions.csv', toCsv(['Permission', 'Result', 'Why', 'Granted by'], matches.map((p) => [p.key, p.allowed ? 'Allowed' : 'Refused', p.reason, p.sources.map((s) => `${s.effect} ${s.role} (${where(s)})`).join('; ')])), undefined, matches.length);
  };

  return (
    <section className="iam-page effective-permissions" aria-labelledby="page-title">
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
      {users.isError && <QueryState query={users} what={tt('query.theListOfPeople')} permission="iam.user.view" />}
      {!recordType && recordId && <p role="alert" className="field-error">{tt('effective.chooseRecordType')}</p>}
      {userId && !validId(userId) && <p role="alert" className="field-error">{tt('effective.invalidPerson')}</p>}
      {recordType && !validId(recordId) && <p id="record-id-hint" role={recordId ? 'alert' : 'status'}>{tt('effective.recordHint')}</p>}
      {!userId && <EmptyState title={tt('effective.chooseAPerson2')} message={tt('effective.thePermissionsTheyHold')} />}
      {ready && <QueryState query={query} what={tt('query.theEffectivePermissions')} permission="iam.role.view" />}
      {d && (
        <>
          <KpiRow>
            <KpiTile valueTestid="eff-allowed" value={allowed} label={tt('effective.allowed') + (d.record ? ' ' + tt('effective.onThisRecord') : '')} />
            <KpiTile value={d.permissions.length - allowed} label={tt('effective.refused')} />
            <KpiTile value={d.holdings.length} label={tt('effective.rolesHeld')} />
            <KpiTile value={d.clearance} label={tt('effective.highestConfidentialityRead')} />
          </KpiRow>
          <div className="card">
            <h2><Truncate lines={2} text={tt('effective.holds', { displayName: d.user.displayName ?? '' })} /></h2>
            {d.holdings.length === 0 ? <p className="muted">{tt('effective.noRoleThisPerson')}</p> : <ul>{d.holdings.map((h, i) => <li key={i}><strong>{h.role}</strong> {h.roleName}{' '}{tt('effective.for')}{' '}{where(h, tt)} <span className="muted">({h.via})</span></li>)}</ul>}
            {d.record && <p>{tt('effective.testedAgainst')}{' '}<strong data-testid="eff-record">{d.record.label}</strong>{d.record.projectId ? tt('detail.project', { id: d.record.projectId }) : ''}</p>}
          </div>
          <div className="toolbar">
            <label className="field field-inline"><span>{tt('effective.show')}</span>
              <select aria-label={tt('effective.show')} value={show} onChange={(e) => update({ show: e.target.value === 'all' ? '' : e.target.value })}><option value="all">{tt('effective.showAll')}</option><option value="allowed">{tt('effective.allowedOnly')}</option><option value="refused">{tt('effective.refusedOnly')}</option></select>
            </label>
            <button type="button" className="btn" disabled={controls.total === 0} onClick={exportCsv}><Truncate text={tt('effective.exportCsv')} /></button>
          </div>
          <TableTools controls={tools} title={tt('effective.effectivePermissions')} searchLabel={tt('effective.searchPermissions')}>
            <div className="table-wrap" role="region" aria-label={tt('effective.effectivePermissions')} tabIndex={0}>
              <table className="plain-grid">
                <caption className="sr-only">{tt('effective.effectivePermissions')}</caption>
                <thead><tr>{controls.columns.map(column => <SortableTh key={column.key} column={column} controls={controls} />)}</tr></thead>
                <tbody>
                  {controls.rows.map((p) => (
                    <tr key={p.key} data-testid={`eff-${p.key}`}>
                      <td data-label={tt('effective.permission')}><code>{p.key}</code>{p.sensitive ? ' *' : ''}<div className="muted small">{p.description}</div></td>
                      <td data-label={tt('loginHistory.result')}><span className={`chip ${p.allowed ? 'chip-pass' : 'chip-fail'}`}>{p.allowed ? tt('effective.allowed') : tt('effective.refused')}</span></td>
                      <td data-label={tt('effective.why')}><Truncate lines={2} text={p.reason} /></td>
                      <td data-label={tt('labels.grantedBy')}>{p.sources.length === 0 ? <span className="muted">{tt('effective.noRole')}</span> : p.sources.map((s, i) => <div key={i}><span className={`chip ${s.effect === 'allow' ? 'chip-pass' : 'chip-fail'}`}>{s.effect === 'allow' || s.effect === 'deny' ? tt(`query.${s.effect}`).toLowerCase() : s.effect}</span> {s.role} <span className="muted">({where(s, tt)})</span></div>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TableTools>
          <p className="muted small">{tt('effective.aSensitivePermissionA')}</p>
        </>
      )}
    </section>
  );
}
