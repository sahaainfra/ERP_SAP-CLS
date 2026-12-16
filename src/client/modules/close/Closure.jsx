import { ChecklistTable, CloseTable, Progress } from './CloseTable.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, authHeaders } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { downloadReport } from '../bi/api.js';
import { useSession } from '../core/api/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { FormErrors, check } from '../fin/masterParts.jsx';
import { ID, dateOk, istToday, summary } from '../fin/pageParts.jsx';
import { DraftBanner, useDraft } from '../../platform/forms/index.js';
import { atField, holds, len, moved, useAct } from './parts.jsx';
import { useSearch } from '../eng/common.js';
import { post, qs, read } from './common.js';

// Part 26.04: the closeouts (list and start), a closeout (checklist with the automatic checks, final account, final P&L, performance,
// benchmarks, approval), the lessons learned (knowledge base, write and submit) and the benchmarks of closed projects.
const transport = browserTransport(authHeaders);
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'SUBMITTED', APPROVED: 'APPROVED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', OPEN: 'DRAFT', DONE: 'APPROVED', NOT_APPLICABLE: 'CANCELLED', PUBLISHED: 'APPROVED', WITHDRAWN: 'CANCELLED', PROPOSED: 'SUBMITTED' };
const Badge = ({ t, status }) => <StatusBadge status={TONE[status] ?? 'DRAFT'} label={t(`cl.st.${status}`)} size="sm" />;
const patch = async (path, body) => (await api.patch(`/close${path}`, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } })).data;

function Guard({ q, title, permission, children, missing }) {
  if (q.error?.status === 403) return <NoPermission what={title} permission={permission} />;
  if (q.isPending) return <section><PageHeader title={title} /><Skeleton label={title} rows={6} /></section>;
  if (q.error?.status === 404 && missing) return missing;
  if (q.error) return <section><PageHeader title={title} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  return children(q.data);
}

const OPEN_CLS = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'];
/** A wide table in a region of its own: named, and reachable by the keyboard to scroll it on a narrow screen. */
const Scroll = ({ label, children }) => <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>{children}</div>;

// P712: the closeouts. A closeout is started only by who may (cls.manage: the projects the options offer), from a form that checks the project and
// says, at the project, that it already has a closeout (the server's 409, or found in the list before sending); who may not start one is told
// who does. The list states its scope, the export is offered only with cls.export and states its own (every closeout the reader can see), shows
// that it runs and says a failure on the page. The amounts are in rupees and the margin in per cent, as their headings say.
export function Closures() {
  const t = useT('close'); const tf = useT('fin'); usePageTitle(t('cl.title'));
  const { number } = useFormat();
  const session = useSession(); const canExport = holds(session, 'cls.export');
  const q = useQuery({ queryKey: ['close', 'cls', 'list'], queryFn: () => read('/closures'), retry: false });
  const opts = useQuery({ queryKey: ['close', 'cls', 'options'], queryFn: () => read('/closures/options'), retry: false });
  const [projectId, setProjectId] = useState('');
  const start = useAct(); const exp = useAct(); const [exported, setExported] = useState(null);
  const rs = (v) => (v == null ? '—' : number(String(v), { decimals: 0 }));
  const projects = opts.data?.projects ?? [];
  return <Guard q={q} title={t('cl.title')} permission="cls.view">{(rows) => {
    const existing = (pid) => rows.find((c) => String(c.projectId) === String(pid) && OPEN_CLS.includes(c.status));
    const begin = async (e) => {
      e.preventDefault();
      const has = existing(projectId);
      if (!check(start.setError, { projectId: (!projectId && t('v.project')) || (has && t('cl.v.exists', { doc: has.docNo })) }, summary(tf))) return;
      const c = await start.go(() => post('/closures', { projectId: Number(projectId) }));
      if (c) { navigateTo(`/close/closure?id=${c.id}`); return; }
      // the server's 409 has no field: it is about the project
      start.setError((er) => atField(er, 409, 'projectId'));
    };
    const exportCsv = async () => {
      setExported(null);
      const done = await exp.go(async () => { await downloadReport('/api/v1/close/closures/export', 'closeouts.csv'); return true; });
      if (done) setExported(rows.length);
    };
    return <section className="fin-page fin-masters close-tnc close-cl" aria-labelledby="cl-h" data-testid="close-closures">
      <PageHeader id="cl-h" title={t('cl.title')} subtitle={t('cl.subtitle')} actions={canExport ? <button type="button" className="btn" disabled={exp.busy || !rows.length} aria-busy={exp.busy || undefined} aria-describedby="cl-export-scope" onClick={exportCsv} data-testid="cl-export">{exp.busy ? t('ca.exporting') : t('ca.export')}</button> : null} />
      {canExport && <p className="muted small" id="cl-export-scope" data-testid="cl-export-scope">{t('cl.exportScope', { n: rows.length })}</p>}
      <FormErrors error={exp.error} labels={{}} testid="cl-export-errors" />
      {exported != null && <p role="status" data-testid="cl-exported">{t('cl.exported', { n: exported })}</p>}
      {projects.length > 0 ? <Card title={t('cl.start')} testid="cl-start-card"><form className="form-grid" onSubmit={begin} noValidate aria-label={t('cl.start')} data-testid="cl-start-form">
        <FormErrors error={start.error} labels={{ projectId: t('f.project') }} testid="cl-start-errors" />
        <Field name="projectId" label={t('f.project')} error={start.error} hint={t('cl.u.project')}><select id="cl-project" name="projectId" value={projectId} onChange={(e) => setProjectId(e.target.value)} data-testid="cl-project"><option value="">{t('f.choose')}</option>{projects.map((p) => { const has = existing(p.id); return <option key={p.id} value={p.id}>{p.code} {p.name}{has ? ` · ${t('cl.hasOne', { doc: has.docNo })}` : ''}</option>; })}</select></Field>
        <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={start.busy} aria-busy={start.busy || undefined} data-testid="cl-start">{start.busy ? t('cl.starting') : t('cl.start')}</button></div>
      </form></Card> : opts.isSuccess && <p className="muted" role="note" data-testid="cl-who-starts">{t('cl.whoStarts')}</p>}
      <p className="muted" data-testid="cl-scope">{t('cl.scope', { n: rows.length })}</p>
      <KpiRow testid="cl-tiles" label={t('cl.kLabel')}>
        {['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'].map((s) => <KpiTile key={s} testid={`cl-k-${s}`} label={t(`cl.st.${s}`)} kind="count" value={String(rows.filter((c) => c.status === s).length)}>{t('cl.kCloseouts')}</KpiTile>)}
      </KpiRow>
      {!rows.length ? <EmptyState title={t('cl.none')} message={projects.length ? t('cl.noneBody') : t('cl.noneRead')} />
        : <Card title={t('cl.title')} testid="cl-list"><Scroll label={t('cl.title')}><table className="data-table" data-testid="cl-table">
          <caption className="sr-only">{t('cl.title')}</caption>
          <thead><tr><th scope="col">{t('f.docNo')}</th><th scope="col">{t('f.project')}</th><th scope="col">{t('f.status')}</th><th scope="col" className="num">{t('cl.f.finalAccount')}</th><th scope="col" className="num">{t('cl.f.marginPct')}</th><th scope="col">{t('cl.f.ready')}</th></tr></thead>
          <tbody>{rows.map((c) => <tr key={c.id} data-testid="cl-row" data-status={c.status}>
            <td data-label={t('f.docNo')}><Link to={`/close/closure?id=${c.id}`}>{c.docNo}</Link></td><td data-label={t('f.project')}>{c.project?.code} {c.project?.name}</td><td data-label={t('f.status')}><Badge t={t} status={c.status} /></td>
            <td data-label={t('cl.f.finalAccount')} className="num">{rs(c.finalAccount)}</td><td data-label={t('cl.f.marginPct')} className="num">{c.marginPct == null ? '—' : `${c.marginPct} %`}</td><td data-label={t('cl.f.ready')}>{c.readiness.ready ? t('sys.ready') : t('cl.openItems', { n: c.readiness.blockers.length })}</td>
          </tr>)}</tbody>
        </table></Scroll></Card>}
    </section>;
  }}</Guard>;
}

// P713: a closeout. No closeout chosen and one that does not exist say so with the way back. The header leads back to the closeouts and offers
// the approval request only when the checklist is met; a request that waits says on what; in approval, approved or rejected the page says what
// that means; who only reads is told who acts. Each manual checklist item is recorded in its own form (the evidence or how it was done, a reason
// to set aside an item that is not mandatory, the evidence uploaded once). The final account is checked before it is sent (an amount in rupees,
// the day it was agreed, the signed copy) and sent with the version opened, so a change by someone else is caught (409, Reload); a value the
// server would not record is no longer dropped without a word. Benchmarks are proposed one at a time with what happened said.
const EDITABLE = ['DRAFT', 'REJECTED'];
const FILE_OK = /^(application\/pdf|image\/)/;
const money = (s) => /^\d{1,12}(\.\d{1,2})?$/.test(s);
const page = 'fin-page fin-masters close-tnc close-cs';
/** Uploads a file once per closeout: a form rebuilt after Reload sends the same file's id again rather than the file (the server refuses a copy). */
async function uploadOnce(memo, file, c, field, t) {
  // by content: the same file chosen again (a new File object) is the one already stored
  const key = [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (!memo.current.has(key)) {
    try { memo.current.set(key, (await uploadFile(file, { transport, entity: 'cls_closures', entityId: c.id })).id); } catch (err) { throw Object.assign(err instanceof Error ? err : new Error(String(err)), { details: [{ field, message: t('sign.v.upload') }] }); }
  }
  return memo.current.get(key);
}
export function Closure() {
  const t = useT('close'); useT('fin'); const { number } = useFormat(); const id = useSearch().get('id'); const ok = Boolean(id) && ID.test(id);
  const q = useQuery({ queryKey: ['close', 'cls', 'one', id], queryFn: () => read(`/closures/${id}`), retry: false, enabled: ok });
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.project?.code ?? ''}`.trim() : t('cl.one'));
  const req = useAct(); const [sent, setSent] = useState(false); const memo = useRef(new Map());
  const rs = (v) => (v == null ? '—' : number(String(v), { decimals: 0 }));
  const back = <Link className="btn" to="/close/closures" data-testid="cs-back">{t('cl.back')}</Link>;
  if (!ok) return <section className={page} aria-labelledby="cs-h" data-testid="close-closure" data-state="none"><PageHeader id="cs-h" title={t('cl.one')} /><EmptyState title={t('cl.pick')} message={t('cl.pickBody')} action={back} /></section>;
  const missing = <section className={page} aria-labelledby="cs-h" data-testid="cs-missing"><PageHeader id="cs-h" title={t('cl.one')} /><EmptyState title={t('cl.missing')} message={t('cl.missingBody')} action={back} /></section>;
  return <Guard q={q} title={t('cl.one')} permission="cls.view" missing={missing}>{(c) => {
    const editable = c.can.manage && EDITABLE.includes(c.status);
    const canRequest = EDITABLE.includes(c.status) && c.can.request;
    const request = async () => { setSent(false); if (await req.go(() => post(`/closures/${c.id}/request`))) setSent(true); };
    // the readiness blockers come back as the field 'readiness'; they are listed on the page already
    const shown = req.error?.fields?.readiness ? { ...req.error, fields: null } : req.error;
    return <section className={page} aria-labelledby="cs-h" data-testid="close-closure" data-status={c.status}>
      <PageHeader id="cs-h" title={`${c.docNo} ${c.project?.code ?? ''}`} subtitle={c.project?.name} status={<Badge t={t} status={c.status} />}
        actions={<>{back}{canRequest && c.readiness.ready ? <button type="button" className="btn btn-primary" disabled={req.busy} aria-busy={req.busy || undefined} onClick={request} data-testid="cs-request">{req.busy ? t('cl.requesting') : t('cl.request')}</button> : null}</>} />
      {sent && <p role="status" data-testid="cs-requested">{t('cl.requested')}</p>}
      <FormErrors error={shown} labels={{}} testid="cs-request-errors" action={req.error?.status === 409 ? <button type="button" className="btn" onClick={req.reload} data-testid="cs-request-reload">{t('cl.reload')}</button> : null} />
      <p className="muted" data-testid="cs-state">{t(`cl.state.${c.status}`, { closed: (c.closedAt ?? '').slice(0, 10) })} {t('cl.ready', { n: c.readiness.blockers.length })}</p>
      {canRequest && !c.readiness.ready && <div data-testid="cs-request-later"><p className="muted small">{t('cl.requestWhenReady')}</p><ul className="small" aria-label={t('cl.blockers')} data-testid="cs-blockers">{c.readiness.blockers.map((b) => <li key={b}>{b}</li>)}</ul></div>}
      {!c.can.manage && !c.can.request && <p className="muted" role="note" data-testid="cs-readonly">{t('cl.readOnly')}</p>}
      {c.can.manage && !editable && <p className="muted" role="note" data-testid="cs-locked">{t('cl.locked', { status: t(`cl.st.${c.status}`) })}</p>}
      <KpiRow testid="cs-tiles" label={c.docNo}>
        <KpiTile testid="cs-k-final" label={t('cl.f.finalAccount')} kind="money" value={rs(c.finalAccount)}>{c.finalAccountAgreedOn ? t('cl.agreedOn', { d: c.finalAccountAgreedOn }) : t('cl.notAgreed')}</KpiTile>
        <KpiTile testid="cs-k-revenue" label={t('cl.f.revenue')} kind="money" value={rs(c.revenue)}>{c.plSnapshotId ? t('cl.fromSnapshot') : t('cl.noSnapshot')}</KpiTile>
        <KpiTile testid="cs-k-margin" label={t('cl.f.marginPct')} kind="quality" value={c.marginPct == null ? '—' : `${c.marginPct} %`}>{c.margin == null ? t('cl.noSnapshot') : t('cl.marginRs', { v: rs(c.margin) })}</KpiTile>
        <KpiTile testid="cs-k-delay" label={t('cl.f.delay')} kind="count" value={c.performance.delayDays == null ? '—' : String(c.performance.delayDays)} tone={c.performance.delayDays > 0 ? 'warning' : 'success'}>{t('cl.f.delayBody')}</KpiTile>
      </KpiRow>
      <Checklist t={t} c={c} editable={editable} memo={memo} />
      <FinancialLinks t={t} id={c.id} rs={rs} />
      {editable && <FinalAccount key={c.version} t={t} c={c} rs={rs} memo={memo} />}
      <Card title={t('cl.performance')} testid="cs-performance">
        <dl className="gst-kv small">{['startDate', 'scheduledCompletion', 'handedOverOn', 'durationDays', 'ncrs', 'snags', 'incidents', 'dlpComplaints'].map((k) => <div key={k} className="gst-kv-row"><dt>{t(`cl.p.${k}`)}</dt><dd>{c.performance[k] ?? '—'}</dd></div>)}</dl>
      </Card>
      <Benchmarks t={t} c={c} editable={editable} />
    </section>;
  }}</Guard>;
}

// PACK-69 (ff.close.pack69): the closeout against Billing and Finance: the final account against certified billing, retention and deposits
// held, open payables and receivables. A section the reader may not see comes back hidden; with the flag off the server answers 404 and the
// card is not shown.
function FinancialLinks({ t, id, rs }) {
  const q = useQuery({ queryKey: ['close', 'cls', 'fin', id], queryFn: () => read(`/closures/${id}/financial-links`), retry: false });
  if (q.error?.status === 404) return null;
  if (q.isPending) return <Skeleton label={t('fl.title')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const f = q.data; const hidden = <p className="muted small" data-testid="fl-hidden">{t('fl.hidden')}</p>;
  return <Card title={t('fl.title')} subtitle={t('fl.body')} testid="cs-finlinks">
    <div className="form-grid">
      <div data-testid="fl-billing"><h3>{t('fl.billing')}</h3>{f.billing.hidden ? hidden : <dl className="small">
        <div><dt>{t('fl.certifications')}</dt><dd>{f.billing.certifications}</dd></div>
        <div><dt>{t('fl.certifiedGross')}</dt><dd>{rs(f.billing.certifiedGross)}</dd></div>
        <div><dt>{t('cl.f.finalAccount')}</dt><dd>{rs(f.billing.finalAccount)}</dd></div>
        <div><dt>{t('fl.toCertify')}</dt><dd data-testid="fl-to-certify">{rs(f.billing.toCertify)}</dd></div>
      </dl>}</div>
      <div data-testid="fl-payables"><h3>{t('fl.payables')}</h3>{f.payables.hidden ? hidden : <dl className="small">
        <div><dt>{t('fl.open')}</dt><dd>{f.payables.open}</dd></div><div><dt>{t('fl.outstanding')}</dt><dd>{rs(f.payables.outstanding)}</dd></div><div><dt>{t('fl.notApproved')}</dt><dd>{f.payables.notApproved}</dd></div>
      </dl>}</div>
      <div data-testid="fl-receivables"><h3>{t('fl.receivables')}</h3>{f.receivables.hidden ? hidden : <dl className="small">
        <div><dt>{t('fl.open')}</dt><dd>{f.receivables.open}</dd></div><div><dt>{t('fl.outstanding')}</dt><dd>{rs(f.receivables.outstanding)}</dd></div><div><dt>{t('fl.notApproved')}</dt><dd>{f.receivables.notApproved}</dd></div>
      </dl>}</div>
    </div>
    <div data-testid="fl-retention"><h3>{t('fl.retention')}</h3>{f.retention.hidden ? hidden : <>
      {f.retention.rows.length === 0 ? <p className="muted small">{t('fl.noRetention')}</p> : <RetentionTable t={t} rs={rs} rows={f.retention.rows} />}
      <p className="small">{t('fl.releases', { n: f.retention.releasesInProgress })}</p>
    </>}</div>
  </Card>;
}

function RetentionTable({ t, rs, rows }) {
  const columns = useMemo(() => [
    { key: 'partyType', label: t('fl.party'), value: r => t(`fl.party.${r.partyType}`) },
    { key: 'kind', label: t('fl.kind'), value: r => t(`fl.kind.${r.kind}`) },
    ...['deducted', 'released', 'balance'].map(key => ({ key, label: t(`fl.${key}`), type: 'money' })),
  ], [t]);
  return <CloseTable complete title={t('fl.retention')} rows={rows} columns={columns}>
    {r => <tr key={`${r.partyType}-${r.kind}`} data-testid="fl-ret-row"><td data-label={t('fl.party')}>{t(`fl.party.${r.partyType}`)}</td><td data-label={t('fl.kind')}>{t(`fl.kind.${r.kind}`)}</td><td data-label={t('fl.deducted')} className="num">{rs(r.deducted)}</td><td data-label={t('fl.released')} className="num">{rs(r.released)}</td><td data-label={t('fl.balance')} className="num">{rs(r.balance)}</td></tr>}
  </CloseTable>;
}

function Checklist({ t, c, editable, memo }) {
  const [edit, setEdit] = useState(null); const [recorded, setRecorded] = useState(null);
  const open = editable ? c.checklist.find((i) => i.id != null && i.id === edit) : null;
  const met = c.checklist.filter((i) => i.status === 'DONE').length; const mandatoryOpen = c.checklist.filter((i) => i.mandatory && i.status !== 'DONE').length;
  return <Card title={t('cl.checklist')} subtitle={t('cl.checklistBody')} testid="cs-checklist">
    <Progress label={t('cl.checklist')} done={met} total={c.checklist.length} />
    <p className="muted small" data-testid="cs-items-count">{t('cl.itemsLine', { met, total: c.checklist.length, open: mandatoryOpen })}</p>
    {recorded && <p role="status" data-testid="ci-recorded">{t('cl.recorded', { item: recorded.title, status: t(`cl.st.${recorded.status}`) })}</p>}
    <ChecklistTable t={t} rows={c.checklist} editable={editable} Badge={Badge}>
      {i => i.kind === 'MANUAL' ? <button type="button" className="btn btn-small" aria-expanded={edit === i.id} aria-controls={edit === i.id ? 'ci-form' : undefined} aria-label={t('ho.recordOf', { item: i.title })} onClick={() => { setRecorded(null); setEdit(edit === i.id ? null : i.id); }} data-testid={`ci-edit-${i.code}`}>{t('f.record')}</button> : <span className="small muted">{t('cl.auto')}</span>}
    </ChecklistTable>
    {open && <ItemRecord key={`${open.id}-${open.version}`} t={t} c={c} i={open} memo={memo} onClose={() => setEdit(null)} onDone={(status) => { setEdit(null); setRecorded({ title: open.title, status }); }} />}
  </Card>;
}

/** One manual checklist item: done with its evidence or a note of how (the server asks for one of the two), set aside with a reason, or reopened. */
function ItemRecord({ t, c, i, memo, onClose, onDone }) {
  const tf = useT('fin'); const act = useAct();
  const [v, setV] = useState({ note: i.note ?? '', file: null });
  const set = (k, x) => setV((s) => ({ ...s, [k]: x }));
  const labels = { evidence: t('ho.f.evidence'), note: t('f.note') };
  const record = async (status) => {
    const note = v.note.trim();
    const problems = {
      evidence: v.file && !FILE_OK.test(v.file.type || '') && t('sign.v.fileType'),
      note: (status === 'DONE' && !v.file && !len(note, 5, 1000) && t('cl.v.evidence')) || (status === 'NOT_APPLICABLE' && !len(note, 5, 1000) && t('ho.v.naNote')) || (note.length > 1000 && t('ho.v.note')),
    };
    if (!check(act.setError, problems, summary(tf))) return;
    const done = await act.go(async () => {
      const body = { status, ...(note ? { note } : {}) };
      if (status === 'DONE' && v.file) body.fileId = await uploadOnce(memo, v.file, c, 'evidence', t);
      return post(`/closure-items/${i.id}/record`, body);
    });
    if (done) { onDone(status); return; }
    // the server's refusal of a done item without evidence has no field: it is about the note or the file
    act.setError((er) => atField(moved(er, { fileId: 'evidence' }), 422, 'note'));
  };
  return <form className="form-grid" id="ci-form" onSubmit={(e) => { e.preventDefault(); record('DONE'); }} noValidate aria-label={t('ho.recordOf', { item: i.title })} data-testid="ci-form">
    <h3>{t('ho.recordOf', { item: i.title })}</h3>
    <FormErrors error={act.error} labels={labels} testid="ci-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => { act.reload(); onClose(); }} data-testid="ci-reload">{t('cl.reload')}</button> : null} />
    <Field name="evidence" label={t('ho.f.evidence')} error={act.error} hint={v.file ? t('sign.u.chosen', { name: v.file.name }) : t('cl.u.evidence')}><input id={`ci-f-${i.id}`} name="evidence" type="file" accept=".pdf,image/*" onChange={(e) => set('file', e.target.files?.[0] ?? null)} data-testid={`ci-file-${i.code}`} /></Field>
    <Field name="note" label={t('f.note')} error={act.error} hint={i.mandatory ? t('cl.u.note') : t('cl.u.noteNa')}><input id={`ci-n-${i.id}`} name="note" maxLength={1000} autoComplete="off" value={v.note} onChange={(e) => set('note', e.target.value)} data-testid={`ci-note-${i.code}`} /></Field>
    <div className="actions-row ff-actionbar">
      <button type="submit" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} data-testid={`ci-done-${i.code}`}>{act.busy ? t('saving') : t('ho.done')}</button>
      {!i.mandatory && <button type="button" className="btn" disabled={act.busy} onClick={() => record('NOT_APPLICABLE')} data-testid={`ci-na-${i.code}`}>{t('ho.na')}</button>}
      {i.status !== 'OPEN' && <button type="button" className="btn" disabled={act.busy} onClick={() => record('OPEN')} data-testid={`ci-open-${i.code}`}>{t('ho.reopen')}</button>}
      <button type="button" className="btn" onClick={onClose} data-testid="ci-cancel">{t('cancel')}</button>
    </div>
  </form>;
}

function FinalAccount({ t, c, rs, memo }) {
  const tf = useT('fin'); const act = useAct(); const [saved, setSaved] = useState(false);
  const [v, setV] = useState({ finalAccount: c.finalAccount == null ? '' : String(c.finalAccount), agreedOn: c.finalAccountAgreedOn ?? '', file: null, snapshotId: c.plSnapshotId ? String(c.plSnapshotId) : '', summary: c.summary ?? '' });
  const set = (k, x) => { setSaved(false); setV((s) => ({ ...s, [k]: x })); };
  const today = istToday();
  const labels = { finalAccount: t('cl.f.finalAccount'), agreedOn: t('cl.f.agreedOn'), file: t('f.signedCopy'), snapshotId: t('cl.f.snapshot'), summary: t('cl.f.summary') };
  // the final account is sent when any of its three parts changed; then all three are needed
  const accountChanged = v.finalAccount.trim() !== (c.finalAccount == null ? '' : String(c.finalAccount)) || v.agreedOn !== (c.finalAccountAgreedOn ?? '') || Boolean(v.file);
  const save = async (e) => {
    e.preventDefault(); setSaved(false);
    const amount = v.finalAccount.trim();
    const problems = accountChanged ? {
      finalAccount: !money(amount) && t('cl.v.finalAccount'),
      agreedOn: (!dateOk(v.agreedOn) && t('cl.v.agreedOn')) || (v.agreedOn > today && t('cl.v.agreedFuture', { today })),
      file: (!v.file && !c.finalAccountFileId && t('cl.v.copy')) || (v.file && !FILE_OK.test(v.file.type || '') && t('sign.v.fileType')),
    } : {};
    problems.summary = v.summary.length > 4000 && t('cl.v.summary');
    if (!check(act.setError, problems, summary(tf))) return;
    const done = await act.go(async () => {
      const body = { rowVersion: c.version, summary: v.summary.trim() || null };
      if (accountChanged) {
        const fileId = v.file ? await uploadOnce(memo, v.file, c, 'file', t) : c.finalAccountFileId;
        Object.assign(body, { finalAccount: Number(amount), agreedOn: v.agreedOn, fileId });
      }
      if (v.snapshotId !== (c.plSnapshotId ? String(c.plSnapshotId) : '')) body.snapshotId = v.snapshotId ? Number(v.snapshotId) : null;
      return patch(`/closures/${c.id}`, body);
    });
    if (done) { setSaved(true); return; }
    act.setError((er) => moved(er, { fileId: 'file' }));
  };
  return <Card title={t('cl.finalAccount')} subtitle={t('cl.finalAccountBody')} testid="cs-final">
    {c.finalAccount != null && <p className="small" data-testid="fa-current">{t('cl.faCurrent', { v: rs(c.finalAccount), d: c.finalAccountAgreedOn })}</p>}
    {saved && <p role="status" data-testid="fa-saved">{t('cl.faSaved')}</p>}
    <form className="form-grid" onSubmit={save} noValidate aria-label={t('cl.finalAccount')} data-testid="fa-form">
      <FormErrors error={act.error} labels={labels} testid="fa-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={act.reload} data-testid="fa-reload">{t('cl.reload')}</button> : null} />
      <Field name="finalAccount" label={t('cl.f.finalAccount')} error={act.error} hint={t('cl.u.finalAccount')}><input id="fa-value" name="finalAccount" inputMode="decimal" autoComplete="off" value={v.finalAccount} onChange={(e) => set('finalAccount', e.target.value)} data-testid="fa-value" /></Field>
      <Field name="agreedOn" label={t('cl.f.agreedOn')} error={act.error} hint={t('cl.u.agreedOn', { today })}><input id="fa-on" name="agreedOn" type="date" max={today} value={v.agreedOn} onChange={(e) => set('agreedOn', e.target.value)} data-testid="fa-on" /></Field>
      <Field name="file" label={t('f.signedCopy')} error={act.error} hint={v.file ? t('sign.u.chosen', { name: v.file.name }) : c.finalAccountFileId ? t('cl.u.copyKept') : t('sign.u.file')}><input id="fa-file" name="file" type="file" accept=".pdf,image/*" onChange={(e) => set('file', e.target.files?.[0] ?? null)} data-testid="fa-file" /></Field>
      <Field name="snapshotId" label={t('cl.f.snapshot')} error={act.error} hint={c.snapshots.length ? t('cl.f.snapshotHint') : t('cl.u.noSnapshots')}><select id="fa-snap" name="snapshotId" value={v.snapshotId} onChange={(e) => set('snapshotId', e.target.value)} data-testid="fa-snap"><option value="">{t('f.choose')}</option>{c.snapshots.map((x) => <option key={x.id} value={x.id}>{x.period} {x.docNo}</option>)}</select></Field>
      <Field name="summary" label={t('cl.f.summary')} error={act.error} hint={t('cl.u.summary')}><textarea id="fa-sum" name="summary" rows={3} maxLength={4000} value={v.summary} onChange={(e) => set('summary', e.target.value)} data-testid="fa-sum" /></Field>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} data-testid="fa-save">{act.busy ? t('saving') : t('save')}</button></div>
    </form>
  </Card>;
}

function Benchmarks({ t, c, editable }) {
  const act = useAct(); const [added, setAdded] = useState(null);
  const proposed = new Set(c.benchmarks.map((b) => b.metricCode));
  const open = c.suggestions.filter((s) => !proposed.has(s.metricCode));
  const propose = async (s) => { setAdded(null); if (await act.go(() => post(`/closures/${c.id}/benchmarks`, s))) setAdded(s.label); };
  return <Card title={t('bm.title')} subtitle={t('bm.closureBody')} testid="cs-benchmarks">
    {added && <p role="status" data-testid="cs-bm-added">{t('bm.added', { label: added })}</p>}
    <FormErrors error={act.error} labels={{}} testid="cs-bm-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={act.reload} data-testid="cs-bm-reload">{t('cl.reload')}</button> : null} />
    {c.benchmarks.length > 0 && <ul className="plain-list">{c.benchmarks.map((b) => <li key={b.id} className="pay-line" data-testid="cs-benchmark" data-status={b.status}><span>{b.label}: {b.value} {b.unit}</span> <Badge t={t} status={b.status} /></li>)}</ul>}
    {editable && open.length > 0 && <div className="actions-row">{open.map((s) => <button key={s.metricCode} type="button" className="btn btn-small" disabled={act.busy} onClick={() => propose(s)} data-testid={`cs-suggest-${s.metricCode}`}>{t('bm.propose', { label: s.label, value: s.value, unit: s.unit })}</button>)}</div>}
    {!c.benchmarks.length && !(editable && open.length) && <EmptyState compact title={t('bm.none')} message={c.suggestions.length ? t('bm.noneRead') : t('bm.noneBody')} />}
  </Card>;
}

// P714: the lessons. A lesson is written only by who may (kb.lesson.create), in a form that checks what the server checks (a title of 5 to 200
// characters, what happened and the recommendation of 10 to 4,000, tags up to 200), keeps what was typed and is kept as a server draft
// (close.new_lesson; My Drafts opens it with ?new=1). The search, category and "mine" are in the address with the scope said; an empty result
// offers Clear filters; the author alone submits a draft or a rejected lesson, with progress and the outcome said. The review's link (?id=)
// marks its lesson, or says why it is not in the list.
const CATS = ['DESIGN', 'PROCUREMENT', 'EXECUTION', 'QUALITY', 'SAFETY', 'COMMERCIAL', 'CONTRACT', 'PLANNING', 'OTHER'];
const NOTICE = 'id';
const idOf = (v) => (v && ID.test(v) ? v : null); // the lesson a review notification names (/close/lessons?id=…)
const EMPTY_L = { title: '', category: 'EXECUTION', impact: 'NEGATIVE', whatHappened: '', recommendation: '', tags: '' };
export function Lessons() {
  const t = useT('close'); useT('fin'); usePageTitle(t('ll.title')); const search = useSearch();
  const session = useSession(); const canWrite = holds(session, 'kb.lesson.create'); const me = session.data?.user ?? '';
  const params = { q: search.get('q') ?? '', category: CATS.includes(search.get('category')) ? search.get('category') : '', mine: search.get('mine') === '1' ? '1' : '' };
  const current = idOf(search.get(NOTICE));
  const q = useQuery({ queryKey: ['close', 'kb', params], queryFn: () => read(`/lessons${qs(params)}`), retry: false, placeholderData: keepPreviousData });
  const [text, setText] = useState(params.q); const [adding, setAdding] = useState(() => search.get('new') === '1');
  const sub = useAct(); const [submitted, setSubmitted] = useState(null);
  const set = (patchQ) => navigateTo(`/close/lessons${qs({ ...params, ...patchQ })}`);
  const any = Boolean(params.q || params.category || params.mine);
  const clear = () => { setText(''); navigateTo('/close/lessons'); };
  const submit = async (l) => { setSubmitted(null); if (await sub.go(() => post(`/lessons/${l.id}/submit`))) setSubmitted(l.docNo); };
  return <Guard q={q} title={t('ll.title')} permission="kb.lesson.view">{(rows) => {
    const marked = current ? rows.find((l) => String(l.id) === current) : null;
    return <section className="fin-page fin-masters close-tnc close-ll" aria-labelledby="ll-h" aria-busy={q.isPlaceholderData || undefined} data-testid="close-lessons">
      <PageHeader id="ll-h" title={t('ll.title')} subtitle={t('ll.subtitle')} actions={canWrite ? <button type="button" className="btn btn-primary" aria-expanded={adding} aria-controls={adding ? 'll-new-form' : undefined} onClick={() => setAdding(!adding)} data-testid="ll-add">{t('ll.add')}</button> : null} />
      {!canWrite && <p className="muted" role="note" data-testid="ll-readonly">{t('ll.readOnly')}</p>}
      {canWrite && adding && <NewLesson t={t} onClose={() => setAdding(false)} />}
      <form className="filters" role="search" aria-label={t('ll.filters')} onSubmit={(e) => { e.preventDefault(); set({ q: text.trim() }); }}>
        <Field name="ll-q" label={t('ll.search')}><input id="ll-q" type="search" maxLength={100} value={text} onChange={(e) => setText(e.target.value)} data-testid="ll-q" /></Field>
        <button type="submit" className="btn" data-testid="ll-search">{t('ll.find')}</button>
        <Field name="ll-fcat" label={t('ll.f.category')}><select id="ll-fcat" value={params.category} onChange={(e) => set({ category: e.target.value })} data-testid="ll-fcat"><option value="">{t('dc.all')}</option>{CATS.map((x) => <option key={x} value={x}>{t(`ll.cat.${x}`)}</option>)}</select></Field>
        <label className="check"><input type="checkbox" checked={Boolean(params.mine)} onChange={(e) => set({ mine: e.target.checked ? '1' : '' })} data-testid="ll-mine" /> {t('ll.mine')}</label>
        {any && <button type="button" className="btn" onClick={clear} data-testid="ll-clear">{t('tp.clear')}</button>}
      </form>
      <p className="muted" data-testid="ll-scope">{t(params.mine ? 'll.scopeMine' : 'll.scope', { n: rows.length, q: params.q || t('ll.anyText'), category: params.category ? t(`ll.cat.${params.category}`) : t('dc.all') })}</p>
      {rows.length >= 500 && <p className="muted" role="note" data-testid="ll-capped">{t('ca.capped', { n: 500 })}</p>}
      {current && !marked && <p className="muted" role="note" data-testid="ll-not-listed">{t('ll.notListed')}</p>}
      {submitted && <p role="status" data-testid="ll-submitted">{t('ll.submitted', { doc: submitted })}</p>}
      <FormErrors error={sub.error} labels={{}} testid="ll-submit-errors" action={sub.error?.status === 409 ? <button type="button" className="btn" onClick={sub.reload} data-testid="ll-reload">{t('ll.reload')}</button> : null} />
      {!rows.length ? <EmptyState title={any ? t('ll.noMatch') : t('ll.none')} message={any ? t('ll.noMatchBody') : t('ll.noneBody')} action={any ? <button type="button" className="btn" onClick={clear} data-testid="ll-clear-empty">{t('tp.clear')}</button> : null} />
        : rows.map((l) => <Card key={l.id} title={l.title} testid="ll-card" level={3}>
          <div data-status={l.status} data-testid={`ll-${l.id}`} aria-current={String(l.id) === current ? 'true' : undefined} className={String(l.id) === current ? 'll-current' : undefined}>
            <p className="small muted">{l.docNo} · {t(`ll.cat.${l.category}`)} · {l.impact === 'POSITIVE' ? t('ll.positive') : t('ll.negative')}{l.project ? ` · ${l.project}` : ''}{l.publishedAt ? ` · ${t('ll.publishedOn', { d: l.publishedAt.slice(0, 10) })}` : ''} · <Badge t={t} status={l.status} /></p>
            <p><strong>{t('ll.f.what')}:</strong> {l.whatHappened}</p><p><strong>{t('ll.f.recommendation')}:</strong> {l.recommendation}</p>
            {l.tags && <p className="small muted">{t('ll.f.tags')}: {l.tags}</p>}
            {l.status === 'SUBMITTED' && l.author === me && <p className="small muted" data-testid={`ll-in-review-${l.id}`}>{t('ll.inReview')}</p>}
            {EDITABLE.includes(l.status) && l.author === me && <button type="button" className="btn btn-small" disabled={sub.busy} aria-busy={sub.busy || undefined} aria-label={t('ll.submitOf', { doc: l.docNo })} onClick={() => submit(l)} data-testid={`ll-submit-${l.id}`}>{t('ll.submit')}</button>}
          </div>
        </Card>)}
    </section>;
  }}</Guard>;
}

function NewLesson({ t, onClose }) {
  const tf = useT('fin'); const { error, setError, busy, go } = useAct();
  const [v, setV] = useState(EMPTY_L); const [dirty, setDirty] = useState(false); const [made, setMade] = useState(null);
  const draft = useDraft({ formCode: 'close.new_lesson', values: v, dirty, title: v.title });
  const set = (k, x) => { setDirty(true); setMade(null); setV((s) => ({ ...s, [k]: x })); };
  const resume = () => { const saved = draft.resume(); if (saved) { setV({ ...EMPTY_L, ...saved }); setDirty(true); setError(null); } };
  const labels = { title: t('ho.f.title'), category: t('ll.f.category'), impact: t('ll.f.impact'), whatHappened: t('ll.f.what'), recommendation: t('ll.f.recommendation'), tags: t('ll.f.tags') };
  const save = async (e) => {
    e.preventDefault();
    const problems = {
      title: !len(v.title, 5, 200) && t('ll.v.title'),
      whatHappened: !len(v.whatHappened, 10, 4000) && t('ll.v.what'),
      recommendation: !len(v.recommendation, 10, 4000) && t('ll.v.recommendation'),
      tags: v.tags.length > 200 && t('ca.v.long', { n: 200 }),
    };
    if (!check(setError, problems, summary(tf))) return;
    const body = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()]).filter(([, x]) => x !== ''));
    const l = await go(() => post('/lessons', body));
    if (l) { setDirty(false); await draft.discard(); setV(EMPTY_L); setMade(l.docNo); }
  };
  return <Card title={t('ll.add')} testid="ll-new">
    <DraftBanner draft={draft} onResume={resume} onDiscard={draft.discard} />
    {made && <p role="status" data-testid="ll-made">{t('ll.made', { doc: made })}</p>}
    <form className="form-grid" id="ll-new-form" onSubmit={save} onBlur={draft.onBlur} noValidate aria-label={t('ll.add')}>
      <FormErrors error={error} labels={labels} testid="ll-errors" />
      <Field name="title" label={t('ho.f.title')} error={error} hint={t('ll.u.title')}><input id="ll-title" name="title" maxLength={200} autoComplete="off" value={v.title} onChange={(e) => set('title', e.target.value)} data-testid="ll-title" /></Field>
      <Field name="category" label={t('ll.f.category')} error={error}><select id="ll-cat" name="category" value={v.category} onChange={(e) => set('category', e.target.value)} data-testid="ll-cat">{CATS.map((x) => <option key={x} value={x}>{t(`ll.cat.${x}`)}</option>)}</select></Field>
      <Field name="impact" label={t('ll.f.impact')} error={error}><select id="ll-impact" name="impact" value={v.impact} onChange={(e) => set('impact', e.target.value)} data-testid="ll-impact"><option value="NEGATIVE">{t('ll.negative')}</option><option value="POSITIVE">{t('ll.positive')}</option></select></Field>
      <Field name="whatHappened" label={t('ll.f.what')} error={error} hint={t('ll.u.text')}><textarea id="ll-what" name="whatHappened" rows={3} maxLength={4000} value={v.whatHappened} onChange={(e) => set('whatHappened', e.target.value)} data-testid="ll-what" /></Field>
      <Field name="recommendation" label={t('ll.f.recommendation')} error={error} hint={t('ll.u.text')}><textarea id="ll-rec" name="recommendation" rows={3} maxLength={4000} value={v.recommendation} onChange={(e) => set('recommendation', e.target.value)} data-testid="ll-rec" /></Field>
      <Field name="tags" label={t('ll.f.tags')} error={error} hint={t('ll.u.tags')}><input id="ll-tags" name="tags" maxLength={200} autoComplete="off" value={v.tags} onChange={(e) => set('tags', e.target.value)} data-testid="ll-tags" /></Field>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="ll-save">{busy ? t('saving') : t('save')}</button><button type="button" className="btn" onClick={onClose} data-testid="ll-cancel">{t('cancel')}</button></div>
    </form>
  </Card>;
}

// P715: the benchmarks. The metric filter is sent to the server and kept in the address; the page says how many metrics and closed projects it
// shows and the latest approval; each metric names its unit, and its row opens the projects behind it (project, value, the day approved); the
// table's total counts the distinct projects. The figures are company-wide approved benchmarks (the server reads no project scope).
export function BenchmarkReport() {
  const t = useT('close'); usePageTitle(t('bm.title')); const metric = useSearch().get('metricCode') ?? '';
  const all = useQuery({ queryKey: ['close', 'bm', ''], queryFn: () => read('/benchmarks'), retry: false });
  const code = /^[A-Z0-9_]{2,40}$/.test(metric) ? metric : '';
  const q = useQuery({ queryKey: ['close', 'bm', code], queryFn: () => read(`/benchmarks${qs({ metricCode: code })}`), retry: false, placeholderData: keepPreviousData });
  const metrics = all.data ?? [];
  const fmt = (n) => (n == null ? '—' : String(Math.round(n * 1000) / 1000));
  return <Guard q={q} title={t('bm.title')} permission="kb.benchmark.view">{(rows) => {
    const projects = new Set(rows.flatMap((m) => m.values.map((x) => x.project)));
    const latest = rows.flatMap((m) => m.values.map((x) => x.approvedAt ?? '')).sort().at(-1)?.slice(0, 10);
    const label = code ? metrics.find((m) => m.metricCode === code)?.label ?? code : t('bm.allMetrics');
    return <section className="fin-page fin-masters close-tnc close-bm" aria-labelledby="bm-h" aria-busy={q.isPlaceholderData || undefined} data-testid="close-benchmarks">
      <PageHeader id="bm-h" title={t('bm.title')} subtitle={t('bm.subtitle')} />
      <div className="filters" role="group" aria-label={t('bm.filters')}>
        <label className="field"><span>{t('bm.f.metric')}</span><select id="bm-metric" value={code} onChange={(e) => navigateTo(`/close/benchmarks${qs({ metricCode: e.target.value })}`)} data-testid="bm-metric"><option value="">{t('bm.allMetrics')}</option>{metrics.map((m) => <option key={m.metricCode} value={m.metricCode}>{m.label} ({m.unit})</option>)}</select></label>
        {code && <button type="button" className="btn" onClick={() => navigateTo('/close/benchmarks')} data-testid="bm-clear">{t('tp.clear')}</button>}
      </div>
      <p className="muted" data-testid="bm-scope">{t('bm.scope', { n: rows.length, projects: projects.size, metric: label, latest: latest ?? '—' })}</p>
      {!rows.length ? <EmptyState title={code ? t('bm.noMatch') : t('bm.none')} message={code ? t('bm.noMatchBody') : t('bm.noneBody')} action={code ? <button type="button" className="btn" onClick={() => navigateTo('/close/benchmarks')} data-testid="bm-clear-empty">{t('tp.clear')}</button> : null} />
        : <Card title={t('bm.title')} testid="bm-list"><Scroll label={t('bm.title')}><table className="data-table" data-testid="bm-table">
          <caption className="sr-only">{t('bm.title')}</caption>
          <thead><tr><th scope="col">{t('bm.f.metric')}</th><th scope="col">{t('bm.f.unit')}</th><th scope="col" className="num">{t('bm.f.projects')}</th><th scope="col" className="num">{t('bm.f.min')}</th><th scope="col" className="num">{t('bm.f.median')}</th><th scope="col" className="num">{t('bm.f.max')}</th></tr></thead>
          <tbody>{rows.map((m) => <tr key={m.metricCode} data-testid="bm-row" data-code={m.metricCode}>
            <td data-label={t('bm.f.metric')}><details className="bm-values"><summary data-testid={`bm-open-${m.metricCode}`}><Truncate text={m.label} /></summary><ul className="small" aria-label={t('bm.valuesOf', { label: m.label })}>{m.values.map((x) => <li key={`${x.project}-${x.approvedAt}`} data-testid="bm-value">{x.project}: {fmt(x.value)} {m.unit} · {t('bm.approvedOn', { d: (x.approvedAt ?? '').slice(0, 10) })}</li>)}</ul></details></td>
            <td data-label={t('bm.f.unit')}>{m.unit}</td><td data-label={t('bm.f.projects')} className="num">{m.count}</td><td data-label={t('bm.f.min')} className="num">{fmt(m.min)}</td><td data-label={t('bm.f.median')} className="num">{fmt(m.median)}</td><td data-label={t('bm.f.max')} className="num">{fmt(m.max)}</td>
          </tr>)}</tbody>
          <tfoot><tr data-testid="bm-total"><th scope="row" colSpan={2}>{t('bm.total', { n: rows.length })}</th><td data-label={t('bm.f.projects')} className="num">{projects.size}</td><td colSpan={3} className="small muted">{t('bm.totalBody')}</td></tr></tfoot>
        </table></Scroll></Card>}
    </section>;
  }}</Guard>;
}
