import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { AsOf } from '../bd/cls.js';
import { COUNT_TONE, download, fmtDate, fmtQty, ra } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Returnable asset movements (part 16.08): the list and the movement with its approval, posting and the recoveries it led to.
// P476: the list keeps its search, sort and page in the address (a reload or Back from a movement shows the same list). A movement is named with the time it was read; withdraw and cancel ask the reason on
// the page; the decision is the shared panel; amending and printing go once however often they are pressed, and the print says when the file is ready. A return says its split adds up to the quantity
// (good, repairable, scrap and lost: conservation of quantity), a difference said.
const SPLIT = ['qtyGood', 'qtyRepairable', 'qtyScrap', 'qtyLost'];
function Movement({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'rta-movement', id], queryFn: () => ra.movement(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'rta-history', id, q.data?.status], queryFn: () => ra.history(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); usePageTitle(t('ra.movementTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('ra.movementsTitle')} permission="inv.movement.view" />;
  if (q.isPending) return <Skeleton label={t('ra.movementsTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const send = (k, reason) => ra.act(x.id, k, { reason }).then((r) => { act.setNote(done[k]); return r; });
  const split = x.type === 'RETURN' ? SPLIT.reduce((s, k) => s + Number(x[k] || 0), 0) : null; const splitOff = split != null && Math.abs(split - Number(x.qty || 0)) > 0.001;
  const amend = async () => { const d = await act.run('amend', () => ra.act(x.id, 'amend')); if (d?.id) navigateTo(`/inv/rta-movements?id=${d.id}`); };
  const print = () => act.run('print', () => download(`/rta/movements/${x.id}/print`, `${x.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'));
  return (
    <div data-testid="rtam-object" data-status={x.status}>
      <PageHeader id="rtam-h" title={<>{x.docNo} <StatusBadge status={COUNT_TONE[x.status]} label={t(`ra.ms.${x.status}`)} /></>} meta={<>{t(`ra.mt.${x.type}`)} · {x.item}</>} />
      <Related t={t} links={[{ to: '/inv/rta-movements', text: t('ra.movementsTitle'), testid: 'rtam-list' }, { to: '/inv/rta', text: t('ra.title'), testid: 'rtam-dashboard' }, { to: `/workflow/instance?id=${x.workflowInstanceId}`, text: t('approval'), testid: 'rtam-approval', show: Boolean(x.workflowInstanceId) }, { to: '/inv/rta-hire?tab=recoveries', text: t('ra.recoveriesTitle'), testid: 'rtam-recoveries-link', show: x.recoveries?.length > 0 }]} />
      <AsOf query={q} t={t} testid="rtam-asof" />
      <Said t={t} act={act} fieldOf={{ comment: ['rtam-comment-i', t('comment')] }} fallback="rtam-h" testid="rtam" />
      {splitOff && <p className="mdm-banner" role="alert" data-testid="rtam-split-off">{t('ra.splitOff', { split: fmtQty(split), qty: fmtQty(x.qty) })}</p>}
      <dl className="kv"><div><dt>{t('i.qty')}</dt><dd data-testid="rtam-qty">{fmtQty(x.qty)} {x.uom}</dd></div><div><dt>{t('ra.movement')}</dt><dd>{x.where || '—'}</dd></div><div><dt>{t('r.date')}</dt><dd>{fmtDate(x.date)}</dd></div>{x.expectedReturn && <div><dt>{t('ra.expected')}</dt><dd>{fmtDate(x.expectedReturn)}</dd></div>}{x.type === 'RETURN' && <div><dt>{t('ra.condition')}</dt><dd data-testid="rtam-split">{t('ra.split', { g: fmtQty(x.qtyGood), r: fmtQty(x.qtyRepairable), s: fmtQty(x.qtyScrap), l: fmtQty(x.qtyLost) })}{!splitOff ? ` · ${t('ra.splitOk')}` : ''}</dd></div>}{x.vendor && <div><dt>{t('ra.vendor')}</dt><dd>{x.vendor}{x.hireRate != null ? ` · ${t(`ra.b.${x.hireBasis}`)}` : ''}</dd></div>}<div><dt>{t('g.requestedBy')}</dt><dd>{x.requestedBy}</dd></div>{x.reason && <div><dt>{t('cn.reason')}</dt><dd>{x.reason}</dd></div>}</dl>
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={send} testid="rtam-why" />
      <div className="pr-actions pr-big no-print" data-testid="rtam-actions">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => act.run('submit', () => ra.act(x.id, 'submit'), t('submitted'))} testid="rtam-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="rtam-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="rtam-cancel">{t('cancel')}</button>}
        {can.amend && <Act t={t} act={act} k="amend" label={t('ra.amend')} onClick={amend} testid="rtam-amend" />}
        {can.print && <Act t={t} act={act} k="print" label={t('g.print')} onClick={print} testid="rtam-print" />}</div>
      {x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="rtam" />}
      {x.recoveries?.length > 0 && <section className="mdm-panel" aria-labelledby="rtam-rec-h" data-testid="rtam-recoveries"><h2 id="rtam-rec-h">{t('ra.recoveriesTitle')}</h2><ul className="iv-rows">{x.recoveries.map((r) => <li key={r.id}>{r.docNo} · {t(`ra.rk.${r.kind}`)} · {fmtQty(r.qty)} · {t(`ra.rs.${r.status}`)}</li>)}</ul></section>}
      <History t={t} data={hq.data} testId="rtam-history" />
    </div>
  );
}
export default function RtaMovementsPage() {
  const t = useT('inv'); usePageTitle(t('ra.movementsTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="rtam-h" data-testid="rta-movements"><Movement key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rtl-h" data-testid="rta-movements"><PageHeader id="rtl-h" title={t('ra.movementsTitle')} subtitle={t('ra.movementsIntro')} />
      <Related t={t} links={[{ to: '/inv/rta-issue', text: t('ra.issueTitle'), testid: 'rtl-issue', show: perms.includes('inv.movement.create') }, { to: '/inv/rta', text: t('ra.title'), testid: 'rtl-dashboard' }, { to: '/inv/rta-hire', text: t('ra.hireTitle'), testid: 'rtl-hire', show: perms.includes('inv.rta_hire.view') }]} />
      <ListReport listCode="inv.rta_movements" endpoint="/inv/rta/movements" exportEndpoint="/ui/lists/inv.rta_movements/export" title={t('ra.movementsTitle')} session={session.data} rowHref={(r) => `/inv/rta-movements?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/rta-movements?id=${r.id}`)} cardFields={['docNo', 'type', 'item', 'status']} statusKey="status" dateKey="date" empty={{ title: t('ra.mEmptyTitle'), text: t('ra.mEmptyBody') }} address /></section>
  );
}
