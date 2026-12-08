import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { CS_TONE, fmtDate, fmtQty, fmtRs, pc, procFile } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import DocumentFlow from '../../platform/object/DocumentFlow.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkCsJustification, checkCsPicks, checkNegotiation } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Comparative statements (part 15.04): the statement generated from the quotations of an RFQ: every line against every vendor with the landed rate, the rank, the technical compliance and the benchmarks; the recommendation (overall L1,
// the L1 of each line with a split award, or a choice by hand); a vendor who is not the L1 needs a reason and goes one level higher; negotiation rounds; approval by value. An approved statement is what the order is made from.
// P421: the list keeps its search, sort and page in the address; the statement says when it was read; the award by hand is checked first (quantities of zero or more, at least one vendor), the
// justification (a reason and 20 characters when the vendor is not the L1) and a negotiation round (the vendor, 5 to 1000 characters) too, each problem linked to its field; sending and deleting are
// asked first, withdrawing, amending and cancelling ask the reason on the page; the print says why it failed; the matrix has the item as the row header and says L1 and awarded in words as well as
// colour; history is India time. The ranks, the landed rates, the level and what may be done stay the server's.

function Cs({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'cs', id], queryFn: () => pc.cs(id), retry: false });
  const hq = useQuery({ queryKey: ['proc', 'cs-history', id, q.data?.status], queryFn: () => pc.csHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc'); const [picks, setPicks] = useState(null); const [just, setJust] = useState(null); const [neg, setNeg] = useState({ vendorId: '', note: '' });
  usePageTitle(t('c.title'));
  if (q.error?.status === 403) return <NoPermission what={t('c.title')} permission="proc.comparative_statement.view" />;
  if (q.isPending) return <Skeleton label={t('c.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can;
  const done = { withdraw: 'c.withdrawn', cancel: 'c.cancelled', amend: 'c.saved' };
  const send = async (action, reason) => { const d = await pc.csAct(r.id, action, { reason }); act.setNote(t(done[action])); if (d && action === 'amend') navigateTo(`/proc/comparative-statements?id=${d.id}`); return d ?? true; };
  const form = just ?? { reasonCode: r.reasonCode ?? '', justification: r.justification ?? '' };
  const sel = picks ?? Object.fromEntries(r.lines.flatMap((l) => l.cells.filter((c) => c.quoted).map((c) => [`${l.rfqLineId}:${c.vendorId}`, String(c.selectedQty)])));
  const pickId = (k) => `cs-pick-${k.replace(':', '-')}`;
  const fieldOf = {
    picks: [pickId(Object.keys(sel)[0] ?? ''), t('c.selected')], reasonCode: ['cs-reason-i', t('c.reason')], justification: ['cs-justification-i', t('c.justification')],
    vendorId: ['cs-neg-vendor-i', t('c.vendor')], note: ['cs-neg-note-i', t('c.negNote')], comment: ['cs-decide-comment-i', t('p.comment')],
    ...Object.fromEntries(Object.keys(sel).map((k) => [`picks.${k}`, [pickId(k), t('c.selected')]])),
  };
  const recommend = (x) => act.run(`rec-${x}`, () => pc.csUpdate(r.id, { recommendationType: x }), t('c.saved')).then(() => setPicks(null));
  const saveSelection = async () => {
    const found = checkCsPicks(sel); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('selection', () => pc.csUpdate(r.id, { recommendationType: 'CUSTOM', selections: Object.entries(sel).filter(([, v]) => Number(v) > 0).map(([k, v]) => { const [l, vd] = k.split(':'); return { rfqLineId: Number(l), vendorId: Number(vd), qty: Number(v) }; }), rowVersion: r.rowVersion }), t('c.saved'))) setPicks(null);
  };
  const saveJust = async () => {
    const found = checkCsJustification(form, { nonL1: r.nonL1 }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('justification', () => pc.csUpdate(r.id, { reasonCode: form.reasonCode || null, justification: form.justification.trim() || null }), t('c.saved'))) setJust(null);
  };
  const logRound = async () => {
    const found = checkNegotiation(neg); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('negotiate', () => pc.csAct(r.id, 'negotiations', { vendorId: Number(neg.vendorId), note: neg.note.trim() }), t('c.roundLogged'))) setNeg({ vendorId: '', note: '' });
  };
  const submit = () => { if (act.ask(t('cls.sendAsk', { no: r.docNo }))) act.run('submit', () => pc.csAct(r.id, 'submit'), t('c.sent')); };
  const remove = async () => { if (act.ask(t('c.deleteAsk')) && await act.run('delete', () => pc.csDelete(r.id))) navigateTo('/proc/comparative-statements'); };
  return (
    <div data-testid="cs-object" data-status={r.status}>
      <PageHeader id="cs-h" title={<>{r.docNo} <StatusBadge status={CS_TONE[r.status]} label={t(`c.s.${r.status}`)} />{r.nonL1 && <> <StatusBadge status="AT_RISK" label={t('c.nonL1')} /></>}</>} meta={r.rfqTitle} />
      <Related t={t} links={[{ to: '/proc/comparative-statements', text: t('c.back'), testid: 'cs-back' }, { to: `/proc/rfqs?id=${r.rfqId}`, text: r.rfqNo, testid: 'cs-rfq' }, { to: '/proc/po-new', text: t('o.new'), testid: 'cs-to-po', show: r.status === 'APPROVED' }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('c.approval'), testid: 'cs-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="cs-asof" />
      <DocumentFlow type="CS" id={r.id} />
      <dl className="kv" data-testid="cs-figures"><div><dt>{t('c.project')}</dt><dd>{r.projectCode}</dd></div><div><dt>{t('c.recommendation')}</dt><dd data-testid="cs-type">{t(`c.type.${r.recommendationType}`)}</dd></div><div><dt>{t('c.value')}</dt><dd data-testid="cs-value">{fmtRs(r.totalValue)}</dd></div>
        <div><dt>{t('c.vsEstimate')}</dt><dd data-testid="cs-savings">{fmtRs(r.savingsVsBudget)}</dd></div><div><dt>{t('c.rounds')}</dt><dd>{r.roundNo}</dd></div><div><dt>{t('c.level')}</dt><dd data-testid="cs-level">{t(`c.lvl.${r.approvalLevel}`)}</dd></div></dl>
      {r.warnings.map((w, i) => <p key={i} className="mdm-banner" role="status" data-testid="cs-warning">{w.message}</p>)}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="cs-h" testid="cs" />
      {can.edit && <div className="pr-actions no-print pr-form" data-testid="cs-recommend"><span>{t('c.recommend')}:</span>{['OVERALL_L1', 'SPLIT_L1'].map((x) => <button key={x} type="button" className={`btn${r.recommendationType === x ? ' btn-primary' : ''}`} aria-pressed={r.recommendationType === x} disabled={Boolean(act.busy)} aria-busy={act.busy === `rec-${x}`} onClick={() => recommend(x)} data-testid={`cs-rec-${x}`}>{act.busy === `rec-${x}` ? t('cls.working') : t(`c.type.${x}`)}</button>)}
        <Act t={t} act={act} k="refresh" label={t('c.refresh')} onClick={() => act.run('refresh', () => pc.csUpdate(r.id, { refresh: true, recommendationType: r.recommendationType }), t('c.refreshed')).then(() => setPicks(null))} testid="cs-refresh" /></div>}
      <Region label={t('c.matrix')} testid="cs-matrix-region"><table className="data-table pr-form" data-testid="cs-matrix"><caption>{t('c.matrix')}</caption>
        <thead><tr><th scope="col">{t('c.item')}</th><th scope="col" className="num">{t('c.qty')}</th>{r.vendors.map((v) => <th key={v.vendorId} scope="col" className="num" data-testid="cs-vendor-head">{v.name}<div className="muted small">{v.quotationNo} v{v.versionNo}</div></th>)}<th scope="col" className="num">{t('c.lastPo')}</th><th scope="col" className="num">{t('c.estimate')}</th><th scope="col" className="num">{t('c.rc')}</th><th scope="col" className="num">{t('c.selected')}</th></tr></thead>
        <tbody>{r.lines.map((l) => (
          <tr key={l.rfqLineId} data-testid="cs-line"><th scope="row">{l.lineNo}. {l.itemCode ? `${l.itemCode} · ` : ''}{l.itemName}</th><td className="num">{fmtQty(l.qty)} {l.uom}</td>
            {l.cells.map((c) => { const k = `${l.rfqLineId}:${c.vendorId}`; return <td key={c.vendorId} className={`num${c.selectedQty > 0 ? ' pr-selected' : ''}`} data-testid="cs-cell" data-l1={c.isL1 ? '1' : '0'} data-selected={c.selectedQty > 0 ? '1' : '0'}>
              {!c.quoted ? '—' : <><strong data-testid="cs-landed">{fmtRs(c.landedRate)}</strong> <StatusBadge status={c.isL1 ? 'APPROVED' : 'DRAFT'} label={`L${c.rank}`} />
                <div className="muted small">{fmtQty(c.offeredQty)} {l.uom} · {c.deliveryDays} {t('c.days')}{c.make ? ` · ${c.make}` : ''}</div>
                {c.compliance !== 'YES' && <div className="small"><StatusBadge status={c.compliance === 'NO' ? 'REJECTED' : 'RETURNED'} label={t(`c.comp.${c.compliance}`)} />{c.deviation ? ` ${c.deviation}` : ''}</div>}
                {can.edit ? <div className="pr-row-actions"><input id={pickId(k)} className="pr-cell" type="number" inputMode="decimal" min="0" step="0.001" value={sel[k] ?? '0'} onChange={(ev) => setPicks({ ...sel, [k]: ev.target.value })} aria-label={`${l.itemName} · ${r.vendors.find((v) => v.vendorId === c.vendorId)?.name ?? ''} · ${t('c.selected')}`} aria-invalid={Boolean(act.error?.fields?.[`picks.${k}`])} data-testid="cs-pick" />
                  <select className="pr-cell is-wide" value={c.compliance} disabled={Boolean(act.busy)} onChange={(ev) => act.run('compliance', () => pc.csUpdate(r.id, { compliance: [{ rfqLineId: l.rfqLineId, vendorId: c.vendorId, value: ev.target.value }], recommendationType: r.recommendationType }), t('c.saved'))} aria-label={`${l.itemName} · ${t('c.compliance')}`} data-testid="cs-compliance">{['YES', 'DEVIATION', 'NO'].map((x) => <option key={x} value={x}>{t(`c.comp.${x}`)}</option>)}</select></div>
                  : c.selectedQty > 0 ? <div><strong>{fmtQty(c.selectedQty)}</strong> {t('c.awarded')}</div> : null}
                {c.vsLastPo != null && <div className="muted small">{c.vsLastPo > 0 ? '+' : ''}{c.vsLastPo}% {t('c.vsLastPo')}</div>}</>}</td>; })}
            <td className="num">{fmtRs(l.benchmarks.lastPo)}{l.benchmarks.lastProject != null && <div className="muted small">{t('c.project')}: {fmtRs(l.benchmarks.lastProject)}</div>}</td><td className="num">{fmtRs(l.benchmarks.budget)}</td><td className="num">{fmtRs(l.benchmarks.rateContract)}</td><td className="num" data-testid="cs-line-selected">{fmtQty(l.selectedQty)}</td></tr>))}</tbody>
        <tfoot><tr><th scope="row" colSpan={2}>{t('c.vendorTotal')}</th>{r.vendors.map((v) => <td key={v.vendorId} className="num" data-testid="cs-vendor-total"><strong>{v.totalLanded == null ? t('c.partial') : fmtRs(v.totalLanded)}</strong>{v.overallRank ? <> <StatusBadge status={v.overallRank === 1 ? 'APPROVED' : 'DRAFT'} label={`L${v.overallRank}`} /></> : null}<div className="muted small">{v.paymentTerms ?? ''} · {t('c.validUntil')} {fmtDate(v.validUntil)}</div></td>)}<td colSpan={4} /></tr></tfoot></table></Region>
      {can.edit && <div className="pr-actions pr-form no-print"><Act t={t} act={act} k="selection" label={t('c.saveSelection')} onClick={saveSelection} testid="cs-save-selection" /></div>}
      {(r.nonL1 || can.edit) && (
        <section className="mdm-panel pr-form" aria-labelledby="cs-just-h" data-testid="cs-justification"><h2 id="cs-just-h">{t('c.justification')}</h2><p className="muted">{r.nonL1 ? t('c.nonL1Help') : t('c.nonL1Optional')}</p>
          {can.edit ? <div className="form-grid"><Field label={t('c.reason')} name="reasonCode" error={act.error}><select id="cs-reason-i" value={form.reasonCode} onChange={(ev) => setJust({ ...form, reasonCode: ev.target.value })} data-testid="cs-reason"><option value="">{t('c.none')}</option>{['TECHNICAL', 'DELIVERY', 'QUALITY', 'OTHER'].map((x) => <option key={x} value={x}>{t(`c.reasons.${x}`)}</option>)}</select></Field>
            <Field label={t('c.justification')} name="justification" error={act.error}><textarea id="cs-justification-i" className="pr-wide-input" rows={3} maxLength={2000} value={form.justification} onChange={(ev) => setJust({ ...form, justification: ev.target.value })} data-testid="cs-justification-text" /></Field>
            <div className="pr-actions"><Act t={t} act={act} k="justification" label={t('c.saveJustification')} onClick={saveJust} testid="cs-save-justification" /></div></div>
            : <p data-testid="cs-justification-read">{r.reasonCode ? `${t(`c.reasons.${r.reasonCode}`)}: ` : ''}{r.justification}</p>}</section>)}
      <section className="mdm-panel pr-form" aria-labelledby="cs-neg-h" data-testid="cs-negotiations"><h2 id="cs-neg-h">{t('c.negotiation')}</h2>{r.negotiations.length === 0 && <p className="muted">{t('c.noRounds')}</p>}
        <ul>{r.negotiations.map((n) => <li key={n.id} data-testid="cs-round">{t('c.round', { n: n.roundNo })} · <strong>{n.vendor}</strong>: {n.note} <span className="muted small">{n.quotationBefore ? `${n.quotationBefore.doc_no} v${n.quotationBefore.version_no}` : ''}{n.quotationAfter ? ` → ${n.quotationAfter.doc_no} v${n.quotationAfter.version_no}` : ` (${t('c.awaiting')})`}</span></li>)}</ul>
        {can.negotiate && <div className="form-grid no-print"><Field label={t('c.vendor')} name="vendorId" error={act.error}><select id="cs-neg-vendor-i" value={neg.vendorId} onChange={(ev) => setNeg({ ...neg, vendorId: ev.target.value })} data-testid="cs-neg-vendor"><option value="">{t('c.vendor')}</option>{r.vendors.map((v) => <option key={v.vendorId} value={v.vendorId}>{v.name}</option>)}</select></Field>
          <Field label={t('c.negNote')} name="note" error={act.error}><input id="cs-neg-note-i" className="pr-grow" value={neg.note} maxLength={1000} onChange={(ev) => setNeg({ ...neg, note: ev.target.value })} data-testid="cs-neg-note" /></Field>
          <div className="pr-actions"><Act t={t} act={act} k="negotiate" label={t('c.logRound')} onClick={logRound} testid="cs-neg-log" /></div></div>}</section>
      <div className="pr-actions pr-big pr-form no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('c.send')} onClick={submit} testid="cs-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('c.withdraw')} onClick={() => act.reason('withdraw')} testid="cs-withdraw" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('c.amend')} onClick={() => act.reason('amend')} testid="cs-amend" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('c.cancel')} onClick={() => act.reason('cancel')} testid="cs-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('c.delete')} onClick={remove} testid="cs-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('c.print')} onClick={() => act.run('print', () => procFile(`/comparative-statements/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="cs-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="cs-reason-panel" titles={{ withdraw: t('c.withdraw'), amend: t('c.amend'), cancel: t('c.cancel') }} />
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="cs-decide" />}
      <HistoryTable t={t} data={hq.data} testid="cs-history" />
    </div>
  );
}

function NewCs({ t, rfqId }) {
  const q = useQuery({ queryKey: ['proc', 'cs-rfqs'], queryFn: pc.csRfqs, retry: false }); const [f, setF] = useState({ rfqId: rfqId ? String(rfqId) : '', type: 'OVERALL_L1' }); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  usePageTitle(t('c.make'));
  if (q.error?.status === 403) return <NoPermission what={t('c.make')} permission="proc.comparative_statement.create" />;
  if (q.isPending) return <Skeleton label={t('c.make')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const fieldOf = { rfqId: ['csn-rfq-i', t('c.rfq')], recommendationType: ['csn-type-i', t('c.recommendation')] };
  const go = async (ev) => {
    ev.preventDefault(); if (busy) return;
    if (!f.rfqId) { setError(mineOf(t, { rfqId: 'rfq' })); return; }
    setBusy(true); setError(null);
    try { const d = await pc.csCreate({ rfqId: Number(f.rfqId), recommendationType: f.type }); navigateTo(`/proc/comparative-statements?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="csn-h" data-testid="proc-cs-new"><PageHeader id="csn-h" title={t('c.make')} subtitle={t('c.makeHelp')} />
      <Related t={t} links={[{ to: '/proc/comparative-statements', text: t('c.back'), testid: 'csn-back' }, { to: '/proc/rfqs', text: t('q.title'), testid: 'csn-rfqs' }]} />
      <AsOf query={q} t={t} testid="csn-asof" />
      <form className="mdm-panel pr-form" onSubmit={go} noValidate aria-labelledby="csn-h"><div className="form-grid">
        <Field label={t('c.rfq')} name="rfqId" error={error}><select id="csn-rfq-i" value={f.rfqId} onChange={(ev) => setF({ ...f, rfqId: ev.target.value })} data-testid="csn-rfq"><option value="">{t('c.choose')}</option>{q.data.map((x) => <option key={x.id} value={x.id}>{x.docNo} · {x.title} ({x.quotations})</option>)}</select></Field>
        <Field label={t('c.recommendation')} name="recommendationType" error={error}><select id="csn-type-i" value={f.type} onChange={(ev) => setF({ ...f, type: ev.target.value })} data-testid="csn-type"><option value="OVERALL_L1">{t('c.type.OVERALL_L1')}</option><option value="SPLIT_L1">{t('c.type.SPLIT_L1')}</option></select></Field></div>
        {q.data.length === 0 && <p className="muted" data-testid="csn-none">{t('c.noRfqs')}</p>}
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="csn-h" testid="csn-error" />
        <div className="pr-actions pr-big"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="csn-go">{busy ? t('cls.working') : t('c.generate')}</button></div></form></section>
  );
}

export default function ComparativeStatementsPage() {
  const t = useT('proc'); usePageTitle(t('c.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <NewCs t={t} rfqId={Number(sp.get('rfq')) || null} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="cs-h" data-testid="proc-cs"><Cs key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="css-h" data-testid="proc-cs">
      <PageHeader id="css-h" title={t('c.title')} subtitle={t('c.intro')} />
      <Related t={t} links={[{ to: '/proc/comparative-statements?new=1', text: t('c.make'), testid: 'css-new', show: perms.includes('proc.comparative_statement.create') }, { to: '/proc/rfqs', text: t('q.title'), testid: 'css-rfqs' }, { to: '/proc/purchase-orders', text: t('o.title'), testid: 'css-pos' }]} />
      <ListReport listCode="proc.comparative_statements" endpoint="/proc/comparative-statements" exportEndpoint="/ui/lists/proc.comparative_statements/export" title={t('c.title')} session={session.data} rowHref={(r) => `/proc/comparative-statements?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/comparative-statements?id=${r.id}`)}
        cardFields={['docNo', 'rfq', 'project', 'value', 'nonL1']} statusKey="status" empty={{ title: t('c.emptyTitle'), text: t('c.emptyBody') }} address />
    </section>
  );
}
