import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { Card, CardGrid } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { useSession } from '../core/api/index.js';
import { Field, Link, Pager, can, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from './api.js';
import { FormErrors, Scroll, check, summary, useAct } from './biParts.jsx';

// Part 27.09: the Leakage & Controls Tower (overview page, UI v3 §3.4) with the findings worklist and the detection rules (configuration).
// Every figure comes from GET /bi/leakage, /bi/findings and /bi/detection-rules. Findings are advisory: a closure always records an outcome,
// and a false positive goes to the internal auditor through the approval inbox.

const read = async (path) => (await api.get(path)).data;
const write = async (path, body) => (await api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } })).data ?? true;
const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)); const s = p.toString(); return s ? `?${s}` : ''; };
const go = (patch, reset = false) => {
  const p = new URLSearchParams(reset ? '' : window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/bi/leakage${p.toString() ? `?${p}` : ''}`);
};
const SEV = { CRITICAL: 'REJECTED', WARNING: 'AT_RISK', INFO: 'DRAFT' };
const ST = { OPEN: 'SUBMITTED', IN_REVIEW: 'IN_REVIEW', PENDING_FP: 'AT_RISK', CLOSED: 'APPROVED' };

function useInr() { const { money } = useFormat(); return (v) => (v == null ? '—' : money(String(v))); }

function Tower({ search }) {
  const t = useT('lk');
  const inr = useInr();
  const { number, dateTime } = useFormat();
  const projectId = search.get('projectId') ?? '';
  const q = useQuery({ queryKey: ['bi', 'leakage', projectId], queryFn: () => read(`/bi/leakage${qs({ projectId })}`), retry: false, placeholderData: (p) => p });
  if (q.isPending) return <Skeleton label={t('tab.tower')} rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const T = d.tiles;
  const n = (v) => number(String(v), { decimals: 0 });
  const fl = (extra) => `/bi/leakage?tab=findings${projectId ? `&projectId=${projectId}` : ''}${extra}`;
  const byRule = { categories: d.byRule.map((r) => r.rule), series: [{ name: t('c.value'), values: d.byRule.map((r) => r.valueAtRisk), drill: d.byRule.map((r) => r.drill) }], unit: '₹' };
  const trend = { categories: d.trend.categories, series: [{ name: t('c.findings'), values: d.trend.findings }, { name: t('c.exceptions'), values: d.trend.exceptions }] };
  const project = d.projects.find((p) => String(p.id) === projectId);
  // no finding at all in this scope (open or closed): the figures are not measured zeros
  const none = !T.open && !T.closed && !T.pendingFalsePositive;
  const ruleCount = d.byRule.reduce((a, r) => a + r.count, 0);
  return <>
    <div className="actions-row" data-testid="lk-filters">
      <Field name="lk-project" label={t('f.project')}><select id="lk-project" value={projectId} onChange={(e) => go({ projectId: e.target.value })} data-testid="lk-f-project"><option value="">{t('f.all')}</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}{projectId && !project && <option value={projectId}>{t('f.otherProject')}</option>}</select></Field>
      {projectId && <button type="button" className="btn" onClick={() => go({ projectId: '' })} data-testid="lk-clear">{t('f.clear')}</button>}
    </div>
    <p className="muted" data-testid="lk-scope">{t('scope', { n: n(T.open), project: project ? `${project.code} ${project.name}` : projectId ? t('f.otherProject') : t('scopeAll'), at: dateTime(d.asOf) })}</p>
    {none && <p className="fin-note" role="note" data-testid="lk-nodata">{t('noData')}</p>}
    <KpiRow testid="lk-tiles" label={t('tab.tower')}>
      <KpiTile testid="lk-tile-risk" valueTestid="lk-risk" label={t('t.risk')} kind="money" amount={T.valueAtRisk} value={none ? '—' : inr(T.valueAtRisk)} tone={T.valueAtRisk ? 'warning' : 'success'} to={fl('&status=ACTIVE&sort=value')}>{t('t.openCount', { n: T.open })}</KpiTile>
      <KpiTile testid="lk-tile-overdue" label={t('t.overdue')} kind="risk" value={none ? '—' : n(T.overdue)} tone={T.overdue ? 'error' : 'success'} to={fl('&overdue=1')} />
      <KpiTile testid="lk-tile-loss" label={t('t.loss')} kind="money" amount={T.confirmedLoss} value={none ? '—' : inr(T.confirmedLoss)} tone={T.confirmedLoss ? 'error' : 'neutral'} to={fl('&outcome=CONFIRMED_LOSS&status=CLOSED')} />
      <KpiTile testid="lk-tile-prevented" label={t('t.prevented')} kind="count" value={none ? '—' : n(T.prevented)} to={fl('&outcome=PREVENTED&status=CLOSED')} />
      <KpiTile testid="lk-tile-fp" label={t('t.fpRate')} kind="percent" value={T.falsePositiveRate == null ? '—' : `${number(String(T.falsePositiveRate), { decimals: 1 })}%`} to={fl('&outcome=FALSE_POSITIVE&status=CLOSED')}>{T.closed ? t('t.closed', { n: T.closed }) : t('t.noneClosed')}</KpiTile>
      <KpiTile testid="lk-tile-pending" label={t('t.pendingFp')} kind="count" value={none ? '—' : n(T.pendingFalsePositive)} to={fl('&status=PENDING_FP')} />
    </KpiRow>
    <CardGrid testid="lk-cards">
      <Card title={t('c.pending')} testid="lk-card-pending" viewAll={fl('&mine=1&status=ACTIVE')} viewAllLabel={t('viewAllOf', { what: t('c.pending') })}>
        <ul className="wd-todo">
          <li><Link to={fl('&mine=1&status=ACTIVE')}>{t('c.mine', { n: d.pending.mine })}</Link></li>
          <li><Link to="/workflow/tasks">{t('c.approvals', { n: d.pending.approvals })}</Link></li>
        </ul>
      </Card>
      <Card title={t('c.byRule')} subtitle={t('c.byRuleSub')} testid="lk-card-rules" viewAll={fl('&status=ACTIVE')} viewAllLabel={t('viewAllOf', { what: t('c.byRule') })}>
        {d.byRule.length ? <><Chart type="bar" data={byRule} title={t('c.byRule')} onDrill={(to) => navigateTo(to)} exportName="leakage-by-rule" />
          <p className="muted small" data-testid="lk-rule-total">{t('c.byRuleTotal', { v: inr(d.byRule.reduce((a, r) => a + r.valueAtRisk, 0)), n: n(ruleCount) })}</p></> : <EmptyState compact title={t('empty')} />}
      </Card>
      <Card title={t('c.trend')} subtitle={t('c.trendSub')} testid="lk-card-trend">
        {d.trend.categories.length ? <Chart type="line" data={trend} title={t('c.trend')} exportName="leakage-trend" /> : <EmptyState compact title={t('emptyTrend')} />}
      </Card>
      <Card title={t('c.controls')} subtitle={t('c.controlsSub')} testid="lk-card-controls" viewAll={d.controls?.route} viewAllLabel={t('viewAllOf', { what: t('c.controls') })}>
        {!d.controls ? <EmptyState compact title={t('c.noControls')} /> : !d.controls.total ? <EmptyState compact title={t('c.noPoints')} /> : <>
          <div className="actions-row" data-testid="lk-modes">{['ENFORCE', 'WARN', 'OBSERVE', 'OFF'].map((m) => <StatusBadge key={m} status={m === 'ENFORCE' ? 'APPROVED' : m === 'OBSERVE' ? 'IN_REVIEW' : m === 'WARN' ? 'AT_RISK' : 'DRAFT'} label={`${t(`mode.${m}`)}: ${d.controls.modes[m]}`} size="sm" />)}</div>
          <ul className="wd-topn">{d.controls.list.slice(0, 6).map((c) => <li key={c.code} className="wd-topn-row"><span className="wd-topn-label">{c.code} · {c.description}</span><span className="wd-topn-value">{t(`mode.${c.mode}`)}</span></li>)}</ul>
          {d.controls.total > 6 && <p className="muted small">{t('c.controlsMore', { n: d.controls.total })}</p>}
        </>}
      </Card>
      <Card title={t('c.byProject')} testid="lk-card-projects" viewAll={fl('&status=ACTIVE')} viewAllLabel={t('viewAllOf', { what: t('c.byProject') })}>
        {!d.byProject.length ? <EmptyState compact title={t('empty')} /> : <ul className="wd-topn">{d.byProject.map((p) => <li key={p.projectId ?? 0} className="wd-topn-row" data-testid="lk-project-row"><span className="wd-topn-label"><Link to={p.drill}>{p.project}</Link> · {t('t.openCount', { n: p.count })}</span><span className="wd-topn-value">{inr(p.valueAtRisk)}</span></li>)}</ul>}
      </Card>
      <Card title={t('c.top')} testid="lk-card-top" viewAll={fl('&status=ACTIVE&sort=value')} viewAllLabel={t('viewAllOf', { what: t('c.top') })}>
        {!d.top.length ? <EmptyState compact title={t('empty')} /> : <ul className="wd-topn">{d.top.map((f) => <li key={f.id} className="wd-topn-row"><span className="wd-topn-label"><Link to={`/bi/leakage?tab=findings&id=${f.id}`}>{f.docNo}</Link> {f.title}</span><span className="wd-topn-value">{inr(f.valueAtRisk)}</span></li>)}</ul>}
      </Card>
    </CardGrid>
  </>;
}

const OUTCOME_TONE = { FALSE_POSITIVE: 'DRAFT', PREVENTED: 'APPROVED', CONFIRMED_LOSS: 'REJECTED' };
const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;

function CloseForm({ f, onDone }) {
  const t = useT('lk'); const tf = useT('fin'); const act = useAct();
  const [outcome, setOutcome] = useState(''); const [resolution, setResolution] = useState(''); const [loss, setLoss] = useState('');
  const fp = outcome === 'FALSE_POSITIVE';
  const labels = { outcome: t('d.outcome'), lossAmount: t('d.loss'), resolution: fp ? t('d.fpReason') : t('d.resolution') };
  const submit = async (e) => {
    e.preventDefault();
    const text = resolution.trim();
    const problems = {
      outcome: !outcome && t('v.outcome'),
      lossAmount: outcome === 'CONFIRMED_LOSS' && !AMOUNT.test(loss.trim()) && t('v.loss'),
      resolution: (text.length < (fp ? 10 : 5) || text.length > 1000) && (fp ? t('v.fpReason') : t('v.resolution')),
    };
    if (!check(act.setError, problems, summary(tf))) return;
    const r = await act.go(() => write(`/bi/findings/${f.id}/close`, { outcome, resolution: text, rowVersion: f.rowVersion, ...(outcome === 'CONFIRMED_LOSS' ? { lossAmount: Number(loss) } : {}) }));
    if (r) onDone(fp ? t('d.sentFp', { no: f.docNo }) : t('d.closedAs', { no: f.docNo, outcome: t(`oc.${outcome}`) }));
  };
  return <form id="lk-close-form" className="form-grid" noValidate data-testid="lk-close" aria-label={t('d.closeOf', { no: f.docNo })} onSubmit={submit}>
    <p className="muted small">{t('d.advisory')}</p>
    <FormErrors error={act.error} labels={labels} testid="lk-close-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="lk-reload">{t('reload')}</button> : null} />
    <Field name="outcome" label={t('d.outcome')} error={act.error}><select id="lk-outcome" name="outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)} data-testid="lk-outcome"><option value="">{t('d.choose')}</option>{['CONFIRMED_LOSS', 'PREVENTED', 'FALSE_POSITIVE'].map((o) => <option key={o} value={o}>{t(`oc.${o}`)}</option>)}</select></Field>
    {outcome === 'CONFIRMED_LOSS' && <Field name="lossAmount" label={t('d.loss')} hint={t('d.lossHint')} error={act.error}><input id="lk-loss" name="lossAmount" type="text" inputMode="decimal" autoComplete="off" value={loss} onChange={(e) => setLoss(e.target.value)} data-testid="lk-loss" /></Field>}
    <Field name="resolution" label={fp ? t('d.fpReason') : t('d.resolution')} hint={fp ? t('d.fpHint') : t('d.resolutionHint')} error={act.error}><textarea id="lk-resolution" name="resolution" rows={3} maxLength={1000} value={resolution} onChange={(e) => setResolution(e.target.value)} data-testid="lk-resolution" /></Field>
    <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} data-testid="lk-close-submit">{act.busy ? t('saving') : fp ? t('d.sendFp') : t('d.close')}</button></div>
  </form>;
}

function FindingDetail({ id }) {
  const t = useT('lk');
  const inr = useInr();
  const { dateTime } = useFormat();
  const q = useQuery({ queryKey: ['bi', 'finding', id], queryFn: () => read(`/bi/findings/${id}`), retry: false });
  const review = useAct(); const [done, setDone] = useState(null);
  if (q.isPending) return <Skeleton label={t('d.title')} rows={5} />;
  if (q.error?.status === 404) return <div data-testid="bi-missing"><EmptyState title={t('d.missing')} message={t('d.missingBody')} action={<button type="button" className="btn" onClick={() => go({ id: '' })} data-testid="lk-missing-back">{t('d.back')}</button>} /></div>;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const f = q.data; const ev = f.evidence ?? {};
  const fields = Object.entries(ev).filter(([k, v]) => k !== 'route' && v != null && typeof v !== 'object');
  const start = async () => { setDone(null); if (await review.go(() => write(`/bi/findings/${f.id}/review`, { rowVersion: f.rowVersion }))) setDone(t('d.inReview', { no: f.docNo })); };
  const acts = f.can.start || f.can.close;
  return <Card title={`${f.docNo} · ${f.rule}`} subtitle={f.title} testid="lk-finding"
    menu={<button type="button" className="btn" onClick={() => go({ id: '' })} data-testid="lk-back">{t('d.back')}</button>}>
    <div className="actions-row" data-testid="lk-state"><StatusBadge status={ST[f.status]} label={t(`st.${f.status}`)} /><StatusBadge status={SEV[f.severity]} label={t(`sev.${f.severity}`)} />{f.outcome && <StatusBadge status={OUTCOME_TONE[f.outcome]} label={t(`oc.${f.outcome}`)} />}{f.overdue && <StatusBadge status="REJECTED" label={t('t.overdue')} />}</div>
    <p className="muted" data-testid="lk-state-note">{t(`d.state.${f.status}`)}</p>
    {done && <p role="status" data-testid="lk-acted">{done}</p>}
    <KpiRow>
      <KpiTile label={t('t.valueAtRisk')} kind="money" amount={f.valueAtRisk} value={inr(f.valueAtRisk)} to={ev.route} />
      {f.lossAmount != null && <KpiTile label={t('t.loss')} kind="money" amount={f.lossAmount} value={inr(f.lossAmount)} />}
    </KpiRow>
    <dl className="kv" data-testid="lk-evidence">
      <dt>{t('d.owner')}</dt><dd>{f.owner ?? f.ownerRole ?? '—'} <span className="muted small">({f.ownerBasis})</span></dd>
      <dt>{t('d.project')}</dt><dd>{f.project ?? t('d.company')}</dd>
      <dt>{t('d.detected')}</dt><dd>{dateTime(f.detectedAt)} · {t('d.seen', { n: f.occurrences })}</dd>
      <dt>{t('d.due')}</dt><dd className={f.overdue ? 'why-neg' : ''}>{dateTime(f.dueAt)}{f.escalatedAt ? ` · ${t('d.escalated')}` : ''}</dd>
      {fields.map(([k, v]) => <Fragment key={k}><dt>{t(`ev.${k}`)}</dt><dd>{String(v)}</dd></Fragment>)}
      <dt>{t('d.method')}</dt><dd className="small muted">{f.method}</dd>
      {f.resolution && <><dt>{t('d.resolution')}</dt><dd>{f.resolution}</dd></>}
    </dl>
    <div className="actions-row">
      {ev.route && <Link to={ev.route}>{t('d.record')}</Link>}
      {(ev.orders ?? []).map((o) => <Link key={o.docNo} to={o.route}>{o.docNo}</Link>)}
      {ev.first?.route && <Link to={ev.first.route}>{ev.first.docNo}</Link>}
      {f.approvalTaskId && <Link to={`/workflow/tasks?task=${f.approvalTaskId}`}>{t('d.approvalTask')}</Link>}
      {f.can.start && <button type="button" className="btn" onClick={start} disabled={review.busy} aria-busy={review.busy || undefined} data-testid="lk-review">{review.busy ? t('saving') : t('d.review')}</button>}
    </div>
    <FormErrors error={review.error} testid="lk-review-errors" action={review.error?.status === 409 ? <button type="button" className="btn" onClick={() => review.reload()} data-testid="lk-review-reload">{t('reload')}</button> : null} />
    {!acts && ['OPEN', 'IN_REVIEW'].includes(f.status) && <p className="muted" role="note" data-testid="lk-readonly">{t('d.readonly')}</p>}
    {f.can.close && <CloseForm key={f.id} f={f} onDone={setDone} />}
  </Card>;
}

const FINDING_DEFAULTS = { status: 'ACTIVE', ruleCode: '', projectId: '', outcome: '', mine: '', overdue: '', sort: '' };

function Findings({ search, canExport }) {
  const t = useT('lk');
  const inr = useInr();
  const { date, number } = useFormat();
  const id = search.get('id');
  const filters = Object.fromEntries(Object.entries(FINDING_DEFAULTS).map(([k, v]) => [k, search.get(k) ?? v]));
  const filtered = Object.entries(filters).some(([k, v]) => v !== FINDING_DEFAULTS[k]);
  const page = Number(search.get('page') ?? 1);
  const q = useQuery({ queryKey: ['bi', 'findings', filters, page], queryFn: () => read(`/bi/findings${qs({ ...filters, page, pageSize: 25 })}`), retry: false, placeholderData: (p) => p, enabled: !id });
  const rules = useQuery({ queryKey: ['bi', 'det-rule-names'], queryFn: () => read('/bi/detection-rules').catch(() => ({ rules: [] })), retry: false });
  const [format, setFormat] = useState('xlsx');
  const exp = useAct(); const [exported, setExported] = useState(null);
  if (id) return <FindingDetail key={id} id={id} />;
  const n = (v) => number(String(v), { decimals: 0 });
  const ruleName = (code) => (rules.data?.rules ?? []).find((r) => r.code === code)?.name ?? code;
  const clear = <button type="button" className="btn" onClick={() => go({ tab: 'findings' }, true)} data-testid="lk-f-clear">{t('f.clear')}</button>;
  const scope = [filters.status !== 'ACTIVE' && t(`st.${filters.status}`), filters.ruleCode && ruleName(filters.ruleCode), filters.projectId && t('f.projectN', { id: filters.projectId }), filters.outcome && t(`oc.${filters.outcome}`), filters.mine && t('f.onlyMine'), filters.overdue && t('t.overdue')].filter(Boolean);
  const download = async () => {
    setExported(null);
    if (await exp.go(() => downloadReport(`/api/v1/bi/findings/export${qs({ ...filters, format })}`, `leakage-findings.${format}`).then(() => true))) setExported(t('exported', { n: n(q.data?.total ?? 0), format: format.toUpperCase() }));
  };
  return <>
    <div className="actions-row" data-testid="lk-finding-filters">
      <Field name="lk-status" label={t('f.status')}><select id="lk-status" value={filters.status} onChange={(e) => go({ status: e.target.value, page: '' })} data-testid="lk-f-status">{['ACTIVE', 'OPEN', 'IN_REVIEW', 'PENDING_FP', 'CLOSED'].map((s) => <option key={s} value={s}>{t(`st.${s}`)}</option>)}</select></Field>
      <Field name="lk-rule" label={t('f.rule')}><select id="lk-rule" value={filters.ruleCode} onChange={(e) => go({ ruleCode: e.target.value, page: '' })} data-testid="lk-f-rule"><option value="">{t('f.all')}</option>{(rules.data?.rules ?? []).map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</select></Field>
      <Field name="lk-mine" label={t('f.mine')}><select id="lk-mine" value={filters.mine} onChange={(e) => go({ mine: e.target.value, page: '' })} data-testid="lk-f-mine"><option value="">{t('f.all')}</option><option value="1">{t('f.onlyMine')}</option></select></Field>
      {filtered && clear}
      {canExport && <span className="actions-row"><label className="sr-only" htmlFor="lk-format">{t('format')}</label><select id="lk-format" value={format} onChange={(e) => setFormat(e.target.value)} data-testid="lk-format">{['xlsx', 'csv', 'pdf'].map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select>
        <button type="button" className="btn" onClick={download} disabled={exp.busy || !q.data} aria-busy={exp.busy || undefined} data-testid="lk-export">{exp.busy ? t('exporting') : t('export')}</button></span>}
    </div>
    <FormErrors error={exp.error} testid="lk-export-errors" />
    {exported && <p role="status" data-testid="lk-exported">{exported}</p>}
    {q.isPending ? <Skeleton label={t('tab.findings')} rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : !q.data.rows.length
      ? <EmptyState title={t('emptyFindings')} message={t('emptyFindingsBody')} action={filtered ? clear : null} />
      : <>
        <p className="muted" data-testid="lk-total">{t('f.scope', { n: n(q.data.total), v: inr(q.data.valueAtRisk), filters: scope.length ? scope.join(' · ') : t(`st.${filters.status}`) })}{canExport ? ` ${t('f.scopeExport', { n: n(q.data.total) })}` : ''}</p>
        <Scroll label={t('tab.findings')}><table className="data-table" data-testid="lk-findings">
          <thead><tr><th scope="col">{t('d.no')}</th><th scope="col">{t('d.finding')}</th><th scope="col">{t('d.project')}</th><th scope="col" className="num">{t('t.valueAtRisk')}</th><th scope="col">{t('d.owner')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('d.detected')}</th></tr></thead>
          <tbody>{q.data.rows.map((f) => <tr key={f.id} data-testid="lk-finding-row" data-rule={f.ruleCode} data-status={f.status}>
            <td data-label={t('d.no')}><Link to={`/bi/leakage?tab=findings&id=${f.id}`}>{f.docNo}</Link><br /><span className="muted small">{f.rule}</span></td>
            <td data-label={t('d.finding')}>{f.title}</td>
            <td data-label={t('d.project')}>{f.project ?? t('d.company')}</td>
            <td data-label={t('t.valueAtRisk')} className="num">{inr(f.valueAtRisk)}</td>
            <td data-label={t('d.owner')}>{f.owner ?? f.ownerRole ?? '—'}{f.mine ? ` · ${t('d.you')}` : ''}</td>
            <td data-label={t('f.status')}><StatusBadge status={ST[f.status]} label={t(`st.${f.status}`)} size="sm" />{f.overdue ? <> <StatusBadge status="REJECTED" label={t('t.overdue')} size="sm" /></> : null}{f.outcome ? <><br /><span className="muted small">{t(`oc.${f.outcome}`)}</span></> : null}</td>
            <td data-label={t('d.detected')}>{date(f.detectedAt.slice(0, 10))}</td>
          </tr>)}</tbody>
          {q.data.total > q.data.rows.length && <tfoot><tr><th scope="row" colSpan={3}>{t('f.pageTotal', { n: n(q.data.rows.length) })}</th><td className="num" data-label={t('t.valueAtRisk')}>{inr(q.data.rows.reduce((a, f) => a + f.valueAtRisk, 0))}</td><td colSpan={3} /></tr></tfoot>}
        </table></Scroll>
        <nav aria-label={t('pages')}><Pager meta={{ page: q.data.page, pageSize: q.data.pageSize, total: q.data.total }} page={page} setPage={(x) => go({ page: x })} noun={t('tab.findings')} /></nav>
      </>}
  </>;
}

function RuleForm({ form, setForm, onDone }) {
  const t = useT('lk'); const tf = useT('fin'); const act = useAct();
  const labels = { ...Object.fromEntries(Object.keys(form.thresholds).map((k) => [`thresholds.${k}`, t(`th.${k}`)])), reason: t('r.reason') };
  const submit = async (e) => {
    e.preventDefault();
    const problems = Object.fromEntries(Object.entries(form.thresholds).map(([k, v]) => { const x = Number(v); const b = form.bounds[k]; return [`thresholds.${k}`, (String(v).trim() === '' || Number.isNaN(x) || x < b.min || x > b.max) && t('v.threshold', { min: b.min, max: b.max })]; }));
    problems.reason = (form.reason.trim().length < 5 || form.reason.length > 500) && t('v.reason');
    if (!check(act.setError, problems, summary(tf))) return;
    if (await act.go(() => write(`/bi/detection-rules/${form.code}/changes`, { thresholds: Object.fromEntries(Object.entries(form.thresholds).map(([k, v]) => [k, Number(v)])), severity: form.severity, active: form.active, reason: form.reason.trim() }))) onDone(form.name);
  };
  return <Card title={`${t('r.change')}: ${form.name}`} testid="lk-rule-form">
    <form id="lk-rule-form" className="form-grid" noValidate onSubmit={submit} aria-label={`${t('r.change')}: ${form.name}`}>
      <FormErrors error={act.error} labels={labels} testid="lk-rule-errors" />
      {Object.entries(form.thresholds).map(([k, v]) => <Field key={k} name={`thresholds.${k}`} label={t(`th.${k}`)} hint={t('r.bounds', { min: form.bounds[k].min, max: form.bounds[k].max })} error={act.error}>
        <input id={`thresholds.${k}`} name={`thresholds.${k}`} type="text" inputMode="decimal" autoComplete="off" value={v} onChange={(e) => setForm({ ...form, thresholds: { ...form.thresholds, [k]: e.target.value } })} data-testid={`lk-th-${k}`} /></Field>)}
      <Field name="severity" label={t('r.severity')}><select id="lk-r-severity" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>{['CRITICAL', 'WARNING', 'INFO'].map((s) => <option key={s} value={s}>{t(`sev.${s}`)}</option>)}</select></Field>
      <Field name="active" label={t('r.active')}><select id="lk-r-active" value={form.active ? '1' : '0'} onChange={(e) => setForm({ ...form, active: e.target.value === '1' })}><option value="1">{t('r.yes')}</option><option value="0">{t('r.no')}</option></select></Field>
      <Field name="reason" label={t('r.reason')} hint={t('r.reasonHint')} error={act.error}><textarea id="lk-r-reason" name="reason" rows={3} maxLength={500} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="lk-r-reason" /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} data-testid="lk-r-submit">{act.busy ? t('saving') : t('r.submit')}</button><button type="button" className="btn" onClick={() => setForm(null)}>{t('r.cancel')}</button></div>
    </form>
  </Card>;
}

function Decide({ r, onDone }) {
  const t = useT('lk'); const tf = useT('fin'); const act = useAct(); const [comment, setComment] = useState('');
  const decide = async (action) => {
    if (!check(act.setError, { comment: action !== 'approve' && comment.trim().length < 5 && t('v.comment') }, summary(tf))) return;
    if (await act.go(() => write(`/bi/detection-rules/changes/${r.id}/act`, { action, version: r.version, ...(comment.trim() ? { comment: comment.trim() } : {}) }))) onDone(t(`r.done.${action}`, { title: r.title }));
  };
  const cid = `lk-r-comment-${r.id}`;
  return <form className="drill-meta" noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('r.decideOf', { title: r.title })}>
    <FormErrors error={act.error} labels={{ comment: t('r.comment') }} testid="lk-decide-errors" />
    <Field name="comment" label={t('r.comment')} hint={t('r.commentHint')} error={act.error}><textarea id={cid} name="comment" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} data-testid="lk-r-comment" /></Field>
    <div className="actions-row">{['approve', 'reject', 'return'].map((action) => <button key={action} type="button" className={`btn${action === 'approve' ? ' btn-primary' : ''}`} disabled={act.busy} aria-busy={act.busy || undefined} onClick={() => decide(action)} data-testid={`lk-r-${action}`}>{t(`r.${action}`)}</button>)}</div>
  </form>;
}

function Rules() {
  const t = useT('lk');
  const { dateTime } = useFormat();
  const session = useSession();
  const q = useQuery({ queryKey: ['bi', 'det-rules'], queryFn: () => read('/bi/detection-rules'), retry: false });
  const [form, setForm] = useState(null);
  const [sent, setSent] = useState(null); const [decided, setDecided] = useState(null);
  const run = useAct(); const [queued, setQueued] = useState(false);
  if (q.isPending) return <Skeleton label={t('tab.rules')} rows={6} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const { rules, requests } = q.data; const c = q.data.can;
  const me = session.data?.user;
  const pending = requests.filter((r) => r.status === 'SUBMITTED');
  const mayDecide = (r) => me !== r.requestedBy && (r.chain[r.currentStep - 1] ?? '').split('|').some((role) => can(session.data, 'bi.finding.approve') || session.data?.roles?.includes(role));
  const start = async () => { setQueued(false); if (await run.go(() => write('/bi/detection/runs', {}))) setQueued(true); };
  return <>
    <p className="muted">{t('r.makerChecker')}</p>
    {!c.configure && <p className="muted" role="note" data-testid="lk-rules-readonly">{t('r.readonly')}</p>}
    {c.run && <div className="actions-row"><button type="button" className="btn" onClick={start} disabled={run.busy} aria-busy={run.busy || undefined} data-testid="lk-run">{run.busy ? t('r.running') : t('r.run')}</button>{queued && <span role="status" data-testid="lk-queued">{t('r.queued')}</span>}</div>}
    <FormErrors error={run.error} testid="lk-run-errors" />
    <Scroll label={t('tab.rules')}><table className="data-table" data-testid="lk-rules">
      <thead><tr><th scope="col">{t('r.rule')}</th><th scope="col">{t('r.thresholds')}</th><th scope="col">{t('r.severity')}</th><th scope="col" className="num">{t('r.open')}</th><th scope="col" className="num">{t('r.fp')}</th><th scope="col">{t('r.version')}</th>{c.configure && <th scope="col"><span className="sr-only">{t('r.actions')}</span></th>}</tr></thead>
      <tbody>{rules.map((r) => <tr key={r.code} data-code={r.code} data-testid="lk-rule-row">
        <td data-label={t('r.rule')}><strong>{r.name}</strong>{r.active ? '' : ` · ${t('r.inactive')}`}<br /><span className="muted small">{r.queryRef}</span></td>
        <td data-label={t('r.thresholds')}>{Object.entries(r.thresholds).map(([k, v]) => `${t(`th.${k}`)} ${v}`).join(' · ')}</td>
        <td data-label={t('r.severity')}><StatusBadge status={SEV[r.severity]} label={t(`sev.${r.severity}`)} size="sm" /></td>
        <td data-label={t('r.open')} className="num"><Link to={`/bi/leakage?tab=findings&ruleCode=${r.code}`} aria-label={t('r.openOf', { n: r.open, rule: r.name })}>{r.open}</Link></td>
        <td data-label={t('r.fp')} className="num">{r.falsePositiveRate == null ? '—' : `${r.falsePositiveRate}%`}</td>
        <td data-label={t('r.version')}>{r.version ? `${r.version} · ${r.approvedBy}` : t('r.default')}</td>
        {c.configure && <td data-label={t('r.actions')}><button type="button" className="btn" aria-expanded={form?.code === r.code} aria-controls={form?.code === r.code ? 'lk-rule-form' : undefined} aria-label={t('r.changeOf', { rule: r.name })} onClick={() => { setSent(null); setForm({ code: r.code, name: r.name, thresholds: Object.fromEntries(Object.entries(r.thresholds).map(([k, v]) => [k, String(v)])), bounds: r.bounds, severity: r.severity, active: r.active, reason: '' }); }}>{t('r.change')}</button></td>}
      </tr>)}</tbody>
    </table></Scroll>
    {form && <RuleForm key={form.code} form={form} setForm={setForm} onDone={(name) => { setForm(null); setSent(t('r.submittedOf', { rule: name })); }} />}
    {sent && <p role="status" data-testid="lk-rule-sent">{sent}</p>}
    {c.decide && <Card title={t('r.pending')} testid="lk-rule-requests">
      {decided && <p role="status" data-testid="lk-decided">{decided}</p>}
      {!pending.length ? <p className="muted">{t('r.noPending')}</p> : pending.map((r) => <div key={r.id} className="drill-item" data-testid="lk-rule-request">
        <span className="drill-kind small muted">{r.requestedBy} · {dateTime(r.requestedAt)}</span>
        <span className="drill-name"><strong>{r.title}</strong>: {Object.entries(r.payload.thresholds).map(([k, v]) => `${t(`th.${k}`)} ${r.payload.from.thresholds[k]} → ${v}`).join(' · ')} · {t(`sev.${r.payload.severity}`)}{r.payload.active ? '' : ` · ${t('r.inactive')}`}<br />{r.reason}</span>
        {mayDecide(r) ? <Decide r={r} onDone={setDecided} /> : <span className="muted small" data-testid="lk-r-waiting">{me === r.requestedBy ? t('r.yours') : t('r.notYours')}</span>}
      </div>)}
    </Card>}
  </>;
}

export function LeakageTower() {
  const t = useT('lk');
  const search = useSearch();
  const session = useSession();
  const tower = can(session.data, 'bi.leakage.view');
  const ruleView = can(session.data, 'bi.det_rule.view');
  const requested = search.get('tab');
  const tab = requested === 'findings' || !tower ? (requested === 'rules' && ruleView ? 'rules' : 'findings') : requested === 'rules' && ruleView ? 'rules' : 'tower';
  usePageTitle(t('title'));
  const tabs = [...(tower ? ['tower'] : []), 'findings', ...(ruleView ? ['rules'] : [])];
  return <section aria-labelledby="lk-h" data-testid="bi-leakage" className="fin-page fin-masters bi-lk" data-tab={tab}>
    <PageHeader id="lk-h" title={t('title')} subtitle={t('subtitle')} />
    <div role="tablist" aria-label={t('title')} className="tabs" data-testid="lk-tabs">
      {tabs.map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} aria-controls="lk-panel" data-tab={k} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => go({ tab: k === 'tower' ? '' : k, id: '', page: '' })}>{t(`tab.${k}`)}</button>)}
    </div>
    <div id="lk-panel" role="tabpanel" aria-label={t(`tab.${tab}`)}>
      {tab === 'tower' && <Tower search={search} />}
      {tab === 'findings' && <Findings search={search} canExport={can(session.data, 'bi.finding.export')} />}
      {tab === 'rules' && <Rules />}
    </div>
  </section>;
}
