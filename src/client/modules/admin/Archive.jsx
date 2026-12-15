import Truncate from '../../platform/design/Truncate.jsx';
import ReportTable from './ReportTable.jsx';
import { useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from '../bi/api.js';
import { Missing } from '../ai/aiParts.jsx';
import { ExportOutcome, FormErrors, Scroll, Tabs, check, onFields, summary, useAdmAct, useExport } from './adminParts.jsx';

// Part 29.07: retention policies (configuration page, UI v3 §3.6), archival jobs, legal holds, the archive with read-only record views, and
// disposal with its certificate and DPDP erasure requests. Jobs are approved SYSADM → AUD; disposal and erasure by DIR.
// P744: the figures say their scope, as-of time and definition, with an exact-value table by record class; every form (a policy, a job, a
// hold and its release, a disposal, an erasure, each decision) is checked on press with a summary that links to the field and keeps what was
// typed (no silently disabled button); a retry after a lost connection sends the same request again (one idempotency key per draft), so
// nothing is made twice; a request decided elsewhere offers Reload; a record that does not exist is said as missing; the lists say what they
// show, and a search with nothing in it offers to show everything; the preview and the certificate say their progress and outcome.

const read = async (path) => (await api.get(path)).data;
const send = (path, body, key = globalThis.crypto.randomUUID()) => api.post(path, body, { headers: { 'idempotency-key': key } });
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/admin/archive${p.toString() ? `?${p}` : ''}`);
};
const ST = { SUBMITTED: 'IN_REVIEW', DONE: 'COMPLETED', REJECTED: 'REJECTED', REFUSED: 'REJECTED' };
const Notice = ({ text, testid }) => (text ? <p role="status" className="muted small" data-testid={testid}>{text}</p> : null);
const whole = (s) => /^\d+$/.test(String(s).trim());
/** One idempotency key per draft: a retry of the same draft (after a lost connection) is the same request; a new draft gets a new key. */
function useDraftKey() { const k = useRef(globalThis.crypto.randomUUID()); return { key: () => k.current, next: () => { k.current = globalThis.crypto.randomUUID(); } }; }

/** The decision of a request waiting for the person: approve, or reject with a comment (checked on press); a 409 offers Reload. */
function Decide({ item, path, onDone }) {
  const t = useT('arc'); const tf = useT('fin');
  const act = useAdmAct('arc');
  const [comment, setComment] = useState('');
  if (!item.canApprove || item.status !== 'SUBMITTED') return null;
  const fld = `arc-c-${path.split('/').pop()}-${item.id}`;
  const decide = async (action) => {
    const c = comment.trim();
    if (action === 'reject' && !check(act.setError, { [fld]: c.length < 5 ? t('v.comment') : null }, summary(tf))) return;
    const r = await act.go(() => send(`${path}/${item.id}/act`, { action, comment: c || undefined }));
    if (r) { setComment(''); onDone(t(`n.${action}`, { what: `${item.label} #${item.id}` })); } else act.setError((e) => onFields(e, { comment: fld }));
  };
  return <form className="arc-form" noValidate onSubmit={(e) => { e.preventDefault(); decide('approve'); }} aria-busy={act.busy}>
    <FormErrors error={act.error} labels={{ [fld]: t('comment') }} testid="arc-act-errors"
      action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="arc-reload"><Truncate text={t('reload')} /></button> : null} />
    <Field name={fld} label={t('comment')} error={act.error}><input id={fld} name={fld} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} /></Field>
    <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="arc-approve"><Truncate text={t('approve')} /></button>
    <button type="button" className="btn" disabled={act.busy} onClick={() => decide('reject')} data-testid="arc-reject"><Truncate text={t('reject')} /></button>
  </form>;
}

function PolicyCard({ c, canManage }) {
  const t = useT('arc'); const tf = useT('fin');
  const act = useAdmAct('arc');
  const [f, setF] = useState({ months: String(c.policy?.archiveAfterMonths ?? ''), years: String(c.policy?.retentionYears ?? ''), basis: c.policy?.legalBasis ?? '', action: c.policy?.actionAfter ?? 'REVIEW' });
  const [notice, setNotice] = useState(null);
  const n = (k) => `arc-${k}-${c.code}`;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setNotice(null);
    const m = f.months.trim(); const y = f.years.trim();
    const problems = {
      [n('m')]: !whole(m) || Number(m) > 600 ? t('v.months') : null,
      [n('y')]: !whole(y) || Number(y) < 1 || Number(y) > 100 ? t('v.years') : null,
      [n('b')]: f.basis.trim().length < 5 ? t('v.basis') : null,
    };
    if (!problems[n('m')] && !problems[n('y')] && Number(m) > Number(y) * 12) problems[n('m')] = t('v.monthsOver', { n: Number(y) * 12 });
    if (!check(act.setError, problems, summary(tf))) return;
    const r = await act.go(() => send('/admin/archive/policies', { recordClass: c.code, archiveAfterMonths: Number(m), retentionYears: Number(y), legalBasis: f.basis.trim(), actionAfter: f.action }));
    if (r) setNotice(t('n.policy', { what: c.label, m: Number(m), y: Number(y), a: t(`act.${f.action}`) }));
    else act.setError((e) => onFields(e, { archiveAfterMonths: n('m'), retentionYears: n('y'), legalBasis: n('b'), actionAfter: n('a') }));
  };
  return <li className="arc-card" data-testid="arc-policy" data-class={c.code}>
    <div className="actions-row"><strong>{c.label}</strong><StatusBadge status={c.policy ? 'APPROVED' : 'DRAFT'} label={c.policy ? t('hasPolicy') : t('noPolicy')} size="sm" /></div>
    {c.policy && <p className="small">{t('policyLine', { m: c.policy.archiveAfterMonths, y: c.policy.retentionYears, a: t(`act.${c.policy.actionAfter}`) })}<br /><span className="muted">{c.policy.legalBasis}</span></p>}
    {c.personal && <p className="muted small">{t('personal')}</p>}
    <Notice text={notice} testid="arc-policy-notice" />
    {canManage && <form className="arc-form" noValidate onSubmit={(e) => { e.preventDefault(); save(); }} aria-busy={act.busy}>
      <FormErrors error={act.error} labels={{ [n('m')]: t('archiveAfter'), [n('y')]: t('retention'), [n('b')]: t('basis') }} testid="arc-policy-errors" />
      <Field name={n('m')} label={t('archiveAfter')} error={act.error}><input id={n('m')} name={n('m')} inputMode="numeric" value={f.months} onChange={set('months')} /></Field>
      <Field name={n('y')} label={t('retention')} error={act.error}><input id={n('y')} name={n('y')} inputMode="numeric" value={f.years} onChange={set('years')} /></Field>
      <Field name={n('a')} label={t('after')}><select id={n('a')} name={n('a')} value={f.action} onChange={set('action')}>{['DISPOSE', 'ANONYMISE', 'REVIEW'].map((a) => <option key={a} value={a}>{t(`act.${a}`)}</option>)}</select></Field>
      <Field name={n('b')} label={t('basis')} error={act.error}><input id={n('b')} name={n('b')} value={f.basis} onChange={set('basis')} maxLength={300} /></Field>
      <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="arc-save-policy"><Truncate text={act.busy ? t('saving') : t('savePolicy')} /></button>
    </form>}
  </li>;
}

function Policies({ data }) {
  const t = useT('arc');
  const set = data.classes.filter((c) => c.policy).length;
  return <>
    <p className="muted small" data-testid="arc-policies-scope">{t('policies.scope', { n: data.classes.length, set })}{data.canManage ? '' : ` ${t('policies.readOnly')}`}</p>
    <ul className="arc-cards" data-testid="arc-policies">{data.classes.map((c) => <PolicyCard key={c.code} c={c} canManage={data.canManage} />)}</ul>
  </>;
}

function Jobs({ data }) {
  const t = useT('arc'); const tf = useT('fin');
  const { dateTime, number } = useFormat();
  const q = useQuery({ queryKey: ['arc', 'jobs'], queryFn: () => read('/admin/archive/jobs'), retry: false });
  const withPolicy = data.classes.filter((c) => c.policy);
  const [f, setF] = useState({ recordClass: withPolicy[0]?.code ?? '', closedProjectsOnly: false, reason: '' });
  const [notice, setNotice] = useState(null);
  const pv = useMutation({ mutationFn: () => send('/admin/archive/jobs/preview', { recordClass: f.recordClass, closedProjectsOnly: f.closedProjectsOnly }) });
  const act = useAdmAct('arc');
  const draft = useDraftKey();
  const change = (patch) => { setF({ ...f, ...patch }); pv.reset(); act.setError(null); };
  const create = async () => {
    setNotice(null);
    if (!check(act.setError, { 'arc-j-reason': f.reason.trim().length < 5 ? t('v.reason') : null }, summary(tf))) return;
    const r = await act.go(() => send('/admin/archive/jobs', { recordClass: f.recordClass, closedProjectsOnly: f.closedProjectsOnly, reason: f.reason.trim() }, draft.key()));
    if (r) { draft.next(); pv.reset(); setF({ ...f, reason: '' }); setNotice(t('n.job', { n: number(r.data.records, { decimals: 0 }), what: r.data.label })); } else act.setError((e) => onFields(e, { reason: 'arc-j-reason' }));
  };
  const p = pv.data?.data;
  const mine = (q.data?.rows ?? []).filter((j) => j.canApprove).length;
  return <>
    <Notice text={notice} testid="arc-job-notice" />
    {data.canManage && <Card title={t('newJob')} subtitle={t('newJobSub')} testid="arc-newjob">
      {!withPolicy.length ? <p className="muted small" data-testid="arc-no-policy">{t('noPolicyYet')}</p> : <>
        <div className="arc-form">
          <Field name="arc-j-class" label={t('recordClass')}><select id="arc-j-class" value={f.recordClass} onChange={(e) => change({ recordClass: e.target.value })}>{withPolicy.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</select></Field>
          <label className="arc-check"><input type="checkbox" checked={f.closedProjectsOnly} onChange={(e) => change({ closedProjectsOnly: e.target.checked })} /> {t('closedOnly')}</label>
          <button type="button" className="btn" disabled={pv.isPending} aria-busy={pv.isPending || undefined} onClick={() => pv.mutate()} data-testid="arc-preview"><Truncate text={pv.isPending ? t('counting') : t('preview')} /></button>
        </div>
        {pv.error && <div role="alert" className="field-error" data-testid="arc-preview-failed"><p>{t('previewFailed', { why: pv.error.message ?? '' })}</p></div>}
        {p && <p className="small" role="status" data-testid="arc-preview-result">{t('previewLine', { e: number(p.eligible, { decimals: 0 }), h: number(p.held, { decimals: 0 }) })} {p.cutoff ? t('cutoff', { d: p.cutoff }) : t('closedScope')}</p>}
        {p && p.eligible === 0 && <p className="muted small" data-testid="arc-nothing-due">{t('nothingDue')}</p>}
        {p?.eligible > 0 && <form className="arc-form" noValidate onSubmit={(e) => { e.preventDefault(); create(); }} aria-busy={act.busy}>
          <FormErrors error={act.error} labels={{ 'arc-j-reason': t('reason') }} testid="arc-job-errors" />
          <Field name="arc-j-reason" label={t('reason')} error={act.error}><input id="arc-j-reason" name="arc-j-reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={500} /></Field>
          <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="arc-create-job"><Truncate text={act.busy ? t('sending') : t('sendJob')} /></button>
        </form>}
      </>}
    </Card>}
    {q.isPending ? <Skeleton label={t('tab.jobs')} rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <p className="muted small" data-testid="arc-jobs-scope">{t('jobs.scope', { n: number(q.data.rows.length, { decimals: 0 }), w: number(mine, { decimals: 0 }) })}</p>
      {!q.data.rows.length ? <EmptyState title={t('noJobs')} message={t('noJobsBody')} /> :
        <ul className="arc-cards" data-testid="arc-jobs">{q.data.rows.map((j) => <li key={j.id} className="arc-card" data-testid="arc-job">
          <div className="actions-row"><strong>{j.label} #{j.id}</strong><StatusBadge status={ST[j.status]} label={t(`s.${j.status}`)} size="sm" /></div>
          <p className="small">{j.status === 'SUBMITTED' ? t('jobDue', { n: number(j.records, { decimals: 0 }), h: number(j.held, { decimals: 0 }) }) : t('jobLine', { n: number(j.records, { decimals: 0 }), h: number(j.held, { decimals: 0 }) })}{j.scope.closedProjectsOnly ? ` · ${t('closedOnly')}` : j.scope.before ? ` · ${t('before', { d: j.scope.before })}` : ''}</p>
          <p className="muted small">{j.by} · {dateTime(j.createdAt)}{j.approvedBy ? ` · ${t('approvedBy', { who: j.approvedBy })}` : ''}{j.file ? ` · ${j.file}` : ''}</p>
          <Decide item={j} path="/admin/archive/jobs" onDone={setNotice} />
        </li>)}</ul>}
    </>}
  </>;
}

function Holds({ data }) {
  const t = useT('arc'); const tf = useT('fin');
  const { dateTime, number } = useFormat();
  const q = useQuery({ queryKey: ['arc', 'holds'], queryFn: () => read('/admin/archive/holds'), retry: false });
  const [f, setF] = useState({ entity: 'org_projects', entityId: '', reason: '' });
  const [why, setWhy] = useState({});
  const [notice, setNotice] = useState(null);
  const place = useAdmAct('arc'); const rel = useAdmAct('arc');
  const draft = useDraftKey();
  const placeHold = async () => {
    setNotice(null);
    const problems = { 'arc-h-id': whole(f.entityId) && Number(f.entityId) > 0 ? null : t('v.recordId'), 'arc-h-reason': f.reason.trim().length < 5 ? t('v.reason') : null };
    if (!check(place.setError, problems, summary(tf))) return;
    const r = await place.go(() => send('/admin/archive/holds', { entity: f.entity, entityId: Number(f.entityId), reason: f.reason.trim() }, draft.key()));
    if (r) { draft.next(); setF({ ...f, entityId: '', reason: '' }); setNotice(t('n.hold', { what: r.data.label })); }
    else place.setError((e) => (e && [404, 409].includes(e.status) ? { ...e, fields: { 'arc-h-id': e.form } } : onFields(e, { entityId: 'arc-h-id', reason: 'arc-h-reason' })));
  };
  const release = async (h) => {
    const fld = `arc-r-${h.id}`; const r0 = (why[h.id] ?? '').trim(); setNotice(null);
    const tag = (x) => rel.setError(x && { ...x, at: h.id });
    if (!check(tag, { [fld]: r0.length < 5 ? t('v.releaseReason') : null }, summary(tf))) return;
    const r = await rel.go(() => send(`/admin/archive/holds/${h.id}/release`, { reason: r0 }));
    if (r) { setWhy({ ...why, [h.id]: '' }); setNotice(t('n.released', { what: h.label })); } else rel.setError((e) => (e ? { ...onFields(e, { reason: fld }), at: h.id } : e));
  };
  return <>
    <p className="small muted">{t('holdRule')}</p>
    <Notice text={notice} testid="arc-hold-notice" />
    {q.data?.canHold && <Card title={t('placeHold')} testid="arc-placehold">
      <form className="arc-form" noValidate onSubmit={(e) => { e.preventDefault(); placeHold(); }} aria-busy={place.busy}>
        <FormErrors error={place.error} labels={{ 'arc-h-id': t('recordId'), 'arc-h-reason': t('reason') }} testid="arc-hold-errors" />
        <Field name="arc-h-entity" label={t('holdOn')}><select id="arc-h-entity" value={f.entity} onChange={(e) => setF({ ...f, entity: e.target.value })}><option value="org_projects">{t('project')}</option>{data.classes.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</select></Field>
        <Field name="arc-h-id" label={t('recordId')} error={place.error}><input id="arc-h-id" name="arc-h-id" inputMode="numeric" value={f.entityId} onChange={(e) => setF({ ...f, entityId: e.target.value })} /></Field>
        <Field name="arc-h-reason" label={t('reason')} error={place.error}><input id="arc-h-reason" name="arc-h-reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={500} /></Field>
        <button type="submit" className="btn btn-primary" disabled={place.busy} data-testid="arc-hold"><Truncate text={place.busy ? t('placing') : t('placeHold')} /></button>
      </form>
    </Card>}
    {q.isPending ? <Skeleton label={t('tab.holds')} rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <p className="muted small" data-testid="arc-holds-scope">{t('holds.scope', { n: number(q.data.rows.length, { decimals: 0 }) })}{q.data.canHold ? '' : ` ${t('holds.readOnly')}`}</p>
      {!q.data.rows.length ? <EmptyState title={t('noHolds')} message={t('noHoldsBody')} /> :
        <ul className="arc-cards" data-testid="arc-holds">{q.data.rows.map((h) => { const mine = rel.error?.at === h.id ? rel.error : null; return <li key={h.id} className="arc-card" data-testid="arc-holdrow">
          <div className="actions-row"><strong>{h.label}</strong><StatusBadge status="AT_RISK" label={t('onHold')} size="sm" /></div>
          <p className="small">{h.reason}</p><p className="muted small">{h.placedBy} · {dateTime(h.placedAt)}</p>
          {q.data.canHold && <form className="arc-form" noValidate onSubmit={(e) => { e.preventDefault(); release(h); }} aria-busy={rel.busy}>
            <FormErrors error={mine} labels={{ [`arc-r-${h.id}`]: t('releaseReason') }} testid="arc-release-errors"
              action={mine?.status === 409 ? <button type="button" className="btn" onClick={() => rel.reload()} data-testid="arc-reload"><Truncate text={t('reload')} /></button> : null} />
            <Field name={`arc-r-${h.id}`} label={t('releaseReason')} error={mine}><input id={`arc-r-${h.id}`} name={`arc-r-${h.id}`} value={why[h.id] ?? ''} onChange={(e) => setWhy({ ...why, [h.id]: e.target.value })} maxLength={500} /></Field>
            <button type="submit" className="btn" disabled={rel.busy} data-testid="arc-release"><Truncate text={t('release')} /></button>
          </form>}
        </li>; })}</ul>}
    </>}
  </>;
}

function RecordView({ id }) {
  const t = useT('arc');
  const { dateTime } = useFormat();
  const one = useQuery({ queryKey: ['arc', 'record', id], queryFn: () => read(`/admin/archive/records/${id}`), retry: false });
  if (one.isPending) return <Skeleton label={t('record')} rows={4} />;
  if (one.error?.status === 404) return <Missing title={t('m.record')} body={t('m.recordBody')} back={t('m.back')} onBack={() => go({ record: '' })} />;
  if (one.error) return <ErrorState error={one.error} onRetry={one.refetch} />;
  const r = one.data;
  const fields = r.payload ? Object.entries(r.payload).filter(([, v]) => v != null && v !== '') : [];
  const masked = fields.some(([, v]) => v === '••••');
  return <Card title={`${r.ref} · ${r.label}`} subtitle={t('readOnly')} testid="arc-view">
    <p className="small" data-testid="arc-integrity">{r.intact == null ? t('payloadGone') : r.intact ? t('intact') : t('notIntact')} · <code className="arc-code">{r.sha256}</code></p>
    <p className="muted small">{t('jobPolicy', { job: r.job.id, by: r.job.approvedBy ?? '—', y: r.policy.retentionYears ?? '—', basis: r.policy.legalBasis ?? '—' })}{r.held ? ` · ${t('onHold')}` : ''}</p>
    {masked && <p className="muted small" data-testid="arc-masked">{t('masked')}</p>}
    {fields.length > 0 && <Scroll label={t('snapshot')}><table className="arc-table"><caption className="muted small">{t('snapshotCaption', { n: Math.min(fields.length, 40), total: fields.length })}</caption><tbody>{fields.slice(0, 40).map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td data-label={k}>{String(v)}</td></tr>)}</tbody></table></Scroll>}
    <h3 className="arc-h"><Truncate lines={2} text={t('trail')} /></h3>
    {!r.trail.length ? <p className="muted small">{t('noTrail')}</p> : <ul className="arc-list">{r.trail.map((x, i) => <li key={i} className="small">{dateTime(x.at)} · {x.action} · {x.actor}{x.reason ? ` · ${x.reason}` : ''}</li>)}</ul>}
    <button type="button" className="btn" onClick={() => go({ record: '' })} data-testid="arc-close"><Truncate text={t('m.back')} /></button>
  </Card>;
}

function Records() {
  const t = useT('arc');
  const { dateTime, number } = useFormat();
  const search = useSearch();
  const term = (search.get('q') ?? '').trim();
  const [text, setText] = useState(term);
  const sel = search.get('record') ?? '';
  const q = useQuery({ queryKey: ['arc', 'records', term], queryFn: () => read(`/admin/archive/records${term ? `?q=${encodeURIComponent(term)}` : ''}`), retry: false });
  return <>
    <form className="arc-form" role="search" onSubmit={(e) => { e.preventDefault(); go({ q: text.trim(), record: '' }); }}>
      <Field name="arc-q" label={t('searchRef')}><input id="arc-q" type="search" value={text} onChange={(e) => setText(e.target.value)} maxLength={60} /></Field>
      <button type="submit" className="btn"><Truncate text={t('search')} /></button>
    </form>
    {sel && <RecordView key={sel} id={sel} />}
    {q.isPending ? <Skeleton label={t('tab.records')} rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <p className="muted small" data-testid="arc-records-scope">{term ? t('records.scopeQ', { n: number(q.data.rows.length, { decimals: 0 }), total: number(q.data.total, { decimals: 0 }), q: term }) : t('records.scope', { n: number(q.data.rows.length, { decimals: 0 }), total: number(q.data.total, { decimals: 0 }) })}</p>
      {!q.data.rows.length ? (term
        ? <EmptyState title={t('noMatch', { q: term })} message={t('noMatchBody')} action={<button type="button" className="btn" onClick={() => { setText(''); go({ q: '', record: '' }); }} data-testid="arc-show-all"><Truncate text={t('showAll')} /></button>} />
        : <EmptyState title={t('noRecords')} message={t('noRecordsBody')} />) :
        <Card title={t('tab.records')} count={{ shown: q.data.rows.length, total: q.data.total }} testid="arc-records">
          <ul className="arc-cards">{q.data.rows.map((r) => <li key={r.id} className="arc-card" data-testid="arc-record">
            <div className="actions-row"><strong>{r.ref}</strong><StatusBadge status={r.disposedAt ? 'CANCELLED' : 'APPROVED'} label={r.disposedAt ? t(`d.${r.disposal}`) : t('archived')} size="sm" /></div>
            <p className="muted small">{r.label} · {r.recordDate} · {t('archivedAt', { at: dateTime(r.archivedAt) })}</p>
            <button type="button" className="btn" onClick={() => go({ record: r.id })} aria-label={t('openRef', { ref: r.ref })} data-testid="arc-open"><Truncate text={t('open')} /></button>
          </li>)}</ul>
        </Card>}
    </>}
  </>;
}

function Disposal({ data }) {
  const t = useT('arc'); const tf = useT('fin');
  const { dateTime, number } = useFormat();
  const dq = useQuery({ queryKey: ['arc', 'disposals'], queryFn: () => read('/admin/archive/disposals'), retry: false });
  const eq = useQuery({ queryKey: ['arc', 'erasures'], queryFn: () => read('/admin/archive/erasures'), retry: false });
  const withPolicy = data.classes.filter((c) => c.policy);
  const [f, setF] = useState({ recordClass: withPolicy[0]?.code ?? '', reason: '' });
  const [e, setE] = useState({ subjectId: '', basis: '', reason: '' });
  const [notice, setNotice] = useState(null);
  const prop = useAdmAct('arc'); const er = useAdmAct('arc');
  const pk = useDraftKey(); const ek = useDraftKey();
  const x = useExport();
  const propose = async () => {
    setNotice(null);
    if (!check(prop.setError, { 'arc-d-reason': f.reason.trim().length < 5 ? t('v.reason') : null }, summary(tf))) return;
    const r = await prop.go(() => send('/admin/archive/disposals', { recordClass: f.recordClass, reason: f.reason.trim() }, pk.key()));
    if (r) { pk.next(); setF({ ...f, reason: '' }); setNotice(t('n.disposal', { n: number(r.data.records, { decimals: 0 }), what: r.data.label })); }
    else prop.setError((x2) => (x2?.status === 422 && !x2.fields ? { ...x2, fields: { 'arc-d-class': x2.form } } : onFields(x2, { recordClass: 'arc-d-class', reason: 'arc-d-reason' })));
  };
  const erase = async () => {
    setNotice(null);
    const problems = { 'arc-e-id': whole(e.subjectId) && Number(e.subjectId) > 0 ? null : t('v.employeeId'), 'arc-e-basis': e.basis.trim().length < 5 ? t('v.requestBasis') : null, 'arc-e-reason': e.reason.trim().length < 5 ? t('v.reason') : null };
    if (!check(er.setError, problems, summary(tf))) return;
    const r = await er.go(() => send('/admin/archive/erasures', { subjectId: Number(e.subjectId), basis: e.basis.trim(), reason: e.reason.trim() }, ek.key()));
    if (r) { ek.next(); setE({ subjectId: '', basis: '', reason: '' }); setNotice(r.data.status === 'REFUSED' ? t('n.erasureRefused', { who: r.data.subject, why: r.data.checks.filter((c) => !c.ok).map((c) => c.check).join('; ') }) : t('n.erasure', { who: r.data.subject })); }
    else er.setError((x2) => onFields(x2, { subjectId: 'arc-e-id', basis: 'arc-e-basis', reason: 'arc-e-reason' }));
  };
  return <>
    <Notice text={notice} testid="arc-disposal-notice" />
    <ExportOutcome x={x} testid="arc-cert-outcome" />
    {data.canDispose && <Card title={t('propose')} subtitle={t('proposeSub')} testid="arc-propose">
      {!withPolicy.length ? <p className="muted small">{t('noPolicyYet')}</p> :
        <form className="arc-form" noValidate onSubmit={(ev) => { ev.preventDefault(); propose(); }} aria-busy={prop.busy}>
          <FormErrors error={prop.error} labels={{ 'arc-d-class': t('recordClass'), 'arc-d-reason': t('reason') }} testid="arc-propose-errors" />
          <Field name="arc-d-class" label={t('recordClass')} error={prop.error}><select id="arc-d-class" name="arc-d-class" value={f.recordClass} onChange={(ev) => setF({ ...f, recordClass: ev.target.value })}>{withPolicy.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</select></Field>
          <Field name="arc-d-reason" label={t('reason')} error={prop.error}><input id="arc-d-reason" name="arc-d-reason" value={f.reason} onChange={(ev) => setF({ ...f, reason: ev.target.value })} maxLength={500} /></Field>
          <button type="submit" className="btn btn-primary" disabled={prop.busy} data-testid="arc-propose-send"><Truncate text={prop.busy ? t('sending') : t('proposeBtn')} /></button>
        </form>}
    </Card>}
    <Card title={t('disposals')} testid="arc-disposals">{dq.isPending ? <Skeleton label={t('disposals')} rows={2} /> : dq.error ? <ErrorState error={dq.error} onRetry={dq.refetch} /> : <>
      <p className="muted small" data-testid="arc-disposals-scope">{t('disposals.scope', { n: number(dq.data.rows.length, { decimals: 0 }), w: number(dq.data.rows.filter((d) => d.canApprove).length, { decimals: 0 }) })}</p>
      {!dq.data.rows.length ? <p className="muted">{t('noDisposals')}</p> : <ul className="arc-cards">{dq.data.rows.map((d) => <li key={d.id} className="arc-card" data-testid="arc-disposal">
        <div className="actions-row"><strong>{d.label} #{d.id}</strong><StatusBadge status={ST[d.status]} label={t(`s.${d.status}`)} size="sm" /></div>
        <p className="small">{t('disposalLine', { n: number(d.records, { decimals: 0 }), h: number(d.held, { decimals: 0 }), a: t(`act.${d.action}`) })}{d.status === 'DONE' ? ` · ${t('disposedLine', { d: d.disposed, a: d.anonymised })}` : ''}</p>
        <p className="muted small">{d.by} · {dateTime(d.createdAt)}</p>
        {d.certificateNo && <button type="button" className="btn" disabled={x.busy} onClick={() => x.get(() => downloadReport(`/api/v1/admin/archive/disposals/${d.id}/certificate`, `${d.certificateNo}.pdf`), t('x.cert', { no: d.certificateNo }))} data-testid="arc-cert"><Truncate text={x.busy ? t('x.saving') : t('certificate', { no: d.certificateNo })} /></button>}
        <Decide item={d} path="/admin/archive/disposals" onDone={setNotice} />
      </li>)}</ul>}
    </>}</Card>
    {data.canDispose && <Card title={t('erasure')} subtitle={t('erasureSub')} testid="arc-erase">
      <form className="arc-form" noValidate onSubmit={(ev) => { ev.preventDefault(); erase(); }} aria-busy={er.busy}>
        <FormErrors error={er.error} labels={{ 'arc-e-id': t('employeeId'), 'arc-e-basis': t('requestBasis'), 'arc-e-reason': t('reason') }} testid="arc-erase-errors" />
        <Field name="arc-e-id" label={t('employeeId')} error={er.error}><input id="arc-e-id" name="arc-e-id" inputMode="numeric" value={e.subjectId} onChange={(ev) => setE({ ...e, subjectId: ev.target.value })} /></Field>
        <Field name="arc-e-basis" label={t('requestBasis')} error={er.error}><input id="arc-e-basis" name="arc-e-basis" value={e.basis} onChange={(ev) => setE({ ...e, basis: ev.target.value })} maxLength={300} /></Field>
        <Field name="arc-e-reason" label={t('reason')} error={er.error}><input id="arc-e-reason" name="arc-e-reason" value={e.reason} onChange={(ev) => setE({ ...e, reason: ev.target.value })} maxLength={500} /></Field>
        <button type="submit" className="btn btn-primary" disabled={er.busy} data-testid="arc-erase-send"><Truncate text={er.busy ? t('checking') : t('checkSend')} /></button>
      </form>
    </Card>}
    <Card title={t('erasures')} testid="arc-erasures">{eq.isPending ? <Skeleton label={t('erasures')} rows={2} /> : eq.error ? <ErrorState error={eq.error} onRetry={eq.refetch} /> : <>
      <p className="muted small" data-testid="arc-erasures-scope">{t('erasures.scope', { n: number(eq.data.rows.length, { decimals: 0 }) })}</p>
      {!eq.data.rows.length ? <p className="muted">{t('noErasures')}</p> : <ul className="arc-cards">{eq.data.rows.map((y) => <li key={y.id} className="arc-card" data-testid="arc-erasure">
        <div className="actions-row"><strong>{y.subject}</strong><StatusBadge status={ST[y.status]} label={t(`s.${y.status}`)} size="sm" /></div>
        <ul className="arc-list">{y.checks.map((c) => <li key={c.check} className={`small${c.ok ? '' : ' arc-problem'}`}>{c.ok ? t('ok') : t('notOk')}: {c.check}: {c.detail}</li>)}</ul>
        <Decide item={{ ...y, label: y.subject }} path="/admin/archive/erasures" onDone={setNotice} />
      </li>)}</ul>}
    </>}</Card>
  </>;
}

/** The figures of the page: each says what it counts; the table gives the exact values by record class, which add up to the tiles. */
function Figures({ rep }) {
  const [showFigures, setShowFigures] = useState(false);
  const t = useT('arc');
  const { dateTime, number } = useFormat();
  const n = (v) => number(v, { decimals: 0 });
  const rows = rep.data.rows;
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  const holds = sum('held') + rep.data.projectHolds;
  return <>
    <p className="muted small" data-testid="arc-asof">{t('asof', { at: dateTime(new Date(rep.dataUpdatedAt).toISOString()) })}</p>
    <KpiRow testid="arc-kpis" label={t('figures')}>
      <KpiTile testid="arc-k-holds" kind="count" label={t('k.holds')} value={n(holds)} tone={holds ? 'warning' : 'neutral'} to="/admin/archive?tab=holds">{t('k.holdsHelp')}</KpiTile>
      <KpiTile testid="arc-k-policies" kind="count" label={t('k.policies')} value={n(rows.filter((r) => r.policy).length)} tone="neutral" to="/admin/archive">{t('k.policiesHelp', { n: rows.length })}</KpiTile>
      <KpiTile testid="arc-k-archived" kind="count" label={t('k.archived')} value={n(sum('archived'))} tone="neutral" to="/admin/archive?tab=records">{t('k.archivedHelp')}</KpiTile>
      <KpiTile testid="arc-k-disposed" kind="count" label={t('k.disposed')} value={n(sum('disposed'))} tone="neutral" to="/admin/archive?tab=disposal">{t('k.disposedHelp')}</KpiTile>
    </KpiRow>
    <details className="arc-figures" data-testid="arc-figures" onToggle={e => { if (e.currentTarget.open) setShowFigures(true); }}>
      <summary><Truncate text={t('asTable')} /></summary>
      {showFigures && <ReportTable title={t('figures')} className="arc-table arc-grid" data-testid="arc-figures-table"
        caption={t('tableCaption')} rows={rows} columns={[
          { key: 'label', label: t('recordClass') },
          { key: 'policy', label: t('col.policy'), value: r => r.policy ? t('policyShort', { m: r.policy.archiveAfterMonths, y: r.policy.retentionYears }) : t('noPolicy') },
          { key: 'live', label: t('col.live'), type: 'number' },
          { key: 'archived', label: t('k.archived'), type: 'number' },
          { key: 'held', label: t('col.held'), type: 'number' },
          { key: 'disposed', label: t('k.disposed'), type: 'number' },
        ]} summary={<tfoot>
          <tr><th scope="row">{t('projectHolds')}</th><td data-label={t('col.policy')}>—</td><td data-label={t('col.live')} className="num">—</td><td data-label={t('k.archived')} className="num">—</td><td data-label={t('col.held')} className="num">{n(rep.data.projectHolds)}</td><td data-label={t('k.disposed')} className="num">—</td></tr>
        <tr><th scope="row">{t('total')}</th><td data-label={t('col.policy')}>{t('policiesOf', { n: rows.filter((r) => r.policy).length, of: rows.length })}</td><td data-label={t('col.live')} className="num">{n(sum('live'))}</td><td data-label={t('k.archived')} className="num" data-testid="arc-t-archived">{n(sum('archived'))}</td><td data-label={t('col.held')} className="num" data-testid="arc-t-held">{n(holds)}</td><td data-label={t('k.disposed')} className="num" data-testid="arc-t-disposed">{n(sum('disposed'))}</td></tr></tfoot>}>
        {(r) => <tr key={r.recordClass} data-class={r.recordClass}><th scope="row">{r.label}</th><td data-label={t('col.policy')}>{r.policy ? t('policyShort', { m: r.policy.archiveAfterMonths, y: r.policy.retentionYears }) : t('noPolicy')}</td><td data-label={t('col.live')} className="num">{n(r.live)}</td><td data-label={t('k.archived')} className="num">{n(r.archived)}</td><td data-label={t('col.held')} className="num">{n(r.held)}</td><td data-label={t('k.disposed')} className="num">{n(r.disposed)}</td></tr>}
      </ReportTable>}
    </details>
  </>;
}

export function RetentionArchive() {
  const t = useT('arc');
  const search = useSearch();
  usePageTitle(t('title'));
  const q = useQuery({ queryKey: ['arc', 'policies'], queryFn: () => read('/admin/archive/policies'), retry: false });
  const rep = useQuery({ queryKey: ['arc', 'report'], queryFn: () => read('/admin/archive/report'), retry: false });
  const tabs = ['policies', 'jobs', 'holds', 'records', 'disposal'];
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : 'policies';
  const denied = q.error?.status === 403;
  return <section aria-labelledby="arc-h" data-testid="arc-page" className="admin-page fin-page fin-masters adm-arc">
    <PageHeader id="arc-h" title={t('title')} subtitle={t('subtitle')} />
    {!denied && (rep.data ? <Figures rep={rep} /> : rep.error && rep.error.status !== 403 ? <ErrorState error={rep.error} onRetry={rep.refetch} /> : null)}
    <div data-testid="arc-tabs"><Tabs prefix="arc" label={t('title')} tabs={tabs.map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => go({ tab: k === 'policies' ? '' : k, q: '', record: '' })} /></div>
    <div id="arc-panel" role="tabpanel" aria-labelledby={`arc-tab-${tab}`}>
      {q.isPending ? <Skeleton label={t('title')} rows={5} /> : denied ? <NoPermission what={t('title')} permission="adm.archive.view" /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
        {tab === 'policies' && <Policies data={q.data} />}
        {tab === 'jobs' && <Jobs data={q.data} />}
        {tab === 'holds' && <Holds data={q.data} />}
        {tab === 'records' && <Records />}
        {tab === 'disposal' && <Disposal data={q.data} />}
      </>}
    </div>
  </section>;
}
