import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { AVL_TONE, RATING_TONE, fmtDate, pct, pv8, today } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, mineOf, useAddressParams } from '../site/records-parts.jsx';
import { checkScoreInput, checkScorePeriod, checkVendorAction } from './proc-checks.js';
import { Act, Related, Said, Why } from './proc-parts.jsx';

// Vendor scorecard (part 15.08, FR-03, FR-04): the score per period with the trend, the six measures and their weights, and the evidence behind each (receipts, CS ranks, RFQ answers, inputs); quality and safety people enter their inputs;
// procurement records reviews, corrective action requests and development notes, and proposes a suspension.
// P435: the list keeps its search, sort and page in the address and comes back to the same rows; the vendor's page says when it was read and the period shown is kept in the address. The tiles (score,
// rating, periods, open actions) are the figures of the table below them: the trend and the table of periods show the same scores, each bar labelled with its value, and a measure with no evidence
// says "not measured" rather than zero. Working out a period, an input, an action and an answer are checked first (a period such as 2026-Q3 or 2026-09, 0 to 100, a title of 3 to 200, a due date for
// a corrective action request, not past) with the problem linked to its field; proposing a suspension and answering an action take their text on the page instead of a browser prompt; closing an
// action is asked first. The score, the rating and the evidence stay the server's.
const METRIC_KEYS = ['onTime', 'quality', 'price', 'response', 'safety', 'invoice'];
const previousQuarter = () => { let y = Number(today().slice(0, 4)); let q = Math.floor((Number(today().slice(5, 7)) - 1) / 3); if (q === 0) { q = 4; y -= 1; } return `${y}-Q${q}`; };

function Evidence({ t, ev }) {
  const rows = [
    ['onTime', `${ev.delivery?.receipts?.length ?? 0} ${t('v.receipts')}: ${(ev.delivery?.receipts ?? []).map((x) => `${x.grn}${x.onTime ? '' : ` (${t('v.late')})`}`).join(', ') || '—'}`],
    ['quality', ev.quality?.receipts?.length ? `${ev.quality.receipts.length} ${t('v.receipts')}: ${ev.quality.receipts.reduce((s, x) => s + x.accepted, 0) / 1000} / ${ev.quality.receipts.reduce((s, x) => s + x.qty, 0) / 1000}` : ev.quality?.input ? `${t('v.input')} ${pct(ev.quality.input.value)} (${ev.quality.input.by})` : '—'],
    ['price', (ev.price?.lines ?? []).length ? (ev.price.lines).map((x) => `${x.rank}/${x.n}`).join(', ') : '—'],
    ['response', ev.response?.invited ? `${ev.response.answered}/${ev.response.invited} ${t('v.answered')}${ev.response.avgHours != null ? `, ${ev.response.avgHours} h` : ''}` : '—'],
    ['safety', ev.safety ? `${pct(ev.safety.value)} (${ev.safety.by}${ev.safety.note ? `: ${ev.safety.note}` : ''})` : '—'], ['invoice', ev.invoice ? `${pct(ev.invoice.value)} (${ev.invoice.by})` : '—'],
  ];
  return <Region label={t('v.evidence')} testid="vs-evidence-region"><table className="data-table" data-testid="vs-evidence"><caption>{t('v.evidence')}</caption><thead><tr><th scope="col">{t('v.measure')}</th><th scope="col">{t('v.evidenceRecords')}</th></tr></thead><tbody>{rows.map(([k, v]) => <tr key={k}><th scope="row">{t(`v.m.${k}`)}</th><td className="pr-text">{v}</td></tr>)}</tbody></table></Region>;
}

/** The score of each period as bars of a fixed height, oldest first, each labelled with its value; the table of periods below holds the same figures. */
function Trend({ t, cards }) {
  const items = [...cards].reverse().filter((c) => c.total != null); if (!items.length) return null; const W = 56; const H = 80;
  return (
    <figure className="vs-trend" data-testid="vs-trend" style={{ margin: 'var(--erp-space-4) 0', maxInlineSize: `${Math.max(12, items.length * 4.5)}rem` }}><figcaption>{t('v.trend')}</figcaption>
      <svg role="img" aria-label={`${t('v.trend')}: ${items.map((c) => `${c.period} ${pct(c.total)}`).join(', ')}`} viewBox={`0 0 ${items.length * W + 8} ${H + 36}`} style={{ inlineSize: '100%', blockSize: 'auto' }}>
        {items.map((c, i) => { const h = Math.max(2, Math.round((c.total / 1_000_000) * H)); const x = 8 + i * W; return <g key={c.id}><rect x={x} y={H - h + 14} width={W - 16} height={h} fill="var(--erp-color-status-info-solid)" /><text x={x + (W - 16) / 2} y={H - h + 10} textAnchor="middle" fontSize="10" fill="currentColor">{pct(c.total)}</text><text x={x + (W - 16) / 2} y={H + 30} textAnchor="middle" fontSize="10" fill="currentColor">{c.period}</text></g>; })}
      </svg></figure>
  );
}

function Partner({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'vendor-card', id], queryFn: () => pv8.partner(id), retry: false });
  const act = useAct('proc'); const [a, setA] = useAddressParams({ card: '' }); const [period, setPeriod] = useState(previousQuarter());
  const [inp, setInp] = useState({ kind: 'SAFETY', value: '', note: '' }); const [na, setNa] = useState({ kind: 'CAR', title: '', owner: '', dueDate: '', detail: '' });
  usePageTitle(t('v.scoreTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('v.scoreTitle')} permission="proc.vendor_score.view" />;
  if (q.isPending) return <Skeleton label={t('v.scoreTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const card = d.scorecards.find((c) => String(c.id) === a.card) ?? d.scorecards[0] ?? null; const can = d.can;
  const openActions = d.actions.filter((x) => !['CLOSED', 'CANCELLED'].includes(x.status)).length;
  const compute = () => { const found = checkScorePeriod(period); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } act.run('compute', () => pv8.compute({ partnerId: d.partner.id, period: period.trim() }), t('v.computed')); };
  const input = async () => {
    const found = checkScoreInput({ ...inp, period }); if (Object.keys(found).length) { act.setError(mineOf(t, Object.fromEntries(Object.entries(found).map(([k, v]) => [k === 'period' ? 'in.period' : `in.${k}`, v])))); return; }
    if (await act.run('input', () => pv8.input({ partnerId: d.partner.id, period: period.trim(), kind: inp.kind, value: Number(inp.value), note: inp.note || null }), t('v.inputSaved'))) setInp({ ...inp, value: '', note: '' });
  };
  const addAction = async () => {
    const found = checkVendorAction(na, { today: today() }); if (Object.keys(found).length) { act.setError(mineOf(t, Object.fromEntries(Object.entries(found).map(([k, v]) => [`act.${k}`, v])))); return; }
    if (await act.run('action', () => pv8.actionCreate({ partnerId: d.partner.id, scorecardId: card?.id, kind: na.kind, title: na.title.trim(), owner: na.owner || null, dueDate: na.dueDate || null, detail: na.detail || null }), t('v.actionSaved'))) setNa({ ...na, title: '', detail: '' });
  };
  const closeAction = (x) => { if (act.ask(t('v.closeActionAsk', { no: x.docNo }))) act.run(`close-${x.id}`, () => pv8.actionAct(x.id, 'close', {}), t('v.closedAction')); };
  // the reason panel: a suspension's reason, or the answer to an action (`respond:<id>`)
  const send = async (k, text) => {
    if (k === 'suspend') { const s = await pv8.suspCreate({ partnerId: d.partner.id, reason: text }); navigateTo(`/proc/avl?suspension=${s.id}`); return s; }
    const aid = Number(String(k).split(':')[1]);
    const x = await pv8.actionAct(aid, 'respond', { response: text }); act.setNote(t('v.responded')); return x ?? true;
  };
  const titles = { suspend: t('v.proposeSuspension'), ...Object.fromEntries(d.actions.map((x) => [`respond:${x.id}`, `${t('v.respond')} · ${x.docNo}`])) };
  const fieldOf = { period: ['vs-period-i', t('v.period')], 'in.period': ['vs-in-period-i', t('v.period')], 'in.value': ['vs-in-value-i', t('v.valuePct')], 'in.note': ['vs-in-note-i', t('x.note')], 'act.title': ['vs-act-title-i', t('v.title')], 'act.owner': ['vs-act-owner-i', t('v.owner')], 'act.dueDate': ['vs-act-due-i', t('v.dueDate')], 'act.detail': ['vs-act-detail-i', t('v.detail')] };
  return (
    <div data-testid="vs-object">
      <PageHeader id="vs-h" title={<>{d.partner.name} <span className="muted">({d.partner.code})</span></>} />
      <Related t={t} links={[{ to: '/proc/vendor-scorecards', text: t('x.back'), testid: 'vs-back' }, { to: '/proc/avl', text: t('v.avlTitle'), testid: 'vs-avl-link' }, { to: '/proc/vendor-ranking', text: t('v.rankTitle'), testid: 'vs-rank-link' }]} />
      <AsOf query={q} t={t} testid="vs-asof" />
      <KpiRow label={t('v.scorecard')} testid="vs-tiles">
        <KpiTile kind="quality" label={card ? `${t('v.total')} · ${card.period}` : t('v.total')} value={card?.total == null ? t('v.notRated') : pct(card.total)} testid="vs-total-tile" valueTestid="vs-total-n" />
        <KpiTile kind="quality" label={t('v.rating')} value={!card || card.rating === 'NA' ? t('v.notRated') : card.rating} testid="vs-rating-tile" valueTestid="vs-rating" />
        <KpiTile kind="count" label={t('v.periods')} value={d.scorecards.length} testid="vs-periods-tile" valueTestid="vs-periods-n" />
        <KpiTile kind="count" tone={openActions ? 'warning' : 'neutral'} label={t('v.openActions')} value={openActions} testid="vs-open-tile" valueTestid="vs-open-n" />
      </KpiRow>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="vs-h" testid="vs" />
      <Region label={t('v.avlTitle')} testid="vs-avl-region"><table className="data-table" data-testid="vs-avl"><caption>{t('v.avlTitle')}</caption><thead><tr><th scope="col">{t('v.category')}</th><th scope="col">{t('v.region')}</th><th scope="col">{t('x.status')}</th><th scope="col">{t('v.validUntil')}</th></tr></thead>
        <tbody>{d.avl.length === 0 ? <tr><td colSpan={4} className="muted" data-testid="vs-avl-none">{t('v.notOnList')}</td></tr> : d.avl.map((e) => <tr key={e.id}><th scope="row">{e.category}</th><td>{e.region}</td><td><StatusBadge status={AVL_TONE[e.expired && e.status !== 'SUSPENDED' ? 'EXPIRED' : e.status]} label={e.expired && e.status !== 'SUSPENDED' ? t('v.expired') : e.statusLabel} /></td><td>{fmtDate(e.validUntil)}</td></tr>)}</tbody></table></Region>
      {d.suspensions.filter((s) => ['DRAFT', 'SUBMITTED', 'RETURNED'].includes(s.status)).map((s) => <p key={s.id} className="mdm-banner" role="status" data-testid="vs-susp">{t('v.suspOpen')} <Link to={`/proc/avl?suspension=${s.id}`}>{s.docNo}</Link></p>)}
      {can.suspend && d.avl.some((e) => e.status !== 'SUSPENDED') && <div className="pr-actions pr-big pr-form no-print"><Act t={t} act={act} k="suspend" label={t('v.proposeSuspension')} onClick={() => act.reason('suspend')} testid="vs-propose" /></div>}
      {can.compute && <section className="mdm-panel no-print pr-form" aria-labelledby="vs-compute-h" data-testid="vs-compute"><h2 id="vs-compute-h">{t('v.compute')}</h2><div className="form-grid"><Field label={t('v.period')} name="period" error={act.error}><input id="vs-period-i" value={period} maxLength={7} onChange={(ev) => setPeriod(ev.target.value)} aria-describedby="vs-period-help" data-testid="vs-period" /></Field></div>
        <p className="muted" id="vs-period-help">{t('v.periodHelp')}</p><div className="pr-actions pr-big"><Act t={t} act={act} k="compute" primary label={t('v.compute')} onClick={compute} testid="vs-compute-go" /></div></section>}
      <Trend t={t} cards={d.scorecards} />
      {card ? <>
        <h2>{t('v.scorecard')} {card.period} <StatusBadge status={RATING_TONE[card.rating]} label={card.rating === 'NA' ? t('v.notRated') : `${t('v.rating')} ${card.rating}`} /></h2>
        <p data-testid="vs-total">{t('v.total')}: <strong>{pct(card.total)}</strong> · {fmtDate(card.periodFrom)} – {fmtDate(card.periodTo)}</p>
        <Region label={t('v.measures')} testid="vs-metrics-region"><table className="data-table" data-testid="vs-metrics"><caption>{t('v.measures')}</caption><thead><tr><th scope="col">{t('v.measure')}</th><th scope="col" className="num">{t('v.weight')}</th><th scope="col" className="num">{t('v.value')}</th></tr></thead>
          <tbody>{METRIC_KEYS.map((k) => <tr key={k} data-testid="vs-metric" data-measured={card.metrics[k] == null ? 'no' : 'yes'}><th scope="row">{t(`v.m.${k}`)}</th><td className="num">{card.weights[k]}</td><td className="num">{card.metrics[k] == null ? <span className="muted">{t('v.notMeasured')}</span> : pct(card.metrics[k])}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row">{t('v.total')}</th><td className="num" data-testid="vs-weights">{METRIC_KEYS.reduce((s, k) => s + Number(card.weights[k] ?? 0), 0)}</td><td className="num" data-testid="vs-total-foot">{pct(card.total)}</td></tr></tfoot></table></Region>
        <p className="muted" data-testid="vs-measured">{t('v.measuredOf', { n: METRIC_KEYS.filter((k) => card.metrics[k] != null).length, of: METRIC_KEYS.length })}</p>
        <details open><summary>{t('v.evidence')}</summary><Evidence t={t} ev={card.evidence} /></details>
        <Region label={t('v.periods')} testid="vs-history-region"><table className="data-table" data-testid="vs-history"><caption>{t('v.periods')}</caption><thead><tr><th scope="col">{t('v.period')}</th><th scope="col" className="num">{t('v.total')}</th><th scope="col">{t('v.rating')}</th><th scope="col"><span className="sr-only">{t('v.open')}</span></th></tr></thead>
          <tbody>{d.scorecards.map((c) => <tr key={c.id} data-testid="vs-period-row" className={c.id === card.id ? 'pr-selected' : undefined} aria-current={c.id === card.id ? 'true' : undefined}><th scope="row">{c.period}</th><td className="num">{pct(c.total)}</td><td>{c.rating === 'NA' ? t('v.notRated') : c.rating}</td><td>{c.id === card.id ? <span className="muted">{t('v.shown')}</span> : <button type="button" className="btn" onClick={() => setA({ card: String(c.id) })} aria-label={`${t('v.open')} ${c.period}`} data-testid="vs-open-period">{t('v.open')}</button>}</td></tr>)}</tbody></table></Region>
      </> : <p className="muted" data-testid="vs-none">{t('v.noScorecards')}</p>}
      {can.input && <section className="mdm-panel no-print pr-form" aria-labelledby="vs-input-h" data-testid="vs-input"><h2 id="vs-input-h">{t('v.enterInput')}</h2><div className="form-grid">
        <Field label={t('v.measure')} name="in.kind" error={act.error}><select id="vs-in-kind-i" value={inp.kind} onChange={(ev) => setInp({ ...inp, kind: ev.target.value })} data-testid="vs-in-kind">{['SAFETY', 'INVOICE_ACCURACY', 'QUALITY'].map((k) => <option key={k} value={k}>{t(`v.k.${k}`)}</option>)}</select></Field>
        <Field label={t('v.period')} name="in.period" error={act.error}><input id="vs-in-period-i" value={period} maxLength={7} onChange={(ev) => setPeriod(ev.target.value)} data-testid="vs-in-period" /></Field>
        <Field label={t('v.valuePct')} name="in.value" error={act.error}><input id="vs-in-value-i" type="number" inputMode="decimal" min="0" max="100" step="0.1" value={inp.value} onChange={(ev) => setInp({ ...inp, value: ev.target.value })} data-testid="vs-in-value" /></Field>
        <Field label={t('x.note')} name="in.note" error={act.error}><input id="vs-in-note-i" value={inp.note} maxLength={500} onChange={(ev) => setInp({ ...inp, note: ev.target.value })} data-testid="vs-in-note" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="input" label={t('x.save')} onClick={input} testid="vs-in-save" /></div></section>}
      <Region label={t('v.actions')} testid="vs-actions-region"><table className="data-table" data-testid="vs-actions"><caption>{t('v.actions')}</caption><thead><tr><th scope="col">{t('v.actionNo')}</th><th scope="col">{t('v.kind')}</th><th scope="col">{t('v.title')}</th><th scope="col">{t('v.dueDate')}</th><th scope="col">{t('x.status')}</th><th scope="col"><span className="sr-only">{t('v.respond')}</span></th></tr></thead>
        <tbody>{d.actions.length === 0 ? <tr><td colSpan={6} className="muted" data-testid="vs-actions-none">{t('v.noActions')}</td></tr> : d.actions.map((x) => <tr key={x.id} data-testid="vs-action" data-status={x.status}><th scope="row">{x.docNo}</th><td>{t(`v.ak.${x.kind}`)}</td><td className="pr-text">{x.title}{x.response ? ` — ${x.response}` : ''}</td><td>{fmtDate(x.dueDate)}{x.overdue && <> <StatusBadge status="REJECTED" label={t('x.overdue')} /></>}</td><td>{t(`v.as.${x.status}`)}</td>
          <td><div className="pr-row-actions">{x.can.respond && <Act t={t} act={act} k={`respond:${x.id}`} label={t('v.respond')} onClick={() => act.reason(`respond:${x.id}`)} testid="vs-act-respond" />}
            {x.can.close && <Act t={t} act={act} k={`close-${x.id}`} label={t('v.closeAction')} onClick={() => closeAction(x)} testid="vs-act-close" />}</div></td></tr>)}</tbody></table></Region>
      <Why t={t} act={act} send={send} testid="vs-reason-panel" titles={titles} />
      {can.act && <section className="mdm-panel no-print pr-form" aria-labelledby="vs-new-action-h" data-testid="vs-new-action"><h2 id="vs-new-action-h">{t('v.newAction')}</h2><div className="form-grid">
        <Field label={t('v.kind')} name="act.kind" error={act.error}><select id="vs-act-kind-i" value={na.kind} onChange={(ev) => setNa({ ...na, kind: ev.target.value })} data-testid="vs-act-kind">{['REVIEW', 'CAR', 'DEVELOPMENT'].map((k) => <option key={k} value={k}>{t(`v.ak.${k}`)}</option>)}</select></Field>
        <Field label={t('v.title')} name="act.title" error={act.error}><input id="vs-act-title-i" value={na.title} maxLength={200} onChange={(ev) => setNa({ ...na, title: ev.target.value })} data-testid="vs-act-title" /></Field>
        <Field label={t('v.owner')} name="act.owner" error={act.error}><input id="vs-act-owner-i" value={na.owner} maxLength={60} onChange={(ev) => setNa({ ...na, owner: ev.target.value })} data-testid="vs-act-owner" /></Field>
        <Field label={t('v.dueDate')} name="act.dueDate" error={act.error}><input id="vs-act-due-i" type="date" min={today()} value={na.dueDate} onChange={(ev) => setNa({ ...na, dueDate: ev.target.value })} data-testid="vs-act-due" /></Field></div>
        <Field label={t('v.detail')} name="act.detail" error={act.error}><textarea id="vs-act-detail-i" className="pr-wide-input" rows={2} value={na.detail} maxLength={2000} onChange={(ev) => setNa({ ...na, detail: ev.target.value })} data-testid="vs-act-detail" /></Field>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="action" label={t('x.save')} onClick={addAction} testid="vs-act-save" /></div></section>}
    </div>
  );
}

export default function VendorScorecardsPage() {
  const t = useT('proc'); usePageTitle(t('v.scoreTitle')); const sp = useSearch(); const partner = Number(sp.get('partner')) || null; const session = useSession();
  if (partner) return <section className="hr-cls bd-pages" aria-labelledby="vs-h" data-testid="proc-vs"><Partner key={partner} t={t} id={partner} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="vss-h" data-testid="proc-vs"><PageHeader id="vss-h" title={t('v.scoreTitle')} subtitle={t('v.scoreIntro')} />
      <Related t={t} links={[{ to: '/proc/vendor-ranking', text: t('v.rankTitle'), testid: 'vss-rank' }, { to: '/proc/avl', text: t('v.avlTitle'), testid: 'vss-avl' }, { to: '/proc/prequalifications', text: t('v.preqTitle'), testid: 'vss-preq' }]} />
      <ListReport listCode="proc.vendor_scorecards" endpoint="/proc/vendor-scorecards" exportEndpoint="/ui/lists/proc.vendor_scorecards/export" title={t('v.scoreTitle')} session={session.data} rowHref={(r) => `/proc/vendor-scorecards?partner=${r.partnerId}`} onOpen={(r) => navigateTo(`/proc/vendor-scorecards?partner=${r.partnerId}`)}
        cardFields={['vendor', 'period', 'total', 'rating']} statusKey="rating" empty={{ title: t('v.scoreEmptyTitle'), text: t('v.scoreEmptyBody') }} address /></section>
  );
}
