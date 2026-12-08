import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { COUNT_TONE, fmtDate, fmtQty, fmtRs, iv, ra, saveCsv } from './api.js';
import { Act, Related, Said, Why, useAddress, useInvAct } from './inv-cls.jsx';
import { checkHireBill } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Hire charges (hired in and internal) and damage and loss recoveries (part 16.08, FR-03, FR-04, FR-05): charges by quantity-days, the vendor's bill checked against them, and the recoveries sent for approval.
// P478: the tab and the kind of charge are kept in the address (a reload or Back shows the same report), named with the time the figures were read; the tabs are 44 px links that say which is open. A vendor's
// bill is checked before it is sent (its number up to 40, an amount in rupees), said in one summary linked to the cell, and what was typed stays when the server refuses. The table feet add the charges and the
// recoveries up again and check them against the server's totals, a difference said; a rejection asks the reason on the page. The CSV names the filter and says when it is ready.
const sum = (rows, k) => rows.reduce((s, x) => s + Number(x[k] || 0), 0);
function Hire({ t, perms }) {
  const [p, setP] = useAddress({ kind: '' }); const kind = p.kind; const [bills, setBills] = useState({}); const act = useInvAct(); const q = useQuery({ queryKey: ['inv', 'rta-hire', kind], queryFn: () => ra.hire(kind ? { kind } : {}), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('ra.hireTitle')} permission="inv.rta_hire.view" />; if (q.isPending) return <Skeleton label={t('ra.hireTitle')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const bill = (id, k, v) => setBills((x) => ({ ...x, [id]: { ...(x[id] ?? {}), [k]: v } }));
  const verify = (r) => {
    const b = bills[r.id] ?? {}; const found = checkHireBill({ no: b.no, amount: b.amount });
    if (Object.keys(found).length) { act.setError(mineOf(t, Object.fromEntries(Object.entries(found).map(([k, v]) => [`${r.id}.${k}`, v])))); return; }
    act.run(`bill-${r.id}`, () => ra.bill(r.id, { billNo: b.no.trim(), billAmount: Number(b.amount) }), t('ra.billChecked'));
  };
  const csv = () => act.run('csv', async () => saveCsv(`hire-charges${kind ? `-${kind.toLowerCase()}` : ''}.csv`, [[t('ra.kind'), t('item'), t('ra.vendor'), t('ra.project'), t('i.qty'), t('ra.from'), t('ra.to'), t('ra.days'), t('ra.rate'), t('ra.basis'), t('r.value')], ...d.rows.map((r) => [r.kind, r.item, r.vendor ?? '', r.project ?? '', r.qty, r.startDate, r.endDate ?? '', r.days, r.rate == null ? '' : r.rate / 100, r.rateBasis, r.amount == null ? '' : r.amount / 100])]), t('cls.fileReady'));
  const valued = d.rows.every((r) => r.amount != null); const inSum = sum(d.rows.filter((r) => r.kind === 'HIRE_IN'), 'amount'); const intSum = sum(d.rows.filter((r) => r.kind === 'INTERNAL'), 'amount');
  const off = valued && d.totals.hireIn != null && ((kind !== 'INTERNAL' && Math.abs(inSum - d.totals.hireIn) > 0.5) || (kind !== 'HIRE_IN' && Math.abs(intSum - d.totals.internal) > 0.5));
  const fieldOf = Object.fromEntries(d.rows.flatMap((r) => [[`${r.id}.billNo`, [`hire-billno-${r.id}-i`, `${t('ra.billNo')} · ${r.item}`]], [`${r.id}.billAmount`, [`hire-billamt-${r.id}-i`, `${t('ra.billAmount')} · ${r.item}`]]]));
  return (
    <div data-testid="rta-hire">
      <div className="mdm-panel pr-form no-print"><Said t={t} act={act} fieldOf={fieldOf} fallback="rh-h" testid="hire" />
        <div className="form-grid"><Field label={t('ra.kind')} name="kind" error={null}><select id="hire-kind-i" value={kind} onChange={(ev) => setP('kind', ev.target.value)} data-testid="hire-kind"><option value="">{t('rs.all')}</option><option value="HIRE_IN">{t('ra.k.HIRE_IN')}</option><option value="INTERNAL">{t('ra.k.INTERNAL')}</option></select></Field></div>
        {d.rows.length > 0 && perms.includes('inv.rta_hire.export') && <div className="pr-actions pr-big"><Act t={t} act={act} k="csv" label={t('i.exportCsv')} onClick={csv} testid="hire-export" /></div>}</div>
      <AsOf query={q} t={t} testid="hire-asof" />
      {d.totals.hireIn != null && <ul className="kpi-row iv-rows-reset" aria-label={t('ra.hireTitle')} data-testid="hire-totals"><li><div className="kpi-tile" data-testid="hire-total-in"><span className="kpi-value">{fmtRs(d.totals.hireIn)}</span><span className="kpi-label">{t('ra.k.HIRE_IN')}</span></div></li><li><div className="kpi-tile" data-testid="hire-total-internal"><span className="kpi-value">{fmtRs(d.totals.internal)}</span><span className="kpi-label">{t('ra.k.INTERNAL')}</span></div></li><li><div className="kpi-tile"><span className="kpi-value">{d.totals.open}</span><span className="kpi-label">{t('ra.openPeriods')}</span></div></li></ul>}
      {off && <p className="mdm-banner" role="alert" data-testid="hire-off">{t('i.totalsDiffer')}</p>}
      {d.rows.length === 0 ? <div className="mdm-panel" data-testid="hire-empty"><h2>{t('ra.hireEmptyTitle')}</h2><p>{t('ra.hireEmptyBody')}</p></div> : (
        <Region label={t('ra.hireTitle')} testid="hire-table-region"><table className="data-table" data-testid="hire-table"><caption>{t('ra.hireTitle')} <span className="muted">({d.rows.length})</span></caption><thead><tr><th scope="col">{t('ra.kind')}</th><th scope="col">{t('item')}</th><th scope="col">{t('ra.vendor')}</th><th scope="col" className="num">{t('i.qty')}</th><th scope="col">{t('ra.from')}</th><th scope="col">{t('ra.to')}</th><th scope="col" className="num">{t('ra.days')}</th><th scope="col" className="num">{t('ra.rate')}</th><th scope="col" className="num">{t('r.value')}</th><th scope="col">{t('ra.bill')}</th></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.id} data-testid={`hire-row-${r.id}`}><td data-label={t('ra.kind')}>{t(`ra.k.${r.kind}`)}</td><th scope="row" data-label={t('item')}>{r.item}</th><td data-label={t('ra.vendor')}>{r.vendor ?? r.project ?? '—'}</td><td className="num" data-label={t('i.qty')}>{fmtQty(r.qty)}</td><td data-label={t('ra.from')}>{fmtDate(r.startDate)}</td><td data-label={t('ra.to')}>{r.endDate ? fmtDate(r.endDate) : t('ra.running')}</td><td className="num" data-label={t('ra.days')}>{r.days}</td><td className="num" data-label={t('ra.rate')}>{r.rate == null ? '—' : `${fmtRs(r.rate)} / ${t(`ra.b1.${r.rateBasis}`)}`}</td><td className="num" data-label={t('r.value')} data-testid={`hire-amount-${r.id}`}>{r.amount == null ? '—' : fmtRs(r.amount)}</td>
            <td data-label={t('ra.bill')}>{r.billStatus ? <span data-testid={`hire-bill-${r.id}`}>{r.billNo} · {t(`ra.bs.${r.billStatus}`)}{r.billDiff ? ` (${fmtRs(r.billDiff)})` : ''}</span> : r.kind === 'HIRE_IN' && perms.includes('inv.rta_hire.verify') ? <span className="pr-actions">
              <input id={`hire-billno-${r.id}-i`} aria-label={`${t('ra.billNo')} · ${r.item}`} placeholder={t('ra.billNo')} value={bills[r.id]?.no ?? ''} onChange={(ev) => bill(r.id, 'no', ev.target.value)} maxLength={40} aria-invalid={Boolean(act.error?.fields?.[`${r.id}.billNo`])} className="pr-cell" data-testid={`hire-billno-${r.id}`} />
              <input id={`hire-billamt-${r.id}-i`} aria-label={`${t('ra.billAmount')} · ${r.item}`} placeholder={t('ra.billAmount')} type="number" inputMode="decimal" min="0" step="0.01" value={bills[r.id]?.amount ?? ''} onChange={(ev) => bill(r.id, 'amount', ev.target.value)} aria-invalid={Boolean(act.error?.fields?.[`${r.id}.billAmount`])} className="pr-cell" data-testid={`hire-billamt-${r.id}`} />
              <Act t={t} act={act} k={`bill-${r.id}`} label={t('ra.verify')} onClick={() => verify(r)} testid={`hire-verify-${r.id}`} /></span> : '—'}</td></tr>)}</tbody>
          {d.rows.length > 1 && valued && <tfoot><tr data-testid="hire-total"><th scope="row" colSpan={8}>{t('total')}</th><td className="num">{fmtRs(sum(d.rows, 'amount'))}</td><td /></tr></tfoot>}</table></Region>)}
    </div>
  );
}
function Recoveries({ t }) {
  const act = useInvAct(); const [comment, setComment] = useState(''); const q = useQuery({ queryKey: ['inv', 'rta-recoveries'], queryFn: () => ra.recoveries({}), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('ra.recoveriesTitle')} permission="inv.rta_recovery.view" />; if (q.isPending) return <Skeleton label={t('ra.recoveriesTitle')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const valued = d.rows.every((r) => r.amount != null);
  const open = d.rows.filter((r) => !['CANCELLED', 'REJECTED'].includes(r.status));
  const off = valued && d.totals.recover != null && (Math.abs(sum(open.filter((r) => r.disposition === 'RECOVER'), 'amount') - d.totals.recover) > 0.5 || Math.abs(sum(open.filter((r) => r.disposition === 'WRITE_OFF'), 'amount') - d.totals.writeOff) > 0.5);
  const rejecting = d.rows.find((r) => `reject:${r.taskId}` === act.asking);
  return (
    <div data-testid="rta-recoveries">
      <Said t={t} act={act} fieldOf={{ comment: ['rec-comment-i', t('comment')] }} fallback="rh-h" testid="rec" />
      <AsOf query={q} t={t} testid="rec-asof" />
      {d.totals.recover != null && <ul className="kpi-row iv-rows-reset" aria-label={t('ra.recoveriesTitle')} data-testid="rec-totals"><li><div className="kpi-tile" data-testid="rec-total-recover"><span className="kpi-value">{fmtRs(d.totals.recover)}</span><span className="kpi-label">{t('ra.toRecover')}</span></div></li><li><div className="kpi-tile" data-testid="rec-total-writeoff"><span className="kpi-value">{fmtRs(d.totals.writeOff)}</span><span className="kpi-label">{t('ra.toWriteOff')}</span></div></li><li><div className="kpi-tile"><span className="kpi-value">{d.totals.open}</span><span className="kpi-label">{t('ra.kpi.recoveries')}</span></div></li></ul>}
      {off && <p className="mdm-banner" role="alert" data-testid="rec-off">{t('i.totalsDiffer')}</p>}
      {d.rows.some((r) => r.taskId) && <div className="mdm-panel pr-form no-print"><Field label={t('comment')} name="comment" error={act.error}><input id="rec-comment-i" value={comment} onChange={(ev) => setComment(ev.target.value)} maxLength={500} data-testid="rec-comment" /></Field></div>}
      <Why t={t} act={act} titles={rejecting ? { [act.asking]: `${t('reject')} · ${rejecting.docNo}` } : {}} send={(key, reason) => iv.decide(Number(key.split(':')[1]), 'reject', reason).then((r) => { act.setNote(t('done.reject')); return r; })} testid="rec-why" />
      {d.rows.length === 0 ? <div className="mdm-panel" data-testid="rec-empty"><h2>{t('ra.recEmptyTitle')}</h2><p>{t('ra.recEmptyBody')}</p></div> : (
        <Region label={t('ra.recoveriesTitle')} testid="rec-table-region"><table className="data-table" data-testid="rec-table"><caption>{t('ra.recoveriesTitle')} <span className="muted">({d.rows.length})</span></caption><thead><tr><th scope="col">{t('ra.recovery')}</th><th scope="col">{t('item')}</th><th scope="col">{t('ra.cause')}</th><th scope="col" className="num">{t('i.qty')}</th><th scope="col" className="num">{t('r.value')}</th><th scope="col">{t('ra.party')}</th><th scope="col">{t('ra.disposition')}</th><th scope="col">{t('tr.status')}</th><th scope="col"><span className="sr-only">{t('decide')}</span></th></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.id} data-testid={`rec-row-${r.id}`}><th scope="row" data-label={t('ra.recovery')}>{r.docNo}<div className="muted"><Link to={`/inv/rta-movements?id=${r.movementId}`}>{r.movement}</Link></div></th><td data-label={t('item')}>{r.item}</td><td data-label={t('ra.cause')}>{t(`ra.rk.${r.kind}`)}</td><td className="num" data-label={t('i.qty')}>{fmtQty(r.qty)}</td><td className="num" data-label={t('r.value')}>{r.amount == null ? '—' : fmtRs(r.amount)}</td><td data-label={t('ra.party')}>{r.party ?? '—'}</td>
            <td data-label={t('ra.disposition')}>{r.can.edit ? <select value={r.disposition} disabled={Boolean(act.busy)} onChange={(ev) => act.run(`disp-${r.id}`, () => ra.recUpdate(r.id, { disposition: ev.target.value, rowVersion: r.rowVersion }), t('ra.dispSaved'))} aria-label={`${t('ra.disposition')} · ${r.docNo}`} data-testid={`rec-disp-${r.id}`}><option value="RECOVER">{t('ra.d.RECOVER')}</option><option value="WRITE_OFF">{t('ra.d.WRITE_OFF')}</option></select> : t(`ra.d.${r.disposition}`)}</td>
            <td data-label={t('tr.status')}><StatusBadge status={COUNT_TONE[r.status]} label={t(`ra.rs.${r.status}`)} /></td>
            <td><span className="pr-actions pr-big">{r.can.submit && <Act t={t} act={act} k={`submit-${r.id}`} primary label={t('sendForApproval')} onClick={() => act.run(`submit-${r.id}`, () => ra.recAct(r.id, 'submit'), t('submitted'))} testid={`rec-submit-${r.id}`} />}
              {r.taskId && <><Act t={t} act={act} k={`approve-${r.id}`} primary label={t('approve')} onClick={() => act.run(`approve-${r.id}`, () => iv.decide(r.taskId, 'approve', comment.trim() || null), t('done.approve'))} testid={`rec-approve-${r.id}`} /><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`reject:${r.taskId}`)} data-testid={`rec-reject-${r.id}`}>{t('reject')}</button></>}</span></td></tr>)}</tbody>
          {d.rows.length > 1 && valued && <tfoot><tr data-testid="rec-total"><th scope="row" colSpan={4}>{t('total')}</th><td className="num">{fmtRs(sum(d.rows, 'amount'))}</td><td colSpan={4} /></tr></tfoot>}</table></Region>)}
    </div>
  );
}
export default function RtaHirePage() {
  const t = useT('inv'); usePageTitle(t('ra.hireTitle')); const [p] = useAddress({ tab: 'hire' }); const tab = p.tab === 'recoveries' ? 'recoveries' : 'hire'; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (session.isSuccess && !perms.includes('inv.rta_hire.view') && !perms.includes('inv.rta_recovery.view')) return <NoPermission what={t('ra.hireTitle')} permission="inv.rta_hire.view" />;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rh-h" data-testid="rta-hire-page"><PageHeader id="rh-h" title={t('ra.hireTitle')} subtitle={t('ra.hireIntro')} />
      <nav className="pr-actions pr-big no-print" aria-label={t('ra.hireTitle')}>{[['hire', 'ra.tabHire'], ['recoveries', 'ra.recoveriesTitle']].map(([k, l]) => <Link key={k} to={`/inv/rta-hire?tab=${k}`} className={`st-tab${tab === k ? ' is-current' : ''}`} aria-current={tab === k ? 'page' : undefined} data-testid={`rta-hire-tab-${k}`}>{t(l)}</Link>)}</nav>
      <Related t={t} links={[{ to: '/inv/rta', text: t('ra.title'), testid: 'rh-dashboard' }, { to: '/inv/rta-movements', text: t('ra.movementsTitle'), testid: 'rh-movements' }]} />
      {tab === 'hire' ? <Hire key="hire" t={t} perms={perms} /> : <Recoveries key="rec" t={t} />}
    </section>
  );
}
