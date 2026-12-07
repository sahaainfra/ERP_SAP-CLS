import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { aw, dayIST, inr, tdr } from './api.js';
import { TimelinePanel, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct } from './cls.js';
import { checkOutcome, checkRound } from './checks.js';

// Award / Loss (business development, part 08.03, FR-06, FR-07): the negotiation rounds with the client, then the outcome of a submitted tender. A win records the letter of acceptance and the contract value and the director accepts it;
// a loss records who won and why. Once approved the tender is closed as awarded or lost, the EMD refund falls due, the opportunity follows and the award is announced for the project set-up (part 10.02, not built yet).
// P286: the outcome checked first (a win's letter of acceptance with a date today or earlier and a contract value above 0; a loss's reason) and a negotiation round (held today or earlier, what was discussed) in a summary linked to
// each field, what was typed kept; sending for approval asked first, with the outcome and value; withdraw and cancel ask their reason on the page; one action at a time; read in India time; links by right; 44 px targets.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
const blank = { outcome: 'WON', loaNo: '', loaDate: '', awardedValue: '', awardedTo: '', lossReasonCode: '', lossReason: '' };
const IDS = { loaNo: 'aw-f-loa', loaDate: 'aw-f-loa-date', awardedValue: 'aw-f-value', awardedTo: 'aw-f-to', lossReasonCode: 'aw-f-loss-code', lossReason: 'aw-f-loss-reason', outcome: 'aw-f-outcome', heldOn: 'aw-f-held', ourOffer: 'aw-f-offer', clientCounter: 'aw-f-counter', notes: 'aw-f-notes' };
export default function AwardPage() {
  const t = useT('bd');
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const act = useAct('bd'); const { busy, run, ask, error, setError, note } = act;
  const params = useSearch();
  const id = Number(params.get('id')) || null; const tenderParam = Number(params.get('tenderId')) || null;
  const q = useQuery({ queryKey: ['bd', 'award', id, tenderParam], queryFn: () => (id ? aw.award(id) : aw.tenderAward(tenderParam)), enabled: Boolean(id || tenderParam), retry: false });
  const a = q.data; const tenderId = a?.tenderId ?? tenderParam;
  const tq = useQuery({ queryKey: ['bd', 'tender', tenderId], queryFn: () => tdr.tender(tenderId), enabled: Boolean(tenderId) && !q.isPending, retry: false });
  const nq = useQuery({ queryKey: ['bd', 'negotiations', tenderId], queryFn: () => aw.negotiations(tenderId), enabled: Boolean(tenderId) && !a, retry: false });
  const rq = useQuery({ queryKey: ['bd', 'results', tenderId], queryFn: () => aw.results(tenderId), enabled: Boolean(tenderId) && !a, retry: false });
  usePageTitle(a ? a.docNo : t('aw.record'));
  const [v, setV] = useState(blank); const [neg, setNeg] = useState({ heldOn: dayIST(0), ourOffer: '', clientCounter: '', notes: '' });
  useEffect(() => { if (a) setV({ outcome: a.outcome, loaNo: a.loaNo ?? '', loaDate: a.loaDate ?? '', awardedValue: a.awardedValue ?? '', awardedTo: a.awardedTo ?? '', lossReasonCode: a.lossReasonCode ?? '', lossReason: a.lossReason ?? '' }); }, [a?.id, a?.rowVersion]);
  if (!id && !tenderParam) return <ErrorState error={new Error(t('bid.noTender'))} />;
  if (q.error?.status === 403 || tq.error?.status === 403) return <NoPermission what={t('aw.record')} permission="bd.award.view" />;
  if (q.isPending || tq.isPending) return <Skeleton label={t('aw.record')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (tq.isError) return <ErrorState error={tq.error} onRetry={tq.refetch} />;
  const tn = tq.data; const negotiations = a ? a.negotiations : nq.data ?? []; const results = a ? a.results : rq.data?.rows ?? [];
  const labels = { loaNo: t('aw.loaNo'), loaDate: t('aw.loaDate'), awardedValue: t('aw.value'), awardedTo: t('aw.awardedTo'), lossReasonCode: t('aw.lossCode'), lossReason: t('aw.lossReason'), outcome: t('aw.outcome'), heldOn: t('int.date'), ourOffer: t('aw.ourOffer'), clientCounter: t('aw.counter'), notes: t('aw.negNotes') };
  const summary = <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.outcome, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="aw-error" />;
  const fine = (local) => { if (!Object.keys(local).length) return true; setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`)])) }); return false; };
  const working = (k, label) => (busy === k ? t('cls.working') : label);
  const body = () => ({ outcome: v.outcome, ...(v.outcome === 'WON' ? { loaNo: v.loaNo.trim() || null, loaDate: v.loaDate || null, awardedValue: v.awardedValue === '' ? null : Number(v.awardedValue) } : { awardedTo: v.awardedTo.trim() || null, lossReasonCode: v.lossReasonCode || null, lossReason: v.lossReason.trim() || null }) });
  const editable = a ? a.can.edit : perms.includes('bd.award.create') && tn.stage === 'SUBMITTED';
  const reasons = a?.lostReasons ?? rq.data?.lostReasons ?? [];
  const sendAsk = (x) => (x.outcome === 'WON' ? t('aw.sendWonAsk', { no: tn.docNo, value: inr(x.awardedValue), loa: x.loaNo }) : t('aw.sendLostAsk', { no: tn.docNo, to: x.awardedTo || '—' }));
  const save = async (submit) => {
    if (busy) return;
    if (!fine(checkOutcome(v, { today: dayIST(0) }))) return;
    if (submit && !ask(sendAsk(v))) return;
    if (a) { const r = await run(submit ? 'send' : 'save', () => aw.updateAward(a.id, { ...body(), version: a.rowVersion }), t('act.saved')); if (r && submit) await run('send', () => aw.awardAct(a.id, 'submit'), t('aw.sent')); return; }
    const r = await run(submit ? 'send' : 'save', () => aw.createAward({ tenderId, ...body(), submit }), submit ? t('aw.sent') : t('act.saved')); if (r?.id) navigateTo(`/bd/award?id=${r.id}`, { force: true });
  };
  const addRound = async (e) => {
    e.preventDefault();
    if (!fine(checkRound(neg, { today: dayIST(0) }))) return;
    if (await run('round', () => aw.addNegotiation(tenderId, { heldOn: neg.heldOn, ourOffer: neg.ourOffer === '' ? null : Number(neg.ourOffer), clientCounter: neg.clientCounter === '' ? null : Number(neg.clientCounter), notes: neg.notes.trim() }), t('aw.negSaved'))) setNeg({ ...neg, ourOffer: '', clientCounter: '', notes: '' });
  };
  const ASKS = {
    withdraw: { go: t('act.withdraw'), send: (x) => aw.awardAct(a.id, 'withdraw', { reason: x }), done: t('act.withdrawn') },
    cancel: { go: t('act.cancel'), send: (x) => aw.awardAct(a.id, 'cancel', { reason: x }), done: t('act.cancelled') },
  };
  const asked = act.asking && ASKS[act.asking];
  const l1 = results.find((r) => r.rank === 1);
  const canTender = perms.includes('bd.tender.view');
  const links = [['bd.award.view', '/bd/awards', t('aw.list')], ['bd.award.view', `/bd/bid-results?tenderId=${tenderId}`, t('res.title')], ['bd.emd.view', '/bd/emd', t('emd.register')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="aw-title" data-testid="award" data-status={a?.status ?? 'NEW'} className="hr-cls bd-pages">
      <header>
        <PageHeader id="aw-title" title={a ? <>{t(a.outcome === 'WON' ? 'aw.won' : 'aw.lost')} {a.docNo} <StatusBadge status={TONE[a.status]} label={a.statusLabel} /></> : t('aw.record')} subtitle={<>{canTender ? <Link to={`/bd/tender?id=${tn.id}`}>{tn.docNo}</Link> : tn.docNo} · {tn.nameOfWork} · {t(`tstage.${tn.stage}`)}</>} />
        <AsOf query={q} t={t} testid="aw-asof" />
        {summary}{note && <p className="mdm-banner" role="status" data-testid="aw-note">{note}</p>}
        {a && <div className="actions-row no-print" data-testid="aw-actions">
          {a.can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (ask(sendAsk({ outcome: a.outcome, awardedValue: a.awardedValue, loaNo: a.loaNo, awardedTo: a.awardedTo }))) run('submit', () => aw.awardAct(a.id, 'submit'), t('aw.sent')); }} data-testid="aw-submit">{working('submit', t('aw.send'))}</button>}
          {a.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="aw-withdraw">{t('act.withdraw')}</button>}
          {a.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="aw-cancel">{t('act.cancel')}</button>}
          {a.can.print && <a className="btn" href={`/api/v1/bd/awards/${a.id}/print`} target="_blank" rel="noreferrer" data-testid="aw-print">{t('act.print')}</a>}
        </div>}
        {asked && <ReasonPanel title={`${asked.go}: ${a.docNo}`} label={t('act.reason')} short={t('act.why')} go={asked.go} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (x) => Boolean(await run(act.asking, () => asked.send(x), asked.done, act.setAskError))} onClose={act.stop} testid="aw-reason" />}
      </header>
      {results.length > 0 && <p data-testid="aw-results">{t('aw.opening', { n: results.length })} {results.filter((r) => r.rank && r.rank <= 3).map((r) => `L${r.rank} ${r.bidder} ${inr(r.quoted)}`).join(' · ')}</p>}
      <div className="mdm-panel" data-testid="aw-negotiations">
        <h2>{t('aw.negotiations')}</h2>
        {negotiations.length === 0 ? <p className="muted">{t('aw.noNegotiations')}</p> : <ol className="mdm-list">{negotiations.map((n) => <li key={n.id} data-testid="aw-round">{t('aw.round', { n: n.round })} · {n.heldOn} · {t('aw.ourOffer')} {inr(n.ourOffer)} · {t('aw.counter')} {inr(n.clientCounter)}<br />{n.notes}</li>)}</ol>}
        {tn.stage === 'SUBMITTED' && perms.includes('bd.award.create') && (
          <form className="mdm-fields" noValidate onSubmit={addRound} data-testid="aw-neg-form" aria-label={t('aw.negotiations')}>
            <Field label={t('int.date')} name="heldOn" error={error}><input id={IDS.heldOn} type="date" value={neg.heldOn} onChange={(e) => setNeg({ ...neg, heldOn: e.target.value })} data-testid="aw-neg-held" /></Field>
            <Field label={t('aw.ourOffer')} name="ourOffer" error={error}><input id={IDS.ourOffer} type="number" min="0" step="0.01" inputMode="decimal" value={neg.ourOffer} onChange={(e) => setNeg({ ...neg, ourOffer: e.target.value })} data-testid="aw-neg-offer" /></Field>
            <Field label={t('aw.counter')} name="clientCounter" error={error}><input id={IDS.clientCounter} type="number" min="0" step="0.01" inputMode="decimal" value={neg.clientCounter} onChange={(e) => setNeg({ ...neg, clientCounter: e.target.value })} data-testid="aw-neg-counter" /></Field>
            <Field label={t('aw.negNotes')} name="notes" error={error}><textarea id={IDS.notes} rows={2} maxLength={2000} value={neg.notes} onChange={(e) => setNeg({ ...neg, notes: e.target.value })} required data-testid="aw-neg-notes" /></Field>
            <div className="actions hr-full"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'round'} data-testid="aw-neg-save">{working('round', t('aw.addRound'))}</button></div>
          </form>)}
      </div>
      <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(true); }} data-testid="aw-form" aria-label={t('aw.outcome')}>
        <h2 className="hr-full">{t('aw.outcome')}</h2>
        <fieldset disabled={!editable} className="mdm-fields hr-full">
          <div role="radiogroup" aria-label={t('aw.outcome')} className="actions hr-full" id={IDS.outcome}>{['WON', 'LOST'].map((o) => <label key={o}><input type="radio" name="outcome" checked={v.outcome === o} onChange={() => { setV({ ...v, outcome: o }); setError(null); }} data-testid={`aw-outcome-${o}`} /> {t(o === 'WON' ? 'aw.won' : 'aw.lost')}</label>)}</div>
          {v.outcome === 'WON' ? (<>
            <Field label={t('aw.loaNo')} name="loaNo" error={error}><input id={IDS.loaNo} value={v.loaNo} maxLength={80} onChange={(e) => setV({ ...v, loaNo: e.target.value })} data-testid="aw-loa" /></Field>
            <Field label={t('aw.loaDate')} name="loaDate" error={error}><input id={IDS.loaDate} type="date" value={v.loaDate} onChange={(e) => setV({ ...v, loaDate: e.target.value })} data-testid="aw-loa-date" /></Field>
            <Field label={t('aw.value')} name="awardedValue" error={error}><input id={IDS.awardedValue} type="number" min="0" step="0.01" inputMode="decimal" value={v.awardedValue} onChange={(e) => setV({ ...v, awardedValue: e.target.value })} data-testid="aw-value" /></Field>
          </>) : (<>
            <Field label={t('aw.awardedTo')} name="awardedTo" error={error} hint={l1 && !l1.isUs ? t('aw.l1Hint', { name: l1.bidder }) : undefined}><input id={IDS.awardedTo} value={v.awardedTo} maxLength={160} onChange={(e) => setV({ ...v, awardedTo: e.target.value })} data-testid="aw-to" /></Field>
            <Field label={t('aw.lossCode')} name="lossReasonCode" error={error}><select id={IDS.lossReasonCode} value={v.lossReasonCode} onChange={(e) => setV({ ...v, lossReasonCode: e.target.value })} data-testid="aw-loss-code"><option value="">–</option>{reasons.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}</select></Field>
            <Field label={t('aw.lossReason')} name="lossReason" error={error}><textarea id={IDS.lossReason} rows={2} maxLength={1000} value={v.lossReason} onChange={(e) => setV({ ...v, lossReason: e.target.value })} data-testid="aw-loss-reason" /></Field>
          </>)}
          {editable && <div className="actions hr-full"><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} onClick={() => save(false)} data-testid="aw-save">{working('save', t('act.saveDraft'))}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} data-testid="aw-send">{working('send', t('aw.send'))}</button></div>}
        </fieldset>
      </form>
      {a && <>
        <h2>{t('aw.files')}</h2>
        <AttachmentList entity="tdr_award" entityId={a.id} canEdit={a.can.edit} />
        {a.can.edit && <FileUploader entity="tdr_award" entityId={a.id} />}
        <TimelinePanel kind={`aw-${a.id}-${a.rowVersion}`} load={async () => a.history} />
      </>}
      {links.length > 0 && <p className="small hr-links" data-testid="aw-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
