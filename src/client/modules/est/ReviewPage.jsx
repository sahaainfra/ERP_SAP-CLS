import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { ASSUMPTION_KINDS, REVIEW_CODES, est, fetchFile, inr, rv } from './api.js';
import { EstimatePicker, Tabs, useSearch } from './parts.jsx';
import { checkAssumptions, checkReview } from './checks.js';
import { AsOf, FormSummary, useAct, useAddressTab, whenIST } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Estimate Review (part 09.03, FR-01 to FR-04, FR-06): one estimate version as the commercial manager and the director review it. The header shows the selling, the cost, the margin and the bid price; the tabs hold the review
// checklist (ticking every item approves the review step of the approval, or a return says what to correct), the bid price summary, the sensitivity of the bid price to +/- x % on the key resources, the unbalanced items,
// the register of assumptions, inclusions, exclusions and qualifications, and the approvals. Costs and margins are shown only to those allowed to see them.
// P301: the tab in the address (a reload, a shared link and Back open the same tab); read in India time with Refresh; what the server refuses (a note or return without words, an assumption shorter than
// 3 characters) said in a summary linked to the field before anything is sent, the values kept; approving and returning asked first with the estimate named; one action at a time; the assumptions sent with
// the version read (a change by someone else is said, not overwritten); the reviews in India time; the tables labelled scroll regions with captions; the estimate and the list linked by right; 44 px targets.
// Every figure is the server's.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', SUPERSEDED: 'CANCELLED' };
export default function ReviewPage() {
  const t = useT('est');
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const sp = useSearch(); const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['est', 'review', id], queryFn: () => rv.panel(id), enabled: Boolean(id), retry: false });
  const lq = useQuery({ queryKey: ['est', 'all'], queryFn: () => est.list({ pageSize: 100 }), enabled: !id, retry: false });
  const x = q.data;
  usePageTitle(x ? `${t('rev.title')} ${x.estimate.ref}` : t('rev.title'));
  const [tab0, setTab] = useAddressTab('checklist');
  const act = useAct('est');
  if (!id) {
    const rows = lq.data?.data ?? [];
    return (
      <section aria-labelledby="rev-h" data-testid="review-none" className="hr-cls bd-pages">
        <PageHeader id="rev-h" title={t('rev.title')} subtitle={t('rev.choose')} />
        {lq.isPending ? <Skeleton label={t('rev.title')} rows={2} /> : lq.isError ? <ErrorState error={lq.error} onRetry={lq.refetch} />
          : rows.length === 0 ? <p className="muted" role="status" data-testid="rev-no-estimates">{t('rev.noEstimates')}</p>
            : <div className="mdm-panel mdm-fields"><EstimatePicker id="rev-pick" value={null} onChange={(v) => v && navigateTo(`/est/review?id=${v}`)} rows={rows} label={t('imp.estimate')} /></div>}
        {perms.includes('est.estimate.view') && <p className="small hr-links"><Link to="/est/estimates">{t('list.title')}</Link></p>}
      </section>
    );
  }
  if (q.error?.status === 403) return <NoPermission what={t('rev.title')} permission="est.review.view" />;
  if (q.isPending) return <Skeleton label={t('rev.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const e = x.estimate; const s = x.summary; const c = e.costsVisible;
  const tabs = ['checklist', 'summary', ...(c ? ['sensitivity', 'unbalanced'] : []), 'assumptions', 'reviews'];
  const tab = tabs.includes(tab0) ? tab0 : 'checklist';
  const { busy, error, note } = act;
  return (
    <section aria-labelledby="rev-h" data-testid="review" data-status={e.status} className="hr-cls bd-pages">
      <header>
        <PageHeader id="rev-h" title={<>{t('rev.title')} {e.ref} <StatusBadge status={TONE[e.status]} label={e.statusLabel} /></>} subtitle={<>{perms.includes('est.estimate.view') ? <Link to={`/est/estimate?id=${e.id}`}>{e.title}</Link> : e.title} · {e.tender ? e.tender.docNo : e.project?.name} · {t('obj.basis', { date: e.basisDate })} · {t('rev.items', { n: e.items })}</>} />
        <AsOf query={q} t={t} testid="rev-asof" />
        <dl className="op-figures" data-testid="rev-figures">
          <div><dt>{t('fig.selling')}</dt><dd>{inr(s.selling)}</dd></div>
          {c && <div><dt>{t('fig.cost')}</dt><dd>{inr(s.totalCost)}</dd></div>}
          {c && <div><dt>{t('fig.margin')}</dt><dd data-testid="rev-profit">{inr(s.profit)} ({s.profitPct}%)</dd></div>}
          <div><dt>{t('bid.discount')}</dt><dd>{s.discountPct}% · {inr(s.discount)}</dd></div>
          <div><dt>{t('bid.price')}</dt><dd data-testid="rev-bid">{inr(s.bidPrice)}</dd></div>
        </dl>
        {!c && <p className="small muted" data-testid="rev-masked">{t('rev.masked')}</p>}
        <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD_ID[k] ?? 'rev-comments', fieldLabel(t, k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="rev-error" />
        {note && <p className="mdm-banner" role="status" data-testid="rev-note">{note}</p>}
        {x.can.reviewTask && <p className="mdm-banner" data-testid="rev-task">{t('rev.yourTask', { step: x.can.reviewStep ?? '' })}</p>}
        <div className="actions-row no-print">
          <button type="button" className="btn" onClick={() => navigateTo(`/est/bid-price?id=${e.id}`)} data-testid="rev-bid-link">{t('bid.title')}</button>
          {x.can.exportBoq && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => act.run('print', () => fetchFile(`/est/estimates/${e.id}/priced-boq?format=html`, { open: true }))} data-testid="rev-print">{busy === 'print' ? t('cls.working') : t('bid.boqPrint')}</button>}
        </div>
      </header>
      <Tabs tabs={tabs} active={tab} onChange={setTab} label={t('rev.title')} />
      {tab === 'checklist' && <Checklist x={x} act={act} />}
      {tab === 'summary' && <SummaryTable s={s} />}
      {tab === 'sensitivity' && <Sensitivity id={e.id} />}
      {tab === 'unbalanced' && <Unbalanced u={x.unbalanced} />}
      {tab === 'assumptions' && <Assumptions x={x} act={act} />}
      {tab === 'reviews' && (
        <div data-testid="rev-history">
          {x.reviews.length === 0 ? <p className="muted" role="status">{t('rev.none')}</p> : <ul className="mdm-list">{x.reviews.map((r) => <li key={r.id}><strong>{t(`verdict.${r.verdict}`)}</strong> · {r.reviewer} · <span className="muted small" data-testid="rev-at">{whenIST(r.at)}</span> · {t('rev.ticked', { n: r.checked.length, of: REVIEW_CODES.length })}{r.comments ? <><br />{r.comments}</> : null}</li>)}</ul>}
          {perms.includes('est.estimate.view') && <p className="small hr-links"><Link to={`/est/estimate?id=${e.id}`}>{t('rev.approvals')}</Link></p>}
        </div>)}
      <p className="small hr-links" data-testid="rev-links">{perms.includes('est.estimate.view') && <><Link to="/est/estimates">{t('list.title')}</Link> · <Link to={`/est/estimate?id=${e.id}`}>{e.ref}</Link> · </>}<Link to={`/est/bid-price?id=${e.id}`}>{t('bid.title')}</Link></p>
    </section>
  );
}
const FIELD_ID = { comments: 'rev-comments', checked: 'rev-item-first', discountPct: 'bid-pct', discountReason: 'bid-reason' };
function fieldLabel(t, k) {
  const m = /^lines\.(\d+)\.text$/.exec(k);
  if (m) return t('asm.line', { n: Number(m[1]) + 1 });
  return { comments: t('rev.comments'), checked: t('tab.checklist'), discountPct: t('bid.discountPct'), discountReason: t('bid.reason') }[k] ?? k;
}

function Checklist({ x, act }) {
  const t = useT('est'); const ref = x.estimate.ref;
  const [checked, setChecked] = useState([]); const [comments, setComments] = useState(''); const [mine, setMine] = useState(null);
  const said = mine ?? act.error;
  const send = async (verdict) => {
    const f = checkReview({ verdict, comments, checked, items: x.checklist.length });
    if (Object.keys(f).length) { setMine({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) }); return; }
    setMine(null);
    if (verdict !== 'NOTE' && !act.ask(t(verdict === 'APPROVE' ? 'rev.approveAsk' : 'rev.returnAsk', { ref }))) return;
    const r = await act.run(verdict, () => rv.review(x.estimate.id, { checked, comments: comments.trim() || null, verdict }), t(`rev.done.${verdict}`));
    if (r) { setChecked([]); setComments(''); }
  };
  const w = (k, label) => (act.busy === k ? t('cls.working') : label);
  return (
    <form className="mdm-panel" noValidate onSubmit={(e) => { e.preventDefault(); send('APPROVE'); }} aria-label={t('tab.checklist')} data-testid="rev-checklist">
      <h2>{t('tab.checklist')}</h2>
      <FormSummary title={mine?.form ?? ''} items={Object.entries(mine?.fields ?? {}).map(([k, m]) => [FIELD_ID[k], fieldLabel(t, k), m])} testid="rev-check-error" />
      <fieldset disabled={!x.can.review} className="mdm-fields">
        <legend className="sr-only">{t('tab.checklist')}</legend>
        {x.checklist.map((c, i) => <label key={c.code} className="check hr-wide"><input id={i === 0 ? 'rev-item-first' : undefined} type="checkbox" checked={checked.includes(c.code)} onChange={(e) => setChecked(e.target.checked ? [...checked, c.code] : checked.filter((k) => k !== c.code))} data-testid={`rev-item-${c.code}`} /> {t(`chk.${c.code}`)}</label>)}
        <p className="small muted hr-wide" role="status" data-testid="rev-ticked">{t('rev.tickedNow', { n: checked.length, of: x.checklist.length })}</p>
        <div className="hr-wide"><Field label={t('rev.comments')} name="comments" error={said} hint={t('rev.commentsHint')}><textarea id="rev-comments" rows={3} maxLength={2000} value={comments} onChange={(e) => setComments(e.target.value)} data-testid="rev-comments" /></Field></div>
        <div className="actions">
          <button type="button" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === 'NOTE'} onClick={() => send('NOTE')} data-testid="rev-note-btn">{w('NOTE', t('rev.saveNote'))}</button>
          {x.can.reviewTask && <button type="button" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === 'RETURN'} onClick={() => send('RETURN')} data-testid="rev-return">{w('RETURN', t('rev.return'))}</button>}
          {x.can.reviewTask && <button type="submit" className="btn btn-primary" disabled={Boolean(act.busy) || checked.length !== x.checklist.length} aria-busy={act.busy === 'APPROVE'} data-testid="rev-approve">{w('APPROVE', t('rev.approve'))}</button>}
        </div>
      </fieldset>
      {!x.can.review && <p className="small muted" data-testid="rev-not-reviewer">{t('rev.notReviewer')}</p>}
    </form>
  );
}

export function SummaryTable({ s }) {
  const t = useT('est');
  return (
    <div className="table-wrap" role="region" aria-label={t('tab.summary')} tabIndex={0} data-testid="bid-summary">
      <table className="data-table">
        <caption className="sr-only">{t('tab.summary')}</caption>
        <tbody>
          {(s.parts ?? []).map((p) => <tr key={p.key}><th scope="row">{t(`part.${p.key}`)}</th><td className="num" data-testid={`part-${p.key}`}>{inr(p.amount)}</td></tr>)}
          <tr><th scope="row">{t('bid.selling')}</th><td className="num">{inr(s.selling)}</td></tr>
          <tr><th scope="row">{t('bid.discountLine', { pct: s.discountPct })}</th><td className="num" data-testid="sum-discount">− {inr(s.discount)}</td></tr>
          <tr><th scope="row">{t('bid.net')}</th><td className="num">{inr(s.net)}</td></tr>
          <tr><th scope="row">{t('fig.gst', { pct: s.gstPct })}</th><td className="num">{inr(s.gst)}</td></tr>
          <tr><th scope="row"><strong>{t('bid.price')}</strong></th><td className="num" data-testid="sum-bid"><strong>{inr(s.bidPrice)}</strong></td></tr>
        </tbody>
      </table>
      <p className="small" data-testid="sum-words">{s.bidPriceInWords}</p>
      {s.check && <p className="small muted" data-testid="sum-check">{s.check.equals ? t('bid.checkOk') : t('bid.checkBad')}</p>}
    </div>
  );
}

function Sensitivity({ id }) {
  const t = useT('est');
  const [pct, setPct] = useState(10);
  const q = useQuery({ queryKey: ['est', 'sensitivity', id, pct], queryFn: () => rv.sensitivity(id, pct), enabled: pct !== 0, retry: false });
  const d = q.data;
  const chart = d && d.rows.length > 0 && { categories: d.rows.map((r) => r.label.slice(0, 24)), series: [{ name: t('sens.bidDelta'), values: d.rows.map((r) => Number(r.bidDelta)) }] };
  return (
    <div data-testid="rev-sensitivity">
      <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label={t('tab.sensitivity')}><label htmlFor="sens-pct">{t('sens.change')} <select id="sens-pct" value={pct} onChange={(e) => setPct(Number(e.target.value))} data-testid="sens-pct">{[-20, -10, -5, 5, 10, 20].map((p) => <option key={p} value={p}>{p > 0 ? `+${p}` : p}%</option>)}</select></label></form>
      {q.isPending ? <Skeleton label={t('tab.sensitivity')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (<>
        <p className="small">{t('sens.base', { bid: inr(d.base.bidPrice), profit: inr(d.base.profit) })}</p>
        {d.rows.length === 0 ? <p className="muted" role="status" data-testid="sens-none">{t('sens.none')}</p> : (<>
          {chart && <Chart type="bar" data={chart} title={t('sens.chart', { pct: d.pct })} exportName="bid-sensitivity" />}
          <div className="table-wrap" role="region" aria-label={t('tab.sensitivity')} tabIndex={0}><table className="data-table" data-testid="sens-table"><caption className="sr-only">{t('sens.chart', { pct: d.pct })}</caption><thead><tr><th scope="col">{t('sens.resource')}</th><th scope="col" className="num">{t('sens.baseAmount')}</th><th scope="col" className="num">{t('sens.costDelta')}</th><th scope="col" className="num">{t('bid.price')}</th><th scope="col" className="num">{t('sens.bidDelta')}</th><th scope="col" className="num">{t('sens.marginSame')}</th></tr></thead>
            <tbody>{d.rows.map((r) => <tr key={r.key} data-testid={`sens-${r.key}`}><th scope="row" data-label={t('sens.resource')}>{r.label}{r.kind === 'type' ? <span className="muted small"> · {t('sens.allOfKind')}</span> : null}</th><td className="num" data-label={t('sens.baseAmount')}>{inr(r.baseAmount)}</td><td className="num" data-label={t('sens.costDelta')}>{inr(r.costDelta)}</td><td className="num" data-label={t('bid.price')}>{inr(r.bidPrice)}</td><td className="num" data-label={t('sens.bidDelta')} data-testid={`sens-delta-${r.key}`}>{inr(r.bidDelta)} ({r.bidDeltaPct}%)</td><td className="num" data-label={t('sens.marginSame')}>{inr(r.marginAtSamePrice)}</td></tr>)}</tbody></table></div>
        </>)}
      </>)}
    </div>
  );
}

function Unbalanced({ u }) {
  const t = useT('est');
  return (
    <div data-testid="rev-unbalanced">
      <p className="small">{t('unb.help', { avg: u.averageMarkupPct, band: u.bandPoints, client: u.clientBandPct })}</p>
      <p data-testid="unb-count" role="status"><strong>{t('unb.flagged', { n: u.flagged })}</strong></p>
      <div className="table-wrap" role="region" aria-label={t('tab.unbalanced')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('unb.flagged', { n: u.flagged })}</caption><thead><tr><th scope="col">{t('items.no')}</th><th scope="col">{t('items.description')}</th><th scope="col" className="num">{t('items.costRate')}</th><th scope="col" className="num">{t('items.rate')}</th><th scope="col" className="num">{t('unb.markup')}</th><th scope="col" className="num">{t('unb.vsClient')}</th><th scope="col">{t('unb.flags')}</th></tr></thead>
        <tbody>{u.rows.map((r) => <tr key={r.itemId} className={r.flags.length ? 'row-highlight' : ''} data-testid={`unb-${r.itemNo}`}><th scope="row" data-label={t('items.no')}>{r.itemNo}</th><td data-label={t('items.description')}>{r.description}</td><td className="num" data-label={t('items.costRate')}>{inr(r.costRate)}</td><td className="num" data-label={t('items.rate')}>{inr(r.sellingRate)}</td><td className="num" data-label={t('unb.markup')}>{r.markupPct}%</td><td className="num" data-label={t('unb.vsClient')}>{r.vsClientPct == null ? '—' : `${r.vsClientPct}%`}</td><td data-label={t('unb.flags')}>{r.flags.map((f) => t(`flag.${f}`)).join(', ') || '—'}</td></tr>)}</tbody></table></div>
    </div>
  );
}

function Assumptions({ x, act }) {
  const t = useT('est'); const edit = x.can.editAssumptions;
  const [rows, setRows] = useState(x.assumptions.map((a) => ({ kind: a.kind, text: a.text })));
  const [mine, setMine] = useState(null);
  useEffect(() => { setRows(x.assumptions.map((a) => ({ kind: a.kind, text: a.text }))); }, [x.estimate.rowVersion, x.assumptions.length]);
  const set = (i, patch) => setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const said = mine ?? (act.error?.fields && Object.keys(act.error.fields).some((k) => k.startsWith('lines')) ? act.error : null);
  const save = async (e) => {
    e.preventDefault();
    const f = checkAssumptions(rows);
    if (Object.keys(f).length) { setMine({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) }); return; }
    setMine(null);
    await act.run('assumptions', () => rv.assumptions(x.estimate.id, { lines: rows.map((r) => ({ kind: r.kind, text: r.text.trim() })), version: x.estimate.rowVersion }), t('asm.saved'));
  };
  return (
    <form className="mdm-panel" noValidate onSubmit={save} aria-label={t('tab.assumptions')} data-testid="rev-assumptions">
      <h2>{t('tab.assumptions')}</h2>
      <FormSummary title={said?.form ?? ''} items={Object.entries(said?.fields ?? {}).map(([k, m]) => { const n = /^lines\.(\d+)/.exec(k)?.[1]; return [`asm-text-${n ?? 0}`, fieldLabel(t, k), m]; })} testid="asm-error" />
      {rows.length === 0 && <p className="muted" role="status" data-testid="asm-none">{t('asm.none')}</p>}
      {ASSUMPTION_KINDS.map((k) => rows.some((r) => r.kind === k) && !edit ? <div key={k}><h3>{t(`asm.${k}`)}</h3><ul className="mdm-list">{rows.filter((r) => r.kind === k).map((r, i) => <li key={i}>{r.text}</li>)}</ul></div> : null)}
      {edit && rows.map((r, i) => (
        <div key={i} className="mdm-fields" data-testid={`asm-${i}`}>
          <Field label={t('asm.kind')} name={`k${i}`}><select value={r.kind} onChange={(e) => set(i, { kind: e.target.value })} data-testid={`asm-kind-${i}`}>{ASSUMPTION_KINDS.map((k) => <option key={k} value={k}>{t(`asm.${k}`)}</option>)}</select></Field>
          <Field label={t('asm.text')} name={`lines.${i}.text`} error={said}><input id={`asm-text-${i}`} maxLength={1000} value={r.text} onChange={(e) => set(i, { text: e.target.value })} data-testid={`asm-text-${i}`} /></Field>
          <button type="button" className="btn" onClick={() => setRows(rows.filter((_, k) => k !== i))} aria-label={t('asm.removeLine', { n: i + 1 })} data-testid={`asm-remove-${i}`}>✕</button>
        </div>))}
      {edit && <div className="actions"><button type="button" className="btn" onClick={() => setRows([...rows, { kind: 'ASSUMPTION', text: '' }])} data-testid="asm-add">{t('asm.add')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'assumptions'} data-testid="asm-save">{act.busy === 'assumptions' ? t('cls.working') : t('act.save')}</button></div>}
      {!edit && <p className="small muted" data-testid="asm-locked">{t('asm.locked')}</p>}
    </form>
  );
}
