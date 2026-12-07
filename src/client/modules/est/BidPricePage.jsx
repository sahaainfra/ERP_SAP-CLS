import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { bidPreview, est, fetchFile, inr, rv } from './api.js';
import { EstimatePicker, useSearch } from './parts.jsx';
import { SummaryTable } from './ReviewPage.jsx';
import { checkDiscount } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Bid Price Finalisation (part 09.03, FR-02, FR-05, BR-01, BR-02): the discount or rebate on the selling amount with its reason (the bid price follows at once; above the threshold the director approves it before the estimate
// is sent), the summary of the bid price, and the priced BOQ in the client's format: Excel, PDF or print, with the rates in figures and in words. A BOQ of an estimate not yet approved is marked as a draft, not for submission.
// P302: read in India time with Refresh; what the server refuses (a percentage outside 0 to 100 or with more than 2 decimals, a discount above 0 without a reason of 10 characters) said in a summary linked
// to the field before anything is sent, the values typed kept on a refusal; the save sends the version read, so a change by someone else is said, not overwritten; sending to the director asked first with the
// discount and the bid price; the withdrawal's reason asked on the page instead of a browser prompt; one action at a time, each export saying it is working; the live figures announced; the estimate and the
// review linked by right; 44 px targets. The bid price and the words are the server's; the live figures use the server's own rounding (bidPreview).
const DTONE = { NOT_REQUIRED: 'APPROVED', DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
const LABELS = { discountPct: 'bid.discountPct', discountReason: 'bid.reason' };
export default function BidPricePage() {
  const t = useT('est');
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const sp = useSearch(); const sid = Number(sp.get('summary')) || null;
  const sq = useQuery({ queryKey: ['est', 'of-summary', sid], queryFn: () => rv.ofSummary(sid), enabled: Boolean(sid), retry: false });
  const id = Number(sp.get('id')) || sq.data?.estimateId || null;
  const q = useQuery({ queryKey: ['est', 'review', id], queryFn: () => rv.panel(id), enabled: Boolean(id), retry: false });
  const lq = useQuery({ queryKey: ['est', 'all'], queryFn: () => est.list({ pageSize: 100 }), enabled: !id && !sid, retry: false });
  const x = q.data;
  usePageTitle(x ? `${t('bid.title')} ${x.estimate.ref}` : t('bid.title'));
  const [v, setV] = useState({ discountPct: '0', discountReason: '' }); const [words, setWords] = useState(true); const [mine, setMine] = useState(null);
  const act = useAct('est');
  useEffect(() => { if (x) setV({ discountPct: x.summary.discountPct, discountReason: x.summary.discountReason ?? '' }); }, [x?.summary.rowVersion, x?.estimate.id]);
  if (!id && !sid) {
    const rows = lq.data?.data ?? [];
    return (
      <section aria-labelledby="bid-h" data-testid="bid-none" className="hr-cls bd-pages">
        <PageHeader id="bid-h" title={t('bid.title')} subtitle={t('rev.choose')} />
        {lq.isPending ? <Skeleton label={t('bid.title')} rows={2} /> : lq.isError ? <ErrorState error={lq.error} onRetry={lq.refetch} />
          : rows.length === 0 ? <p className="muted" role="status" data-testid="bid-no-estimates">{t('rev.noEstimates')}</p>
            : <div className="mdm-panel mdm-fields"><EstimatePicker id="bid-pick" value={null} onChange={(n) => n && navigateTo(`/est/bid-price?id=${n}`)} rows={rows} label={t('imp.estimate')} /></div>}
        {perms.includes('est.estimate.view') && <p className="small hr-links"><Link to="/est/estimates">{t('list.title')}</Link></p>}
      </section>
    );
  }
  if (q.error?.status === 403 || sq.error?.status === 403) return <NoPermission what={t('bid.title')} permission="est.review.view" />;
  if (sq.isError) return <ErrorState error={sq.error} onRetry={sq.refetch} />;
  if (!id || q.isPending) return <Skeleton label={t('bid.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const { busy, error, note } = act;
  const s = x.summary; const e = x.estimate; const edit = x.can.editBid && s.discountStatus !== 'SUBMITTED';
  const p = bidPreview(s.selling, v.discountPct, s.gstPct); const over = Number(v.discountPct || 0) > Number(s.thresholdPct);
  const said = mine ?? error;
  const save = async (ev) => {
    ev.preventDefault();
    const f = checkDiscount(v);
    if (Object.keys(f).length) { setMine({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, m]) => [k, t(`check.${m}`)])) }); return; }
    setMine(null);
    await act.run('save', () => rv.discount(e.id, { discountPct: String(v.discountPct || '0'), discountReason: v.discountReason.trim() || null, version: s.rowVersion }), t('bid.saved'));
  };
  const sendDirector = async () => {
    setMine(null);
    if (!act.ask(t('bid.sendAsk', { pct: s.discountPct, bid: inr(s.bidPrice), ref: e.ref }))) return;
    await act.run('send', () => rv.discountAct(e.id, 'submit'), t('bid.sentDirector'));
  };
  const boq = (format) => act.run(format, () => fetchFile(`/est/estimates/${e.id}/priced-boq?format=${format}&words=${words}`, { open: format === 'html' }), format === 'html' ? null : t('bid.downloaded'));
  const w = (k, label) => (busy === k ? t('cls.working') : label);
  const changed = String(v.discountPct) !== String(s.discountPct) || (v.discountReason ?? '') !== (s.discountReason ?? '');
  return (
    <section aria-labelledby="bid-h" data-testid="bid-price" data-status={s.discountStatus} className="hr-cls bd-pages">
      <header>
        <PageHeader id="bid-h" title={<>{t('bid.title')} {e.ref} <StatusBadge status={DTONE[s.discountStatus]} label={t(`dstatus.${s.discountStatus}`)} /></>} subtitle={<><Link to={`/est/review?id=${e.id}`}>{e.title}</Link> · {e.statusLabel}{e.status !== 'APPROVED' ? ` · ${t('bid.notForBid')}` : ''}</>} />
        <AsOf query={q} t={t} testid="bid-asof" />
        {note && <p className="mdm-banner" role="status" data-testid="bid-note">{note}</p>}
      </header>
      <form className="mdm-panel mdm-fields" noValidate onSubmit={save} aria-label={t('bid.discount')} data-testid="bid-form">
        <h2 className="hr-wide">{t('bid.discount')}</h2>
        <div className="hr-full"><FormSummary title={said?.form ?? ''} items={Object.entries(said?.fields ?? {}).map(([k, m]) => [k === 'discountReason' ? 'bid-reason' : 'bid-pct', LABELS[k] ? t(LABELS[k]) : k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bid-error" /></div>
        {!x.can.editBid && <p className="small muted hr-wide" data-testid="bid-readonly">{t('bid.readOnly')}</p>}
        {s.discountStatus === 'SUBMITTED' && <p className="small muted hr-wide" role="status" data-testid="bid-with-director">{t('bid.withDirector')}</p>}
        <fieldset disabled={!edit} className="mdm-fields hr-wide">
          <legend className="sr-only">{t('bid.discount')}</legend>
          <Field label={t('bid.discountPct')} name="discountPct" error={said} hint={t('bid.threshold', { pct: s.thresholdPct })}><input id="bid-pct" type="number" min="0" max="100" step="0.01" inputMode="decimal" value={v.discountPct} onChange={(ev) => setV({ ...v, discountPct: ev.target.value })} required data-testid="bid-pct" /></Field>
          <Field label={t('bid.reason')} name="discountReason" error={said} hint={t('bid.reasonHint')}><textarea id="bid-reason" rows={2} maxLength={1000} value={v.discountReason} onChange={(ev) => setV({ ...v, discountReason: ev.target.value })} data-testid="bid-reason" /></Field>
        </fieldset>
        <dl className="op-figures" aria-live="polite" data-testid="bid-live"><div><dt>{t('bid.discount')}</dt><dd>{inr(p.discount)}</dd></div><div><dt>{t('bid.net')}</dt><dd>{inr(p.net)}</dd></div><div><dt>{t('fig.gst', { pct: s.gstPct })}</dt><dd>{inr(p.gst)}</dd></div><div><dt>{t('bid.price')}</dt><dd data-testid="bid-live-price">{inr(p.bid)}</dd></div></dl>
        {over && <p className="small field-error hr-wide" role="status" data-testid="bid-over">{t('bid.needsDirector', { pct: s.thresholdPct })}</p>}
        {edit && changed && <p className="small muted hr-wide" data-testid="bid-unsaved">{t('bid.unsaved')}</p>}
        <div className="actions">
          {edit && <button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="bid-save">{w('save', t('act.save'))}</button>}
          {x.can.editBid && ['DRAFT', 'RETURNED'].includes(s.discountStatus) && <button type="button" className="btn btn-primary" disabled={Boolean(busy) || changed} aria-busy={busy === 'send'} onClick={sendDirector} data-testid="bid-send">{w('send', t('bid.sendDirector'))}</button>}
          {s.discountStatus === 'SUBMITTED' && x.can.editBid && act.asking !== 'withdraw' && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="bid-withdraw">{t('act.withdraw')}</button>}
        </div>
      </form>
      {act.asking === 'withdraw' && <ReasonPanel title={`${t('act.withdraw')}: ${e.ref}`} label={t('act.reason')} short={t('act.why')} go={t('act.withdraw')} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
        onSend={async (r) => Boolean(await act.run('withdraw', () => rv.discountAct(e.id, 'withdraw', { reason: r }), t('obj.withdrawn'), act.setAskError))} onClose={act.stop} testid="bid-withdraw-reason" />}
      <h2>{t('tab.summary')}</h2>
      <SummaryTable s={s} />
      <div className="mdm-panel" data-testid="bid-boq">
        <h2>{t('bid.boq')}</h2>
        <p className="small muted">{e.status === 'APPROVED' ? t('bid.boqApproved') : t('bid.boqDraft')}</p>
        <label className="check"><input type="checkbox" checked={words} onChange={(ev) => setWords(ev.target.checked)} data-testid="bid-words" /> {t('bid.words')}</label>
        {x.can.exportBoq ? (
          <div className="actions-row"><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'xlsx'} onClick={() => boq('xlsx')} data-testid="bid-xlsx">{w('xlsx', t('bid.excel'))}</button> <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'pdf'} onClick={() => boq('pdf')} data-testid="bid-pdf">{w('pdf', t('bid.pdf'))}</button> <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'html'} onClick={() => boq('html')} data-testid="bid-print">{w('html', t('bid.boqPrint'))}</button></div>
        ) : <p className="muted" data-testid="bid-no-export">{t('bid.noExport')}</p>}
      </div>
      <p className="small hr-links" data-testid="bid-links">{perms.includes('est.estimate.view') && <><Link to={`/est/estimate?id=${e.id}`}>{e.ref}</Link> · </>}<Link to={`/est/review?id=${e.id}`}>{t('rev.title')}</Link></p>
    </section>
  );
}
