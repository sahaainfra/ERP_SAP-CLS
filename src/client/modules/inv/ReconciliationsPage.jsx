import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf, whenIST } from '../bd/cls.js';
import { COUNT_TONE, download, fmtDate, fmtQty, fmtRs, mc, today } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useAddress, useInvAct } from './inv-cls.jsx';
import { checkKeyMaterial, checkMonth, checkNote, checkReconLines } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Monthly Material Reconciliation (part 16.10): the status of every active site for the month (missing highlighted), the key materials, the list, and the workbench of one reconciliation with its auto-computed lines, drill-down and explanations.
// P482: the tab and the month are kept in the address, and the list keeps its search, sort and page (Back from a reconciliation shows the same rows); each view says when it was read. Making a site's
// reconciliation, removing a key material and sending for approval are asked first. The explanations are checked before they are saved or sent (a line beyond the allowed wastage has its reason and
// explanation, a subcontractor's wastage who pays and how much), each problem linked to its control, and what was typed stays when the server refuses (a change by someone else is said). Withdraw,
// cancel and amend ask their reason on the page; a return or rejection needs a comment. The lines name their item as the row header; the book closing is checked against opening + in − out.
// Every figure stays the server's.
const TONE = { ...COUNT_TONE, MISSING: 'REJECTED' };
const TABS = [['status', 'mc.tabStatus'], ['list', 'mc.tabList'], ['materials', 'mc.materials']];
const IN = ['opening', 'receipts', 'transfersIn', 'siteReturns']; const OUT = ['transfersOut', 'returnsVendor', 'issues'];

function Workbench({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'mrc', id], queryFn: () => mc.recon(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'mrc-history', id, q.data?.status, q.data?.rowVersion], queryFn: () => mc.history(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); const [edits, setEdits] = useState({}); const [drill, setDrill] = useState(null); const [cNote, setCNote] = useState(''); usePageTitle(t('mc.workbench'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('mc.title')} permission="inv.reconciliation.view" />;
  if (q.isPending) return <Skeleton label={t('mc.workbench')} rows={5} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can;
  const ed = (l, k) => edits[l.id]?.[k] ?? (k === 'recoveryAmount' ? (l.recoveryAmount != null ? l.recoveryAmount / 100 : '') : k === 'recoveryPartyId' ? (l.recoveryPartyId ? String(l.recoveryPartyId) : '') : l[k] ?? '');
  const setEd = (l, k, v) => setEdits((s) => ({ ...s, [l.id]: { ...(s[l.id] ?? {}), [k]: v } }));
  const fieldOf = Object.fromEntries(x.lines.flatMap((l, i) => [['reasonCode', 'mrc-reason', 'mc.reason'], ['explanation', 'mrc-expl', 'mc.explanation'], ['recoveryPartyId', 'mrc-party', 'mc.recoverFrom'], ['recoveryAmount', 'mrc-amount', 'mc.recoverAmountRs']].map(([k, id2, label]) => [`lines.${i}.${k}`, [`${id2}-${l.itemId}-i`, `${l.item}: ${t(label)}`]])));
  fieldOf.note = ['mrc-note-input-i', t('mc.addNote')]; fieldOf.comment = ['mrc-comment-i', t('comment')];
  const body = () => ({ lines: x.lines.filter((l) => edits[l.id]).map((l) => { const e = edits[l.id]; return { lineId: l.id, ...('reasonCode' in e ? { reasonCode: e.reasonCode || null } : {}), ...('explanation' in e ? { explanation: e.explanation } : {}), ...('recoveryPartyId' in e ? { recoveryPartyId: e.recoveryPartyId ? Number(e.recoveryPartyId) : null } : {}), ...('recoveryAmount' in e ? { recoveryAmount: Number(e.recoveryAmount) || 0 } : {}) }; }), rowVersion: x.rowVersion });
  const checked = (all) => { const found = checkReconLines(all ? x.lines : x.lines.filter((l) => edits[l.id]), ed); if (all) return found; const idx = Object.fromEntries(x.lines.map((l, i) => [l.id, i])); const edited = x.lines.filter((l) => edits[l.id]); return Object.fromEntries(Object.entries(found).map(([k, v]) => { const [, j, f] = k.split('.'); return [`lines.${idx[edited[Number(j)].id]}.${f}`, v]; })); };
  const save = async () => { const found = checked(false); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return null; } const r = await act.run('save', () => mc.save(x.id, body()), t('mc.saved')); if (r) setEdits({}); return r; };
  const submit = async () => {
    const found = checked(true); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!act.ask(t('mc.submitAsk', { doc: x.docNo, site: x.site, month: x.period, n: x.overCount }))) return;
    if (Object.keys(edits).length && !(await act.run('save', () => mc.save(x.id, body())))) return; setEdits({});
    act.run('submit', () => mc.act(x.id, 'submit'), t('submitted'));
  };
  const send = async (action, reason) => { const r = await mc.act(x.id, action, { reason }); if (action === 'amend' && r?.id) navigateTo(`/inv/reconciliations?id=${r.id}`); act.setNote(t(action === 'withdraw' ? 'withdrawn' : action === 'cancel' ? 'cancelled' : 'mc.amended')); act.stop(); return r; };
  const num = (v, d = 3) => (v == null ? '—' : fmtQty(v, d));
  const showDrill = (l) => act.run(`drill-${l.id}`, async () => setDrill({ line: l, data: await mc.drill(l.id) }));
  const addNote = async () => { const found = checkNote(cNote); if (found.note) { act.setError(mineOf(t, found)); return; } if (await act.run('note', () => mc.contribute(x.id, { note: cNote.trim() }), t('mc.noteAdded'))) setCNote(''); };
  const print = () => act.run('print', () => download(`/reconciliations/${x.id}/print`, `${x.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'));
  const off = (l) => { const sum = (ks) => ks.reduce((s, k) => s + Number(l[k] || 0), 0); return l.bookClosing != null && Math.abs(sum(IN) - sum(OUT) + Number(l.adjustments || 0) - l.bookClosing) > 0.001; };
  return (
    <div data-testid="mrc-object" data-status={x.status}>
      <PageHeader id="mrc-h" title={<>{x.docNo} <StatusBadge status={TONE[x.status]} label={t(`mc.s.${x.status}`)} /></>} subtitle={<>{x.project}/{x.site} · {x.period}</>} />
      <Related t={t} links={[{ to: '/inv/reconciliations', text: t('mc.title'), testid: 'mrc-back' }, { to: '/inv/wastage-trend', text: t('mc.trendTitle'), testid: 'mrc-trend' }, ...(x.workflowInstanceId ? [{ to: `/workflow/instance?id=${x.workflowInstanceId}`, text: t('approval'), testid: 'mrc-flow' }] : [])]} testid="mrc-related" />
      <AsOf query={q} t={t} testid="mrc-asof" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="mrc-h" testid="mrc" />
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel'), amend: t('mc.amend') }} send={send} testid="mrc-why" />
      <dl className="kv"><div><dt>{t('mc.preparedBy')}</dt><dd>{x.preparedBy}</dd></div><div><dt>{t('mc.computed')}</dt><dd>{x.computedAt ? whenIST(x.computedAt) : '—'}</dd></div><div><dt>{t('mc.beyond')}</dt><dd data-testid="mrc-over">{x.overCount}</dd></div><div><dt>{t('mc.unexplained')}</dt><dd data-testid="mrc-unexplained">{x.unexplained}</dd></div>{x.approvedBy && <div><dt>{t('approvedBy')}</dt><dd>{x.approvedBy}</dd></div>}</dl>
      {x.status === 'APPROVED' && <p className="mdm-banner" role="status" data-testid="mrc-locked">{t('mc.locked')}</p>}
      <Region label={t('mc.lines')} testid="mrc-lines-region"><table className="data-table" data-testid="mrc-lines"><caption>{t('mc.linesUnit')}</caption>
        <thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('mc.opening')}</th><th scope="col" className="num">{t('mc.receipts')}</th><th scope="col" className="num">{t('mc.transfers')}</th><th scope="col" className="num">{t('mc.returnsVendor')}</th><th scope="col" className="num">{t('mc.issues')}</th><th scope="col" className="num">{t('mc.siteReturns')}</th><th scope="col" className="num">{t('mc.adjustments')}</th><th scope="col" className="num">{t('mc.bookClosing')}</th><th scope="col" className="num">{t('mc.physical')}</th><th scope="col" className="num">{t('mc.theoretical')}</th><th scope="col" className="num">{t('mc.actual')}</th><th scope="col" className="num">{t('mc.variance')}</th><th scope="col" className="num">{t('mc.wastage')}</th><th scope="col"><span className="sr-only">{t('mc.drill')}</span></th></tr></thead>
        <tbody>{x.lines.map((l) => <tr key={l.id} className={l.overAllowed ? 'is-warn' : ''} data-testid={`mrc-line-${l.itemId}`}><th scope="row" data-label={t('item')}>{l.item}{l.overAllowed && <span className="field-error small"> · {t('mc.beyondAllowed')}</span>}</th><td className="num" data-label={t('mc.opening')}>{num(l.opening)}</td><td className="num" data-label={t('mc.receipts')}>{num(l.receipts)}</td><td className="num" data-label={t('mc.transfers')}>{num(l.transfersIn)} / {num(l.transfersOut)}</td><td className="num" data-label={t('mc.returnsVendor')}>{num(l.returnsVendor)}</td><td className="num" data-label={t('mc.issues')}>{num(l.issues)}</td><td className="num" data-label={t('mc.siteReturns')}>{num(l.siteReturns)}</td><td className="num" data-label={t('mc.adjustments')}>{num(l.adjustments)}</td><td className="num" data-label={t('mc.bookClosing')} data-testid={`mrc-book-${l.itemId}`}>{num(l.bookClosing)}{off(l) && <span className="field-error small" role="alert" data-testid={`mrc-book-off-${l.itemId}`}> · {t('mc.bookOff')}</span>}</td><td className="num" data-label={t('mc.physical')}>{l.physicalClosing == null ? t('mc.noCount') : `${num(l.physicalClosing)} (${num(l.physicalDiff)})`}</td><td className="num" data-label={t('mc.theoretical')} data-testid={`mrc-theo-${l.itemId}`}>{num(l.theoretical)}</td><td className="num" data-label={t('mc.actual')} data-testid={`mrc-actual-${l.itemId}`}>{num(l.actual)}</td><td className="num" data-label={t('mc.variance')} data-testid={`mrc-var-${l.itemId}`}>{num(l.variance)}{l.variancePct != null ? ` (${l.variancePct}%)` : ''}</td><td className="num" data-label={t('mc.wastage')}>{l.wastagePct == null ? '—' : `${l.wastagePct}%`} / {l.allowedWastagePct}%</td>
          <td><button type="button" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === `drill-${l.id}`} aria-label={`${t('mc.drill')} ${l.item}`} onClick={() => showDrill(l)} data-testid={`mrc-drill-${l.itemId}`}>{act.busy === `drill-${l.id}` ? t('cls.working') : t('mc.drill')}</button></td></tr>)}</tbody></table></Region>
      {x.lines.filter((l) => l.overAllowed || l.reasonCode || l.explanation).map((l) => <section key={l.id} className="mdm-panel pr-form" aria-labelledby={`mrc-ex-${l.itemId}-h`} data-testid={`mrc-explain-${l.itemId}`}><h3 id={`mrc-ex-${l.itemId}-h`}>{l.item}: {l.overAllowed ? t('mc.beyondAllowed') : t('mc.withinAllowed')}</h3>
        {can.edit ? <div className="form-grid"><Field label={t('mc.reason')} name={`lines.${x.lines.indexOf(l)}.reasonCode`} error={act.error}><select id={`mrc-reason-${l.itemId}-i`} value={ed(l, 'reasonCode')} onChange={(ev) => setEd(l, 'reasonCode', ev.target.value)} aria-required={l.overAllowed} data-testid={`mrc-reason-${l.itemId}`}><option value="">{t('mc.chooseReason')}</option>{(x.reasonCodes ?? []).map((c) => <option key={c.code} value={c.code}>{t(`mc.rc.${c.code}`)}</option>)}</select></Field>
          <Field label={t('mc.explanation')} name={`lines.${x.lines.indexOf(l)}.explanation`} error={act.error}><textarea id={`mrc-expl-${l.itemId}-i`} rows={2} className="iv-wide" value={ed(l, 'explanation')} onChange={(ev) => setEd(l, 'explanation', ev.target.value)} maxLength={1000} aria-required={l.overAllowed} data-testid={`mrc-expl-${l.itemId}`} /></Field>
          {ed(l, 'reasonCode') === 'SUB_WASTAGE' && <><Field label={t('mc.recoverFrom')} name={`lines.${x.lines.indexOf(l)}.recoveryPartyId`} error={act.error}><select id={`mrc-party-${l.itemId}-i`} value={ed(l, 'recoveryPartyId')} onChange={(ev) => setEd(l, 'recoveryPartyId', ev.target.value)} data-testid={`mrc-party-${l.itemId}`}><option value="">{t('choose')}</option>{(x.parties ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field label={t('mc.recoverAmountRs')} name={`lines.${x.lines.indexOf(l)}.recoveryAmount`} error={act.error}><input id={`mrc-amount-${l.itemId}-i`} type="number" inputMode="decimal" min="0" step="0.01" value={ed(l, 'recoveryAmount')} onChange={(ev) => setEd(l, 'recoveryAmount', ev.target.value)} data-testid={`mrc-amount-${l.itemId}`} /></Field></>}</div>
          : <p>{l.reasonCode ? t(`mc.rc.${l.reasonCode}`) : '—'} · {l.explanation ?? ''}{l.recoveryParty ? ` · ${t('mc.recoverFrom')}: ${l.recoveryParty} ${l.recoveryAmount != null ? fmtRs(l.recoveryAmount) : ''}` : ''}</p>}</section>)}
      <div className="pr-actions pr-big no-print">
        {can.edit && Object.keys(edits).length > 0 && <Act t={t} act={act} k="save" label={t('mc.save')} onClick={save} testid="mrc-save" />}{can.edit && Object.keys(edits).length === 0 && <button type="button" className="btn" disabled data-testid="mrc-save">{t('mc.save')}</button>}
        {can.recompute && <Act t={t} act={act} k="recompute" label={t('mc.recompute')} onClick={() => act.run('recompute', () => mc.recompute(x.id), t('mc.recomputed'))} testid="mrc-recompute" />}
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={submit} testid="mrc-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="mrc-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="mrc-cancel">{t('cancel')}</button>}{can.amend && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('amend')} data-testid="mrc-amend">{t('mc.amend')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('g.print')} onClick={print} testid="mrc-print" />}</div>
      {x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="mrc" />}
      {drill && <section className="mdm-panel" aria-labelledby="mrc-drill-h" data-testid="mrc-drilldown"><div className="pr-actions"><h2 id="mrc-drill-h">{t('mc.drillTitle', { item: drill.data.item })}</h2><button type="button" className="btn" onClick={() => setDrill(null)} data-testid="mrc-drill-close">{t('cls.close')}</button></div>
        <Region label={t('mc.ledgerEntries')} testid="mrc-ledger-region"><table className="data-table" data-testid="mrc-ledger"><caption>{t('mc.ledgerEntries')}</caption><thead><tr><th scope="col">{t('r.entry')}</th><th scope="col">{t('r.date')}</th><th scope="col">{t('r.type')}</th><th scope="col">{t('tr.store')}</th><th scope="col" className="num">{t('mc.in')}</th><th scope="col" className="num">{t('mc.out')}</th></tr></thead><tbody>{drill.data.ledger.map((e) => <tr key={e.docNo}><th scope="row" data-label={t('r.entry')}>{e.docNo}</th><td data-label={t('r.date')}>{fmtDate(e.date)}</td><td data-label={t('r.type')}>{e.type}{e.sourceType ? ` · ${e.sourceType}` : ''}</td><td data-label={t('tr.store')}>{e.store}</td><td className="num" data-label={t('mc.in')}>{num(e.qtyIn)}</td><td className="num" data-label={t('mc.out')}>{num(e.qtyOut)}</td></tr>)}</tbody>
          {drill.data.ledger.length > 1 && <tfoot><tr><th scope="row" colSpan={4}>{t('total')}</th><td className="num">{num(drill.data.ledger.reduce((s, e) => s + Number(e.qtyIn || 0), 0))}</td><td className="num">{num(drill.data.ledger.reduce((s, e) => s + Number(e.qtyOut || 0), 0))}</td></tr></tfoot>}</table></Region>
        <Region label={t('mc.workBehind')} testid="mrc-work-region"><table className="data-table" data-testid="mrc-work"><caption>{t('mc.workBehind')}</caption><thead><tr><th scope="col">{t('mc.activity')}</th><th scope="col">{t('mc.boqLine')}</th><th scope="col" className="num">{t('mc.executed')}</th><th scope="col" className="num">{t('mc.norm')}</th><th scope="col" className="num">{t('mc.normWastage')}</th><th scope="col" className="num">{t('mc.theoretical')}</th></tr></thead><tbody>{drill.data.work.map((w, i) => <tr key={i}><th scope="row" data-label={t('mc.activity')}>{w.activity?.code} {w.activity?.name}</th><td data-label={t('mc.boqLine')}>{w.boqLine?.code} {w.boqLine?.description}</td><td className="num" data-label={t('mc.executed')}>{num(w.executed)}</td><td className="num" data-label={t('mc.norm')}>{num(w.normPerUnit)}</td><td className="num" data-label={t('mc.normWastage')}>{w.wastagePct}%</td><td className="num" data-label={t('mc.theoretical')}>{num(w.withWastage)}</td></tr>)}</tbody></table></Region></section>}
      <section className="mdm-panel pr-form" aria-labelledby="mrc-contrib-h" data-testid="mrc-contributions"><h2 id="mrc-contrib-h">{t('mc.contributions')}</h2>{x.contributions.length === 0 ? <p className="muted">{t('mc.noContributions')}</p> : <ul>{x.contributions.map((c) => <li key={c.id}><strong>{c.by}</strong> ({c.role}): {c.note}</li>)}</ul>}
        {can.contribute && <div className="no-print"><Field label={t('mc.addNote')} name="note" error={act.error}><textarea id="mrc-note-input-i" rows={2} className="iv-wide" value={cNote} onChange={(ev) => setCNote(ev.target.value)} maxLength={1000} data-testid="mrc-note-input" /></Field><div className="pr-actions pr-big"><Act t={t} act={act} k="note" label={t('mc.addNote')} onClick={addNote} testid="mrc-note-add" /></div></div>}</section>
      <History t={t} data={hq.data} testId="mrc-history" />
    </div>
  );
}

function Status({ t, period, setPeriod }) {
  const month = today().slice(0, 7); const found = checkMonth(period, { thisMonth: month }); const ok = Object.keys(found).length === 0;
  const q = useQuery({ queryKey: ['inv', 'mrc-status', period], queryFn: () => mc.status(period), retry: false, enabled: ok, placeholderData: (x) => x }); const act = useInvAct();
  if (q.error?.status === 403) return <NoPermission what={t('mc.title')} permission="inv.reconciliation.view" />;
  const d = q.data;
  const generate = async (r) => { if (!act.ask(t('mc.generateAsk', { site: r.site, project: r.project, month: period }))) return; const x = await act.run(`gen-${r.siteId}`, () => mc.generate({ projectId: r.projectId, siteId: r.siteId, period }), t('mc.generated')); if (x?.id) navigateTo(`/inv/reconciliations?id=${x.id}`); };
  const counted = d ? { approved: d.rows.filter((r) => r.status === 'APPROVED').length, missing: d.rows.filter((r) => r.status === 'MISSING').length } : null;
  const off = d && (d.rows.length !== d.totals.sites || counted.approved !== d.totals.approved || counted.missing !== d.totals.missing);
  return (
    <div data-testid="mrc-status">
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('mc.month')} data-testid="mrc-params"><div className="form-grid"><Field label={t('mc.month')} name="period" error={ok ? null : mineOf(t, found)}><input id="mrc-period-i" type="month" value={period} max={month} onChange={(ev) => setPeriod(ev.target.value)} data-testid="mrc-period" /></Field></div></form>
      <Said t={t} act={act} fallback="mr-h" testid="mrc-status" />
      {!ok ? <p className="field-error" role="alert" data-testid="mrc-period-error">{t(`check.${found.period}`)}</p> : q.isPending ? <Skeleton label={t('mc.title')} rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (<>
        <AsOf query={q} t={t} testid="mrc-asof" />
        <ul className="kpi-row iv-rows-reset" aria-label={t('mc.statusTitle', { month: period })} data-testid="mrc-kpis">{[['missing', d.totals.missing], ['inProgress', d.totals.inProgress], ['approved', d.totals.approved], ['sites', d.totals.sites]].map(([k, v]) => <li key={k}><div className="kpi-tile" data-testid={`mrc-kpi-${k}`}><span className="kpi-value">{v}</span><span className="kpi-label">{t(`mc.kpi.${k}`)}</span></div></li>)}</ul>
        {off && <p className="field-error" role="alert" data-testid="mrc-kpi-off">{t('i.totalsDiffer')}</p>}
        <p data-testid="mrc-close-ready" className={d.closeReady ? 'mdm-banner' : 'field-error'} role="status">{d.closeReady ? t('mc.closeReady') : t('mc.closeBlockedN', { n: d.totals.sites - d.totals.approved, of: d.totals.sites })}</p>
        {d.rows.length === 0 ? <div className="mdm-panel" data-testid="mrc-empty"><h2>{t('mc.emptyTitle')}</h2><p>{t('mc.emptyBody')}</p></div> : (
          <Region label={t('mc.statusTitle', { month: period })} testid="mrc-status-region"><table className="data-table" data-testid="mrc-status-table"><caption>{t('mc.statusTitle', { month: period })}</caption><thead><tr><th scope="col">{t('mc.site')}</th><th scope="col">{t('mc.project')}</th><th scope="col">{t('mc.reconciliation')}</th><th scope="col">{t('tr.status')}</th><th scope="col">{t('mc.preparedBy')}</th><th scope="col" className="num">{t('mc.beyond')}</th><th scope="col"><span className="sr-only">{t('mc.generate')}</span></th></tr></thead>
            <tbody>{d.rows.map((r) => <tr key={r.siteId} className={r.status === 'MISSING' ? 'is-warn' : ''} data-testid={`mrc-site-${r.site}`}><th scope="row" data-label={t('mc.site')}>{r.site}</th><td data-label={t('mc.project')}>{r.project}</td><td data-label={t('mc.reconciliation')}>{r.reconId ? <Link to={`/inv/reconciliations?id=${r.reconId}`}>{r.docNo}</Link> : '—'}</td><td data-label={t('tr.status')}><StatusBadge status={TONE[r.status]} label={t(`mc.s.${r.status}`)} /></td><td data-label={t('mc.preparedBy')}>{r.preparedBy ?? '—'}</td><td className="num" data-label={t('mc.beyond')}>{r.overCount ?? '—'}</td>
              <td>{r.canGenerate && <Act t={t} act={act} k={`gen-${r.siteId}`} primary label={t('mc.generate')} onClick={() => generate(r)} testid={`mrc-generate-${r.site}`} />}</td></tr>)}</tbody></table></Region>)}</>)}
    </div>
  );
}

function Materials({ t, perms }) {
  const q = useQuery({ queryKey: ['inv', 'mrc-materials'], queryFn: mc.materials, retry: false }); const configure = perms.includes('inv.reconciliation.configure');
  const cq = useQuery({ queryKey: ['inv', 'mrc-candidates'], queryFn: mc.candidates, retry: false, enabled: configure }); const act = useInvAct(); const [item, setItem] = useState(''); const [pct, setPct] = useState('5');
  if (q.isPending) return <Skeleton label={t('mc.materials')} rows={2} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const add = async () => { const found = checkKeyMaterial({ itemId: item, pct }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } if (await act.run('add', () => mc.addMaterial({ itemId: Number(item), defaultWastagePct: Number(pct) }), t('mc.materialAdded'))) setItem(''); };
  const remove = (k) => { if (act.ask(t('mc.removeAsk', { item: k.item }))) act.run(`rm-${k.id}`, () => mc.removeMaterial(k.id), t('mc.materialRemoved')); };
  return (
    <div data-testid="mrc-materials"><p className="muted">{t('mc.materialsHelp')}</p>
      <Said t={t} act={act} fieldOf={{ itemId: ['mrc-mat-item-i', t('item')], defaultWastagePct: ['mrc-mat-pct-i', t('mc.defaultWastage')] }} fallback="mr-h" testid="mrc-mat" />
      {configure && <form className="mdm-panel no-print pr-form" onSubmit={(e) => { e.preventDefault(); add(); }} noValidate aria-label={t('mc.addMaterial')} data-testid="mrc-mat-form"><div className="form-grid"><Field label={t('item')} name="itemId" error={act.error}><select id="mrc-mat-item-i" value={item} onChange={(ev) => setItem(ev.target.value)} data-testid="mrc-mat-item"><option value="">{t('choose')}</option>{(cq.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.code} · {i.name}</option>)}</select></Field><Field label={t('mc.defaultWastage')} name="defaultWastagePct" error={act.error}><input id="mrc-mat-pct-i" type="number" inputMode="decimal" min="0" max="100" step="any" value={pct} onChange={(ev) => setPct(ev.target.value)} data-testid="mrc-mat-pct" /></Field></div><div className="pr-actions pr-big"><Act t={t} act={act} k="add" primary label={t('mc.addMaterial')} onClick={add} testid="mrc-mat-add" /></div></form>}
      {q.data.length === 0 ? <div className="mdm-panel" data-testid="mrc-mat-empty"><h2>{t('mc.matEmptyTitle')}</h2><p>{t('mc.matEmptyBody')}</p></div> : <Region label={t('mc.materials')} testid="mrc-mat-region"><table className="data-table" data-testid="mrc-mat-table"><caption>{t('mc.materials')} <span className="muted">({q.data.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('mc.defaultWastage')}</th><th scope="col"><span className="sr-only">{t('remove')}</span></th></tr></thead><tbody>{q.data.map((k) => <tr key={k.id} data-testid="mrc-mat-row"><th scope="row" data-label={t('item')}>{k.item}</th><td className="num" data-label={t('mc.defaultWastage')}>{k.defaultWastagePct}%</td><td>{configure && <button type="button" className="btn" disabled={Boolean(act.busy)} aria-label={`${t('remove')} ${k.item}`} onClick={() => remove(k)} data-testid="mrc-mat-remove">{act.busy === `rm-${k.id}` ? t('cls.working') : t('remove')}</button>}</td></tr>)}</tbody></table></Region>}
    </div>
  );
}

export default function ReconciliationsPage() {
  const t = useT('inv'); usePageTitle(t('mc.title')); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [p, setP] = useAddress({ id: '', tab: 'status', period: today().slice(0, 7) }); const id = Number(p.id) || null; const tab = TABS.some(([k]) => k === p.tab) ? p.tab : 'status';
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="mrc-h" data-testid="reconciliations"><Workbench key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="mr-h" data-testid="reconciliations"><PageHeader id="mr-h" title={t('mc.title')} subtitle={t('mc.intro')} />
      <nav className="pr-actions pr-big no-print" aria-label={t('mc.title')}>{TABS.map(([k, l]) => <button key={k} type="button" className={`st-tab${tab === k ? ' is-current' : ''}`} aria-current={tab === k ? 'page' : undefined} onClick={() => setP('tab', k)} data-testid={`mrc-tab-${k}`}>{t(l)}</button>)}</nav>
      <Related t={t} links={[{ to: '/inv/wastage-trend', text: t('mc.trendTitle'), testid: 'mrc-trend-link' }, { to: '/inv/materials-dashboard', text: t('md.title'), testid: 'mrc-md-link', show: perms.includes('inv.dashboard.view') }]} testid="mr-related" />
      {tab === 'status' ? <Status t={t} period={p.period} setPeriod={(v) => setP('period', v)} /> : tab === 'materials' ? <Materials t={t} perms={perms} /> : <ListReport listCode="inv.reconciliations" endpoint="/inv/reconciliations" exportEndpoint="/ui/lists/inv.reconciliations/export" title={t('mc.title')} session={session.data} address rowHref={(r) => `/inv/reconciliations?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/reconciliations?id=${r.id}`)} cardFields={['docNo', 'period', 'site', 'status']} statusKey="status" dateKey="period" empty={{ title: t('mc.listEmptyTitle'), text: t('mc.listEmptyBody') }} />}
    </section>
  );
}
