import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { REQ_STATUS, ess } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './hr-pages.css';
import FormSummary from './FormSummary.jsx';
import AsOf from './AsOf.jsx';
import { writeParam } from './hrAddress.js';

// Letter Request (HR, part 07.09, FR-03): an employee asks for an employment, salary or no-objection certificate and says what it is for; the HR manager approves and HR issues it from the template library, with a number and a QR
// to verify it; the employee downloads it here. HR sees the approved requests that wait to be issued (a salary certificate states the gross salary HR gives).
// P231: the kind of letter is in the address (`type=`, so My HR links straight to a salary certificate); what is wrong is said in a summary at the top before anything is sent (each line moves to
// its field) and the values typed are kept, as they are when the server refuses; saving, sending and each row action show they are working and cannot be pressed twice; a draft is deleted and a
// letter issued only once asked; a withdrawal asks its reason on the page; a person whose account has no employee record is told so instead of an error; the lists are dated in India time; 44 px.
const TONE = { ISSUED: 'COMPLETED' };
const TYPES = ['EMPLOYMENT', 'SALARY', 'NOC'];
const IDS = { letterType: 'lr-f-type', purpose: 'lr-f-purpose', addressedTo: 'lr-f-to' };
/** What is wrong with a letter request before it is sent: a known kind of letter and a purpose of at least 5 characters. Returns { field: code }. */
export function checkLetter(v) {
  const out = {};
  if (!TYPES.includes(v.letterType)) out.letterType = 'type';
  if ((v.purpose ?? '').trim().length < 5) out.purpose = 'purpose';
  return out;
}
/** The kind of letter the address asks for, or the employment certificate. */
export const letterTypeOf = (search) => { const k = new URLSearchParams(search).get('type'); return TYPES.includes(k) ? k : 'EMPLOYMENT'; };
export default function LetterRequestPage() {
  const tt = useT('hr');
  const t = useT('ess');
  usePageTitle(t('letter.title'));
  const qc = useQueryClient();
  const session = useSession();
  const hr = (session.data?.permissions ?? []).includes('hr.ess.issue');
  const [v, setV] = useState(() => ({ letterType: letterTypeOf(window.location.search), purpose: '', addressedTo: '' }));
  const [error, setError] = useState(null); const [note, setNote] = useState(null); const [busy, setBusy] = useState(null); const [salary, setSalary] = useState({});
  const [rowError, setRowError] = useState(null); const [withdraw, setWithdraw] = useState(null); const [reason, setReason] = useState('');
  const mine = useQuery({ queryKey: ['ess', 'letters', 'mine'], queryFn: () => ess.letters('mine'), retry: false });
  const queue = useQuery({ queryKey: ['ess', 'letters', 'all'], queryFn: () => ess.letters('all'), enabled: hr, retry: false });
  const unlinked = mine.error?.code === 'NO_EMPLOYEE';
  const refresh = () => qc.invalidateQueries({ queryKey: ['ess'] });
  const labels = { letterType: t('letter.type'), purpose: t('letter.purpose'), addressedTo: t('letter.addressed') };
  const setType = (k) => { setV({ ...v, letterType: k }); writeParam('type', k, 'EMPLOYMENT'); };
  const save = async (submit) => {
    if (busy) return;
    setNote(null); setRowError(null);
    const local = checkLetter(v);
    if (Object.keys(local).length) { setError({ form: t('letter.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`letter.check.${m}`)])) }); return; }
    setBusy(submit ? 'send' : 'save'); setError(null);
    try { const out = await ess.createLetter({ letterType: v.letterType, purpose: v.purpose.trim(), addressedTo: v.addressedTo.trim() || null, submit }); setNote(t(submit ? 'letter.sent' : 'letter.saved', { no: out.docNo })); setV({ ...v, purpose: '', addressedTo: '' }); refresh(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(null); }
  };
  /** A row action: one at a time, its result said above the lists. */
  const act = async (key, fn, done) => {
    if (busy) return false;
    setBusy(key); setRowError(null); setNote(null);
    try { await fn(); if (done) setNote(done); refresh(); return true; } catch (e) { setRowError(errorInfo(e)); return false; } finally { setBusy(null); }
  };
  const remove = (r) => { if (window.confirm(t('letter.deleteAsk', { no: r.docNo }))) act(`del${r.id}`, () => ess.removeLetter(r.id), t('letter.deleted', { no: r.docNo })); };
  const issue = (r) => {
    const gross = Number(salary[r.id]);
    if (r.letterType === 'SALARY' && !(gross > 0)) { setRowError({ form: t('letter.check.salary'), fields: {}, row: r.id }); return; }
    if (window.confirm(t('letter.issueAsk', { no: r.docNo, name: r.employee ?? '' }))) act(`iss${r.id}`, () => ess.issueLetter(r.id, r.letterType === 'SALARY' ? { salaryMonthly: gross } : {}), t('letter.issued', { no: r.docNo }));
  };
  const sendWithdraw = async () => {
    if (reason.trim().length < 5) { setRowError({ form: t('letter.check.reason'), fields: { reason: t('letter.check.reason') } }); return; }
    if (await act(`wd${withdraw.id}`, () => ess.withdrawLetter(withdraw.id, reason.trim()), t('letter.withdrawn', { no: withdraw.docNo }))) { setWithdraw(null); setReason(''); }
  };
  const row = (r, issue_) => (
    <tr key={r.id} data-testid={issue_ ? 'lq-row' : 'lr-row'} data-status={r.status}>
      <th scope="row" data-label={tt('letterRequest.no')}>{r.docNo}</th><td data-label={t('letter.type')}>{t(`letter.${r.letterType}`)}{issue_ ? ` · ${r.employee}` : ''}</td><td data-label={t('letter.purpose')}>{r.purpose}</td>
      <td data-label={tt('letterRequest.status')}><StatusBadge status={TONE[r.status] ?? (REQ_STATUS[r.status] ?? [r.status])[0]} label={r.statusLabel} /></td>
      <td data-label={tt('letterRequest.actions')}><span className="hr-said">
        {!issue_ && r.can.submit && <button type="button" className="btn btn-small" disabled={Boolean(busy)} aria-busy={busy === `sub${r.id}`} onClick={() => act(`sub${r.id}`, () => ess.submitLetter(r.id), t('letter.sent', { no: r.docNo }))} data-testid="lr-submit"><Truncate text={busy === `sub${r.id}` ? t('letter.sending') : t('letter.send')} /></button>}
        {!issue_ && r.can.delete && <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => remove(r)} aria-label={`${t('letter.delete')} ${r.docNo}`} data-testid="lr-delete"><Truncate text={t('letter.delete')} /></button>}
        {!issue_ && r.can.withdraw && <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => { setWithdraw(r); setReason(''); setRowError(null); }} aria-label={`${t('letter.withdraw')} ${r.docNo}`} data-testid="lr-withdraw"><Truncate text={t('letter.withdraw')} /></button>}
        {r.can.download && <a className="btn btn-small" href={`/api/v1/hr/ess/letters/${r.id}/content`} target="_blank" rel="noreferrer" data-testid="lr-download"><Truncate text={t('letter.download')} /></a>}
        {issue_ && r.can.issue && <>{r.letterType === 'SALARY' && <input type="number" min="1" inputMode="numeric" aria-label={`${tt('letterRequest.grossMonthlySalary')} ${r.docNo}`} aria-invalid={rowError?.row === r.id || undefined} placeholder={tt('letterRequest.month')} value={salary[r.id] ?? ''} onChange={(e) => setSalary({ ...salary, [r.id]: e.target.value })} data-testid="lq-salary" />} <button type="button" className="btn btn-small btn-primary" disabled={Boolean(busy)} aria-busy={busy === `iss${r.id}`} onClick={() => issue(r)} data-testid="lq-issue"><Truncate text={busy === `iss${r.id}` ? t('letter.working') : tt('letterRequest.issue')} /></button></>}
      </span></td>
    </tr>
  );
  const head = <thead><tr><th>{tt('letterRequest.no')}</th><th>{t('letter.type')}</th><th>{t('letter.purpose')}</th><th>{tt('letterRequest.status')}</th><th><span className="sr-only">{tt('letterRequest.actions')}</span></th></tr></thead>;
  return (
    <section aria-labelledby="lr-title" data-testid="letters" className="hr-cls hr-workspace">
      <PageHeader id="lr-title" title={t('letter.title')} subtitle={t('letter.intro')} />
      {note && <p className="mdm-banner" role="status" data-testid="lr-note">{note}</p>}
      {rowError?.form && <p className="field-error" role="alert" data-testid="lr-error">{rowError.form}{Object.keys(rowError.fields ?? {}).length && !withdraw ? ` ${Object.values(rowError.fields).join('; ')}` : ''}</p>}
      {unlinked ? <p className="mdm-banner" role="status" data-testid="lr-unlinked">{t('letter.unlinked')}</p> : (
        <form className="mdm-fields" noValidate aria-label={t('letter.title')} onSubmit={(e) => { e.preventDefault(); save(false); }} data-testid="lr-form">
          <div className="hr-full" data-testid="lr-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.purpose, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('letter.correlationId')} testid="lr-summary" /></div>
          <Field label={t('letter.type')} name="letterType" error={error}><select id={IDS.letterType} value={v.letterType} onChange={(e) => setType(e.target.value)} data-testid="lr-type">{TYPES.map((k) => <option key={k} value={k}>{t(`letter.${k}`)}</option>)}</select></Field>
          <Field label={t('letter.purpose')} name="purpose" error={error}><textarea id={IDS.purpose} rows="2" required maxLength={300} value={v.purpose} onChange={(e) => setV({ ...v, purpose: e.target.value })} data-testid="lr-purpose" /></Field>
          <Field label={t('letter.addressed')} name="addressedTo" error={error}><input id={IDS.addressedTo} value={v.addressedTo} maxLength={150} onChange={(e) => setV({ ...v, addressedTo: e.target.value })} data-testid="lr-to" /></Field>
          <ActionBar><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} onClick={() => save(false)} data-testid="lr-save"><Truncate text={busy === 'save' ? t('letter.saving') : t('letter.save')} /></button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="lr-send"><Truncate text={busy === 'send' ? t('letter.sending') : t('letter.send')} /></button></ActionBar>
        </form>
      )}
      {withdraw && (
        <form className="mdm-panel" noValidate aria-label={t('letter.withdrawTitle', { no: withdraw.docNo })} onSubmit={(e) => { e.preventDefault(); sendWithdraw(); }} data-testid="lr-reason-form">
          <p><strong>{t('letter.withdrawTitle', { no: withdraw.docNo })}</strong></p>
          <Field label={t('letter.reason')} name="reason" error={rowError}><textarea id="lr-f-reason" rows="2" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="lr-reason" /></Field>
          <ActionBar><button type="button" className="btn" onClick={() => { setWithdraw(null); setRowError(null); }}><Truncate text={t('letter.close')} /></button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={Boolean(busy)} data-testid="lr-reason-go"><Truncate text={busy ? t('letter.working') : t('letter.withdraw')} /></button></ActionBar>
        </form>
      )}
      {!unlinked && <h2><Truncate text={t('letter.mine')} lines={2} /></h2>}
      {unlinked ? null : mine.isPending ? <Skeleton label={t('letter.mine')} rows={2} /> : mine.isError ? <ErrorState error={mine.error} onRetry={mine.refetch} /> : (
        <>
          <AsOf query={mine} t={t} keys={['home.readAt', 'home.refresh', 'home.refreshing']} testid="lr-asof" />
          {mine.data.length === 0 ? <div data-testid="lr-none"><EmptyState compact title={t('letter.none')} /></div> : <div className="table-wrap" tabIndex={0} role="region" aria-label={t('letter.mine')}><table className="grid" data-testid="lr-table">{head}<tbody>{mine.data.map((r) => row(r, false))}</tbody></table></div>}
        </>
      )}
      {hr && (
        <>
          <h2><Truncate text={tt('letterRequest.hr')} lines={2} /></h2>
          {queue.isPending ? <Skeleton label={tt('letterRequest.hr')} rows={2} /> : queue.isError ? <ErrorState error={queue.error} onRetry={queue.refetch} /> : (
            <>
              <AsOf query={queue} t={t} keys={['home.readAt', 'home.refresh', 'home.refreshing']} testid="lq-asof" />
              {queue.data.length === 0 ? <div data-testid="lq-none"><EmptyState compact title={t('letter.noneHr')} /></div> : <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('letterRequest.requestsOfEveryone')}><table className="grid" data-testid="lq-table">{head}<tbody>{queue.data.map((r) => row(r, true))}</tbody></table></div>}
            </>
          )}
        </>
      )}
      <p className="small hr-links"><Link to="/my-hr"><Truncate text={t('home.title')} /></Link></p>
    </section>
  );
}
