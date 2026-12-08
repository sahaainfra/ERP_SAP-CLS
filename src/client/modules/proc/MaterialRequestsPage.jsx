import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { STATUS_TONE, fmtDate, fmtQty, pc, procFile } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import DocumentFlow from '../../platform/object/DocumentFlow.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region } from '../site/records-parts.jsx';
import { checkFulfil } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Material Requests (part 15.01, FR-01, FR-02): the site view with the fulfilment status of each request; the request itself with its lines, the free stock of the site, nearby stores and the central warehouse, the way each line is met (issue,
// transfer, purchase) and the requisitions it ended in. The construction manager decides it here; the procurement officer meets it.
// P411: the list keeps its search, sort and page in the address (Back from a request shows the same page); the request says when it was read; sending and deleting are asked first, withdrawing, amending
// and cancelling ask the reason on the page; meeting it from stock is checked first (a quantity above zero, not above what is open, the store of a transfer); the print says why it failed; every
// action has a working label and is never sent twice; the lines have row headers. The stock, the approval and who may do what stay the server's.
function Fulfil({ t, m, act }) {
  const [rows, setRows] = useState({});
  const open = m.lines.filter((l) => l.openQty > 0);
  const set = (id, k, v) => setRows({ ...rows, [id]: { mode: 'ISSUE', qty: '', storeCode: '', ...rows[id], [k]: v } });
  const go = async () => {
    const found = checkFulfil(rows, open);
    if (Object.keys(found).length) { act.setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(found).map(([k, v]) => [k, t(`check.${v}`)])) }); return; }
    const lines = Object.entries(rows).filter(([, r]) => Number(r.qty) > 0).map(([id, r]) => ({ lineId: Number(id), mode: r.mode, qty: Number(r.qty), storeCode: r.storeCode || null }));
    if (await act.run('fulfil', () => pc.mrAct(m.id, 'fulfil', { lines }), t('p.fulfilDone'))) setRows({});
  };
  return (
    <section className="mdm-panel no-print pr-form" aria-labelledby="mr-fulfil-h" data-testid="mr-fulfil"><h2 id="mr-fulfil-h">{t('p.fulfilTitle')}</h2><p className="muted">{t('p.fulfilHelp')}</p>
      {open.map((l) => { const r = rows[l.id] ?? { mode: 'ISSUE', qty: '', storeCode: '' }; const stores = l.availability?.stores ?? [];
        return (
          <fieldset key={l.id} className="form-grid pr-line" data-testid="mr-fulfil-line"><legend>{l.itemCode} · {t('p.openQty', { n: fmtQty(l.openQty), u: l.uom })}</legend>
            <Field label={t('p.mode')} name={`fulfil.${l.id}.mode`} error={act.error}><select id={`mr-fulfil-mode-${l.id}`} value={r.mode} onChange={(e) => set(l.id, 'mode', e.target.value)} data-testid="mr-fulfil-mode"><option value="ISSUE">{t('p.mode.ISSUE')}</option><option value="TRANSFER">{t('p.mode.TRANSFER')}</option></select></Field>
            <Field label={t('p.store')} name={`fulfil.${l.id}.storeCode`} error={act.error}><select id={`mr-fulfil-store-${l.id}`} value={r.storeCode} onChange={(e) => set(l.id, 'storeCode', e.target.value)} data-testid="mr-fulfil-store"><option value="">{t('p.choose')}</option>{stores.filter((s) => (r.mode === 'ISSUE' ? s.relation === 'SAME_SITE' : s.relation !== 'SAME_SITE')).map((s) => <option key={s.storeCode} value={s.storeCode}>{s.storeName} ({fmtQty(s.freeQty)})</option>)}</select></Field>
            <Field label={t('p.qty')} name={`fulfil.${l.id}.qty`} error={act.error}><input id={`mr-fulfil-qty-${l.id}`} type="number" inputMode="decimal" min="0" step="0.001" value={r.qty} onChange={(e) => set(l.id, 'qty', e.target.value)} data-testid="mr-fulfil-qty" /></Field>
          </fieldset>
        ); })}
      <div className="pr-actions pr-big"><Act t={t} act={act} k="fulfil" primary label={t('p.fulfilGo')} onClick={go} testid="mr-fulfil-go" /><Link to={`/proc/consolidate?mr=${m.id}`} className="st-tab" data-testid="mr-to-pr">{t('p.toPr')}</Link></div>
    </section>
  );
}

function Mr({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'mr', id], queryFn: () => pc.mr(id), retry: false });
  const hq = useQuery({ queryKey: ['proc', 'mr-history', id, q.data?.status], queryFn: () => pc.mrHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc');
  usePageTitle(t('p.mrTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('p.mrTitle')} permission="proc.material_request.view" />;
  if (q.isPending) return <Skeleton label={t('p.mrTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const m = q.data; const can = m.can;
  const send = async (action, reason) => { const d = await pc.mrAct(m.id, action, { reason }); if (action === 'amend' && d?.id) navigateTo(`/proc/material-requests?id=${d.id}`); else act.setNote(t(action === 'withdraw' ? 'p.withdrawn' : 'p.cancelled')); return d ?? true; };
  const submit = () => { if (act.ask(t('mr.sendAsk', { no: m.docNo }))) act.run('submit', () => pc.mrAct(m.id, 'submit'), t('p.sent')); };
  const remove = async () => { if (act.ask(t('p.deleteAsk')) && await act.run('delete', () => pc.mrDelete(m.id))) navigateTo('/proc/material-requests'); };
  const fieldOf = { comment: ['mr-decide-comment-i', t('p.comment')], fulfil: ['mr-fulfil-go', t('p.fulfilTitle')] };
  m.lines.forEach((l) => { fieldOf[`fulfil.${l.id}.qty`] = [`mr-fulfil-qty-${l.id}`, `${t('p.qty')} · ${l.itemCode}`]; fieldOf[`fulfil.${l.id}.storeCode`] = [`mr-fulfil-store-${l.id}`, `${t('p.store')} · ${l.itemCode}`]; });
  return (
    <div data-testid="mr-object" data-status={m.status}>
      <PageHeader id="mr-h" title={<>{m.docNo} <StatusBadge status={STATUS_TONE[m.status]} label={t(`p.s.${m.status}`)} />{m.fulfilment && <> <StatusBadge status={m.fulfilment === 'COVERED' ? 'COMPLETED' : m.fulfilment === 'PARTIAL' ? 'IN_REVIEW' : 'DRAFT'} label={t(`p.f.${m.fulfilment}`)} /></>}</>} />
      <Related t={t} links={[{ to: '/proc/material-requests', text: t('p.back'), testid: 'mr-back' }, { to: `/workflow/instance?id=${m.workflowInstanceId}`, text: t('p.approval'), testid: 'mr-approval', show: Boolean(m.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="mr-asof" />
      <DocumentFlow type="MR" id={m.id} />
      <dl className="kv" data-testid="mr-figures"><div><dt>{t('p.project')}</dt><dd>{m.projectCode} · {m.siteCode}</dd></div><div><dt>{t('p.requiredBy')}</dt><dd>{fmtDate(m.requiredBy)}</dd></div><div><dt>{t('p.priority')}</dt><dd>{t(`p.pri.${m.priority}`)}</dd></div><div><dt>{t('p.requestedBy')}</dt><dd>{m.requestedBy}</dd></div>{m.waNo && <div><dt>{t('p.wa')}</dt><dd data-testid="mr-wa"><Link to={`/site/work-authorisations?id=${m.waId}`} className="st-tab">{m.waNo}</Link>{m.activity ? ` · ${m.activity}` : ''}</dd></div>}{m.approvedBy && <div><dt>{t('p.approvedBy')}</dt><dd>{m.approvedBy}</dd></div>}</dl>
      {m.purpose && <p>{m.purpose}</p>}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="mr-h" testid="mr" />
      <Region label={t('p.lines')} testid="mr-lines-region"><table className="data-table" data-testid="mr-lines"><caption>{t('p.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('p.item')}</th><th scope="col" className="num">{t('p.qty')}</th><th scope="col">{t('p.wbs')}</th><th scope="col">{t('p.freeStock')}</th><th scope="col">{t('p.metBy')}</th><th scope="col">{t('p.requisitions')}</th></tr></thead>
        <tbody>{m.lines.map((l) => <tr key={l.id} data-testid="mr-line"><td>{l.lineNo}</td><th scope="row">{l.itemCode} · {l.itemName}</th><td className="num">{fmtQty(l.qty)} {l.uom}</td><td>{l.wbs ?? '—'}</td>
          <td>{l.availability ? <>{fmtQty(l.availability.controlQty)} {l.availability.covers && <StatusBadge status="AT_RISK" label={t('p.covers')} />}<ul className="muted small">{l.availability.stores.map((s) => <li key={s.storeCode}>{s.storeName}: {fmtQty(s.freeQty)}</li>)}</ul></> : '—'}</td>
          <td>{t(`p.mode.${l.mode}`)}{l.issueQty > 0 && <div className="small">{t('p.issued', { n: fmtQty(l.issueQty) })}</div>}{l.transferQty > 0 && <div className="small">{t('p.transferred', { n: fmtQty(l.transferQty) })}</div>}{l.prQty > 0 && <div className="small">{t('p.purchased', { n: fmtQty(l.prQty) })}</div>}</td>
          <td>{l.requisitions.map((x) => <Link key={x.id} to={`/proc/requisitions?id=${x.id}`}>{x.docNo}</Link>)}</td></tr>)}</tbody></table></Region>
      <div className="pr-actions pr-big no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('p.send')} onClick={submit} testid="mr-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('p.withdraw')} onClick={() => act.reason('withdraw')} testid="mr-withdraw" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('p.amend')} onClick={() => act.reason('amend')} testid="mr-amend" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('p.cancel')} onClick={() => act.reason('cancel')} testid="mr-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('p.delete')} onClick={remove} testid="mr-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('p.print')} onClick={() => act.run('print', () => procFile(`/material-requests/${m.id}/print`, { name: `${m.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="mr-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="mr-reason-panel" titles={{ withdraw: t('p.withdraw'), amend: t('p.amend'), cancel: t('p.cancel') }} />
      {m.taskId && <Decide t={t} act={act} taskId={m.taskId} testid="mr-decide" />}
      {can.process && m.lines.some((l) => l.openQty > 0) && <Fulfil t={t} m={m} act={act} />}
      <HistoryTable t={t} data={hq.data} testid="mr-history" />
    </div>
  );
}

export default function MaterialRequestsPage() {
  const t = useT('proc'); usePageTitle(t('p.mrTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="mr-h" data-testid="proc-mrs"><Mr key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="mrs-h" data-testid="proc-mrs">
      <PageHeader id="mrs-h" title={t('p.mrTitle')} subtitle={t('p.mrIntro')} />
      <Related t={t} links={[{ to: '/proc/material-requests/new', text: t('p.mrNew'), testid: 'mrs-new', show: perms.includes('proc.material_request.create') }, { to: '/proc/consolidate', text: t('p.consolidate'), testid: 'mrs-consolidate', show: perms.includes('proc.requisition.create') }, { to: '/proc/requisitions', text: t('p.prTitle'), testid: 'mrs-prs' }]} />
      <ListReport listCode="proc.material_requests" endpoint="/proc/material-requests" exportEndpoint="/ui/lists/proc.material_requests/export" title={t('p.mrTitle')} session={session.data} rowHref={(r) => `/proc/material-requests?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/material-requests?id=${r.id}`)}
        cardFields={['docNo', 'site', 'requiredBy', 'priority', 'fulfilment']} statusKey="status" empty={{ title: t('p.mrEmptyTitle'), text: t('p.mrEmptyBody') }} address />
    </section>
  );
}
