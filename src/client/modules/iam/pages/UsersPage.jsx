import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { iamLabel } from '../labels.js';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import { SortArrow } from '../../../platform/list/SortMenu.jsx';
import '../iam.css';
import { useEffect, useRef, useState } from 'react';
import { saveBlob } from '../../../platform/documents/api.js';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Pager, can, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { FieldInput, readForm } from '../components/OrgList.jsx';
import UserImport from '../components/UserImport.jsx';
import { CHANNELS, USER_FIELDS, USER_STATUS, USER_TYPES, UserStatusChip, roleLabel, typeLabel } from '../components/userCommon.jsx';
import { checkDuplicates, requestUserExport, useBulkUsers, useCreateUser, useUserRoles, useUsers } from '../api/users.js';
import { useOrgList } from '../api/org.js';
import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';
import './UsersPage.css';
import UserPage from './UserPage.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const COLUMNS = [
  { key: 'displayName', label: 'Name', sort: 'displayName' },
  { key: 'username', label: 'Username', sort: 'username' },
  { key: 'email', label: 'Email' },
  { key: 'mobile', label: 'Mobile' },
  { key: 'userType', label: 'Type', render: (r, t) => iamLabel(t, typeLabel(r.userType)) },
  { key: 'departmentName', label: 'Department' },
  { key: 'projectName', label: 'Home project' },
  { key: 'roles', label: 'Roles', render: (r, t) => (r.roles.length ? r.roles.map(role => iamLabel(t, roleLabel(role))).join(', ') : iamLabel(t, 'None yet')) },
  { key: 'status', label: 'Status', sort: 'status' },
  { key: 'lastLoginAt', label: 'Last sign-in', sort: 'lastLoginAt', render: (r, t) => (r.lastLoginAt ? formatDateTime(r.lastLoginAt) : iamLabel(t, 'Never')) },
];
const FILTERS = ['status', 'type', 'departmentId', 'projectId', 'role'];
const SORTS = COLUMNS.filter(c => c.sort).flatMap(c => [c.sort, '-' + c.sort]);
const DEFAULT_COLS = ['displayName', 'username', 'userType', 'departmentName', 'roles', 'status', 'lastLoginAt'];
const COL_KEY = 'erp.cols.users';
const VARIANT_KEY = 'erp.variants.users';

const read = (key, fallback) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null');
    return v ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* the choice lasts for this page view */ }
};

function Lookup({ entity, label, value, onChange }) {
  const t = useT('iam');
  const list = useOrgList(entity, { pageSize: 200 });
  return (
    <label className="field field-inline"><span className="sr-only">{label}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{label}{t('users.any')}</option>
        {(list.data?.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
    </label>
  );
}

function detailHref(id) {
  const url = new URL(window.location.href);
  url.searchParams.set('user', id);
  return url.pathname + url.search;
}

/** Users (Administration > Users): a list, and one person's page when a name is opened. */
export default function UsersPage({ session }) {
  const location = useAuditListLocation();
  const id = Number(location.value('user'));
  const previous = useRef(null);
  if (Number.isSafeInteger(id) && id > 0) {
    const back = () => {
      if (window.history.state?.userDirectoryDetail) window.history.back();
      else location.update({ user: '' });
    };
    return <UserPage key={id} id={id} session={session} onBack={back} />;
  }
  const restored = previous.current?.search === window.location.search ? previous.current : null;
  const open = (id, selected) => {
    previous.current = { id, selected, search: window.location.search };
    location.update({ user: id }, true);
    window.history.replaceState({ ...window.history.state, userDirectoryDetail: true }, '');
  };
  return <UserList session={session} location={location} onOpen={open} restored={restored} />;
}

function UserList({ session, onOpen, location, restored }) {
  const t = useT('iam');
  usePageTitle(t('users.users'));
  const manage = can(session, 'iam.user.manage');
  const suspend = can(session, 'iam.user.suspend');
  const { page, value, update, setPage } = location;
  const pageSize = [25, 50, 100].includes(Number(value('pageSize'))) ? Number(value('pageSize')) : 25;
  const sort = SORTS.includes(value('sort')) ? value('sort') : 'displayName';
  const q = value('q');
  const filter = Object.fromEntries(FILTERS.map(key => [key, value(`filter[${key}]`)]));
  const [visible, setVisible] = useState(() => read(COL_KEY, DEFAULT_COLS).filter((k) => COLUMNS.some((c) => c.key === k)));
  const [variants, setVariants] = useState(() => read(VARIANT_KEY, []));
  const [selection, setSelection] = useState(() => ({ search: window.location.search, ids: restored?.selected ?? new Set() }));
  const focusId = useRef(restored?.id);
  const exportRequest = useRef(null);
  const [exporting, setExporting] = useState(false);
  const approvalId = Number(value('approvalId')) || undefined;
  const [exportError, setExportError] = useState(null);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [dupes, setDupes] = useState([]);
  const [formKey, setFormKey] = useState(0);
  const list = useUsers({ page, pageSize, q, sort, filters: filter });
  const roles = useUserRoles();
  const create = useCreateUser();
  const bulk = useBulkUsers();
  const createDialog = useRef(null);
  useEffect(() => { if (!restored && manage && new URLSearchParams(window.location.search).get('invite') === '1') { setFormKey((k) => k + 1); createDialog.current?.showModal?.(); } }, [manage, restored]); // the palette command "Invite a person"
  const suspendDialog = useRef(null);
  const importDialog = useRef(null);
  const variantDialog = useRef(null);
  useAuditPageBounds(list, page, update);
  const loading = list.isPlaceholderData || (list.isSuccess && page > list.data.meta.totalPages);
  const confirmed = list.isSuccess && !loading ? list.data : null;
  const rows = confirmed?.data ?? [];
  const selected = new Set(rows.filter(r => selection.search === window.location.search && selection.ids.has(r.id)).map(r => r.id));
  const setSelected = ids => setSelection({ search: window.location.search, ids });
  const shown = COLUMNS.filter((c) => visible.includes(c.key));

  useEffect(() => {
    if (confirmed && focusId.current) {
      document.getElementById('directory-user-' + focusId.current)?.focus();
      focusId.current = null;
    }
  }, [confirmed]);
  const search = window.location.search;
  useEffect(() => {
    setExportError(null);
    return () => exportRequest.current?.abort();
  }, [search, visible]);

  useEffect(() => {
    setSelection(current => current.search === search ? current : { search, ids: new Set() });
  }, [search]);
  const set = (field, next) => update({ [field]: next, approvalId: '', page: 1 });
  const setCols = (next) => { update({ approvalId: '' }); setVisible(next); write(COL_KEY, next); };
  const setF = (name, next) => set(`filter[${name}]`, next);
  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));

  const exportCsv = async () => {
    if (exportRequest.current || !rows.length) return;
    const controller = new AbortController();
    exportRequest.current = controller;
    setExporting(true);
    setExportError(null);
    try {
      const filters = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
      const out = await requestUserExport({ q, sort, filters, columns: shown.map(c => c.key), approvalId }, controller.signal);
      if (controller.signal.aborted) return;
      if (out.request) update({ approvalId: out.request.id });
      else {
        await saveBlob(out.file, 'text/csv;charset=utf-8', 'users.csv');
        update({ approvalId: '' });
      }
    } catch (err) {
      if (!controller.signal.aborted) setExportError(errorInfo(err));
    } finally {
      exportRequest.current = null;
      setExporting(false);
    }
  };

  const saveVariant = (f) => {
    const name = String(f.get('name')).trim();
    if (!name) return;
    const next = [...variants.filter((v) => v.name !== name), { name, q, sort, filter, pageSize, visible }];
    setVariants(next);
    write(VARIANT_KEY, next);
    variantDialog.current?.close();
    setNotice(t('feedback.view', { value: name }));
  };
  const applyVariant = (name) => {
    const v = variants.find((x) => x.name === name);
    if (!v) return;
    update({ q: v.q, sort: v.sort, pageSize: v.pageSize, page: 1,
      ...Object.fromEntries(FILTERS.map(key => [`filter[${key}]`, v.filter[key] ?? ''])) });
    setCols(v.visible);
  };

  const runBulk = async (action, reason) => {
    setNotice('');
    setResult(null);
    try {
      const out = await bulk.mutateAsync({ action, ids: [...selected], ...(reason ? { reason } : {}) });
      setResult(out);
      setSelected(new Set());
      setNotice(t('detail.bulk', { action: t(action === 'invite' ? 'labels.invited' : 'labels.suspended'), count: out.succeeded, total: out.requested, failed: out.failed ? t('feedback.failedCount', { failed: out.failed }) : '' }));
      return true;
    } catch (err) {
      setNotice(errorInfo(err).form);
      return false;
    }
  };

  const lookDupes = async (form) => {
    const params = { email: form.get('email'), mobile: form.get('mobile'), employeeCode: form.get('employeeCode') };
    if (!params.email && !params.mobile && !params.employeeCode) return setDupes([]);
    try { setDupes(await checkDuplicates(params)); } catch { setDupes([]); }
  };

  return (
    <section className="iam-page audit-list user-directory" aria-labelledby="page-title">
      <nav aria-label={t('users.breadcrumb')} className="breadcrumb">{t('users.administrationUsers')}</nav>
      <PageHeader id="page-title" title={t('users.users')}
        actions={manage && <button type="button" className="btn btn-primary" onClick={() => { setError(null); setDupes([]); setFormKey((k) => k + 1); createDialog.current?.showModal(); }}><Truncate text={t('users.inviteUser')} /></button>}
        subtitle={t('users.everyPersonHasOne')} />
      <p role="status" className="notice" data-testid="users-notice">{notice}</p>
      {result?.failed > 0 && (
        <div className="state state-error" role="alert" data-testid="bulk-result">
          <h3><Truncate lines={2} text={t('users.notDone')} /></h3>
          <ul>{result.results.filter((r) => !r.ok).map((r) => <li key={r.id}>{t('users.user', { id: r.id ?? '' })}: {r.error}</li>)}</ul>
        </div>
      )}

      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('users.searchUsers')}</span><input type="search" placeholder={t('users.searchNameUsernameEmail')} value={q} onChange={(e) => { set('q', e.target.value); }} /></label>
        <AuditListFilters>
          <div className="toolbar">
            <label className="field field-inline"><span className="sr-only">{t('users.status')}</span>
              <select aria-label={t('users.status')} value={filter.status ?? ''} onChange={(e) => setF('status', e.target.value)}>
                <option value="">{t('users.statusAny')}</option>
                {Object.entries(USER_STATUS).map(([k, [l]]) => <option key={k} value={k}>{iamLabel(t, l)}</option>)}
              </select>
            </label>
            <label className="field field-inline"><span className="sr-only">{t('users.type')}</span>
              <select aria-label={t('users.type')} value={filter.type ?? ''} onChange={(e) => setF('type', e.target.value)}>
                <option value="">{t('users.typeAny')}</option>
                {USER_TYPES.map(([k, l]) => <option key={k} value={k}>{iamLabel(t, l)}</option>)}
              </select>
            </label>
            <Lookup entity="departments" label={t('users.department')} value={filter.departmentId ?? ''} onChange={(v) => setF('departmentId', v)} />
            <Lookup entity="projects" label={t('users.project')} value={filter.projectId ?? ''} onChange={(v) => setF('projectId', v)} />
            <label className="field field-inline"><span className="sr-only">{t('users.role')}</span>
              <select aria-label={t('users.role')} value={filter.role ?? ''} onChange={(e) => setF('role', e.target.value)}>
                <option value="">{t('users.roleAny')}</option>
                {(roles.data ?? []).map((r) => <option key={r.code} value={r.code}>{iamLabel(t, roleLabel(r.code))}</option>)}
              </select>
            </label>
            <label className="field field-inline"><span className="sr-only">{t('users.rowsPerPage')}</span>
              <select aria-label={t('users.rowsPerPage')} value={pageSize} onChange={(e) => { set('pageSize', e.target.value); }}>{[25, 50, 100].map((n) => <option key={n} value={n}>{t('users.perPage', { n: n ?? '' })}</option>)}</select>
            </label>
            <label className="field field-inline directory-sort"><span>{t('users.sortBy')}</span>
              <select aria-label={t('users.sortBy')} value={sort} onChange={e => set('sort', e.target.value)}>
                {COLUMNS.filter(c => c.sort).flatMap(c => [c.sort, '-' + c.sort].map(key => <option key={key} value={key}>{iamLabel(t, c.label)} {key.startsWith('-') ? '▼' : '▲'}</option>))}
              </select>
            </label>
          </div>
        </AuditListFilters>
        <details className="col-chooser">
          <summary className="btn"><Truncate text={t('users.columns')} /></summary>
          <div className="col-chooser-list" role="group" aria-label={t('users.chooseColumns')}>
            {COLUMNS.map((c) => (
              <label key={c.key}><input type="checkbox" checked={visible.includes(c.key)} disabled={visible.length === 1 && visible.includes(c.key)} onChange={(e) => setCols(e.target.checked ? [...visible, c.key] : visible.filter((k) => k !== c.key))} /> {iamLabel(t, c.label)}</label>
            ))}
          </div>
        </details>
        {variants.length > 0 && (
          <label className="field field-inline"><span className="sr-only">{t('users.savedViews')}</span>
            <select aria-label={t('users.savedViews')} value="" onChange={(e) => applyVariant(e.target.value)}>
              <option value="">{t('users.savedViews')}</option>
              {variants.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
            </select>
          </label>
        )}
        <button type="button" className="btn" onClick={() => variantDialog.current?.showModal()}><Truncate text={t('users.saveView')} /></button>
        {can(session, 'iam.user.export') && <button type="button" className="btn" disabled={!rows.length || exporting} onClick={exportCsv}><Truncate text={t('users.exportCsv')} /></button>}
        {manage && <button type="button" className="btn" onClick={() => importDialog.current?.showModal()}><Truncate text={t('users.importUsers')} /></button>}
      </div>

      {approvalId && can(session, 'iam.user.export') && <div className="notice" role="status">
        {t('users.exportApproval', { id: approvalId })} <button type="button" className="btn" onClick={() => update({ approvalId: '' })}><Truncate text={t('users.clearRequest')} /></button>
      </div>}
      {exporting && <p role="status">{t('users.exporting')}</p>}
      {exportError && <p role="alert" className="field-error">{exportError.form} {exportError.correlationId && <code>{exportError.correlationId}</code>}</p>}
      {selected.size > 0 && (
        <div className="toolbar" role="group" aria-label={t('users.actionsForTheSelected')} data-testid="bulk-bar">
          <strong>{t('users.selected', { size: selected.size ?? '' })}</strong>
          {manage && <button type="button" className="btn" disabled={bulk.isPending} onClick={() => runBulk('invite')}><Truncate text={t('users.sendInvitations')} /></button>}
          {suspend && <button type="button" className="btn" disabled={bulk.isPending} onClick={() => suspendDialog.current?.showModal()}><Truncate text={t('users.suspend')} /></button>}
          <button type="button" className="btn" onClick={() => setSelected(new Set())}><Truncate text={t('users.clearSelection')} /></button>
        </div>
      )}

      <QueryState query={loading ? { isPending: true } : list} what={t('query.users')} permission="iam.user.view" />
      {confirmed && rows.length === 0 && (
        <EmptyState title={t('users.noUsers')} message={q || Object.values(filter).some(Boolean) ? t('users.nothingMatchesThoseFilters') : manage ? t('users.inviteTheFirstPerson') : t('users.noUsersHaveBeen')} action={manage && !q && <button type="button" className="btn" onClick={() => { setError(null); setDupes([]); setFormKey((k) => k + 1); createDialog.current?.showModal(); }}><Truncate text={t('users.inviteUser')} /></button>} />
      )}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={t('users.users')} tabIndex={0}>
            <table>
              <caption className="sr-only">{t('users.users')}</caption>
              <thead>
                <tr>
                  <th><input type="checkbox" aria-label={t('users.selectAllUsersOn')} checked={allOnPage} onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>
                  {shown.map((c) => (
                    <th key={c.key} aria-sort={sort === c.sort ? 'ascending' : sort === `-${c.sort}` ? 'descending' : undefined}>
                      {c.sort ? <button type="button" className="th-sort" onClick={() => set('sort', sort === c.sort ? '-' + c.sort : c.sort)}>{iamLabel(t, c.label)}<SortArrow direction={sort === c.sort ? 'ascending' : sort === `-${c.sort}` ? 'descending' : 'none'} /></button> : iamLabel(t, c.label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-testid={`user-row-${r.username}`}>
                    <td data-label={t('labels.select')}><input type="checkbox" aria-label={t('users.selectName', { name: r.displayName })} checked={selected.has(r.id)} onChange={() => toggle(r.id)} /></td>
                    {shown.map((c, i) => (
                      <td key={c.key} data-label={iamLabel(t, c.label)}>
                        {i === 0 ? <a id={'directory-user-' + r.id} href={detailHref(r.id)} onClick={e => {
                          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                          e.preventDefault();
                          onOpen(r.id, selected);
                        }}><Truncate text={c.render ? c.render(r, t) : r[c.key] || r.displayName} /></a>
                          : c.key === 'status' ? (
                            <>
                              <UserStatusChip status={r.status} />
                              {r.status === 'INVITED' && r.invitation && <div className="muted small">{r.invitation.status === 'PENDING' ? t('feedback.inviteExpiry', { value: formatDateTime(r.invitation.expiresAt) }) : t('detail.inviteState', { status: r.invitation.status.toLowerCase() })}</div>}
                              {r.status === 'INVITED' && !r.invitation && <div className="muted small">{t('users.notInvitedYet')}</div>}
                            </>
                          ) : <Truncate text={c.render ? c.render(r, t) : (r[c.key] ?? '')} />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun={t('labels.users')} />
        </>
      )}

      <FormDialog
        dialogRef={createDialog}
        title={t('users.inviteAUser')}
        reason={false}
        submitLabel={t('labels.createUser')}
        error={error}
        busy={create.isPending}
        onSubmit={async (f) => {
          setError(null);
          try {
            const body = { ...readForm(f, USER_FIELDS, { creating: true }), invite: f.get('invite') === 'on', ...(f.get('channel') ? { channel: f.get('channel') } : {}) };
            const out = await create.mutateAsync(body);
            createDialog.current?.close();
            const sent = out.inviteResult?.invitation ? t('feedback.invited', { channel: out.inviteResult.invitation.channel, detail: out.inviteResult.delivered ? '' : t('detail.resend') }) : out.inviteResult?.error ? t('feedback.inviteError', { error: out.inviteResult.error }) : t('feedback.noInvite');
            setNotice(t('detail.created', { name: out.displayName, user: out.username, sent, link: out.inviteResult?.devLink ? t('detail.devLink', { url: out.inviteResult.devLink }) : '' }));
          } catch (err) {
            setError(errorInfo(err));
          }
        }}
      >
        <div key={formKey} className="form-grid" onBlurCapture={(e) => lookDupes(new FormData(e.currentTarget.closest('form')))}>
          {USER_FIELDS.map((s) => <FieldInput key={s.name} spec={s} row={null} error={error} />)}
          <Field label={t('users.sendTheInvitationBy')} name="channel" error={error}>
            <select name="channel" defaultValue="">
              <option value="">{t('users.emailIfThereIs')}</option>
              {CHANNELS.map(([v, l]) => <option key={v} value={v}>{iamLabel(t, l)}</option>)}
            </select>
          </Field>
          <label className="field"><span><input type="checkbox" name="invite" defaultChecked />{' '}{t('users.sendTheInvitationNow')}</span></label>
        </div>
        {dupes.length > 0 && (
          <div className="state state-error" role="alert" data-testid="duplicate-warning">
            <h3><Truncate lines={2} text={t('users.thisPersonMayAlready')} /></h3>
            <ul>{dupes.map((d, i) => <li key={i}>{d.otherCompany ? t('feedback.duplicate', { field: d.field }) : t('detail.duplicate', { field: d.field, name: d.displayName, user: d.username, status: iamLabel(t, USER_STATUS[d.status]?.[0])?.toLowerCase() })}</li>)}</ul>
          </div>
        )}
      </FormDialog>

      <FormDialog
        dialogRef={suspendDialog}
        title={t('detail.suspendUsers', { count: selected.size })}
        submitLabel={t('users.suspend')}
        busy={bulk.isPending}
        onSubmit={async (f) => { if (await runBulk('suspend', String(f.get('reason')))) suspendDialog.current?.close(); }}
      >
        <p className="muted">{t('users.theirSessionsEndNow')}</p>
      </FormDialog>

      <FormDialog dialogRef={variantDialog} title={t('users.saveThisView')} reason={false} onSubmit={saveVariant}>
        <p className="muted">{t('users.keepsTheSearchFilters')}</p>
        <Field label={t('users.nameOfTheView')} name="name"><input name="name" required maxLength={40} /></Field>
      </FormDialog>

      <dialog ref={importDialog} className="dialog dialog-wide" aria-labelledby="import-title">
        <UserImport onClose={() => importDialog.current?.close()} onDone={(msg) => setNotice(msg)} />
      </dialog>
    </section>
  );
}
