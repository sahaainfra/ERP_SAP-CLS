import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { iamLabel } from '../labels.js';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import { ActionBar } from '../../../platform/forms/layout.jsx';
import '../iam.css';
import './AssignmentsPage.css';
import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';
import { useMemo, useRef, useState } from 'react';
import { formatDate } from '../../../platform/format.js';
import { Field, FormDialog, Link, Pager, can, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { useAssignments, useEndAssignment, useRequestAssignment, useRoles } from '../api/access.js';
import { useOrgTree } from '../api/org.js';
import { useUser, useUsers } from '../api/users.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const SCOPES = [['COMPANY', 'The whole company'], ['BRANCH', 'Branches'], ['DEPARTMENT', 'Departments'], ['PROJECT', 'Projects'], ['SITE', 'Sites'], ['OWN', "The person's own records"]];
const scopeLabel = (t) => SCOPES.find(([v]) => v === t)?.[1] ?? t;

const flatten = (nodes, depth = 0) => nodes.flatMap((n) => [{ ...n, depth }, ...flatten(n.children ?? [], depth + 1)]);

/** The choices of a scope, from the organisation tree: branches, departments, projects, or sites grouped by project. */
function ScopePicker({ type, selected, onChange, tree }) {
  const t = useT('iam');
  const options = useMemo(() => {
    if (!tree) return [];
    if (type === 'BRANCH') return flatten(tree.branches).map((b) => ({ id: b.id, label: `${'— '.repeat(b.depth)}${b.code} ${b.name}` }));
    if (type === 'DEPARTMENT') return flatten(tree.departments).map((d) => ({ id: d.id, label: `${'— '.repeat(d.depth)}${d.code} ${d.name}` }));
    if (type === 'PROJECT') return tree.projects.map((p) => ({ id: p.id, label: `${p.code} ${p.name}` }));
    if (type === 'SITE') return tree.projects.flatMap((p) => p.sites.map((s) => ({ id: s.id, label: `${p.code} › ${s.code} ${s.name}` })));
    return [];
  }, [tree, type]);
  if (!['BRANCH', 'DEPARTMENT', 'PROJECT', 'SITE'].includes(type)) return <p className="muted small">{type === 'OWN' ? t('assignments.thePersonSeesAnd') : t('assignments.appliesEverywhereInThe')}</p>;
  if (options.length === 0) return <p className="muted small" role="status">{t('assignments.thereAreNo')}{' '}{scopeLabel(type).toLowerCase()}{' '}{t('assignments.toChooseFromYet')}</p>;
  return (
    <fieldset className="field"><legend>{t('assignments.choose')}{' '}{scopeLabel(type).toLowerCase()}</legend>
      {options.map((o) => (
        <label key={o.id}><input type="checkbox" checked={selected.includes(o.id)} onChange={(e) => onChange(e.target.checked ? [...selected, o.id] : selected.filter((x) => x !== o.id))} /> {o.label}</label>
      ))}
    </fieldset>
  );
}

/** Assignments: who holds which role, for what part of the company and for how long, and the form that asks for a new one. */
export default function AssignmentsPage({ session }) {
  const t = useT('iam');
  usePageTitle(t('assignments.assignments'));
  const manage = can(session, 'iam.assignment.manage');
  const { value, page, set, setPage, update } = useAuditListLocation();
  const q = value('q');
  const status = value('filter[status]') || 'ACTIVE';
  const filter = { status: status === 'ANY' ? '' : status, scopeType: value('filter[scopeType]') };
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [endTarget, setEndTarget] = useState(null);
  const list = useAssignments({ page, pageSize: 25, q, filters: filter });
  const end = useEndAssignment();
  const form = useRef(null);
  const endDialog = useRef(null);
  useAuditPageBounds(list, page, update);
  const waiting = list.isPlaceholderData || (list.isSuccess && page > list.data.meta.totalPages);
  const confirmed = list.isSuccess && !waiting ? list.data : null;
  const rows = confirmed?.data ?? [];

  return (
    <section className="iam-page assignments-page" aria-labelledby="page-title">
      <nav aria-label={t('assignments.breadcrumb')} className="breadcrumb">{t('assignments.administrationAssignments')}</nav>
      <PageHeader id="page-title" title={t('assignments.assignments')}
        actions={manage && <button type="button" className="btn btn-primary" onClick={() => { form.current?.scrollIntoView?.({ block: 'start' }); document.getElementById('assign-user')?.focus(); }}><Truncate text={t('assignments.assignARole')} /></button>}
        subtitle={t('assignments.aPersonCanHold')} />
      <p role="status" className="notice" data-testid="assign-notice">{notice}</p>
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('assignments.searchAssignments')}</span><input type="search" placeholder={t('assignments.searchPersonOrRole')} value={q} maxLength={100} onChange={e => set('q', e.target.value)} /></label>
        <AuditListFilters>
          <div className="toolbar">
            <label className="field field-inline"><span className="sr-only">{t('assignments.status')}</span>
              <select aria-label={t('assignments.status')} value={filter.status ?? ''} onChange={e => set('filter[status]', e.target.value || 'ANY')}><option value="">{t('assignments.statusAny')}</option><option value="ACTIVE">{t('assignments.inEffectOrWaiting')}</option><option value="ENDED">{t('assignments.ended')}</option></select>
            </label>
            <label className="field field-inline"><span className="sr-only">{t('assignments.scope')}</span>
              <select aria-label={t('assignments.scope')} value={filter.scopeType ?? ''} onChange={e => set('filter[scopeType]', e.target.value)}><option value="">{t('assignments.scopeAny')}</option>{SCOPES.map(([v, l]) => <option key={v} value={v}>{iamLabel(t, l)}</option>)}</select>
            </label>
          </div>
        </AuditListFilters>
      </div>
      <QueryState query={waiting ? { isPending: true } : list} what={t('query.assignments')} permission="iam.assignment.view" />
      {confirmed && rows.length === 0 && <EmptyState title={t('assignments.noAssignments')} message={manage ? t('assignments.useTheFormBelow') : t('assignments.nothingMatchesThoseFilters')} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={t('assignments.assignments')} tabIndex={0}>
            <table>
              <caption className="sr-only">{t('assignments.assignments')}</caption>
              <thead><tr><th>{t('assignments.person')}</th><th>{t('assignments.role')}</th><th>{t('assignments.heldFor')}</th><th>{t('assignments.from')}</th><th>{t('assignments.to')}</th><th>{t('assignments.status')}</th><th><span className="sr-only">{t('assignments.actions')}</span></th></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} data-testid={`assignment-${a.id}`}>
                    <td data-label={t('elevation.person')}>{a.displayName} <span className="muted">({a.username})</span></td>
                    <td data-label={t('elevation.role')}><code>{a.roleCode}</code> {a.roleName}</td>
                    <td data-label={t('accessReviews.heldFor')}>{a.scopeType === 'COMPANY' ? t('assignments.theWholeCompany') : a.scopeType === 'OWN' ? t('assignments.ownRecords') : `${scopeLabel(a.scopeType)}: ${a.scopeNames.join(', ')}`}</td>
                    <td data-label={t('loginHistory.from')}>{a.effectiveFrom ? formatDate(a.effectiveFrom) : t('assignments.approval')}</td>
                    <td data-label={t('loginHistory.to')}>{a.effectiveTo ? formatDate(a.effectiveTo) : t('assignments.noEnd')}</td>
                    <td data-label={t('elevation.status')}><span className={`chip ${a.status === 'ENDED' ? 'chip-never' : a.inForce ? 'chip-pass' : 'chip-not_applicable'}`}>{a.status === 'ENDED' ? t('assignments.ended') : a.inForce ? t('assignments.inForce') : t('assignments.notInForceYet')}</span></td>
                    <td data-label={t('elevation.actions')}>{manage && a.status === 'ACTIVE' && <button type="button" className="btn btn-small" aria-label={t('assignments.endForUser', { role: a.roleCode, user: a.username })} onClick={() => { setEndTarget(a); setError(null); endDialog.current?.showModal(); }}><Truncate text={t('assignments.end')} /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={confirmed.meta} page={page} setPage={setPage} noun={t('labels.assignments')} />
        </>
      )}

      {manage && <AssignmentForm key={value('userId')} userId={value('userId')} form={form} setNotice={setNotice} />}

      {manage && <FormDialog
        dialogRef={endDialog}
        title={endTarget ? t('detail.roleAction', { action: t('detail.end'), code: endTarget.roleCode, user: endTarget.username }) : t('assignments.endTheAssignment')}
        submitLabel={t('assignments.endTheAssignment')}
        error={error}
        busy={end.isPending}
        onSubmit={async (f) => {
          setError(null);
          try {
            await end.mutateAsync({ id: endTarget.id, reason: String(f.get('reason')) });
            endDialog.current?.close();
            setNotice(t('feedback.ended', { value: endTarget.roleCode, detail: endTarget.username }));
          } catch (err) { setError(errorInfo(err)); }
        }}
      >
        <p className="muted">{t('assignments.takesEffectOnTheir')}</p>
      </FormDialog>}
    </section>
  );
}

function AssignmentForm({ userId, form, setNotice }) {
  const t = useT('iam');
  const [error, setError] = useState(null);
  const [selectedUser, setSelectedUser] = useState(userId);
  const [scopeType, setScopeType] = useState('COMPANY');
  const [scopeIds, setScopeIds] = useState([]);
  const users = useUsers({ pageSize: 200, sort: 'displayName' });
  const roles = useRoles({ pageSize: 100, filters: { status: 'ACTIVE' } });
  const tree = useOrgTree();
  const request = useRequestAssignment();
  const firstPage = users.data?.data ?? [];
  const missing = userId && users.isSuccess && !firstPage.some(u => String(u.id) === userId);
  const linked = useUser(missing && /^\d+$/.test(userId) ? userId : null);
  const people = missing && linked.data ? [...firstPage, linked.data] : firstPage;
  return (
    <form
      ref={form}
      className="card"
      aria-labelledby="assign-title"
      onSubmit={async (e) => {
        e.preventDefault();
        const formEl = e.currentTarget; // React drops currentTarget once the handler awaits
        const f = new FormData(formEl);
        setError(null);
        setNotice('');
        try {
          const out = await request.mutateAsync({ userId: Number(f.get('userId')), roleId: Number(f.get('roleId')), scopeType, scopeIds, effectiveFrom: String(f.get('effectiveFrom') || '') || null, effectiveTo: String(f.get('effectiveTo') || '') || null, reason: String(f.get('reason')) });
          setNotice(t('feedback.raised', { id: out.id, title: out.title, extra: out.chain.map((c) => c.replace('|', ' or ')).join(' then ') }));
          formEl.reset();
          setSelectedUser(userId);
          setScopeType('COMPANY');
          setScopeIds([]);
        } catch (err) { setError(errorInfo(err)); }
      }}
    >
      <h2 id="assign-title"><Truncate lines={2} text={t('assignments.assignARole')} /></h2>
      <div className="form-grid">
        <Field label={t('assignments.person2')} name="userId" error={error}>
          <select id="assign-user" name="userId" required value={selectedUser} onChange={e => setSelectedUser(e.target.value)}>
            <option value="">{t('assignments.chooseAPerson')}</option>
            {people.filter((u) => !['SUSPENDED', 'DEACTIVATED'].includes(u.status)).map((u) => <option key={u.id} value={u.id}>{u.displayName} ({u.username})</option>)}
          </select>
        </Field>
        <Field label={t('assignments.role2')} name="roleId" error={error}>
          <select name="roleId" required defaultValue="">
            <option value="">{t('assignments.chooseARole')}</option>
            {(roles.data?.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.code} - {r.name}</option>)}
          </select>
        </Field>
        <Field label={t('assignments.heldFor2')} name="scopeType" error={error}>
          <select name="scopeType" value={scopeType} onChange={(e) => { setScopeType(e.target.value); setScopeIds([]); }}>{SCOPES.map(([v, l]) => <option key={v} value={v}>{iamLabel(t, l)}</option>)}</select>
        </Field>
        <ScopePicker type={scopeType} selected={scopeIds} onChange={setScopeIds} tree={tree.data} />
        {error?.fields?.scopeIds && <span className="field-error" role="alert">{error.fields.scopeIds}</span>}
        <Field label={t('assignments.from')} name="effectiveFrom" error={error} hint={t('labels.leaveEmptyToStartWhenApproved')}><input type="date" name="effectiveFrom" /></Field>
        <Field label={t('assignments.to')} name="effectiveTo" error={error} hint={t('labels.leaveEmptyForNoEnd')}><input type="date" name="effectiveTo" /></Field>
        <Field label={t('assignments.reasonRequiredMin5')} name="reason" error={error}><textarea name="reason" rows="2" required minLength={5} maxLength={500} /></Field>
      </div>
      {error?.form && <p className="field-error" role="alert">{error.form}{error.correlationId && <>{' '}{t('assignments.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
      <ActionBar><button type="reset" className="btn" onClick={() => { setSelectedUser(userId); setScopeType('COMPANY'); setScopeIds([]); setError(null); }}><Truncate text={t('assignments.clear')} /></button><button type="submit" className="btn btn-primary" disabled={request.isPending}><Truncate text={request.isPending ? t('assignments.sending') : t('assignments.raiseTheRequest')} /></button></ActionBar>
      <p className="muted small">{t('assignments.whoApprovesTheSystem')}{' '}<Link to="/admin/effective-access">{t('assignments.effectivePermissions')}</Link>{' '}{t('assignments.forWhatAPerson')}</p>
    </form>
  );
}
