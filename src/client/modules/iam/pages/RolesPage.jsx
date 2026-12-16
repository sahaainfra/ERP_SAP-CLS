import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { iamLabel } from '../labels.js';
import PlainTable from '../../../platform/list/TableTools.jsx';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import { SortArrow } from '../../../platform/list/SortMenu.jsx';
import '../iam.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { Field, FormDialog, Link, Pager, can, downloadCsv, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { useCreateRole, useMaskFields, usePermissions, useRequestRoleChange, useRole, useRoleCompare, useRoles } from '../api/access.js';
import PermissionMatrix from '../components/PermissionMatrix.jsx';
import RequestCards from '../components/RequestCards.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';
import './RolesPage.css';

const SORT_LABELS = {
  code: 'codeAscending', '-code': 'codeDescending',
  name: 'nameAscending', '-name': 'nameDescending',
  holders: 'fewestPeople', '-holders': 'mostPeople',
};
const ROLE_STATUS = { DRAFT: ['Draft', 'chip-not_applicable'], ACTIVE: ['Active', 'chip-pass'], RETIRED: ['Retired', 'chip-never'] };
const CATEGORY = { HEAD_OFFICE: 'Head office', SITE_OFFICE: 'Site office', SUPPORTING: 'Supporting', EXTERNAL: 'External', CUSTOM: 'Custom' };
const LEVELS = ['public', 'internal', 'confidential', 'restricted'];
const RULES = [['', 'Field default'], ['hide', 'Hide'], ['partial', 'Partly show'], ['show', 'Show in full']];

const StatusChip = ({ status }) => { const t = useT('iam'); const [l, c] = ROLE_STATUS[status] ?? [status, 'chip-not_applicable']; return <span className={`chip ${c}`} data-testid="role-status">{iamLabel(t, l)}</span>; };
const KindChip = ({ kind }) => { const t = useT('iam'); return <span className={`chip ${kind === 'SYSTEM' ? 'chip-never' : 'chip-pass'}`}>{kind === 'SYSTEM' ? t('roles.systemLocked') : t('roles.custom')}</span>; };

function roleHref(id) {
  const url = new URL(window.location.href);
  url.searchParams.set('role', id);
  return url.pathname + url.search;
}

/** Roles: system templates (locked) and custom copies; clone, compare two, and one role's page with its permission matrix. */
export default function RolesPage({ session }) {
  const location = useAuditListLocation();
  const id = Number(location.value('role'));
  const trigger = useRef(null);
  const [picked, setPicked] = useState([]);
  const [onlyDiff, setOnlyDiff] = useState(true);
  useEffect(() => {
    if (Number.isSafeInteger(id) && id > 0) trigger.current = id;
  }, [id]);
  if (Number.isSafeInteger(id) && id > 0) {
    const close = () => {
      if (window.history.state?.roleDetail) window.history.back();
      else location.update({ role: '' });
    };
    return <RolePage key={id} id={id} session={session} onBack={close} />;
  }
  const open = roleId => {
    location.update({ role: roleId }, true);
    window.history.replaceState({ ...window.history.state, roleDetail: true }, '');
  };
  return <RoleList session={session} location={location} trigger={trigger} onOpen={open} picked={picked} setPicked={setPicked} onlyDiff={onlyDiff} setOnlyDiff={setOnlyDiff} />;
}

function RoleList({ session, location, trigger, onOpen, picked, setPicked, onlyDiff, setOnlyDiff }) {
  const t = useT('iam');
  usePageTitle(t('roles.roles'));
  const manage = can(session, 'iam.role.manage');
  const { page, value, set, update, setPage } = location;
  const pageSize = [25, 50, 100].includes(Number(value('pageSize'))) ? Number(value('pageSize')) : 25;
  const q = value('q');
  const sort = Object.hasOwn(SORT_LABELS, value('sort')) ? value('sort') : 'code';
  const filter = Object.fromEntries(['kind', 'category', 'status'].map(k => [k, value(`filter[${k}]`)]));
  const [target, setTarget] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const list = useRoles({ page, pageSize, q, sort, filters: filter });
  const create = useCreateRole();
  const dialog = useRef(null);
  useAuditPageBounds(list, page, update);
  const loading = list.isPlaceholderData || (list.isSuccess && page > list.data.meta.totalPages);
  const confirmed = list.isSuccess && !loading ? list.data : null;
  const rows = confirmed?.data ?? [];
  useEffect(() => {
    if (confirmed && trigger.current) {
      document.getElementById('role-link-' + trigger.current)?.focus();
      trigger.current = null;
    }
  }, [confirmed, trigger]);
  const compare = useRoleCompare(picked[0], picked[1]);
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-2)));
  const setF = (k, v) => set(`filter[${k}]`, v);
  const open = (row) => { setTarget(row); setError(null); dialog.current?.showModal(); };

  const exportCsv = () => downloadCsv('roles.csv', toCsv(['Code', 'Name', 'Kind', 'Status', 'Category', 'Clearance', 'Permissions allowed', 'People holding it'], rows.map((r) => [r.code, r.name, r.kind, r.status, CATEGORY[r.category] ?? r.category, r.clearance, r.allowCount, r.holders])), undefined, rows.length);

  return (
    <section className="iam-page role-directory audit-list" aria-labelledby="page-title">
      <nav aria-label={t('roles.breadcrumb')} className="breadcrumb">{t('roles.administrationRoles')}</nav>
      <PageHeader id="page-title" title={t('roles.roles')}
        actions={manage && <button type="button" className="btn btn-primary" onClick={() => open(null)}><Truncate text={t('roles.newRole')} /></button>}
        subtitle={t('roles.aRoleIsA')} />
      <p role="status" className="notice" data-testid="roles-notice">{notice}</p>
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('roles.searchRoles')}</span><input type="search" placeholder={t('roles.searchCodeOrName')} value={q} maxLength={100} onChange={e => set('q', e.target.value)} /></label>
        <AuditListFilters>
          <div className="toolbar">
            <label className="field field-inline"><span className="sr-only">{t('roles.kind')}</span>
              <select aria-label={t('roles.kind')} value={filter.kind ?? ''} onChange={(e) => setF('kind', e.target.value)}><option value="">{t('roles.kindAny')}</option><option value="SYSTEM">{t('roles.system')}</option><option value="CUSTOM">{t('roles.custom')}</option></select>
            </label>
            <label className="field field-inline"><span className="sr-only">{t('roles.category')}</span>
              <select aria-label={t('roles.category')} value={filter.category ?? ''} onChange={(e) => setF('category', e.target.value)}><option value="">{t('roles.categoryAny')}</option>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{iamLabel(t, v)}</option>)}</select>
            </label>
            <label className="field field-inline"><span className="sr-only">{t('roles.status')}</span>
              <select aria-label={t('roles.status')} value={filter.status ?? ''} onChange={(e) => setF('status', e.target.value)}><option value="">{t('roles.statusAny')}</option>{Object.entries(ROLE_STATUS).map(([k, [v]]) => <option key={k} value={k}>{iamLabel(t, v)}</option>)}</select>
            </label>
            <label className="field field-inline"><span className="sr-only">{t('roles.rowsPerPage')}</span>
              <select aria-label={t('roles.rowsPerPage')} value={pageSize} onChange={e => set('pageSize', e.target.value)}>{[25, 50, 100].map((n) => <option key={n} value={n}>{t('roles.perPage', { n: n ?? '' })}</option>)}</select>
            </label>
            <label className="field role-sort"><span>{t('users.sortBy')}</span>
              <select aria-label={t('users.sortBy')} value={sort} onChange={e => set('sort', e.target.value)}>
                {Object.entries(SORT_LABELS).map(([order, label]) => <option key={order} value={order}>{t('roles.' + label)}</option>)}
              </select>
            </label>
          </div>
        </AuditListFilters>
        <button type="button" className="btn" disabled={rows.length === 0} onClick={exportCsv}><Truncate text={t('roles.exportCsv')} /></button>
      </div>
      {picked.length > 0 && <p className="muted" data-testid="compare-hint">{picked.length === 2 ? t('roles.comparingTheTwoSelected') : t('roles.selectOneMoreRole')} <button type="button" className="btn btn-small" onClick={() => { setPicked([]); setOnlyDiff(true); }}><Truncate text={t('roles.clear')} /></button></p>}
      <QueryState query={loading ? { isPending: true } : list} what={t('query.roles')} permission="iam.role.view" />
      {confirmed && rows.length === 0 && <EmptyState title={t('roles.noRoles')} message={t('roles.nothingMatchesThoseFilters')} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={t('roles.roles')} tabIndex={0}>
            <table>
              <caption className="sr-only">{t('roles.roles')}</caption>
              <thead>
                <tr>
                  <th><span className="sr-only">{t('roles.compare')}</span></th>
                  {[['code', 'Code'], ['name', 'Name']].map(([k, l]) => <th key={k} aria-sort={sort === k ? 'ascending' : sort === `-${k}` ? 'descending' : undefined}><button type="button" className="th-sort" onClick={() => set('sort', sort === k ? '-' + k : k)}>{iamLabel(t, l)}<SortArrow direction={sort === k ? 'ascending' : sort === `-${k}` ? 'descending' : 'none'} /></button></th>)}
                  <th>{t('roles.kind')}</th><th>{t('roles.category')}</th><th>{t('roles.status')}</th><th>{t('roles.clearance')}</th><th>{t('roles.allowed')}</th>
                  <th aria-sort={sort === 'holders' ? 'ascending' : sort === '-holders' ? 'descending' : undefined}><button type="button" className="th-sort" onClick={() => set('sort', sort === 'holders' ? '-holders' : 'holders')}>{t('roles.people')}<SortArrow direction={sort === 'holders' ? 'ascending' : sort === '-holders' ? 'descending' : 'none'} /></button></th>
                  <th><span className="sr-only">{t('roles.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-testid={`role-row-${r.code}`}>
                    <td data-label={t('roles.compare')}><input type="checkbox" aria-label={t('roles.selectToCompare', { code: r.code })} checked={picked.includes(r.id)} onChange={() => toggle(r.id)} /></td>
                    <td data-label={t('accessReviews.code')}><a id={'role-link-' + r.id} href={roleHref(r.id)} onClick={e => {
                      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      onOpen(r.id);
                    }}><Truncate text={r.code} /></a></td>
                    <td data-label={t('accessReviews.name')}><Truncate text={r.name} /></td>
                    <td data-label={t('roles.kind')}><KindChip kind={r.kind} /></td>
                    <td data-label={t('roles.category')}><Truncate text={iamLabel(t, CATEGORY[r.category]) ?? r.category} /></td>
                    <td data-label={t('elevation.status')}><StatusChip status={r.status} /></td>
                    <td data-label={t('roles.clearance')}><Truncate text={iamLabel(t, r.clearance)} /></td>
                    <td data-label={t('effective.allowed')}>{r.allowCount}{r.denyCount ? t('detail.denied', { count: r.denyCount }) : ''}</td>
                    <td data-label={t('roles.people')}><Truncate text={r.holders} /></td>
                    <td data-label={t('elevation.actions')}>{manage && <button type="button" className="btn btn-small" onClick={() => open(r)} aria-label={t('roles.cloneCode', { code: r.code })}><Truncate text={t('roles.clone')} /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun={t('labels.roles')} />
        </>
      )}
      {picked.length === 2 && <Comparison query={compare} onlyDiff={onlyDiff} setOnlyDiff={setOnlyDiff} />}

      <FormDialog
        dialogRef={dialog}
        title={target ? t('feedback.clone', { code: target.code }) : t('roles.newCustomRole')}
        reason={false}
        submitLabel={t('labels.createRole')}
        error={error}
        busy={create.isPending}
        onSubmit={async (f) => {
          setError(null);
          try {
            const out = await create.mutateAsync({ code: String(f.get('code')), name: String(f.get('name')), description: String(f.get('description') ?? ''), ...(target ? { cloneFromId: target.id } : { clearance: String(f.get('clearance')) }) });
            dialog.current?.close();
            setNotice(t('feedback.draft', { code: out.code, detail: target ? t('detail.permissions', { code: target.code }) : '' }));
          } catch (err) { setError(errorInfo(err)); }
        }}
      >
        <div key={target?.id ?? 'new'} className="form-grid">
          <Field label={t('roles.code')} name="code" error={error} hint={t('labels.capitalLettersForExampleSITELEAD')}><input name="code" required maxLength={20} /></Field>
          <Field label={t('roles.name')} name="name" error={error}><input name="name" required maxLength={80} /></Field>
          <Field label={t('roles.description')} name="description" error={error}><textarea name="description" rows="2" maxLength={400} defaultValue={target ? `Copy of ${target.name}` : ''} /></Field>
          {!target && <Field label={t('roles.highestConfidentialityItMay')} name="clearance" error={error}><select name="clearance" defaultValue="internal">{LEVELS.map((l) => <option key={l} value={l}>{iamLabel(t, l)}</option>)}</select></Field>}
        </div>
        <p className="muted">{t('roles.aNewRoleIs')}</p>
      </FormDialog>
    </section>
  );
}

function Comparison({ query, onlyDiff, setOnlyDiff }) {
  const t = useT('iam');
  const d = query.isSuccess ? query.data : null;
  return (
    <div className="card" data-testid="role-compare">
      <QueryState query={query} what={t('query.theComparison')} permission="iam.role.view" />
      {d && (
        <>
          <h2><Truncate lines={2} text={t('roles.comparedWith', { code: d.a.code ?? '', code2: d.b.code ?? '' })} /></h2>
          <p className="muted">{t('roles.permissionsInBothOnly', { both: d.both ?? '', onlyA: d.onlyA ?? '', code: d.a.code ?? '' })}; {d.onlyB}{' '}{t('roles.onlyInClearanceAgainst', { code: d.b.code ?? '', clearance: d.a.clearance ?? '', clearance2: d.b.clearance ?? '' })}.</p>
          <label><input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />{' '}{t('roles.showOnlyTheDifferences')}</label>
          <PlainTable title={t('roles.permissionsOfTheTwo')} rows={d.permissions.filter((p) => !onlyDiff || !p.same)} columns={[
            { key: 'key', label: t('roles.permission') },
            { key: 'a', label: d.a.code },
            { key: 'b', label: d.b.code },
          ]}>
            {(p) => (
              <tr key={p.key} className={p.same ? '' : 'row-selected'}>
                <td data-label={t('effective.permission')}><code>{p.key}</code>{p.sensitive ? ' *' : ''}</td>
                <td data-label={d.a.code}>{p.a ?? '-'}</td>
                <td data-label={d.b.code}>{p.b ?? '-'}</td>
              </tr>
            )}
          </PlainTable>
          {d.masks.length > 0 && (
            <>
              <h3><Truncate lines={2} text={t('roles.fieldMasks')} /></h3>
              <PlainTable title={t('roles.fieldMasks')} rows={d.masks} columns={[
                { key: 'field', label: t('roles.field') },
                { key: 'a', label: d.a.code },
                { key: 'b', label: d.b.code },
              ]}>
                {(m) => (
                  <tr key={m.field}>
                    <td data-label={t('roles.field')}><Truncate text={m.field} /></td>
                    <td data-label={d.a.code}><Truncate text={m.a} /></td>
                    <td data-label={d.b.code}><Truncate text={m.b} /></td>
                  </tr>
                )}
              </PlainTable>
            </>
          )}
        </>
      )}
    </div>
  );
}

const TABS = [['permissions', 'Permissions'], ['masks', 'Field masks'], ['users', 'Users holding it'], ['approvals', 'Approvals'], ['details', 'Details']];

function RolePage({ id, session, onBack }) {
  const t = useT('iam');
  const q = useRole(id);
  const role = q.isSuccess ? q.data : null;
  usePageTitle(role ? t('roles.roleCodeTitle', { code: role.code }) : t('roles.role'));
  const registry = usePermissions();
  const fields = useMaskFields();
  const request = useRequestRoleChange();
  const [tab, setTab] = useState('permissions');
  const [grants, setGrants] = useState(null); // an edit in progress: Map key -> 'allow' | 'deny'
  const [maskDraft, setMaskDraft] = useState(null); // Map 'entity.field' -> rule
  const [clearance, setClearance] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const manage = can(session, 'iam.role.manage');
  const custom = role?.kind === 'CUSTOM';
  const editable = manage && custom;

  const stored = useMemo(() => new Map((role?.permissions ?? []).map((p) => [p.key, p.effect])), [role]);
  const storedMasks = useMemo(() => new Map((role?.masks ?? []).map((m) => [`${m.entity}.${m.field}`, m.rule])), [role]);
  const current = grants ?? stored;
  const maskNow = maskDraft ?? storedMasks;
  const dirty = Boolean(grants) || Boolean(maskDraft) || (clearance && clearance !== role?.clearance);
  const discard = () => { setGrants(null); setMaskDraft(null); setClearance(null); };

  return (
    <section className="iam-page" aria-labelledby="page-title">
      <nav aria-label={t('roles.breadcrumb')} className="breadcrumb"><a href="#back" onClick={(e) => { e.preventDefault(); onBack(); }}>{t('roles.administrationRoles')}</a> &rsaquo; {role?.code ?? '...'}</nav>
      <QueryState query={q} what={t('query.thisRole')} permission="iam.role.view" />
      {role && (
        <>
          <div className="page-head">
            <div>
              <PageHeader id="page-title" title={role.name} subtitle={<><code>{role.code}</code> · <KindChip kind={role.kind} /> · <StatusChip status={role.status} />{role.privileged ? <> · <span className="chip chip-fail"><Truncate text={t('roles.privileged')} /></span></> : null}{' '}{t('roles.clearance2', { clearance: role.clearance ?? '' })}{role.parent ? t('feedback.copy', { code: role.parent.code }) : ''}</>} />
            </div>
            <div className="actions">
              <button type="button" className="btn" onClick={onBack}><Truncate text={t('roles.backToTheList')} /></button>
              {editable && dirty && <button type="button" className="btn" onClick={discard}><Truncate text={t('roles.discardEdits')} /></button>}
              {editable && <button type="button" className="btn btn-primary" disabled={!dirty && role.status === 'ACTIVE'} onClick={() => { setError(null); dialog.current?.showModal(); }}><Truncate text={role.status === 'ACTIVE' ? t('roles.requestTheChange') : t('roles.requestActivation')} /></button>}
              {editable && role.status === 'ACTIVE' && !dirty && <button type="button" className="btn" onClick={() => { setError(null); setTab('details'); dialog.current?.showModal(); }}><Truncate text={t('roles.retire')} /></button>}
            </div>
          </div>
          <p role="status" className="notice" data-testid="role-notice">{notice}</p>
          {!custom && <p className="notice" role="note" data-testid="locked-note">{t('roles.thisIsASystem')}</p>}
          {editable && role.status === 'DRAFT' && <p className="notice" role="note">{t('roles.thisRoleIsA')}</p>}
          <div role="tablist" aria-label={t('roles.roleSections')} className="actions">
            {TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`rtab-${k}`} aria-selected={tab === k} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)}><Truncate text={iamLabel(t, l)} /></button>)}
          </div>
          <div role="tabpanel" aria-labelledby={`rtab-${tab}`}>
            {tab === 'permissions' && (
              <>
                <QueryState query={registry} what={t('query.thePermissionRegistry')} permission="iam.role.view" />
                {registry.data && <PermissionMatrix registry={registry.data} grants={current} editable={editable} onChange={setGrants} />}
              </>
            )}
            {tab === 'masks' && (
              <div className="card">
                <h2><Truncate lines={2} text={t('roles.fieldMasks')} /></h2>
                <p className="muted">{t('roles.aSensitiveFieldIs')}</p>
                <QueryState query={fields} what={t('query.theSensitiveFields')} permission="iam.role.view" />
                {fields.data && (
                  <div className="table-wrap">
                    <table>
                      <caption className="sr-only">{t('roles.fieldMasksOfThis')}</caption>
                      <thead><tr><th>{t('roles.field')}</th><th>{t('roles.withoutARuleOf')}</th><th>{t('roles.thisRole')}</th></tr></thead>
                      <tbody>
                        {fields.data.map((f) => {
                          const k = `${f.entity}.${f.field}`;
                          return (
                            <tr key={k}>
                              <td data-label={t('roles.field')}><strong>{f.label}</strong><div className="muted small">{k}{f.description ? `: ${f.description}` : ''}</div></td>
                              <td data-label={t('labels.default')}>{f.defaultRule}</td>
                              <td data-label={t('roles.thisRole')}>
                                {editable ? (
                                  <select aria-label={t('roles.maskRuleFor', { key: k })} value={maskNow.get(k) ?? ''} onChange={(e) => { const n = new Map(maskNow); if (e.target.value) n.set(k, e.target.value); else n.delete(k); setMaskDraft(n); }}>
                                    {RULES.map(([v, l]) => <option key={v} value={v}>{iamLabel(t, l)}</option>)}
                                  </select>
                                ) : (RULES.find(([v]) => v === (storedMasks.get(k) ?? ''))?.[1])}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {editable && (
                  <Field label={t('roles.highestConfidentialityThisRole')} name="clearance">
                    <select value={clearance ?? role.clearance} onChange={(e) => setClearance(e.target.value)}>{LEVELS.map((l) => <option key={l} value={l}>{iamLabel(t, l)}</option>)}</select>
                  </Field>
                )}
              </div>
            )}
            {tab === 'users' && (
              <div className="card">
                {role.holders.length === 0 ? <EmptyState title={t('roles.nobodyHoldsThisRole')} message={t('roles.peopleGetARole')} /> : (
                  <div className="table-wrap">
                    <table>
                      <caption className="sr-only">{t('roles.peopleHoldingThisRole')}</caption>
                      <thead><tr><th>{t('roles.person')}</th><th>{t('roles.heldFor')}</th><th>{t('roles.how')}</th><th>{t('roles.dates')}</th></tr></thead>
                      <tbody>{role.holders.map((h, i) => <tr key={`${h.userId}-${i}`}><td data-label={t('elevation.person')}>{h.displayName} <span className="muted">({h.username})</span></td><td data-label={t('accessReviews.heldFor')}>{h.scopeType === 'COMPANY' ? t('roles.theWholeCompany') : `${h.scopeType.toLowerCase()} ${h.scopeIds.join(', ')}`}</td><td data-label={t('legacyAccess.how')}>{h.via}</td><td data-label={t('roles.dates')}>{h.effectiveFrom || h.effectiveTo ? t('detail.dates', { start: h.effectiveFrom ?? t('legacyAccess.now').toLowerCase(), end: h.effectiveTo ?? t('feedback.noEnd') }) : t('roles.noEnd')}</td></tr>)}</tbody>
                    </table>
                  </div>
                )}
                <p className="muted small"><Link to="/admin/assignments">{t('roles.assignments')}</Link></p>
              </div>
            )}
            {tab === 'approvals' && <RequestCards requests={role.requests} emptyText="A change to this role appears here with each approver's decision." />}
            {tab === 'details' && (
              <div className="card">
                <dl className="facts">
                  {[['Code', role.code], ['Name', role.name], ['Description', role.description], ['Department', role.authority.department], ['Default data scope', role.authority.scope], ['Main responsibilities', role.authority.responsibilities], ['Approval authority', role.authority.summary], ['Confidentiality clearance', role.clearance], ['Created', `${formatDateTime(role.createdAt)}${role.createdBy ? t('detail.by', { name: role.createdBy }) : ''}`]]
                    .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || <span className="muted">{t('roles.notSet')}</span>}</dd></div>)}
                </dl>
                <p className="muted small">{t('roles.approvalLimitsBandsAre')}</p>
              </div>
            )}
          </div>

          <FormDialog
            dialogRef={dialog}
            title={role.status === 'ACTIVE' && !dirty ? t('detail.namedAction', { action: t('roles.retire'), name: role.code }) : role.status === 'ACTIVE' ? t('detail.namedAction', { action: t('user.change'), name: role.code }) : t('detail.namedAction', { action: t('orgList.activate'), name: role.code })}
            submitLabel={t('assignments.raiseTheRequest')}
            error={error}
            busy={request.isPending}
            onSubmit={async (f) => {
              setError(null);
              const retire = role.status === 'ACTIVE' && !dirty;
              try {
                const body = { reason: String(f.get('reason')) };
                if (retire) body.retire = true;
                else {
                  if (grants || role.status === 'DRAFT') body.permissions = { allow: [...current].filter(([, v]) => v === 'allow').map(([k]) => k), deny: [...current].filter(([, v]) => v === 'deny').map(([k]) => k) };
                  if (maskDraft) body.masks = [...maskDraft].map(([k, rule]) => ({ entity: k.slice(0, k.indexOf('.')), field: k.slice(k.indexOf('.') + 1), rule }));
                  if (clearance && clearance !== role.clearance) body.clearance = clearance;
                  if (role.status !== 'ACTIVE') body.activate = true;
                }
                const out = await request.mutateAsync({ id: role.id, ...body });
                dialog.current?.close();
                discard();
                setTab('approvals');
                setNotice(t('feedback.roleApproval', { id: out.id, detail: out.chain.join(' then ') }));
              } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <p className="muted">
              {role.status === 'ACTIVE' && !dirty ? t('roles.theRoleStopsGranting')
                : t('feedback.permissions', { value: [...current].filter(([, v]) => v === 'allow').length, detail: [...current].filter(([, v]) => v === 'deny').length, extra: role.status !== 'ACTIVE' ? t('detail.active') : '' })}
            </p>
          </FormDialog>
        </>
      )}
    </section>
  );
}
