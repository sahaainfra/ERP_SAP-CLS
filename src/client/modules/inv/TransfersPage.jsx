import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { TRANSFER_TONE, download, fmtDate, fmtQty, fmtRs, iv, tr } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkDispatch } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Stock Transfers (part 16.05): the list with the in-transit filter, and the transfer with its dispatch, receipt, discrepancies, the gate pass and the stock postings.
// P463: the list keeps its search, sort and page in the address (all or in transit as two tabs marked current), so Back from a transfer shows the same rows; the figures say when they were read. A
// transfer says when it was read and accounts for every line (dispatched = received + damaged + short + still on the road), adding the lines up when they share a unit. The dispatch is checked before it
// is sent (the vehicle number, the driver and the e-way bill), each problem linked to its field, and what was typed stays. Withdrawing, cancelling, resolving a discrepancy and refusing one ask the reason
// on the page; a return or a rejection says why; every action goes once with a working label. The stock in transit, the gate pass and the postings stay the server's.
const sum = (rows, k) => rows.reduce((s, l) => s + Number(l[k] || 0), 0);
const QTYS = [['requestedQty', 'tr.requestedQty'], ['dispatchedQty', 'tr.dispatchedQty'], ['receivedQty', 'tr.receivedQty'], ['damagedQty', 'tr.damagedQty'], ['shortageQty', 'tr.shortQty'], ['inTransitQty', 'tr.onTheRoad']];
function Transfer({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'transfer', id], queryFn: () => tr.transfer(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'transfer-history', id, q.data?.status], queryFn: () => tr.history(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); const [d, setD] = useState({ vehicleNo: '', driverName: '', ewayBillNo: '', interState: null }); usePageTitle(t('tr.title'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('tr.title')} permission="inv.transfer.view" />;
  if (q.isPending) return <Skeleton label={t('tr.title')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const units = new Set(x.lines.map((l) => l.uom)); const one = units.size === 1 && x.lines.length > 1;
  const titles = { withdraw: t('withdraw'), cancel: t('cancel'), ...Object.fromEntries(x.discrepancies.flatMap((dd) => [['ACCEPT', 'RETURN_TO_SOURCE', 'WRITE_OFF'].map((a) => [`res:${dd.id}:${a}`, `${t(`tr.res.${a}`)} · ${dd.item}`]), dd.taskId ? [[`dreject:${dd.taskId}`, `${t('reject')} · ${dd.item}`]] : []].flat())) };
  const send = (key, reason) => {
    if (key.startsWith('res:')) { const [, did, action] = key.split(':'); return tr.resolve(x.id, Number(did), { action, note: reason }).then((r) => { act.setNote(t('tr.resolved')); return r; }); }
    if (key.startsWith('dreject:')) return iv.decide(Number(key.split(':')[1]), 'reject', reason).then((r) => { act.setNote(t('done.reject')); return r; });
    return tr.act(x.id, key, { reason }).then((r) => { act.setNote(done[key]); return r; });
  };
  const dispatch = () => { const found = checkDispatch(d); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } act.run('dispatch', () => tr.act(x.id, 'dispatch', { vehicleNo: d.vehicleNo.trim() || null, driverName: d.driverName.trim() || null, ewayBillNo: d.ewayBillNo.trim() || null, ...(d.interState != null ? { interState: d.interState } : {}) }), t('tr.dispatchedNote')); };
  const fieldOf = { vehicleNo: ['td-vehicle-i', t('g.vehicleNo')], driverName: ['td-driver-i', t('g.driver')], ewayBillNo: ['td-eway-i', t('g.eway')], comment: ['transfer-comment-i', t('comment')] };
  return (
    <div data-testid="transfer-object" data-status={x.status}>
      <PageHeader id="trf-h" title={<>{x.docNo} <StatusBadge status={TRANSFER_TONE[x.status]} label={t(`trs.${x.status}`)} /></>} meta={<>{x.from} → {x.to}{x.interProject ? ` · ${t('tr.betweenProjects')}` : ''}</>} />
      <Related t={t} links={[{ to: '/inv/transfers', text: t('tr.title'), testid: 'transfer-list' }, { to: '/inv/in-transit', text: t('tr.reportTitle'), testid: 'transfer-in-transit' }, { to: `/workflow/instance?id=${x.workflowInstanceId}`, text: t('approval'), testid: 'transfer-approval', show: Boolean(x.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="transfer-asof" />
      {x.openDiscrepancies > 0 && <p className="mdm-banner" role="alert" data-testid="transfer-held">{t('tr.heldNote', { n: x.openDiscrepancies })}</p>}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="trf-h" testid="transfer" />
      <dl className="kv"><div><dt>{t('tr.requiredBy')}</dt><dd>{x.requiredBy ? fmtDate(x.requiredBy) : '—'}</dd></div><div><dt>{t('tr.document')}</dt><dd>{t(`tr.doc.${x.documentType}`)}</dd></div><div><dt>{t('g.vehicleNo')}</dt><dd>{x.vehicleNo ?? '—'} {x.driverName ?? ''}</dd></div><div><dt>{t('g.eway')}</dt><dd>{x.ewayBillNo ?? '—'}</dd></div>{x.dispatchDate && <div><dt>{t('tr.dispatched')}</dt><dd>{fmtDate(x.dispatchDate)}</dd></div>}{x.receivedDate && <div><dt>{t('tr.received')}</dt><dd>{fmtDate(x.receivedDate)}</dd></div>}{x.totalValue != null && <div><dt>{t('r.valueRs')}</dt><dd data-testid="transfer-value">{fmtRs(x.totalValue)}</dd></div>}{x.gatePass && <div><dt>{t('r.gatePass')}</dt><dd data-testid="transfer-pass"><Link to={`/inv/gate-pass?id=${x.gatePass.id}`} className="st-tab">{x.gatePass.doc_no}</Link></dd></div>}<div><dt>{t('g.requestedBy')}</dt><dd>{x.requestedBy}</dd></div>{x.approvedBy && <div><dt>{t('approvedBy')}</dt><dd>{x.approvedBy}</dd></div>}</dl>
      <Region label={t('r.lines')} testid="transfer-lines-region"><table className="data-table" data-testid="transfer-lines"><caption>{t('r.lines')} <span className="muted">({x.lines.length}) · {t('tr.accounted')}</span></caption><thead><tr><th scope="col">{t('item')}</th>{QTYS.map(([k, label]) => <th key={k} scope="col" className="num">{t(label)}</th>)}<th scope="col">{t('uom')}</th><th scope="col" className="num">{t('i.rate')}</th></tr></thead>
        <tbody>{x.lines.map((l) => <tr key={l.id} data-testid={`transfer-line-${l.lineNo}`}><th scope="row" data-label={t('item')}>{l.item}{l.batchNo ? ` · ${l.batchNo}` : ''}</th>{QTYS.map(([k, label]) => <td key={k} className="num" data-label={t(label)}>{fmtQty(l[k])}</td>)}<td data-label={t('uom')}>{l.uom}</td><td className="num" data-label={t('i.rate')}>{l.rate == null ? '—' : fmtRs(l.rate)}</td></tr>)}</tbody>
        {one && <tfoot><tr data-testid="transfer-lines-total"><th scope="row">{t('total')}</th>{QTYS.map(([k]) => <td key={k} className="num">{fmtQty(sum(x.lines, k))}</td>)}<td>{[...units][0]}</td><td /></tr></tfoot>}</table></Region>
      {can.dispatch && <form className="mdm-panel pr-form no-print" aria-labelledby="td-h" onSubmit={(ev) => { ev.preventDefault(); dispatch(); }} noValidate data-testid="transfer-dispatch"><h2 id="td-h">{t('tr.dispatchTitle')}</h2><div className="form-grid">
        <Field label={t('g.vehicleNo')} name="vehicleNo" error={act.error} hint={t('g.vehicleHint')}><input id="td-vehicle-i" value={d.vehicleNo} onChange={(ev) => setD({ ...d, vehicleNo: ev.target.value.toUpperCase() })} maxLength={20} autoCapitalize="characters" autoComplete="off" data-testid="td-vehicle" /></Field>
        <Field label={t('g.driver')} name="driverName" error={act.error}><input id="td-driver-i" value={d.driverName} onChange={(ev) => setD({ ...d, driverName: ev.target.value })} maxLength={80} autoComplete="off" data-testid="td-driver" /></Field>
        <Field label={t('g.eway')} name="ewayBillNo" error={act.error}><input id="td-eway-i" value={d.ewayBillNo} onChange={(ev) => setD({ ...d, ewayBillNo: ev.target.value })} maxLength={20} data-testid="td-eway" /></Field></div>
        <label className="check"><input type="checkbox" checked={d.interState ?? x.interState} onChange={(ev) => setD({ ...d, interState: ev.target.checked })} data-testid="td-state" /> {t('tr.interState')}</label>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="dispatch" primary label={t('tr.dispatch')} onClick={dispatch} testid="td-send" /></div></form>}
      <Why t={t} act={act} titles={titles} send={send} testid="transfer-why" />
      <div className="pr-actions pr-big pr-form no-print" data-testid="transfer-actions">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => act.run('submit', () => tr.act(x.id, 'submit'), t('submitted'))} testid="transfer-submit" />}
        {can.receive && <Link to={`/inv/transfer-receive?id=${x.id}`} className="btn btn-primary" data-testid="transfer-receive">{t('tr.receive')}</Link>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="transfer-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="transfer-cancel">{t('cancel')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => act.run('print', () => download(`/transfers/${x.id}/print`, `${x.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'))} testid="transfer-print" />}</div>
      {x.discrepancies.length > 0 && <Region label={t('tr.discrepancies')} testid="transfer-discrepancies-region"><table className="data-table" data-testid="transfer-discrepancies"><caption>{t('tr.discrepancies')} <span className="muted">({x.discrepancies.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col">{t('tr.kind')}</th><th scope="col" className="num">{t('i.qty')}</th><th scope="col" className="num">{t('r.valueRs')}</th><th scope="col">{t('tr.status')}</th><th scope="col">{t('tr.decision')}</th></tr></thead>
        <tbody>{x.discrepancies.map((dd) => <tr key={dd.id} data-testid={`disc-${dd.id}`}><th scope="row" data-label={t('item')}>{dd.item}</th><td data-label={t('tr.kind')}>{t(`tr.k.${dd.kind}`)}</td><td className="num" data-label={t('i.qty')}>{fmtQty(dd.qty)}</td><td className="num" data-label={t('r.valueRs')}>{dd.value == null ? '—' : fmtRs(dd.value)}</td><td data-label={t('tr.status')}>{dd.resolution ? t(`tr.res.${dd.resolution}`) : t(`tr.ds.${dd.status}`)}</td>
          <td data-label={t('tr.decision')}>{dd.status === 'OPEN' && can.resolve && <span className="pr-actions pr-big"><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`res:${dd.id}:ACCEPT`)} data-testid={`disc-accept-${dd.id}`}>{t('tr.res.ACCEPT')}</button>{dd.kind === 'DAMAGED' && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`res:${dd.id}:RETURN_TO_SOURCE`)} data-testid={`disc-return-${dd.id}`}>{t('tr.res.RETURN_TO_SOURCE')}</button>}<button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`res:${dd.id}:WRITE_OFF`)} data-testid={`disc-writeoff-${dd.id}`}>{t('tr.res.WRITE_OFF')}</button></span>}
            {dd.taskId && <span className="pr-actions pr-big"><Act t={t} act={act} k={`dapprove-${dd.id}`} primary label={t('approve')} onClick={() => act.run(`dapprove-${dd.id}`, () => iv.decide(dd.taskId, 'approve', null), t('done.approve'))} testid={`disc-approve-${dd.id}`} /><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`dreject:${dd.taskId}`)} data-testid={`disc-reject-${dd.id}`}>{t('reject')}</button></span>}</td></tr>)}</tbody></table></Region>}
      {x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="transfer" />}
      {x.photos.length > 0 && <section className="mdm-panel" aria-labelledby="transfer-photos-h"><h2 id="transfer-photos-h">{t('g.photos')}</h2><ul className="iv-rows">{x.photos.map((p) => <li key={p.fileId}><a href={`/api/v1/core/files/${p.fileId}/download`} target="_blank" rel="noreferrer" className="st-tab">{p.name}</a></li>)}</ul></section>}
      {x.postings.length > 0 && <Region label={t('r.postings')} testid="transfer-postings-region"><table className="data-table" data-testid="transfer-postings"><caption>{t('r.postings')}</caption><thead><tr><th scope="col">{t('r.entry')}</th><th scope="col">{t('r.type')}</th><th scope="col" className="num">{t('qty')}</th><th scope="col">{t('r.date')}</th></tr></thead><tbody>{x.postings.map((p) => <tr key={p.docNo}><th scope="row"><Link to="/inv/ledger">{p.docNo}</Link></th><td>{p.type}</td><td className="num">{fmtQty(p.qty)}</td><td>{fmtDate(p.date)}</td></tr>)}</tbody></table></Region>}
      <History t={t} data={hq.data} testId="transfer-history" />
    </div>
  );
}

export default function TransfersPage() {
  const t = useT('inv'); usePageTitle(t('tr.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const transit = sp.get('transit') === '1'; const session = useSession(); const perms = session.data?.permissions ?? [];
  const sm = useQuery({ queryKey: ['inv', 'transfer-summary'], queryFn: tr.summary, retry: false, enabled: !id });
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="trf-h" data-testid="transfers"><Transfer key={id} t={t} id={id} /></section>;
  const k = sm.data;
  const views = [['all', '/inv/transfers', t('tr.showAll'), !transit], ['transit', '/inv/transfers?transit=1', t('tr.showTransit'), transit]];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="trs-h" data-testid="transfers"><PageHeader id="trs-h" title={t('tr.title')} subtitle={t('tr.intro')} />
      <Related t={t} links={[{ to: '/inv/transfer-new', text: t('tr.newTitle'), testid: 'tr-new', show: perms.includes('inv.transfer.create') }, { to: '/inv/transfer-receive', text: t('tr.receiveTitle'), testid: 'tr-receive', show: perms.includes('inv.transfer.receive') }, { to: '/inv/in-transit', text: t('tr.reportTitle'), testid: 'tr-report' }]} />
      <nav className="no-print st-row-actions st-tabs" aria-label={t('tr.views')} data-testid="tr-views">{views.map(([key, to, text, on]) => <Link key={key} to={to} className={`st-tab${on ? ' is-current' : ''}`} aria-current={on ? 'page' : undefined} data-testid={key === 'transit' ? 'tr-transit-toggle' : 'tr-all-toggle'}>{text}</Link>)}</nav>
      <AsOf query={sm} t={t} testid="transfer-kpis-asof" />
      {k && <ul className="kpi-row iv-rows-reset" aria-label={t('tr.figures')} data-testid="transfer-kpis">{['awaitingApproval', 'readyToDispatch', 'inTransit', 'openDiscrepancies'].map((key) => <li key={key}><div className="kpi-tile" data-testid={`transfer-kpi-${key}`}><span className="kpi-value">{k[key]}</span><span className="kpi-label">{t(`tr.kpi.${key}`)}</span></div></li>)}</ul>}
      <ListReport key={transit ? 't' : 'a'} listCode="inv.transfers" endpoint="/inv/transfers" exportEndpoint="/ui/lists/inv.transfers/export" title={t('tr.title')} session={session.data} rowHref={(r) => `/inv/transfers?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/transfers?id=${r.id}`)} cardFields={['docNo', 'from', 'to', 'status']} statusKey="status" dateKey="date" contextFilters={transit ? [{ key: 'inTransit', op: 'eq', value: 'Y' }] : []} empty={transit ? { title: t('tr.transitEmptyTitle'), text: t('tr.transitEmptyBody') } : { title: t('tr.emptyTitle'), text: t('tr.emptyBody') }} address /></section>
  );
}
