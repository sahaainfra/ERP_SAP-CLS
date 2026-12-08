import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { RESPONSES, VDR_TONE, ep, fetchEnggFile } from './api.js';
import { useSearch } from './parts.jsx';
import { AttachmentList } from '../core/components/Attachments.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// VDR item (part 11.04): one document a vendor owes: the receipt, the review code proposed by the reviewer and approved by the engineering manager, and the cycles.
// P351: read in India time with Refresh; a link without a document says so and leads back to the tracker; recording the receipt, sending the review code, sharing with the supplier and deleting asked
// first with the document; withdrawing, amending and cancelling ask why on the page (a dismissed browser prompt sent nothing and said nothing); the sharing notes in the person's language (they were
// English only); what the server refuses said in a summary with a reference for support, the review code and comment kept; print saying it is working and what went wrong; one action at a time;
// 44 px targets; the tracker and the project's progress linked. The status, the cycle, the code and who may act stay the server's (`can`); the approval stays in the workflow inbox.
export default function VdrItemPage() {
  const t = useT('engg');
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['engg', 'vdr-item', id], queryFn: () => ep.vdr(id), enabled: Boolean(id), retry: false });
  const act = useAct('engg'); const { error, note, busy } = act;
  const [rv, setRv] = useState({ code: 'A', text: '' });
  usePageTitle(q.data ? `${q.data.vdrNo} ${q.data.title}` : t('vdr.itemTitle'));
  if (!id) return <section aria-labelledby="vi-h" data-testid="vdr-none" className="hr-cls bd-pages"><PageHeader id="vi-h" title={t('vdr.itemTitle')} subtitle={<>{t('vdr.noId')} <Link to="/engg/vdr">{t('nav.vdr')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('nav.vdr')} permission="engg.vdr_item.view" />;
  if (q.isPending) return <Skeleton label={t('vdr.itemTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const v = q.data; const c = v.can;
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const asked = { withdraw: [t('act.withdraw'), t('rev.withdrawn')], amend: [t('act.amend'), t('vdr.reopened')], cancel: [t('act.cancel'), t('vdr.cancelled')] }[act.asking];
  const askSend = async (reason) => Boolean(await act.run(act.asking, () => ep.vdrAct(v.id, act.asking, { reason }), asked[1], act.setAskError));
  const share = () => { if (act.ask(t(v.shareWithSupplier ? 'vdr.unshareAsk' : 'vdr.shareAsk', { no: v.vdrNo, vendor: v.vendor }))) act.run('share', () => ep.updateVdr(v.id, { shareWithSupplier: !v.shareWithSupplier, rowVersion: v.rowVersion }), t(v.shareWithSupplier ? 'vdr.unshared' : 'vdr.shared')); };
  const review = (e) => { e.preventDefault(); if (act.ask(t('vdr.reviewAsk', { code: rv.code, no: v.vdrNo }))) act.run('review', () => ep.vdrAct(v.id, 'submit', { code: rv.code, text: rv.text.trim() || null }), t('vdr.reviewSent')); };
  return (
    <section aria-labelledby="vi-h" data-testid="vdr-item" data-status={v.status} data-cycle={v.cycle} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="vi-h" title={<>{v.vdrNo} · {v.title} <StatusBadge status={VDR_TONE[v.status]} label={t(`vdrs.${v.status}`)} /></>} subtitle={<>{v.projectCode} · {t('vdr.po')} {v.poRef} · {v.vendor} · {t(`vtype.${v.docType}`)} · {t('vdr.due')} {v.dueDate}{v.overdue ? ` · ${t('dwg.overdue')}` : ''} · {t('vdr.cycle')} {v.cycle}</>} />
        <AsOf query={q} t={t} testid="vdr-asof" />
        <p data-testid="vdr-review">{v.reviewCode ? `${t('vdr.reviewCode')}: ${v.reviewCode} ${t(`sresp.${v.reviewCode}`)}${v.reviewText ? ` — ${v.reviewText}` : ''}` : t('vdr.notReviewed')}{v.submittedOn ? ` · ${t('sub.submittedOn')} ${v.submittedOn}` : ''}</p>
        <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'text' ? 'vdr-comment' : 'vdr-code', k === 'text' ? t('tx.comments') : t('vdr.reviewCode'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="vdr-act-error" />
        {note && <p className="mdm-banner" role="status" data-testid="vdr-note">{note}</p>}
        <div className="actions-row no-print">
          {c.receive && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'receive'} onClick={() => { if (act.ask(t('vdr.receiveAsk', { no: v.vdrNo, vendor: v.vendor }))) act.run('receive', () => ep.vdrAct(v.id, 'receive', {}), t('vdr.receivedNote')); }} data-testid="vdr-receive">{w('receive', t('vdr.receive'))}</button>}
          {c.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'share'} onClick={share} data-testid="vdr-share">{w('share', v.shareWithSupplier ? t('vdrItem.stopSharingWithSupplier') : t('vdrItem.shareWithSupplier'))}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="vdr-withdraw">{t('act.withdraw')}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="vdr-amend">{t('act.amend')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="vdr-cancel">{t('act.cancel')}</button>}
          {c.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('vdr.deleteAsk', { no: v.vdrNo, title: v.title })) && await act.run('delete', () => ep.removeVdr(v.id))) navigateTo(`/engg/vdr?projectId=${v.projectId ?? ''}`, { force: true }); }} data-testid="vdr-delete">{w('delete', t('act.delete'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => act.run('print', () => fetchEnggFile(`/vdr-items/${v.id}/print`, { open: true, name: `${v.vdrNo}.html`, t }), null)} data-testid="vdr-print">{w('print', t('act.print'))}</button>}
          <span className="hr-links" data-testid="vdr-item-links">
            {v.workflowInstanceId && <><Link to={`/workflow/instance?id=${v.workflowInstanceId}`}>{t('rev.approval')}</Link> · </>}
            <Link to={v.projectId ? `/engg/vdr?projectId=${v.projectId}` : '/engg/vdr'}>{t('nav.vdr')}</Link>
          </span>
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${v.vdrNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={askSend} onClose={act.stop} testid="vdr-reason" />}
      </header>
      {v.shareWithSupplier && <details className="mdm-panel">
        <summary>{t('vdrItem.supplierSubmissions')}</summary>
        <AttachmentList entity="engg_vdr_item" entityId={v.id} />
      </details>}
      {c.review && (
        <form className="mdm-panel" aria-label={t('vdr.proposeReview')} data-testid="vdr-review-form" onSubmit={review} noValidate>
          <h2>{t('vdr.proposeReview')}</h2>
          <div className="form-grid">
            <Field label={t('vdr.reviewCode')} name="code"><select id="vdr-code" value={rv.code} onChange={(e) => setRv({ ...rv, code: e.target.value })} data-testid="vdr-code">{RESPONSES.map((k) => <option key={k} value={k}>{k} {t(`sresp.${k}`)}</option>)}</select></Field>
            <Field label={t('tx.comments')} name="text"><textarea id="vdr-comment" value={rv.text} onChange={(e) => setRv({ ...rv, text: e.target.value })} rows={3} maxLength={2000} data-testid="vdr-comment" /></Field>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'review'} data-testid="vdr-send-review">{w('review', t('vdr.sendReview'))}</button></div>
        </form>
      )}
    </section>
  );
}
