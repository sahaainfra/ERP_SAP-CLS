import Truncate from '../../platform/design/Truncate.jsx';
import Tabs from './FinanceTabs.jsx';
import FinanceTable from './FinanceTable.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { JN_TONE, ap, gl, money, pm } from './api.js';
import { AskPanel, DownloadButton, DownloadError, GlError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';

// Part 23.04: the pages of payments — the payment proposal (a three-step form: the bank and the mode, the bills and advances to pay, the review), the payment run
// (the proposal as an object page: its lines, the approval with its evidence, the release with the bank file or the cheques, the bank's confirmation), the payments
// with the cheque register, and the company's bank accounts.
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const can = (session, p) => Boolean(session?.permissions?.includes(p));
const RUN_TONE = { NONE: 'DRAFT', RELEASED: 'IN_REVIEW', PART_CONFIRMED: 'IN_REVIEW', CONFIRMED: 'APPROVED' };
const PAY_TONE = { PENDING: 'IN_REVIEW', PAID: 'APPROVED', FAILED: 'REJECTED', CANCELLED: 'CANCELLED' };
// P653/P654: a proposal or a payment that does not exist (404) says so with the way back to its list; only a refusal (403) is a missing right
const guardOf = (q, what, permission, missing) => (q.error?.status === 403 || (q.error?.status === 404 && !missing) ? <NoPermission what={what} permission={permission} /> : q.error?.status === 404 ? <div data-testid={missing.testid}><EmptyState title={missing.title} message={missing.body} action={<Link className="btn" to={missing.to}>{what}</Link>} /></div> : q.isPending ? <Skeleton label={what} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : null);
const AMOUNT = /^\d+(\.\d{1,2})?$/;
const summary = (t) => (n) => t('masters.v.summary', { n });
// P654: Left and Right (and Home, End) move between the tabs, as on the other finance pages; the targets are 44 px (fin-masters)

// ---- the proposal form (FR-01): the bank and the mode, the lines, the review ----
function ProposalForm({ existing }) {
  const t = useT('fin'); const session = useSession();
  const [f, setF] = useState(() => ({ bankAccountId: existing ? String(existing.bankAccountId) : '', payMode: existing?.payMode ?? 'NEFT', payDate: existing?.payDate ?? today(), purpose: existing?.purpose ?? '' }));
  const [step, setStep] = useState(1);
  const [filt, setFilt] = useState({ dueBy: '', msmeOnly: false });
  const [sel, setSel] = useState(() => Object.fromEntries((existing?.lines ?? []).filter((l) => l.status === 'PROPOSED').map((l) => [l.kind === 'BILL' ? `b${l.billId}` : l.kind === 'ADVANCE' ? `a${l.advanceId}` : `o${l.lineNo}`, { kind: l.kind, billId: l.billId, advanceId: l.advanceId, partnerId: l.partnerId, payee: l.payee, ref: l.billDoc ?? l.advanceDoc ?? l.purpose, amount: String(l.amount), purpose: l.purpose ?? '' }])));
  const [oa, setOa] = useState({ partnerId: '', projectId: '', amount: '', purpose: '' });
  const cand = useQuery({ queryKey: ['gl', 'pm-cand', filt, existing?.id], queryFn: () => pm.candidates({ dueBy: filt.dueBy || undefined, msmeOnly: filt.msmeOnly ? '1' : undefined, exceptProposal: existing?.id }), retry: false });
  const partners = useQuery({ queryKey: ['gl', 'ap-partners'], queryFn: ap.partners, retry: false });
  const opt = useQuery({ queryKey: ['gl', 'options'], queryFn: gl.options, retry: false });
  const { error, setError, busy, run } = useGlRunner(); const made = useRef(null);
  const lines = Object.values(sel); const total = lines.reduce((a, l) => a + (Number(l.amount) || 0), 0);
  // the step of the first problem: the bank, mode, date and purpose are step 1, the amounts picked step 2, what the server says of a line step 3
  const stepOf = (fields) => (Object.keys(fields ?? {}).some((k) => ['bankAccountId', 'payMode', 'payDate', 'purpose'].includes(k)) ? 1 : Object.keys(fields ?? {}).some((k) => k.startsWith('amount-') || k === 'lines') ? 2 : 3);
  useEffect(() => { if (error?.fields && Object.keys(error.fields).length) setStep(stepOf(error.fields)); }, [error]);
  if (cand.error?.status === 403) return <NoPermission what={t('pm.new')} permission="fin.proposal.create" />;
  if (cand.isPending) return <Skeleton label={t('pm.new')} rows={5} />;
  if (cand.isError) return <ErrorState error={cand.error} onRetry={cand.refetch} />;
  const c = cand.data; const bank = c.banks.find((b) => String(b.id) === f.bankAccountId);
  const band = total > c.limits.cfo ? 'DIR' : total > c.limits.accmgr ? 'CFO' : 'ACCMGR';
  const fe = error?.fields ?? {}; const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const toggle = (k, v) => setSel((s) => { const n = { ...s }; if (n[k]) delete n[k]; else n[k] = v; return n; });
  const body = () => ({ bankAccountId: Number(f.bankAccountId), payMode: f.payMode, payDate: f.payDate, purpose: f.purpose || undefined, lines: lines.map((l) => ({ kind: l.kind, ...(l.billId ? { billId: l.billId } : {}), ...(l.advanceId ? { advanceId: l.advanceId } : {}), ...(l.kind === 'ON_ACCOUNT' ? { partnerId: l.partnerId, projectId: l.projectId ?? null } : {}), amount: l.amount, ...(l.purpose ? { purpose: l.purpose } : {}) })), total: total.toFixed(2) });
  // P653: the proposal is checked before it is sent (it was a Save that stayed disabled with no word why): the summary lists each problem, moves to
  // its step and its field; what was typed and picked is kept. A second click while saving, or a send that failed after the draft was made, makes no second draft.
  const keys = Object.keys(sel);
  const problems = () => ({ bankAccountId: !f.bankAccountId && t('pmx.v.bank'), payDate: (!f.payDate || f.payDate < today()) && t('pmx.v.date'), lines: lines.length === 0 && t('pmx.v.lines'),
    ...Object.fromEntries(lines.map((l, i) => [`amount-${keys[i]}`, !(AMOUNT.test(String(l.amount).trim()) && Number(l.amount) > 0) && t('apx.v.amount')])) });
  const labels = { bankAccountId: t('pm.bank'), payDate: t('pm.payDate'), purpose: t('pm.purpose'), payMode: t('pm.mode'), lines: t('jn.lines'), ...Object.fromEntries(lines.map((l, i) => [`amount-${keys[i]}`, `${t('jn.line', { n: i + 1 })} · ${l.ref ?? l.payee}`])), ...Object.fromEntries(Object.keys(fe).filter((k) => k.startsWith('lines.')).map((k) => [k, t('jn.line', { n: Number(k.split('.')[1]) + 1 })])) };
  const save = async (submit) => {
    if (busy) return;
    const pr = problems(); if (!check(setError, pr, summary(t))) { setStep(stepOf(Object.fromEntries(Object.entries(pr).filter(([, m]) => m)))); return; }
    const r = await run(async () => { const x = made.current ?? (existing ? await pm.update(existing.id, { ...body(), version: existing.version }) : await pm.create(body())); made.current = x; if (submit) await pm.act(x.id, 'submit'); return x; }, submit ? t('jn.submitted') : t('jn.saved'));
    if (r) navigateTo(`/finance/payment-proposals?id=${r.id}`);
  };
  const lineErr = (i, k) => fe[`lines.${i}.${k}`];
  return (
    <form className="mdm-panel" data-testid="pm-form" onSubmit={(e) => { e.preventDefault(); save(false); }} noValidate>
      <Tabs panelId={null} tabs={[[1, `1 · ${t('pm.step1')}`], [2, `2 · ${t('pm.step2')}`], [3, `3 · ${t('pm.step3')}`]]} tab={step} setTab={setStep} label={t('pm.new')} prefix="pm-step" />
      <FormErrors error={error} labels={labels} testid="pm-form-errors" />
      {step === 1 && <div className="form-grid">
        <Field label={t('pm.bank')} name="bankAccountId" error={error}><select className="fin-control" name="bankAccountId" value={f.bankAccountId} onChange={set('bankAccountId')} data-testid="pm-bank"><option value="">—</option>{c.banks.map((b) => <option key={b.id} value={b.id}>{b.name} {b.account}</option>)}</select></Field>
        <Field label={t('pm.mode')} name="payMode" error={error}><select className="fin-control" name="payMode" value={f.payMode} onChange={set('payMode')} data-testid="pm-mode">{['NEFT', 'RTGS', 'IMPS', 'CHEQUE'].map((m) => <option key={m} value={m}>{t(`pm.m.${m}`)}</option>)}</select></Field>
        <Field label={t('pm.payDate')} name="payDate" error={error}><input className="fin-control" type="date" name="payDate" value={f.payDate} min={today()} onChange={set('payDate')} data-testid="pm-date" /></Field>
        <Field label={t('pm.purpose')} name="purpose" error={error}><input className="fin-control" name="purpose" value={f.purpose} onChange={set('purpose')} maxLength={300} data-testid="pm-purpose" /></Field>
        {bank && <p className="muted" data-testid="pm-bank-facts">{t('pm.bookBalance')} {money(bank.balance)}{f.payMode === 'CHEQUE' ? ` · ${t('pm.chequesLeft', { n: bank.chequesLeft })}` : ''}</p>}
        {c.banks.length === 0 && <EmptyState compact title={t('pm.noBank')} message={t('pm.noBankBody')} />}
        <p className="muted">{t('pm.modeRules', { rtgs: money(c.limits.rtgsMin), imps: money(c.limits.impsMax) })}</p>
      </div>}
      {step === 2 && <div data-testid="pm-candidates">
        <div className="form-grid">
          <Field label={t('pm.dueBy')} name="dueBy" error={null}><input className="fin-control" type="date" name="dueBy" value={filt.dueBy} onChange={(e) => setFilt({ ...filt, dueBy: e.target.value })} /></Field>
          <label className="pe-check"><input type="checkbox" name="msmeOnly" checked={filt.msmeOnly} onChange={(e) => setFilt({ ...filt, msmeOnly: e.target.checked })} />{t('pm.msmeOnly')}</label>
        </div>
        <h2>{t('py.bills')}</h2>
        {c.bills.length === 0 ? <EmptyState compact title={t('pm.noBills')} message={t('pm.noBillsBody')} /> : <ul className="lp-list" aria-label={t('py.bills')}>{c.bills.map((b) => { const k = `b${b.billId}`; const on = Boolean(sel[k]); const off = Boolean(b.blocked || (f.payMode !== 'CHEQUE' && b.bankProblem)); return (
          <li key={k} data-testid="pm-cand-bill" className="pm-row">
            <label className="pm-tick-box"><input type="checkbox" aria-label={`${b.docNo} ${b.payee}`} checked={on} disabled={off && !on} onChange={() => toggle(k, { kind: 'BILL', billId: b.billId, partnerId: b.partnerId, payee: b.payee, ref: b.docNo, amount: String(b.left) })} className="pm-tick" data-testid={`pm-pick-${b.billId}`} /></label>
            <span className="pm-row-main"><strong>{b.payee}</strong> · {b.docNo}{b.billNo ? ` (${b.billNo})` : ''}<br /><span className="muted small">{t('ap.due')} {b.msmeDue ?? b.dueDate}{b.msme ? " " + t('paymentPages.msme') : ''}{b.overdue ? ` · ${t('py.overdue')}` : ''}{b.bank ? ` · ${b.bank}` : ''}</span>{(b.blocked || b.bankProblem) && <><br /><span className="small" role="note">{b.blocked ?? b.bankProblem}</span></>}</span>
            <span className="num">{money(b.left)}</span>
            {on && <Field label={t('pm.amountFor', { ref: b.docNo })} name={`amount-${k}`} error={error}><input className="fin-control fin-amount-input" inputMode="decimal" name={`amount-${k}`} value={sel[k].amount} onChange={(e) => setSel({ ...sel, [k]: { ...sel[k], amount: e.target.value } })} data-testid={`pm-amount-${b.billId}`} /></Field>}
          </li>); })}</ul>}
        <h2>{t('pm.advances')}</h2>
        {c.advances.length === 0 ? <p className="muted">{t('pm.noAdvances')}</p> : <ul className="lp-list" aria-label={t('pm.advances')}>{c.advances.map((a) => { const k = `a${a.advanceId}`; const on = Boolean(sel[k]); return (
          <li key={k} className="pm-row">
            <label className="pm-tick-box"><input type="checkbox" aria-label={`${a.docNo} ${a.payee}`} checked={on} disabled={Boolean(a.blocked) && !on} onChange={() => toggle(k, { kind: 'ADVANCE', advanceId: a.advanceId, partnerId: a.partnerId, payee: a.payee, ref: a.docNo, amount: String(a.left) })} className="pm-tick" /></label>
            <span className="pm-row-main"><strong>{a.payee}</strong> · {a.docNo} · {a.type}{a.blocked ? <><br /><span className="small">{a.blocked}</span></> : null}</span><span className="num">{money(a.left)}</span>
            {on && <Field label={t('pm.amountFor', { ref: a.docNo })} name={`amount-${k}`} error={error}><input className="fin-control fin-amount-input" inputMode="decimal" name={`amount-${k}`} value={sel[k].amount} onChange={(e) => setSel({ ...sel, [k]: { ...sel[k], amount: e.target.value } })} /></Field>}
          </li>); })}</ul>}
        <h2>{t('pm.onAccount')}</h2>
        <div className="form-grid">
          <Field label={t('pm.payee')} name="oaPartner" error={null}><select className="fin-control" name="oaPartner" value={oa.partnerId} onChange={(e) => setOa({ ...oa, partnerId: e.target.value })}><option value="">—</option>{(partners.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
          <Field label={t('ap.project')} name="oaProject" error={null}><select className="fin-control" name="oaProject" value={oa.projectId} onChange={(e) => setOa({ ...oa, projectId: e.target.value })}><option value="">—</option>{(opt.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
          <Field label={t('pm.amount')} name="oaAmount" error={null}><input className="fin-control" inputMode="decimal" name="oaAmount" value={oa.amount} onChange={(e) => setOa({ ...oa, amount: e.target.value })} /></Field>
          <Field label={t('pm.purpose')} name="oaPurpose" error={null}><input className="fin-control" name="oaPurpose" value={oa.purpose} onChange={(e) => setOa({ ...oa, purpose: e.target.value })} maxLength={200} /></Field>
        </div>
        <div className="actions-row"><button type="button" className="btn fin-control" disabled={!oa.partnerId || !(Number(oa.amount) > 0) || oa.purpose.trim().length < 3} onClick={() => { const p = partners.data.find((x) => String(x.id) === oa.partnerId); setSel({ ...sel, [`o${Date.now()}`]: { kind: 'ON_ACCOUNT', partnerId: Number(oa.partnerId), projectId: oa.projectId ? Number(oa.projectId) : null, payee: p?.name, ref: oa.purpose, amount: oa.amount, purpose: oa.purpose } }); setOa({ partnerId: '', projectId: '', amount: '', purpose: '' }); }}>{t('pm.addOnAccount')}</button></div>
      </div>}
      {step === 3 && <div data-testid="pm-review">
        {lines.length === 0 ? <EmptyState compact title={t('pm.noLines')} message={t('pm.noLinesBody')} /> : <div className="table-scroll"><table className="data-table" aria-label={t('jn.lines')}><thead><tr><th scope="col">#</th><th scope="col">{t('pm.payee')}</th><th scope="col">{t('pm.for')}</th><th scope="col" className="num">{t('pm.amount')}</th><th scope="col"><span className="sr-only">{t('pm.remove')}</span></th></tr></thead>
          <tbody>{Object.entries(sel).map(([k, l], i) => <tr key={k} data-testid="pm-review-line"><td data-label="#">{i + 1}</td><td data-label={t('pm.payee')}><Truncate text={l.payee} />{lineErr(i, 'partnerId') || lineErr(i, 'billId') || lineErr(i, 'amount') ? <><br /><span className="small" role="alert">{lineErr(i, 'partnerId') ?? lineErr(i, 'billId') ?? lineErr(i, 'amount')}</span></> : null}</td><td data-label={t('pm.for')}>{t(`pm.k.${l.kind}`)} · {l.ref}</td><td data-label={t('pm.amount')} className="num">{money(l.amount)}</td><td><button type="button" className="btn btn-small" onClick={() => toggle(k)} aria-label={t('pm.removeLine', { n: i + 1 })}>{t('pm.remove')}</button></td></tr>)}</tbody></table></div>}
        <p className="mdm-banner" role="status" data-testid="pm-band">{t(`pm.band.${band}`)}</p>
        {bank && total > bank.balance && <p className="mdm-banner" role="note">{t('pm.overBalance', { balance: money(bank.balance) })}</p>}
      </div>}
      <div className="ff-actionbar" data-testid="pm-totals"><span>{t('pm.lines', { n: lines.length })}</span><span>{t('pm.total')} <strong data-testid="pm-total">{money(total)}</strong></span>
        {step < 3 && <button type="button" className="btn fin-control" onClick={() => setStep(step + 1)} data-testid="pm-next">{t('pm.next')}</button>}
        <button type="submit" className="btn fin-control" disabled={busy} aria-busy={busy || undefined} data-testid="pm-save">{busy ? t('gl.saving') : t('jn.saveDraft')}</button>
        {can(session.data, 'fin.proposal.submit') && <button type="button" className="btn btn-primary fin-control" disabled={busy} aria-busy={busy || undefined} onClick={() => save(true)} data-testid="pm-save-submit">{busy ? t('gl.saving') : t('jn.saveSubmit')}</button>}
      </div>
    </form>
  );
}

function Decide({ x, run, busy, setError }) {
  const t = useT('fin'); const [comment, setComment] = useState(''); const [err, setErr] = useState(null);
  if (!x.approve || !x.taskId) return null;
  // P653: a return or a rejection says why at the comment itself (the message was at the top of the page, away from the field)
  const decide = (action) => { setErr(null); if (action !== 'approve' && comment.trim().length < 5) { setError(null); setErr({ form: t('act.sayWhy'), fields: { comment: t('gl.v.reason') } }); return; } run(() => gl.decide(x.taskId, action, comment.trim() || null), t(`done.${action}`)); };
  return (
    <div className="mdm-panel no-print" data-testid="pm-decide"><h2>{t('act.decision')}</h2>
      <FormErrors error={err} labels={{ comment: t('act.comment') }} testid="pm-decide-errors" />
      <Field label={t('act.comment')} name="comment" error={err}><textarea className="fin-comment" name="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} data-testid="pm-comment" /></Field>
      <div className="actions-row"><button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={() => decide('approve')} data-testid="pm-approve">{t('act.approve')}</button><button type="button" className="btn fin-control" disabled={busy} onClick={() => decide('return')}>{t('act.return')}</button><button type="button" className="btn fin-control" disabled={busy} onClick={() => decide('reject')}>{t('act.reject')}</button></div>
    </div>
  );
}

// ---- the payment run (the proposal as an object page): release, the bank file or the cheques, the confirmation ----
function Confirm({ x, run, busy }) {
  const t = useT('fin'); const [rows, setRows] = useState({}); const [result, setResult] = useState(null); const [err, setErr] = useState(null);
  const open = x.payments.filter((p) => p.status === 'PENDING');
  if (!x.can.confirm || !open.length) return null;
  const upload = async (file) => { if (!file) return; const csv = await file.text(); const r = await run(() => pm.confirm({ csv }), t('pm.confirmed')); if (r) setResult(r); };
  // P653: each payment is checked before it is sent: the date it was paid (not after today), a reason for a return or a cancelled cheque
  const one = async (p, status) => {
    const v = rows[p.id] ?? {}; const on = v.paidOn ?? today();
    if (!check(setErr, status === 'PAID' ? { [`on${p.id}`]: (!on || on > today()) && t('pmx.v.paidOn') } : { [`why${p.id}`]: (v.reason ?? '').trim().length < 5 && t('gl.v.reason') }, summary(t))) return;
    setErr(null); const r = await run(() => pm.confirm({ rows: [{ paymentId: p.id, status, ...(status === 'PAID' ? { utr: v.utr || undefined, paidOn: v.paidOn || today() } : { reason: v.reason }) }] }), t('pm.confirmed')); if (r) setResult(r); };
  return (
    <div className="mdm-panel no-print" data-testid="pm-confirm"><h2>{t('pm.confirmTitle')}</h2><p className="muted">{t('pm.confirmIntro')}</p>
      <label className="btn pm-upload fin-control">{t('pm.uploadResponse')}<input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => upload(e.target.files?.[0])} className="sr-only" data-testid="pm-upload" /></label>
      <FormErrors error={err} labels={Object.fromEntries(open.flatMap((p) => [[`on${p.id}`, `${p.docNo} · ${t('pm.paidOn')}`], [`why${p.id}`, `${p.docNo} · ${t('pm.reason')}`]]))} testid="pm-confirm-errors" />
      <ul className="lp-list">{open.map((p) => { const v = rows[p.id] ?? {}; const setV = (k) => (e) => setRows({ ...rows, [p.id]: { ...v, [k]: e.target.value } }); return (
        <li key={p.id} data-testid="pm-confirm-row" className="pm-confirm-row"><span><strong>{p.docNo}</strong> · {p.payee} · {money(p.amount)}{p.chequeNo ? ` · ${t('pm.cheque')} ${p.chequeNo}` : ''}</span>
          <div className="form-grid">
            {x.payMode !== 'CHEQUE' && <Field label={t('paymentPages.utr2')} name={`utr${p.id}`} error={err}><input className="fin-control" name={`utr${p.id}`} value={v.utr ?? ''} onChange={setV('utr')} autoCapitalize="characters" maxLength={22} data-testid={`pm-utr-${p.id}`} /></Field>}
            <Field label={t('pm.paidOn')} name={`on${p.id}`} error={err}><input className="fin-control" type="date" name={`on${p.id}`} value={v.paidOn ?? today()} max={today()} onChange={setV('paidOn')} /></Field>
            <Field label={t('pm.reason')} name={`why${p.id}`} error={err}><input className="fin-control" name={`why${p.id}`} value={v.reason ?? ''} onChange={setV('reason')} maxLength={300} data-testid={`pm-why-${p.id}`} /></Field>
          </div>
          <div className="actions-row"><button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={() => one(p, 'PAID')} data-testid={`pm-paid-${p.id}`}>{x.payMode === 'CHEQUE' ? t('pm.cleared') : t('pm.markPaid')}</button><button type="button" className="btn fin-control" disabled={busy} onClick={() => one(p, x.payMode === 'CHEQUE' ? 'CANCELLED' : 'FAILED')} data-testid={`pm-failed-${p.id}`}>{x.payMode === 'CHEQUE' ? t('pm.cancelCheque') : t('pm.returned')}</button></div>
        </li>); })}</ul>
      {result && <ul data-testid="pm-confirm-result">{result.results.map((r, i) => <li key={i}>{r.ref}: {r.message}</li>)}</ul>}
    </div>
  );
}
function Proposal({ id }) {
  const t = useT('fin'); const sp = useSearch(); const q = useQuery({ queryKey: ['gl', 'pm-proposal', id], queryFn: () => pm.proposal(id), retry: false }); const { error, setError, note, busy, run } = useGlRunner();
  const [tab, setTabState] = useState(() => (['payments', 'approvals'].includes(sp.get('tab')) ? sp.get('tab') : 'lines')); const setTab = (k) => { setTabState(k); keepInAddress({ tab: k === 'lines' ? '' : k }); };
  const [ask, setAsk] = useState(null); const dl = useDownload();
  const hist = useQuery({ queryKey: ['gl', 'pm-history', id], queryFn: () => pm.history(id), retry: false, enabled: tab === 'approvals' });
  usePageTitle(t('pm.run'));
  const g = guardOf(q, t('pm.run'), 'fin.proposal.view', { testid: 'pm-run-missing', title: t('pmx.missing'), body: t('pmx.missingBody'), to: '/finance/payment-proposals' }); if (g) return g; const x = q.data; const c = x.can ?? {};
  // P653: withdraw, cancel, dropping a line and the release ask on the page (they were browser prompts and a browser confirm)
  const asked = async ({ reason }) => {
    const a = ask; setAsk(null);
    if (a.kind === 'release') await run(() => pm.act(x.id, 'release'), t('pm.released'));
    else if (a.kind === 'drop') await run(() => pm.dropLine(x.id, a.line.id, reason), t('pmx.dropped'));
    else await run(() => pm.act(x.id, a.kind, { reason }), t(a.kind === 'withdraw' ? 'act.withdrawn' : 'act.cancelled'));
  };
  const askTitle = { withdraw: t('act.withdraw'), cancel: t('act.cancel'), release: t('pm.release'), drop: t('pm.drop') };
  const fileName = (x.fileName ?? `${x.docNo.replaceAll('/', '-')}.csv`);
  const fact = (k, v) => <tr><th scope="row">{t(k)}</th><td>{v}</td></tr>;
  return (
    <div data-testid="pm-run" data-status={x.status} data-run={x.runStatus} className="fin-masters">
      <PageHeader id="pm-h" title={<>{x.docNo} <StatusBadge status={JN_TONE[x.status]} label={t(`pm.st.${x.status}`)} /> <StatusBadge status={RUN_TONE[x.runStatus]} label={t(`pm.run.${x.runStatus}`)} /></>} subtitle={`${t(`pm.m.${x.payMode}`)} · ${x.bank?.name ?? ''} ${x.bank?.account ?? ''} · ${x.payDate}`} meta={<Link to="/finance/payment-proposals">{t('pm.title')}</Link>} />
      <KpiRow label={t('pm.run')}><KpiTile label={t('pm.total')} value={money(x.total)} amount={x.total} kind="money" valueTestid="pm-run-total" /><KpiTile label={t('jn.lines')} value={String(x.linesCount)} /><KpiTile label={t('pm.bookBalance')} value={money(x.bank?.balance)} amount={x.bank?.balance} kind="money" /></KpiRow>
      <div className="table-scroll"><table className="data-table" data-testid="pm-facts"><tbody>{fact('pm.approvedBy', x.bandLabel)}{fact('pm.preparedBy', x.requestedBy ?? x.createdBy)}{x.releasedBy && fact('pm.releasedBy', `${x.releasedBy} · ${x.releasedAt?.slice(0, 16).replace('T', ' ')}`)}{x.purpose && fact('pm.purpose', x.purpose)}</tbody></table></div>
      <GlError error={error} />{note && <p className="mdm-banner" role="status">{note}</p>}
      {c.releaseBlocked && <p className="mdm-banner" role="note" data-testid="pm-sod">{c.releaseBlocked}</p>}
      <div className="ff-actionbar no-print" data-testid="pm-actions">
        {c.edit && <button type="button" className="btn fin-control" onClick={() => navigateTo(`/finance/payment-proposals?edit=${x.id}`)}>{t('act.edit')}</button>}
        {c.submit && <button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={() => run(() => pm.act(x.id, 'submit'), t('jn.submitted'))} data-testid="pm-submit">{t('act.submit')}</button>}
        {c.withdraw && <button type="button" className="btn fin-control" disabled={busy} aria-expanded={ask?.kind === 'withdraw'} onClick={() => setAsk({ kind: 'withdraw' })} data-testid="pm-withdraw">{t('act.withdraw')}</button>}
        {c.cancel && <button type="button" className="btn fin-control" disabled={busy} aria-expanded={ask?.kind === 'cancel'} onClick={() => setAsk({ kind: 'cancel' })} data-testid="pm-cancel">{t('act.cancel')}</button>}
        {c.release && <button type="button" className="btn btn-primary fin-control" disabled={busy} aria-expanded={ask?.kind === 'release'} onClick={() => setAsk({ kind: 'release' })} data-testid="pm-release">{t('pm.release')}</button>}
        {c.file && <DownloadButton dl={dl} path={`/proposals/${x.id}/bank-file`} name={fileName} label={t('pm.bankFile')} testid="pm-file" />}
        {c.cheques && <DownloadButton dl={dl} path={`/proposals/${x.id}/cheques`} name={`cheques-${x.docNo.replaceAll('/', '-')}.pdf`} label={t('pm.printCheques')} testid="pm-cheques" />}
        {c.print && <DownloadButton dl={dl} path={`/proposals/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('act.print')} testid="pm-print" />}
      </div>
      <DownloadError dl={dl} testid="pm-download-error" />
      {ask && <AskPanel key={`${ask.kind}${ask.line?.id ?? ''}`} testid="pm-ask" busy={busy} needReason={ask.kind !== 'release'} onClose={() => setAsk(null)} onConfirm={asked} title={askTitle[ask.kind]} question={ask.kind === 'release' ? t('pm.releaseConfirm', { n: x.linesCount, total: money(x.total) }) : ask.kind === 'drop' ? t('pmx.dropQuestion', { n: ask.line.lineNo, payee: ask.line.payee, amount: money(ask.line.amount) }) : t('gl.reasonQuestion', { doc: x.docNo })} confirm={askTitle[ask.kind]} />}
      <Decide x={x} run={run} busy={busy} setError={setError} />
      <Tabs panelId={null} tabs={[['lines', t('jn.lines')], ['payments', t('pm.payments')], ['approvals', t('pm.evidence')]]} tab={tab} setTab={setTab} label={t('pm.run')} prefix="pm-tab" />
      {tab === 'lines' && <FinanceTable title={t('jn.lines')} rows={x.lines}
        columns={[
          { key: 'lineNo', label: '#', type: 'number' },
          { key: 'payee', label: t('pm.payee') },
          { key: 'kind', label: t('pm.for'), value: l => t(`pm.k.${l.kind}`) + ' ' + (l.billDoc ?? l.advanceDoc ?? l.purpose ?? '') },
          { key: 'bank', label: t('pm.payeeBank') },
          { key: 'amount', label: t('pm.amount'), type: 'money' },
          { key: 'status', label: t('pm.lineStatus'), type: 'status', value: l => t(`pm.ls.${l.status}`) },
          { key: 'actions', label: t('pm.actions'), sortable: false, filterable: false },
        ]}>
        {(l) => <tr key={l.id} data-testid="pm-line"><td data-label={'#'}>{l.lineNo}</td><td data-label={t('pm.payee')}><Truncate text={l.payee} /></td><td data-label={t('pm.for')}>{t(`pm.k.${l.kind}`)} · {l.billId ? <Link to={`/finance/ap-bills?id=${l.billId}`}>{l.billDoc}</Link> : l.advanceDoc ?? l.purpose}{l.msmeDue ? " " + t('paymentPages.msme') : ''}</td><td data-label={t('pm.payeeBank')}>{l.bank ?? (x.payMode === 'CHEQUE' ? t('pm.m.CHEQUE') : '—')}{l.nameMatch === 'OK' ? ` · ${t('pm.nameOk')}` : ''}</td><td data-label={t('pm.amount')} className="num">{money(l.amount)}</td><td data-label={t('pm.lineStatus')}>{t(`pm.ls.${l.status}`)}{l.removedReason ? ` · ${l.removedReason}` : ''}</td>
          <td data-label={t('pm.actions')}>{(c.release || c.releaseBlocked) && l.status === 'PROPOSED' && x.status === 'APPROVED' && x.runStatus === 'NONE' && <button type="button" className="btn btn-small" disabled={busy} aria-expanded={ask?.kind === 'drop' && ask.line.id === l.id} aria-label={t('pmx.dropLine', { n: l.lineNo })} onClick={() => setAsk({ kind: 'drop', line: l })} data-testid={`pm-drop-${l.lineNo}`}>{t('pm.drop')}</button>}</td></tr>}
      </FinanceTable>}
      {tab === 'payments' && (x.payments.length === 0 ? <EmptyState compact title={t('pm.noPayments')} message={t('pm.noPaymentsBody')} /> : <FinanceTable title={t('pm.payments')} rows={x.payments}
        columns={[
          { key: 'docNo', label: t('pm.payment') },
          { key: 'payee', label: t('pm.payee') },
          { key: 'utr', label: t('paymentPages.utr', { v: t('pm.cheque') }), value: p => p.utr ?? p.chequeNo },
          { key: 'amount', label: t('pm.amount'), type: 'money' },
          { key: 'status', label: t('pm.status'), type: 'status', value: p => t(`pm.ps.${p.status}`) },
        ]}>
        {(p) => <tr key={p.id} data-testid="pm-payment"><td data-label={t('pm.payment')}><Link to={`/finance/payments?id=${p.id}`}>{p.docNo}</Link></td><td data-label={t('pm.payee')}><Truncate text={p.payee} /></td><td data-label={t('paymentPages.utr', { v: t('pm.cheque') })}>{p.utr ?? p.chequeNo ?? '—'}</td><td data-label={t('pm.amount')} className="num">{money(p.amount)}</td><td data-label={t('pm.status')}><StatusBadge status={PAY_TONE[p.status]} label={t(`pm.ps.${p.status}`)} /></td></tr>}
      </FinanceTable>)}
      {tab === 'approvals' && <div data-testid="pm-evidence">
        <ul className="lp-list" aria-label={t('pm.evidence')}>{x.evidence.map((e) => <li key={e.lineNo}><strong>{e.lineNo}. {e.payee}</strong> · {e.source} · {e.bank ?? ''} {e.nameMatch === 'OK' ? `· ${t('pm.nameOk')}` : ''} · {e.holds.length ? `${t('ap.holds')}: ${e.holds.join('; ')}` : t('ap.noHolds')}</li>)}</ul>
        {hist.data && <ul className="lp-list" aria-label={t('pm.history')}>{[...hist.data.approvals.map((h) => ({ at: h.at, who: h.actor, what: `${h.step_code ?? ''} ${h.event}`, why: h.comment })), ...hist.data.audit.map((a) => ({ at: a.created_at ?? a.at, who: a.actor, what: a.action, why: a.reason }))].sort((a, b) => String(a.at).localeCompare(String(b.at))).map((h, i) => <li key={i}>{String(h.at).slice(0, 16).replace('T', ' ')} · {h.who} · {h.what}{h.why ? ` · ${h.why}` : ''}</li>)}</ul>}
      </div>}
      <Confirm x={x} run={run} busy={busy} />
    </div>
  );
}

function MyApprovals() {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'pm-tasks'], queryFn: pm.myTasks, retry: false });
  const rows = (q.data?.rows ?? []).filter((x) => x.instance?.docType === 'FIN_PAYMENT');
  if (!rows.length) return null;
  return (<div className="mdm-panel" data-testid="pm-worklist"><h2>{t('pm.worklist')}</h2><ul className="lp-list">{rows.map((x) => <li key={x.id}><Link to={`/finance/payment-proposals?id=${x.instance.docId}`}>{x.instance.ref ?? x.instance.docId}</Link> · {x.instance.title ?? ''}</li>)}</ul></div>);
}
function EditProposal({ id }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'pm-proposal', id], queryFn: () => pm.proposal(id), retry: false });
  const g = guardOf(q, t('pm.edit'), 'fin.proposal.edit', { testid: 'pm-run-missing', title: t('pmx.missing'), body: t('pmx.missingBody'), to: '/finance/payment-proposals' }); if (g) return g;
  return <ProposalForm existing={q.data} />;
}
export function PaymentProposalsPage() {
  const t = useT('fin'); usePageTitle(t('pm.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const edit = Number(sp.get('edit')) || null; const session = useSession();
  if (id) return <section className="fin-view" aria-labelledby="pm-h"><Proposal id={id} /></section>;
  // P653: the form is offered only to who may make or change a proposal (the CFO was shown a refusal of the bills, not of the form)
  const may = (perm, body, what) => (!session.data ? <Skeleton label={what} rows={5} /> : can(session.data, perm) ? body : <NoPermission what={what} permission={perm} />);
  if (edit) return <section aria-labelledby="pme-h" className="fin-masters fin-view"><PageHeader id="pme-h" title={t('pm.edit')} meta={<Link to={`/finance/payment-proposals?id=${edit}`}>{t('pm.run')}</Link>} />{may('fin.proposal.edit', <EditProposal id={edit} />, t('pm.edit'))}</section>;
  if (sp.get('new')) return <section aria-labelledby="pmn-h" className="fin-masters fin-view"><PageHeader id="pmn-h" title={t('pm.new')} subtitle={t('pm.newIntro')} meta={<Link to="/finance/payment-proposals">{t('pm.title')}</Link>} />{may('fin.proposal.create', <ProposalForm />, t('pm.new'))}</section>;
  return (
    <section aria-labelledby="pms-h" data-testid="pm-proposals" className="fin-masters fin-view"><PageHeader id="pms-h" title={t('pm.title')} subtitle={t('pm.intro')} meta={<><Link to="/finance/payments">{t('pm.payments')}</Link> · <Link to="/finance/bank-accounts">{t('pm.banks')}</Link></>} />
      <MyApprovals />
      <ListReport listCode="fin.payment_proposals" endpoint="/fin/proposals" exportEndpoint="/ui/lists/fin.payment_proposals/export" csvExportEndpoint="/fin/proposals/export" exportPermission="fin.proposal.export" address clampPage title={t('pm.title')} session={session.data} rowHref={(r) => `/finance/payment-proposals?id=${r.id}`} onOpen={(r) => navigateTo(`/finance/payment-proposals?id=${r.id}`)} cardFields={['docNo', 'payDate', 'mode', 'total', 'status', 'run']} statusKey="status" dateKey="payDate"
        newAction={{ label: t('pm.new'), permission: 'fin.proposal.create', onClick: () => navigateTo('/finance/payment-proposals?new=1') }} empty={{ title: t('pm.emptyTitle'), text: t('pm.emptyBody') }} />
    </section>
  );
}

// ---- payments and the cheque register ----
function Payment({ id }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'pm-payment', id], queryFn: () => pm.payment(id), retry: false }); const { error, note, busy, run } = useGlRunner(); const dl = useDownload(); usePageTitle(t('pm.payment'));
  const g = guardOf(q, t('pm.payment'), 'fin.payment.view', { testid: 'pm-payment-missing', title: t('pmx.payMissing'), body: t('pmx.payMissingBody'), to: '/finance/payments' }); if (g) return g; const x = q.data;
  const row = (k, v, tid) => <tr><th scope="row">{t(k)}</th><td data-testid={tid}>{v}</td></tr>;
  return (
    <div data-testid="pm-payment-page" data-status={x.status} className="fin-masters">
      <PageHeader id="pp-h" title={<>{x.docNo} <StatusBadge status={PAY_TONE[x.status]} label={t(`pm.ps.${x.status}`)} /></>} subtitle={x.payee} meta={<><Link to="/finance/payments">{t('pm.payments')}</Link> · <Link to={`/finance/payment-proposals?id=${x.proposalId}`}>{x.proposalNo}</Link></>} />
      <KpiRow label={t('pm.payment')}><KpiTile label={t('pm.amount')} value={money(x.amount)} amount={x.amount} kind="money" /></KpiRow>
      <GlError error={error} />{note && <p className="mdm-banner" role="status">{note}</p>}
      <div className="table-scroll"><table className="data-table"><tbody>
        {row('pm.for', `${t(`pm.k.${x.kind}`)}${x.bill ? ` · ${x.bill.docNo}` : x.advance ? ` · ${x.advance.docNo}` : x.purpose ? ` · ${x.purpose}` : ''}`)}{row('pm.mode', `${t(`pm.m.${x.mode}`)} · ${x.bank}`)}{x.bankAccount && row('pm.payeeBank', x.bankAccount)}
        {row('pm.releasedOn', x.releasedOn)}{row('pm.paidOn', x.paidOn ?? '—')}{row('UTR', x.utr ?? '—', 'pm-p-utr')}{x.chequeNo && row('pm.cheque', x.chequeNo)}{x.failureReason && row('pm.reason', x.failureReason)}
        {x.bill && row('ap.tds', `${money(x.bill.tds)} ${x.bill.tdsSection ?? ''}`)}{row('pm.advice', x.adviceStatus ? `${x.adviceStatus} · ${x.adviceAt?.slice(0, 16).replace('T', ' ')}` : '—', 'pm-p-advice')}
        {x.journalId && row('jn.voucher', <Link to={`/finance/journals?id=${x.journalId}`}>{t('common.open')}</Link>)}
      </tbody></table></div>
      <div className="actions-row no-print">
        {x.can.print && <DownloadButton dl={dl} path={`/payments/${x.id}/advice`} name={`advice-${x.docNo.replaceAll('/', '-')}.pdf`} label={t('pm.advicePdf')} testid="pm-advice-pdf" />}
        {x.can.advice && <button type="button" className="btn fin-control" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => pm.advice(x.id), t('pm.adviceSent'))} data-testid="pm-advice-again">{t('pm.adviceAgain')}</button>}
      </div>
      <DownloadError dl={dl} testid="pm-advice-error" />
      {x.history?.length > 0 && <ul className="lp-list" aria-label={t('pm.history')}>{x.history.map((h, i) => <li key={i}>{String(h.at).slice(0, 16).replace('T', ' ')} · {h.actor} · {h.action}{h.reason ? ` · ${h.reason}` : ''}</li>)}</ul>}
    </div>
  );
}
function ChequeRegister() {
  const t = useT('fin'); const sp = useSearch(); const banks = useQuery({ queryKey: ['gl', 'pm-banks'], queryFn: pm.banks, retry: false }); const [bid, setBidState] = useState(sp.get('bank') ?? ''); const setBid = (v) => { setBidState(v); keepInAddress({ bank: v }); };
  const chosen = bid || String(banks.data?.find((b) => b.chequeNext != null)?.id ?? '');
  const q = useQuery({ queryKey: ['gl', 'pm-cheques', chosen], queryFn: () => pm.chequeRegister(chosen), enabled: Boolean(chosen), retry: false });
  const g = guardOf(banks, t('pm.chequeRegister'), 'fin.payment.view'); if (g) return g;
  const x = q.data;
  return (
    <div data-testid="pm-cheque-register" role="tabpanel" aria-labelledby="pm-ptab-cheques">
      <div className="form-grid"><Field label={t('pm.bank')} name="bank" error={null}><select className="fin-control" name="bank" value={chosen} onChange={(e) => setBid(e.target.value)}><option value="">—</option>{banks.data.map((b) => <option key={b.id} value={b.id}>{b.name} {b.account}</option>)}</select></Field></div>
      {!chosen ? <EmptyState title={t('pm.chequeRegister')} message={t('pm.pickBank')} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : !x ? <Skeleton label={t('pm.chequeRegister')} rows={4} /> : <>
        <KpiRow label={t('pm.chequeRegister')}><KpiTile label={t('pm.chq.issued')} value={String(x.issued)} /><KpiTile label={t('pm.chq.cleared')} value={String(x.cleared)} /><KpiTile label={t('pm.chq.cancelled')} value={String(x.cancelled)} /><KpiTile label={t('pm.chq.left')} value={String(x.bank.left)} /></KpiRow>
        {x.rows.length === 0 ? <EmptyState compact title={t('pm.noCheques')} message={t('pm.noChequesBody')} /> : <FinanceTable title={t('pm.chequeRegister')} rows={x.rows} newest="issued"
          columns={[
            { key: 'chequeNo', label: t('pm.cheque') },
            { key: 'payee', label: t('pm.payee') },
            { key: 'issued', label: t('pm.releasedOn'), type: 'date' },
            { key: 'cleared', label: t('pm.paidOn'), type: 'date' },
            { key: 'amount', label: t('pm.amount'), type: 'money' },
            { key: 'statusLabel', label: t('pm.status'), type: 'status' },
          ]}>
          {(r) => <tr key={r.id} data-testid="pm-cheque-row"><td data-label={t('pm.cheque')}><Link to={`/finance/payments?id=${r.id}`}>{r.chequeNo}</Link></td><td data-label={t('pm.payee')}><Truncate text={r.payee} /></td><td data-label={t('pm.releasedOn')}>{r.issued}</td><td data-label={t('pm.paidOn')}>{r.cleared ?? '—'}</td><td data-label={t('pm.amount')} className="num">{money(r.amount)}</td><td data-label={t('pm.status')}>{r.statusLabel}{r.reason ? ` · ${r.reason}` : ''}</td></tr>}
        </FinanceTable>}
      </>}
    </div>
  );
}
export function PaymentsPage() {
  const t = useT('fin'); usePageTitle(t('pm.payments')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const [tab, setTabState] = useState(sp.get('tab') === 'cheques' ? 'cheques' : 'list');
  // P654: the tab is kept in the address, so a reload, a shared link or Back opens the cheque register again
  const setTab = (k) => { setTabState(k); keepInAddress({ tab: k === 'list' ? '' : k, ...(k === 'list' ? { bank: '' } : {}) }); };
  if (id) return <section className="fin-view" aria-labelledby="pp-h"><Payment id={id} /></section>;
  return (
    <section aria-labelledby="pps-h" data-testid="pm-payments" className="fin-masters fin-view"><PageHeader id="pps-h" title={t('pm.payments')} subtitle={t('pm.paymentsIntro')} meta={<><Link to="/finance/payment-proposals">{t('pm.title')}</Link> · <Link to="/finance/bank-accounts">{t('pm.banks')}</Link></>} />
      <Tabs panelId={null} tabs={[['list', t('pm.payments')], ['cheques', t('pm.chequeRegister')]]} tab={tab} setTab={setTab} label={t('pm.payments')} prefix="pm-ptab" />
      {tab === 'list' ? <ListReport listCode="fin.payments" endpoint="/fin/payments" exportEndpoint="/ui/lists/fin.payments/export" csvExportEndpoint="/fin/payments/export" exportPermission="fin.payment.export" address clampPage title={t('pm.payments')} session={session.data} rowHref={(r) => `/finance/payments?id=${r.id}`} onOpen={(r) => navigateTo(`/finance/payments?id=${r.id}`)} cardFields={['docNo', 'payee', 'amount', 'mode', 'utr', 'status']} statusKey="status" dateKey="released"
        newAction={{ label: t('pm.new'), permission: 'fin.proposal.create', onClick: () => navigateTo('/finance/payment-proposals?new=1') }} empty={{ title: t('pm.noPayments'), text: t('pm.noPaymentsBody') }} /> : <ChequeRegister />}
    </section>
  );
}

// ---- the company's bank accounts ----
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/; const ACCOUNT_NO = /^\d{9,18}$/; const BANK_CODE = /^[A-Z0-9][A-Z0-9_-]{1,19}$/; const CHEQUE = /^\d{1,10}$/;
/**
 * P655: the bank account form is checked before it is sent (the code, names, IFSC, account number, ledger account and cheque book): the summary lists
 * each problem and moves to its field; what was typed is kept. Someone else's change since it was opened (409) offers Reload, which reads the account
 * again; the account number is never shown back, only its last four digits.
 */
function BankForm({ x, onDone, onReload }) {
  const t = useT('fin'); const opt = useQuery({ queryKey: ['gl', 'options'], queryFn: gl.options, retry: false }); const fmts = useQuery({ queryKey: ['gl', 'pm-formats'], queryFn: pm.formats, retry: false }); const { error, setError, busy, run } = useGlRunner();
  const [f, setF] = useState(() => ({ code: x?.code ?? '', name: x?.name ?? '', bankName: x?.bankName ?? '', ifsc: x?.ifsc ?? '', accountNo: '', glAccountId: x ? String(x.glAccountId) : '', fileFormat: x?.fileFormat ?? 'GENERIC_CSV', chequeFrom: x?.chequeNext ?? '', chequeTo: x?.chequeLast ?? '', blocked: x?.status === 'BLOCKED' }));
  const bankAccounts = useMemo(() => (opt.data?.accounts ?? []).filter((a) => a.type === 'BANK' || a.accountType === 'BANK'), [opt.data]);
  const head = useRef(null); const loaded = !opt.isPending && !fmts.isPending; useEffect(() => { if (loaded) head.current?.focus(); }, [loaded]);
  if (!loaded) return <Skeleton label={t('pm.banks')} rows={4} />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const problems = () => ({ code: !BANK_CODE.test(f.code.trim().toUpperCase()) && t('pmx.v.code'), name: f.name.trim().length < 3 && t('pmx.v.name'), bankName: f.bankName.trim().length < 3 && t('pmx.v.bankName'), ifsc: !IFSC.test(f.ifsc.trim().toUpperCase()) && t('pmx.v.ifsc'),
    accountNo: (x ? f.accountNo.trim() !== '' && !ACCOUNT_NO.test(f.accountNo.trim()) : !ACCOUNT_NO.test(f.accountNo.trim())) && t('pmx.v.accountNo'), glAccountId: !f.glAccountId && t('pmx.v.gl'),
    chequeFrom: String(f.chequeFrom) !== '' && !CHEQUE.test(String(f.chequeFrom)) && t('pmx.v.chequeNo'),
    chequeTo: (String(f.chequeTo) !== '' && !CHEQUE.test(String(f.chequeTo)) ? t('pmx.v.chequeNo') : (String(f.chequeFrom) === '') !== (String(f.chequeTo) === '') || (String(f.chequeFrom) !== '' && Number(f.chequeTo) < Number(f.chequeFrom)) ? t('pmx.v.chequeBook') : false) });
  const labels = { code: t('pm.bankCode'), name: t('pm.bankLabel'), bankName: t('pm.bankName'), ifsc: t('paymentPages.ifsc'), accountNo: x ? t('pm.accountNoChange') : t('pm.accountNo'), glAccountId: t('pm.glAccount'), fileFormat: t('pm.fileFormat'), template: t('pm.fileFormat'), chequeFrom: t('pm.chequeFrom'), chequeTo: t('pm.chequeTo') };
  const save = async () => { if (busy) return; if (!check(setError, problems(), summary(t))) return; const r = await run(() => pm.saveBank(x?.id ?? null, { code: f.code.trim().toUpperCase(), name: f.name, bankName: f.bankName, ifsc: f.ifsc.trim().toUpperCase(), ...(f.accountNo ? { accountNo: f.accountNo.trim() } : {}), glAccountId: Number(f.glAccountId), fileFormat: f.fileFormat, chequeFrom: f.chequeFrom === '' ? null : Number(f.chequeFrom), chequeTo: f.chequeTo === '' ? null : Number(f.chequeTo), blocked: Boolean(f.blocked), ...(x ? { version: x.version } : {}) }), t('jn.saved')); if (r) onDone(); };
  return (
    <form className="mdm-panel" data-testid="pm-bank-form" aria-labelledby="pm-bank-form-h" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
      <h2 id="pm-bank-form-h" tabIndex={-1} ref={head}>{x ? t('pmx.editBank', { name: x.name }) : t('pm.newBank')}</h2>
      <FormErrors error={error} labels={labels} testid="pm-bank-errors" action={error?.status === 409 && onReload ? <button type="button" className="btn" onClick={() => { setError(null); onReload(); }} data-testid="pm-bank-reload">{t('pmx.reload')}</button> : null} />
      <div className="form-grid">
        <Field label={t('pm.bankCode')} name="code" error={error}><input className="fin-control" name="code" value={f.code} onChange={set('code')} maxLength={20} autoCapitalize="characters" /></Field>
        <Field label={t('pm.bankLabel')} name="name" error={error}><input className="fin-control" name="name" value={f.name} onChange={set('name')} maxLength={100} /></Field>
        <Field label={t('pm.bankName')} name="bankName" error={error}><input className="fin-control" name="bankName" value={f.bankName} onChange={set('bankName')} maxLength={100} /></Field>
        <Field label={t('paymentPages.ifsc')} name="ifsc" error={error}><input className="fin-control" name="ifsc" value={f.ifsc} onChange={set('ifsc')} maxLength={11} autoCapitalize="characters" /></Field>
        <Field label={x ? t('pm.accountNoChange') : t('pm.accountNo')} name="accountNo" error={error}><input className="fin-control" name="accountNo" inputMode="numeric" autoComplete="off" value={f.accountNo} onChange={set('accountNo')} maxLength={18} /></Field>
        <Field label={t('pm.glAccount')} name="glAccountId" error={error}><select className="fin-control" name="glAccountId" value={f.glAccountId} onChange={set('glAccountId')}><option value="">—</option>{bankAccounts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></Field>
        <Field label={t('pm.fileFormat')} name="fileFormat" error={error?.fields?.template ? { ...error, fields: { ...error.fields, fileFormat: error.fields.template } } : error}><select className="fin-control" name="fileFormat" value={f.fileFormat} onChange={set('fileFormat')}>{fmts.data.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</select></Field>
        <Field label={t('pm.chequeFrom')} name="chequeFrom" error={error}><input className="fin-control" name="chequeFrom" inputMode="numeric" value={f.chequeFrom} onChange={set('chequeFrom')} /></Field>
        <Field label={t('pm.chequeTo')} name="chequeTo" error={error}><input className="fin-control" name="chequeTo" inputMode="numeric" value={f.chequeTo} onChange={set('chequeTo')} /></Field>
        {x && <label className="pe-check"><input type="checkbox" name="blocked" checked={f.blocked} onChange={(e) => setF({ ...f, blocked: e.target.checked })} data-testid="pm-bank-blocked" />{t('pm.blocked')}</label>}
      </div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary fin-control" disabled={busy} aria-busy={busy || undefined} data-testid="pm-bank-save">{busy ? t('gl.saving') : t('act.save')}</button><button type="button" className="btn fin-control" onClick={onDone} data-testid="pm-bank-close">{t('act.close')}</button></div>
    </form>
  );
}
export function BankAccountsPage() {
  const t = useT('fin'); usePageTitle(t('pm.banks')); const session = useSession(); const q = useQuery({ queryKey: ['gl', 'pm-banks'], queryFn: pm.banks, retry: false }); const [edit, setEdit] = useState(null); const [gen, setGen] = useState(0);
  const g = guardOf(q, t('pm.banks'), 'fin.bank.view');
  const manage = can(session.data, 'fin.bank.manage');
  // P655: closing the form gives the focus back to the button that opened it; Reload after a conflict reads the account again and opens it afresh
  // (the New button is not shown while the form is open, so the focus goes back to it once it is drawn again)
  const opener = useRef(null); const [back, setBack] = useState(null);
  const open = (b) => (e) => { opener.current = e.currentTarget.dataset.testid; setEdit(b); };
  const close = () => { setEdit(null); setBack(opener.current); };
  useEffect(() => { if (back && !edit) { document.querySelector(`[data-testid="${back}"]`)?.focus(); setBack(null); } }, [back, edit]);
  const reload = async () => { const r = await q.refetch(); const fresh = edit && edit !== 'new' ? r.data?.find((b) => b.id === edit.id) : null; if (fresh) { setEdit(fresh); setGen((n) => n + 1); } };
  return (
    <section aria-labelledby="pb-h" data-testid="pm-banks" className="fin-masters fin-view"><PageHeader id="pb-h" title={t('pm.banks')} subtitle={t('pm.banksIntro')} meta={<Link to="/finance/payment-proposals">{t('pm.title')}</Link>} actions={manage && !edit ? <button type="button" className="btn btn-primary fin-control" onClick={open('new')} data-testid="pm-bank-new">{t('pm.newBank')}</button> : null} />
      {edit && <BankForm key={`${edit === 'new' ? 'new' : edit.id}-${gen}`} x={edit === 'new' ? null : edit} onDone={close} onReload={edit === 'new' ? null : reload} />}
      {g ?? (q.data.length === 0 ? <EmptyState title={t('pm.noBank')} message={t('pm.noBankBody')} /> : <ul className="lp-list" aria-label={t('pm.banks')}>{q.data.map((b) => (
        <li key={b.id} data-testid="pm-bank-row" className="pm-row">
          <span className="pm-row-main"><strong>{b.name}</strong> · {b.code} {b.status === 'BLOCKED' && <StatusBadge status="CANCELLED" label={t('pm.blocked')} />}<br /><span className="muted small">{b.bankName} · {b.ifsc} · {b.account} · {b.glAccount?.code} {b.glAccount?.name} · {b.fileFormatLabel}{b.chequeNext != null ? ` · ${t('pm.chequesLeft', { n: b.chequesLeft })}` : ''}</span></span>
          <span className="num">{money(b.balance)}</span>
          {manage && <button type="button" className="btn btn-small" disabled={Boolean(edit)} aria-label={t('pmx.editBank', { name: b.name })} onClick={open(b)} data-testid={`pm-bank-edit-${b.code}`}>{t('act.edit')}</button>}
        </li>))}</ul>)}
    </section>
  );
}
