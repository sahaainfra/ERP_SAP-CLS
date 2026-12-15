import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { EMPLOYMENT_TYPES, REQ_STATUS, dayIST, recruit, rupees } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { readAt } from './hrAddress.js';
import './hr-pages.css';

// Offer Builder (HR, part 07.02): the offer to a selected candidate. Designation (the grade follows it), employment type, CTC a year, date of joining, how long the offer stays open. As the CTC is typed the breakup is
// computed on the server (basic, HRA, special allowance, employer PF, gratuity, the parts adding up to the CTC) with the requisition's range and what the candidate expects, and it says who will approve: the HR manager, and the
// director above the range or for a senior grade. Once saved the page is the offer itself: send for approval, withdraw, cancel, amend (a new revision), print the letter, send the link to the candidate, record an acceptance.
// P186: before anything is sent the form checks the designation, a CTC in rupees above zero, a joining date not before today and 1 to 60 open days, and says every problem in a summary at the top,
// each a link to its field, with the server's refusals in the same summary (a failed breakup preview is said apart, under the CTC); Cancel asks first when something was typed; the buttons and the
// actions say they are working and cannot be pressed twice; a reason under five characters is said on the page before anything is sent; the time a saved offer was read is said; the texts in en, hi
// and te; 44 px targets.
const IDS = { designationId: 'ob-designation', grade: 'ob-f-grade', employmentType: 'ob-f-type', ctcAnnual: 'ob-f-ctc', dojProposed: 'ob-f-doj', validDays: 'ob-f-days' };
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
/** What is wrong with an offer before it is sent: the designation, a CTC in rupees above zero, a joining date not before today and 1 to 60 days open. */
export function checkOffer(v, today) {
  const out = {};
  if (!v.designationId) out.designationId = 'designation';
  const ctc = String(v.ctcAnnual ?? '').trim();
  if (!MONEY.test(ctc) || Number(ctc) <= 0) out.ctcAnnual = 'ctc';
  if (!v.dojProposed) out.dojProposed = 'doj';
  else if (v.dojProposed < today) out.dojProposed = 'dojPast';
  const d = Number(v.validDays);
  if (!Number.isInteger(d) || d < 1 || d > 60) out.validDays = 'days';
  return out;
}
export default function OfferBuilderPage() {
  const t = useT('hr');
  const sp = new URLSearchParams(window.location.search);
  const id = Number(sp.get('id')) || null;
  const candidateId = Number(sp.get('candidateId')) || null;
  const q = useQuery({ queryKey: ['hr', 'offer', id], queryFn: () => recruit.offer(id), enabled: Boolean(id), retry: false });
  usePageTitle(q.data ? t('offerBuilder.existing', { no: q.data.docNo }) : t('offerBuilder.offerBuilder'));
  if (id && q.error?.status === 403) return <NoPermission what="offers" permission="hr.offer.view" />;
  if (id && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (id && q.isPending) return <Skeleton label={t('offerBuilder.loadingTheOffer')} rows={5} />;
  const o = q.data ?? null;
  const editable = !o || o.canEdit;
  return (
    <section aria-labelledby="ob-title" data-testid="offer-builder" className="hr-cls hr-workspace">
      <p className="hr-back hr-links"><Link to="/hr/offers"><Truncate text={t('offerBuilder.offers')} /></Link>{(o?.candidateId ?? candidateId) ? <> · <Link to={`/hr/recruitment/candidate?id=${o?.candidateId ?? candidateId}`}><Truncate text={t('offerBuilder.candidate')} /></Link></> : null}</p>
      <PageHeader id="ob-title" title={o ? `${t('offerBuilder.existing', { no: o.docNo })}${o.revision > 1 ? t('offerBuilder.revisionNo', { n: o.revision }) : ''}: ${o.candidate}` : t('offerBuilder.offerBuilder')} />
      {o && <p><StatusBadge status={REQ_STATUS[o.status][0]} label={optionLabel(REQ_STATUS[o.status][1])} />{o.response !== 'NONE' && <>{' '}{t('offerBuilder.theCandidate')}{' '}{o.response.toLowerCase()}</>}{o.band === 'DIR' && <> · <span data-testid="ob-band">{t('offerBuilder.needsTheDirector', { bandReason: o.bandReason ?? '' })}</span></>}</p>}
      {o && <p className="muted small hr-asof" data-testid="ob-asof">{t('requisition.readAt', readAt(q.dataUpdatedAt))}</p>}
      {editable ? <Form o={o} candidateId={candidateId} /> : <Facts o={o} />}
      {o && <Actions o={o} />}
      {o && o.history?.approvals?.length > 0 && <section aria-label={t('offerBuilder.approvals')}><h2>{t('offerBuilder.approvals')}</h2><ol className="mdm-list" data-testid="ob-approvals">{o.history.approvals.map((a, i) => <li key={i}>{formatDateTime(a.at)} · {a.event} · {a.actor}{a.comment ? `: ${a.comment}` : ''}</li>)}</ol></section>}
    </section>
  );
}

function Breakup({ b }) {
  const t = useT('hr');
  if (!b?.lines) return null;
  return (
    <PlainTable title={t('offerBuilder.ctcBreakup')} rows={b.lines} testId="ob-breakup"
      footer={() => <tfoot><tr><th scope="row">{t('offerBuilder.costToCompany')}</th><td className="num" data-label={t('offerBuilder.monthly')}>{rupees(b.ctcMonthly)}</td><td className="num" data-label={t('offerBuilder.yearly')}><strong>{rupees(b.ctcAnnual)}</strong></td></tr></tfoot>} columns={[
      { key: 'label', label: t('offerBuilder.component') },
      { key: 'monthly', label: t('offerBuilder.monthly'), type: 'money' },
      { key: 'annual', label: t('offerBuilder.yearly'), type: 'money' },
    ]}>
      {(l) => <tr key={l.code}><th scope="row" data-label={t('offerBuilder.component')}>{l.label}{l.kind === 'EMPLOYER' ? " " + t('offerBuilder.employer') : ''}</th><td className="num" data-label={t('offerBuilder.monthly')}>{rupees(l.monthly)}</td><td className="num" data-label={t('offerBuilder.yearly')}>{rupees(l.annual)}</td></tr>}
    </PlainTable>
  );
}

function Facts({ o }) {
  const t = useT('hr');
  return <div><dl className="kv-list" data-testid="ob-facts">{[[t('offerBuilder.f.designation'), `${o.designation ?? ''}${o.grade ? ` (${o.grade})` : ''}`], [t('offerBuilder.f.type'), o.employmentType], [t('offerBuilder.f.ctc'), rupees(o.ctcAnnual)], [t('offerBuilder.f.range'), o.range ? t('offerBuilder.f.rangeValue', { min: rupees(o.range.min), max: rupees(o.range.max) }) : null], [t('offerBuilder.f.joining'), formatDate(o.dojProposed)], [t('offerBuilder.f.openFor'), t('offerBuilder.f.days', { n: o.validDays })], [t('offerBuilder.f.sent'), o.sentAt ? t('offerBuilder.f.sentValue', { at: formatDateTime(o.sentAt), until: formatDate(o.validUntil) }) : null], [t('offerBuilder.f.answer'), o.responseNote]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}</dl><Breakup b={o.breakup} /></div>;
}

function Form({ o, candidateId }) {
  const tt = useT('hr');
  const [v, setV] = useState({ designationId: o?.designationId ?? '', grade: o?.grade ?? '', employmentType: o?.employmentType ?? 'PERMANENT', ctcAnnual: o ? String(Number(o.ctcAnnual)) : '', dojProposed: o?.dojProposed ?? dayIST(21), validDays: o?.validDays ?? 7 });
  const [pv, setPv] = useState(null);
  const [pvError, setPvError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const cand = o?.candidateId ?? candidateId;
  const candidate = useQuery({ queryKey: ['hr', 'candidate', cand], queryFn: () => recruit.candidate(cand), enabled: Boolean(cand), retry: false });
  useEffect(() => {
    if (!v.ctcAnnual || Number(v.ctcAnnual) <= 0) { setPv(null); return undefined; }
    const t = setTimeout(async () => { try { setPv(await recruit.preview({ ctcAnnual: v.ctcAnnual, candidateId: cand || undefined, designationId: v.designationId ? Number(v.designationId) : undefined })); setPvError(null); } catch (e) { setPv(null); setPvError(errorInfo(e)); } }, 400);
    return () => clearTimeout(t);
  }, [v.ctcAnnual, v.designationId, cand]);
  const body = () => ({ designationId: Number(v.designationId), grade: v.grade || null, employmentType: v.employmentType, ctcAnnual: String(v.ctcAnnual), dojProposed: v.dojProposed, validDays: Number(v.validDays) });
  const save = async (submit) => {
    if (busy) return;
    const local = checkOffer(v, dayIST(0));
    if (Object.keys(local).length) { setError({ form: tt('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, tt(`offerBuilder.check.${m}`)])) }); return; }
    setBusy(true); setError(null);
    try {
      const out = o ? await recruit.offerUpdate(o.id, { ...body(), version: o.rowVersion }) : await recruit.offerCreate({ ...body(), candidateId: cand, submit });
      if (o && submit) await recruit.offerSubmit(o.id);
      navigateTo(`/hr/offers/offer?id=${out.id}${submit ? '&sent=1' : ''}`, { force: true });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  if (!cand) return <ErrorState title={tt('offerBuilder.noCandidateChosen')} error={{ message: tt('offerBuilder.noCandidateHelp') }} />;
  const labels = { designationId: tt('offerBuilder.designation'), grade: tt('offerBuilder.grade'), employmentType: tt('offerBuilder.employmentType'), ctcAnnual: tt('offerBuilder.ctcAYearRequired'), dojProposed: tt('offerBuilder.dateOfJoining'), validDays: tt('offerBuilder.openForDays') };
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'ob-designation', labels[k] ?? k, m]);
  const first = { designationId: o?.designationId ?? '', grade: o?.grade ?? '', employmentType: o?.employmentType ?? 'PERMANENT', ctcAnnual: o ? String(Number(o.ctcAnnual)) : '', validDays: o?.validDays ?? 7 };
  const typed = Object.keys(first).some((k) => String(first[k]) !== String(v[k]));
  const back = o ? `/hr/offers/offer?id=${o.id}` : `/hr/recruitment/candidate?id=${cand}`;
  const cancel = () => { if (!typed || window.confirm(tt('newRequisition.leaveTyped'))) navigateTo(o ? '/hr/offers' : back); };
  return (
    <div>
      {candidate.data && <p className="muted">{tt('offerBuilder.for', { name: candidate.data.name ?? '' })} · {candidate.data.requisition}{' '}{tt('offerBuilder.expects')}{' '}{rupees(candidate.data.expectedCtc)}</p>}
      <div data-testid="ob-error"><FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={tt('newRequisition.correlationId')} testid="ob-summary" /></div>
      <div className="mdm-fields">
        <LookupField id="ob-designation" label={tt('offerBuilder.designation')} lookup="hr/designations" value={v.designationId} onChange={(x) => setV((s) => ({ ...s, designationId: x }))} onPick={(r) => r?.extra?.grade && setV((s) => ({ ...s, designationId: r.id, grade: r.extra.grade }))} error={error?.fields?.designationId} required />
        <Field label={tt('offerBuilder.grade')} name="grade" error={error} hint={tt('offerBuilder.gradeHint')}><input id="ob-f-grade" value={v.grade} maxLength={20} onChange={(e) => setV({ ...v, grade: e.target.value })} data-testid="ob-grade" /></Field>
        <Field label={tt('offerBuilder.employmentType')} name="employmentType" error={error}><select id="ob-f-type" value={v.employmentType} onChange={(e) => setV({ ...v, employmentType: e.target.value })}>{EMPLOYMENT_TYPES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
        <Field label={tt('offerBuilder.ctcAYearRequired')} name="ctcAnnual" error={error}><input id="ob-f-ctc" inputMode="decimal" value={v.ctcAnnual} onChange={(e) => setV({ ...v, ctcAnnual: e.target.value })} data-testid="ob-ctc" /></Field>
        <Field label={tt('offerBuilder.dateOfJoining')} name="dojProposed" error={error}><input id="ob-f-doj" type="date" value={v.dojProposed} onChange={(e) => setV({ ...v, dojProposed: e.target.value })} data-testid="ob-doj" /></Field>
        <Field label={tt('offerBuilder.openForDays')} name="validDays" error={error}><input id="ob-f-days" type="number" min="1" max="60" value={v.validDays} onChange={(e) => setV({ ...v, validDays: e.target.value })} /></Field>
      </div>
      {pv && <div data-testid="ob-preview"><p className={`mdm-banner${pv.band === 'DIR' ? ' is-warning' : ''}`} role="status" data-testid="ob-route">{pv.range ? `${tt('offerBuilder.previewRange', { min: rupees(pv.range.min), max: rupees(pv.range.max) })} ` : ''}{pv.band === 'DIR' ? tt('offerBuilder.directorAlso', { reason: pv.bandReason ?? '' }) : pv.band ? tt('offerBuilder.theHrManagerApproves') : ''}</p><Breakup b={pv} /></div>}
      {pvError?.form && <p className="field-error" role="alert" data-testid="ob-preview-error">{tt('offerBuilder.previewFailed')} {pvError.form}</p>}
      <ActionBar><button type="button" className="btn" onClick={cancel} data-testid="ob-cancel-form"><Truncate text={tt('offerBuilder.cancel')} /></button><button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => save(false)} data-testid="ob-save"><Truncate text={tt('offerBuilder.saveDraft')} /></button><button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => save(true)} data-testid="ob-submit"><Truncate text={busy ? tt('offerBuilder.saving') : tt('offerBuilder.sendForApproval')} /></button></ActionBar>
    </div>
  );
}

function Actions({ o }) {
  const t = useT('hr');
  const qc = useQueryClient();
  const [mode, setMode] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn, done) => {
    if (busy) return null;
    setError(null); setNote(null); setBusy(true);
    try { const out = await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['hr'] }); setMode(null); setReason(''); return out; } catch (e) { setError(errorInfo(e)); return null; } finally { setBusy(false); }
  };
  const open = (m) => { setMode(m); setError(null); };
  return (
    <div data-testid="ob-actions">
      <div className="actions-row">
        {o.canSubmit && <button type="button" className="btn btn-primary" onClick={() => run(() => recruit.offerSubmit(o.id), t('requisition.noteSent'))} disabled={busy} aria-busy={busy} data-testid="ob-send-approval"><Truncate text={t('offerBuilder.sendForApproval')} /></button>}
        {o.canWithdraw && <button type="button" className="btn" onClick={() => open('withdraw')} data-testid="ob-withdraw"><Truncate text={t('offerBuilder.withdraw')} /></button>}
        {o.canCancel && <button type="button" className="btn" onClick={() => open('cancel')} data-testid="ob-cancel"><Truncate text={t('offerBuilder.cancel')} /></button>}
        {o.canDelete && <button type="button" className="btn" onClick={() => { if (window.confirm(t('deployment.deleteConfirm'))) run(() => recruit.offerRemove(o.id), t('requisition.noteDeleted')).then((x) => x !== null && navigateTo('/hr/offers')); }} disabled={busy} data-testid="ob-delete"><Truncate text={t('offerBuilder.deleteDraft')} /></button>}
        {o.canAmend && <button type="button" className="btn" onClick={() => open('amend')} data-testid="ob-amend"><Truncate text={t('offerBuilder.amend')} /></button>}
        {o.canSend && <button type="button" className="btn btn-primary" onClick={async () => { const out = await run(() => recruit.offerSend(o.id), t('offerBuilder.noteLink')); if (out) setLink(out.link); }} disabled={busy} aria-busy={busy} data-testid="ob-send-link">{o.sentAt ? t('offerBuilder.makeANewLink') : t('offerBuilder.sendTheOffer')}</button>}
        {o.canRecordAcceptance && <button type="button" className="btn" onClick={() => open('accept')} data-testid="ob-accept"><Truncate text={t('offerBuilder.recordAnAcceptance')} /></button>}
        {o.canPrint && <a className="btn" href={`/api/v1/hr/offers/${o.id}/print`} target="_blank" rel="noreferrer" data-testid="ob-print"><Truncate text={t('offerBuilder.printTheLetter')} /></a>}
      </div>
      {link && <p className="mdm-banner" role="status" data-testid="ob-link">{t('offerBuilder.linkForTheCandidate')}{' '}<code>{link}</code></p>}
      {mode && <form className="mdm-panel hr-reason" noValidate data-testid="ob-reason-form" onSubmit={(e) => { e.preventDefault(); if (reason.trim().length < 5) { setError({ fields: { reason: t('requisition.reasonTooShort') } }); return; } const fn = { withdraw: () => recruit.offerWithdraw(o.id, reason), cancel: () => recruit.offerCancel(o.id, reason), amend: () => recruit.offerAmend(o.id, reason), accept: () => recruit.offerAccept(o.id, reason) }[mode]; run(fn, mode === 'withdraw' ? t('requisition.noteWithdrawn') : mode === 'accept' ? t('offerBuilder.noteAccepted') : t('requisition.noteDone')).then((out) => { if (out && mode === 'amend') navigateTo(`/hr/offers/offer?id=${out.id}`, { force: true }); }); }}>
        <Field label={mode === 'accept' ? t('offerBuilder.howTheAcceptanceCame') : t('offerBuilder.reasonRequired')} name="reason" error={error}><textarea rows="2" required minLength={5} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="ob-reason" /></Field>
        {error?.form && <p className="field-error" role="alert" data-testid="ob-reason-error">{error.form}</p>}
        <ActionBar><button type="button" className="btn" onClick={() => setMode(null)}><Truncate text={t('offerBuilder.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="ob-reason-go"><Truncate text={busy ? t('requisition.working') : t('offerBuilder.confirm')} /></button></ActionBar></form>}
      {note && <p role="status" className="mdm-banner" data-testid="ob-note">{note}</p>}{error?.form && !mode && <p className="field-error" role="alert" data-testid="ob-action-error">{error.form}</p>}
    </div>
  );
}
void api;
