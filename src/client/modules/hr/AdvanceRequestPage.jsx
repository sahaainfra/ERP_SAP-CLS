import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { exp } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import HistoryList from './HistoryList.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import './hr-pages.css';

// Advance Request (HR, part 07.12, FR-02): a salary advance (recovered from salary in instalments by payroll) or a travel or imprest advance (settled against a claim). The manager approves, then HR (salary) or accounts, and the CFO above the limit;
// accounts record the payment and from then the advance is outstanding. A salary advance shows its instalments for payroll.
// P250: what is wrong with the advance is said in a summary before anything is sent (each line moves to its field), with the server's refusals (a salary advance while another is open, the
// limits) and what was typed stays; deleting asks first; withdrawing and cancelling ask their reason, and recording the payment its reference, on the page (not a browser prompt); the history in
// India time; "Read on …" with Refresh; one action at a time.
const IDS = { type: 'ad-f-type', amount: 'ad-f-amount', purpose: 'ad-f-purpose', instalments: 'ad-f-instalments', travelRequestId: 'ad-f-type' };
/** What is wrong with an advance before it is saved: an amount above 0, a purpose of at least 3 characters and, for a salary advance, a whole number of instalments from 1 to 36. Returns { field: code }. */
export function checkAdvance(v) {
  const out = {};
  if (!(Number(v.amount) > 0)) out.amount = 'amount';
  if ((v.purpose ?? '').trim().length < 3) out.purpose = 'purpose';
  if (v.type === 'SALARY') { const n = Number(v.instalments); if (!Number.isInteger(n) || n < 1 || n > 36) out.instalments = 'instalments'; }
  return out;
}
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', DISBURSED: 'ACTIVE', CLOSED: 'CLOSED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
const inr = (n) => (n == null ? '—' : `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export default function AdvanceRequestPage() {
  const t = useT('exp');
  const qc = useQueryClient();
  const params = new URLSearchParams(window.location.search);
  const id = Number(params.get('id')) || null;
  const q = useQuery({ queryKey: ['exp', 'advance', id], queryFn: () => exp.advance(id), enabled: Boolean(id), retry: false });
  const h = useQuery({ queryKey: ['exp', 'advance-history', id], queryFn: () => exp.advanceHistory(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const [v, setV] = useState({ type: params.get('travel') ? 'TRAVEL' : 'SALARY', amount: '', purpose: '', instalments: '1', travelRequestId: params.get('travel') ?? '' });
  const [error, setError] = useState(null); const [rowError, setRowError] = useState(null); const [note, setNote] = useState(null); const loaded = useRef(false); const [mode, setMode] = useState(null);
  // Part 09: one save at a time; the second click of a double click (which can land on the other button once the message above moves) is ignored
  const [busy, setBusy] = useState(''); const busyRef = useRef(false);
  const a = q.data;
  usePageTitle(a ? a.docNo : t('adv.title'));
  useEffect(() => { if (a && !loaded.current) { loaded.current = true; setV({ type: a.type, amount: String(a.amount), purpose: a.purpose, instalments: String(a.instalments), travelRequestId: a.travelRequestId ? String(a.travelRequestId) : '' }); } }, [a]);
  if (id && q.error?.status === 403) return <NoPermission what={t('adv.title')} permission="hr.advance.view" />;
  if (id && q.isPending) return <Skeleton label={t('adv.title')} rows={4} />;
  if (id && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const editable = !id || a.can.edit;
  const body = () => ({ type: v.type, amount: Number(v.amount || 0), purpose: v.purpose.trim(), instalments: v.type === 'SALARY' ? Number(v.instalments || 1) : 1, travelRequestId: v.travelRequestId ? Number(v.travelRequestId) : null });
  const run = async (fn, done, key = 'x', onError = setError) => { if (busyRef.current) return null; busyRef.current = true; setBusy(key); setError(null); setRowError(null); setNote(null); try { const out = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['exp'] }); return out ?? true; } catch (e) { onError(errorInfo(e)); return null; } finally { busyRef.current = false; setBusy(''); } };
  const labels = { type: t('adv.kind'), amount: t('adv.amount'), purpose: t('claim.purpose'), instalments: t('adv.instalments'), travelRequestId: t('adv.forTrip') };
  const save = (submit) => {
    if (busyRef.current) return null;
    const local = checkAdvance(v);
    if (Object.keys(local).length) { setNote(null); setError({ form: t('adv.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`adv.check.${m}`)])) }); return null; }
    return saveNow(submit);
  };
  const saveNow = (submit) => run(async () => { const out = id ? await exp.updateAdvance(id, { ...body(), version: a.rowVersion }) : await exp.createAdvance({ ...body(), submit }); if (id && submit) await exp.advanceAct(id, 'submit'); if (!id) navigateTo(`/expenses/advance?id=${out.id}`, { force: true }); else loaded.current = false; return out; }, submit ? t('adv.sent') : t('adv.saved'), submit ? 'send' : 'save');
  const per = v.type === 'SALARY' && Number(v.amount) > 0 ? Number(v.amount) / Math.max(1, Number(v.instalments || 1)) : null;
  return (
    <section aria-labelledby="ad-title" data-testid="advance" data-status={a?.status ?? 'NEW'} className="hr-cls hr-workspace">
      <PageHeader id="ad-title" title={a ? <>{a.docNo} <StatusBadge status={TONE[a.status]} label={t(`ast.${a.status}`)} /></> : t('adv.title')} />
      {a && <AsOf query={q} t={t} testid="ad-asof" />}
      {rowError?.form && !mode && <p className="field-error" role="alert" data-testid="ad-error">{rowError.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="ad-note">{note}</p>}
      <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} data-testid="ad-form" aria-label={t('adv.title')}>
        <div className="hr-full" data-testid="ad-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.amount, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="ad-summary" /></div>
        <Field label={t('adv.kind')} name="type" error={error}><select id={IDS.type} value={v.type} disabled={!editable} onChange={(e) => setV({ ...v, type: e.target.value })} data-testid="ad-type">{['SALARY', 'TRAVEL', 'IMPREST'].map((k) => <option key={k} value={k}>{t(`atype.${k}`)}</option>)}</select></Field>
        <Field label={t('adv.amount')} name="amount" error={error}><input id={IDS.amount} type="number" min="1" step="0.01" value={v.amount} disabled={!editable} onChange={(e) => setV({ ...v, amount: e.target.value })} required data-testid="ad-amount" /></Field>
        <Field label={t('claim.purpose')} name="purpose" error={error}><textarea id={IDS.purpose} rows="2" value={v.purpose} maxLength={300} disabled={!editable} onChange={(e) => setV({ ...v, purpose: e.target.value })} required data-testid="ad-purpose" /></Field>
        {v.type === 'SALARY' && <Field label={t('adv.instalments')} name="instalments" error={error} hint={per ? t('adv.perInstalment', { amount: inr(per) }) : t('adv.recoveredFromSalary')}><input id={IDS.instalments} type="number" min="1" max="36" step="1" value={v.instalments} disabled={!editable} onChange={(e) => setV({ ...v, instalments: e.target.value })} data-testid="ad-instalments" /></Field>}
        {v.type !== 'SALARY' && <p className="muted small">{t('adv.settled')}</p>}
        {v.travelRequestId && <p className="muted small">{t('adv.forTrip')}: <Link to={`/expenses/travel?id=${v.travelRequestId}`}>#{v.travelRequestId}</Link></p>}
        {editable && <ActionBar><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="ad-save"><Truncate text={busy === 'save' ? t('claim.working') : t('act.saveDraft')} /></button><button type="button" className="btn btn-primary" onClick={() => save(true)} disabled={Boolean(busy)} aria-busy={busy === 'send'} data-testid="ad-send"><Truncate text={busy === 'send' ? t('claim.working') : t('act.saveSend')} /></button></ActionBar>}
      </form>
      {a && (
        <>
          <dl className="op-figures" data-testid="ad-figures"><div><dt><Truncate text={t('adv.amount')} lines={2} /></dt><dd>{inr(a.amount)}</dd></div><div><dt><Truncate text={t('claim.outstanding')} lines={2} /></dt><dd data-testid="ad-outstanding">{inr(a.outstanding)}</dd></div><div><dt><Truncate text={t('adv.paidOn')} lines={2} /></dt><dd>{a.disbursedAt ?? '—'}{a.disbursedRef ? ` · ${a.disbursedRef}` : ''}</dd></div></dl>
          {a.recoveries?.length > 0 && <><h2><Truncate text={t('adv.recoveries')} lines={2} /></h2><ul className="mdm-list" data-testid="ad-recoveries">{a.recoveries.map((r) => <li key={r.id}>{t(`rec.${r.kind}`)} · {r.dueMonth ?? r.doneOn} · {inr(r.amount)} · {t(`recst.${r.status}`)}</li>)}</ul></>}
          {mode && (
            <ReasonPanel title={t(mode === 'disburse' ? 'adv.markPaid' : `act.${mode}`)} label={mode === 'disburse' ? t('claim.payRef') : t('act.why')} min={mode === 'disburse' ? 2 : 5} multiline={mode !== 'disburse'} short={t(mode === 'disburse' ? 'claim.refShort' : 'claim.reasonShort')}
              go={t(mode === 'disburse' ? 'adv.markPaid' : `act.${mode}`)} working={t('claim.working')} close={t('act.close')} busy={Boolean(busy)} error={rowError?.form}
              onSend={async (text) => Boolean(await run(() => exp.advanceAct(id, mode, mode === 'disburse' ? { reference: text } : { reason: text }), t(mode === 'disburse' ? 'adv.paidNote' : `adv.${mode}Note`), mode, setRowError))} onClose={() => { setMode(null); setRowError(null); }} testid="ad-reason" />
          )}
          <div className="actions-row no-print" data-testid="ad-actions">
            {a.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { if (window.confirm(t('adv.deleteAsk', { no: a.docNo }))) run(async () => { await exp.removeAdvance(id); navigateTo('/expenses?tab=advances', { force: true }); }, null, 'delete', setRowError); }} data-testid="ad-delete"><Truncate text={t('act.delete')} /></button>}
            {a.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('withdraw'); }} data-testid="ad-withdraw"><Truncate text={t('act.withdraw')} /></button>}
            {a.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('cancel'); }} data-testid="ad-cancel"><Truncate text={t('act.cancel')} /></button>}
            {a.can.disburse && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('disburse'); }} data-testid="ad-disburse"><Truncate text={t('adv.markPaid')} /></button>}
            {a.can.print && <a className="btn" href={`/api/v1/hr/advances/${id}/print`} target="_blank" rel="noreferrer"><Truncate text={t('act.print')} /></a>}
          </div>
        </>
      )}
      {h.isPending && <Skeleton rows={2} />}
      {h.isError && h.error?.status !== 403 && <ErrorState error={h.error} onRetry={h.refetch} />}
      <HistoryList data={h.data} title={t('act.history')} testid="ad-history" />
      <p className="small hr-links"><Link to="/expenses"><Truncate text={t('my.title')} /></Link></p>
    </section>
  );
}
