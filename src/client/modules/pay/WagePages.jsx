import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import CodeScanner from '../../platform/device/CodeScanner.jsx';
import { FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { money } from '../fin/api.js';
import { AskPanel, GlError, useGlRunner } from '../fin/JournalsPage.jsx';
import { FormErrors, check } from '../fin/masterParts.jsx';
import { Decide, ID, MONTH, RUPEES, Rows, Tabs, dateOk, istToday, lastMonth, summary, useKept } from '../fin/pageParts.jsx';
import { FileButton, FileError, fold, guardOf, useFile, usePerms } from './payParts.jsx';
import { TONE, openSlips, wages } from './api.js';

// Part 24.03: the labour wage run as a wizard (1 period, 2 muster and wages of each worker, 3 review, 4 approval, 5 payment and the worker's acknowledgement on
// the supervisor's phone), the wage register with the muster roll, and the contractor wage verification worklist (verify, return or hold on each card).
// P691–P693: the three pages carry fin-masters (44 px targets) and their forms are forms: each checks what the server checks before sending, says what is
// wrong in a summary and at the field (the server's answers too), keeps what was typed and says it is working. A run or a check that does not exist says so
// with the way back. Deleting a draft and returning a sheet ask on the page (they were browser pop-ups); a failed file is said on the page. The steps of the
// list page are an ordered list, not tabs that did nothing, and the steps of a run are keyboard tabs. The register's dates are kept in the address and
// checked. A role is offered only what its grants allow (new run, payment, print, export, compiling a sheet) and told who does the rest. The run's action
// bar is not pinned on a phone, where it would sit over the keyboard and the bottom bar.
const amt = (v, t) => (v == null ? t('wr.masked') : money(v));
const STEPS = ['period', 'muster', 'review', 'approve', 'pay'];
const NUM = /^-?\d+(\.\d+)?$/;
const blank = (v) => v === '' || v == null;
const mondayOf = (iso) => { const d = new Date(`${iso}T00:00:00Z`); const k = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - k - 7); return d.toISOString().slice(0, 10); };
const Flags = ({ flags, t }) => flags.filter((f) => f.severity !== 'INFO').map((f) => <span key={f.code} className={f.severity === 'BLOCK' ? 'small pay-neg' : 'small'}>{f.severity === 'BLOCK' ? t('wr.blocks') : t('wr.warns')} {f.message}</span>);
const Reload = ({ error, t, onReload }) => (error?.status === 409 && onReload ? <button type="button" className="btn" onClick={onReload} data-testid="wr-reload">{t('wr.reload')}</button> : null);

function NewRun({ t }) {
  const tf = useT('fin'); const q = useQuery({ queryKey: ['gl', 'wr-options'], queryFn: () => wages.options(), retry: false }); const { error, setError, busy, run } = useGlRunner();
  const [f, setF] = useState({ siteId: '', contractorId: '', cycle: 'WEEKLY', periodFrom: mondayOf(istToday()) });
  const g = guardOf(q, t('wr.new'), 'pay.wage_run.view'); if (g) return g; const o = q.data; const sites = o.sites.filter((s) => s.canCreate);
  if (!sites.length) return <p className="muted small" data-testid="wr-readonly">{t('wr.readOnly')}</p>;
  const set = (k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: v, ...(k === 'cycle' ? { periodFrom: v === 'WEEKLY' ? mondayOf(istToday()) : `${lastMonth()}-${v === 'FORTNIGHTLY' ? '16' : '01'}` } : {}) })); };
  const save = (e) => {
    e.preventDefault();
    if (!check(setError, { siteId: !f.siteId && t('wr.v.site'), contractorId: !f.contractorId && t('wr.v.contractor'), periodFrom: (!dateOk(f.periodFrom) && t('wr.v.date')) || (f.periodFrom > istToday() && t('wr.v.future')) }, summary(tf))) return;
    run(() => wages.create({ siteId: Number(f.siteId), contractorId: Number(f.contractorId), cycle: f.cycle, periodFrom: f.periodFrom }), t('wr.created')).then((r) => r && navigateTo(`/payroll/wage-runs?id=${r.id}`));
  };
  return (<form className="mdm-panel" onSubmit={save} noValidate aria-labelledby="wr-new-h" data-testid="wr-new"><h2 id="wr-new-h">{t('wr.new')}</h2>
    <FormErrors error={error} labels={{ siteId: t('wr.site'), contractorId: t('wr.contractor'), cycle: t('wr.cycle'), periodFrom: t('wr.from') }} testid="wr-new-errors" />
    <div className="form-grid">
      <Field label={`${t('wr.site')} *`} name="siteId" error={error}><select name="siteId" value={f.siteId} onChange={set('siteId')} data-testid="wr-site"><option value="">{t('wr.choose')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
      <Field label={`${t('wr.contractor')} *`} name="contractorId" error={error} hint={t('wr.contractorHint')}><select name="contractorId" value={f.contractorId} onChange={set('contractorId')} data-testid="wr-contractor"><option value="">{t('wr.choose')}</option>{o.contractors.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.workers})</option>)}</select></Field>
      <Field label={t('wr.cycle')} name="cycle" error={error}><select name="cycle" value={f.cycle} onChange={set('cycle')} data-testid="wr-cycle">{o.cycles.map((c) => <option key={c} value={c}>{t(`wr.cy.${c}`)}</option>)}</select></Field>
      <Field label={t('wr.from')} name="periodFrom" error={error} hint={t(`wr.fromHint.${f.cycle}`)}><input type="date" name="periodFrom" max={istToday()} value={f.periodFrom} onChange={set('periodFrom')} data-testid="wr-from" /></Field></div>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary pay-full" disabled={busy} aria-busy={busy || undefined} data-testid="wr-create">{busy ? t('wr.computing') : t('wr.compute')}</button></div></form>);
}

function LineEdit({ l, x, t, onClose, onReload, said }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner();
  const [f, setF] = useState({ basis: l.basis, pieceQty: l.pieceQty ?? '', pieceRate: l.pieceRate ?? '', mbId: '', rateOverride: l.rateOverride ?? '', allowances: l.allowances ?? 0, advance: l.advance ?? 0, canteen: l.canteen ?? 0, otherDeductions: l.other ?? 0, days: '', otHours: '', reason: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }); const n = (v) => (blank(v) ? undefined : Number(v)); const adjusting = !blank(f.days) || !blank(f.otHours);
  const rupees = (k) => !blank(f[k]) && !RUPEES.test(String(f[k]).trim()) && t('wr.v.rupees');
  const qty = (k) => !blank(f[k]) && (!NUM.test(String(f[k]).trim()) || Number(f[k]) < -31 || Number(f[k]) > 10000) && t('wr.v.adjust');
  const save = (e) => {
    e.preventDefault();
    const daily = x.rates && f.basis === 'DAILY'; const piece = f.basis === 'PIECE';
    if (!check(setError, {
      rateOverride: daily && (rupees('rateOverride') || (!blank(f.rateOverride) && l.minRate != null && Number(f.rateOverride) < l.minRate && t('wr.v.belowMin', { min: l.minRate }))),
      pieceQty: piece && ((blank(f.pieceQty) && t('wr.v.pieceQty')) || (!/^\d+(\.\d+)?$/.test(String(f.pieceQty).trim()) && t('wr.v.pieceQty'))),
      pieceRate: piece && rupees('pieceRate'), mbId: piece && !blank(f.mbId) && !ID.test(String(f.mbId).trim()) && t('wr.v.mbId'),
      allowances: rupees('allowances'), advance: rupees('advance'), canteen: rupees('canteen'), otherDeductions: rupees('otherDeductions'),
      days: qty('days'), otHours: qty('otHours'), reason: adjusting && !f.reason.trim() && t('wr.v.reason'),
    }, summary(tf))) return;
    const b = { basis: f.basis, allowances: n(f.allowances) ?? 0, advance: n(f.advance) ?? 0, canteen: n(f.canteen) ?? 0, otherDeductions: n(f.otherDeductions) ?? 0, version: l.version };
    if (x.rates) b.rateOverride = blank(f.rateOverride) ? null : Number(f.rateOverride);
    if (piece) { if (!blank(f.mbId)) b.pieceSources = [{ mbId: Number(f.mbId), qty: Number(f.pieceQty) }]; else b.pieceQty = n(f.pieceQty) ?? 0; if (!blank(f.pieceRate)) b.pieceRate = Number(f.pieceRate); }
    if (adjusting) b.adjust = { days: n(f.days), otHours: n(f.otHours), reason: f.reason.trim() };
    run(() => wages.line(x.id, l.id, b)).then((r) => { if (r) { said(t('wr.lineSaved')); onClose(); } });
  };
  const shown = fold(error, (k) => (k.startsWith('adjust.') ? k.slice(7) : k.startsWith('pieceSources') ? 'mbId' : k));
  const labels = { rateOverride: t('wr.rateOverride'), pieceQty: t('wr.pieceQty'), pieceRate: t('wr.pieceRate'), mbId: t('wr.mbId'), allowances: t('wr.allowances'), advance: t('wr.advance'), canteen: t('wr.canteen'), otherDeductions: t('wr.other'), days: t('wr.adjDays'), otHours: t('wr.adjOt'), reason: t('wr.reason') };
  const num = (k, hint) => <Field label={labels[k]} name={k} error={shown} hint={hint}><input name={k} inputMode="decimal" value={f[k]} onChange={set(k)} data-testid={`wr-edit-${k}`} /></Field>;
  return (<form className="mdm-panel" onSubmit={save} noValidate aria-labelledby={`wr-edit-h-${l.id}`} data-testid="wr-edit"><h3 id={`wr-edit-h-${l.id}`} className="small">{t('wr.editOf', { w: l.worker })}</h3>
    <FormErrors error={shown} labels={labels} testid="wr-edit-errors" action={<Reload error={error} t={t} onReload={() => { setError(null); onReload(); }} />} />
    <Tabs tabs={[['DAILY', t('wr.daily')], ['PIECE', t('wr.piece')]]} tab={f.basis} setTab={(k) => setF({ ...f, basis: k })} label={t('wr.basis')} prefix="wr-basis" />
    <div className="form-grid" id="wr-basis-panel" role="tabpanel" aria-labelledby={`wr-basis-${f.basis}`}>{x.rates && f.basis === 'DAILY' && num('rateOverride', t('wr.rateHint', { min: l.minRate ?? '—' }))}
      {f.basis === 'PIECE' && <>{num('pieceQty')}{num('pieceRate')}{num('mbId', t('wr.mbHint'))}</>}
      {num('allowances')}{num('advance')}{num('canteen')}{num('otherDeductions')}
      {num('days', t('wr.adjHint'))}{num('otHours')}
      {adjusting && <Field label={`${t('wr.reason')} *`} name="reason" error={shown}><input name="reason" value={f.reason} maxLength={300} onChange={set('reason')} data-testid="wr-edit-reason" /></Field>}</div>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="wr-edit-save">{busy ? t('wr.saving') : t('wr.saveLine')}</button><button type="button" className="btn" disabled={busy} onClick={onClose} data-testid="wr-edit-close">{t('wr.close')}</button></div></form>);
}

function LineCard({ l, x, t, run, busy, mode, picked, pick, onReload, said }) {
  const [open, setOpen] = useState(false); const [ack, setAck] = useState(false);
  return (<li className="mdm-panel pay-card" data-testid={`wr-line-${l.workerCode}`} data-ack={l.ack}>
    <div className="pay-row">
      {mode === 'pay' && x.can.disburse && !l.paidOn && <label className="pay-pick"><input type="checkbox" aria-label={t('wr.pick', { w: l.worker })} checked={picked} onChange={() => pick(l.id)} data-testid={`wr-pick-${l.workerCode}`} /></label>}
      <button type="button" className="btn-link pay-open pay-grow" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="pay-row"><strong>{l.workerCode} · <Truncate text={l.worker} /></strong><span className="num">{money(l.net)}</span></span>
        <span className="small">{t('wr.daysLine', { days: l.days, ot: l.otHours, trade: l.trade ?? '', basis: t(l.basis === 'PIECE' ? 'wr.piece' : 'wr.daily') })}{l.rate != null && l.basis === 'DAILY' ? ` · ₹${l.rate}/${t('wr.day')}` : ''}</span>
        {l.paidOn && <span className="small">{t('wr.paidLine', { on: l.paidOn, mode: t(`wr.mode.${l.paidMode}`) })}{l.late ? ` · ${t('wr.late')}` : ''} · {t(`wr.ack.${l.ack}`)}</span>}
        <Flags flags={l.flags} t={t} /></button></div>
    {open && <><Rows rows={[[t('wr.rate'), amt(l.rate, t)], [t('wr.minRate'), amt(l.minRate, t)], [t('wr.basic'), amt(l.basic, t)], [t('wr.piece'), l.basis === 'PIECE' ? `${amt(l.piece, t)} (${l.pieceQty} ${l.pieceUom ?? ''})` : null], [t('wr.topup'), l.topup ? amt(l.topup, t) : null], [t('wr.ot'), amt(l.ot, t)], [t('wr.allowances'), amt(l.allowances, t)], [t('wr.gross'), amt(l.gross, t)], [t('wr.pf'), l.pf ? amt(l.pf, t) : null], [t('wr.esi'), l.esi ? amt(l.esi, t) : null], [t('wr.deductions'), amt(l.deductions, t)], [t('wr.net'), money(l.net)], [t('wr.bank'), l.bank ?? t('wr.noBank')]]} />
      {l.dayLog.length > 0 && <ul className="lp-list small">{l.dayLog.map((d) => <li key={d.date} className="pay-line"><span>{d.date}</span><span>{d.day === 1 ? 'P' : d.day === 0.5 ? '½' : 'A'}{d.otMinutes ? ` · OT ${d.otMinutes / 60} h` : ''}{d.missingOut ? ` · ${t('wr.noOut')}` : ''}</span></li>)}</ul>}
      {mode === 'muster' && x.can.compute && <LineEdit l={l} x={x} t={t} onClose={() => setOpen(false)} onReload={onReload} said={said} />}</>}
    {mode === 'pay' && x.can.acknowledge && l.paidOn && l.ack === 'PENDING' && (!ack ? <button type="button" className="btn btn-primary pay-full" onClick={() => setAck(true)} data-testid={`wr-ack-${l.workerCode}`}>{t('wr.takeAck')}</button>
      : <div className="mdm-panel" data-testid="wr-ack-panel"><p className="small">{t('wr.ackHelp', { net: money(l.net) })}</p><CodeScanner busy={busy} onCode={(code) => run(() => wages.ack(x.id, l.id, { method: 'CARD', badge: code }), t('wr.acked')).then((r) => r && setAck(false))} />
        <p className="small">{t('wr.orPhoto')}</p><FileUploader entity="pay_wage_lines" entityId={l.id} stripExif onDone={(f) => run(() => wages.ack(x.id, l.id, { method: 'PHOTO', fileId: f.id }), t('wr.acked')).then((r) => r && setAck(false))} />
        <button type="button" className="btn" onClick={() => setAck(false)}>{t('wr.close')}</button></div>)}
  </li>);
}

function Pay({ x, t, unpaid, picked, setPicked, said }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const [pay, setPay] = useState({ mode: 'CASH', paidOn: istToday(), reference: '' });
  const go = (e) => {
    e.preventDefault();
    if (!check(setError, { lineIds: !picked.length && t('wr.v.pick'), paidOn: (!dateOk(pay.paidOn) || pay.paidOn > istToday()) && t('wr.v.paidOn'), reference: pay.mode === 'BANK' && !pay.reference.trim() && t('wr.v.reference') }, summary(tf))) return;
    run(() => wages.pay(x.id, { lineIds: picked, mode: pay.mode, paidOn: pay.paidOn, ...(pay.mode === 'BANK' ? { reference: pay.reference.trim() } : {}) })).then((r) => { if (r) { setPicked([]); said(t('wr.paidDone')); } });
  };
  return (<form className="mdm-panel" onSubmit={go} noValidate aria-labelledby="wr-pay-h" data-testid="wr-pay"><h2 id="wr-pay-h">{t('wr.payTitle')}</h2>
    <FormErrors error={error} labels={{ lineIds: t('wr.workers'), mode: t('wr.modeL'), paidOn: t('wr.paidOn'), reference: t('wr.reference') }} testid="wr-pay-errors" />
    <div className="form-grid">
      <Field label={t('wr.modeL')} name="mode" error={error}><select name="mode" value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })} data-testid="wr-mode"><option value="CASH">{t('wr.mode.CASH')}</option><option value="BANK">{t('wr.mode.BANK')}</option></select></Field>
      <Field label={t('wr.paidOn')} name="paidOn" error={error} hint={t('wr.u.paidOn', { due: x.payDueOn })}><input type="date" name="paidOn" max={istToday()} value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} data-testid="wr-paid-on" /></Field>
      {pay.mode === 'BANK' && <Field label={`${t('wr.reference')} *`} name="reference" error={error}><input name="reference" value={pay.reference} maxLength={80} onChange={(e) => setPay({ ...pay, reference: e.target.value })} data-testid="wr-reference" /></Field>}</div>
    <div className="actions-row ff-actionbar"><button type="button" name="lineIds" className="btn" onClick={() => setPicked(unpaid.map((l) => l.id))}>{t('wr.pickAll')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="wr-pay-go">{busy ? t('wr.saving') : t('wr.payN', { n: picked.length })}</button></div></form>);
}

function Run({ id }) {
  const t = useT('wr'); const may = usePerms(); const q = useQuery({ queryKey: ['gl', 'wr-run', id], queryFn: () => wages.get(id), retry: false }); const { error, note, setNote, busy, run } = useGlRunner();
  const [step, setStep] = useState(null); const [picked, setPicked] = useState([]); const [asking, setAsking] = useState(false); const [slipsFailed, setSlipsFailed] = useState(false); usePageTitle(t('wr.title'));
  const g = guardOf(q, t('wr.title'), 'pay.wage_run.view', { title: t('wr.notFound'), body: t('wr.notFoundBody'), to: '/payroll/wage-runs', back: t('wr.backList') }); if (g) return g;
  const x = q.data; const c = x.can; const cur = step ?? (x.status === 'APPROVED' ? 'pay' : x.status === 'SUBMITTED' ? 'approve' : 'muster');
  const pick = (lid) => setPicked((p) => (p.includes(lid) ? p.filter((v) => v !== lid) : [...p, lid])); const unpaid = x.lines.filter((l) => !l.paidOn);
  const acts = c.compute || c.submit || c.disburse || c.acknowledge || c.approve;
  const slips = () => { setSlipsFailed(false); openSlips(x.id, document.documentElement.lang === 'hi' ? 'hi' : 'en').catch(() => setSlipsFailed(true)); };
  return (<section aria-labelledby="wr-h" data-testid="wr-run" data-status={x.status} className="fin-page fin-masters pay-page"><PageHeader id="wr-h" title={`${x.docNo} · ${x.site}`} subtitle={`${x.contractor} · ${t(`wr.cy.${x.cycle}`)} ${x.periodFrom} – ${x.periodTo} · ${t('wr.workersN', { n: x.workers })}`} meta={<StatusBadge status={TONE[x.status] ?? 'CANCELLED'} label={t(`wr.st.${x.status}`)} />} />
    <p className="actions-row"><Link to="/payroll/wage-runs">{t('wr.back')}</Link><Link to={`/payroll/wage-register?run=${x.id}`}>{t('wg.title')}</Link></p><GlError error={error} />{note && <p className="mdm-banner" role="status" data-testid="wr-note">{note}</p>}
    {!acts && <p className="muted small" data-testid="wr-readonly">{t('wr.readOnlyRun')}</p>}
    <Tabs tabs={STEPS.map((k, i) => [k, `${i + 1}. ${t(`wr.step.${k}`)}`])} tab={cur} setTab={setStep} label={t('wr.steps')} prefix="wr-step" />
    <div id="wr-step-panel" role="tabpanel" aria-labelledby={`wr-step-${cur}`}>
    {cur === 'period' && <div className="mdm-panel"><Rows rows={[[t('wr.site'), `${x.project} · ${x.site}`], [t('wr.contractor'), x.contractor], [t('wr.period'), `${x.periodFrom} – ${x.periodTo}`], [t('wr.payDue'), x.payDueOn], [t('wr.state'), x.state ?? t('wr.stateWorker')], [t('wr.excluded'), (x.summary?.excluded ?? []).map((e) => `${e.worker} (${e.reason})`).join('; ') || null]]} />
      {c.compute && <button type="button" className="btn" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => wages.compute(x.id), t('wr.recomputed'))} data-testid="wr-recompute">{busy ? t('wr.computing') : t('wr.recompute')}</button>}</div>}
    {(cur === 'muster' || cur === 'pay') && <>{cur === 'pay' && <KpiRow label={t('wr.payment')}><KpiTile label={t('wr.paidN')} value={`${x.paid} / ${x.workers}`} valueTestid="wr-paid" /><KpiTile label={t('wr.ackN')} value={`${x.acknowledged} / ${x.workers}`} valueTestid="wr-acked" /><KpiTile label={t('wr.payDue')} value={x.payDueOn} /></KpiRow>}
      {cur === 'pay' && x.status !== 'APPROVED' && <p className="mdm-banner" role="status">{t('wr.payAfter')}</p>}
      {cur === 'pay' && c.disburse && unpaid.length > 0 && <Pay x={x} t={t} unpaid={unpaid} picked={picked} setPicked={setPicked} said={setNote} />}
      {x.lines.length === 0 ? <EmptyState compact title={t('wr.noWorkers')} message={t('wr.noWorkersBody')} /> : <ul className="lp-list" data-testid="wr-lines">{x.lines.map((l) => <LineCard key={l.id} l={l} x={x} t={t} run={run} busy={busy} mode={cur} picked={picked.includes(l.id)} pick={pick} onReload={() => q.refetch()} said={setNote} />)}</ul>}</>}
    {cur === 'review' && <><KpiRow label={t('wr.totals')}><KpiTile label={t('wr.net')} value={money(x.net)} amount={x.net ?? 0} kind="money" valueTestid="wr-net" /><KpiTile label={t('wr.gross')} value={money(x.gross)} amount={x.gross ?? 0} kind="money" /><KpiTile label={t('wr.employer')} value={money(x.employer)} amount={x.employer ?? 0} kind="money" /><KpiTile label={t('wr.daysOt')} value={`${x.days} · ${x.otHours} h`} /></KpiRow>
      {x.blocking > 0 && <p className="mdm-banner" role="alert" data-testid="wr-blocking">{t('wr.blockingLine', { n: x.blocking })}</p>}
      {x.lines.some((l) => l.flags.some((f) => f.severity !== 'INFO')) ? <ul className="lp-list">{x.lines.filter((l) => l.flags.some((f) => f.severity !== 'INFO')).map((l) => <li key={l.id} className="mdm-panel pay-card"><strong>{l.workerCode} · <Truncate text={l.worker} /></strong><Flags flags={l.flags} t={t} /></li>)}</ul> : <p className="muted small">{t('wr.noChecks')}</p>}</>}
    {cur === 'approve' && <><Decide x={x} run={run} busy={busy} t={t} p="wr" testid="wr-decide" />{x.history?.approvals?.length > 0 ? <div className="mdm-panel"><h2>{t('wr.history')}</h2><ul className="lp-list">{x.history.approvals.map((h, i) => <li key={i} className="pay-line">{String(h.at).slice(0, 16).replace('T', ' ')} · {h.event}{h.step_code ? ` (${h.step_code})` : ''} · {h.actor}</li>)}</ul></div> : <p className="muted small">{t('wr.notSent')}</p>}</>}
    </div>
    {asking && <AskPanel title={t('wr.delete')} question={t('wr.confirmDelete')} confirm={t('wr.delete')} busy={busy} testid="wr-delete-ask" onClose={() => setAsking(false)} onConfirm={() => run(() => wages.remove(x.id), t('wr.deleted')).then((r) => r && navigateTo('/payroll/wage-runs'))} />}
    <div className="actions-row ff-actionbar">
      <span className="num small" data-testid="wr-total">{t('wr.net')} {money(x.net)}</span>
      {c.submit && <button type="button" className="btn btn-primary" disabled={busy || x.blocking > 0 || !x.workers} aria-busy={busy || undefined} onClick={() => run(() => wages.act(x.id, 'submit'), t('wr.sent'))} data-testid="wr-submit">{t('wr.submit')}</button>}
      {c.delete && !asking && <button type="button" className="btn" disabled={busy} onClick={() => setAsking(true)} data-testid="wr-delete">{t('wr.delete')}</button>}
      {may('pay.wage_run.print') && <button type="button" className="btn" onClick={slips} data-testid="wr-slips">{t('wr.slips')}</button>}
    </div>{slipsFailed && <p className="field-error" role="alert" data-testid="wr-file-error">{t('wr.fileFailed')}</p>}</section>);
}

export function WageRunsPage() {
  const t = useT('wr'); usePageTitle(t('wr.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null;
  const lq = useQuery({ queryKey: ['gl', 'wr-runs'], queryFn: () => wages.list({ pageSize: 25 }), retry: false, enabled: !id });
  if (id) return <Run id={id} />;
  return (<section aria-labelledby="wrl-h" data-testid="wr-page" className="fin-page fin-masters pay-page"><PageHeader id="wrl-h" title={t('wr.title')} subtitle={t('wr.intro')} meta={<Link to="/payroll/wage-register">{t('wg.title')}</Link>} />
    <ol className="pay-steps" aria-label={t('wr.steps')}>{STEPS.map((k, i) => <li key={k} aria-current={i === 0 ? 'step' : undefined}><Truncate text={`${i + 1}. ${t(`wr.step.${k}`)}`} /></li>)}</ol>
    <NewRun t={t} />
    <h2 className="small pay-section">{t('wr.runs')}</h2>
    {guardOf(lq, t('wr.runs'), 'pay.wage_run.view') ?? (lq.data.length === 0 ? <EmptyState compact title={t('wr.none')} message={t('wr.noneBody')} /> : <ul className="lp-list" data-testid="wr-list">{lq.data.map((r) => <li key={r.id} className="mdm-panel pay-card"><Link to={`/payroll/wage-runs?id=${r.id}`} className="pay-open"><span className="pay-row"><strong>{r.docNo} · {r.site}</strong><span className="num">{money(r.net)}</span></span><span className="small"><StatusBadge status={TONE[r.status] ?? 'CANCELLED'} label={t(`wr.st.${r.status}`)} /> {r.periodFrom} – {r.periodTo} · {t('wr.workersN', { n: r.workers })}{r.status === 'APPROVED' ? ` · ${t('wr.paidOf', { p: r.paid, n: r.workers })}` : ''}</span></Link></li>)}</ul>)}
  </section>);
}

export function WageRegisterPage() {
  const t = useT('wr'); usePageTitle(t('wg.title')); const may = usePerms(); const fl = useFile(); const sp = useSearch(); const runId = sp.get('run');
  const from = useKept(sp, 'from', () => `${lastMonth()}-01`, (v) => dateOk(v) && v <= istToday()); const to = useKept(sp, 'to', istToday, dateOk); const ordered = from.value <= to.value;
  const [good, setGood] = useState(ordered ? { from: from.value, to: to.value } : { from: `${lastMonth()}-01`, to: istToday() }); useEffect(() => { if (ordered) setGood({ from: from.value, to: to.value }); }, [from.value, to.value, ordered]);
  const q = useQuery({ queryKey: ['gl', 'wr-register', good.from, good.to], queryFn: () => wages.register(good), retry: false }); const x = q.data;
  const runs = x ? [...new Map(x.rows.map((r) => [r.runId, r])).values()] : [];
  const err = { fields: { from: (!from.valid && t('wg.v.from')) || (!ordered && t('wg.v.order')) || null, to: !to.valid ? t('wr.v.date') : null } };
  const range = `from=${good.from}&to=${good.to}`;
  return (<section aria-labelledby="wg-h" data-testid="wg-page" className="fin-page fin-masters pay-page"><PageHeader id="wg-h" title={t('wg.title')} subtitle={t('wg.intro')} meta={<Link to="/payroll/wage-runs">{t('wr.title')}</Link>} />
    <div className="form-grid"><Field label={t('wg.from')} name="from" error={err} hint={t('wg.u.range')}><input type="date" name="from" value={from.typed} onChange={(e) => from.setTyped(e.target.value)} data-testid="wg-from" /></Field><Field label={t('wg.to')} name="to" error={err}><input type="date" name="to" value={to.typed} onChange={(e) => to.setTyped(e.target.value)} data-testid="wg-to" /></Field></div>
    {guardOf(q, t('wg.title'), 'pay.wage_run.view') ?? <>
      <p className="small" role="status" data-testid="wg-scope">{t('wg.scope', { from: good.from, to: good.to, runs: x.runs, n: x.rows.length })}</p>
      {x.rows.length === 0 ? <EmptyState compact title={t('wg.none')} message={t('wg.noneBody')} /> : <>
      <KpiRow label={t('wr.totals')}><KpiTile label={t('wr.net')} value={money(x.totals.net)} amount={x.totals.net} kind="money" valueTestid="wg-net" /><KpiTile label={t('wg.workers')} value={String(x.totals.workers)} /><KpiTile label={t('wg.days')} value={String(x.totals.days)} /><KpiTile label={t('wg.lateAck')} value={`${x.totals.late} · ${x.totals.acknowledged}/${x.totals.workers}`} valueTestid="wg-late" /></KpiRow>
      <ul className="lp-list" data-testid="wg-rows">{x.rows.map((l) => <li key={`${l.runId}-${l.id}`} className={String(l.runId) === runId ? 'mdm-panel pay-card pay-picked' : 'mdm-panel pay-card'} data-picked={String(l.runId) === runId ? '1' : undefined}><div className="pay-row"><strong>{l.workerCode} · <Truncate text={l.worker} /></strong><span className="num">{money(l.net)}</span></div><span className="small">{l.docNo} · {l.site} · {l.periodFrom} – {l.periodTo} · {t('wr.daysLine', { days: l.days, ot: l.otHours, trade: l.trade ?? '', basis: t(l.basis === 'PIECE' ? 'wr.piece' : 'wr.daily') })} · {l.paidOn ? `${t('wr.paidLine', { on: l.paidOn, mode: t(`wr.mode.${l.paidMode}`) })}${l.late ? ` · ${t('wr.late')}` : ''}` : t('wg.unpaid')}</span></li>)}</ul>
      {may('pay.wage_run.export') ? <>
        <div className="actions-row"><FileButton f={fl} path={`/wage-register/export?${range}`} name={`wage-register-${good.from}-${good.to}.csv`} label={t('wg.export')} testid="wg-export" /><FileButton f={fl} path={`/wage-register/export?${range}&format=pdf`} name={`wage-register-${good.from}-${good.to}.pdf`} label={t('wg.pdf')} testid="wg-pdf" /></div>
        <h2 className="small pay-section">{t('wg.muster')}</h2><ul className="lp-list">{runs.map((r) => <li key={r.runId} className="mdm-panel pay-card pay-row"><span>{r.docNo} · {r.site}</span><FileButton f={fl} path={`/wage-runs/${r.runId}/muster`} name={`muster-${r.docNo.replaceAll('/', '-')}.csv`} label={t('wg.musterCsv')} testid={`wg-muster-${r.runId}`} /></li>)}</ul>
        <FileError f={fl} testid="wg-file-error" /></> : <p className="muted small" data-testid="wg-no-export">{t('wg.noExport')}</p>}</>}</>}
  </section>);
}

function CheckDecide({ x, t, said }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const [decNote, setDecNote] = useState('');
  const go = (decision) => {
    if (!check(setError, { note: decision !== 'VERIFY' && decNote.trim().length < 5 && t('wc.v.note') }, summary(tf))) return;
    run(() => wages.decide(x.id, { decision, ...(decNote.trim() ? { note: decNote.trim() } : {}) })).then((r) => r && said(t(decision === 'VERIFY' ? 'wc.verified' : decision === 'HOLD' ? 'wc.heldDone' : 'wc.returned')));
  };
  return (<form className="mdm-panel" onSubmit={(e) => e.preventDefault()} noValidate aria-labelledby="wc-decide-h" data-testid="wc-decide"><h2 id="wc-decide-h">{t('wc.decision')}</h2>
    <FormErrors error={error} labels={{ note: t('wc.note') }} testid="wc-decide-errors" />
    {x.blocking > 0 && <p className="small" data-testid="wc-blocked">{t('wc.blockedNote', { n: x.blocking })}</p>}
    <Field label={t('wc.note')} name="note" error={error} hint={t('wc.u.note')}><textarea name="note" value={decNote} onChange={(e) => setDecNote(e.target.value)} rows={2} maxLength={500} /></Field>
    <div className="actions-row ff-actionbar"><button type="button" className="btn btn-primary" disabled={busy || x.blocking > 0} onClick={() => go('VERIFY')} data-testid="wc-verify">{t('wc.verify')}</button>
      <button type="button" className="btn" disabled={busy} onClick={() => go('RETURN')} data-testid="wc-return">{t('wc.return')}</button>
      <button type="button" className="btn" disabled={busy} onClick={() => go('HOLD')} data-testid="wc-hold">{t('wc.holdPay')}</button></div></form>);
}

function CheckDetail({ id, t }) {
  const q = useQuery({ queryKey: ['gl', 'wc', id], queryFn: () => wages.check(id), retry: false }); const { error, note, setNote, busy, run } = useGlRunner(); usePageTitle(t('wc.title'));
  const g = guardOf(q, t('wc.title'), 'pay.wage_check.view', { title: t('wc.notFound'), body: t('wc.notFoundBody'), to: '/payroll/contractor-wages', back: t('wc.backList') }); if (g) return g; const x = q.data;
  const readCsv = async (ev) => { const fl = ev.target.files?.[0]; ev.target.value = ''; if (!fl) return; const text = await fl.text(); run(() => wages.sheet(x.id, { csv: text, version: x.version }), t('wc.sheetSaved')); };
  const shown = fold(error, (k) => (k.startsWith('csv.') ? k.slice(4) : k));
  const labels = { sheet: t('wc.sheet'), sheetFile: t('wc.sheetFile'), proofFile: t('wc.proofFile'), lines: t('wc.sheet') };
  return (<section aria-labelledby="wc-h" data-testid="wc-detail" data-status={x.status} className="fin-page fin-masters pay-page"><PageHeader id="wc-h" title={`${x.docNo} · ${x.contractor}`} subtitle={`${x.project}${x.site ? ` · ${x.site}` : ''} · ${x.period}`} meta={<StatusBadge status={x.status === 'VERIFIED' ? 'APPROVED' : x.status === 'SUBMITTED' ? 'IN_REVIEW' : x.status === 'VARIANCE' ? 'REJECTED' : x.status === 'RETURNED' ? 'RETURNED' : 'DRAFT'} label={t(`wc.st.${x.status}`)} />} />
    <p className="actions-row"><Link to="/payroll/contractor-wages">{t('wc.back')}</Link></p>
    <FormErrors error={shown} labels={labels} testid="wc-errors" />{note && <p className="mdm-banner" role="status" data-testid="wc-note">{note}</p>}
    <KpiRow label={t('wc.compare')}><KpiTile label={t('wc.attDays')} value={String(x.attendanceDays)} /><KpiTile label={t('wc.sheetDays')} value={String(x.sheetDays)} /><KpiTile label={t('wc.variances')} value={`${x.variances} · ${x.blocking} ${t('wc.blocking')}`} valueTestid="wc-variances" /><KpiTile label={t('wc.sheetNet')} value={money(x.sheetNet)} amount={x.sheetNet} kind="money" /></KpiRow>
    <div className="mdm-panel"><Rows rows={[[t('wc.payDue'), x.payDueOn], [t('wc.verifyDue'), x.verifyDueOn], [t('wc.hold'), x.hold ? t('wc.held') : null], [t('wc.note'), x.note]]} /></div>
    {!x.can.edit && !x.can.verify && <p className="muted small" data-testid="wc-readonly">{t(x.status === 'SUBMITTED' ? 'wc.readOnlyWaiting' : 'wc.readOnly')}</p>}
    {x.varianceList.length > 0 && <div className="mdm-panel" data-testid="wc-list"><h2>{t('wc.variances')}</h2><ul className="lp-list">{x.varianceList.map((v, i) => <li key={i} className="pay-card"><strong className={v.severity === 'BLOCK' ? 'pay-neg' : undefined}>{v.severity === 'BLOCK' ? t('wr.blocks') : t('wr.warns')} {v.workerCode} {v.worker ?? ''} · {t(`wc.v.${v.code}`)}</strong><span className="small">{v.message}</span></li>)}</ul></div>}
    <div className="mdm-panel"><h2>{t('wc.attendance')}</h2>{x.attendance.length === 0 ? <p className="muted small">{t('wc.noAttendance')}</p> : <ul className="lp-list small">{x.attendance.map((a) => <li key={a.workerId} className="pay-line"><span>{a.code} · {a.name}</span><span>{t('wc.attLine', { d: a.days, ot: a.otHours, min: a.minRate ?? '—' })}</span></li>)}</ul>}</div>
    {x.can.edit && <div className="mdm-panel" data-testid="wc-edit"><h2>{t('wc.sheet')}</h2><p className="small" id="wc-csv-help">{t('wc.csvHelp')}</p>
      <label className="pay-file">{t('wc.uploadCsv')}<input type="file" name="csv" accept=".csv,text/csv" onChange={readCsv} disabled={busy} aria-describedby="wc-csv-help" data-testid="wc-csv" /></label>{busy && <p className="small" role="status">{t('wc.reading')}</p>}
      <h3 className="small" id="sheetFile">{t('wc.sheetFile')}{x.sheetFileId ? ` · ${t('wc.attachedMark')}` : ''}</h3><FileUploader entity="pay_contractor_wage_checks" entityId={x.id} onDone={(f) => run(() => wages.attach(x.id, { kind: 'SHEET', fileId: f.id }), t('wc.attached'))} />
      <h3 className="small" id="proofFile">{t('wc.proofFile')}{x.proofFileId ? ` · ${t('wc.attachedMark')}` : ''}</h3><FileUploader entity="pay_contractor_wage_checks" entityId={x.id} onDone={(f) => run(() => wages.attach(x.id, { kind: 'PROOF', fileId: f.id }), t('wc.attached'))} />
      <div className="actions-row" id="sheet"><button type="button" className="btn btn-primary pay-full" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => wages.submitCheck(x.id), t('wc.sent'))} data-testid="wc-submit">{t('wc.submit')}</button></div></div>}
    {x.can.verify && <CheckDecide x={x} t={t} said={setNote} />}
  </section>);
}

const uniq = (xs) => [...new Map(xs.map((x) => [x.id, x])).values()];
function NewCheck({ t, rows }) {
  const tf = useT('fin'); const may = usePerms(); const q = useQuery({ queryKey: ['gl', 'wr-options'], queryFn: () => wages.options(), retry: false, enabled: may('pay.wage_run.view') }); const { error, setError, busy, run } = useGlRunner(); const [f, setF] = useState({ siteId: '', contractorId: '', period: lastMonth() });
  // a role that may not read the wage-run options (the subcontractor coordinator) chooses among the sites and contractors of its own checks
  const o = q.data ?? (rows.length ? { sites: uniq(rows.filter((r) => r.siteId).map((r) => ({ id: r.siteId, projectId: r.projectId, label: `${r.project} · ${r.site}` }))), contractors: uniq(rows.map((r) => ({ id: r.contractorId, name: r.contractor }))) } : null); if (!o) return null;
  const site = o.sites.find((s) => String(s.id) === f.siteId);
  const save = (e) => {
    e.preventDefault();
    if (!check(setError, { siteId: !site && t('wr.v.site'), contractorId: !f.contractorId && t('wr.v.contractor'), period: (!MONTH.test(f.period) || f.period > istToday().slice(0, 7)) && t('wc.v.period') }, summary(tf))) return;
    run(() => wages.createCheck({ projectId: site.projectId, siteId: site.id, contractorId: Number(f.contractorId), period: f.period }), t('wc.created')).then((r) => r && navigateTo(`/payroll/contractor-wages?id=${r.id}`));
  };
  const shown = fold(error, (k) => (k === 'projectId' ? 'siteId' : k));
  return (<details className="mdm-panel" data-testid="wc-new" open={Boolean(error) || undefined}><summary className="pay-summary">{t('wc.new')}</summary><form onSubmit={save} noValidate aria-label={t('wc.new')}>
    <FormErrors error={shown} labels={{ siteId: t('wr.site'), contractorId: t('wr.contractor'), period: t('wc.period') }} testid="wc-new-errors" />
    <div className="form-grid">
      <Field label={`${t('wr.site')} *`} name="siteId" error={shown}><select name="siteId" value={f.siteId} onChange={(e) => setF({ ...f, siteId: e.target.value })} data-testid="wc-site"><option value="">{t('wr.choose')}</option>{o.sites.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
      <Field label={`${t('wr.contractor')} *`} name="contractorId" error={shown}><select name="contractorId" value={f.contractorId} onChange={(e) => setF({ ...f, contractorId: e.target.value })} data-testid="wc-contractor"><option value="">{t('wr.choose')}</option>{o.contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      <Field label={t('wc.period')} name="period" error={shown} hint={t('wc.u.period')}><input type="month" name="period" max={istToday().slice(0, 7)} value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} data-testid="wc-period" /></Field></div>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary pay-full" disabled={busy} aria-busy={busy || undefined} data-testid="wc-create">{busy ? t('wr.saving') : t('wc.create')}</button></div></form></details>);
}

export function ContractorWagesPage() {
  const t = useT('wr'); usePageTitle(t('wc.title')); const may = usePerms(); const sp = useSearch(); const id = Number(sp.get('id')) || null; const { error, note, busy, run } = useGlRunner(); const [asking, setAsking] = useState(null);
  const q = useQuery({ queryKey: ['gl', 'wc-worklist'], queryFn: () => wages.worklist(), retry: false, enabled: !id });
  if (id) return <CheckDetail id={id} t={t} />;
  const verifier = q.data?.rows.some((x) => x.can.verify) || may('pay.wage_check.verify');
  return (<section aria-labelledby="wc-h" data-testid="wc-page" className="fin-page fin-masters pay-page"><PageHeader id="wc-h" title={t('wc.title')} subtitle={t('wc.intro')} />
    <GlError error={asking ? null : error} />{note && <p className="mdm-banner" role="status" data-testid="wc-note">{note}</p>}
    {guardOf(q, t('wc.title'), 'pay.wage_check.view') ?? <><KpiRow label={t('wc.queue')}><KpiTile label={t('wc.toVerify')} value={String(q.data.counts.toVerify)} valueTestid="wc-count" /><KpiTile label={t('wc.overdue')} value={String(q.data.counts.overdue)} /><KpiTile label={t('wc.heldN')} value={String(q.data.counts.held)} /><KpiTile label={t('wc.openN')} value={String(q.data.counts.open)} /></KpiRow>
      {!verifier && !may('pay.wage_check.manage') && <p className="muted small" data-testid="wc-readonly">{t('wc.readOnly')}</p>}
      {q.data.rows.length === 0 ? <EmptyState compact title={t('wc.none')} message={t('wc.noneBody')} /> : <ul className="lp-list" data-testid="wc-rows">{q.data.rows.map((x) => <li key={x.id} className="mdm-panel pay-card" data-testid={`wc-card-${x.id}`}>
        <span className="pay-row"><Link to={`/payroll/contractor-wages?id=${x.id}`} className="pay-strong">{x.contractor} · {x.period}</Link><span className={x.overdueDays > 0 ? 'small pay-chip pay-chip-late' : 'small pay-chip'} data-testid={`wc-sla-${x.id}`}>{x.overdueDays > 0 ? t('wc.overdueBy', { n: x.overdueDays }) : t('wc.dueOn', { d: x.verifyDueOn })}</span></span>
        <span className="small">{x.docNo} · {x.project}{x.site ? ` · ${x.site}` : ''} · {t(`wc.st.${x.status}`)} · {t('wc.varLine', { v: x.variances, b: x.blocking, w: x.workers })}</span>{x.top.map((m, i) => <span key={i} className="small">• {m}</span>)}
        {asking === x.id && <AskPanel title={t('wc.returnOf', { c: x.contractor, p: x.period })} question={t('wc.whyReturn')} needReason reasonError={t('wc.v.note')} reasonMax={500} confirm={t('wc.return')} busy={busy} serverError={error} testid="wc-return-ask" onClose={() => setAsking(null)} onConfirm={({ reason }) => run(() => wages.decide(x.id, { decision: 'RETURN', note: reason }), t('wc.returned')).then((r) => r && setAsking(null))} />}
        {x.can.verify && asking !== x.id && <div className="actions-row"><button type="button" className="btn btn-primary pay-grow" disabled={busy || x.blocking > 0} onClick={() => run(() => wages.decide(x.id, { decision: 'VERIFY' }), t('wc.verified'))} data-testid={`wc-approve-${x.id}`}>{t('wc.verify')}</button><button type="button" className="btn pay-grow" disabled={busy} onClick={() => setAsking(x.id)} data-testid={`wc-return-${x.id}`}>{t('wc.return')}</button></div>}
        {x.can.verify && x.blocking > 0 && <span className="small muted">{t('wc.blockedNote', { n: x.blocking })}</span>}</li>)}</ul>}
      {may('pay.wage_check.manage') && <NewCheck t={t} rows={q.data.rows} />}</>}
  </section>);
}
