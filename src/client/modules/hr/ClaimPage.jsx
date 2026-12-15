import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { authHeaders } from '../../platform/excel/api.js';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, exp } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import HistoryList from './HistoryList.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import './hr-pages.css';

// New Expense Claim (HR, part 07.12, FR-03 to FR-05): the claim of an employee with its lines: category, date, amount, GST invoice details, the photo of the bill (taken with the phone camera), project and cost code; per diem and mileage are
// computed by the server from the policy of the grade. The page shows the same checks the server makes as the lines are typed: the limit, the receipt rule, a bill that is claimed already, an old bill; a flagged line needs a justification and
// the approver sees the flag. An advance can be settled; the page shows the net payable or recoverable. The accounts manager passes an approved claim for payment and records the payment here.
// P248: what is wrong with the claim is said in a summary before anything is sent (each line moves to its field, a line's fields named by its number), with the server's refusals, and what was
// typed stays; a flagged line needs its justification before the claim is sent; Save and Send say they are working and cannot be pressed twice; deleting asks first; withdrawing and cancelling
// ask their reason, and recording a payment its reference, on the page (not a browser prompt); the history in India time; "Read on …" with Refresh.
const transport = browserTransport(authHeaders);
const GSTIN = /^[0-9]{2}[A-Z0-9]{13}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const COMPUTED = ['PER_DIEM', 'MILEAGE'];
const HEAD_IDS = { purpose: 'cl-f-purpose', periodFrom: 'cl-f-from', periodTo: 'cl-f-to', cityTier: 'cl-f-tier', advanceId: 'cl-f-advance', lines: 'cl-f-purpose' };
/** The id of a line's field (the server names it `lines.<n>.<field>`). */
export const lineId = (i, k) => `cl-l${i}-${k}`;
const whole = (x) => { const n = Number(x); return String(x ?? '').trim() !== '' && Number.isInteger(n) && n >= 1; };
/**
 * What is wrong with a claim before it is saved or sent: a purpose of at least 3 characters, the period in order, and on each line a description, an amount above 0 (days for a per diem,
 * kilometres for mileage), a GSTIN in its shape when given; when sending, a flagged line (`flags[i]` not NONE) needs its justification. Returns { field: code } with line fields as `lines.<i>.<field>`.
 */
export function checkClaim(head, lines, { send = false, flags = [] } = {}) {
  const out = {};
  if ((head.purpose ?? '').trim().length < 3) out.purpose = 'purpose';
  if (!DAY.test(head.periodFrom ?? '')) out.periodFrom = 'date';
  if (!DAY.test(head.periodTo ?? '')) out.periodTo = 'date';
  else if (!out.periodFrom && head.periodTo < head.periodFrom) out.periodTo = 'order';
  lines.forEach((l, i) => {
    const at = (k) => `lines.${i}.${k}`;
    if (!DAY.test(l.date ?? '')) out[at('date')] = 'date';
    if ((l.description ?? '').trim().length < 2) out[at('description')] = 'description';
    if (l.category === 'PER_DIEM') { if (!whole(l.days)) out[at('days')] = 'days'; } else if (l.category === 'MILEAGE') { if (!whole(l.km)) out[at('km')] = 'km'; } else if (!(Number(l.amount) > 0)) out[at('amount')] = 'amount';
    if (!COMPUTED.includes(l.category) && String(l.gst ?? '').trim() !== '' && !(Number(l.gst) >= 0)) out[at('gst')] = 'gst';
    if (!COMPUTED.includes(l.category) && (l.vendorGstin ?? '').trim() && !GSTIN.test(l.vendorGstin.trim().toUpperCase())) out[at('vendorGstin')] = 'gstin';
    if (send && flags[i] && flags[i] !== 'NONE' && (l.justification ?? '').trim().length < 5) out[at('justification')] = 'justification';
  });
  return out;
}
const CATS = ['TRAVEL', 'LODGING', 'FOOD', 'LOCAL_CONVEYANCE', 'SITE_PURCHASE', 'PER_DIEM', 'MILEAGE', 'OTHER'];
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', PASSED: 'ACTIVE', PAID: 'COMPLETED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
const blankLine = () => ({ key: Math.random().toString(36).slice(2), category: 'TRAVEL', date: dayIST(0), description: '', amount: '', gst: '', vendorName: '', vendorGstin: '', invoiceNo: '', fileId: null, costCodeId: '', projectId: '', km: '', days: '', justification: '' });
const inr = (n) => (n == null ? '—' : `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export default function ClaimPage() {
  const tt = useT('hr');
  const t = useT('exp');
  const qc = useQueryClient();
  const session = useSession();
  const canCost = (session.data?.permissions ?? []).includes('fin.coa.view');
  const params = new URLSearchParams(window.location.search);
  const id = Number(params.get('id')) || null;
  const q = useQuery({ queryKey: ['exp', 'claim', id], queryFn: () => exp.claim(id), enabled: Boolean(id), retry: false });
  const h = useQuery({ queryKey: ['exp', 'claim-history', id], queryFn: () => exp.claimHistory(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const [head, setHead] = useState({ periodFrom: dayIST(-5), periodTo: dayIST(0), purpose: '', cityTier: 'T2', advanceId: '', travelRequestId: params.get('travel') ?? '' });
  const [lines, setLines] = useState([blankLine()]);
  const [pv, setPv] = useState(null); const [error, setError] = useState(null); const [rowError, setRowError] = useState(null); const [note, setNote] = useState(null); const [busy, setBusy] = useState(''); const busyRef = useRef(false);
  const [mode, setMode] = useState(null);
  const loaded = useRef(false);
  const c = q.data;
  usePageTitle(c ? `${c.docNo}` : t('claim.title'));
  useEffect(() => {
    if (!c || loaded.current) return; loaded.current = true;
    setHead({ periodFrom: c.periodFrom, periodTo: c.periodTo, purpose: c.purpose, cityTier: c.cityTier, advanceId: c.advanceId ? String(c.advanceId) : '', travelRequestId: c.travelRequestId ? String(c.travelRequestId) : '' });
    setLines(c.lines.map((l) => ({ key: String(l.id), category: l.category, date: l.date, description: l.description, amount: l.category === 'PER_DIEM' || l.category === 'MILEAGE' ? '' : String(l.amount), gst: l.gst ? String(l.gst) : '', vendorName: l.vendorName ?? '', vendorGstin: l.vendorGstin ?? '', invoiceNo: l.invoiceNo ?? '', fileId: l.fileId, costCodeId: l.costCodeId ? String(l.costCodeId) : '', projectId: l.projectId ? String(l.projectId) : '', km: l.km ? String(l.km) : '', days: l.days ? String(l.days) : '', justification: l.justification ?? '' })));
  }, [c]);
  const editable = !id || Boolean(c?.can.edit);
  const body = () => ({ periodFrom: head.periodFrom, periodTo: head.periodTo, purpose: head.purpose.trim() || 'Expense claim', cityTier: head.cityTier, travelRequestId: head.travelRequestId ? Number(head.travelRequestId) : null, advanceId: head.advanceId ? Number(head.advanceId) : null,
    lines: lines.map((l) => ({ category: l.category, date: l.date, description: l.description.trim() || '—', amount: ['PER_DIEM', 'MILEAGE'].includes(l.category) || l.amount === '' ? null : Number(l.amount), gst: l.gst === '' ? 0 : Number(l.gst), vendorName: l.vendorName.trim() || null, vendorGstin: l.vendorGstin.trim().toUpperCase() || null, invoiceNo: l.invoiceNo.trim() || null, fileId: l.fileId, costCodeId: l.costCodeId ? Number(l.costCodeId) : null, projectId: l.projectId ? Number(l.projectId) : null, km: l.km ? Number(l.km) : null, days: l.days ? Number(l.days) : null, justification: l.justification.trim() || null })) });
  useEffect(() => {
    if (!editable || !lines.length) return undefined;
    const timer = setTimeout(async () => { try { setPv(await exp.previewClaim({ ...body(), id: id ?? undefined })); } catch { setPv(null); } }, 400);
    return () => clearTimeout(timer);
  }, [JSON.stringify(head), JSON.stringify(lines), editable]);
  if (id && q.error?.status === 403) return <NoPermission what={t('claim.title')} permission="hr.claim.view" />;
  if (id && q.isPending) return <Skeleton label={t('claim.title')} rows={6} />;
  if (id && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const set = (k, patch) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));
  const refresh = () => qc.invalidateQueries({ queryKey: ['exp'] });
  /** One action at a time; its result said above the form, its refusal where `onError` puts it. Resolves the action's result, or null. */
  const run = async (fn, done, key = 'x', onError = setError) => { if (busyRef.current) return null; busyRef.current = true; setError(null); setRowError(null); setNote(null); setBusy(key); try { const r = await fn(); if (done) setNote(done); refresh(); return r ?? true; } catch (e) { onError(errorInfo(e)); return null; } finally { busyRef.current = false; setBusy(''); } };
  const lineLabel = (k) => { const m = /^lines\.(\d+)\.(\w+)$/.exec(k); if (!m) return { purpose: t('claim.purpose'), periodFrom: t('claim.from'), periodTo: t('claim.to'), cityTier: t('claim.tier'), advanceId: t('claim.advance'), lines: t('claim.lines') }[k] ?? k; const f = { category: t('claim.category'), date: t('claim.date'), description: t('claim.description'), amount: t('claim.amount'), gst: tt('claim.gst'), vendorGstin: tt('claim.gstin'), vendorName: t('claim.vendor'), invoiceNo: t('claim.invoice'), fileId: t('claim.bill'), days: t('claim.days'), km: t('claim.km'), justification: t('claim.justification') }[m[2]] ?? m[2]; return `${t('claim.lineN', { n: Number(m[1]) + 1 })} · ${f}`; };
  const fieldId = (k) => { const m = /^lines\.(\d+)\.(\w+)$/.exec(k); return m ? lineId(Number(m[1]), m[2]) : HEAD_IDS[k] ?? HEAD_IDS.purpose; };
  const save = (submit) => {
    if (busyRef.current) return null;
    const local = checkClaim(head, lines, { send: submit, flags: lines.map((_, i) => flagOf(i)?.flag ?? c?.lines?.[i]?.flag ?? 'NONE') });
    if (Object.keys(local).length) { setNote(null); setError({ form: t('claim.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`claim.check.${m}`)])) }); return null; }
    return saveNow(submit);
  };
  const saveNow = (submit) => run(async () => {
    const r = id ? await exp.updateClaim(id, { ...body(), version: c.rowVersion }) : await exp.createClaim({ ...body(), submit });
    if (id && submit) await exp.claimAct(id, 'submit');
    if (!id) navigateTo(`/expenses/claim?id=${r.id}`, { force: true }); else loaded.current = false;
    return r;
  }, submit ? t('claim.sent') : t('claim.saved'), submit ? 'send' : 'save');
  const photo = async (key, file) => {
    if (!file || !id) return;
    await run(async () => { const stored = await uploadFile(file, { transport, entity: 'exp_claim', entityId: id, stripExif: true }); set(key, { fileId: stored.id }); }, t('claim.photoAdded'));
  };
  const problem = (i, k) => error?.fields?.[`lines.${i}.${k}`] ?? null;
  const bad = (i, k) => (problem(i, k) ? 'true' : undefined);
  const flagOf = (i) => pv?.lines?.find((x) => x.lineNo === i + 1);
  const needs = pv?.submitProblems ?? [];
  const advOptions = c?.openAdvances ?? [];
  return (
    <section aria-labelledby="cl-title" data-testid="claim" data-status={c?.status ?? 'NEW'} className="hr-cls hr-workspace">
      <PageHeader id="cl-title" title={c ? <>{c.docNo} <StatusBadge status={TONE[c.status]} label={t(`cst.${c.status}`)} /></> : t('claim.title')} />
      {c && <p className="muted">{c.employee} · {c.employeeCode}{c.grade ? ` · ${t('claim.grade')} ${c.grade}` : ''}</p>}
      {c && <AsOf query={q} t={t} keys={['cls.readAt', 'cls.refresh', 'cls.refreshing']} testid="cl-asof" />}
      {rowError?.form && !mode && <p className="field-error" role="alert" data-testid="cl-error">{rowError.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="cl-note">{note}</p>}
      <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} data-testid="cl-form" aria-label={t('claim.title')}>
        <div className="hr-full" data-testid="cl-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [fieldId(k), lineLabel(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="cl-summary" /></div>
        <Field label={t('claim.purpose')} name="purpose" error={error}><input id={HEAD_IDS.purpose} value={head.purpose} maxLength={300} disabled={!editable} onChange={(e) => setHead({ ...head, purpose: e.target.value })} required data-testid="cl-purpose" /></Field>
        <Field label={t('claim.from')} name="periodFrom" error={error}><input id={HEAD_IDS.periodFrom} type="date" value={head.periodFrom} disabled={!editable} onChange={(e) => setHead({ ...head, periodFrom: e.target.value })} data-testid="cl-from" /></Field>
        <Field label={t('claim.to')} name="periodTo" error={error}><input id={HEAD_IDS.periodTo} type="date" value={head.periodTo} disabled={!editable} onChange={(e) => setHead({ ...head, periodTo: e.target.value })} data-testid="cl-to" /></Field>
        <Field label={t('claim.tier')} name="cityTier" error={error} hint={t('claim.tierHint')}><select id={HEAD_IDS.cityTier} value={head.cityTier} disabled={!editable} onChange={(e) => setHead({ ...head, cityTier: e.target.value })} data-testid="cl-tier">{['T1', 'T2', 'T3'].map((x) => <option key={x} value={x}>{t(`tier.${x}`)}</option>)}</select></Field>
        {id && editable && advOptions.length > 0 && <Field label={t('claim.advance')} name="advanceId" error={error}><select id={HEAD_IDS.advanceId} value={head.advanceId} onChange={(e) => setHead({ ...head, advanceId: e.target.value })} data-testid="cl-advance"><option value="">{t('claim.noAdvance')}</option>{advOptions.map((a) => <option key={a.id} value={a.id}>{a.docNo} · {t('claim.outstanding')} {inr(a.outstanding)}</option>)}</select></Field>}
        <h3><Truncate text={t('claim.lines')} lines={2} /></h3>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('claim.lines')}>
          <table className="grid exp-lines" data-testid="cl-lines">
            <thead><tr><th>#</th><th>{t('claim.category')}</th><th>{t('claim.date')}</th><th>{t('claim.description')}</th><th>{t('claim.amount')}</th><th>{tt('claim.gst')}</th><th>{t('claim.invoice')}</th><th>{t('claim.bill')}</th><th><span className="sr-only">{t('claim.flag')}</span></th></tr></thead>
            <tbody>{lines.map((l, i) => {
              const f = flagOf(i); const computed = ['PER_DIEM', 'MILEAGE'].includes(l.category);
              return (
                <tr key={l.key} data-testid="cl-line" data-flag={f?.flag ?? c?.lines?.[i]?.flag ?? 'NONE'}>
                  <th scope="row" data-label="#">{i + 1}</th>
                  <td data-label={t('claim.category')}><select id={lineId(i, 'category')} value={l.category} disabled={!editable} onChange={(e) => set(l.key, { category: e.target.value })} aria-label={t('claim.category')} data-testid="cl-category">{CATS.map((x) => <option key={x} value={x}>{t(`cat.${x}`)}</option>)}</select></td>
                  <td data-label={t('claim.date')}><input id={lineId(i, 'date')} type="date" value={l.date} disabled={!editable} onChange={(e) => set(l.key, { date: e.target.value })} aria-label={t('claim.date')} aria-invalid={bad(i, 'date')} data-testid="cl-date" /></td>
                  <td data-label={t('claim.description')}><input id={lineId(i, 'description')} value={l.description} maxLength={200} disabled={!editable} onChange={(e) => set(l.key, { description: e.target.value })} aria-label={t('claim.description')} aria-invalid={bad(i, 'description')} data-testid="cl-desc" />
                    {l.category === 'PER_DIEM' && <label>{t('claim.days')} <input id={lineId(i, 'days')} type="number" min="1" step="1" aria-invalid={bad(i, 'days')} value={l.days} disabled={!editable} onChange={(e) => set(l.key, { days: e.target.value })} data-testid="cl-days" /></label>}
                    {l.category === 'MILEAGE' && <label>{t('claim.km')} <input id={lineId(i, 'km')} type="number" min="1" step="1" aria-invalid={bad(i, 'km')} value={l.km} disabled={!editable} onChange={(e) => set(l.key, { km: e.target.value })} data-testid="cl-km" /></label>}
                    {!computed && <input id={lineId(i, 'vendorName')} value={l.vendorName} maxLength={120} placeholder={t('claim.vendor')} aria-label={t('claim.vendor')} disabled={!editable} onChange={(e) => set(l.key, { vendorName: e.target.value })} data-testid="cl-vendor" />}
                    {!computed && <input id={lineId(i, 'vendorGstin')} aria-invalid={bad(i, 'vendorGstin')} value={l.vendorGstin} maxLength={15} placeholder={tt('claim.gstin')} aria-label={tt('claim.gstin')} disabled={!editable} onChange={(e) => set(l.key, { vendorGstin: e.target.value.toUpperCase() })} data-testid="cl-gstin" />}
                    <LookupField id={`cl-proj-${l.key}`} label={t('claim.project')} lookup="iam/projects" value={l.projectId} onChange={(x) => set(l.key, { projectId: x })} readOnly={!editable} compact />
                    {canCost && <LookupField id={`cl-cc-${l.key}`} label={t('claim.costCode')} lookup="fin/cost-codes" value={l.costCodeId} onChange={(x) => set(l.key, { costCodeId: x })} readOnly={!editable} compact />}
                  </td>
                  <td data-label={t('claim.amount')}>{computed ? <strong data-testid="cl-computed">{f?.amount != null ? inr(f.amount) : '—'}</strong> : <input id={lineId(i, 'amount')} aria-invalid={bad(i, 'amount')} type="number" min="0" step="0.01" value={l.amount} disabled={!editable} onChange={(e) => set(l.key, { amount: e.target.value })} aria-label={t('claim.amount')} data-testid="cl-amount" />}</td>
                  <td data-label={tt('claim.gst')}>{computed ? '—' : <input id={lineId(i, 'gst')} aria-invalid={bad(i, 'gst')} type="number" min="0" step="0.01" value={l.gst} disabled={!editable} onChange={(e) => set(l.key, { gst: e.target.value })} aria-label={tt('claim.gst')} data-testid="cl-gst" />}</td>
                  <td data-label={t('claim.invoice')}>{computed ? '—' : <input id={lineId(i, 'invoiceNo')} value={l.invoiceNo} maxLength={40} disabled={!editable} onChange={(e) => set(l.key, { invoiceNo: e.target.value })} aria-label={t('claim.invoice')} data-testid="cl-invoice" />}</td>
                  <td data-label={t('claim.bill')}>{computed ? '—' : l.fileId ? <a href={`/api/v1/core/files/${l.fileId}/download`} target="_blank" rel="noreferrer" data-testid="cl-bill"><Truncate text={t('claim.open')} /></a> : editable && id ? <label className="btn btn-small"><Truncate text={t('claim.takePhoto')} /><input id={lineId(i, 'fileId')} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => photo(l.key, e.target.files?.[0])} data-testid="cl-photo" /></label> : <span className="muted small" id={lineId(i, 'fileId')} tabIndex={-1}>{editable ? t('claim.saveFirst') : '—'}</span>}</td>
                  <td data-label={t('claim.flag')}>{(f?.flag ?? c?.lines?.[i]?.flag ?? 'NONE') !== 'NONE' && <div><StatusBadge status="AT_RISK" label={t(`flag.${f?.flag ?? c.lines[i].flag}`)} /> <span className="small" data-testid="cl-flag-text">{f?.flagText ?? c?.lines?.[i]?.flagText}</span>
                    <label>{t('claim.justification')} <textarea id={lineId(i, 'justification')} aria-invalid={bad(i, 'justification')} rows="2" value={l.justification} disabled={!editable} onChange={(e) => set(l.key, { justification: e.target.value })} data-testid="cl-justification" /></label></div>}
                    {['date', 'description', 'amount', 'gst', 'vendorGstin', 'days', 'km', 'fileId', 'justification'].filter((k) => problem(i, k)).map((k) => <p key={k} className="field-error">{lineLabel(`lines.${i}.${k}`)}: {problem(i, k)}</p>)}
                    {editable && lines.length > 1 && <button type="button" className="btn btn-small" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={t('claim.removeLine', { n: i + 1 })} data-testid="cl-remove-line">×</button>}</td>
                </tr>);
            })}</tbody>
          </table>
        </div>
        {editable && <div className="actions"><button type="button" className="btn" onClick={() => setLines((ls) => [...ls, blankLine()])} data-testid="cl-add-line"><Truncate text={t('claim.addLine')} /></button></div>}
        <dl className="op-figures" data-testid="cl-totals">
          <div><dt><Truncate text={t('claim.total')} lines={2} /></dt><dd data-testid="cl-total">{inr(pv?.total ?? c?.total)}</dd></div><div><dt><Truncate text={tt('claim.gst')} lines={2} /></dt><dd>{inr(pv?.gst ?? c?.gst)}</dd></div>
          <div><dt><Truncate text={t('claim.adjusted')} lines={2} /></dt><dd data-testid="cl-adjusted">{inr(pv?.advanceAdjusted ?? c?.advanceAdjusted)}</dd></div><div><dt><Truncate text={t('claim.net')} lines={2} /></dt><dd data-testid="cl-net">{inr(pv?.netPayable ?? c?.netPayable)}</dd></div>
          <div><dt><Truncate text={t('claim.recoverable')} lines={2} /></dt><dd>{inr(pv?.recoverable ?? c?.recoverable)}</dd></div><div><dt><Truncate text={t('claim.level')} lines={2} /></dt><dd data-testid="cl-level">{t(`level.${pv?.level ?? c?.level ?? 1}`)}</dd></div>
        </dl>
        {editable && needs.length > 0 && <ul className="mdm-list" data-testid="cl-needs" aria-label={t('claim.toFix')}>{needs.map((n, i) => <li key={i} className="field-error">{n.message}</li>)}</ul>}
        <ActionBar>
          {editable && <button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="cl-save"><Truncate text={busy === 'save' ? t('claim.working') : t('act.saveDraft')} /></button>}
          {editable && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="cl-send"><Truncate text={busy === 'send' ? t('claim.working') : t('act.saveSend')} /></button>}
        </ActionBar>
      </form>
      {c && mode && (
        <ReasonPanel title={t(mode === 'paid' ? 'claim.markPaid' : `act.${mode}`)} label={mode === 'paid' ? t('claim.payRef') : t('act.why')} min={mode === 'paid' ? 2 : 5} multiline={mode !== 'paid'} short={t(mode === 'paid' ? 'claim.refShort' : 'claim.reasonShort')}
          go={t(mode === 'paid' ? 'claim.markPaid' : `act.${mode}`)} working={t('claim.working')} close={t('act.close')} busy={Boolean(busy)} error={rowError?.form}
          onSend={async (text) => Boolean(await run(() => exp.claimAct(id, mode, mode === 'paid' ? { reference: text } : { reason: text }), t(mode === 'paid' ? 'claim.paidNote' : `claim.${mode}Note`), mode, setRowError))} onClose={() => { setMode(null); setRowError(null); }} testid="cl-reason" />
      )}
      {c && (
        <div className="actions-row no-print" data-testid="cl-actions">
          {c.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { if (window.confirm(t('claim.deleteAsk', { no: c.docNo }))) run(async () => { await exp.removeClaim(id); navigateTo('/expenses', { force: true }); }, null, 'delete', setRowError); }} data-testid="cl-delete"><Truncate text={t('act.delete')} /></button>}
          {c.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('withdraw'); }} data-testid="cl-withdraw"><Truncate text={t('act.withdraw')} /></button>}
          {c.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('cancel'); }} data-testid="cl-cancel"><Truncate text={t('act.cancel')} /></button>}
          {c.can.pass && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'pass'} onClick={() => { if (window.confirm(t('claim.passAsk', { no: c.docNo, amount: inr(c.netPayable) }))) run(() => exp.claimAct(id, 'pass'), t('claim.passed'), 'pass', setRowError); }} data-testid="cl-pass"><Truncate text={busy === 'pass' ? t('claim.working') : t('claim.pass')} /></button>}
          {c.can.paid && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => { setRowError(null); setMode('paid'); }} data-testid="cl-paid"><Truncate text={t('claim.markPaid')} /></button>}
          {c.can.print && <a className="btn" href={`/api/v1/hr/claims/${id}/print`} target="_blank" rel="noreferrer" data-testid="cl-print"><Truncate text={t('act.print')} /></a>}
        </div>
      )}
      {h.isPending && <Skeleton rows={2} />}
      {h.isError && h.error?.status !== 403 && <ErrorState error={h.error} onRetry={h.refetch} />}
      <HistoryList data={h.data} title={t('act.history')} testid="cl-history" />
      <p className="small hr-links"><Link to="/expenses"><Truncate text={t('my.title')} /></Link></p>
    </section>
  );
}
