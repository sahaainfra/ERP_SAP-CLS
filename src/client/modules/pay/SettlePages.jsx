import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT, translate } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { money } from '../fin/api.js';
import { AskPanel, GlError, useGlRunner } from '../fin/JournalsPage.jsx';
import { FormErrors, check } from '../fin/masterParts.jsx';
import { Decide, RUPEES, Rows, Tabs, dateOk, istToday, summary, useKept } from '../fin/pageParts.jsx';
import { FileButton, FileError, fold, guardOf, unavailableOf, useFile, usePerms } from './payParts.jsx';
import { TONE, settle } from './api.js';
import { ConfirmDialog } from '../../platform/feedback/Dialogs.jsx';
import { useFlagOn } from '../../platform/shell/api.js';

// Part 24.05: the end of the payroll cycle.
//  Post Payroll & Create Payment (a wizard: 1 post the approved run to the ledger, 2 pay the net pay through a checked bank file and confirm it, 3 the payslips
//  and their distribution); the wage runs and their posting. Full & Final Settlement (an object page: the components with their working, adjustments, the
//  approvals, the payment, the related separation and the relieving letter). My Payslips (self-service, on the phone).
// P696–P698: the three pages carry fin-masters (44 px targets) and their forms are forms: each checks what the server checks before sending, says what is
// wrong in a summary and at the field (the server's answers too, the bank's answer of each line among them), keeps what was typed and says it is working.
// Holding a salary, cancelling a transfer and amending a settlement ask on the page (they were browser pop-ups); a failed file is said on the page. The tab,
// the step of a run and the year of the payslips are kept in the address; the steps and tabs follow the keyboard. A run, a transfer or a settlement that
// does not exist says so with the way back; a run not yet approved and an account not linked to an employee say so instead of a fault to retry. A role is
// offered only what its grants allow (posting a wage run, preparing a settlement, the export) and told who does the rest. The action bars are not pinned on
// a phone, where they would sit over the keyboard and the bottom bar.
const amt = (v, t) => (v == null ? t('pp.masked') : money(v));
const STEPS = ['post', 'pay', 'payslips'];
const TABS = ['details', 'adjust', 'approvals', 'payment', 'related'];
const TT = { DRAFT: 'DRAFT', RELEASED: 'IN_REVIEW', PART_CONFIRMED: 'IN_REVIEW', CONFIRMED: 'APPROVED', CANCELLED: 'CANCELLED' };
const PT = { POSTED: 'APPROVED', FAILED: 'REJECTED', RESOLVED: 'APPROVED', SKIPPED: 'CANCELLED', IGNORED: 'CANCELLED' };
const UTR = /^[A-Z0-9]{12,22}$/;
const FY = /^(\d{4})-(\d{2})$/;
const fyOfPeriod = (p) => { const y = Number(p.slice(0, 4)); const s = Number(p.slice(5, 7)) >= 4 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, '0')}`; };
const fyCodeOk = (v) => { const m = FY.exec(v ?? ''); return Boolean(m) && (Number(m[1]) + 1) % 100 === Number(m[2]); };
const missingOf = (t, area) => ({ title: t(`${area}.notFound`), body: t(`${area}.notFoundBody`), to: area === 'ff' ? '/payroll/fnf' : '/payroll/posting', back: t(area === 'ff' ? 'ff.back' : 'pp.back') });

function PostingChip({ p, t }) { return p ? <StatusBadge status={PT[p.status] ?? 'DRAFT'} label={`${t(`pp.ps.${p.status}`)}${p.voucher ? ` · ${p.voucher}` : ''}`} /> : <StatusBadge status="DRAFT" label={t('pp.notPosted')} />; }

/** The bank's answer of each line of a released transfer: paid with the UTR, or returned with the reason; each line the person touched is checked. */
function TransferLines({ tr, t, said }) {
  const tf = useT('fin'); const tt = useT('pp'); const { error, setError, busy, run } = useGlRunner(); const [rows, setRows] = useState({}); const sent = useRef([]);
  const q = useQuery({ queryKey: ['gl', 'pp-transfer', tr.id], queryFn: () => settle.transfer(tr.id), retry: false });
  const set = (id, k, v) => setRows((x) => ({ ...x, [id]: { status: 'PAID', paidOn: istToday(), ...x[id], [k]: v } }));
  const g = guardOf(q, t('pp.lines'), 'pay.transfer.view'); if (g) return g; const items = q.data.items;
  const touched = Object.entries(rows);
  const labels = Object.fromEntries(items.flatMap((l) => [[`st${l.id}`, `${l.employee} · ${t('pp.outcome')}`], [`utr${l.id}`, `${l.employee} · ${tt('settlePages.utr')}`], [`rs${l.id}`, `${l.employee} · ${t('pp.returnReason')}`], [`pd${l.id}`, `${l.employee} · ${t('pp.paidOn')}`]]));
  const go = (e) => {
    e.preventDefault();
    const problems = { [`lines${tr.id}`]: !touched.length && t('pp.v.noLine') };
    for (const [id, r] of touched) {
      if (r.status === 'PAID') problems[`utr${id}`] = !UTR.test((r.utr ?? '').trim()) && t('pp.v.utr');
      else problems[`rs${id}`] = (r.reason ?? '').trim().length < 3 && t('pp.v.returnReason');
      problems[`pd${id}`] = (!dateOk(r.paidOn) && t('pp.v.date')) || (r.paidOn < tr.payDate && t('pp.v.beforeValue', { d: tr.payDate }));
    }
    if (!check(setError, problems, summary(tf))) return;
    sent.current = touched.map(([lineId, r]) => ({ lineId: Number(lineId), status: r.status, paidOn: r.paidOn, ...(r.status === 'PAID' ? { utr: r.utr.trim() } : { reason: r.reason.trim() }) }));
    run(() => settle.confirm(tr.id, { rows: sent.current })).then((x) => {
      if (!x) return;
      // a line the server could not record (already answered, a date before the value date) is said at the line and kept; the others are done
      const failed = x.results.filter((r) => !r.ok);
      setRows((cur) => Object.fromEntries(Object.entries(cur).filter(([id]) => failed.some((f) => String(f.lineId) === id))));
      if (failed.length) setError({ form: t('pp.v.notRecorded', { n: failed.length }), fields: Object.fromEntries(failed.map((f) => [`st${f.lineId}`, f.message])), status: null });
      said(failed.length ? t('pp.confirmedSome', { n: x.results.length - failed.length }) : t('pp.confirmed'));
    });
  };
  // the server's field messages are rows.N.utr …: shown at the field of that line
  const shown = fold(error, (k) => { const m = /^rows\.(\d+)\.(\w+)$/.exec(k); const lid = m && sent.current[Number(m[1])]?.lineId; return lid ? ({ utr: `utr${lid}`, reason: `rs${lid}`, paidOn: `pd${lid}`, status: `st${lid}` }[m[2]] ?? `st${lid}`) : k; });
  return (<form onSubmit={go} noValidate aria-label={t('pp.lines')} id={`pp-lines-${tr.id}`} data-testid={`pp-lines-${tr.id}`}>
    <FormErrors error={shown} labels={{ ...labels, [`lines${tr.id}`]: t('pp.lines') }} testid={`pp-confirm-errors-${tr.id}`} />
    <ul className="lp-list" id={`lines${tr.id}`}>{items.map((l) => { const r = rows[l.id] ?? {}; const st = r.status ?? 'PAID'; const open = tr.can.confirm && l.status === 'INCLUDED';
      return (<li key={l.id} className="pay-card pay-divided" data-testid={`pp-line-${l.id}`}>
        <div className="pay-row"><span><Truncate text={l.employee} /></span><span className="num">{amt(l.amount, t)}</span></div><span className="small">{l.bank} · {t(`pp.ls.${l.status}`)}{l.utr ? ` · UTR ${l.utr}` : ''}{l.reason ? ` · ${l.reason}` : ''}{l.paidOn ? ` · ${l.paidOn}` : ''}</span>
        {open && <div className="form-grid">
          <Field label={t('pp.outcome')} name={`st${l.id}`} error={shown}><select name={`st${l.id}`} value={st} onChange={(e) => set(l.id, 'status', e.target.value)} data-testid={`pp-outcome-${l.id}`}><option value="PAID">{t('pp.ls.PAID')}</option><option value="FAILED">{t('pp.ls.FAILED')}</option></select></Field>
          {st === 'PAID' ? <Field label={tt('settlePages.utr')} name={`utr${l.id}`} error={shown} hint={t('pp.u.utr')}><input name={`utr${l.id}`} value={r.utr ?? ''} maxLength={22} onChange={(e) => set(l.id, 'utr', e.target.value.toUpperCase())} autoCapitalize="characters" inputMode="text" data-testid={`pp-utr-${l.id}`} /></Field>
            : <Field label={t('pp.returnReason')} name={`rs${l.id}`} error={shown}><input name={`rs${l.id}`} value={r.reason ?? ''} maxLength={200} onChange={(e) => set(l.id, 'reason', e.target.value)} data-testid={`pp-reason-${l.id}`} /></Field>}
          <Field label={t('pp.paidOn')} name={`pd${l.id}`} error={shown} hint={t('pp.u.paidOn', { d: tr.payDate })}><input type="date" name={`pd${l.id}`} min={tr.payDate} value={r.paidOn ?? istToday()} onChange={(e) => set(l.id, 'paidOn', e.target.value)} data-testid={`pp-paidon-${l.id}`} /></Field></div>}
      </li>); })}</ul>
    {tr.can.confirm && items.some((l) => l.status === 'INCLUDED') && <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary pay-full" disabled={busy} aria-busy={busy || undefined} data-testid={`pp-confirm-${tr.id}`}>{busy ? t('pp.saving') : t('pp.confirmN', { n: touched.length })}</button></div>}
  </form>);
}

function Transfer({ tr, t, said }) {
  const fl = useFile(); const { error, busy, run } = useGlRunner(); const [open, setOpen] = useState(false); const [asking, setAsking] = useState(false);
  // PACK-11: releasing a salary transfer sends it to the bank and cannot be called back from here: the person types its number first
  const pack11 = useFlagOn('ff.ui.pack11'); const [ask, setAsk] = useState(false); const tc = useT('common');
  const release = () => run(() => settle.release(tr.id), t('pp.released')).then((x) => x && said(t('pp.released')));
  return (<li className="mdm-panel pay-card" data-testid={`pp-transfer-${tr.id}`} data-status={tr.status}>
    <div className="pay-row"><strong>{tr.docNo}</strong><StatusBadge status={TT[tr.status] ?? 'DRAFT'} label={tr.statusLabel} /></div>
    <span className="small">{t('pp.trLine', { n: tr.lines, mode: tr.mode, date: tr.payDate, bank: tr.bank?.name ?? '' })} · {amt(tr.total, t)}{tr.voucher ? ` · ${tr.voucher}` : ''}</span>
    {tr.can.releaseBlocked && <span className="small muted" data-testid={`pp-sod-${tr.id}`}>{tr.can.releaseBlocked}</span>}
    {tr.status === 'DRAFT' && !tr.can.release && !tr.can.releaseBlocked && <span className="small muted">{t('pp.releasedBy')}</span>}
    <GlError error={asking ? null : error} id={`pp-transfer-error-${tr.id}`} />
    {asking && <AskPanel title={t('pp.cancelOf', { doc: tr.docNo })} question={t('pp.whyCancel')} needReason reasonError={t('pp.v.reason')} reasonMax={500} confirm={t('pp.cancel')} busy={busy} serverError={error} testid={`pp-cancel-ask-${tr.id}`} onClose={() => setAsking(false)} onConfirm={({ reason }) => run(() => settle.cancelTransfer(tr.id, { reason }), t('pp.cancelled')).then((x) => { if (x) { setAsking(false); said(t('pp.cancelled')); } })} />}
    <div className="actions-row">
      {tr.can.release && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => (pack11 ? setAsk(true) : release())} data-testid={`pp-release-${tr.id}`}>{t('pp.release')}</button>}
      {pack11 && <ConfirmDialog open={ask} title={tc('confirm.releaseTitle', { doc: tr.docNo })} text={tc('confirm.releaseText', { doc: tr.docNo, amount: money(tr.total), bank: tr.bank?.name ?? '' })} confirmLabel={t('pp.release')} danger typeToConfirm={tr.docNo}
        onCancel={() => setAsk(false)} onConfirm={async () => { setAsk(false); await release(); }} />}
      {tr.can.file && <FileButton f={fl} path={`/transfers/${tr.id}/file`} name={tr.fileName ?? `${tr.docNo.replaceAll('/', '-')}.csv`} label={t('pp.bankFile')} testid={`pp-file-${tr.id}`} />}
      {tr.can.cancel && !asking && <button type="button" className="btn" disabled={busy} onClick={() => setAsking(true)} data-testid={`pp-cancel-${tr.id}`}>{t('pp.cancel')}</button>}
      <button type="button" className="btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={open ? `pp-lines-${tr.id}` : undefined} data-testid={`pp-open-${tr.id}`}>{open ? t('pp.hideLines') : t('pp.showLines')}</button>
    </div>
    <FileError f={fl} testid={`pp-file-error-${tr.id}`} />
    {open && <TransferLines tr={tr} t={t} said={said} />}
  </li>);
}

/** The salaries still to pay of the run, prepared into a bank transfer: the bank account, the value date and the mode, checked before sending. */
function NewTransfer({ x, t, ready, said }) {
  const tf = useT('fin'); const tt = useT('pp'); const { error, setError, busy, run } = useGlRunner(); const [left, setLeft] = useState(null);
  const bq = useQuery({ queryKey: ['gl', 'pp-banks'], queryFn: () => settle.banks(), retry: false }); const [f, setF] = useState({ bankAccountId: '', payDate: istToday(), mode: 'NEFT' });
  const g = guardOf(bq, t('pp.bank'), 'pay.transfer.view'); if (g) return g;
  if (bq.data.length === 0) return <p className="small" data-testid="pp-no-bank">{t('pp.noBank')}</p>;
  const bank = f.bankAccountId || String(bq.data[0].id);
  const go = (e) => {
    e.preventDefault();
    if (!check(setError, { bankAccountId: !bank && t('pp.v.bank'), payDate: (!dateOk(f.payDate) && t('pp.v.date')) || (f.payDate < istToday() && t('pp.v.valueDate')) }, summary(tf))) return;
    setLeft(null);
    run(() => settle.createTransfer({ runId: x.run.id, bankAccountId: Number(bank), payDate: f.payDate, mode: f.mode })).then((r) => { if (r) { setLeft(r.left ?? []); said(t('pp.prepared')); } });
  };
  const shown = fold(error, (k) => (k === 'runId' ? 'bankAccountId' : k));
  return (<form className="mdm-panel" onSubmit={go} noValidate aria-labelledby="pp-new-h" data-testid="pp-new"><h2 id="pp-new-h">{t('pp.newTransfer')}</h2>
    <p className="small">{t('pp.readyLine', { n: ready.length })}</p>
    <FormErrors error={shown} labels={{ bankAccountId: t('pp.bank'), payDate: t('pp.payDate'), mode: t('pp.mode') }} testid="pp-new-errors" />
    <div className="form-grid">
      <Field label={`${t('pp.bank')} *`} name="bankAccountId" error={shown}><select name="bankAccountId" value={bank} onChange={(e) => setF({ ...f, bankAccountId: e.target.value })} data-testid="pp-bank">{bq.data.map((b) => <option key={b.id} value={b.id}>{b.name} {b.account}</option>)}</select></Field>
      <Field label={`${t('pp.payDate')} *`} name="payDate" error={shown} hint={t('pp.u.payDate')}><input type="date" name="payDate" value={f.payDate} min={istToday()} onChange={(e) => setF({ ...f, payDate: e.target.value })} data-testid="pp-paydate" /></Field>
      <Field label={t('pp.mode')} name="mode" error={shown} hint={t('pp.u.mode')}><select name="mode" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })} data-testid="pp-mode"><option value="NEFT">{tt('settlePages.neft')}</option><option value="RTGS">{tt('settlePages.rtgs')}</option><option value="IMPS">{tt('settlePages.imps')}</option></select></Field></div>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary pay-full" disabled={busy} aria-busy={busy || undefined} data-testid="pp-prepare">{busy ? t('pp.preparing') : t('pp.prepare', { n: ready.length })}</button></div>
    {left?.length > 0 && <div className="mdm-banner" role="status" data-testid="pp-left"><p>{t('pp.leftOut', { n: left.length })}</p><ul>{left.map((l) => <li key={l.employee}>{l.employee}: {l.reason}</li>)}</ul></div>}
  </form>);
}

function Pay({ x, t, said }) {
  const { error, busy, run } = useGlRunner(); const [asking, setAsking] = useState(null);
  const ready = x.unpaid.filter((u) => u.reason === 'READY'); const held = x.unpaid.filter((u) => u.hold).length;
  return (<div data-testid="pp-pay"><KpiRow label={t('pp.payState')}><KpiTile label={t('pp.paid')} value={String(x.paid)} valueTestid="pp-paid" /><KpiTile label={t('pp.inTransfer')} value={String(x.inTransfer)} /><KpiTile label={t('pp.toPay')} value={String(ready.length)} valueTestid="pp-topay" /><KpiTile label={t('pp.held')} value={String(held)} /></KpiRow>
    {x.unpaid.length > 0 && <div className="mdm-panel"><h2>{t('pp.notPaid')}</h2><GlError error={asking ? null : error} id="pp-hold-error" /><ul className="lp-list" data-testid="pp-unpaid">{x.unpaid.map((u) => <li key={u.lineId} className="pay-line" data-testid={`pp-unpaid-${u.employeeId}`}><span className="pay-grow">{u.employee}<br /><span className="small">{t(`pp.why.${u.reason}`)}{u.holdReason ? `: ${u.holdReason}` : ''}</span></span><span className="num">{amt(u.net, t)}</span>
      {x.can.hold && asking !== u.lineId && <button type="button" className="btn" disabled={busy} onClick={() => setAsking(u.lineId)} data-testid={`pp-hold-${u.employeeId}`}>{u.hold ? t('pp.releaseHold') : t('pp.hold')}</button>}
      {asking === u.lineId && <AskPanel title={t(u.hold ? 'pp.releaseOf' : 'pp.holdOf', { e: u.employee })} question={t(u.hold ? 'pp.whyRelease' : 'pp.whyHold')} needReason reasonError={t('pp.v.reason')} reasonMax={500} confirm={u.hold ? t('pp.releaseHold') : t('pp.hold')} busy={busy} serverError={error} testid="pp-hold-ask"
        onClose={() => setAsking(null)} onConfirm={({ reason }) => run(() => settle.hold(x.run.id, u.lineId, { hold: !u.hold, reason })).then((r) => { if (r) { setAsking(null); said(u.hold ? t('pp.holdReleased') : t('pp.holdSet')); } })} />}</li>)}</ul></div>}
    {x.can.transfer && ready.length > 0 && <NewTransfer x={x} t={t} ready={ready} said={said} />}
    {!x.can.transfer && ready.length > 0 && <p className="small muted" data-testid="pp-who-pays">{t('pp.whoPrepares')}</p>}
    <h2 className="small pay-section">{t('pp.transfers')}</h2>
    {x.transfers.length === 0 ? <EmptyState compact title={t('pp.noTransfers')} message={t('pp.noTransfersBody')} /> : <ul className="lp-list">{x.transfers.map((tr) => <Transfer key={tr.id} tr={tr} t={t} said={said} />)}</ul>}
  </div>);
}

function Payslips({ x, t, said }) {
  const { error, setError, busy, run } = useGlRunner(); const [failed, setFailed] = useState([]);
  const q = useQuery({ queryKey: ['gl', 'pp-slips', x.run.id], queryFn: () => settle.payslips(x.run.id), retry: false }); const g = guardOf(q, t('pp.payslips'), 'pay.payslip.view'); if (g) return g; const s = q.data;
  const generate = () => { setFailed([]); run(() => settle.generate({ runId: x.run.id, lang: 'auto' })).then((r) => { if (!r) return; if (r.queued) said(t('pp.slipsQueued', { n: r.employees })); else { setFailed(r.failed ?? []); said(t('pp.slipsMadeN', { n: r.generated })); } }); };
  const email = () => { setError(null); run(() => settle.email({ runId: x.run.id })).then((r) => r && said(t('pp.mailedN', { sent: r.sent, none: r.noAddress, blocked: r.blocked }))); };
  return (<div data-testid="pp-slips"><KpiRow label={t('pp.distribution')}><KpiTile label={t('pp.generated')} value={`${s.counts.generated} / ${s.run.employees}`} valueTestid="pp-generated" /><KpiTile label={t('pp.emailed')} value={String(s.counts.emailed)} valueTestid="pp-emailed" /><KpiTile label={t('pp.noAddress')} value={String(s.counts.noAddress)} /><KpiTile label={t('pp.viewed')} value={String(s.counts.viewed)} /></KpiRow>
    <p className="small muted">{t('pp.passwordRule')}</p><GlError error={error} id="pp-slips-error" />
    {failed.length > 0 && <div className="field-error" role="alert" data-testid="pp-slips-failed"><p>{t('pp.slipsFailed', { n: failed.length })}</p><ul>{failed.map((f) => <li key={f.employee}>{f.employee}: {f.message}</li>)}</ul></div>}
    {s.rows.length === 0 ? <EmptyState compact title={t('pp.noSlips')} message={t('pp.noSlipsBody')} /> : <ul className="lp-list" data-testid="pp-slip-list">{s.rows.map((p) => <li key={p.id} className="mdm-panel pay-card" data-testid={`pp-slip-${p.employeeId}`}><div className="pay-row"><strong><Truncate text={p.employee} /></strong><span className="num">{amt(p.net, t)}</span></div>
      <span className="small">{p.lang === 'hi' ? 'हिन्दी' : translate('pp', 'settlePages.english')} · {t(`pp.es.${p.email}`)}{p.emailTo ? ` · ${p.emailTo}` : ''}{p.emailError ? ` · ${p.emailError}` : ''}{p.viewedAt ? ` · ${t('pp.viewedOn', { d: p.viewedAt.slice(0, 10) })}` : ''}</span></li>)}</ul>}
    {(x.can.payslips || x.can.email) && <div className="actions-row ff-actionbar">
      {x.can.payslips && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={generate} data-testid="pp-generate">{busy ? t('pp.working') : s.counts.generated ? t('pp.regenerate') : t('pp.generate')}</button>}
      {x.can.email && s.counts.generated > 0 && <button type="button" className="btn" disabled={busy} onClick={email} data-testid="pp-email">{t('pp.email')}</button>}
    </div>}</div>);
}

function RunWizard({ id, initial }) {
  // the steps' forms read the finance and payroll-file texts: loaded with the page, so a first step change does not suspend it and lose the focus
  useT('fin'); useT('ps');
  const t = useT('pp'); const sp = useSearch(); const q = useQuery({ queryKey: ['gl', 'pp-run', id], queryFn: () => settle.run(id), retry: false }); const { error, note, setNote, busy, run } = useGlRunner(); usePageTitle(t('pp.title'));
  const step = useKept(sp, 'step', () => initial ?? '', (v) => v === '' || STEPS.includes(v));
  const g = unavailableOf(q, t('pp.notApproved'), { to: '/payroll/posting', label: t('pp.back') }) ?? guardOf(q, t('pp.title'), 'pay.posting.view', missingOf(t, 'pp')); if (g) return g;
  const x = q.data; const c = x.can; const cur = step.value || (x.posting?.status === 'POSTED' ? 'pay' : 'post'); const go = (k) => { setNote(null); step.setTyped(k); };
  const acts = c.post || c.transfer || c.release || c.confirm || c.hold || c.payslips || c.email;
  return (<section aria-labelledby="pp-h" data-testid="pp-run" className="fin-page fin-masters pay-page"><PageHeader id="pp-h" title={`${x.run.docNo} · ${x.run.period}`} subtitle={t('pp.runLine', { n: x.run.employees, held: x.run.held })} meta={<PostingChip p={x.posting} t={t} />} />
    <p className="actions-row"><Link to="/payroll/posting">{t('pp.back')}</Link></p><GlError error={error} />{note && <p className="mdm-banner" role="status" data-testid="pp-note">{note}</p>}
    {!acts && <p className="muted small" data-testid="pp-readonly">{t('pp.readOnly')}</p>}
    <Tabs tabs={STEPS.map((k, i) => [k, `${i + 1}. ${t(`pp.step.${k}`)}`])} tab={cur} setTab={go} label={t('pp.steps')} prefix="pp-step" />
    <div id="pp-step-panel" role="tabpanel" aria-labelledby={`pp-step-${cur}`}>
    {cur === 'post' && <div data-testid="pp-post"><KpiRow label={t('pp.totals')}><KpiTile label={t('pp.net')} value={amt(x.run.net, t)} amount={x.run.net ?? 0} kind="money" valueTestid="pp-net" /><KpiTile label={t('pp.gross')} value={amt(x.run.gross, t)} amount={x.run.gross ?? 0} kind="money" /><KpiTile label={t('pp.balanced')} value={x.totals.balanced ? t('pp.yes') : t('pp.no')} valueTestid="pp-balanced" /></KpiRow>
      {x.posting?.status === 'FAILED' && <p className="field-error" role="alert" data-testid="pp-post-error">{x.posting.error}</p>}
      {!x.totals.balanced && <p className="field-error" role="alert" data-testid="pp-unbalanced">{t('pp.unbalanced')}</p>}
      {x.run.net == null && <p className="muted small" data-testid="pp-masked">{t('pp.previewHidden')}</p>}
      {x.byProject.length > 0 && <div className="mdm-panel"><h2>{t('pp.byProject')}</h2><ul className="lp-list">{x.byProject.map((p) => <li key={p.project} className="pay-line"><span>{p.project}</span><span className="num">{money(p.amount)}</span></li>)}</ul></div>}
      {x.preview.length > 0 && <div className="mdm-panel"><h2>{t('pp.journal')}</h2><ul className="lp-list small" data-testid="pp-preview">{x.preview.map((l, i) => <li key={i} className="pay-line"><span>{l.side === 'DR' ? t('pp.dr') : t('pp.cr')} {l.account} {l.name}{l.dims ? ` · ${l.dims}` : ''}</span><span className="num">{money(l.amount)}</span></li>)}</ul>
        <Rows rows={[[t('pp.debits'), money(x.totals.debit)], [t('pp.credits'), money(x.totals.credit)]]} /></div>}
      {x.posting?.status !== 'POSTED' && !c.post && <p className="small muted" data-testid="pp-who-posts">{t('pp.whoPosts')}</p>}
      <div className="actions-row ff-actionbar">{c.post && x.posting?.status !== 'POSTED' && <button type="button" className="btn btn-primary pay-full" disabled={busy} aria-busy={busy || undefined} onClick={() => { step.setTyped('post'); run(() => settle.post(x.run.id), t('pp.postedNote')); }} data-testid="pp-post-btn">{busy ? t('pp.posting') : t('pp.post')}</button>}
        {x.posting?.status === 'POSTED' && <button type="button" className="btn btn-primary pay-full" onClick={() => go('pay')} data-testid="pp-next-pay">{t('pp.next')}</button>}</div></div>}
    {cur === 'pay' && <Pay x={x} t={t} said={setNote} />}
    {cur === 'payslips' && <Payslips x={x} t={t} said={setNote} />}
    </div>
  </section>);
}

function WageRuns({ t }) {
  const may = usePerms(); const q = useQuery({ queryKey: ['gl', 'pp-wage'], queryFn: () => settle.wageRuns({}), retry: false }); const { error, note, busy, run } = useGlRunner(); const g = guardOf(q, t('pp.wageRuns'), 'pay.posting.view'); if (g) return g;
  return (<div data-testid="pp-wage"><GlError error={error} />{note && <p className="mdm-banner" role="status">{note}</p>}
    {q.data.length > 0 && !may('pay.posting.post') && <p className="small muted" data-testid="pp-who-posts">{t('pp.whoPosts')}</p>}
    {q.data.length === 0 ? <EmptyState compact title={t('pp.noWage')} message={t('pp.noWageBody')} /> : <ul className="lp-list">{q.data.map((w) => <li key={w.id} className="mdm-panel pay-card" data-testid={`pp-wagerow-${w.id}`}><div className="pay-row"><strong>{w.docNo}</strong><PostingChip p={w.posting} t={t} /></div>
      <span className="small">{w.project} · {w.site} · {w.periodFrom} – {w.periodTo} · {t('pp.workers', { n: w.workers })} · {amt(w.net, t)} · {t('pp.paymentsPosted', { n: w.payments.posted, m: w.payments.n })}</span>
      {w.posting?.status !== 'POSTED' && may('pay.posting.post') && <div className="actions-row"><button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => settle.postWage(w.id), t('pp.postedNote'))} data-testid={`pp-wagepost-${w.id}`}>{t('pp.post')}</button></div>}</li>)}</ul>}</div>);
}

/** A transfer opened from its notification (`?transfer=`): the run it pays at the payment step, or the settlement it pays. */
function TransferLink({ id }) {
  const t = useT('pp'); const q = useQuery({ queryKey: ['gl', 'pp-tr', id], queryFn: () => settle.transfer(id), retry: false }); usePageTitle(t('pp.title'));
  const fnfId = q.data?.fnfId; useEffect(() => { if (fnfId) navigateTo(`/payroll/fnf?id=${fnfId}&tab=payment`, { force: true }); }, [fnfId]);
  if (q.data?.runId) return <RunWizard id={q.data.runId} initial="pay" />;
  return guardOf(q, t('pp.title'), 'pay.transfer.view', { title: t('pp.trNotFound'), body: t('pp.trNotFoundBody'), to: '/payroll/posting', back: t('pp.back') }) ?? null;
}

export function PostingPage() {
  const t = useT('pp'); usePageTitle(t('pp.title')); const sp = useSearch(); const id = Number(sp.get('run')) || null; const tid = Number(sp.get('transfer')) || null;
  const tab = useKept(sp, 'tab', () => 'staff', (v) => ['staff', 'wage'].includes(v));
  const lq = useQuery({ queryKey: ['gl', 'pp-runs'], queryFn: () => settle.runs({}), retry: false, enabled: !id && !tid });
  if (id) return <RunWizard id={id} />;
  if (tid) return <TransferLink id={tid} />;
  return (<section aria-labelledby="ppl-h" data-testid="pp-page" className="fin-page fin-masters pay-page"><PageHeader id="ppl-h" title={t('pp.title')} subtitle={t('pp.intro')} meta={<Link to="/payroll/fnf">{t('ff.title')}</Link>} />
    <Tabs tabs={[['staff', t('pp.staff')], ['wage', t('pp.wageRuns')]]} tab={tab.value} setTab={tab.setTyped} label={t('pp.title')} prefix="pp-tab" />
    <div id="pp-tab-panel" role="tabpanel" aria-labelledby={`pp-tab-${tab.value}`}>
    {tab.value === 'wage' ? <WageRuns t={t} /> : (guardOf(lq, t('pp.runs'), 'pay.posting.view') ?? (lq.data.length === 0 ? <EmptyState compact title={t('pp.noRuns')} message={t('pp.noRunsBody')} action={<Link to="/payroll/runs">{t('pp.toRuns')}</Link>} /> : <>
      <p className="small" role="status" data-testid="pp-scope">{t('pp.scope', { n: lq.data.length, unposted: lq.data.filter((r) => r.posting?.status !== 'POSTED').length })}</p>
      <ul className="lp-list" data-testid="pp-runs">{lq.data.map((r) => <li key={r.id} className="mdm-panel pay-card" data-testid={`pp-runrow-${r.id}`}>
        <Link to={`/payroll/posting?run=${r.id}`} className="pay-open"><span className="pay-row"><strong>{r.docNo} · {r.period}</strong><PostingChip p={r.posting} t={t} /></span>
          <span className="small">{t('pp.rowLine', { n: r.employees, paid: r.paid, transfer: r.inTransfer, held: r.held, slips: r.payslips, sent: r.payslipsSent })} · {amt(r.net, t)}</span></Link></li>)}</ul></>))}
    </div>
  </section>);
}

// ================================================================ Full & Final Settlement
/** One component of the settlement with its working. */
const Comp = ({ k }) => <li className="pay-divided" data-testid={`ff-c-${k.code}`}><div className="pay-row"><span><Truncate text={k.label} /></span><span className="num">{k.type === 'DEDUCTION' ? '−' : ''}{money(k.amount)}</span></div><span className="small muted">{k.working}</span></li>;

function FnfObject({ id }) {
  // the tabs' forms read the finance and payroll-file texts: loaded with the page, so a first tab change does not suspend it and lose the focus
  useT('fin'); useT('ps');
  const t = useT('pp'); const sp = useSearch(); const q = useQuery({ queryKey: ['gl', 'ff', id], queryFn: () => settle.fnf(id), retry: false }); const { error, note, setNote, busy, run } = useGlRunner(); const fl = useFile(); const [asking, setAsking] = useState(false); usePageTitle(t('ff.title'));
  const tab = useKept(sp, 'tab', () => 'details', (v) => TABS.includes(v));
  const g = guardOf(q, t('ff.title'), 'pay.fnf.view', missingOf(t, 'ff')); if (g) return g; const x = q.data; const c = x.can;
  const earn = x.components.filter((k) => k.type === 'EARNING'); const ded = x.components.filter((k) => k.type === 'DEDUCTION'); const info = x.components.filter((k) => k.type === 'EMPLOYER' || k.type === 'INFO');
  const acts = c.compute || c.submit || c.amend || c.pay || c.print || c.relieving || (c.approve && c.taskId);
  return (<section aria-labelledby="ff-h" data-testid="ff-object" data-status={x.status} className="fin-page fin-masters pay-page">
    <PageHeader id="ff-h" title={`${x.docNo} · ${x.employee}`} subtitle={[x.designation, x.department].filter(Boolean).join(' · ')} meta={<><StatusBadge status={TONE[x.status] ?? 'CANCELLED'} label={x.statusLabel} /> <StatusBadge status={x.payStatus === 'PAID' ? 'APPROVED' : 'DRAFT'} label={`${x.payStatusLabel}${x.late ? ` · ${t('ff.late')}` : ''}`} /></>} />
    <p className="actions-row"><Link to="/payroll/fnf">{t('ff.back')}</Link></p><GlError error={asking ? null : error} />{note && <p className="mdm-banner" role="status" data-testid="ff-note">{note}</p>}
    {!acts && <p className="muted small" data-testid="ff-readonly">{t(x.status === 'SUBMITTED' ? 'ff.readOnlyWaiting' : 'ff.readOnly')}</p>}
    <KpiRow label={t('ff.facts')}><KpiTile label={t('ff.net')} value={x.net == null ? t('pp.masked') : x.net < 0 ? `${money(-x.net)} ${t('ff.toRecover')}` : money(x.net)} amount={Math.abs(x.net ?? 0)} kind="money" valueTestid="ff-net" /><KpiTile label={t('ff.lwd')} value={x.lastWorkingDay} /><KpiTile label={t('ff.payBy')} value={x.dueDate ?? '—'} valueTestid="ff-due" /><KpiTile label={t('ff.tds')} value={amt(x.tds, t)} /></KpiRow>
    {x.blockers.length > 0 && <div className="mdm-banner" role="alert" data-testid="ff-blockers"><p>{t('ff.blocked')}</p><ul>{x.blockers.map((b) => <li key={b}>{b}</li>)}</ul></div>}
    <Tabs tabs={TABS.map((k) => [k, t(`ff.tab.${k}`)])} tab={tab.value} setTab={(k) => { setNote(null); tab.setTyped(k); }} label={t('ff.title')} prefix="ff-tab" />
    <div id="ff-tab-panel" role="tabpanel" aria-labelledby={`ff-tab-${tab.value}`}>
    {tab.value === 'details' && <div data-testid="ff-details">
      {x.working && <div className="mdm-panel"><Rows rows={[[t('ff.joined'), x.doj], [t('ff.service'), x.working.gratuity ? t('ff.serviceLine', { y: x.working.gratuity.service.years, m: x.working.gratuity.service.months, d: x.working.gratuity.service.days, n: x.working.gratuity.countedYears }) : null], [t('ff.monthly'), x.working.monthly ? t('ff.monthlyLine', { g: money(x.working.monthly.gross), b: money(x.working.monthly.basicDa) }) : null], [t('ff.lastSalary'), x.working.lastSalaryPeriods.length ? x.working.lastSalaryPeriods.join(', ') : t('ff.paidByRun')], [t('ff.taxLine'), x.working.tax ? `${x.working.tax.regime} · ${money(x.working.tax.yearTaxable)}` : null]]} /></div>}
      {x.working == null ? <p className="muted small" data-testid="ff-masked">{t('ff.componentsHidden')}</p> : x.components.length === 0 ? <p className="muted small" data-testid="ff-not-computed">{t('ff.notComputed')}</p> : <>
        <div className="mdm-panel"><h2>{t('ff.earnings')}</h2><ul className="lp-list">{earn.map((k) => <Comp key={k.code} k={k} />)}</ul><Rows rows={[[t('ff.gross'), amt(x.gross, t)]]} /></div>
        <div className="mdm-panel"><h2>{t('ff.deductions')}</h2><ul className="lp-list">{ded.map((k) => <Comp key={k.code} k={k} />)}</ul><Rows rows={[[t('ff.totalDed'), amt(x.deductions, t)]]} /></div>
        {info.length > 0 && <div className="mdm-panel"><h2>{t('ff.notes')}</h2><ul className="lp-list">{info.map((k) => <Comp key={k.code} k={k} />)}</ul></div>}</>}
    </div>}
    {tab.value === 'adjust' && <Adjustments x={x} t={t} onReload={() => q.refetch()} said={setNote} />}
    {tab.value === 'approvals' && <><Decide x={x} run={run} busy={busy} t={t} p="ff" testid="ff-decide" /><div className="mdm-panel"><h2>{t('ff.history')}</h2>{(x.history?.approvals ?? []).length === 0 ? <p className="small">{t('ff.noHistory')}</p> : <ul className="lp-list">{x.history.approvals.map((h, i) => <li key={i} className="pay-line">{String(h.at).slice(0, 16).replace('T', ' ')} · {h.actor} · {h.event}{h.comment ? ` · ${h.comment}` : ''}</li>)}</ul>}</div></>}
    {tab.value === 'payment' && <div data-testid="ff-payment">
      {c.pay && <FnfPay x={x} t={t} said={setNote} />}
      {!c.pay && x.status === 'APPROVED' && x.payStatus === 'UNPAID' && <p className="small muted" data-testid="ff-who-pays">{t('pp.whoPrepares')}</p>}
      {x.transfers.length === 0 ? <EmptyState compact title={t('pp.noTransfers')} message={t(x.status === 'APPROVED' ? 'pp.noTransfersBody' : 'ff.noPayBody')} /> : <ul className="lp-list">{x.transfers.map((tr) => <Transfer key={tr.id} tr={tr} t={t} said={setNote} />)}</ul>}
    </div>}
    {tab.value === 'related' && <div className="mdm-panel" data-testid="ff-related"><Rows rows={[[t('ff.separation'), `${x.separation} (${x.separationType})`], [t('ff.posting'), x.posting ? `${t(`pp.ps.${x.posting.status}`)}${x.posting.voucher ? ` · ${x.posting.voucher}` : ''}` : t('pp.notPosted')], [t('ff.relieving'), x.relievingIssued ? t('ff.issued') : t('ff.notIssued')], [t('ff.amends'), x.amendsId ? <Link to={`/payroll/fnf?id=${x.amendsId}`}>{`#${x.amendsId}`}</Link> : null]]} />
      <div className="actions-row">{c.relieving && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => settle.letter(x.separationId), t('ff.letterIssued'))} data-testid="ff-relieving">{t('ff.issueRelieving')}</button>}<Link to={`/exit/separation?id=${x.separationId}`}>{t('ff.openSeparation')}</Link></div></div>}
    </div>
    {asking && <AskPanel title={t('ff.amendOf', { doc: x.docNo })} question={t('ff.whyAmend')} needReason reasonError={t('ff.vReason')} reasonMax={500} confirm={t('ff.amend')} busy={busy} serverError={error} testid="ff-amend-ask" onClose={() => setAsking(false)} onConfirm={({ reason }) => run(() => settle.fnfAct(x.id, 'amend', { reason }), t('ff.amended')).then((y) => y && navigateTo(`/payroll/fnf?id=${y.id}`))} />}
    {(c.compute || c.submit || c.amend || c.print) && <div className="actions-row ff-actionbar">
      {c.compute && <button type="button" className="btn" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => settle.fnfAct(x.id, 'compute'), t('ff.recomputed'))} data-testid="ff-compute">{t('ff.compute')}</button>}
      {c.submit && <button type="button" className="btn btn-primary" disabled={busy || x.blockers.length > 0} aria-describedby={x.blockers.length ? 'ff-submit-why' : undefined} onClick={() => run(() => settle.fnfAct(x.id, 'submit'), t('ff.sent'))} data-testid="ff-submit">{t('ff.submit')}</button>}
      {c.amend && !asking && <button type="button" className="btn" disabled={busy} onClick={() => setAsking(true)} data-testid="ff-amend">{t('ff.amend')}</button>}
      {c.print && <FileButton f={fl} path={`/fnf/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('ff.statement')} testid="ff-print" />}
      {c.submit && x.blockers.length > 0 && <span className="small muted" id="ff-submit-why">{t('ff.submitWaits')}</span>}
    </div>}<FileError f={fl} testid="ff-file-error" /></section>);
}

// The forms of the settlement (kept with its object page: the adjustments and the payment).
/** The adjustments of a draft or returned settlement: each with its description, kind, amount and reason, checked before sending; saving computes again. */
const Adjustments = function Adjustments({ x, t, onReload, said }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const [adj, setAdj] = useState(null); const list = adj ?? x.adjustments.map((a) => ({ ...a, amount: String(a.amount) }));
  const edit = (i, k) => (e) => setAdj(list.map((y, j) => (j === i ? { ...y, [k]: e.target.value } : y)));
  if (!x.can.compute) return (<div className="mdm-panel" data-testid="ff-adjust"><h2>{t('ff.adjustments')}</h2>{x.adjustments.length === 0 ? <p className="small">{t('ff.noAdj')}</p>
    : <ul className="lp-list">{x.adjustments.map((a, i) => <li key={i} className="pay-line"><span>{a.label} · {t(a.type === 'EARNING' ? 'ff.earning' : 'ff.deduction')}<br /><span className="small muted">{a.reason}</span></span><span className="num">{a.type === 'DEDUCTION' ? '−' : ''}{money(a.amount)}</span></li>)}</ul>}
    <p className="small muted" data-testid="ff-adjust-readonly">{t('ff.adjustReadOnly')}</p></div>);
  const save = (e) => {
    e.preventDefault(); const problems = {};
    list.forEach((a, i) => { problems[`l${i}`] = (a.label.trim().length < 2 && t('ff.vLabel')); problems[`a${i}`] = (!(RUPEES.test(String(a.amount).trim()) && Number(a.amount) > 0) && t('ff.vAmount')); problems[`r${i}`] = (a.reason.trim().length < 5 && t('ff.vReason')); });
    if (!check(setError, problems, summary(tf))) return;
    run(() => settle.updateFnf(x.id, { version: x.version, adjustments: list.map((a) => ({ label: a.label.trim(), type: a.type, amount: Number(a.amount), reason: a.reason.trim() })) })).then((r) => { if (r) { setAdj(null); said(t('ff.saved')); } });
  };
  // the server's messages are adjustments.N.label …: shown at that adjustment's field
  const shown = fold(error, (k) => { const m = /^adjustments\.(\d+)\.(\w+)$/.exec(k); return m ? `${{ label: 'l', type: 'k', amount: 'a', reason: 'r' }[m[2]] ?? 'l'}${m[1]}` : k; });
  const labels = Object.fromEntries(list.flatMap((_, i) => [[`l${i}`, `${i + 1} · ${t('ff.label')}`], [`k${i}`, `${i + 1} · ${t('ff.kind')}`], [`a${i}`, `${i + 1} · ${t('ff.amount')}`], [`r${i}`, `${i + 1} · ${t('ff.reason')}`]]));
  return (<form className="mdm-panel" onSubmit={save} noValidate aria-labelledby="ff-adjust-h" data-testid="ff-adjust"><h2 id="ff-adjust-h">{t('ff.adjustments')}</h2>
    <FormErrors error={shown} labels={labels} testid="ff-adjust-errors" action={error?.status === 409 ? <button type="button" className="btn" onClick={() => { setError(null); onReload(); }} data-testid="ff-reload">{t('ff.reload')}</button> : null} />
    {list.length === 0 && <p className="small">{t('ff.noAdj')}</p>}
    {list.map((a, i) => <fieldset key={i} className="pay-divided" data-testid={`ff-adj-${i}`}><legend className="small">{t('ff.adjN', { n: i + 1 })}</legend><div className="form-grid">
      <Field label={`${t('ff.label')} *`} name={`l${i}`} error={shown}><input name={`l${i}`} value={a.label} maxLength={80} onChange={edit(i, 'label')} data-testid={`ff-label-${i}`} /></Field>
      <Field label={t('ff.kind')} name={`k${i}`} error={shown}><select name={`k${i}`} value={a.type} onChange={edit(i, 'type')} data-testid={`ff-kind-${i}`}><option value="EARNING">{t('ff.earning')}</option><option value="DEDUCTION">{t('ff.deduction')}</option></select></Field>
      <Field label={`${t('ff.amount')} (₹) *`} name={`a${i}`} error={shown}><input name={`a${i}`} inputMode="decimal" value={a.amount} onChange={edit(i, 'amount')} data-testid={`ff-amount-${i}`} /></Field>
      <Field label={`${t('ff.reason')} *`} name={`r${i}`} error={shown} hint={t('ff.uReason')}><input name={`r${i}`} value={a.reason} maxLength={500} onChange={edit(i, 'reason')} data-testid={`ff-reason-${i}`} /></Field></div>
      <button type="button" className="btn" onClick={() => setAdj(list.filter((_, k) => k !== i))} aria-label={t('ff.removeN', { n: i + 1 })} data-testid={`ff-remove-${i}`}>{t('ff.remove')}</button></fieldset>)}
    <div className="actions-row ff-actionbar"><button type="button" className="btn" onClick={() => setAdj([...list, { label: '', type: 'EARNING', amount: '', reason: '' }])} data-testid="ff-add">{t('ff.add')}</button>
      <button type="submit" className="btn btn-primary" disabled={busy || !adj} aria-busy={busy || undefined} data-testid="ff-save">{busy ? t('ff.saving') : t('ff.saveAdj')}</button></div></form>);
};

const FnfPay = function FnfPay({ x, t, said }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const [pay, setPay] = useState({ bankAccountId: '', payDate: istToday() });
  const bq = useQuery({ queryKey: ['gl', 'pp-banks'], queryFn: () => settle.banks(), retry: false }); const g = guardOf(bq, t('pp.bank'), 'pay.transfer.view'); if (g) return g;
  if (bq.data.length === 0) return <p className="small" data-testid="pp-no-bank">{t('pp.noBank')}</p>;
  const bank = pay.bankAccountId || String(bq.data[0].id);
  const go = (e) => {
    e.preventDefault();
    if (!check(setError, { bankAccountId: !bank && t('pp.v.bank'), payDate: (!dateOk(pay.payDate) && t('pp.v.date')) || (pay.payDate < istToday() && t('pp.v.valueDate')) }, summary(tf))) return;
    run(() => settle.createTransfer({ fnfId: x.id, bankAccountId: Number(bank), payDate: pay.payDate, mode: 'NEFT' })).then((r) => r && said(t('pp.prepared')));
  };
  const shown = fold(error, (k) => (k === 'fnfId' || k === 'runId' ? 'bankAccountId' : k));
  return (<form className="mdm-panel" onSubmit={go} noValidate aria-labelledby="ff-pay-h" data-testid="ff-pay-form"><h2 id="ff-pay-h">{t('ff.payTitle')}</h2>
    <FormErrors error={shown} labels={{ bankAccountId: t('pp.bank'), payDate: t('pp.payDate'), mode: t('pp.mode') }} testid="ff-pay-errors" />
    <div className="form-grid">
      <Field label={`${t('pp.bank')} *`} name="bankAccountId" error={shown}><select name="bankAccountId" value={bank} onChange={(e) => setPay({ ...pay, bankAccountId: e.target.value })} data-testid="ff-bank">{bq.data.map((b) => <option key={b.id} value={b.id}>{b.name} {b.account}</option>)}</select></Field>
      <Field label={`${t('pp.payDate')} *`} name="payDate" error={shown} hint={t('ff.uPayDate', { d: x.dueDate ?? '—' })}><input type="date" name="payDate" min={istToday()} value={pay.payDate} onChange={(e) => setPay({ ...pay, payDate: e.target.value })} data-testid="ff-paydate" /></Field></div>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="ff-pay">{busy ? t('pp.preparing') : t('ff.pay', { a: money(x.payable ?? 0) })}</button></div></form>);
};

export function FnfPage() {
  const t = useT('pp'); usePageTitle(t('ff.title')); const may = usePerms(); const fl = useFile(); const sp = useSearch(); const id = Number(sp.get('id')) || null; const { error, note, busy, run } = useGlRunner();
  const cq = useQuery({ queryKey: ['gl', 'ff-cand'], queryFn: () => settle.candidates(), retry: false, enabled: !id }); const lq = useQuery({ queryKey: ['gl', 'ff-list'], queryFn: () => settle.fnfList({ pageSize: 50 }), retry: false, enabled: !id });
  if (id) return <FnfObject id={id} />;
  const g = guardOf(lq, t('ff.title'), 'pay.fnf.view'); const rows = lq.data?.data ?? []; const maker = may('pay.fnf.create');
  return (<section aria-labelledby="ffl-h" data-testid="ff-page" className="fin-page fin-masters pay-page"><PageHeader id="ffl-h" title={t('ff.title')} subtitle={t('ff.intro')} meta={<Link to="/payroll/posting">{t('pp.title')}</Link>} />
    <GlError error={error} />{note && <p className="mdm-banner" role="status">{note}</p>}
    {g ?? <>{(cq.data ?? []).length > 0 && <div className="mdm-panel" data-testid="ff-candidates"><h2>{t('ff.candidates')}</h2>{!maker && <p className="small muted" data-testid="ff-who-prepares">{t('ff.whoPrepares')}</p>}<ul className="lp-list">{cq.data.map((s) => <li key={s.separationId} className="pay-line"><span className="pay-grow">{s.employee}<br /><span className="small">{s.separation} · {t('ff.lwd')} {s.lastWorkingDay}</span></span>
        {maker && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => settle.createFnf({ separationId: s.separationId }), t('ff.drafted')).then((r) => r && navigateTo(`/payroll/fnf?id=${r.id}`))} aria-label={t('ff.startOf', { e: s.employee })} data-testid={`ff-start-${s.separationId}`}>{t('ff.start')}</button>}</li>)}</ul></div>}
      <KpiRow label={t('ff.summary')}><KpiTile label={t('ff.open')} value={String(rows.filter((r) => ['DRAFT', 'RETURNED', 'SUBMITTED'].includes(r.status)).length)} /><KpiTile label={t('ff.toPayN')} value={String(rows.filter((r) => r.status === 'APPROVED' && ['UNPAID', 'IN_TRANSFER'].includes(r.payStatus)).length)} /><KpiTile label={t('ff.lateN')} value={String(rows.filter((r) => r.late).length)} /></KpiRow>
      {rows.length === 0 ? <EmptyState compact title={t('ff.none')} message={t('ff.noneBody')} /> : <ul className="lp-list" data-testid="ff-list">{rows.map((f) => <li key={f.id} className="mdm-panel pay-card"><Link to={`/payroll/fnf?id=${f.id}`} className="pay-open" data-testid={`ff-row-${f.id}`}>
        <span className="pay-row"><strong>{f.docNo} · <Truncate text={f.employee} /></strong><StatusBadge status={TONE[f.status] ?? 'CANCELLED'} label={f.statusLabel} /></span><span className="small">{t('ff.lwd')} {f.lastWorkingDay} · {t('ff.payBy')} {f.dueDate ?? '—'} · {f.payStatusLabel}{f.late ? ` · ${t('ff.late')}` : ''} · {amt(f.net, t)}</span></Link></li>)}</ul>}
      {rows.length > 0 && may('pay.fnf.export') && <div className="actions-row"><FileButton f={fl} path="/fnf/export" name="full-and-final.csv" label={t('ff.export')} testid="ff-export" /></div>}<FileError f={fl} testid="ff-file-error" /></>}
  </section>);
}

// ================================================================ My Payslips (self-service)
export function MyPayslipsPage() {
  const t = useT('pp'); usePageTitle(t('my.title')); const sp = useSearch(); const fl = useFile(); const q = useQuery({ queryKey: ['gl', 'my-slips'], queryFn: () => settle.mine(), retry: false });
  const fy = useKept(sp, 'fy', () => '', (v) => v === '' || fyCodeOk(v));
  const g = unavailableOf(q, t('my.unlinked')) ?? guardOf(q, t('my.title'), 'pay.payslip.own');
  const all = q.data?.rows ?? []; const years = [...new Set(all.map((p) => fyOfPeriod(p.period)))]; const rows = fy.value ? all.filter((p) => fyOfPeriod(p.period) === fy.value) : all;
  const total = Math.round(rows.reduce((a, p) => a + Math.round(Number(p.net) * 100), 0)) / 100;
  return (<section aria-labelledby="my-h" data-testid="my-slips" className="fin-page fin-masters pay-page"><PageHeader id="my-h" title={t('my.title')} subtitle={q.data?.employee ?? ''} />
    {g ?? <><p className="mdm-banner" role="note" data-testid="my-hint">{t('my.hint')}</p>
      {all.length === 0 ? <EmptyState compact title={t('my.none')} message={t('my.noneBody')} /> : <>
        <div className="form-grid"><label className="field"><span>{t('my.year')}</span><select name="fy" aria-describedby="my-fy-hint" value={fy.value} onChange={(e) => fy.setTyped(e.target.value)} data-testid="my-fy"><option value="">{t('my.allYears')}</option>{[...new Set([...years, ...(fy.value && !years.includes(fy.value) ? [fy.value] : [])])].map((y) => <option key={y} value={y}>{t('my.fyLabel', { fy: y })}</option>)}</select><span className="muted small" id="my-fy-hint">{t('my.u.year')}</span></label></div>
        <p className="small" role="status" data-testid="my-scope">{rows.length === 0 ? t('my.noneIn', { fy: fy.value }) : t(fy.value ? 'my.scopeFy' : 'my.scope', { n: rows.length, fy: fy.value, from: rows.at(-1).month, to: rows[0].month })}</p>
        {rows.length > 0 && <KpiRow label={t('my.totals')}><KpiTile label={t('my.count')} value={String(rows.length)} valueTestid="my-count" /><KpiTile label={t('my.netTotal')} value={money(total)} amount={total} kind="money" valueTestid="my-total" /></KpiRow>}
        <ul className="lp-list" aria-label={t('my.title')}>{rows.map((p) => <li key={p.id} className="mdm-panel pay-card" data-testid={`my-slip-${p.period}`}><div className="pay-row"><strong>{p.month}</strong><span className="num">{money(p.net)}</span></div>
          <span className="small">{p.run} · {p.lang === 'hi' ? 'हिन्दी' : translate('pp', 'settlePages.english')}{p.viewedAt ? ` · ${t('pp.viewedOn', { d: p.viewedAt.slice(0, 10) })}` : ''}</span>
          <FileButton f={fl} path={`/payslips/${p.id}/download`} name={`payslip-${p.period}.pdf`} label={t('my.downloadOf', { m: p.month })} testid={`my-download-${p.period}`} /></li>)}</ul>
        <FileError f={fl} testid="my-file-error" /></>}</>}
  </section>);
}
