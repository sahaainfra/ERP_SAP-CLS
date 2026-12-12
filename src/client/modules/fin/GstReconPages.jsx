import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import Chart from '../../platform/charts/Chart.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { JN_TONE, gl, gr, money } from './api.js';
import { AskPanel, DownloadButton, DownloadError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';

// Part 23.08: the GSTR-2B reconciliation worklist (import, categories, owner, vendor follow-up, resolution) with the ITC review of a month (approved by the CFO), and
// the returns report: GSTR-1 / GSTR-3B (chart first), the TDS statement with its challans and certificates, the 26AS match and the compliance calendar.
// P664/P665: the sections carry fin-masters (44 px targets); the month, the tab, the category, the open review, the quarter and the kind of statement are kept
// in the address, and a month or quarter that is not one is said at its field while the last good figures stay; the ITC review is offered only to who may
// read it; Export, the FVU text file and the certificates follow their grants, say they are working and say a failure on the page; a follow-up, an
// acceptance, a claim by override, a withdrawal and marking a return filed are asked on the page, not in a browser prompt; the import and the challan are
// checked before they are sent.
const can = (session, p) => Boolean(session?.permissions?.includes(p));
const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const lastMonth = () => { const d = new Date(`${istToday().slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
const quarterNow = () => { const t = istToday(); const y = Number(t.slice(0, 4)); const m = Number(t.slice(5, 7)); const fy = m >= 4 ? y : y - 1; const q = m >= 4 && m <= 6 ? 1 : m <= 9 && m >= 7 ? 2 : m >= 10 ? 3 : 4; return `${fy}-${String((fy + 1) % 100).padStart(2, '0')}-Q${q}`; };
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const QUARTER = /^(\d{4})-(\d{2})-Q[1-4]$/;
const quarterOk = (v) => { const m = QUARTER.exec(v); return Boolean(m) && (Number(m[1]) + 1) % 100 === Number(m[2]) && v <= quarterNow(); };
const RUPEES = /^\d+(\.\d{1,2})?$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const summary = (tf) => (n) => tf('masters.v.summary', { n });
// a record that does not exist (404) says so with the way back; only a refusal (403) is a missing right
const guardOf = (q, what, permission, missing) => (q.error?.status === 403 || (q.error?.status === 404 && !missing) ? <NoPermission what={what} permission={permission} /> : q.error?.status === 404 ? <div data-testid="gst-missing"><EmptyState title={missing.title} message={missing.body} action={missing.action} /></div> : q.isPending ? <Skeleton label={what} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : null);
// Left and Right (and Home, End) move between the tabs; each tab names the panel it shows
const Pills = ({ tabs, tab, setTab, label, prefix }) => {
  const keys = tabs.map(([k]) => k);
  const move = (e) => { const i = keys.indexOf(tab); const next = e.key === 'ArrowRight' ? keys[(i + 1) % keys.length] : e.key === 'ArrowLeft' ? keys[(i - 1 + keys.length) % keys.length] : e.key === 'Home' ? keys[0] : e.key === 'End' ? keys.at(-1) : null; if (next == null) return; e.preventDefault(); setTab(next); requestAnimationFrame(() => document.getElementById(`${prefix}-${next}`)?.focus()); };
  return <div className="actions-row" role="tablist" aria-label={label} onKeyDown={move}>{tabs.map(([k, l, n]) => <button key={k} id={`${prefix}-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls={`${prefix}-panel`} tabIndex={tab === k ? 0 : -1} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)} data-testid={`${prefix}-${k}`}>{l}{n != null ? ` (${n})` : ''}</button>)}</div>;
};
const SLA = { LATE: 'REJECTED', DUE: 'RETURNED', OK: 'IN_REVIEW', DONE: 'APPROVED' };
const MTONE = { MATCHED: 'APPROVED', MISMATCH_AMOUNT: 'REJECTED', MISMATCH_DATE: 'RETURNED', MISMATCH_NUMBER: 'RETURNED', MISSING_IN_BOOKS: 'IN_REVIEW', MISSING_IN_2B: 'IN_REVIEW' };
const CATS = ['MISMATCH', 'MISSING_IN_BOOKS', 'MISSING_IN_2B', 'MATCHED'];

/** A month typed at its field: kept in the address when it is one (and not after this month), said at the field when it is not; the last good month is used. */
function useMonth(sp) {
  const [typed, setTyped] = useState(MONTH.test(sp.get('period') ?? '') ? sp.get('period') : lastMonth());
  const valid = MONTH.test(typed) && typed <= istToday().slice(0, 7); const [period, setPeriod] = useState(valid ? typed : lastMonth());
  useEffect(() => { if (valid) { setPeriod(typed); keepInAddress({ period: typed === lastMonth() ? '' : typed }); } }, [typed, valid]);
  return { typed, setTyped, valid, period };
}
function MonthField({ m, t, testid }) {
  return <div className="form-grid"><Field label={t('rec.period')} name="period" error={m.valid ? null : { fields: { period: t('gx.v.month') } }}><input name="period" type="month" value={m.typed} max={istToday().slice(0, 7)} onChange={(e) => m.setTyped(e.target.value)} data-testid={testid} /></Field></div>;
}

// ---- the 2B worklist ----
function Line({ l, busy, t, asking, setAsking, take, panel }) {
  return (
    <li className="mdm-panel gst-card" data-testid="rec-line" data-status={l.status}>
      <div className="gst-card-head"><strong>{l.invoiceNo}</strong><span><StatusBadge status={MTONE[l.status]} label={t(`rec.m.${l.status}`)} /> {l.sla && l.sla !== 'DONE' ? <StatusBadge status={SLA[l.sla]} label={t('rec.age', { n: l.ageDays })} /> : null}</span></div>
      <span className="muted small">{l.supplier ?? ''} · {l.supplierGstin} · {l.invoiceDate} · {t('rec.tax')} {money(l.tax)}{l.bill ? ` · ${t('rec.books')} ${l.bill.docNo}` : ''}{l.diff ? ` · ${t('rec.diff')} ${money(l.diff)}` : ''}</span>
      {l.note && <span className="small">{l.note}</span>}
      {l.owner && <span className="muted small">{t('rec.owner')}: {l.owner} · {t(`rec.r.${l.resolution}`)}{l.nextFollowup ? ` · ${t('rec.next')} ${l.nextFollowup}` : ''}</span>}
      {l.can?.manage && !asking && <div className="actions-row">
        {!l.owner && <button type="button" className="btn" disabled={busy} aria-label={`${t('rec.takeIt')}: ${l.invoiceNo}`} onClick={take}>{t('rec.takeIt')}</button>}
        <button type="button" className="btn btn-primary" disabled={busy} aria-label={`${t('rec.followup')}: ${l.invoiceNo}`} onClick={() => setAsking({ id: l.id, action: 'followup' })} data-testid={`rec-follow-${l.id}`}>{t('rec.followup')}</button>
        {['OPEN', 'FOLLOW_UP'].includes(l.resolution) && <button type="button" className="btn" disabled={busy} aria-label={`${t('rec.accept')}: ${l.invoiceNo}`} onClick={() => setAsking({ id: l.id, action: 'accept' })} data-testid={`rec-accept-${l.id}`}>{t('rec.accept')}</button>}
      </div>}
      {panel}
    </li>
  );
}
function Worklist({ period }) {
  const t = useT('gst'); const tf = useT('fin'); const sp = useSearch(); const session = useSession();
  const [cat, setCatRaw] = useState(CATS.includes(sp.get('cat')) ? sp.get('cat') : 'MISMATCH'); const setCat = (k) => { setCatRaw(k); setAsking(null); keepInAddress({ cat: k === 'MISMATCH' ? '' : k }); };
  const q = useQuery({ queryKey: ['gl', 'gr-wl', period, cat], queryFn: () => gr.worklist({ period, status: cat }), retry: false, placeholderData: (prev) => prev }); const { error, setError, note, busy, run } = useGlRunner(); const [file, setFile] = useState(null); const [asking, setAsking] = useState(null);
  const dl = useDownload();
  const g = guardOf(q, t('rec.title'), 'fin.gst_recon.view'); if (g) return g; const x = q.data;
  // the 2B file is required: Import used to stay disabled with no reason given
  const go = async () => { if (!check(setError, { file: !file && t('gx.v.file') }, summary(tf))) return; const content = await file.text(); const r = await run(() => gr.import({ period, fileName: file.name, format: /\.json$/i.test(file.name) ? 'JSON' : 'CSV', content }), t('rec.imported')); if (r) { setFile(null); q.refetch(); } };
  const act = (id, body, done) => run(() => gr.act(id, body), done).then((r) => { if (r) { setAsking(null); q.refetch(); } return r; });
  const nMism = x.counts.MISMATCH_AMOUNT + x.counts.MISMATCH_DATE + x.counts.MISMATCH_NUMBER; const cats = [['MISMATCH', t('rec.c.mismatch'), nMism], ['MISSING_IN_BOOKS', t('rec.m.MISSING_IN_BOOKS'), x.counts.MISSING_IN_BOOKS], ['MISSING_IN_2B', t('rec.m.MISSING_IN_2B'), x.counts.MISSING_IN_2B], ['MATCHED', t('rec.m.MATCHED'), x.counts.MATCHED]];
  const rows = cat === 'MISMATCH' ? x.rows.filter((r) => r.status.startsWith('MISMATCH')) : x.rows.filter((r) => r.status === cat);
  // the question of a line, asked under it: what is asked of the vendor, or how it is settled
  const ask = (no, id) => (asking?.id !== id ? null
    : <AskPanel title={`${asking.action === 'followup' ? t('rec.followup') : t('rec.accept')} · ${no}`} question={asking.action === 'followup' ? t('rec.followupPrompt') : t('rec.resolvePrompt')} needReason reasonMax={500} confirm={asking.action === 'followup' ? t('rec.followup') : t('rec.accept')} busy={busy} serverError={error} onClose={() => setAsking(null)}
      onConfirm={({ reason }) => act(id, asking.action === 'followup' ? { action: 'followup', channel: 'EMAIL', note: reason } : { action: 'accept', note: reason }, asking.action === 'followup' ? t('rec.followed') : t('rec.accepted'))} testid="rec-ask" />);
  return (
    <div data-testid="rec-worklist">{!asking && <FormErrors error={error} labels={{ file: t('rec.choose') }} testid="rec-errors" />}{note && <p className="mdm-banner" role="status" data-testid="gst-note">{note}</p>}
      <p className="muted small" data-testid="rec-scope">{t('gx.recScope', { period })}</p>
      <KpiRow label={t('rec.title')}><KpiTile label={t('rec.taxIn2b')} value={money(x.taxIn2b)} amount={x.taxIn2b} kind="money" /><KpiTile label={t('rec.m.MATCHED')} value={String(x.counts.MATCHED)} valueTestid="rec-matched" /><KpiTile label={t('rec.c.mismatch')} value={String(nMism)} valueTestid="rec-mismatch" /><KpiTile label={t('rec.m.MISSING_IN_2B')} value={String(x.counts.MISSING_IN_2B)} /></KpiRow>
      {(x.canImport || can(session.data, 'fin.gst_recon.export')) && <div className="mdm-panel">
        {x.canImport && <><p className="muted small">{t('rec.importIntro')}</p>
          <div className="actions-row"><label className="btn pm-upload">{file ? file.name : t('rec.choose')}<input type="file" id="file" name="file" accept=".json,.csv,application/json,text/csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); }} data-testid="rec-file" /></label>
            <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={go} data-testid="rec-import">{t('rec.import')}</button>
            <button type="button" className="btn" disabled={busy} onClick={async () => { const r = await run(() => gr.import({ period, fileName: 'GSP', format: 'GSP' }), t('rec.imported')); if (r) q.refetch(); }} data-testid="rec-import-gsp">{t('rec.fromGsp')}</button>
            {x.imports.length > 0 && x.canManage && <button type="button" className="btn" disabled={busy} onClick={() => run(() => gr.rematch({ period }), t('rec.rematched')).then(() => q.refetch())} data-testid="rec-rematch">{t('rec.rematch')}</button>}</div></>}
        {can(session.data, 'fin.gst_recon.export') && <div className="actions-row"><DownloadButton dl={dl} path={`/gst-recon/export?period=${period}`} name={`gstr-2b-${period}.csv`} label={t('rec.export')} testid="rec-export" /></div>}
        <DownloadError dl={dl} testid="gst-file-error" />
        {x.imports.length > 0 && <p className="muted small">{t('rec.lastImport', { file: x.imports[0].fileName, n: x.imports[0].lines, at: String(x.imports[0].at).slice(0, 16).replace('T', ' ') })}</p>}</div>}
      <Pills tabs={cats} tab={cat} setTab={setCat} label={t('rec.title')} prefix="rec-cat" />
      <div role="tabpanel" id="rec-cat-panel" aria-labelledby={`rec-cat-${cat}`}>
        {cat === 'MISSING_IN_2B' ? (x.missingIn2b.length === 0 ? <EmptyState compact title={t('rec.none')} message={t('rec.noneBody')} /> : <ul className="lp-list">{x.missingIn2b.map((m) => <li key={m.billId} className="mdm-panel gst-card" data-testid="rec-missing2b"><div className="gst-card-head"><strong>{m.invoiceNo}</strong><StatusBadge status="IN_REVIEW" label={t('rec.m.MISSING_IN_2B')} /></div><span className="muted small">{m.supplier} · {m.supplierGstin ?? '—'} · {m.invoiceDate} · {t('rec.tax')} {money(m.tax)} · {m.docNo}{m.followups ? ` · ${t('rec.followups', { n: m.followups })}` : ''}</span>
          {x.canManage && asking?.id !== `b${m.billId}` && <div className="actions-row"><button type="button" className="btn btn-primary" disabled={busy} aria-label={`${t('rec.followup')}: ${m.invoiceNo}`} onClick={() => setAsking({ id: `b${m.billId}`, action: 'followup' })} data-testid={`rec-follow-b${m.billId}`}>{t('rec.followup')}</button></div>}
          {asking?.id === `b${m.billId}` && <AskPanel title={`${t('rec.followup')} · ${m.invoiceNo}`} question={t('rec.followupPrompt')} needReason reasonMax={500} confirm={t('rec.followup')} busy={busy} serverError={error} onClose={() => setAsking(null)} onConfirm={({ reason }) => act(m.billId, { on: 'bill', action: 'followup', channel: 'PORTAL', note: reason }, t('rec.followed'))} testid="rec-ask" />}</li>)}</ul>)
          : rows.length === 0 ? <EmptyState compact title={x.imports.length ? t('rec.none') : t('rec.noImport')} message={x.imports.length ? t('rec.noneBody') : t('rec.noImportBody')} /> : <ul className="lp-list">{rows.map((l) => <Line key={l.id} l={l} busy={busy} t={t} asking={asking?.id === l.id} setAsking={(a) => { setError(null); setAsking(a); }} take={() => run(() => gr.act(l.id, { action: 'assign' }), t('rec.assigned')).then(() => q.refetch())} panel={ask(l.invoiceNo, l.id)} />)}</ul>}
      </div>
    </div>
  );
}

// ---- the ITC review ----
function Review({ id, onAll }) {
  const t = useT('gst'); const tf = useT('fin'); const q = useQuery({ queryKey: ['gl', 'gr-itc', id], queryFn: () => gr.review(id), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [comment, setComment] = useState(''); const [asking, setAsking] = useState(null);
  const dl = useDownload();
  const g = guardOf(q, t('itc.title'), 'fin.itc_review.view', { title: t('gx.missingItc'), body: t('gx.missingBody'), action: <button type="button" className="btn" onClick={onAll}>{t('itc.all')}</button> }); if (g) return g; const x = q.data; const c = x.can;
  // returning needs a comment, said at the field
  const decide = (action) => { if (!check(setError, { comment: action !== 'approve' && comment.trim().length < 5 && t('set.sayWhy') }, summary(tf))) return; run(() => gl.decide(c.taskId, action, comment.trim() || null), t(`set.done.${action}`)); };
  const groups = [...new Set(x.lines.map((l) => l.decision))];
  const done = (r) => { if (r) setAsking(null); return r; };
  return (
    <div data-testid="itc-review" data-status={x.status}>
      <h2 className="gst-card-head">{x.docNo} · {x.period} <StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`set.st.${x.status}`)} /></h2>
      {!asking && <FormErrors error={error} labels={{ comment: t('set.comment') }} testid="itc-errors" action={error?.status === 409 ? <button type="button" className="btn" onClick={() => { setError(null); q.refetch(); }}>{t('gx.reload')}</button> : null} />}{note && <p className="mdm-banner" role="status" data-testid="gst-note">{note}</p>}
      <KpiRow label={t('itc.title')}><KpiTile label={t('itc.claimable')} value={money(x.claimable)} amount={x.claimable} kind="money" valueTestid="itc-claimable" /><KpiTile label={t('itc.eligible')} value={money(x.eligible)} amount={x.eligible} kind="money" /><KpiTile label={t('itc.override')} value={money(x.override)} amount={x.override} kind="money" /><KpiTile label={t('itc.reversed')} value={money(x.reversed)} amount={x.reversed} kind="money" /><KpiTile label={t('itc.blocked')} value={money(x.blocked)} amount={x.blocked} kind="money" /><KpiTile label={t('itc.held')} value={money(x.held)} amount={x.held} kind="money" /></KpiRow>
      {groups.map((d) => <div key={d}><h3>{t(`itc.d.${d}`)}</h3><ul className="lp-list">{x.lines.filter((l) => l.decision === d).map((l) => (
        <li key={l.id} className="mdm-panel gst-card" data-testid="itc-line" data-decision={l.decision}>
          <div className="gst-card-head"><strong>{l.invoiceNo}</strong><span className="num">{l.reverse ? `− ${money(l.reverse)}` : money(l.claim || l.tax)}</span></div>
          <span className="muted small">{l.supplier} · {l.supplierGstin ?? ''} · {l.invoiceDate}</span>{l.reason && <span className="small">{l.reason}</span>}
          {c.recompute && ['HELD_NOT_IN_2B', 'HELD_MISMATCH'].includes(l.decision) && asking !== l.billId && <div className="actions-row"><button type="button" className="btn" disabled={busy} aria-label={`${t('itc.claimAnyway')}: ${l.invoiceNo}`} onClick={() => { setError(null); setAsking(l.billId); }} data-testid={`itc-claim-${l.billId}`}>{t('itc.claimAnyway')}</button></div>}
          {asking === l.billId && <AskPanel title={`${t('itc.claimAnyway')} · ${l.invoiceNo}`} question={t('itc.overridePrompt')} needReason reasonMin={10} reasonError={t('gx.v.reason10')} reasonMax={500} confirm={t('itc.claimAnyway')} busy={busy} serverError={error} onClose={() => setAsking(null)} onConfirm={({ reason }) => run(() => gr.override(x.id, { billId: l.billId, claim: true, reason, version: x.version }), t('itc.overridden')).then(done)} testid="itc-ask" />}
          {c.recompute && l.decision === 'OVERRIDE_CLAIM' && <div className="actions-row"><button type="button" className="btn" disabled={busy} aria-label={`${t('itc.unclaim')}: ${l.invoiceNo}`} onClick={() => run(() => gr.override(x.id, { billId: l.billId, claim: false, version: x.version }), t('itc.unclaimed'))}>{t('itc.unclaim')}</button></div>}
        </li>))}</ul></div>)}
      {c.approve && c.taskId && <form className="mdm-panel no-print" data-testid="itc-decide" onSubmit={(e) => e.preventDefault()} noValidate><h3>{t('set.decision')}</h3>
        <Field label={t('set.comment')} name="comment" error={error}><textarea name="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} data-testid="itc-comment" /></Field>
        <div className="actions-row"><button type="button" className="btn btn-primary" disabled={busy} onClick={() => decide('approve')} data-testid="itc-approve">{t('set.approve')}</button><button type="button" className="btn" disabled={busy} onClick={() => decide('return')} data-testid="itc-return">{t('set.return')}</button></div></form>}
      {asking === 'withdraw' && <AskPanel title={`${t('set.withdraw')} · ${x.docNo}`} question={t('gx.withdrawItcQ')} needReason confirm={t('set.withdraw')} busy={busy} serverError={error} onClose={() => setAsking(null)} onConfirm={({ reason }) => run(() => gr.reviewAct(x.id, 'withdraw', { reason }), t('set.withdrawn')).then(done)} testid="itc-ask" />}
      <div className="actions-row ff-actionbar">
        {c.recompute && <button type="button" className="btn" disabled={busy} onClick={() => run(() => gr.reviewAct(x.id, 'recompute'), t('itc.recomputed'))} data-testid="itc-recompute">{t('itc.recompute')}</button>}
        {c.submit && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => gr.reviewAct(x.id, 'submit'), t('itc.sent'))} data-testid="itc-submit">{t('itc.submit')}</button>}
        {c.withdraw && asking !== 'withdraw' && <button type="button" className="btn" disabled={busy} onClick={() => { setError(null); setAsking('withdraw'); }} data-testid="itc-withdraw">{t('set.withdraw')}</button>}
        {c.amend && <button type="button" className="btn" disabled={busy} onClick={() => run(() => gr.reviewAct(x.id, 'amend'), t('itc.amended'))}>{t('itc.amend')}</button>}
        {c.print && <DownloadButton dl={dl} path={`/itc-reviews/${x.id}/print`} name={`itc-review-${x.period}.pdf`} label={t('itc.print')} testid="itc-print" />}
      </div>
      <DownloadError dl={dl} testid="gst-file-error" />
    </div>
  );
}
function Reviews({ period, open, setOpen }) {
  const t = useT('gst'); const session = useSession(); const q = useQuery({ queryKey: ['gl', 'gr-itcs'], queryFn: gr.reviews, retry: false }); const { error, busy, run } = useGlRunner();
  const g = guardOf(q, t('itc.title'), 'fin.itc_review.view'); if (g) return g;
  if (open) return <><div className="actions-row"><button type="button" className="btn" onClick={() => setOpen(null)} data-testid="itc-all">{t('itc.all')}</button></div><Review id={open} onAll={() => setOpen(null)} /></>;
  const mine = q.data.find((r) => r.period === period && ['DRAFT', 'SUBMITTED', 'RETURNED', 'APPROVED'].includes(r.status));
  return (
    <div data-testid="itc-reviews"><FormErrors error={error} testid="itc-errors" />
      {!mine && can(session.data, 'fin.itc_review.create') && <div className="mdm-panel"><p>{t('itc.makeIntro', { period })}</p><button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={async () => { const r = await run(() => gr.createReview({ period }), t('itc.made')); if (r) setOpen(r.id); }} data-testid="itc-create">{t('itc.make', { period })}</button></div>}
      {q.data.length === 0 ? <EmptyState compact title={t('itc.none')} message={t('itc.noneBody')} /> : <ul className="lp-list" aria-label={t('itc.title')}>{q.data.map((r) => <li key={r.id} className="mdm-panel pm-row gst-version"><button type="button" className="btn" onClick={() => setOpen(r.id)}>{r.docNo} · {r.period}</button><StatusBadge status={JN_TONE[r.status] ?? 'CANCELLED'} label={t(`set.st.${r.status}`)} /><span className="num">{money(r.claimable)}</span></li>)}</ul>}
    </div>
  );
}
export function GstReconPage() {
  const t = useT('gst'); usePageTitle(t('rec.title')); const sp = useSearch(); const session = useSession(); const m = useMonth(sp);
  // the ITC review is offered only to who may read it; a link to it falls back to the reconciliation
  const tabs = [['recon', t('rec.tab')], ['itc', t('itc.tab')]].filter(([k]) => k !== 'itc' || can(session.data, 'fin.itc_review.view'));
  const [want, setWant] = useState(sp.get('tab') ?? 'recon'); const tab = tabs.some(([k]) => k === want) ? want : 'recon';
  const [open, setOpenRaw] = useState(Number(sp.get('review')) || null); const setOpen = (v) => { setOpenRaw(v); keepInAddress({ review: v ?? '' }); };
  const setTab = (k) => { setWant(k); setOpenRaw(null); keepInAddress({ tab: k === 'recon' ? '' : k, review: '', cat: '' }); };
  return (
    <section aria-labelledby="rec-h" data-testid="gst-recon" className="fin-masters">
      <PageHeader id="rec-h" title={t('rec.title')} subtitle={t('rec.intro')} meta={can(session.data, 'fin.gst_return.view') ? <Link to="/finance/gst-returns">{t('ret.title')}</Link> : null} />
      <MonthField m={m} t={t} testid="rec-period" />
      <Pills tabs={tabs} tab={tab} setTab={setTab} label={t('rec.title')} prefix="rec-tab" />
      <div role="tabpanel" id="rec-tab-panel" aria-labelledby={`rec-tab-${tab}`}>{tab === 'recon' ? <Worklist period={m.period} /> : <Reviews period={m.period} open={open} setOpen={setOpen} />}</div>
    </section>
  );
}

// ---- the returns report ----
function GstReturns({ period }) {
  const tt = useT('fin'); const session = useSession();
  const t = useT('gst'); const q = useQuery({ queryKey: ['gl', 'gr-ret', period], queryFn: () => gr.returns({ period }), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [asking, setAsking] = useState(null);
  const dl1 = useDownload(); const dl3 = useDownload();
  const g = guardOf(q, t('ret.title'), 'fin.gst_return.view'); if (g) return g; const x = q.data; const b = x.gstr3b;
  const mayExport = can(session.data, 'fin.gst_return.export');
  return (
    <div data-testid="ret-gst">{!asking && <FormErrors error={error} testid="ret-errors" />}{note && <p className="mdm-banner" role="status" data-testid="gst-note">{note}</p>}
      <p className="muted small" data-testid="ret-scope">{t('gx.retScope', { period, gstin: x.gstin ?? '—' })}</p>
      <div className="mdm-panel"><Chart type="bar" data={{ categories: x.trend.map((r) => r.period), series: [{ name: t('ret.output'), values: x.trend.map((r) => Math.round(r.output)) }, { name: t('ret.itc'), values: x.trend.map((r) => Math.round(r.itc)) }], unit: '₹' }} title={t('ret.trend')} exportName={`gst-${period}`} tableSwitch /></div>
      <KpiRow label={t('ret.title')}><KpiTile label={t('ret.payable')} value={money(b.payable)} amount={b.payable} kind="money" valueTestid="ret-payable" /><KpiTile label={t('ret.output')} value={money(b.outward.tax)} amount={b.outward.tax} kind="money" /><KpiTile label={t('ret.itc')} value={money(b.itc.net)} amount={b.itc.net} kind="money" /><KpiTile label={t('ret.rcm')} value={money(b.inwardRcm.tax)} amount={b.inwardRcm.tax} kind="money" /></KpiRow>
      {['GSTR1', 'GSTR3B'].map((rt) => { const f = x.filings[rt]; const dl = rt === 'GSTR1' ? dl1 : dl3; return (
        <div key={rt} className="mdm-panel" data-testid={`ret-${rt}`}><h2 className="gst-card-head">{t(`ret.${rt}`)} <StatusBadge status={f?.status === 'FILED' ? 'APPROVED' : f ? 'IN_REVIEW' : 'DRAFT'} label={f?.status === 'FILED' ? t('ret.filedArn', { arn: f.arn }) : f ? t('ret.prepared') : t('ret.notPrepared')} /></h2>
          {rt === 'GSTR1' ? <ul className="lp-list gst-log">{x.gstr1.b2b.map((i) => <li key={i.no}>{i.no} · {i.date} · {i.gstin} · {money(i.taxable)} · {i.igst ? `IGST ${money(i.igst)}` : `CGST ${money(i.cgst)} + SGST ${money(i.sgst)}`}</li>)}{x.gstr1.cdnr.map((n) => <li key={n.no}>{t('ret.cn')} {n.no} · {n.date} · − {money(n.taxable)}</li>)}{x.gstr1.b2b.length + x.gstr1.cdnr.length === 0 && <li className="muted">{t('ret.noSales')}</li>}</ul>
            : <dl className="gst-figures"><dt>{t('ret.31a')}</dt><dd className="num">{money(b.outward.taxable)} · {money(b.outward.tax)}</dd><dt>{t('ret.31d')}</dt><dd className="num">{money(b.inwardRcm.taxable)} · {money(b.inwardRcm.tax)}</dd><dt>{t('ret.4a')}</dt><dd className="num">{money(b.itc.available)}</dd><dt>{t('ret.4b')}</dt><dd className="num">{money(b.itc.reversed)}</dd><dt>{t('ret.4d')}</dt><dd className="num">{money(b.itc.ineligible)}</dd>{b.itc.reclaimed > 0 && <><dt>{t('ret.reclaimed')}</dt><dd className="num">{money(b.itc.reclaimed)}</dd></>}{b.setOff && <><dt>{t('ret.cash')}</dt><dd className="num" data-testid="ret-cash">{tt('gstReconPages.igstCgstSgst', { igst: money(b.setOff.cash.igst), cgst: money(b.setOff.cash.cgst), sgst: money(b.setOff.cash.sgst) })}</dd><dt>{t('ret.carry')}</dt><dd className="num">{tt('gstReconPages.igstCgstSgst', { igst: money(b.setOff.carryForward.igst), cgst: money(b.setOff.carryForward.cgst), sgst: money(b.setOff.carryForward.sgst) })}</dd><dt>{t('ret.due')}</dt><dd>{b.dueDate}{b.daysLate > 0 ? ` · ${t('ret.late', { n: b.daysLate })}` : ''}</dd>{b.daysLate > 0 && <><dt>{t('ret.interest')}</dt><dd className="num">{money(b.interest.amount)}</dd><dt>{t('ret.lateFee')}</dt><dd className="num">{money(b.lateFee.total)}</dd></>}<dt>{t('ret.totalDue')}</dt><dd className="num"><strong>{money(b.totalDue)}</strong></dd></>}</dl>}
          {asking === rt && <AskPanel title={`${t('ret.markFiled')} · ${t(`ret.${rt}`)} · ${period}`} question={t('gx.fileQ')} needReason reasonLabel={t('ret.arnPrompt')} reasonError={t('gx.v.arn')} reasonMax={30} confirm={t('ret.markFiled')} busy={busy} serverError={error} onClose={() => setAsking(null)} onConfirm={({ reason }) => run(() => gr.fileReturn({ period, returnType: rt, arn: reason, filedOn: istToday() }), t('ret.filed')).then((r) => { if (r) setAsking(null); })} testid="ret-ask" />}
          <div className="actions-row">{x.can.prepare && f?.status !== 'FILED' && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => gr.prepareReturn({ period, returnType: rt }), t('ret.preparedNote'))} data-testid={`ret-prepare-${rt}`}>{t('ret.prepare')}</button>}{x.can.file && f?.status === 'PREPARED' && asking !== rt && <button type="button" className="btn" disabled={busy} onClick={() => { setError(null); setAsking(rt); }} data-testid={`ret-file-${rt}`}>{t('ret.markFiled')}</button>}{mayExport && <DownloadButton dl={dl} path={`/gst-returns/export?period=${period}&returnType=${rt}`} name={`${rt.toLowerCase()}-${period}.json`} label={t('ret.export')} testid={`ret-export-${rt}`} />}</div>
          <DownloadError dl={dl} testid={`ret-file-error-${rt}`} />
        </div>); })}
      <div className="ff-actionbar gst-totals" data-testid="ret-totals" role="group" aria-label={t('gx.totals', { period })}><span>{t('ret.output')} <strong>{money(b.outward.tax)}</strong></span><span>{t('ret.itc')} <strong>{money(b.itc.net)}</strong></span><span>{t('ret.payable')} <strong>{money(b.payable)}</strong></span></div>
    </div>
  );
}
function Tds() {
  const tt = useT('fin'); const sp = useSearch(); const session = useSession();
  const t = useT('gst');
  // the quarter and the kind of statement are kept in the address; a quarter that is not one (or is after this one) is said at its field
  const [typed, setTyped] = useState(quarterOk(sp.get('quarter') ?? '') ? sp.get('quarter') : quarterNow()); const valid = quarterOk(typed); const [quarter, setQuarter] = useState(valid ? typed : quarterNow());
  useEffect(() => { if (valid) { setQuarter(typed); keepInAddress({ quarter: typed === quarterNow() ? '' : typed }); } }, [typed, valid]);
  const [kind, setKindRaw] = useState(sp.get('kind') === 'tcs' ? 'tcs' : 'tds'); const setKind = (k) => { setKindRaw(k); keepInAddress({ kind: k === 'tds' ? '' : k }); };
  const q = useQuery({ queryKey: ['gl', 'gr-tds', kind, quarter], queryFn: () => gr.tds({ quarter }, kind), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [ch, setCh] = useState({ bsr: '', date: istToday(), serial: '', amount: '', journalId: '' }); const [tan, setTan] = useState(''); const [asking, setAsking] = useState(false);
  const dq = useQuery({ queryKey: ['gl', 'gr-tds-dep', kind, quarter], queryFn: () => gr.tdsDeposits({ quarter }, kind), retry: false, enabled: Boolean(q.data?.can?.prepare) }); const deposits = (dq.data?.rows ?? []).filter((r) => !r.linkedTo);
  const dl = useDownload();
  const g = guardOf(q, t('tds.title'), 'fin.tds_return.view'); const x = q.data;
  const labels = { tan: t('tds.tan'), journalId: t('tds.deposit'), bsr: t('tds.bsr'), date: t('tds.date'), serial: t('tds.serial'), amount: t('tds.amount') };
  // the server's messages of the new challan come back as challans.N.*: they are shown at its fields
  const shownError = error?.fields ? { ...error, fields: Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k.replace(/^challans\.\d+\./, ''), v])) } : error;
  const typing = Boolean(ch.bsr || ch.serial || ch.amount || ch.journalId);
  const prepare = (e) => { e.preventDefault();
    if (!check(setError, { tan: tan && !/^[A-Z]{4}\d{5}[A-Z]$/.test(tan) && t('gx.v.tan'), ...(typing ? { bsr: !/^\d{7}$/.test(ch.bsr.trim()) && t('gx.v.bsr'), date: !(ISO.test(ch.date) && ch.date <= istToday()) && t('gx.v.date'), serial: !/^\d{1,5}$/.test(ch.serial.trim()) && t('gx.v.serial'), amount: !(RUPEES.test(ch.amount.trim()) && Number(ch.amount) > 0) && t('gx.v.amount') } : {}) }, summary(tt))) return;
    run(() => gr.prepareTds({ quarter, ...(tan ? { tan } : {}), challans: [...x.challans, ...(ch.bsr ? [{ bsr: ch.bsr.trim(), date: ch.date, serial: ch.serial.trim(), amount: ch.amount.trim() || '0', ...(ch.journalId ? { journalId: Number(ch.journalId) } : {}) }] : [])] }, kind), t('tds.prepared')).then((r) => { if (r) setCh({ bsr: '', date: istToday(), serial: '', amount: '', journalId: '' }); }); };
  return (
    <div data-testid="ret-tds">{!asking && <FormErrors error={shownError} labels={labels} testid="tds-errors" />}{note && <p className="mdm-banner" role="status" data-testid="gst-note">{note}</p>}
      <Pills tabs={[['tds', t('tds.kindTds')], ['tcs', t('tds.kindTcs')]]} tab={kind} setTab={setKind} label={t('tds.title')} prefix="tds-kind" />
      <div role="tabpanel" id="tds-kind-panel" aria-labelledby={`tds-kind-${kind}`}>
        <div className="form-grid"><Field label={t('tds.quarter')} name="quarter" error={valid ? null : { fields: { quarter: t('gx.v.quarter') } }}><input name="quarter" value={typed} onChange={(e) => setTyped(e.target.value.trim())} data-testid="tds-quarter" /></Field></div>
        {g ?? <>
          <KpiRow label={t('tds.title')}><KpiTile label={t('tds.form')} value={x.form ? `Form ${x.form}` : '—'} valueTestid="tds-form" /><KpiTile label={t('tds.deducted')} value={money(x.deducted)} amount={x.deducted} kind="money" /><KpiTile label={t('tds.deposited')} value={money(x.deposited)} amount={x.deposited} kind="money" /><KpiTile label={t('tds.status')} value={t(`tds.st.${x.status}`)} /></KpiRow>
          <p className="muted small" data-testid="tds-scope">{t('gx.tdsScope', { quarter, from: x.from, to: x.to })}</p>
          {x.deductees.length === 0 ? <EmptyState compact title={t('tds.none')} message={t('tds.noneBody')} /> : <ul className="lp-list" aria-label={t('tds.deductees')}>{x.deductees.map((d) => <li key={d.partnerId ?? d.name} className="mdm-panel gst-card" data-testid="tds-deductee"><div className="gst-card-head"><strong>{d.name}</strong><span className="num">{money(d.tds)}</span></div><span className="muted small">{tt('gstReconPages.pan')}{' '}{d.pan ?? t('tds.noPan')} · {d.sections} · {t('tds.paid')} {money(d.paid)} · {t('tds.entries', { n: d.entries })}</span>{x.status === 'FILED' && x.can.certificate && d.partnerId && <div className="actions-row"><DownloadButton dl={dl} path={`/${kind}-returns/certificate?quarter=${quarter}&partnerId=${d.partnerId}`} name={`form-${x.certificate}-${quarter}.pdf`} label={t('tds.cert', { form: x.certificate })} /></div>}</li>)}</ul>}
          <h3>{t('tds.challans')}</h3>{x.challans.length > 0 && <ul className="lp-list gst-log">{x.challans.map((c, i) => <li key={i}>{tt('gstReconPages.bsr', { bsr: c.bsr ?? '' })} · {c.date} · {c.serial} · {money(c.amount)}{c.journalId ? ` · ${t('tds.linked')}` : ''}</li>)}</ul>}
          {asking && <AskPanel title={`${t('ret.markFiled')} · ${quarter}`} question={t('gx.fileTdsQ')} needReason reasonLabel={t('tds.tokenPrompt')} reasonError={t('gx.v.token')} reasonMax={30} confirm={t('ret.markFiled')} busy={busy} serverError={error} onClose={() => setAsking(false)} onConfirm={({ reason }) => run(() => gr.fileTds({ quarter, tokenNo: reason, filedOn: istToday() }, kind), t('tds.filed')).then((r) => { if (r) setAsking(false); })} testid="tds-ask" />}
          {x.can.prepare && x.status !== 'FILED' && <form className="mdm-panel" onSubmit={prepare} noValidate data-testid="tds-form-prepare">
            <div className="form-grid"><Field label={t('tds.tan')} name="tan" error={shownError}><input name="tan" value={tan} onChange={(e) => setTan(e.target.value.toUpperCase())} maxLength={10} placeholder={tt('gstReconPages.hyda12345b')} data-testid="tds-tan" /></Field><Field label={t('tds.deposit')} name="journalId" error={shownError}><select name="journalId" value={ch.journalId} onChange={(e) => { const d = deposits.find((r) => String(r.journalId) === e.target.value); setCh({ ...ch, journalId: e.target.value, ...(d ? { date: d.date, amount: String(d.amount) } : {}) }); }} data-testid="tds-deposit"><option value="">{t('tds.noDeposit')}</option>{deposits.map((r) => <option key={r.journalId} value={r.journalId}>{r.voucherNo} · {r.date} · {money(r.amount)}</option>)}</select></Field><Field label={t('tds.bsr')} name="bsr" error={shownError}><input name="bsr" inputMode="numeric" value={ch.bsr} onChange={(e) => setCh({ ...ch, bsr: e.target.value })} maxLength={7} data-testid="tds-bsr" /></Field><Field label={t('tds.date')} name="date" error={shownError}><input name="date" type="date" value={ch.date} max={istToday()} onChange={(e) => setCh({ ...ch, date: e.target.value })} /></Field><Field label={t('tds.serial')} name="serial" error={shownError}><input name="serial" inputMode="numeric" value={ch.serial} onChange={(e) => setCh({ ...ch, serial: e.target.value })} maxLength={5} data-testid="tds-serial" /></Field><Field label={t('tds.amount')} name="amount" error={shownError} hint={t('gx.u.rupees')}><input name="amount" inputMode="decimal" value={ch.amount} onChange={(e) => setCh({ ...ch, amount: e.target.value })} data-testid="tds-amount" /></Field></div>
            <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="tds-prepare">{t('tds.prepare')}</button>{x.can.file && x.status === 'PREPARED' && !asking && <button type="button" className="btn" disabled={busy} onClick={() => { setError(null); setAsking(true); }} data-testid="tds-file">{t('ret.markFiled')}</button>}{['PREPARED', 'FILED'].includes(x.status) && can(session.data, 'fin.tds_return.export') && <DownloadButton dl={dl} path={`/${kind}-returns/text?quarter=${quarter}`} name={`tds-${x.form}-${quarter}.txt`} label={t('tds.text')} testid="tds-text" />}</div></form>}
          <DownloadError dl={dl} testid="gst-file-error" />
          {kind === 'tds' && x.tcs && <p className="muted small">{t('tds.tcsNow', { n: x.tcs.collections, amount: money(x.tcs.collected) })}</p>}
        </>}
      </div>
    </div>
  );
}
function Calendar() {
  const t = useT('gst'); const q = useQuery({ queryKey: ['gl', 'gr-cal'], queryFn: () => gr.calendar({}), retry: false });
  const g = guardOf(q, t('cal.title'), 'fin.gst_return.view'); if (g) return g; const x = q.data; const TONES = { OVERDUE: 'REJECTED', DUE_SOON: 'RETURNED', UPCOMING: 'IN_REVIEW', DONE: 'APPROVED' };
  return (
    <div data-testid="ret-calendar">
      <KpiRow label={t('cal.title')}><KpiTile label={t('cal.st.OVERDUE')} value={String(x.counts.overdue)} valueTestid="cal-overdue" /><KpiTile label={t('cal.st.DUE_SOON')} value={String(x.counts.dueSoon)} /><KpiTile label={t('cal.st.UPCOMING')} value={String(x.counts.upcoming)} /><KpiTile label={t('cal.st.DONE')} value={String(x.counts.done)} /></KpiRow>
      {x.rows.length === 0 ? <EmptyState compact title={t('cal.none')} message={t('cal.noneBody')} /> : <ul className="lp-list" aria-label={t('cal.title')}>{x.rows.map((r) => <li key={`${r.code}${r.period}`} className="mdm-panel gst-card" data-testid="cal-row" data-status={r.status}><div className="gst-card-head"><strong>{r.obligation}</strong><StatusBadge status={TONES[r.status]} label={r.status === 'DONE' ? t('cal.st.DONE') : r.daysLeft < 0 ? t('cal.late', { n: -r.daysLeft }) : t('cal.left', { n: r.daysLeft })} /></div><span className="muted small">{r.period} · {t('cal.due')} {r.dueDate}{r.form ? ` · ${r.form}` : ''} · {r.legalRef ?? ''}{r.done?.ref ? ` · ${r.done.ref}` : ''}</span></li>)}</ul>}
    </div>
  );
}
export function GstReturnsPage() {
  const t = useT('gst'); usePageTitle(t('ret.title')); const sp = useSearch(); const session = useSession(); const m = useMonth(sp);
  // the TDS tab only with fin.tds_return.view; a link to a tab the role does not see falls back to the first
  const tabs = [['gst', t('ret.tab')], ['tds', t('tds.tab')], ['calendar', t('cal.tab')]].filter(([k]) => k !== 'tds' || can(session.data, 'fin.tds_return.view'));
  const [want, setWant] = useState(sp.get('tab') ?? 'gst'); const tab = tabs.some(([k]) => k === want) ? want : 'gst';
  const setTab = (k) => { setWant(k); keepInAddress({ tab: k === 'gst' ? '' : k, ...(k === 'tds' ? {} : { quarter: '', kind: '' }) }); };
  return (
    <section aria-labelledby="ret-h" data-testid="gst-returns" className="fin-masters">
      <PageHeader id="ret-h" title={t('ret.title')} subtitle={t('ret.intro')} meta={can(session.data, 'fin.gst_recon.view') ? <Link to="/finance/gst-reconciliation">{t('rec.title')}</Link> : null} />
      <Pills tabs={tabs} tab={tab} setTab={setTab} label={t('ret.title')} prefix="ret-tab" />
      <div role="tabpanel" id="ret-tab-panel" aria-labelledby={`ret-tab-${tab}`}>
        {tab === 'gst' && <><MonthField m={m} t={t} testid="ret-period" /><GstReturns period={m.period} /></>}
        {tab === 'tds' && <Tds />}
        {tab === 'calendar' && <Calendar />}
      </div>
    </section>
  );
}
