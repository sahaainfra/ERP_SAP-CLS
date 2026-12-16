import Truncate from '../../platform/design/Truncate.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import Chart from '../../platform/charts/Chart.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { money } from '../fin/api.js';
import { AskPanel, GlError, useGlRunner } from '../fin/JournalsPage.jsx';
import { FormErrors, check } from '../fin/masterParts.jsx';
import { Decide, MONTH, RUPEES, Rows, Tabs, fyNow, istToday, lastMonth, summary, useKept } from '../fin/pageParts.jsx';
import { FileButton, FileError, fold, guardOf, useFile, usePerms } from './payParts.jsx';
import { TONE, runs } from './api.js';

// Part 24.02: the payroll run as a wizard (1 inputs check, 2 compute, 3 review with the checks and holds, 4 approve), the payroll register with the variance
// against last month, and the tax declarations (the employee's own on the phone; payroll verifies).
// P689–P690: the run and the register carry fin-masters (44 px targets). The month, the run and the tab are kept in the address and checked; the steps of the
// list page are an ordered list, not tabs that do nothing, and the steps of a run are keyboard tabs. A hold asks its reason on the page (it was a pop-up); a
// run that does not exist says so with the way back; a role that may not run payroll is told so; a locked month says that a correction is a supplementary
// run. Send waits while a run computes or blocks. The print and the export are offered only with their grants and say on the page when a file fails. The
// run's action bar is not pinned on a phone, where it would sit over the keyboard and the bottom bar.
const amt = (v, t) => (v == null ? t('pr.masked') : money(v));
const STEPS = ['inputs', 'compute', 'review', 'approve'];

function Readiness({ t, period, busy, onCreate }) {
  const q = useQuery({ queryKey: ['gl', 'pay-ready', period], queryFn: () => runs.readiness({ period }), retry: false }); const g = guardOf(q, t('pr.inputs'), 'pay.run.view'); if (g) return g; const x = q.data;
  return (<div data-testid="pr-ready"><KpiRow label={t('pr.inputsOf', { period })}><KpiTile label={t('pr.employees')} value={String(x.employees)} /><KpiTile label={t('pr.attLocked')} value={`${x.attendance.locked} / ${x.employees}`} valueTestid="pr-att-locked" /><KpiTile label={t('pr.arrears')} value={String(x.arrears)} /><KpiTile label={t('pr.inputsPending')} value={String(x.inputs)} /></KpiRow>
    <div className="mdm-panel"><Rows rows={[[t('pr.calendar'), x.calendar ? t('pr.calendarLine', { status: t(`pr.cs.${x.calendar.status}`), att: x.calendar.attendanceCutoff, pay: x.calendar.payDate }) : <span>{t('pr.noCalendar')} <Link to="/payroll/calendar">{t('pr.toCalendar')}</Link></span>], [t('pr.attOpen'), x.attendance.open ? t('pr.attOpenLine', { n: x.attendance.open }) : null], [t('pr.attNone'), x.attendance.none ? String(x.attendance.none) : null], [t('pr.withoutPay'), x.withoutPay ? String(x.withoutPay) : null], [t('pr.advances'), String(x.advances)]]} /></div>
    {x.attendance.open > 0 && <p className="mdm-banner" role="status">{t('pr.lockFirst')}</p>}
    {x.regular ? <div className="actions-row"><Link className="btn btn-primary pay-full" to={`/payroll/runs?id=${x.regular.id}`} data-testid="pr-open">{t('pr.openRun', { doc: x.regular.docNo })}</Link></div>
      : x.canCreate ? <div className="actions-row"><button type="button" className="btn btn-primary pay-full" disabled={busy || !x.calendar || x.calendar.status === 'LOCKED'} aria-busy={busy || undefined} onClick={onCreate} data-testid="pr-create">{busy ? t('pr.computingNow') : t('pr.compute')}</button></div>
        : null}
    {!x.canCreate && <p className="muted small" data-testid="pr-readonly">{t('pr.readOnly')}</p>}
    {x.canCreate && !x.regular && x.calendar?.status === 'LOCKED' && <p className="muted small">{t('pr.periodLocked')}</p>}</div>);
}

function LineCard({ l, t, x, run, busy, asking, setAsking }) {
  const [open, setOpen] = useState(false); const ask = asking === l.id;
  return (<li className="mdm-panel pay-card" data-testid={`pr-line-${l.employeeId}`} data-hold={l.hold ? '1' : '0'}>
    <button type="button" className="pay-open" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="pay-row"><strong><Truncate text={l.employee} /></strong><span className="num">{amt(l.net, t)}</span></span>
      <span className="small">{t('pr.daysLine', { payable: l.payableDays, days: l.daysInMonth, lop: l.lopDays, ot: l.otHours })}{l.hold ? ` · ${t('pr.held')}: ${l.holdReason}` : ''}</span>
      {l.flags.filter((f) => f.severity !== 'INFO').map((f) => <span key={f.code} className={f.severity === 'BLOCK' ? 'small pay-neg' : 'small'}>{f.severity === 'BLOCK' ? t('pr.blocks') : t('pr.warns')} {f.text}</span>)}</button>
    {open && l.components && <div><ul className="lp-list small">{l.components.map((c) => <li key={c.code} className="pay-line"><span>{c.code} · {c.name}</span><span className="num">{c.type === 'DEDUCTION' ? '−' : ''}{money(c.amount)}</span></li>)}</ul>
      <Rows rows={[[t('pr.gross'), money(l.gross)], [t('pr.deductions'), money(l.deductions)], ['TDS', `${money(l.tds)}${l.tdsWorking?.regime ? ` (${l.tdsWorking.regime}, ${t('pr.projected')} ${money(l.tdsWorking.projectedAnnual ?? 0)})` : ''}`], [t('pr.employer'), money(l.employer)], [t('pr.allocation'), l.allocation.map((a) => `${a.siteId ? `site ${a.siteId}` : `project ${a.projectId}`} ${Math.round(a.share * 100)} %`).join(', ') || '—']]} /></div>}
    {ask && <AskPanel title={t('pr.holdOf', { name: l.employee })} question={t('pr.holdQ')} needReason reasonError={t('pr.v.hold')} confirm={t('pr.hold')} busy={busy} testid="pr-hold-ask" onClose={() => setAsking(null)} onConfirm={({ reason }) => run(() => runs.hold(x.id, l.id, { hold: true, reason }), t('pr.heldDone')).then((r) => r && setAsking(null))} />}
    {x.can.hold && !ask && <div className="actions-row"><button type="button" className="btn" disabled={busy} onClick={() => (l.hold ? run(() => runs.hold(x.id, l.id, { hold: false }), t('pr.released')) : setAsking(l.id))} data-testid={`pr-hold-${l.employeeId}`}>{l.hold ? t('pr.release') : t('pr.hold')}</button></div>}
  </li>);
}

function Run({ id }) {
  const t = useT('pr'); const may = usePerms(); const f = useFile(); const q = useQuery({ queryKey: ['gl', 'pay-run', id], queryFn: () => runs.get(id), retry: false, refetchInterval: (qq) => (qq.state.data?.computing ? 2000 : false) }); const { error, note, busy, run } = useGlRunner(); const [step, setStep] = useState(null); const [asking, setAsking] = useState(null); usePageTitle(t('pr.title'));
  const g = guardOf(q, t('pr.title'), 'pay.run.view', { title: t('pr.notFound'), body: t('pr.notFoundBody'), to: '/payroll/runs', back: t('pr.backList') }); if (g) return g; const x = q.data; const c = x.can; const cur = step ?? (x.status === 'SUBMITTED' || x.status === 'APPROVED' ? 'approve' : 'review');
  return (<section aria-labelledby="pr-h" data-testid="pr-run" data-status={x.status} className="fin-page fin-masters pay-page"><PageHeader id="pr-h" title={`${x.docNo} · ${x.period}`} subtitle={`${t(`pr.type.${x.type}`)} · ${t('pr.employeesN', { n: x.employees })}`} meta={<StatusBadge status={TONE[x.status] ?? 'CANCELLED'} label={x.lockedAt ? t('pr.locked') : t(`pr.st.${x.status}`)} />} />
    <p className="actions-row"><Link to="/payroll/runs">{t('pr.back')}</Link><Link to={`/payroll/register?run=${x.id}`}>{t('rg.title')}</Link></p><GlError error={error} />{note && <p className="mdm-banner" role="status" data-testid="pr-note">{note}</p>}
    {x.computing && <p className="mdm-banner" role="status" data-testid="pr-computing">{t('pr.computing', { p: x.job.progress ?? 0, msg: x.job.message ?? '' })}</p>}{x.job?.status === 'FAILED' && <p className="field-error" role="alert">{t('pr.computeFailed', { e: x.job.error ?? '' })}</p>}
    {x.masked && <p className="muted small" data-testid="pr-masked">{t('pr.maskedNote')}</p>}
    {x.lockedAt && <p className="muted small" data-testid="pr-locked">{t('pr.lockedNote', { period: x.period })}</p>}
    <Tabs tabs={STEPS.map((k, i) => [k, `${i + 1}. ${t(`pr.step.${k}`)}`])} tab={cur} setTab={setStep} label={t('pr.steps')} prefix="pr-step" />
    <div id="pr-step-panel" role="tabpanel" aria-labelledby={`pr-step-${cur}`}>
    {cur === 'inputs' && <div className="mdm-panel"><Rows rows={[[t('pr.excluded'), (x.inputs.excluded ?? []).map((e) => `${e.employee} (${t(`pr.why.${e.reason}`)})`).join('; ') || '—'], [t('pr.arrears'), String(x.inputs.arrears ?? 0)], [t('pr.inputsPending'), String(x.inputs.inputs ?? 0)]]} /></div>}
    {cur === 'compute' && <div className="mdm-panel"><p className="small">{x.computedAt ? t('pr.computedAt', { at: String(x.computedAt).slice(0, 16).replace('T', ' ') }) : t('pr.notComputed')}</p>{c.compute && <button type="button" className="btn btn-primary" disabled={busy || x.computing} aria-busy={busy || undefined} onClick={() => run(() => runs.compute(x.id), t('pr.recomputed'))} data-testid="pr-recompute">{busy ? t('pr.computingNow') : t('pr.recompute')}</button>}</div>}
    {cur === 'review' && <><KpiRow label={t('pr.totals')}><KpiTile label={t('pr.net')} value={amt(x.net, t)} amount={x.net ?? 0} kind="money" valueTestid="pr-net" /><KpiTile label={t('pr.gross')} value={amt(x.gross, t)} amount={x.gross ?? 0} kind="money" /><KpiTile label={t('pr.employer')} value={amt(x.employer, t)} amount={x.employer ?? 0} kind="money" /><KpiTile label={t('pr.checks')} value={`${x.flags} · ${t('pr.heldN', { n: x.held })}`} valueTestid="pr-flags" /></KpiRow>
      {x.blocking > 0 && <p className="mdm-banner" role="alert" data-testid="pr-blocking">{t('pr.blockingLine', { n: x.blocking })}</p>}
      {x.lines.length === 0 ? <EmptyState compact title={t('pr.noLines')} message={t('pr.noLinesBody')} /> : <ul className="lp-list" data-testid="pr-lines">{x.lines.map((l) => <LineCard key={l.id} l={l} t={t} x={x} run={run} busy={busy} asking={asking} setAsking={setAsking} />)}</ul>}</>}
    {cur === 'approve' && <><Decide x={x} run={run} busy={busy} t={t} p="pr" testid="pr-decide" />{x.history?.approvals?.length > 0 ? <div className="mdm-panel"><h2>{t('pr.history')}</h2><ul className="lp-list">{x.history.approvals.map((h, i) => <li key={i} className="pay-line">{String(h.at).slice(0, 16).replace('T', ' ')} · {h.event}{h.step_code ? ` (${h.step_code})` : ''} · {h.actor}</li>)}</ul></div> : <p className="muted small">{t('pr.notSent')}</p>}</>}
    </div>
    <div className="actions-row ff-actionbar">
      <span className="num small">{t('pr.net')} {amt(x.net, t)}</span>
      {c.submit && <button type="button" className="btn btn-primary" disabled={busy || x.computing || x.blocking > 0} aria-busy={busy || undefined} onClick={() => run(() => runs.act(x.id, 'submit'), t('pr.sent'))} data-testid="pr-submit">{t('pr.submit')}</button>}
      {!x.masked && may('pay.run.print') && <FileButton f={f} path={`/runs/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('pr.print')} testid="pr-print" />}
    </div><FileError f={f} testid="pr-file-error" /></section>);
}

const monthOk = (v) => MONTH.test(v ?? '') && v <= istToday().slice(0, 7);
export function RunsPage() {
  const t = useT('pr'); usePageTitle(t('pr.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const period = useKept(sp, 'period', lastMonth, monthOk); const { error, note, busy, run } = useGlRunner();
  const lq = useQuery({ queryKey: ['gl', 'pay-runs'], queryFn: () => runs.list({ pageSize: 25 }), retry: false, enabled: !id });
  if (id) return <Run id={id} />;
  return (<section aria-labelledby="prl-h" data-testid="pr-page" className="fin-page fin-masters pay-page"><PageHeader id="prl-h" title={t('pr.title')} subtitle={t('pr.intro')} meta={<Link to="/payroll/register">{t('rg.title')}</Link>} />
    <GlError error={error} />{note && <p className="mdm-banner" role="status">{note}</p>}
    <ol className="pay-steps" aria-label={t('pr.steps')}>{STEPS.map((k, i) => <li key={k} aria-current={i === 0 ? 'step' : undefined}><Truncate text={`${i + 1}. ${t(`pr.step.${k}`)}`} /></li>)}</ol>
    <div className="form-grid"><Field label={t('pr.period')} name="period" error={period.valid ? null : { fields: { period: t('pr.v.period') } }} hint={t('pr.u.period')}><input type="month" name="period" max={istToday().slice(0, 7)} value={period.typed} onChange={(e) => period.setTyped(e.target.value)} data-testid="pr-period" /></Field></div>
    <Readiness t={t} period={period.value} busy={busy} onCreate={() => run(() => runs.create({ period: period.value }), t('pr.created')).then((r) => r && navigateTo(`/payroll/runs?id=${r.id}`))} />
    <h2 className="small pay-section">{t('pr.runs')}</h2>
    {guardOf(lq, t('pr.runs'), 'pay.run.view') ?? (lq.data.length === 0 ? <EmptyState compact title={t('pr.none')} message={t('pr.noneBody')} /> : <ul className="lp-list" data-testid="pr-list">{lq.data.map((r) => <li key={r.id} className="mdm-panel pay-card"><Link to={`/payroll/runs?id=${r.id}`} className="pay-open"><span className="pay-row"><strong>{r.docNo} · {r.period}</strong><span>{amt(r.net, t)}</span></span><span><StatusBadge status={TONE[r.status] ?? 'CANCELLED'} label={r.lockedAt ? t('pr.locked') : t(`pr.st.${r.status}`)} /> {t('pr.employeesN', { n: r.employees })}</span></Link></li>)}</ul>)}
  </section>);
}

export function RegisterPage() {
  const t = useT('pr'); usePageTitle(t('rg.title')); const may = usePerms(); const f = useFile(); const sp = useSearch();
  const runId = useKept(sp, 'run', () => '', (v) => v === '' || /^[1-9]\d*$/.test(v)); const tab = useKept(sp, 'tab', () => 'register', (v) => ['register', 'variance'].includes(v));
  const lq = useQuery({ queryKey: ['gl', 'pay-runs'], queryFn: () => runs.list({ pageSize: 25 }), retry: false }); const rid = runId.value || lq.data?.[0]?.id;
  const q = useQuery({ queryKey: ['gl', 'pay-run', String(rid)], queryFn: () => runs.get(rid), retry: false, enabled: Boolean(rid) }); const vq = useQuery({ queryKey: ['gl', 'pay-var', String(rid)], queryFn: () => runs.variance(rid), retry: false, enabled: Boolean(rid) && tab.value === 'variance' });
  const x = q.data; const codes = x && !x.masked ? [...new Set(x.lines.flatMap((l) => l.components.map((c) => c.code)))] : [];
  const missing = { title: t('pr.notFound'), body: t('pr.notFoundBody'), action: <button type="button" className="btn" onClick={() => runId.setTyped('')}>{t('rg.latest')}</button> };
  const listed = lq.data?.some((r) => String(r.id) === String(rid));
  return (<section aria-labelledby="rg-h" data-testid="rg-page" className="fin-page fin-masters pay-page"><PageHeader id="rg-h" title={t('rg.title')} subtitle={t('rg.intro')} meta={<Link to="/payroll/runs">{t('pr.title')}</Link>} />
    {guardOf(lq, t('rg.title'), 'pay.run.view') ?? (lq.data.length === 0 ? <EmptyState compact title={t('pr.none')} message={t('pr.noneBody')} /> : <>
      <div className="form-grid"><Field label={t('rg.run')} name="run" error={null}><select name="run" value={String(rid ?? '')} onChange={(e) => runId.setTyped(e.target.value === String(lq.data[0].id) ? '' : e.target.value)} data-testid="rg-run">{!listed && rid && <option value={String(rid)}>{`#${rid}`}</option>}{lq.data.map((r) => <option key={r.id} value={String(r.id)}>{r.docNo} · {r.period} · {r.lockedAt ? t('pr.locked') : t(`pr.st.${r.status}`)}</option>)}</select></Field></div>
      {x && <p className="small" role="status" data-testid="rg-scope">{t('rg.scope', { doc: x.docNo, period: x.period, n: x.employees, status: x.lockedAt ? t('pr.locked') : t(`pr.st.${x.status}`) })}</p>}
      {x?.masked && <p className="muted small" data-testid="rg-masked">{t('pr.maskedNote')}</p>}
      <Tabs tabs={[['register', t('rg.register')], ['variance', t('rg.variance')]]} tab={tab.value} setTab={tab.setTyped} label={t('rg.title')} prefix="rg-tab" />
      <div id="rg-tab-panel" role="tabpanel" aria-labelledby={`rg-tab-${tab.value}`}>
      {guardOf(q, t('rg.title'), 'pay.run.view', missing) ?? (tab.value === 'register' ? <>
        {!x.masked && codes.length > 0 && <div className="mdm-panel"><Chart type="bar" data={{ categories: codes, series: [{ name: t('rg.total'), values: codes.map((k) => Math.round(x.lines.reduce((a, l) => a + (l.components.find((c) => c.code === k)?.amount ?? 0), 0))) }], unit: '₹' }} title={t('rg.byComponent')} exportName={`payroll-${x.period}`} tableSwitch /></div>}
        <KpiRow label={t('pr.totals')}><KpiTile label={t('pr.net')} value={amt(x.net, t)} amount={x.net ?? 0} kind="money" valueTestid="rg-net" /><KpiTile label={t('pr.gross')} value={amt(x.gross, t)} amount={x.gross ?? 0} kind="money" /><KpiTile label={t('runPages.tds')} value={amt(x.tds, t)} amount={x.tds ?? 0} kind="money" /><KpiTile label={t('pr.employer')} value={amt(x.employer, t)} amount={x.employer ?? 0} kind="money" /></KpiRow>
        {x.held > 0 && <p className="small" data-testid="rg-held">{t('rg.heldNote', { n: x.held })}</p>}
        {x.lines.length === 0 ? <EmptyState compact title={t('pr.noLines')} message={t('pr.noLinesBody')} /> : <ul className="lp-list" data-testid="rg-lines">{x.lines.map((l) => <li key={l.id} className="mdm-panel pay-card"><div className="pay-row"><strong><Truncate text={l.employee} /></strong><span className="num">{amt(l.net, t)}</span></div><span className="small">{t('pr.gross')} {amt(l.gross, t)} · {t('pr.deductions')} {amt(l.deductions, t)} · {t('pr.daysLine', { payable: l.payableDays, days: l.daysInMonth, lop: l.lopDays, ot: l.otHours })}{l.hold ? ` · ${t('pr.held')}` : ''}</span></li>)}
          <li className="mdm-panel pay-card pay-row pay-total" data-testid="rg-total"><span>{t('rg.total')}</span><span className="num">{amt(x.net, t)}</span></li></ul>}
        {!x.masked && (may('pay.run.export') || may('pay.run.print')) && <div className="actions-row">{may('pay.run.export') && <FileButton f={f} path={`/runs/${x.id}/export`} name={`payroll-${x.period}.csv`} label={t('rg.export')} testid="rg-export" />}{may('pay.run.print') && <FileButton f={f} path={`/runs/${x.id}/print`} name={`payroll-${x.period}.pdf`} label={t('pr.print')} testid="rg-print" />}</div>}<FileError f={f} testid="rg-file-error" /></>
        : guardOf(vq, t('rg.variance'), 'pay.run.view', missing) ?? <div data-testid="rg-variance"><p className="muted small">{vq.data.previous ? t('rg.against', { doc: vq.data.previous.docNo, pct: vq.data.thresholdPct }) : t('rg.noPrevious')} · {t('rg.joinedLeft', { j: vq.data.joined, l: vq.data.left })}</p>
          {vq.data.rows.length === 0 ? <EmptyState compact title={t('pr.noLines')} message={t('pr.noLinesBody')} /> : <ul className="lp-list">{vq.data.rows.map((r) => <li key={r.employeeId} className="mdm-panel pay-card" data-testid={`rg-var-${r.employeeId}`} data-beyond={r.beyond ? '1' : '0'}><div className="pay-row"><strong><Truncate text={r.employee} /></strong><span className={r.beyond ? 'num pay-neg' : 'num'}>{r.isNew ? t('rg.new') : `${r.changePct ?? 0} %`}{r.beyond && <span className="sr-only"> {t('rg.beyond')}</span>}</span></div><span className="small">{amt(r.net, t)}{r.previousNet != null ? ` · ${t('rg.was')} ${amt(r.previousNet, t)}` : ''}</span></li>)}</ul>}</div>)}
      </div></>)}
  </section>);
}

// P699: the declarations are a form. The year is kept in the address and checked (a wrong year is said at its field and the last good one stays); each
// amount is checked before sending and said in a summary and at its field, the server's messages too, and what was typed stays after a refusal. A verified
// declaration says why it cannot be changed instead of greyed buttons; an account not linked to an employee says so. Verifying is offered only to who may
// verify (HR sees the list and is told who verifies); returning asks what to correct on the page (it was a pop-up). The sections are named, not keys.
const SECTIONS = [['sec80C', '80C'], ['sec80CCD1B', '80CCD(1B)'], ['sec80D', '80D'], ['sec24b', '24(b)']];
const DC_TONE = { VERIFIED: 'APPROVED', SUBMITTED: 'IN_REVIEW', RETURNED: 'RETURNED', DRAFT: 'DRAFT' };
const nextFy = () => { const [a] = fyNow().split('-').map(Number); return `${a + 1}-${String((a + 2) % 100).padStart(2, '0')}`; };
const dcFyOk = (v) => { const m = /^(\d{4})-(\d{2})$/.exec(v ?? ''); return Boolean(m) && Number(m[1]) >= 2000 && (Number(m[1]) + 1) % 100 === Number(m[2]) && v <= nextFy(); };
const secLabel = (t, k) => SECTIONS.find(([s]) => s === k)?.[1] ?? t(`dc.sec.${k}`);

function MyDeclaration({ fy, t }) {
  const tf = useT('fin'); const { error, setError, note, busy, run } = useGlRunner();
  const mq = useQuery({ queryKey: ['gl', 'pay-decl-mine', fy], queryFn: () => runs.myDeclaration({ fy }), retry: false });
  const d = mq.data?.declaration; const [f, setF] = useState(null);
  if (mq.error?.status === 403) return null;
  if (mq.error?.status === 422) return <div className="mdm-panel" data-testid="dc-unlinked"><EmptyState compact title={t('dc.unlinked')} message={mq.error.message} /></div>;
  if (mq.isPending) return null; if (mq.isError) return <GlError error={{ form: mq.error.message }} />;
  const form = f ?? { regime: d?.regime ?? 'NEW', ...Object.fromEntries(SECTIONS.map(([k]) => [k, d?.declarations?.[k] != null ? String(d.declarations[k]) : ''])) };
  const set = (k) => (e) => setF({ ...form, [k]: e.target.value }); const locked = d?.status === 'VERIFIED';
  const go = (submit) => {
    if (!check(setError, Object.fromEntries(SECTIONS.map(([k]) => [k, form[k].trim() !== '' && !RUPEES.test(form[k].trim()) && t('dc.v.amount')])), summary(tf))) return;
    const body = { fy, regime: form.regime, declarations: Object.fromEntries(SECTIONS.filter(([k]) => form[k].trim() !== '').map(([k]) => [k, Number(form[k])])), submit };
    run(() => runs.saveDeclaration(body), submit ? t('dc.sent') : t('dc.saved')).then((x) => x && setF(null));
  };
  const shown = fold(error, (k) => k.replace(/^declarations\./, ''));
  return (<form className="mdm-panel" onSubmit={(e) => { e.preventDefault(); go(e.nativeEvent?.submitter?.dataset?.submit === '1'); }} noValidate aria-labelledby="dc-mine-h" data-testid="dc-mine">
    <h2 id="dc-mine-h">{t('dc.mine', { name: mq.data.employee })}</h2>
    {d && <p data-testid="dc-status"><StatusBadge status={DC_TONE[d.status] ?? 'DRAFT'} label={t(`dc.st.${d.status}`)} />{d.note ? ` ${d.note}` : ''}</p>}
    {note && <p className="mdm-banner" role="status" data-testid="dc-note">{note}</p>}
    <FormErrors error={shown} labels={{ ...Object.fromEntries(SECTIONS.map(([k, l]) => [k, l])), regime: t('dc.regime'), fy: t('dc.fy') }} testid="dc-errors" />
    {locked ? <><p className="muted small" data-testid="dc-locked">{t('dc.locked')}</p><Rows rows={[[t('dc.regime'), d.regime === 'OLD' ? t('dc.old') : t('dc.new')], ...Object.entries(d.verified ?? d.declarations).map(([k, v]) => [secLabel(t, k), money(v)])]} /></> : <>
      <Tabs tabs={[['NEW', t('dc.new')], ['OLD', t('dc.old')]]} tab={form.regime} setTab={(k) => setF({ ...form, regime: k })} label={t('dc.regime')} prefix="dc-regime" />
      <div id="dc-regime-panel" role="tabpanel" aria-labelledby={`dc-regime-${form.regime}`}>
        {form.regime === 'NEW' ? <p className="small muted" data-testid="dc-new-note">{t('dc.newNote')}</p>
          : <div className="form-grid">{SECTIONS.map(([k, l]) => <Field key={k} label={`${l} (${t('dc.upTo')} ${money(mq.data.caps[k])})`} name={k} error={shown} hint={t('dc.u.amount')}><input name={k} inputMode="decimal" value={form[k]} onChange={set(k)} data-testid={`dc-${k}`} /></Field>)}</div>}
      </div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn" data-submit="0" disabled={busy} aria-busy={busy || undefined} data-testid="dc-save">{busy ? t('dc.saving') : t('dc.save')}</button><button type="submit" className="btn btn-primary" data-submit="1" disabled={busy} data-testid="dc-submit">{t('dc.submit')}</button></div></>}
  </form>);
}

function ToVerify({ fy, t }) {
  const may = usePerms(); const { error, note, busy, run } = useGlRunner(); const [asking, setAsking] = useState(null); const verifier = may('pay.declaration.verify');
  const aq = useQuery({ queryKey: ['gl', 'pay-decls', fy], queryFn: () => runs.declarations({ fy }), retry: false, enabled: may('pay.declaration.view') });
  if (!may('pay.declaration.view') || aq.error?.status === 403) return null; const g = guardOf(aq, t('dc.all'), 'pay.declaration.view'); if (g) return g;
  return (<div className="mdm-panel" data-testid="dc-all"><h2>{verifier ? t('dc.all') : t('dc.allSee')}</h2>
    <GlError error={asking ? null : error} id="dc-all-error" />{note && <p className="mdm-banner" role="status" data-testid="dc-all-note">{note}</p>}
    {!verifier && <p className="small muted" data-testid="dc-who-verifies">{t('dc.whoVerifies')}</p>}
    {aq.data.length === 0 ? <p className="muted">{t('dc.noneYet')}</p> : <ul className="lp-list">{aq.data.map((x) => <li key={x.id} className="pay-card pay-divided" data-testid={`dc-row-${x.id}`} data-status={x.status}>
      <span className="pay-row"><strong><Truncate text={x.employee} /></strong><StatusBadge status={DC_TONE[x.status] ?? 'DRAFT'} label={`${x.regime === 'OLD' ? t('dc.old') : t('dc.new')} · ${t(`dc.st.${x.status}`)}`} /></span>
      <span className="small">{Object.entries(x.declarations).map(([k, v]) => `${secLabel(t, k)} ${money(v)}`).join(' · ') || t('dc.nothing')}{x.note ? ` · ${x.note}` : ''}</span>
      {verifier && x.status === 'SUBMITTED' && asking !== x.id && <div className="actions-row"><button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => runs.verify(x.id, { action: 'verify' }), t('dc.verified'))} data-testid={`dc-verify-${x.id}`}>{t('dc.verify')}</button><button type="button" className="btn" disabled={busy} onClick={() => setAsking(x.id)} data-testid={`dc-return-${x.id}`}>{t('dc.return')}</button></div>}
      {asking === x.id && <AskPanel title={t('dc.returnOf', { e: x.employee })} question={t('dc.whyReturn')} needReason reasonError={t('dc.v.note')} reasonMax={300} confirm={t('dc.return')} busy={busy} serverError={error} testid="dc-return-ask" onClose={() => setAsking(null)} onConfirm={({ reason }) => run(() => runs.verify(x.id, { action: 'return', note: reason }), t('dc.returned')).then((r) => r && setAsking(null))} />}
    </li>)}</ul>}</div>);
}

export function DeclarationsPage() {
  useT('fin'); // the forms and the return question read the finance texts: loaded with the page
  const t = useT('pr'); usePageTitle(t('dc.title')); const sp = useSearch(); const fy = useKept(sp, 'fy', fyNow, dcFyOk);
  return (<section aria-labelledby="dc-h" data-testid="dc-page" className="fin-page fin-masters pay-page"><PageHeader id="dc-h" title={t('dc.title')} subtitle={t('dc.intro')} />
    <div className="form-grid"><Field label={t('dc.fy')} name="fy" error={fy.valid ? null : { fields: { fy: t('dc.v.fy', { fy: fy.value }) } }} hint={t('dc.u.fy')}><input name="fy" value={fy.typed} maxLength={7} onChange={(e) => fy.setTyped(e.target.value.trim())} inputMode="numeric" data-testid="dc-fy" /></Field></div>
    <p className="small" role="status" data-testid="dc-scope">{t('dc.scope', { fy: fy.value })}</p>
    <MyDeclaration key={fy.value} fy={fy.value} t={t} />
    <ToVerify fy={fy.value} t={t} />
  </section>);
}
