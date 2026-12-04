import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { Field, FormDialog, Link, Pager, QueryState, can, downloadCsv, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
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

const StatusChip = ({ status }) => { const [l, c] = ROLE_STATUS[status] ?? [status, 'chip-not_applicable']; return <span className={`chip ${c}`} data-testid="role-status">{l}</span>; };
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
    <section className="role-directory audit-list" aria-labelledby="page-title">
      <nav aria-label={t('roles.breadcrumb')} className="breadcrumb">{t('roles.administrationRoles')}</nav>
      <PageHeader id="page-title" title={t('roles.roles')} subtitle={t('roles.aRoleIsA')} />
      <p role="status" className="notice" data-testid="roles-notice">{notice}</p>
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('roles.searchRoles')}</span><input type="search" placeholder={t('roles.searchCodeOrName')} value={q} maxLength={100} onChange={e => set('q', e.target.value)} /></label>
        <AuditListFilters>
          <div className="toolbar">
            <label className="field field-inline"><span className="sr-only">{t('roles.kind')}</span>
              <select aria-label={t('roles.kind')} value={filter.kind ?? ''} onChange={(e) => setF('kind', e.target.value)}><option value="">{t('roles.kindAny')}</option><option value="SYSTEM">{t('roles.system')}</option><option value="CUSTOM">{t('roles.custom')}</option></select>
            </label>
            <label className="field field-inline"><span className="sr-only">{t('roles.category')}</span>
              <select aria-label={t('roles.category')} value={filter.category ?? ''} onChange={(e) => setF('category', e.target.value)}><option value="">{t('roles.categoryAny')}</option>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="field field-inline"><span className="sr-only">{t('roles.status')}</span>
              <select aria-label={t('roles.status')} value={filter.status ?? ''} onChange={(e) => setF('status', e.target.value)}><option value="">{t('roles.statusAny')}</option>{Object.entries(ROLE_STATUS).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</select>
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
        <button type="button" className="btn" disabled={rows.length === 0} onClick={exportCsv}>{t('roles.exportCsv')}</button>
        {manage && <button type="button" className="btn btn-primary" onClick={() => open(null)}>{t('roles.newRole')}</button>}
      </div>
      {picked.length > 0 && <p className="muted" data-testid="compare-hint">{picked.length === 2 ? t('roles.comparingTheTwoSelected') : t('roles.selectOneMoreRole')} <button type="button" className="btn btn-small" onClick={() => { setPicked([]); setOnlyDiff(true); }}>{t('roles.clear')}</button></p>}
      <QueryState query={loading ? { isPending: true } : list} what="roles" permission="iam.role.view" />
      {confirmed && rows.length === 0 && <div className="state"><h2>{t('roles.noRoles')}</h2><p>{t('roles.nothingMatchesThoseFilters')}</p></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={t('roles.roles')} tabIndex={0}>
            <table>
              <caption className="sr-only">{t('roles.roles')}</caption>
              <thead>
                <tr>
                  <th><span className="sr-only">{t('roles.compare')}</span></th>
                  {[['code', 'Code'], ['name', 'Name']].map(([k, l]) => <th key={k} aria-sort={sort === k ? 'ascending' : sort === `-${k}` ? 'descending' : undefined}><button type="button" className="th-sort" onClick={() => set('sort', sort === k ? '-' + k : k)}>{l}{sort === k ? ' ▲' : sort === `-${k}` ? ' ▼' : ''}</button></th>)}
                  <th>{t('roles.kind')}</th><th>{t('roles.category')}</th><th>{t('roles.status')}</th><th>{t('roles.clearance')}</th><th>{t('roles.allowed')}</th>
                  <th aria-sort={sort === 'holders' ? 'ascending' : sort === '-holders' ? 'descending' : undefined}><button type="button" className="th-sort" onClick={() => set('sort', sort === 'holders' ? '-holders' : 'holders')}>{t('roles.people')}{sort === 'holders' ? ' ▲' : sort === '-holders' ? ' ▼' : ''}</button></th>
                  <th><span className="sr-only">{t('roles.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-testid={`role-row-${r.code}`}>
                    <td data-label="Compare"><input type="checkbox" aria-label={`Select ${r.code} to compare`} checked={picked.includes(r.id)} onChange={() => toggle(r.id)} /></td>
                    <td data-label="Code"><a id={'role-link-' + r.id} href={roleHref(r.id)} onClick={e => {
                      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      onOpen(r.id);
                    }}>{r.code}</a></td>
                    <td data-label="Name">{r.name}</td>
                    <td data-label="Kind"><KindChip kind={r.kind} /></td>
                    <td data-label="Category">{CATEGORY[r.category] ?? r.category}</td>
                    <td data-label="Status"><StatusChip status={r.status} /></td>
                    <td data-label="Clearance">{r.clearance}</td>
                    <td data-label="Allowed">{r.allowCount}{r.denyCount ? ` (+${r.denyCount} denied)` : ''}</td>
                    <td data-label="People">{r.holders}</td>
                    <td data-label="Actions">{manage && <button type="button" className="btn btn-small" onClick={() => open(r)} aria-label={`Clone ${r.code}`}>{t('roles.clone')}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="roles" />
        </>
      )}
      {picked.length === 2 && <Comparison query={compare} onlyDiff={onlyDiff} setOnlyDiff={setOnlyDiff} />}

      <FormDialog
        dialogRef={dialog}
        title={target ? `Clone ${target.code} into a custom role` : t('roles.newCustomRole')}
        reason={false}
        submitLabel="Create role"
        error={error}
        busy={create.isPending}
        onSubmit={async (f) => {
          setError(null);
          try {
            const out = await create.mutateAsync({ code: String(f.get('code')), name: String(f.get('name')), description: String(f.get('description') ?? ''), ...(target ? { cloneFromId: target.id } : { clearance: String(f.get('clearance')) }) });
            dialog.current?.close();
            setNotice(`The custom role ${out.code} was created as a draft${target ? ` with the permissions of ${target.code}` : ''}. Open it and request the change that activates it.`);
          } catch (err) { setError(errorInfo(err)); }
        }}
      >
        <div key={target?.id ?? 'new'} className="form-grid">
          <Field label={t('roles.code')} name="code" error={error} hint="Capital letters, for example SITELEAD"><input name="code" required maxLength={20} /></Field>
          <Field label={t('roles.name')} name="name" error={error}><input name="name" required maxLength={80} /></Field>
          <Field label={t('roles.description')} name="description" error={error}><textarea name="description" rows="2" maxLength={400} defaultValue={target ? `Copy of ${target.name}` : ''} /></Field>
          {!target && <Field label={t('roles.highestConfidentialityItMay')} name="clearance" error={error}><select name="clearance" defaultValue="internal">{LEVELS.map((l) => <option key={l}>{l}</option>)}</select></Field>}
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
      <QueryState query={query} what="the comparison" permission="iam.role.view" />
      {d && (
        <>
          <h2>{t('roles.comparedWith', { code: d.a.code ?? '', code2: d.b.code ?? '' })}</h2>
          <p className="muted">{t('roles.permissionsInBothOnly', { both: d.both ?? '', onlyA: d.onlyA ?? '', code: d.a.code ?? '' })}; {d.onlyB}{' '}{t('roles.onlyInClearanceAgainst', { code: d.b.code ?? '', clearance: d.a.clearance ?? '', clearance2: d.b.clearance ?? '' })}.</p>
          <label><input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />{' '}{t('roles.showOnlyTheDifferences')}</label>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('roles.permissionsOfTheTwo')}</caption>
              <thead><tr><th>{t('roles.permission')}</th><th>{d.a.code}</th><th>{d.b.code}</th></tr></thead>
              <tbody>{d.permissions.filter((p) => !onlyDiff || !p.same).map((p) => <tr key={p.key} className={p.same ? '' : 'row-selected'}><td data-label="Permission"><code>{p.key}</code>{p.sensitive ? ' *' : ''}</td><td data-label={d.a.code}>{p.a ?? '-'}</td><td data-label={d.b.code}>{p.b ?? '-'}</td></tr>)}</tbody>
            </table>
          </div>
          {d.masks.length > 0 && (
            <>
              <h3>{t('roles.fieldMasks')}</h3>
              <div className="table-wrap"><table><caption className="sr-only">{t('roles.fieldMasks')}</caption><thead><tr><th>{t('roles.field')}</th><th>{d.a.code}</th><th>{d.b.code}</th></tr></thead><tbody>{d.masks.map((m) => <tr key={m.field}><td data-label="Field">{m.field}</td><td data-label={d.a.code}>{m.a}</td><td data-label={d.b.code}>{m.b}</td></tr>)}</tbody></table></div>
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
  usePageTitle(role ? `Role ${role.code}` : t('roles.role'));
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
    <section aria-labelledby="page-title">
      <nav aria-label={t('roles.breadcrumb')} className="breadcrumb"><a href="#back" onClick={(e) => { e.preventDefault(); onBack(); }}>{t('roles.administrationRoles')}</a> &rsaquo; {role?.code ?? '...'}</nav>
      <QueryState query={q} what="this role" permission="iam.role.view" />
      {role && (
        <>
          <div className="page-head">
            <div>
              <PageHeader id="page-title" title={role.name} subtitle={<><code>{role.code}</code> · <KindChip kind={role.kind} /> · <StatusChip status={role.status} />{role.privileged ? <> · <span className="chip chip-fail">{t('roles.privileged')}</span></> : null}{' '}{t('roles.clearance2', { clearance: role.clearance ?? '' })}{role.parent ? ` · copy of ${role.parent.code}` : ''}</>} />
            </div>
            <div className="actions">
              <button type="button" className="btn" onClick={onBack}>{t('roles.backToTheList')}</button>
              {editable && dirty && <button type="button" className="btn" onClick={discard}>{t('roles.discardEdits')}</button>}
              {editable && <button type="button" className="btn btn-primary" disabled={!dirty && role.status === 'ACTIVE'} onClick={() => { setError(null); dialog.current?.showModal(); }}>{role.status === 'ACTIVE' ? t('roles.requestTheChange') : t('roles.requestActivation')}</button>}
              {editable && role.status === 'ACTIVE' && !dirty && <button type="button" className="btn" onClick={() => { setError(null); setTab('details'); dialog.current?.showModal(); }}>{t('roles.retire')}</button>}
            </div>
          </div>
          <p role="status" className="notice" data-testid="role-notice">{notice}</p>
          {!custom && <p className="notice" role="note" data-testid="locked-note">{t('roles.thisIsASystem')}</p>}
          {editable && role.status === 'DRAFT' && <p className="notice" role="note">{t('roles.thisRoleIsA')}</p>}
          <div role="tablist" aria-label={t('roles.roleSections')} className="actions">
            {TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`rtab-${k}`} aria-selected={tab === k} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          <div role="tabpanel" aria-labelledby={`rtab-${tab}`}>
            {tab === 'permissions' && (
              <>
                <QueryState query={registry} what="the permission registry" permission="iam.role.view" />
                {registry.data && <PermissionMatrix registry={registry.data} grants={current} editable={editable} onChange={setGrants} />}
              </>
            )}
            {tab === 'masks' && (
              <div className="card">
                <h2>{t('roles.fieldMasks')}</h2>
                <p className="muted">{t('roles.aSensitiveFieldIs')}</p>
                <QueryState query={fields} what="the sensitive fields" permission="iam.role.view" />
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
                              <td data-label="Field"><strong>{f.label}</strong><div className="muted small">{k}{f.description ? `: ${f.description}` : ''}</div></td>
                              <td data-label="Default">{f.defaultRule}</td>
                              <td data-label="This role">
                                {editable ? (
                                  <select aria-label={`Mask rule for ${k}`} value={maskNow.get(k) ?? ''} onChange={(e) => { const n = new Map(maskNow); if (e.target.value) n.set(k, e.target.value); else n.delete(k); setMaskDraft(n); }}>
                                    {RULES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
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
                    <select value={clearance ?? role.clearance} onChange={(e) => setClearance(e.target.value)}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
                  </Field>
                )}
              </div>
            )}
            {tab === 'users' && (
              <div className="card">
                {role.holders.length === 0 ? <div className="state"><h2>{t('roles.nobodyHoldsThisRole')}</h2><p>{t('roles.peopleGetARole')}</p></div> : (
                  <div className="table-wrap">
                    <table>
                      <caption className="sr-only">{t('roles.peopleHoldingThisRole')}</caption>
                      <thead><tr><th>{t('roles.person')}</th><th>{t('roles.heldFor')}</th><th>{t('roles.how')}</th><th>{t('roles.dates')}</th></tr></thead>
                      <tbody>{role.holders.map((h, i) => <tr key={`${h.userId}-${i}`}><td data-label="Person">{h.displayName} <span className="muted">({h.username})</span></td><td data-label="Held for">{h.scopeType === 'COMPANY' ? t('roles.theWholeCompany') : `${h.scopeType.toLowerCase()} ${h.scopeIds.join(', ')}`}</td><td data-label="How">{h.via}</td><td data-label="Dates">{h.effectiveFrom || h.effectiveTo ? `${h.effectiveFrom ?? 'now'} to ${h.effectiveTo ?? 'no end'}` : t('roles.noEnd')}</td></tr>)}</tbody>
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
                  {[['Code', role.code], ['Name', role.name], ['Description', role.description], ['Department', role.authority.department], ['Default data scope', role.authority.scope], ['Main responsibilities', role.authority.responsibilities], ['Approval authority', role.authority.summary], ['Confidentiality clearance', role.clearance], ['Created', `${formatDateTime(role.createdAt)}${role.createdBy ? ` by ${role.createdBy}` : ''}`]]
                    .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || <span className="muted">{t('roles.notSet')}</span>}</dd></div>)}
                </dl>
                <p className="muted small">{t('roles.approvalLimitsBandsAre')}</p>
              </div>
            )}
          </div>

          <FormDialog
            dialogRef={dialog}
            title={role.status === 'ACTIVE' && !dirty ? `Retire ${role.code}` : role.status === 'ACTIVE' ? `Change ${role.code}` : `Activate ${role.code}`}
            submitLabel="Raise the request"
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
                setNotice(`Request ${out.id} was raised. It needs ${out.chain.join(' then ')} to approve it on the Approvals page; nothing changes until then.`);
              } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <p className="muted">
              {role.status === 'ACTIVE' && !dirty ? t('roles.theRoleStopsGranting')
                : `${[...current].filter(([, v]) => v === 'allow').length} permissions allowed and ${[...current].filter(([, v]) => v === 'deny').length} denied will apply once the request is approved${role.status !== 'ACTIVE' ? ', and the role becomes active' : ''}.`}
            </p>
          </FormDialog>
        </>
      )}
    </section>
  );
}
