import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { DiscussionTab } from '../../platform/collab/CollabTabs.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { BASELINE_TONE, REVISIONS, fetchPlanFile, fmtDate, pl } from './api.js';
import { checkBaseline } from './checks.js';
import { SchedulePicker, useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, whenIST } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useFlagOn } from '../../platform/shell/api.js';

// Baselines (part 13.03, FR-01, FR-02): the frozen pictures of the programme. The list, and one baseline with its approval (project manager, then project director), its change against the baseline it
// revises, its comparison with the programme of today and the other baselines of the project. An approved baseline is never changed: a revision is a new baseline with its kind and reason.
// P376: the list's filters, sort and page in the address with named phone cards (a yes/no column took the list down when a baseline was current); one baseline read in India time with Refresh and its
// history in India time; a new baseline, an edit and a revision checked before sending (the schedule, a name of 3 to 200, a reason of 5 to 1000, a summary up to 2000, a reference up to 80, the kind of a
// revision) in a summary linked to the field with the values kept; sending for approval and deleting asked first; withdrawing and cancelling ask why on the page (a dismissed browser prompt sent nothing
// and said nothing); print and the MS Project, Primavera P6 and XER files saying they are working and what went wrong (print failed silently, a file said only that it failed); the variance a link;
// one action at a time; tables with row headers in labelled regions; 44 px targets. The approval (project manager, then project director), the frozen copy, the variance and the file formats stay the
// server's: what it reads and writes is MS Project XML, Primavera P6 XML and XER, nothing more is claimed.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const items = (error, fields, label, first) => Object.entries(error?.fields ?? {}).map(([k, m]) => [fields[k] ?? first, label[k] ?? k, m]);
const slug = (s) => String(s).replace(/[^A-Za-z0-9_-]+/g, '-');
const signed = (n) => (n == null ? '—' : n > 0 ? `+${n}` : String(n));

function NewBaseline({ t, onDone, onClose }) {
  const [projectId, setProjectId] = useState(null); const [scheduleId, setScheduleId] = useState(null);
  const [f, setF] = useState({ name: '', revisionType: 'EOT', reason: '', changeSummary: '', referenceNo: '' }); const act = useAct('plan'); const { error, busy } = act;
  const bq = useQuery({ queryKey: ['plan', 'baselines-of', projectId], queryFn: () => pl.baselinesOf(projectId), enabled: Boolean(projectId), retry: false });
  const revision = (bq.data?.rows ?? []).some((b) => b.status === 'APPROVED'); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const label = { scheduleId: t('f.schedule'), projectId: t('f.project'), name: t('f.name'), revisionType: t('bl.kind'), referenceNo: t('bl.reference'), reason: t('f.reason'), changeSummary: t('bl.changeSummary') };
  const FIELD = { scheduleId: 'bl-schedule', projectId: 'bl-project', name: 'bl-name', revisionType: 'bl-kind', referenceNo: 'bl-ref', reason: 'bl-reason', changeSummary: 'bl-summary' };
  const save = async (e) => {
    e.preventDefault();
    const bad = checkBaseline({ ...f, scheduleId }); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const b = await act.run('create', () => pl.createBaseline({ scheduleId, name: f.name.trim(), revisionType: revision ? f.revisionType : 'ORIGINAL', reason: f.reason.trim(), changeSummary: f.changeSummary.trim() || null, referenceNo: f.referenceNo.trim() || null }), null);
    if (b && b !== true) onDone(b);
  };
  return (
    <form className="mdm-panel pl-params" onSubmit={save} data-testid="bl-form" aria-label={t('bl.new')} noValidate>
      <h2>{t('bl.new')}</h2>
      <FormSummary title={error?.form ?? ''} items={items(error, FIELD, label, 'bl-name')} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bl-error" />
      <SchedulePicker projectId={projectId} scheduleId={scheduleId} onProject={(v) => { setProjectId(v); setScheduleId(null); }} onSchedule={setScheduleId} testId="bl" />
      {bq.data && !bq.data.canCreate && <p className="field-error" role="alert" data-testid="bl-open">{t('bl.oneOpen')}</p>}
      <div className="form-grid">
        <Field label={t('f.name')} name="name"><input id="bl-name" value={f.name} onChange={(e) => set('name', e.target.value)} required maxLength={200} aria-invalid={Boolean(error?.fields?.name)} data-testid="bl-name" /></Field>
        <Field label={t('bl.kind')} name="revisionType">{revision
          ? <select id="bl-kind" value={f.revisionType} onChange={(e) => set('revisionType', e.target.value)} data-testid="bl-kind">{REVISIONS.map((k) => <option key={k} value={k}>{t(`bl.kind.${k}`)}</option>)}</select>
          : <input id="bl-kind" value={t('bl.kind.ORIGINAL')} readOnly data-testid="bl-kind" />}</Field>
        <Field label={t('bl.reference')} name="referenceNo"><input id="bl-ref" value={f.referenceNo} onChange={(e) => set('referenceNo', e.target.value)} maxLength={80} data-testid="bl-ref" /></Field>
      </div>
      <Field label={t('f.reason')} name="reason"><textarea id="bl-reason" value={f.reason} onChange={(e) => set('reason', e.target.value)} required maxLength={1000} rows={2} aria-invalid={Boolean(error?.fields?.reason)} data-testid="bl-reason" /></Field>
      {revision && <Field label={t('bl.changeSummary')} name="changeSummary"><textarea id="bl-summary" value={f.changeSummary} onChange={(e) => set('changeSummary', e.target.value)} maxLength={2000} rows={2} data-testid="bl-summary" /></Field>}
      <p className="muted">{t('bl.newHint')}</p>
      <div className="actions"><button type="button" className="btn" onClick={onClose} data-testid="bl-form-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="bl-save">{busy === 'create' ? t('cls.working') : t('bl.create')}</button></div>
    </form>
  );
}

/** The spread of the finish variances: one series, so one colour; the count is written on every bar. */
function Buckets({ t, buckets }) {
  const max = Math.max(1, ...buckets.map((b) => b.n)); const W = 420; const rowH = 26;
  return (
    <svg width={W} height={buckets.length * rowH} role="img" aria-label={t('var.chartSpread')} data-testid="var-buckets" className="pl-svg">
      {buckets.map((b, i) => (
        <g key={b.key}><title>{`${t(`var.bucket.${b.key}`)}: ${b.n}`}</title>
          <text x={150} y={i * rowH + 17} fontSize="12" textAnchor="end" fill="var(--erp-color-text-secondary)">{t(`var.bucket.${b.key}`)}</text>
          <rect x={158} y={i * rowH + 6} width={Math.max(b.n ? 3 : 0, ((W - 200) * b.n) / max)} height={rowH - 12} rx="3" fill="var(--erp-chart-1)" />
          <text x={164 + ((W - 200) * b.n) / max} y={i * rowH + 17} fontSize="12" fill="var(--erp-color-text-primary)">{b.n}</text>
        </g>
      ))}
    </svg>
  );
}
export { Buckets };

function Baseline({ t, id, onGone }) {
  const xer29 = useFlagOn('ff.fixes.pack29'); // PACK-29 (D-876): the XER file
  const q = useQuery({ queryKey: ['plan', 'baseline', id], queryFn: () => pl.baseline(id), retry: false });
  const hq = useQuery({ queryKey: ['plan', 'baseline-history', id], queryFn: () => pl.baselineHistory(id), enabled: q.isSuccess, retry: false });
  const oq = useQuery({ queryKey: ['plan', 'baselines-of', q.data?.projectId], queryFn: () => pl.baselinesOf(q.data.projectId), enabled: q.isSuccess, retry: false });
  const vq = useQuery({ queryKey: ['plan', 'variance', id, 'summary'], queryFn: () => pl.variance(id, 'pageSize=25'), enabled: q.isSuccess, retry: false });
  const act = useAct('plan'); const { error, note, busy } = act; const [at, setAt] = useState(null); const [edit, setEdit] = useState(null); const [rev, setRev] = useState(null); const [talk, setTalk] = useState(false);
  usePageTitle(q.data ? `${q.data.docNo} · ${t('bl.title')}` : t('bl.title'));
  if (q.error?.status === 403) return <NoPermission what={t('bl.title')} permission="plan.baseline.view" />;
  if (q.isPending) return <Skeleton label={t('bl.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const b = q.data; const can = b.can; const c = b.change ?? {};
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const label = { name: t('f.name'), revisionType: t('bl.kind'), referenceNo: t('bl.reference'), reason: t('f.reason'), changeSummary: t('bl.changeSummary'), eotAwardId: t('bl.eotAward'), scheduleId: t('f.schedule') };
  const EDIT = { name: 'bl-edit-name', referenceNo: 'bl-edit-ref', reason: 'bl-edit-reason', changeSummary: 'bl-edit-summary' };
  const AMEND = { revisionType: 'bl-amend-kind', eotAwardId: 'bl-amend-eot', referenceNo: 'bl-amend-ref', reason: 'bl-amend-reason', changeSummary: 'bl-amend-summary', name: 'bl-amend-reason', scheduleId: 'bl-amend-kind' };
  const summary = (where, fields, first, testid) => at === where && <FormSummary title={error?.form ?? ''} items={items(error, fields, label, first)} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} />;
  const saveEdit = async (e) => {
    e.preventDefault(); setAt('edit');
    const bad = checkBaseline(edit, { edit: true }); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('edit', () => pl.updateBaseline(b.id, { name: edit.name.trim(), reason: edit.reason.trim(), changeSummary: edit.changeSummary.trim() || null, referenceNo: edit.referenceNo.trim() || null, ...(edit.refresh ? { refresh: true } : {}), rowVersion: b.rowVersion }), t('bl.saved'), 'edit')) setEdit(null);
  };
  const saveRev = async (e) => {
    e.preventDefault(); setAt('amend');
    const bad = checkBaseline(rev, { amend: true }); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const n = await run('amend', () => pl.baselineAct(b.id, 'amend', { revisionType: rev.revisionType, reason: rev.reason.trim(), changeSummary: rev.changeSummary.trim() || null, ...(rev.revisionType === 'EOT' && rev.eotAwardId ? { eotAwardId: rev.eotAwardId } : { referenceNo: rev.referenceNo.trim() || null }) }), null, 'amend');
    if (n && n.id) { setRev(null); navigateTo(`/plan/baselines?id=${n.id}`); }
  };
  const asked = { withdraw: [t('act.withdraw'), t('act.withdrawn')], cancel: [t('act.cancel'), t('act.cancelled')] }[act.asking];
  const askSend = async (reason) => Boolean(await act.run(act.asking, () => pl.baselineAct(b.id, act.asking, { reason }), asked[1], act.setAskError));
  const why = (k) => { setAt(null); act.reason(k); };
  return (
    <div data-testid="bl-object" data-status={b.status} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="bl-h" title={<>{b.docNo} · {b.name} <StatusBadge status={BASELINE_TONE[b.status]} label={t(`st.${b.status}`)} /> {b.current && <span className="chip" data-testid="bl-current">{t('bl.current')}</span>}</>} meta={<Link to="/plan/baselines">{t('bl.back')}</Link>} />
      <AsOf query={q} t={t} testid="bl-asof" />
      <dl className="kv" data-testid="bl-figures">
        <div><dt>{t('f.project')}</dt><dd>{b.projectCode} · {b.projectName}</dd></div><div><dt>{t('bl.revision')}</dt><dd>{b.baselineNo} · {t(`bl.kind.${b.revisionType}`)}</dd></div>
        <div><dt>{t('f.schedule')}</dt><dd><Link to={`/plan/activities?scheduleId=${b.scheduleId}`}>{b.scheduleDocNo} v{b.scheduleVersionNo}</Link> · {t(`st.${b.scheduleStatus}`)}</dd></div>
        <div><dt>{t('f.start')}</dt><dd>{fmtDate(b.startDate)}</dd></div><div><dt>{t('f.finish')}</dt><dd data-testid="bl-finish">{fmtDate(b.finishDate)}</dd></div><div><dt>{t('f.activities')}</dt><dd>{b.activities}</dd></div>
        <div><dt>{t('f.critical')}</dt><dd>{b.critical}</dd></div><div><dt>{t('bl.links')}</dt><dd>{b.links}</dd></div>{b.referenceNo && <div><dt>{t('bl.reference')}</dt><dd>{b.referenceNo}{b.eotAward ? ` · ${t('bl.eotAwardOption', { claim: b.eotAward.claimNo ?? b.eotAward.claimDocNo, days: b.eotAward.days })}` : ''}</dd></div>}
        <div><dt>{t('bl.preparedBy')}</dt><dd>{b.requestedBy ?? '—'}</dd></div>{b.approvedAt && <div><dt>{t('bl.approvedBy')}</dt><dd>{b.approvedBy} · {whenIST(b.approvedAt)}</dd></div>}
      </dl>
      <p><strong>{t('f.reason')}:</strong> {b.reason}</p>
      {b.changeSummary && <p data-testid="bl-change-summary"><strong>{t('bl.changeSummary')}:</strong> {b.changeSummary}</p>}
      {b.status === 'APPROVED' && <p className="muted" data-testid="bl-frozen">{t('bl.frozen')}</p>}
      {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bl-error" />}
      {note && <p className="mdm-banner" role="status" data-testid="bl-note">{note}</p>}
      <div className="actions-row no-print">
        {can.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={Boolean(edit)} onClick={() => { setAt('edit'); act.setError(null); setEdit(edit ? null : { name: b.name, reason: b.reason, changeSummary: b.changeSummary ?? '', referenceNo: b.referenceNo ?? '', refresh: false }); }} data-testid="bl-edit">{t('bl.edit')}</button>}
        {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('bl.sendAsk', { no: b.docNo, finish: fmtDate(b.finishDate) }))) run('submit', () => pl.baselineAct(b.id, 'submit'), t('act.sent')); }} data-testid="bl-submit">{w('submit', t('act.submit'))}</button>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('withdraw')} data-testid="bl-withdraw">{t('act.withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('cancel')} data-testid="bl-cancel">{t('act.cancel')}</button>}
        {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('bl.deleteAsk')) && await run('delete', () => pl.removeBaseline(b.id), null)) onGone(); }} data-testid="bl-delete">{w('delete', t('bl.delete'))}</button>}
        {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={Boolean(rev)} onClick={() => { setAt('amend'); act.setError(null); setRev(rev ? null : { revisionType: 'EOT', reason: '', changeSummary: '', referenceNo: '' }); }} data-testid="bl-amend">{t('bl.revise')}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run('print', () => fetchPlanFile(`/baselines/${b.id}/print`, { open: true, name: `${slug(b.docNo)}.html`, t }), null)} data-testid="bl-print">{w('print', t('act.print'))}</button>}
        {can.export && ['msp', 'p6', ...(xer29 ? ['xer'] : [])].map((f) => <button key={f} type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `file-${f}`} onClick={() => run(`file-${f}`, () => fetchPlanFile(`/baselines/${b.id}/exchange?format=${f}`, { name: f === 'xer' ? `${slug(b.docNo)}.xer` : `${slug(b.docNo)}-${f}.xml`, t }), t('bl.fileSaved'))} data-testid={`bl-file-${f}`}>{w(`file-${f}`, t(`bl.file.${f}`))}</button>)}
        <button type="button" className="btn" onClick={() => setTalk(!talk)} aria-expanded={talk} data-testid="bl-discuss">{t('act.discussion')}</button>
        <span className="hr-links"><Link to={`/plan/variance?baselineId=${b.id}`} data-testid="bl-variance">{t('var.title')}</Link>{b.workflowInstanceId && <> · <Link to={`/workflow/instance?id=${b.workflowInstanceId}`}>{t('act.approval')}</Link></>}</span>
      </div>
      {asked && <ReasonPanel title={`${asked[0]}: ${b.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
        onSend={askSend} onClose={act.stop} testid="bl-reason-panel" />}
      {talk && <div className="mdm-panel" data-testid="bl-discussion"><DiscussionTab entity="plan_baseline" id={b.id} /></div>}
      {edit && (
        <form className="mdm-panel pl-params" onSubmit={saveEdit} data-testid="bl-edit-form" aria-label={t('bl.edit')} noValidate>
          {summary('edit', EDIT, 'bl-edit-name', 'bl-edit-error')}
          <div className="form-grid">
            <Field label={t('f.name')} name="name"><input id="bl-edit-name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required maxLength={200} data-testid="bl-edit-name" /></Field>
            <Field label={t('bl.reference')} name="referenceNo"><input id="bl-edit-ref" value={edit.referenceNo} onChange={(e) => setEdit({ ...edit, referenceNo: e.target.value })} maxLength={80} data-testid="bl-edit-ref" /></Field>
          </div>
          <Field label={t('f.reason')} name="reason"><textarea id="bl-edit-reason" value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} required maxLength={1000} rows={2} data-testid="bl-edit-reason" /></Field>
          <Field label={t('bl.changeSummary')} name="changeSummary"><textarea id="bl-edit-summary" value={edit.changeSummary} onChange={(e) => setEdit({ ...edit, changeSummary: e.target.value })} maxLength={2000} rows={2} data-testid="bl-edit-summary" /></Field>
          <label className="pl-check"><input type="checkbox" checked={edit.refresh} onChange={(e) => setEdit({ ...edit, refresh: e.target.checked })} data-testid="bl-edit-refresh" /> {t('bl.refresh')}</label>
          <div className="actions"><button type="button" className="btn" onClick={() => { setEdit(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'edit'} data-testid="bl-edit-save">{w('edit', t('act.save'))}</button></div>
        </form>
      )}
      {rev && (
        <form className="mdm-panel pl-params" onSubmit={saveRev} data-testid="bl-amend-form" aria-label={t('bl.revise')} noValidate>
          <h2>{t('bl.revise')}</h2><p className="muted">{t('bl.reviseHint')}</p>
          {summary('amend', AMEND, 'bl-amend-reason', 'bl-amend-error')}
          <div className="form-grid">
            <Field label={t('bl.kind')} name="revisionType"><select id="bl-amend-kind" value={rev.revisionType} onChange={(e) => setRev({ ...rev, revisionType: e.target.value })} data-testid="bl-amend-kind">{REVISIONS.map((k) => <option key={k} value={k}>{t(`bl.kind.${k}`)}</option>)}</select></Field>
            {rev.revisionType === 'EOT' && (b.eotAwards?.length ?? 0) > 0 && <Field label={t('bl.eotAward')} name="eotAwardId" hint={t('bl.eotAwardHint')}><select id="bl-amend-eot" value={rev.eotAwardId ?? ''} onChange={(e) => setRev({ ...rev, eotAwardId: e.target.value ? Number(e.target.value) : null })} data-testid="bl-amend-eot"><option value="">{t('bl.eotAwardNone')}</option>{b.eotAwards.map((a) => <option key={a.id} value={a.id}>{t('bl.eotAwardOption', { claim: a.claimNo ?? a.claimDocNo, days: a.days })}</option>)}</select></Field>}
            {!(rev.revisionType === 'EOT' && rev.eotAwardId) && <Field label={t('bl.reference')} name="referenceNo"><input id="bl-amend-ref" value={rev.referenceNo} onChange={(e) => setRev({ ...rev, referenceNo: e.target.value })} maxLength={80} data-testid="bl-amend-ref" /></Field>}
          </div>
          <Field label={t('f.reason')} name="reason"><textarea id="bl-amend-reason" value={rev.reason} onChange={(e) => setRev({ ...rev, reason: e.target.value })} required maxLength={1000} rows={2} data-testid="bl-amend-reason" /></Field>
          <Field label={t('bl.changeSummary')} name="changeSummary"><textarea id="bl-amend-summary" value={rev.changeSummary} onChange={(e) => setRev({ ...rev, changeSummary: e.target.value })} maxLength={2000} rows={2} data-testid="bl-amend-summary" /></Field>
          <div className="actions"><button type="button" className="btn" onClick={() => { setRev(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'amend'} data-testid="bl-amend-save">{w('amend', t('bl.reviseCreate'))}</button></div>
        </form>
      )}
      {b.previousDocNo && (
        <div className="mdm-panel" data-testid="bl-change">
          <h2>{t('bl.against', { d: b.previousDocNo })}</h2>
          <dl className="kv">
            <div><dt>{t('bl.finishMoves')}</dt><dd data-testid="bl-change-finish">{fmtDate(c.baselineFinish)} → {fmtDate(c.finish)} ({t('var.days', { n: signed(c.finishVar ?? 0) })})</dd></div>
            <div><dt>{t('var.added')}</dt><dd>{c.added ?? 0}</dd></div><div><dt>{t('var.removed')}</dt><dd>{c.removed ?? 0}</dd></div><div><dt>{t('var.changed')}</dt><dd>{c.changed ?? 0}</dd></div>
            <div><dt>{t('var.slipped')}</dt><dd>{c.slipped ?? 0}</dd></div><div><dt>{t('var.criticalSlipped')}</dt><dd>{c.criticalSlipped ?? 0}</dd></div><div><dt>{t('bl.linksChanged')}</dt><dd>+{c.linksAdded ?? 0} / −{c.linksRemoved ?? 0}</dd></div>
          </dl>
          {(c.top ?? []).length > 0 && (
            <div className="table-scroll" role="region" aria-label={t('bl.topSlips')} tabIndex={0}><table className="data-table"><caption>{t('bl.topSlips')}</caption><thead><tr><th scope="col">{t('f.code')}</th><th scope="col">{t('f.activity')}</th><th scope="col" className="num">{t('var.finishVar')}</th><th scope="col">{t('f.critical')}</th></tr></thead>
              <tbody>{c.top.map((x) => <tr key={x.code}><th scope="row">{x.code}</th><td>{x.name}</td><td className="num">{signed(x.finishVar)}</td><td>{x.critical ? t('var.yes') : ''}</td></tr>)}</tbody></table></div>
          )}
        </div>
      )}
      <div className="mdm-panel" data-testid="bl-compare">
        <h2>{t('bl.compare')}</h2>
        {vq.isPending ? <Skeleton label={t('bl.compare')} rows={2} /> : vq.isError ? <ErrorState error={vq.error} onRetry={vq.refetch} /> : (
          <>
            <p className="muted">{t('bl.compareWith', { d: vq.data.against.label })}{vq.data.against.needsCalc ? ` · ${t('act.needsCalc')}` : ''}</p>
            <dl className="kv">
              <div><dt>{t('var.baselineFinish')}</dt><dd>{fmtDate(vq.data.summary.baselineFinish)}</dd></div><div><dt>{t('var.currentFinish')}</dt><dd>{fmtDate(vq.data.summary.currentFinish)}</dd></div>
              <div><dt>{t('var.finishVar')}</dt><dd data-testid="bl-compare-var">{t('var.days', { n: signed(vq.data.summary.finishVar) })}</dd></div><div><dt>{t('var.slipped')}</dt><dd>{vq.data.summary.slipped}</dd></div><div><dt>{t('var.criticalSlipped')}</dt><dd>{vq.data.summary.criticalSlipped}</dd></div>
            </dl>
            <Buckets t={t} buckets={vq.data.summary.buckets} />
            <p><Link to={`/plan/variance?baselineId=${b.id}`}>{t('bl.fullReport')}</Link></p>
          </>
        )}
      </div>
      {(oq.data?.rows ?? []).length > 1 && (
        <div className="table-scroll" role="region" aria-label={t('bl.ofProject')} tabIndex={0}><table className="data-table" data-testid="bl-others"><caption>{t('bl.ofProject')}</caption>
          <thead><tr><th scope="col">{t('bl.docNo')}</th><th scope="col">{t('bl.revision')}</th><th scope="col">{t('bl.kind')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('f.finish')}</th></tr></thead>
          <tbody>{oq.data.rows.map((x) => <tr key={x.id} aria-current={x.id === b.id ? 'true' : undefined}><th scope="row">{x.id === b.id ? x.docNo : <Link to={`/plan/baselines?id=${x.id}`}>{x.docNo}</Link>}{x.current ? ` · ${t('bl.current')}` : ''}</th><td>{x.baselineNo}</td><td>{t(`bl.kind.${x.revisionType}`)}</td><td>{t(`st.${x.status}`)}</td><td>{fmtDate(x.finishDate)}</td></tr>)}</tbody></table></div>
      )}
      {hq.data && (hq.data.approvals.length > 0 || hq.data.audit.length > 0) && (
        <div className="table-scroll" role="region" aria-label={t('bl.history')} tabIndex={0}><table className="data-table" data-testid="bl-history"><caption>{t('bl.history')}</caption>
          <thead><tr><th scope="col">{t('bl.when')}</th><th scope="col">{t('bl.who')}</th><th scope="col">{t('bl.what')}</th><th scope="col">{t('bl.note')}</th></tr></thead>
          <tbody>{[...hq.data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, note: a.reason })), ...hq.data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, note: a.comment }))].sort((x, y) => String(x.at).localeCompare(String(y.at))).map((h, i) => <tr key={i}><th scope="row">{whenIST(h.at)}</th><td>{h.who}</td><td>{h.what}</td><td>{h.note ?? ''}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}

export default function BaselinesPage() {
  const t = useT('plan');
  const sp = useSearch(); const id = Number(sp.get('id')) || null;
  const qc = useQueryClient(); const session = useSession(); const perms = session.data?.permissions ?? []; const [adding, setAdding] = useState(false);
  usePageTitle(t('bl.title'));
  if (id) return <section aria-labelledby="bl-h" data-testid="plan-baselines" className="hr-cls bd-pages"><Baseline key={id} t={t} id={id} onGone={() => navigateTo('/plan/baselines')} /></section>;
  return (
    <section aria-labelledby="bl-h" data-testid="plan-baselines" className="hr-cls bd-pages">
      <PageHeader id="bl-h" srOnly title={t('bl.title')} />
      <div className="actions-row no-print">
        {perms.includes('plan.baseline.create') && <button type="button" className="btn btn-primary" onClick={() => setAdding(!adding)} aria-expanded={adding} data-testid="bl-new">{t('bl.new')}</button>}
        <span className="hr-links"><Link to="/plan/variance" data-testid="bl-to-variance">{t('var.title')}</Link></span>
      </div>
      {adding && <NewBaseline t={t} onClose={() => setAdding(false)} onDone={(b) => { qc.invalidateQueries({ queryKey: ['plan'] }); navigateTo(`/plan/baselines?id=${b.id}`); }} />}
      <ListReport listCode="plan.baselines" endpoint="/plan/baselines" title={t('bl.title')} session={session.data} address rowHref={(r) => `/plan/baselines?id=${r.id}`} onOpen={(r) => navigateTo(`/plan/baselines?id=${r.id}`)}
        cardFields={['docNo', 'project', 'status', 'baselineNo', 'finishDate']} statusKey="status"
        empty={{ title: t('bl.emptyTitle'), text: t('bl.emptyBody') }} />
    </section>
  );
}
