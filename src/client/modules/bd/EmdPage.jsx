import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { EMD_MODES, aw, dayIST, inr, tdr } from './api.js';
import { TimelinePanel, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct } from './cls.js';
import { checkEmd, checkInstrument, checkRefund } from './checks.js';

// EMD / Fee (business development, part 08.03, FR-02, BR-02): the EMD or tender fee of a tender is asked of finance (mode, amount, payee, the day it is needed); estimation, the accounts manager and the CFO approve; accounts records the instrument (number, bank, validity) and,
// after the result, follows the refund (asked for, received, forfeited or adjusted into the security of the contract). The amount is the tender's unless the tender exempts it, with the reason.
// P282: each form checked first (an exemption says why, needed by the submission; the instrument's number, a date today or earlier, a bank guarantee's validity; a refund's reference) in a summary linked to each field, what was typed kept;
// sending to finance and a forfeit asked first; withdraw, cancel and amend ask their reason on the page; one action at a time; read in India time; the tender link and the register link by right; 44 px targets.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
const RTONE = { NOT_APPLICABLE: 'CANCELLED', NOT_DUE: 'DRAFT', DUE: 'AT_RISK', REQUESTED: 'IN_REVIEW', REFUNDED: 'COMPLETED', FORFEITED: 'REJECTED', ADJUSTED: 'COMPLETED' };
const IDS = { mode: 'emd-f-mode', exemptionReason: 'emd-f-exemption', payee: 'emd-f-payee', neededBy: 'emd-f-needed', instrumentNo: 'emd-f-instrument', bank: 'emd-f-bank', issueDate: 'emd-f-issued', validUntil: 'emd-f-valid', reference: 'emd-f-refund-ref', note: 'emd-f-refund-note', date: 'emd-f-refund-date', amount: 'emd-f-amount' };
export default function EmdPage() {
  const t = useT('bd');
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const act = useAct('bd'); const { busy, run, ask, error, setError, note } = act;
  const params = useSearch();
  const id = Number(params.get('id')) || null; const tenderId = Number(params.get('tenderId')) || null; const kind = params.get('kind') === 'FEE' ? 'FEE' : 'EMD';
  const q = useQuery({ queryKey: ['bd', 'emd', id], queryFn: () => aw.emd(id), enabled: Boolean(id), retry: false });
  const tq = useQuery({ queryKey: ['bd', 'tender', tenderId], queryFn: () => tdr.tender(tenderId), enabled: !id && Boolean(tenderId), retry: false });
  const e = q.data;
  usePageTitle(e ? e.docNo : t(kind === 'FEE' ? 'emd.newFee' : 'emd.newEmd'));
  const [v, setV] = useState({ mode: kind === 'FEE' ? 'ONLINE' : 'BG', payee: '', neededBy: '', exemptionReason: '' });
  const [iss, setIss] = useState({ instrumentNo: '', bank: '', issueDate: dayIST(0), validUntil: '' }); const [rf, setRf] = useState(null);
  if (!id && !tenderId) return <ErrorState error={new Error(t('bid.noTender'))} />;
  if ((id && q.error?.status === 403) || tq.error?.status === 403) return <NoPermission what={t('emd.register')} permission="bd.emd.view" />;
  if ((id && q.isPending) || (!id && tq.isPending)) return <Skeleton label={t('emd.register')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (tq.isError) return <ErrorState error={tq.error} onRetry={tq.refetch} />;
  const canTender = perms.includes('bd.tender.view');
  const tenderLink = (tid, no) => (canTender ? <Link to={`/bd/tender?id=${tid}`}>{no}</Link> : no);
  const labels = { mode: t('emd.mode'), exemptionReason: t('emd.exemption'), payee: t('emd.payee'), neededBy: t('emd.neededBy'), instrumentNo: t('emd.instrumentNo'), bank: t('emd.bank'), issueDate: t('emd.issueDate'), validUntil: t('cr.validUntil'), reference: t('emd.refundRef'), note: t('comp.note'), date: t('int.date'), amount: t('emd.amount') };
  const summary = <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'emd-f-mode', labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="emd-error" />;
  /** Says what is wrong (the check's keys worded) and resolves false, or resolves true. */
  const fine = (local, vars = {}) => { if (!Object.keys(local).length) return true; setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`, vars)])) }); return false; };
  const working = (k, label) => (busy === k ? t('cls.working') : label);
  const links = perms.includes('bd.emd.view') && <p className="small hr-links" data-testid="emd-links"><Link to="/bd/emd">{t('emd.register')}</Link></p>;
  if (!id) {
    const tn = tq.data; const amount = kind === 'EMD' ? tn.emd : tn.tenderFee; const deadline = tn.submissionAt?.slice(0, 10);
    const create = async (submit) => {
      if (!fine(checkEmd(v, { deadline }), { deadline })) return;
      if (submit && !ask(t('emd.sendAsk', { kind: t(kind === 'FEE' ? 'emd.fee' : 'emd.emd'), amount: inr(v.mode === 'EXEMPT' ? 0 : amount), no: tn.docNo }))) return;
      const r = await run(submit ? 'send' : 'save', () => aw.createEmd({ tenderId, kind, mode: v.mode, payee: v.payee.trim() || null, neededBy: v.neededBy || null, ...(v.mode === 'EXEMPT' ? { amount: 0, exemptionReason: v.exemptionReason.trim() } : {}), submit }));
      if (r?.id) navigateTo(`/bd/emd/record?id=${r.id}`, { force: true });
    };
    return (
      <section aria-labelledby="emd-title" data-testid="emd-new" className="hr-cls bd-pages">
        <PageHeader id="emd-title" title={t(kind === 'FEE' ? 'emd.newFee' : 'emd.newEmd')} subtitle={<>{tenderLink(tn.id, tn.docNo)} · {tn.nameOfWork} · {t('emd.asked', { amount: inr(amount) })}</>} />
        <AsOf query={tq} t={t} testid="emd-asof" />
        <form className="mdm-panel mdm-fields" noValidate onSubmit={(x) => { x.preventDefault(); create(true); }} data-testid="emd-form" aria-label={t(kind === 'FEE' ? 'emd.newFee' : 'emd.newEmd')}>
          <div className="hr-full">{summary}</div>
          <Field label={t('emd.mode')} name="mode" error={error}><select id={IDS.mode} value={v.mode} onChange={(x) => setV({ ...v, mode: x.target.value })} data-testid="emd-mode">{EMD_MODES.filter((m) => kind === 'EMD' || m !== 'BG').map((m) => <option key={m} value={m}>{t(`emdmode.${m}`)}</option>)}</select></Field>
          <Field label={t('emd.amount')} name="amount" error={error}><input id={IDS.amount} value={v.mode === 'EXEMPT' ? '0' : String(amount)} readOnly data-testid="emd-amount" /></Field>
          {v.mode === 'EXEMPT' && <Field label={t('emd.exemption')} name="exemptionReason" error={error}><input id={IDS.exemptionReason} value={v.exemptionReason} maxLength={500} onChange={(x) => setV({ ...v, exemptionReason: x.target.value })} required data-testid="emd-exemption" /></Field>}
          <Field label={t('emd.payee')} name="payee" error={error}><input id={IDS.payee} value={v.payee} maxLength={160} onChange={(x) => setV({ ...v, payee: x.target.value })} data-testid="emd-payee" /></Field>
          <Field label={t('emd.neededBy')} name="neededBy" error={error} hint={deadline ? t('emd.neededHint', { deadline }) : undefined}><input id={IDS.neededBy} type="date" value={v.neededBy} onChange={(x) => setV({ ...v, neededBy: x.target.value })} data-testid="emd-needed" /></Field>
          <div className="actions hr-full"><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} onClick={() => create(false)} data-testid="emd-save">{working('save', t('act.saveDraft'))}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} data-testid="emd-send">{working('send', t('emd.send'))}</button></div>
        </form>
        {links}
      </section>
    );
  }
  const ASKS = {
    withdraw: { go: t('act.withdraw'), send: (x) => aw.emdAct(id, 'withdraw', { reason: x }), done: t('act.withdrawn') },
    cancel: { go: t('act.cancel'), send: (x) => aw.emdAct(id, 'cancel', { reason: x }), done: t('act.cancelled') },
    amend: { go: t('act.amend'), send: (x) => aw.emdAct(id, 'amend', { reason: x, version: e.rowVersion }), done: t('emd.amended') },
  };
  const a = act.asking && ASKS[act.asking];
  const sendAsk = () => t('emd.sendAsk', { kind: t(e.kind === 'FEE' ? 'emd.fee' : 'emd.emd'), amount: inr(e.amount), no: e.tenderNo });
  const issue = () => { if (fine(checkInstrument(iss, { mode: e.mode, today: dayIST(0) }))) run('issue', () => aw.emdAct(id, 'issue', { instrumentNo: iss.instrumentNo.trim(), bank: iss.bank.trim() || null, issueDate: iss.issueDate, ...(e.mode === 'BG' && iss.validUntil ? { validUntil: iss.validUntil } : {}) }), t('emd.issued')); };
  const refund = async () => {
    if (!fine(checkRefund(rf, { today: dayIST(0) }))) return;
    if (rf.action === 'FORFEITED' && !ask(t('emd.forfeitAsk', { no: e.docNo, amount: inr(e.amount) }))) return;
    if (await run('refund', () => aw.emdAct(id, 'refund', { action: rf.action, date: rf.date, reference: rf.reference.trim() || null, note: rf.note.trim() || null }), t('emd.refundSaved'))) setRf(null);
  };
  return (
    <section aria-labelledby="emd-title" data-testid="emd" data-status={e.status} data-refund={e.refundStatus} className="hr-cls bd-pages">
      <header>
        <PageHeader id="emd-title" title={<>{e.kind === 'EMD' ? t('emd.emd') : t('emd.fee')} {e.docNo} <StatusBadge status={TONE[e.status]} label={e.statusLabel} /> <StatusBadge status={RTONE[e.refundStatus]} label={t(`refund.${e.refundStatus}`)} /></>} subtitle={<>{tenderLink(e.tenderId, e.tenderNo)} · {e.nameOfWork}</>} />
        <dl className="op-figures" data-testid="emd-figures"><div><dt>{t('emd.amount')}</dt><dd data-testid="emd-fig-amount">{inr(e.amount)}</dd></div><div><dt>{t('emd.mode')}</dt><dd>{t(`emdmode.${e.mode}`)}</dd></div><div><dt>{t('emd.instrument')}</dt><dd data-testid="emd-instrument">{e.instrumentNo ?? '—'}{e.bank ? ` · ${e.bank}` : ''}</dd></div><div><dt>{t('cr.validUntil')}</dt><dd data-testid="emd-valid-until" className={e.expiring ? 'field-error' : ''}>{e.validUntil ?? '—'}{e.expiring ? <span className="small"> · {t('emd.expiring')}</span> : null}</dd></div>{e.ageDays != null && <div><dt>{t('emd.age')}</dt><dd data-testid="emd-age">{t('emd.ageDays', { n: e.ageDays, b: e.ageBucket })}</dd></div>}</dl>
        <AsOf query={q} t={t} testid="emd-asof" />
        {!rf && summary}{note && <p className="mdm-banner" role="status" data-testid="emd-note">{note}</p>}
        <div className="actions-row no-print" data-testid="emd-actions">
          {e.can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (ask(sendAsk())) run('submit', () => aw.emdAct(id, 'submit'), t('emd.sent')); }} data-testid="emd-submit">{working('submit', t('emd.send'))}</button>}
          {e.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="emd-withdraw">{t('act.withdraw')}</button>}
          {e.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="emd-cancel">{t('act.cancel')}</button>}
          {e.can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="emd-amend">{t('act.amend')}</button>}
          {e.can.print && <a className="btn" href={`/api/v1/bd/emd/${id}/print`} target="_blank" rel="noreferrer" data-testid="emd-print">{t('act.print')}</a>}
        </div>
        {a && <ReasonPanel title={`${a.go}: ${e.docNo}`} label={t('act.reason')} short={t('act.why')} go={a.go} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (x) => Boolean(await run(act.asking, () => a.send(x), a.done, act.setAskError))} onClose={act.stop} testid="emd-reason" />}
      </header>
      {e.can.issue && (
        <form className="mdm-panel mdm-fields" noValidate onSubmit={(x) => { x.preventDefault(); issue(); }} data-testid="emd-issue" aria-label={t('emd.record')}>
          <h2 className="hr-full">{t('emd.record')}</h2>
          <Field label={e.mode === 'ONLINE' ? t('emd.utr') : t('emd.instrumentNo')} name="instrumentNo" error={error}><input id={IDS.instrumentNo} value={iss.instrumentNo} maxLength={60} onChange={(x) => setIss({ ...iss, instrumentNo: x.target.value })} required data-testid="emd-instrument-no" /></Field>
          <Field label={t('emd.bank')} name="bank" error={error}><input id={IDS.bank} value={iss.bank} maxLength={120} onChange={(x) => setIss({ ...iss, bank: x.target.value })} data-testid="emd-bank" /></Field>
          <Field label={t('emd.issueDate')} name="issueDate" error={error}><input id={IDS.issueDate} type="date" value={iss.issueDate} onChange={(x) => setIss({ ...iss, issueDate: x.target.value })} data-testid="emd-issued" /></Field>
          {e.mode === 'BG' && <Field label={t('cr.validUntil')} name="validUntil" error={error}><input id={IDS.validUntil} type="date" value={iss.validUntil} onChange={(x) => setIss({ ...iss, validUntil: x.target.value })} required data-testid="emd-valid" /></Field>}
          <div className="actions hr-full"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'issue'} data-testid="emd-issue-save">{working('issue', t('act.save'))}</button></div>
        </form>)}
      {e.can.refund && (
        <div className="mdm-panel" data-testid="emd-refund">
          <h2>{t('emd.refundTitle')}</h2>
          <div className="actions">{['REQUESTED', 'REFUNDED', 'FORFEITED', 'ADJUSTED'].filter((x) => x !== 'REQUESTED' || e.refundStatus === 'DUE').map((x) => <button key={x} type="button" className={`btn${x === 'REFUNDED' ? ' btn-primary' : ''}`} disabled={Boolean(busy)} aria-pressed={rf?.action === x} onClick={() => { setError(null); setRf({ action: x, reference: '', note: '', date: dayIST(0) }); }} data-testid={`emd-refund-${x}`}>{t(`refundact.${x}`)}</button>)}</div>
          {rf && (
            <form className="mdm-fields" noValidate onSubmit={(x) => { x.preventDefault(); refund(); }} data-testid="emd-refund-form" aria-label={t(`refundact.${rf.action}`)}>
              <div className="hr-full">{summary}</div>
              {rf.action === 'REFUNDED' && <Field label={t('emd.refundRef')} name="reference" error={error}><input id={IDS.reference} value={rf.reference} maxLength={80} onChange={(x) => setRf({ ...rf, reference: x.target.value })} required data-testid="emd-refund-ref" /></Field>}
              <Field label={t('comp.note')} name="note" error={error}><input id={IDS.note} value={rf.note} maxLength={500} onChange={(x) => setRf({ ...rf, note: x.target.value })} data-testid="emd-refund-note" /></Field>
              <Field label={t('int.date')} name="date" error={error}><input id={IDS.date} type="date" value={rf.date} onChange={(x) => setRf({ ...rf, date: x.target.value })} data-testid="emd-refund-date" /></Field>
              <div className="actions hr-full"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setRf(null); setError(null); }} data-testid="emd-refund-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'refund'} data-testid="emd-refund-save">{working('refund', t('act.save'))}</button></div>
            </form>)}
        </div>)}
      {e.refundedOn && <p data-testid="emd-refunded">{t(`refund.${e.refundStatus}`)}: {e.refundedOn}{e.refundRef ? ` · ${e.refundRef}` : ''}{e.refundNote ? ` · ${e.refundNote}` : ''}</p>}
      <h2>{t('emd.files')}</h2>
      <AttachmentList entity="tdr_emd" entityId={id} canEdit />
      <FileUploader entity="tdr_emd" entityId={id} />
      <TimelinePanel kind={`emd-${id}-${e.rowVersion}`} load={async () => e.history} />
      {links}
    </section>
  );
}
