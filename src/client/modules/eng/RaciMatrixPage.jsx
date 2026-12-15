import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useMemo, useState } from 'react';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useApplyTemplate, useGaps, useProposeRaci, useRaci, useRaciScopes } from '../../platform/accountability/api.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { todayIst } from '../../platform/forms/dates.js';
import { useT } from '../../platform/i18n/index.js';

// RACI Matrix (part 04.05, section 7.1): the processes of the company against the people and roles who are Responsible, Accountable, Consulted or Informed in one scope (the company,
// a department, a project or a site). Exactly one person is Accountable for a process in a scope; many may be Responsible. A change of a live project is approved by its project
// manager and then its project director; any other change takes effect at once. The gap check lists the processes nobody is accountable for.
const LETTERS = ['', 'R', 'A', 'C', 'I'];
const NAME = { R: 'engChoice.Responsible', A: 'raciMatrix.accountable', C: 'engChoice.Consulted', I: 'engChoice.Informed' };
const colKey = (c) => `${c.kind}:${c.ref}`;

function fromGrid(grid) {
  const cols = [];
  const cells = {};
  for (const p of grid.processes) for (const a of p.assignments) {
    const c = { kind: a.user ? 'user' : 'role', ref: a.user ?? a.role };
    if (!cols.some((x) => colKey(x) === colKey(c))) cols.push(c);
    cells[`${p.code}|${colKey(c)}`] = a.raci;
  }
  return { cols, cells };
}

function TemplateForm({ scope, templates, apply, onDone, onCancel }) {
  const tt = useT('eng');
  const [error, setError] = useState(null);
  const roles = [...new Set(templates.flatMap((t) => t.roles.filter((r) => r.raci === 'A').map((r) => r.role)))];
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const people = {};
    for (const r of roles) { const v = String(f.get(`p-${r}`) ?? '').trim(); if (v) people[r] = v; }
    for (const r of new Set(templates.flatMap((t) => t.roles.map((x) => x.role)))) { const v = String(f.get(`p-${r}`) ?? '').trim(); if (v) people[r] = v; }
    setError(null);
    apply.mutate({ scopeType: scope.type, scopeId: scope.id, reason: String(f.get('reason')), people }, { onSuccess: onDone, onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <form className="form-grid card" onSubmit={submit} aria-label={tt('raciMatrix.applyTheStandardTemplate')}>
      <h2><Truncate text={tt('raciMatrix.applyTheStandardProcesses')} lines={2} /></h2>
      <p className="muted">{tt('raciMatrix.everyStandardProcessGets')}</p>
      {roles.map((r) => <Field key={r} label={tt('engDetail.who', { a: r })} name={`people.${r}`} error={error}><input name={`p-${r}`} required minLength={2} maxLength={60} /></Field>)}
      <Field label={tt('raciMatrix.reason')} name="reason" error={error}><input name="reason" required minLength={5} maxLength={500} defaultValue="The standard set of processes for this scope" /></Field>
      {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
      <ActionBar><button type="submit" className="btn btn-primary" disabled={apply.isPending}><Truncate text={apply.isPending ? tt('workflowEditor.saving') : tt('raciMatrix.apply')} /></button><button type="button" className="btn" disabled={apply.isPending} onClick={onCancel}><Truncate text={tt('raciMatrix.cancel')} /></button></ActionBar>
    </form>
  );
}

function Gaps({ projectId }) {
  const t = useT('eng');
  const q = useGaps({ projectId: projectId || '' });
  if (q.isPending) return <Skeleton label={t('raciMatrix.checkingForGaps')} rows={2} />;
  if (q.isError) return <ErrorState title={t('raciMatrix.theGapCheckCould')} error={q.error} onRetry={() => q.refetch()} />;
  const g = q.data;
  return (
    <section className="card" aria-labelledby="gap-title" data-testid="raci-gaps">
      <h2 id="gap-title"><Truncate text={t('raciMatrix.gapCheck')} lines={2} /></h2>
      <p data-testid="gap-summary"><strong>{g.summary.gaps}</strong>{' '}{t('raciMatrix.processEsWithNobody')}{' '}<strong>{g.summary.multiple}</strong>{' '}{t('raciMatrix.withMoreThanOne', { projects: g.summary.projects ?? '' })}</p>
      {g.rows.length === 0 ? <p className="muted">{t('raciMatrix.everyProcessHasExactly')}</p> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('raciMatrix.processesWithoutAnAccountable')}>
          <table className="grid"><thead><tr><th>{t('raciMatrix.project')}</th><th>{t('raciMatrix.process')}</th><th>{t('raciMatrix.problem')}</th></tr></thead>
            <tbody>{g.rows.slice(0, 100).map((r) => <tr key={`${r.projectId}-${r.processCode}`}><td data-label={t('raciMatrix.project')}>{r.project}</td><th scope="row" data-label={t('raciMatrix.process')}><Truncate text={r.process} /></th><td data-label={t('raciMatrix.problem')}>{r.status === 'GAP' ? t('raciMatrix.nobodyIsAccountable') : t('raciMatrix.moreThanOneAccountable')}</td></tr>)}</tbody></table>
        </div>
      )}
    </section>
  );
}

export default function RaciMatrixPage() {
  const t = useT('eng');
  usePageTitle(t('raciMatrix.raciMatrix'));
  const scopes = useRaciScopes();
  const [scope, setScope] = useState({ scopeType: 'PROJECT', scopeId: '' });
  const want = scope.scopeType === 'COMPANY' || scope.scopeId ? { scopeType: scope.scopeType, scopeId: scope.scopeType === 'COMPANY' ? 0 : Number(scope.scopeId) } : null;
  if (scopes.error?.status === 403) return <NoPermission what={t('engWhat.theRaciMatrix')} permission="acc.raci.view" />;
  const options = scopes.data;
  const choices = options ? { PROJECT: options.projects.map((p) => [p.id, `${p.code} ${p.name}`]), SITE: options.sites.map((s) => [s.id, `${s.code} ${s.name}`]), DEPARTMENT: options.departments.map((d) => [d.id, d.name]) }[scope.scopeType] ?? [] : [];
  return (
    <section className="eng-workspace" aria-labelledby="rc-title" data-testid="raci-matrix">
      <PageHeader id="rc-title" title={t('raciMatrix.raciMatrix')} subtitle={t('raciMatrix.whoIsResponsibleAccountable')} />
      <form className="srch-form" role="search" aria-label={t('raciMatrix.chooseTheScope')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('raciMatrix.scope')}</span><select value={scope.scopeType} onChange={(e) => setScope({ scopeType: e.target.value, scopeId: '' })}><option value="PROJECT">{t('raciMatrix.project')}</option><option value="SITE">{t('raciMatrix.site')}</option><option value="DEPARTMENT">{t('raciMatrix.department')}</option><option value="COMPANY">{t('raciMatrix.theWholeCompany')}</option></select></label>
        {scope.scopeType !== 'COMPANY' && <label className="field"><span>{t('raciMatrix.which')}</span><select value={scope.scopeId} onChange={(e) => setScope({ ...scope, scopeId: e.target.value })}><option value="">{t('raciMatrix.choose')}</option>{choices.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>}
      </form>
      {scopes.isPending && <Skeleton label={t('raciMatrix.loadingTheScopes')} rows={2} />}
      {scopes.isError && <ErrorState error={scopes.error} onRetry={() => scopes.refetch()} />}
      {!want && options && <EmptyState title={t('raciMatrix.chooseAScope')} message={choices.length || scope.scopeType === 'COMPANY' ? t('raciMatrix.pickTheProjectSite') : t('raciMatrix.thereIsNothingOf')} />}
      {want && <ScopeEditor key={`${want.scopeType}:${want.scopeId}`} want={want} />}
      <Gaps projectId={scope.scopeType === 'PROJECT' ? scope.scopeId : ''} />
      <p className="muted small"><Link to="/accountability"><Truncate text={t('raciMatrix.myAccountability')} /></Link>{' '}{t('raciMatrix.showsWhatYouAnswer')}{' '}<Link to="/reports/accountability"><Truncate text={t('raciMatrix.theAccountabilityReport')} /></Link>{' '}{t('raciMatrix.showsHowEachPerson')}</p>
    </section>
  );
}

function ScopeEditor({ want }) {
  const t = useT('eng');
  const nameLabels = useEngLabels(NAME);
  const [addedCols, setAddedCols] = useState([]);
  const [edits, setEdits] = useState({});
  const [reason, setReason] = useState('');
  const [from, setFrom] = useState('');
  const [newCol, setNewCol] = useState({ kind: 'user', ref: '' });
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [template, setTemplate] = useState(false);
  const propose = useProposeRaci();
  const apply = useApplyTemplate();
  const grid = useRaci(want);
  const base = useMemo(() => (grid.data ? fromGrid(grid.data) : null), [grid.data]);
  const savedCols = base?.cols ?? [];
  const cols = [...savedCols, ...addedCols.filter(c => !savedCols.some(saved => colKey(saved) === colKey(c)))];
  const cells = { ...base?.cells, ...edits };
  const g = grid.data;
  const processes = g?.processes ?? [];
  const changed = processes.filter((p) => {
    const was = new Set(base?.cells ? Object.entries(base.cells).filter(([k]) => k.startsWith(`${p.code}|`)).map(([k, v]) => `${k}=${v}`) : []);
    const now = new Set(Object.entries(cells).filter(([k, v]) => k.startsWith(`${p.code}|`) && v).map(([k, v]) => `${k}=${v}`));
    return was.size !== now.size || [...now].some((x) => !was.has(x));
  });
  const set = (process, col, letter) => setEdits(current => ({ ...current, [`${process}|${colKey(col)}`]: letter }));
  const discard = () => {
    setEdits({});
    setAddedCols([]);
    setReason('');
    setFrom('');
    setError(null);
  };
  const addCol = (e) => {
    e.preventDefault();
    const ref = newCol.ref.trim();
    if (ref.length < 2 || cols.some((c) => colKey(c) === `${newCol.kind}:${ref}`)) return;
    setAddedCols(current => [...current, { kind: newCol.kind, ref }]);
    setNewCol({ ...newCol, ref: '' });
  };
  const save = () => {
    setError(null);
    const body = {
      scopeType: want.scopeType, scopeId: want.scopeId, reason, ...(from ? { effectiveFrom: from } : {}),
      processes: changed.map((p) => ({ processCode: p.code, assignments: cols.filter((c) => cells[`${p.code}|${colKey(c)}`]).map((c) => ({ ...(c.kind === 'user' ? { user: c.ref } : { role: c.ref }), raci: cells[`${p.code}|${colKey(c)}`] })) })),
    };
    propose.mutate(body, {
      onSuccess: (r) => { setNotice(r.applied ? t('engMessage.saved', { value: r.processes.length }) : t('engMessage.requestProject', { value: r.processes.length })); discard(); },
      onError: (er) => setError(errorInfo(er)),
    });
  };
  return (
    <>
      {notice && <p role="status" className="notice" data-testid="raci-notice">{notice}</p>}
      {grid.isPending && <Skeleton label={t('raciMatrix.loadingTheMatrix')} rows={5} />}
      {grid.isError && <ErrorState title={t('raciMatrix.theMatrixCouldNot')} error={grid.error} onRetry={() => grid.refetch()} />}
      {g && (
        <>
          <p data-testid="raci-scope"><strong>{g.scope.label}</strong>{g.scope.live ? " " + t('raciMatrix.aLiveProjectChanges') : ''}</p>
          {g.pending && <p role="status" className="notice" data-testid="raci-pending">{t('raciMatrix.aChangeByFor', { by: g.pending.by ?? '', processesCount: g.pending.processes.length ?? '' })}{g.pending.instanceId ? <> — <Link to={`/workflow/instance?id=${g.pending.instanceId}`}><Truncate text={t('raciMatrix.followIt')} /></Link></> : ''}{t('raciMatrix.nothingElseCanBe')}</p>}
          <div className="srch-tools">{g.canMaintain && !g.pending && <button type="button" className="btn" onClick={() => setTemplate(true)}><Truncate text={t('raciMatrix.applyTheStandardProcesses')} /></button>}</div>
          {template && g.canMaintain && (!g.pending || apply.isPending) && <TemplateForm apply={apply} scope={g.scope} templates={g.templates} onCancel={() => setTemplate(false)} onDone={(r) => { discard(); setTemplate(false); setNotice(r.applied ? t('engMessage.applied', { value: r.processes.length }) : t('engMessage.request', { value: r.processes.length })); }} />}
          {g.canMaintain && !g.pending && (
            <form className="wf-inline" aria-label={t('raciMatrix.addAPersonOr')} onSubmit={addCol}>
              <label className="field"><span>{t('raciMatrix.addAColumnFor')}</span><select value={newCol.kind} onChange={(e) => setNewCol({ ...newCol, kind: e.target.value })}><option value="user">{t('raciMatrix.aPerson')}</option><option value="role">{t('raciMatrix.aRole')}</option></select></label>
              <label className="field"><span>{newCol.kind === 'user' ? t('raciMatrix.userName') : t('raciMatrix.roleCodeSuchAs')}</span><input value={newCol.ref} maxLength={60} onChange={(e) => setNewCol({ ...newCol, ref: newCol.kind === 'role' ? e.target.value.toUpperCase() : e.target.value })} /></label>
              <button type="submit" className="btn btn-small" disabled={newCol.ref.trim().length < 2}><Truncate text={t('raciMatrix.addColumn')} /></button>
            </form>
          )}
          {cols.length === 0 ? <EmptyState title={t('raciMatrix.nobodyIsAssignedYet')} message={t('engMessage.applyTheStandardProcessesOrAdd')} /> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('raciMatrix.raciGrid')}>
              <table className="grid" data-testid="raci-grid">
                <thead><tr><th>{t('raciMatrix.process')}</th>{cols.map((c) => <th key={colKey(c)} scope="col">{c.ref}<br /><span className="muted small">{c.kind === 'role' ? t('raciMatrix.role') : t('raciMatrix.person')}</span></th>)}<th>{t('raciMatrix.accountable')}</th></tr></thead>
                <tbody>{processes.map((p) => {
                  const a = cols.filter((c) => cells[`${p.code}|${colKey(c)}`] === 'A');
                  return (
                    <tr key={p.code} data-testid={`raci-row-${p.code}`}>
                      <th scope="row" data-label={t('raciMatrix.process')}><Truncate text={p.name} />{changed.some((x) => x.code === p.code) && <span className="small">{' '}{t('raciMatrix.changed')}</span>}</th>
                      {cols.map((c) => (
                        <td key={colKey(c)} data-label={c.ref}>
                          <select aria-label={`${p.name}: ${c.ref}`} value={cells[`${p.code}|${colKey(c)}`] ?? ''} disabled={!g.canMaintain || Boolean(g.pending) || propose.isPending || apply.isPending} onChange={(e) => set(p.code, c, e.target.value)}>
                            {LETTERS.map((l) => <option key={l || 'none'} value={l} disabled={l === 'A' && c.kind === 'role'}>{l ? `${l} ${nameLabels[l]}` : '-'}</option>)}
                          </select>
                        </td>
                      ))}
                      <td data-label={t('raciMatrix.accountable')}>{a.length === 1 ? a[0].ref : a.length > 1 ? <strong role="alert">{t('raciMatrix.moreThanOne')}</strong> : p.inherited ? <span className="muted">{t('raciMatrix.from', { user: p.inherited.user ?? '' })}{' '}{p.inherited.scope.type.toLowerCase()})</span> : <strong>{t('raciMatrix.nobody')}</strong>}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}
          {g.canMaintain && !g.pending && changed.length > 0 && (
            <form className="form-grid card" aria-label={t('raciMatrix.saveTheChanges')} onSubmit={(e) => { e.preventDefault(); save(); }}>
              <p data-testid="raci-changed"><strong>{changed.length}</strong>{' '}{t('raciMatrix.processEsChanged')}</p>
              <Field label={t('raciMatrix.takesEffectFromToday')} name="effectiveFrom" error={error}><input type="date" value={from} min={todayIst()} onChange={(e) => setFrom(e.target.value)} /></Field>
              <Field label={t('raciMatrix.reason')} name="reason" error={error}><input value={reason} required minLength={5} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
              {error && <div role="alert" className="error" data-testid="raci-error"><p>{error.form}</p>{Object.entries(error.fields ?? {}).map(([k, m]) => <p key={k} className="small">{m}</p>)}{error.correlationId && <p className="small">{t('raciMatrix.correlationId')}{' '}<code>{error.correlationId}</code></p>}</div>}
              <ActionBar><button type="submit" className="btn btn-primary" disabled={propose.isPending || reason.trim().length < 5}><Truncate text={propose.isPending ? t('workflowEditor.saving') : g.scope.live ? t('raciMatrix.sendForApproval') : t('raciMatrix.save')} /></button><button type="button" className="btn" onClick={discard} disabled={propose.isPending}><Truncate text={t('raciMatrix.discardTheChanges')} /></button></ActionBar>
            </form>
          )}
        </>
      )}
    </>
  );
}
