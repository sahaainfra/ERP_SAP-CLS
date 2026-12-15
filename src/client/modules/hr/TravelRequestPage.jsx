import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, exp } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import HistoryList from './HistoryList.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import './hr-pages.css';

// Travel Request (HR, part 07.12, FR-01): the purpose of a trip, the project, from and to, the dates, the mode, the estimated cost and the advance wanted. The manager approves, then the project manager (the department head when there is no
// project). An approved request is the basis of a travel advance and of the claim for the trip.
// P249: what is wrong with the trip is said in a summary before anything is sent (each line moves to its field), with the server's refusals, and what was typed stays; deleting asks first;
// withdrawing and cancelling ask their reason on the page (not a browser prompt); the history in India time; "Read on …" with Refresh; one action at a time.
const IDS = { purpose: 'tr-f-purpose', projectId: 'tr-project', fromPlace: 'tr-f-from', toPlace: 'tr-f-to', startDate: 'tr-f-start', endDate: 'tr-f-end', mode: 'tr-f-mode', estCost: 'tr-f-cost', advance: 'tr-f-advance' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** What is wrong with a travel request before it is saved (the server's own rules): a purpose, from and to, the dates in order, an estimated cost from 0 and an advance not above it. Returns { field: code }. */
export function checkTravel(v) {
  const out = {};
  if ((v.purpose ?? '').trim().length < 3) out.purpose = 'purpose';
  if ((v.fromPlace ?? '').trim().length < 2) out.fromPlace = 'place';
  if ((v.toPlace ?? '').trim().length < 2) out.toPlace = 'place';
  if (!DAY.test(v.startDate ?? '')) out.startDate = 'date';
  if (!DAY.test(v.endDate ?? '')) out.endDate = 'date';
  else if (!out.startDate && v.endDate < v.startDate) out.endDate = 'order';
  if (String(v.estCost ?? '').trim() === '' || !(Number(v.estCost) >= 0)) out.estCost = 'cost';
  if (String(v.advance ?? '').trim() !== '' && !(Number(v.advance) >= 0)) out.advance = 'amount';
  else if (!out.estCost && Number(v.advance || 0) > Number(v.estCost)) out.advance = 'advance';
  return out;
}
const MODES = ['TRAIN', 'BUS', 'FLIGHT', 'CAR', 'BIKE', 'SITE_VEHICLE', 'OTHER'];
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', CLOSED: 'CLOSED' };
export default function TravelRequestPage() {
  const t = useT('exp');
  const qc = useQueryClient();
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  const q = useQuery({ queryKey: ['exp', 'travel', id], queryFn: () => exp.travel(id), enabled: Boolean(id), retry: false });
  const h = useQuery({ queryKey: ['exp', 'travel-history', id], queryFn: () => exp.travelHistory(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const [v, setV] = useState({ purpose: '', fromPlace: '', toPlace: '', startDate: dayIST(3), endDate: dayIST(4), mode: 'TRAIN', estCost: '', advance: '', projectId: '' });
  const [error, setError] = useState(null); const [rowError, setRowError] = useState(null); const [note, setNote] = useState(null); const loaded = useRef(false); const [mode, setMode] = useState(null);
  // Part 09: one save at a time; the second click of a double click (which can land on the other button once the message above moves) is ignored
  const [busy, setBusy] = useState(''); const busyRef = useRef(false);
  const r = q.data;
  usePageTitle(r ? r.docNo : t('travel.title'));
  useEffect(() => { if (r && !loaded.current) { loaded.current = true; setV({ purpose: r.purpose, fromPlace: r.fromPlace, toPlace: r.toPlace, startDate: r.startDate, endDate: r.endDate, mode: r.mode, estCost: String(r.estCost), advance: r.advance ? String(r.advance) : '', projectId: r.projectId ? String(r.projectId) : '' }); } }, [r]);
  if (id && q.error?.status === 403) return <NoPermission what={t('travel.title')} permission="hr.travel_request.view" />;
  if (id && q.isPending) return <Skeleton label={t('travel.title')} rows={4} />;
  if (id && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const editable = !id || r.can.edit;
  const body = () => ({ purpose: v.purpose.trim(), fromPlace: v.fromPlace.trim(), toPlace: v.toPlace.trim(), startDate: v.startDate, endDate: v.endDate, mode: v.mode, estCost: Number(v.estCost || 0), advance: Number(v.advance || 0), projectId: v.projectId ? Number(v.projectId) : null });
  const run = async (fn, done, key = 'x', onError = setError) => { if (busyRef.current) return null; busyRef.current = true; setBusy(key); setError(null); setRowError(null); setNote(null); try { const out = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['exp'] }); return out ?? true; } catch (e) { onError(errorInfo(e)); return null; } finally { busyRef.current = false; setBusy(''); } };
  const labels = { purpose: t('claim.purpose'), projectId: t('claim.project'), fromPlace: t('travel.fromPlace'), toPlace: t('travel.toPlace'), startDate: t('travel.start'), endDate: t('travel.end'), mode: t('travel.mode'), estCost: t('travel.estCost'), advance: t('travel.advance') };
  const save = (submit) => {
    if (busyRef.current) return null;
    const local = checkTravel(v);
    if (Object.keys(local).length) { setNote(null); setError({ form: t('travel.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`travel.check.${m}`)])) }); return null; }
    return saveNow(submit);
  };
  const saveNow = (submit) => run(async () => { const out = id ? await exp.updateTravel(id, { ...body(), version: r.rowVersion }) : await exp.createTravel({ ...body(), submit }); if (id && submit) await exp.travelAct(id, 'submit'); if (!id) navigateTo(`/expenses/travel?id=${out.id}`, { force: true }); else loaded.current = false; return out; }, submit ? t('travel.sent') : t('travel.saved'), submit ? 'send' : 'save');
  return (
    <section aria-labelledby="tr-title" data-testid="travel" data-status={r?.status ?? 'NEW'} className="hr-cls hr-workspace">
      <PageHeader id="tr-title" title={r ? <>{r.docNo} <StatusBadge status={TONE[r.status]} label={t(`tst.${r.status}`)} /></> : t('travel.title')} />
      {r && <AsOf query={q} t={t} testid="tr-asof" />}
      {rowError?.form && !mode && <p className="field-error" role="alert" data-testid="tr-error">{rowError.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="tr-note">{note}</p>}
      <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} data-testid="tr-form" aria-label={t('travel.title')}>
        <div className="hr-full" data-testid="tr-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.purpose, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="tr-summary" /></div>
        <Field label={t('claim.purpose')} name="purpose" error={error}><textarea id={IDS.purpose} rows="2" value={v.purpose} maxLength={300} disabled={!editable} onChange={(e) => setV({ ...v, purpose: e.target.value })} required data-testid="tr-purpose" /></Field>
        <LookupField id="tr-project" label={t('claim.project')} lookup="iam/projects" value={v.projectId} onChange={(x) => setV({ ...v, projectId: x })} readOnly={!editable} hint={t('travel.projectHint')} />
        <Field label={t('travel.fromPlace')} name="fromPlace" error={error}><input id={IDS.fromPlace} value={v.fromPlace} maxLength={80} disabled={!editable} onChange={(e) => setV({ ...v, fromPlace: e.target.value })} required data-testid="tr-from" /></Field>
        <Field label={t('travel.toPlace')} name="toPlace" error={error}><input id={IDS.toPlace} value={v.toPlace} maxLength={80} disabled={!editable} onChange={(e) => setV({ ...v, toPlace: e.target.value })} required data-testid="tr-to" /></Field>
        <Field label={t('travel.start')} name="startDate" error={error}><input id={IDS.startDate} type="date" value={v.startDate} disabled={!editable} onChange={(e) => setV({ ...v, startDate: e.target.value })} data-testid="tr-start" /></Field>
        <Field label={t('travel.end')} name="endDate" error={error}><input id={IDS.endDate} type="date" value={v.endDate} disabled={!editable} onChange={(e) => setV({ ...v, endDate: e.target.value })} data-testid="tr-end" /></Field>
        <Field label={t('travel.mode')} name="mode" error={error}><select id={IDS.mode} value={v.mode} disabled={!editable} onChange={(e) => setV({ ...v, mode: e.target.value })} data-testid="tr-mode">{MODES.map((m) => <option key={m} value={m}>{t(`mode.${m}`)}</option>)}</select></Field>
        <Field label={t('travel.estCost')} name="estCost" error={error}><input id={IDS.estCost} type="number" min="0" step="0.01" value={v.estCost} disabled={!editable} onChange={(e) => setV({ ...v, estCost: e.target.value })} required data-testid="tr-cost" /></Field>
        <Field label={t('travel.advance')} name="advance" error={error} hint={t('travel.advanceHint')}><input id={IDS.advance} type="number" min="0" step="0.01" value={v.advance} disabled={!editable} onChange={(e) => setV({ ...v, advance: e.target.value })} data-testid="tr-advance" /></Field>
        {editable && <ActionBar><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="tr-save"><Truncate text={busy === 'save' ? t('claim.working') : t('act.saveDraft')} /></button><button type="button" className="btn btn-primary" onClick={() => save(true)} disabled={Boolean(busy)} aria-busy={busy === 'send'} data-testid="tr-send"><Truncate text={busy === 'send' ? t('claim.working') : t('act.saveSend')} /></button></ActionBar>}
      </form>
      {r && mode && (
        <ReasonPanel title={t(`act.${mode}`)} label={t('act.why')} short={t('claim.reasonShort')} go={t(`act.${mode}`)} working={t('claim.working')} close={t('act.close')} busy={Boolean(busy)} error={rowError?.form}
          onSend={async (why) => Boolean(await run(() => exp.travelAct(id, mode, { reason: why }), t(`travel.${mode}Note`), mode, setRowError))} onClose={() => { setMode(null); setRowError(null); }} testid="tr-reason" />
      )}
      {r && (
        <div className="actions-row no-print" data-testid="tr-actions">
          {r.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { if (window.confirm(t('travel.deleteAsk', { no: r.docNo }))) run(async () => { await exp.removeTravel(id); navigateTo('/expenses?tab=travel', { force: true }); }, null, 'delete', setRowError); }} data-testid="tr-delete"><Truncate text={t('act.delete')} /></button>}
          {r.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('withdraw'); }} data-testid="tr-withdraw"><Truncate text={t('act.withdraw')} /></button>}
          {r.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('cancel'); }} data-testid="tr-cancel"><Truncate text={t('act.cancel')} /></button>}
          {r.can.advance && <a className="btn" href={`/expenses/advance?travel=${id}`} onClick={(e) => { e.preventDefault(); navigateTo(`/expenses/advance?travel=${id}`); }} data-testid="tr-ask-advance"><Truncate text={t('travel.askAdvance')} /></a>}
          {r.can.claim && <a className="btn btn-primary" href={`/expenses/claim?travel=${id}`} onClick={(e) => { e.preventDefault(); navigateTo(`/expenses/claim?travel=${id}`); }} data-testid="tr-claim"><Truncate text={t('travel.makeClaim')} /></a>}
          {r.can.print && <a className="btn" href={`/api/v1/hr/travel-requests/${id}/print`} target="_blank" rel="noreferrer"><Truncate text={t('act.print')} /></a>}
        </div>
      )}
      {h.isPending && <Skeleton rows={2} />}
      {h.isError && h.error?.status !== 403 && <ErrorState error={h.error} onRetry={h.refetch} />}
      <HistoryList data={h.data} title={t('act.history')} testid="tr-history" />
      <p className="small hr-links"><Link to="/expenses"><Truncate text={t('my.title')} /></Link></p>
    </section>
  );
}
