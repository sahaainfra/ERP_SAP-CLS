import CollectionTable from '../core/components/CollectionTable.jsx';
import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import SectionNav from '../core/components/SectionNav.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary, todayIst, useUnsavedGuard } from '../../platform/forms/index.js';
import { formatDateTime } from '../../platform/format.js';
import { fetchLookup } from '../../platform/forms/LookupField.jsx';
import { fetchFileUrl } from '../core/api/index.js';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { CATEGORIES, STATUS, keyMaker, pol } from './api.js';
import { Diff } from './PolicyRegisterPage.jsx';
import RichText from './RichText.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './PolicyEditorPage.css';

const dataRowsFields = [
  { key: 'clauseRef', label: 'policyEditor.clause' },
  { key: 'requirementText', label: 'policyEditor.requirement' },
  { key: 'artifactLabel', label: 'policyEditor.becomes' },
  { key: 'status', label: 'policyEditor.state', type: 'status' },
];


// Policy Editor with version compare (part 05.05, section 7.2): title, category, department, the text (rich), attachments, what changed, effective and review dates, who it applies to (with a live count of the people),
// the knowledge check (questions and pass mark), the requirements tagged for controls, and the comparison with another version. Save as a draft (it is also saved every half minute while it changes), or send for approval.
// A version in approval or in force is shown read-only: a revision is a new version.
const ROLES = ['PD', 'PM', 'SE', 'SUP', 'HRMGR', 'CFO', 'ACCMGR', 'PROCMGR', 'COMMGR', 'QCMGR', 'HSEE', 'EMP'];
const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const idFromUrl = () => Number(new URLSearchParams(window.location.search).get('id')) || null;
const TABS = ['content', 'requirements', 'compare'];
const tabFromUrl = () => { const v = new URLSearchParams(window.location.search).get('tab'); return TABS.includes(v) ? v : 'content'; };
const useList = (lookup) => { const [rows, setRows] = useState([]); useEffect(() => { fetchLookup(lookup, { pageSize: 100 }).then((r) => setRows(r.data ?? [])).catch(() => setRows([])); }, [lookup]); return rows; };
const label = (r) => r.label ?? r.name ?? r.code ?? String(r.id);
const blank = { title: '', category: 'HR', departmentId: '', body: '', changeSummary: '', effectiveFrom: '', reviewDue: '', ackDueDays: 14, passMark: 100, quiz: [], applicability: { all: false, departments: [], roles: [], sites: '', projects: [] } };
const toForm = (p) => { const w = p.working; return { title: p.title, category: p.category, departmentId: p.departmentId ?? '', body: w.bodyHtml, changeSummary: w.changeSummary ?? '', effectiveFrom: w.effectiveFrom ?? '', reviewDue: w.reviewDue ?? '', ackDueDays: w.ackDueDays, passMark: w.passMark, quiz: w.quiz ?? [], applicability: { all: Boolean(w.applicability.all), departments: w.applicability.departments ?? [], roles: w.applicability.roles ?? [], sites: (w.applicability.sites ?? []).join(', '), projects: w.applicability.projects ?? [] } }; };
const toBody = (f) => ({ title: f.title, category: f.category, ...(f.departmentId ? { departmentId: Number(f.departmentId) } : {}), body: f.body, changeSummary: f.changeSummary, quiz: f.quiz.map((q) => ({ q: q.q, options: q.options.filter((o) => o.trim()), correct: q.options.slice(0, q.correct).filter((o) => o.trim()).length })), passMark: Number(f.passMark), ackDueDays: Number(f.ackDueDays),
  applicability: { all: f.applicability.all, departments: f.applicability.departments, roles: f.applicability.roles, sites: String(f.applicability.sites).split(/[\s,]+/).map(Number).filter(Boolean), projects: f.applicability.projects }, effectiveFrom: f.effectiveFrom || null, reviewDue: f.reviewDue || null });

const TEMPLATES = {
  CONTROL_POINT: { code: 'CP-PROC-90', module: 'proc', stage: 'APPROVE', description: '', enforcement: 'EXCEPTION', field: 'amount', op: 'gt', value: '500000', ownerRole: 'PROCMGR' },
  APPROVAL_RULE: { docType: 'PO', name: '', field: 'amount', op: 'gt', value: '1000000', roles: 'PROCMGR, DIR' },
  ALERT_RULE: { code: 'pol.', name: '', eventType: '', notifyRole: 'PROCMGR', message: '', severity: 'WARNING' },
};
const configOf = (type, c) => {
  const num = (v) => (v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v);
  if (type === 'CONTROL_POINT') return { code: c.code, module: c.module, stage: c.stage, description: c.description, enforcement: c.enforcement, rule: { field: c.field, op: c.op, value: num(c.value) }, ownerRole: c.ownerRole };
  if (type === 'APPROVAL_RULE') return { docType: c.docType, name: c.name, conditions: c.field ? [{ field: c.field, op: c.op, value: num(c.value) }] : [], steps: c.roles.split(/[\s,]+/).filter(Boolean).map((role) => ({ role })) };
  return { code: c.code, name: c.name, triggerType: 'EVENT', eventType: c.eventType, condition: { all: [] }, actions: [{ type: 'notify', to: [`role:${c.notifyRole}`] }], messageTemplate: c.message, severity: c.severity };
};

function Requirements({ policy, version, canTag }) {
  const t = useT('pol');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pol', 'requirements', version.id], queryFn: () => pol.requirements(version.id), retry: false });
  const [f, setF] = useState({ clauseRef: '', requirementText: '', type: 'CONTROL_POINT', config: TEMPLATES.CONTROL_POINT });
  const [error, setError] = useState(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['pol'] });
  const set = (p) => setF((cur) => ({ ...cur, ...p }));
  const setC = (p) => setF({ ...f, config: { ...f.config, ...p } });
  const [busy, setBusy] = useState('');
  const keyOf = useRef(keyMaker()).current;
  // one action at a time; a lost answer pressed again sends the same key, so the server does it once
  const run = async (name, fn) => { if (busy) return; setError(null); setBusy(name); try { await fn(); refresh(); } catch (er) { setError(er?.status ? errorInfo(er) : { form: t('policyEditor.notSent') }); } finally { setBusy(''); } };
  const add = (e) => { e.preventDefault(); const body = { versionId: version.id, clauseRef: f.clauseRef, requirementText: f.requirementText, artifactType: f.type, config: configOf(f.type, f.config) }; run('add', async () => { await pol.addRequirement(body, keyOf(JSON.stringify(body))); setF((cur) => ({ ...cur, clauseRef: '', requirementText: '' })); }); };
  const convert = (r) => run(`convert-${r.id}`, () => pol.convert(r.id, keyOf(`convert-${r.id}`)));
  const remove = (r) => run(`remove-${r.id}`, () => pol.removeRequirement(r.id));
  const approved = ['PUBLISHED', 'ACTIVE'].includes(version.status);
  return (
    <section aria-labelledby="rq-title" data-testid="requirements"><h2 id="rq-title">{t('policyEditor.requirementsForControls')}</h2>
      <p className="muted small">{t('policyEditor.tagAClauseAs')}{' '}<strong>{t('policyEditor.makeADraft')}</strong>{' '}{t('policyEditor.createsItAsA')}</p>
      {error?.form && <div className="field-error" role="alert" data-testid="rq-error"><p>{error.form}</p>{Object.keys(error.fields ?? {}).length > 0 && <ul>{Object.entries(error.fields).map(([k, m]) => <li key={k}>{k}: {m}</li>)}</ul>}</div>}
      {(q.data?.rows ?? []).length > 0 && (
        <CollectionTable t={t} title={t('policyEditor.taggedRequirements')} rows={q.data.rows}
          fields={dataRowsFields} actions={t('policyEditor.actions')} className="grid">
          {(r) => <tr key={r.id} data-testid="rq-row"><th scope="row" data-label={t('policyEditor.clause')}>{r.clauseRef}</th><td data-label={t('policyEditor.requirement')}><Truncate text={r.requirementText} lines={2} /></td><td data-label={t('policyEditor.becomes')}>{t('policyEditor.part', { artifactLabel: r.artifactLabel ?? '' })}{' '}{r.engine?.part})</td>
              <td data-label={t('policyEditor.state')}>{r.status === 'DRAFTED' ? <><StatusBadge status={r.artifact?.state === 'ACTIVE' ? 'COMPLETED' : 'IN_REVIEW'} label={r.artifact?.stateLabel ?? t('policyEditor.draft')} /> <a href={r.artifact?.route ?? '#'} onClick={(e) => { e.preventDefault(); if (r.artifact?.route) navigateTo(r.artifact.route); }} data-testid="rq-open">{r.artifact?.label}</a></> : r.status === 'DISMISSED' ? t('policyEditor.dismissed') : t('policyEditor.tagged')}</td>
              <td>{r.status === 'TAGGED' && canTag && <><button type="button" className="btn btn-small btn-primary" disabled={!approved} title={approved ? '' : t('policyEditor.availableAfterThePolicy')} onClick={() => convert(r)} aria-busy={busy === `convert-${r.id}`} data-testid="rq-convert">{busy === `convert-${r.id}` ? t('policyEditor.making') : t('policyEditor.makeADraft')}</button> <button type="button" className="btn btn-small" disabled={Boolean(busy)} aria-busy={busy === `remove-${r.id}`} aria-label={t('policyEditor.removeClause', { clause: r.clauseRef })} onClick={() => remove(r)} data-testid="rq-remove"><Truncate text={t('policyEditor.remove')} /></button></>}</td></tr>}
        </CollectionTable>
      )}
      {canTag && (
        <form className="card form-grid" onSubmit={add} noValidate aria-label={t('policyEditor.tagARequirement')} data-testid="rq-form">
          <Field label={t('policyEditor.clause2')} name="clauseRef" error={error}><input value={f.clauseRef} maxLength={40} onChange={(e) => set({ clauseRef: e.target.value })} data-testid="rq-clause" /></Field>
          <Field label={t('policyEditor.requirement2')} name="requirementText" error={error}><textarea rows="2" value={f.requirementText} maxLength={1000} onChange={(e) => set({ requirementText: e.target.value })} data-testid="rq-text" /></Field>
          <Field label={t('policyEditor.turnItInto')} name="type" error={error}><select value={f.type} onChange={(e) => set({ type: e.target.value, config: TEMPLATES[e.target.value] })} data-testid="rq-type"><option value="CONTROL_POINT">{t('policyEditor.aControlPoint04')}</option><option value="APPROVAL_RULE">{t('policyEditor.anApprovalRule04')}</option><option value="ALERT_RULE">{t('policyEditor.anAlertRule04')}</option></select></Field>
          {f.type === 'CONTROL_POINT' && <>
            <Field label={t('policyEditor.codeCpModuleNn')} name="code" error={error}><input value={f.config.code} onChange={(e) => setC({ code: e.target.value.toUpperCase() })} data-testid="rq-code" /></Field>
            <Field label={t('policyEditor.moduleLowerCase')} name="module" error={error}><input value={f.config.module} onChange={(e) => setC({ module: e.target.value })} /></Field>
            <Field label={t('policyEditor.whatItChecksDescription')} name="description" error={error}><input value={f.config.description} maxLength={300} onChange={(e) => setC({ description: e.target.value })} data-testid="rq-description" /></Field>
            <Field label={t('policyEditor.stage')} name="stage" error={error}><select value={f.config.stage} onChange={(e) => setC({ stage: e.target.value })}>{['PLAN', 'VERIFY', 'APPROVE', 'EXECUTE', 'RECORD', 'MONITOR', 'RECONCILE', 'CLOSE'].map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label={t('policyEditor.enforcement')} name="enforcement" error={error}><select value={f.config.enforcement} onChange={(e) => setC({ enforcement: e.target.value })}>{['BLOCK', 'EXCEPTION', 'WARN', 'MONITOR'].map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label={t('policyEditor.itFailsWhenField')} name="field" error={error}><input value={f.config.field} onChange={(e) => setC({ field: e.target.value })} /></Field>
            <Field label={t('policyEditor.is')} name="op" error={error}><select value={f.config.op} onChange={(e) => setC({ op: e.target.value })}>{['gt', 'gte', 'lt', 'lte', 'eq', 'ne'].map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label={t('policyEditor.theValue')} name="value" error={error}><input value={f.config.value} onChange={(e) => setC({ value: e.target.value })} /></Field>
            <Field label={t('policyEditor.ownerRole')} name="ownerRole" error={error}><input value={f.config.ownerRole} onChange={(e) => setC({ ownerRole: e.target.value.toUpperCase() })} /></Field>
          </>}
          {f.type === 'APPROVAL_RULE' && <>
            <Field label={t('policyEditor.documentTypeForExample')} name="docType" error={error}><input value={f.config.docType} onChange={(e) => setC({ docType: e.target.value.toUpperCase() })} data-testid="rq-doctype" /></Field>
            <Field label={t('policyEditor.nameOfTheRule')} name="name" error={error}><input value={f.config.name} onChange={(e) => setC({ name: e.target.value })} data-testid="rq-name" /></Field>
            <Field label={t('policyEditor.whenField')} name="field" error={error}><input value={f.config.field} onChange={(e) => setC({ field: e.target.value })} /></Field>
            <Field label={t('policyEditor.is')} name="op" error={error}><select value={f.config.op} onChange={(e) => setC({ op: e.target.value })}>{['gt', 'gte', 'lt', 'lte', 'eq', 'ne'].map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label={t('policyEditor.theValue')} name="value" error={error}><input value={f.config.value} onChange={(e) => setC({ value: e.target.value })} /></Field>
            <Field label={t('policyEditor.approversInOrderRole')} name="roles" error={error}><input value={f.config.roles} onChange={(e) => setC({ roles: e.target.value })} data-testid="rq-roles" /></Field>
          </>}
          {f.type === 'ALERT_RULE' && <>
            <Field label={t('policyEditor.codeForExamplePol')} name="code" error={error}><input value={f.config.code} onChange={(e) => setC({ code: e.target.value })} /></Field>
            <Field label={t('policyEditor.name')} name="name" error={error}><input value={f.config.name} onChange={(e) => setC({ name: e.target.value })} /></Field>
            <Field label={t('policyEditor.whenThisEventHappens')} name="eventType" error={error}><input value={f.config.eventType} onChange={(e) => setC({ eventType: e.target.value })} /></Field>
            <Field label={t('policyEditor.tellTheRole')} name="notifyRole" error={error}><input value={f.config.notifyRole} onChange={(e) => setC({ notifyRole: e.target.value.toUpperCase() })} /></Field>
            <Field label={t('policyEditor.message')} name="messageTemplate" error={error}><input value={f.config.message} onChange={(e) => setC({ message: e.target.value })} /></Field>
          </>}
          <ActionBar><button type="submit" className="btn btn-primary" disabled={Boolean(busy) || !f.clauseRef.trim() || f.requirementText.trim().length < 5} aria-busy={busy === 'add'} data-testid="rq-add">{busy === 'add' ? t('policyEditor.tagging') : t('policyEditor.tagTheRequirement')}</button></ActionBar>
        </form>
      )}
      <p className="muted small">{t('policyEditor.policyVersion', { policyNo: policy.policyNo ?? '', version: version.version ?? '' })}.</p>
    </section>
  );
}

const textOf = (html) => String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const sitesOf = (v) => String(v).split(/[\s,]+/).filter(Boolean);
/** What the page can see is wrong before saving (and, with submit, before sending for approval): field -> message, in the order of the form. The server checks the same again. */
export function check(f, t, { submit = false, version = 1, today = todayIst() } = {}) {
  const e = {};
  if (f.title.trim().length < 3) e.title = t('policyEditor.errTitle');
  if (submit && textOf(f.body).length < 20) e.body = t('policyEditor.errBody');
  if (submit && version > 1 && !f.changeSummary.trim()) e.changeSummary = t('policyEditor.errChange');
  if (submit && !f.effectiveFrom) e.effectiveFrom = t('policyEditor.errEffective');
  else if (submit && f.effectiveFrom < today) e.effectiveFrom = t('policyEditor.errEffectivePast');
  if (submit && !f.reviewDue) e.reviewDue = t('policyEditor.errReview');
  else if (f.reviewDue && f.effectiveFrom && f.reviewDue <= f.effectiveFrom) e.reviewDue = t('policyEditor.errReviewAfter');
  const days = Number(f.ackDueDays);
  if (!Number.isInteger(days) || days < 1 || days > 365) e.ackDueDays = t('policyEditor.errDays');
  const a = f.applicability;
  if (sitesOf(a.sites).some((x) => !/^[1-9]\d*$/.test(x))) e['applicability.sites'] = t('policyEditor.errSites');
  else if (submit && !(a.all || a.departments.length || a.roles.length || a.projects.length || sitesOf(a.sites).length)) e.applicability = t('policyEditor.errWho');
  if (f.quiz.length) {
    const mark = Number(f.passMark);
    if (!Number.isInteger(mark) || mark < 1 || mark > 100) e.passMark = t('policyEditor.errPassMark');
  }
  f.quiz.forEach((q, i) => {
    if (q.q.trim().length < 3) e[`quiz.${i}`] = t('policyEditor.errQuestion', { n: i + 1 });
    else if (q.options.filter((o) => o.trim()).length < 2) e[`quiz.${i}`] = t('policyEditor.errOptions', { n: i + 1 });
    else if (!q.options[q.correct]?.trim()) e[`quiz.${i}`] = t('policyEditor.errCorrect', { n: i + 1 });
  });
  return e;
}
// the server names a part of a question (quiz.0.options.1); the summary links the question
const fieldOf = (k) => (/^quiz\.\d+/.test(k) ? k.match(/^quiz\.\d+/)[0] : /^applicability\.(?!sites)/.test(k) ? 'applicability' : k);
const fieldsOf = (fields) => { const out = {}; for (const [k, v] of Object.entries(fields ?? {})) if (!out[fieldOf(k)]) out[fieldOf(k)] = v; return out; };

export default function PolicyEditorPage({ session }) {
  const tt = useT('pol');
  usePageTitle(tt('policyEditor.policyEditor'));
  const qc = useQueryClient();
  const [id, setId] = useState(idFromUrl);
  const [tab, setTab] = useState(tabFromUrl);
  const q = useQuery({ queryKey: ['pol', 'policy', id], queryFn: () => pol.get(id), enabled: Boolean(id), retry: false });
  const [f, setF] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [conflict, setConflict] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [autoFailed, setAutoFailed] = useState(false);
  const [done, setDone] = useState(null);
  const [bodyKey, setBodyKey] = useState(0);
  const rowVersion = useRef(0);
  const keyOf = useRef(keyMaker()).current;
  const noticeRef = useRef(null);
  const confirmRef = useRef(null);
  const departments = useList('iam/departments');
  const projects = useList('iam/projects');
  const [cmp, setCmp] = useState({ from: '', to: '' });
  const diff = useQuery({ queryKey: ['pol', 'compare', id, cmp.from, cmp.to], queryFn: () => pol.compare(id, cmp.from, cmp.to), enabled: Boolean(id && cmp.from && cmp.to && cmp.from !== cmp.to), retry: false });
  // the server's draft fills the form unless the person has changes of their own (those are kept, also after a refused save)
  useEffect(() => { if (!id) { setF((cur) => cur ?? blank); return; } if (q.data) { if (!f || !dirty) { if (q.data.working) { setF(toForm(q.data)); rowVersion.current = q.data.working.rowVersion; } else setF(null); } } }, [id, q.data]);
  useUnsavedGuard(dirty && !done);
  useEffect(() => { if (done) navigateTo(done, { force: true }); }, [done]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  useEffect(() => { if (confirming) confirmRef.current?.focus(); }, [confirming]);
  // the tab is in the address, so a link or a reload opens the same part
  useEffect(() => { const s = new URLSearchParams(window.location.search); if (tab === 'content') s.delete('tab'); else s.set('tab', tab); const next = `${window.location.pathname}${s.toString() ? `?${s}` : ''}`; if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', next); }, [tab, id]);
  const working = q.data?.working;
  const editable = !id ? true : Boolean(working && working.status === 'DRAFT' && q.data?.can.edit);
  const set = (p) => { setF((cur) => ({ ...cur, ...p })); setDirty(true); setConfirming(false); };
  const setA = (p) => { setF((cur) => ({ ...cur, applicability: { ...cur.applicability, ...p } })); setDirty(true); setConfirming(false); };
  const aud = f ? { all: f.applicability.all, departments: f.applicability.departments, roles: f.applicability.roles, sites: sitesOf(f.applicability.sites).map(Number).filter((n) => Number.isInteger(n) && n > 0), projects: f.applicability.projects } : null;
  const has = aud && (aud.all || aud.departments.length || aud.roles.length || aud.sites.length || aud.projects.length);
  useEffect(() => { if (!has) { setPreview(null); return undefined; } let live = true; const t = setTimeout(() => pol.preview(aud).then((r) => live && setPreview(r)).catch(() => live && setPreview(null)), 300); return () => { live = false; clearTimeout(t); }; }, [JSON.stringify(aud)]);
  const refused = (e) => {
    if (!e?.status) return { form: tt('policyEditor.notSent'), fields: {} };
    const info = errorInfo(e);
    return { ...info, fields: fieldsOf(info.fields) };
  };
  const save = async ({ quiet = false } = {}) => {
    if (!quiet) { setError(null); setNotice(''); }
    const wrong = check(f, tt, { version: working?.version ?? 1 });
    if (Object.keys(wrong).length) { if (!quiet) setError({ form: tt('policyEditor.correctTheFields'), fields: wrong }); return null; }
    try {
      let out;
      const body = toBody(f);
      if (!id) { out = await pol.create(body, keyOf(JSON.stringify(body))); setId(out.id); window.history.replaceState(null, '', `/collab/policies/edit?id=${out.id}`); }
      else out = await pol.update(working.id, { ...body, version: rowVersion.current }, keyOf(`${working.id}-${rowVersion.current}-${JSON.stringify(body)}`));
      rowVersion.current = out.working.rowVersion; setDirty(false); setAutoFailed(false); qc.setQueryData(['pol', 'policy', out.id], out);
      setSavedAt(formatDateTime(new Date().toISOString()));
      if (!quiet) setNotice(tt('policyEditor.savedNotice'));
      return out;
    } catch (e) {
      // someone else saved this draft: what was typed stays; the person chooses to load the other one
      if (e?.status === 409) { setConflict(true); setError({ form: e.message, fields: {}, correlationId: e.correlationId }); return null; }
      if (quiet) setAutoFailed(true); else setError(refused(e));
      return null;
    }
  };
  // the draft is saved every half minute while it changes (not while it conflicts with another save)
  useEffect(() => { if (!id || !dirty || !editable || conflict) return undefined; const t = setTimeout(() => save({ quiet: true }), 30_000); return () => clearTimeout(t); }, [dirty, f, id, editable, conflict]);
  const reload = async () => {
    setBusy('reload');
    try { const r = await q.refetch(); if (r.data?.working) { setF(toForm(r.data)); rowVersion.current = r.data.working.rowVersion; } setBodyKey((n) => n + 1); setDirty(false); setConflict(false); setError(null); setNotice(tt('policyEditor.reloaded')); } finally { setBusy(''); }
  };
  const onSave = async (e) => { e.preventDefault(); if (busy) return; setBusy('save'); await save(); setBusy(''); };
  // sending for approval is asked on the page; what the server would refuse is listed first
  const askSubmit = () => {
    setError(null); setNotice('');
    const wrong = check(f, tt, { submit: true, version: working?.version ?? 1 });
    if (Object.keys(wrong).length) { setError({ form: tt('policyEditor.correctBeforeSending'), fields: wrong }); return; }
    setConfirming(true);
  };
  const submit = async () => {
    if (busy) return;
    setBusy('submit');
    try {
      const out = dirty || !id ? await save() : q.data;
      if (!out) return;
      await pol.submit(out.working.id, undefined, keyOf(`submit-${out.working.id}`));
      qc.invalidateQueries({ queryKey: ['pol'] });
      setDirty(false);
      setDone(`/collab/policies?id=${out.id}`);
    } catch (e) { setConfirming(false); setError(refused(e)); } finally { setBusy(''); }
  };
  const upload = async (files) => { if (!working) { setError({ form: tt('policyEditor.saveFirst'), fields: {} }); return; } setBusy('upload'); try { const saved = dirty ? await save({ quiet: true }) : q.data; if (!saved) { setError({ form: tt('policyEditor.saveFirst'), fields: {} }); return; } for (const file of files) await pol.upload(file, saved.working.id); const out = await pol.get(id); rowVersion.current = out.working.rowVersion; qc.setQueryData(['pol', 'policy', id], out); setNotice(tt('policyEditor.attached')); } catch (e) { setError(refused(e)); } finally { setBusy(''); } };
  const revise = async () => { if (busy) return; setBusy('revise'); setError(null); try { await pol.revise(id, keyOf(`revise-${id}`)); qc.invalidateQueries({ queryKey: ['pol'] }); setF(null); } catch (e) { setError(refused(e)); } finally { setBusy(''); } };
  if (id && q.isPending) return <Skeleton label={tt('policyEditor.loadingThePolicy')} rows={4} />;
  if (id && q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!f && id && !working) {
    return (
      <section data-setup-page="" aria-labelledby="pe-title" data-testid="policy-editor"><PageHeader id="pe-title" title={tt('policyEditor.policyEditor')} />
        <p className="notice" role="status" data-testid="pe-nodraft">{tt('policyEditor.hasNoDraftTo', { policyNo: q.data.policyNo ?? '' })}{' '}{q.data.can.revise ? tt('policyEditor.startANewVersion2') : tt('policyEditor.aPublishedPolicyIs')}</p>
        {error?.form && <p className="field-error" role="alert" data-testid="pe-error">{error.form}</p>}
        <div className="actions">{q.data.can.revise && <button type="button" className="btn btn-primary" onClick={revise} disabled={Boolean(busy)} aria-busy={busy === 'revise'} data-testid="pe-revise">{busy === 'revise' ? tt('policyEditor.starting') : tt('policyEditor.startANewVersion')}</button>}<button type="button" className="btn" onClick={() => navigateTo(`/collab/policies?id=${id}`)}><Truncate text={tt('policyEditor.backToThePolicy')} /></button></div>
        {q.data.current && <Requirements policy={q.data} version={q.data.current} canTag={q.data.can.tag} />}
      </section>
    );
  }
  if (!f) return <Skeleton label={tt('policyEditor.preparingTheEditor')} rows={4} />;
  const versions = q.data?.versions ?? [];
  const fields = error?.fields ?? {};
  const err = { fields };
  const labelOf = (k) => (/^quiz\.\d+$/.test(k) ? tt('policyEditor.questionN', { n: Number(k.split('.')[1]) + 1 }) : {
    title: tt('policyEditor.title'), category: tt('policyEditor.category'), departmentId: tt('policyEditor.owningDepartment'), body: tt('policyEditor.text'), changeSummary: tt('policyEditor.whatChangedInThis'), attachments: tt('policyEditor.attachments'),
    effectiveFrom: tt('policyEditor.effectiveFrom'), reviewDue: tt('policyEditor.reviewBy'), ackDueDays: tt('policyEditor.daysToAcknowledgeAfter'), applicability: tt('policyEditor.whoItAppliesTo'), 'applicability.sites': tt('policyEditor.siteNumbersCommaSeparated'), passMark: tt('policyEditor.passMark'), quiz: tt('policyEditor.knowledgeCheckOptional'),
  }[k] ?? k);
  const tabs = [['content', tt('policyEditor.tabContent')], ['requirements', tt('policyEditor.tabRequirements')], ['compare', tt('policyEditor.tabCompare')]];
  const onTabKey = (e) => { const i = TABS.indexOf(tab); const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null; if (n === null || !id) return; e.preventDefault(); const next = TABS[(n + TABS.length) % TABS.length]; setTab(next); document.getElementById(`pe-tab-${next}`)?.focus(); };
  return (
    <section data-setup-page="" aria-labelledby="pe-title" data-testid="policy-editor">
      <PageHeader id="pe-title" title={<>{tt('policyEditor.policyEditor')}{q.data ? ` · ${q.data.policyNo}` : ''}</>} actions={<>{working && <StatusBadge status={STATUS[working.status][0]} label={tt('policyEditor.versionLabel', { number: working.version, status: tt(`policyState.${working.status}`) })} />}</>} />
      <div className="pe-tabs" role="tablist" aria-label={tt('policyEditor.partsOfThePolicy')} onKeyDown={onTabKey}>
        {tabs.map(([k, l]) => <button key={k} id={`pe-tab-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls={`pe-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={`lr-chip${tab === k ? ' is-on' : ''}`} onClick={() => setTab(k)} data-testid={`pe-tab-${k}`} disabled={k !== 'content' && !id}>{l}</button>)}
      </div>
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="pe-notice">{notice}</p>}
      {conflict && (
        <div className="notice pe-conflict" role="alert" data-testid="pe-conflict">
          <p>{tt('policyEditor.conflict')}</p>
          <div className="actions"><button type="button" className="btn btn-primary" onClick={reload} disabled={busy === 'reload'} aria-busy={busy === 'reload'} data-testid="pe-reload"><Truncate text={tt('policyEditor.reloadTheirs')} /></button></div>
        </div>
      )}
      <div role="tabpanel" id={`pe-panel-${tab}`} aria-labelledby={`pe-tab-${tab}`}>
      {tab === 'content' && (
        <form className="card form-grid" onSubmit={onSave} noValidate aria-label={tt('policyEditor.policy')} data-testid="pe-form">
          <SectionNav />
          {!conflict && <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />}
          <fieldset disabled={!editable}><legend>{tt('policyEditor.thePolicy')}</legend>
            <Field label={tt('policyEditor.title')} name="title" error={err}><input id="f-title" value={f.title} maxLength={160} onChange={(e) => set({ title: e.target.value })} data-testid="pe-title-input" /></Field>
            <Field label={tt('policyEditor.category')} name="category" error={err}><select id="f-category" value={f.category} onChange={(e) => set({ category: e.target.value })} data-testid="pe-category">{CATEGORIES.map(([k]) => <option key={k} value={k}>{tt(`policyArea.${k}`)}</option>)}</select></Field>
            <Field label={tt('policyEditor.owningDepartment')} name="departmentId" error={err}><select id="f-departmentId" value={f.departmentId} onChange={(e) => set({ departmentId: e.target.value })}><option value="">{tt('policyEditor.mine')}</option>{departments.map((d) => <option key={d.id} value={d.id}>{label(d)}</option>)}</select></Field>
            <div className="field" data-field="f-body"><span id="pe-body-label">{tt('policyEditor.text')}</span><RichText key={`${id ?? 'new'}-${working?.id ?? 0}-${bodyKey}`} id="f-body" label={tt('policyEditor.policyText')} value={f.body} onChange={(v) => set({ body: v })} disabled={!editable} />{fields.body && <span className="field-error" data-testid="pe-body-error">{fields.body}</span>}</div>
            <Field label={tt('policyEditor.whatChangedInThis')} name="changeSummary" error={err}><textarea id="f-changeSummary" rows="2" value={f.changeSummary} maxLength={500} onChange={(e) => set({ changeSummary: e.target.value })} data-testid="pe-change" /></Field>
            <div data-field="f-attachments"><label className="btn pe-attach" htmlFor="pe-attach" aria-disabled={!editable || undefined}>{busy === 'upload' ? tt('policyEditor.attaching') : tt('policyEditor.attachAFile')}</label><input id="pe-attach" type="file" multiple hidden disabled={!editable} onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} data-testid="pe-attach" />
              {working?.attachments?.length > 0 && <ul aria-label={tt('policyEditor.attachments')} data-testid="pe-attachments">{working.attachments.map((a) => <li key={a.id}><button type="button" className="link-button" onClick={async () => { try { const l = await fetchFileUrl(a.id, {}); window.open(l.url, '_blank'); } catch (e) { setError(refused(e)); } }}>{a.name}</button> <span className="muted small">{Math.max(1, Math.round(a.size / 1024))}{' '}{tt('policyEditor.kb')}</span></li>)}</ul>}</div>
          </fieldset>
          <fieldset disabled={!editable}><legend>{tt('policyEditor.dates')}</legend>
            <Field label={tt('policyEditor.effectiveFrom')} name="effectiveFrom" error={err} hint={tt('policyEditor.hintIst')}><input id="f-effectiveFrom" type="date" value={f.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} data-testid="pe-effective" /></Field>
            <Field label={tt('policyEditor.reviewBy')} name="reviewDue" error={err}><input id="f-reviewDue" type="date" value={f.reviewDue} onChange={(e) => set({ reviewDue: e.target.value })} data-testid="pe-review" /></Field>
            <Field label={tt('policyEditor.daysToAcknowledgeAfter')} name="ackDueDays" error={err}><input id="f-ackDueDays" type="number" min="1" max="365" value={f.ackDueDays} onChange={(e) => set({ ackDueDays: e.target.value })} data-testid="pe-days" /></Field>
          </fieldset>
          <fieldset disabled={!editable} data-field="f-applicability" aria-describedby={fields.applicability ? 'pe-who-error' : undefined}><legend>{tt('policyEditor.whoItAppliesTo')}</legend>
            <p className="muted small">{tt('policyEditor.anyoneWhoMatchesAny')}</p>
            {fields.applicability && <p className="field-error" id="pe-who-error">{fields.applicability}</p>}
            <label className="field field-inline pe-check"><input type="checkbox" checked={f.applicability.all} onChange={(e) => setA({ all: e.target.checked })} data-testid="pe-all" /><span>{tt('policyEditor.everyoneInTheCompany')}</span></label>
            {!f.applicability.all && <>
              <div role="group" aria-label={tt('policyEditor.departments')} className="pe-checks"><strong>{tt('policyEditor.departments')}</strong>{departments.map((d) => <label key={d.id} className="field field-inline pe-check"><input type="checkbox" checked={f.applicability.departments.includes(d.id)} onChange={() => setA({ departments: toggle(f.applicability.departments, d.id) })} data-testid={`pe-dept-${d.id}`} /><span>{label(d)}</span></label>)}</div>
              <div role="group" aria-label={tt('policyEditor.roles')} className="pe-checks"><strong>{tt('policyEditor.roles')}</strong>{ROLES.map((r) => <label key={r} className="field field-inline pe-check"><input type="checkbox" checked={f.applicability.roles.includes(r)} onChange={() => setA({ roles: toggle(f.applicability.roles, r) })} data-testid={`pe-role-${r}`} /><span>{r}</span></label>)}</div>
              <div role="group" aria-label={tt('policyEditor.projects')} className="pe-checks"><strong>{tt('policyEditor.projects')}</strong>{projects.map((d) => <label key={d.id} className="field field-inline pe-check"><input type="checkbox" checked={f.applicability.projects.includes(d.id)} onChange={() => setA({ projects: toggle(f.applicability.projects, d.id) })} /><span>{label(d)}</span></label>)}</div>
              <Field label={tt('policyEditor.siteNumbersCommaSeparated')} name="applicability.sites" error={err}><input id="f-applicability-sites" inputMode="numeric" value={f.applicability.sites} onChange={(e) => setA({ sites: e.target.value })} data-testid="pe-sites" /></Field>
            </>}
            <p role="status" data-testid="pe-count">{has ? (preview ? `${preview.recipients} ${preview.recipients === 1 ? 'person' : 'people'} will have to read it${preview.sample.length ? `, for example ${preview.sample.slice(0, 4).map((u) => u.name).join(', ')}` : ''}.` : tt('policyEditor.counting')) : tt('policyEditor.chooseWhoItApplies')}</p>
          </fieldset>
          <fieldset disabled={!editable}><legend>{tt('policyEditor.knowledgeCheckOptional')}</legend>
            <Field label={tt('policyEditor.passMark')} name="passMark" error={err}><input id="f-passMark" type="number" min="1" max="100" value={f.passMark} onChange={(e) => set({ passMark: e.target.value })} data-testid="pe-passmark" /></Field>
            {f.quiz.map((qz, i) => (
              <div key={i} className="card" data-field={`f-quiz-${i}`} data-testid="pe-quiz-item"><Field label={`Question ${i + 1}`} name={`quiz.${i}`} error={err}><input id={`f-quiz-${i}`} value={qz.q} maxLength={300} onChange={(e) => set({ quiz: f.quiz.map((x, k) => (k === i ? { ...x, q: e.target.value } : x)) })} data-testid={`pe-q-${i}`} /></Field>
                {qz.options.map((o, k) => <div key={k} className="field field-inline pe-option"><input aria-label={`Option ${k + 1} of question ${i + 1}`} value={o} maxLength={160} onChange={(e) => set({ quiz: f.quiz.map((x, j) => (j === i ? { ...x, options: x.options.map((y, m) => (m === k ? e.target.value : y)) } : x)) })} data-testid={`pe-q-${i}-o-${k}`} /><label className="pe-check"><input type="radio" name={`pe-correct-${i}`} checked={qz.correct === k} onChange={() => set({ quiz: f.quiz.map((x, j) => (j === i ? { ...x, correct: k } : x)) })} data-testid={`pe-q-${i}-c-${k}`} /><span>{tt('policyEditor.rightAnswer')}<span className="sr-only">{` (option ${k + 1})`}</span></span></label></div>)}
                <div className="actions">{qz.options.length < 5 && <button type="button" className="btn btn-small" onClick={() => set({ quiz: f.quiz.map((x, j) => (j === i ? { ...x, options: [...x.options, ''] } : x)) })}><Truncate text={tt('policyEditor.addAnOption')} /></button>}<button type="button" className="btn btn-small" aria-label={tt('policyEditor.removeQuestionN', { n: i + 1 })} onClick={() => set({ quiz: f.quiz.filter((_, k) => k !== i).map((x) => x) })}><Truncate text={tt('policyEditor.removeTheQuestion')} /></button></div></div>
            ))}
            {f.quiz.length < 20 && <button type="button" className="btn" onClick={() => set({ quiz: [...f.quiz, { q: '', options: ['', ''], correct: 0 }] })} data-testid="pe-add-q"><Truncate text={tt('policyEditor.addAQuestion')} /></button>}
          </fieldset>
          {confirming && editable && (
            <div role="group" aria-labelledby="pe-confirm-title" className="notice pe-confirm" data-testid="pe-submit-panel">
              <h2 id="pe-confirm-title" tabIndex={-1} ref={confirmRef}>{tt('policyEditor.confirmTitle')}</h2>
              <p>{tt('policyEditor.confirmText', { n: preview?.recipients ?? '—' })}</p>
              <div className="actions"><button type="button" className="btn btn-primary" onClick={submit} disabled={Boolean(busy)} aria-busy={busy === 'submit'} data-testid="pe-submit-confirm">{busy === 'submit' ? tt('policyEditor.sending') : tt('policyEditor.sendForApproval')}</button><button type="button" className="btn" onClick={() => setConfirming(false)} data-testid="pe-submit-keep"><Truncate text={tt('policyEditor.keepEditing')} /></button></div>
            </div>
          )}
          <ActionBar><div className="actions pe-actions">
            {editable && <><button type="submit" className="btn" disabled={Boolean(busy) || conflict} aria-busy={busy === 'save'} data-testid="pe-save">{busy === 'save' ? tt('policyEditor.saving') : tt('policyEditor.saveAsADraft')}</button><button type="button" className="btn btn-primary btn-large" disabled={Boolean(busy) || conflict || confirming} onClick={askSubmit} data-testid="pe-submit"><Truncate text={tt('policyEditor.sendForApproval')} /></button></>}
            <button type="button" className="btn" onClick={() => navigateTo(id ? `/collab/policies?id=${id}` : '/collab/policies')} data-testid="pe-cancel"><Truncate text={tt('policyEditor.cancel')} /></button>
          </div></ActionBar>
          {editable && id && <p className="muted small" role="status" data-testid="pe-saved-at">{autoFailed ? tt('policyEditor.autosaveFailed') : dirty ? tt('policyEditor.unsaved') : savedAt ? tt('policyEditor.savedAt', { at: savedAt }) : tt('policyEditor.autosaveNote')}</p>}
          {!editable && id && <p className="muted small" role="status" data-testid="pe-readonly">{working ? tt('policyEditor.readOnlyState', { status: tt(`policyState.${working.status}`).toLowerCase() }) : tt('policyEditor.aPublishedPolicyIs')}{!q.data?.can.edit && working?.status === 'DRAFT' ? ` ${tt('policyEditor.notYours')}` : ''}</p>}
        </form>
      )}
      {tab === 'requirements' && q.data && (q.data.working || q.data.current) && <Requirements policy={q.data} version={q.data.working ?? q.data.current} canTag={q.data.can.tag} />}
      {tab === 'compare' && (
        <section aria-labelledby="pe-compare-title" data-testid="pe-compare"><h2 id="pe-compare-title">{tt('policyEditor.compareVersions')}</h2>
          {versions.length < 2 ? <p className="muted">{tt('policyEditor.thereIsOnlyOne')}</p> : <>
            <div className="srch-form"><Field label={tt('policyEditor.from')} name="from" error={null}><select value={cmp.from} onChange={(e) => setCmp({ ...cmp, from: e.target.value })} data-testid="cmp-from"><option value="">{tt('policyEditor.choose')}</option>{versions.map((v) => <option key={v.id} value={v.id}>{tt('policyEditor.version', { version: v.version ?? '' })}</option>)}</select></Field>
              <Field label={tt('policyEditor.to')} name="to" error={null}><select value={cmp.to} onChange={(e) => setCmp({ ...cmp, to: e.target.value })} data-testid="cmp-to"><option value="">{tt('policyEditor.choose')}</option>{versions.map((v) => <option key={v.id} value={v.id}>{tt('policyEditor.version', { version: v.version ?? '' })}</option>)}</select></Field></div>
            {diff.data && <Diff d={diff.data} />}</>}
        </section>
      )}
      </div>
      <span className="sr-only">{session?.user}</span>
    </section>
  );
}
