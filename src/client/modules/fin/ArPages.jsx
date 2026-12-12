import { useEffect, useState } from 'react';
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
import { JN_TONE, ar, gl, money, pm } from './api.js';
import { AskPanel, DownloadButton, DownloadError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';

// Part 23.05: the pages of receivables — the receivables with their ageing (List Report; a receivable with what settled it, its credit notes, write-offs and
// follow-ups), the receipt entry with its allocation, other-income invoices, credit notes and write-offs; and the collections worklist with the client statement,
// the ageing and DSO, and the TDS deducted by clients.
// P656/P657: the sections carry fin-masters (44 px targets); each form checks itself before it is sent (a summary that takes the focus, the values typed
// kept); the questions of withdraw and cancel are asked on the page, not in a browser prompt; the tabs, the bucket, the client and the date of the
// collections and the tab of the receivables are kept in the address.
const big = { minHeight: 'var(--erp-target-large)', fontSize: '1rem' };
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const can = (session, p) => Boolean(session?.permissions?.includes(p));
const SLA_TONE = { RED: 'REJECTED', AMBER: 'RETURNED', YELLOW: 'IN_REVIEW', GREEN: 'APPROVED' };
const AMOUNT = /^\d+(\.\d{1,2})?$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const summary = (t) => (n) => t('masters.v.summary', { n });
const amountOk = (v) => v === '' || AMOUNT.test(String(v).trim());
// P656: a record that does not exist (404) says so with the way back to its list; only a refusal (403) is a missing right
const guardOf = (q, what, permission, missing) => (q.error?.status === 403 || (q.error?.status === 404 && !missing) ? <NoPermission what={what} permission={permission} /> : q.error?.status === 404 ? <div data-testid={missing.testid}><EmptyState title={missing.title} message={missing.body} action={<Link className="btn" to={missing.to}>{missing.back}</Link>} /></div> : q.isPending ? <Skeleton label={what} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : null);
// Left and Right (and Home, End) move between the tabs; the panel is named by its tab
const Tabs = ({ tabs, tab, setTab, label, prefix }) => {
  const keys = tabs.map(([k]) => k);
  const move = (e) => { const i = keys.indexOf(tab); const next = e.key === 'ArrowRight' ? keys[(i + 1) % keys.length] : e.key === 'ArrowLeft' ? keys[(i - 1 + keys.length) % keys.length] : e.key === 'Home' ? keys[0] : e.key === 'End' ? keys.at(-1) : null; if (next == null) return; e.preventDefault(); setTab(next); requestAnimationFrame(() => document.getElementById(`${prefix}-${next}`)?.focus()); };
  return <div className="actions-row" role="tablist" aria-label={label} onKeyDown={move}>{tabs.map(([k, l]) => <button key={k} id={`${prefix}-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls={`${prefix}-panel`} tabIndex={tab === k ? 0 : -1} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)} data-testid={`${prefix}-${k}`}>{l}</button>)}</div>;
};
// a list's own state (search, sort, page, filters) belongs to the list of the tab it was set on
const clearListAddress = () => { const p = new URLSearchParams(window.location.search); for (const k of [...p.keys()]) if (['q', 'sort', 'page', 'pageSize'].includes(k) || k.startsWith('filter[')) p.delete(k); const s = p.toString(); window.history.replaceState(window.history.state, '', `${window.location.pathname}${s ? `?${s}` : ''}`); };

function Decide({ x, run, busy }) {
  const t = useT('fin'); const [comment, setComment] = useState(''); const [err, setErr] = useState(null);
  if (!x.approve || !x.taskId) return null;
  const decide = (action) => { if (!check(setErr, { comment: action !== 'approve' && comment.trim().length < 5 && t('act.sayWhy') }, summary(t))) return; setErr(null); run(() => gl.decide(x.taskId, action, comment.trim() || null), t(`done.${action}`)); };
  return (
    <form className="mdm-panel no-print" data-testid="ar-decide" onSubmit={(e) => e.preventDefault()} noValidate><h2>{t('act.decision')}</h2>
      <FormErrors error={err} labels={{ comment: t('act.comment') }} testid="ar-decide-errors" />
      <Field label={t('act.comment')} name="comment" error={err}><textarea name="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} style={{ width: '100%', fontSize: '1rem' }} data-testid="ar-decide-comment" /></Field>
      <div className="actions-row"><button type="button" className="btn btn-primary" style={big} disabled={busy} onClick={() => decide('approve')} data-testid="ar-approve">{t('act.approve')}</button><button type="button" className="btn" style={big} disabled={busy} onClick={() => decide('return')} data-testid="ar-return">{t('act.return')}</button><button type="button" className="btn" style={big} disabled={busy} onClick={() => decide('reject')} data-testid="ar-reject">{t('act.reject')}</button></div>
    </form>
  );
}

// ---- the receipt entry with its allocation (FR-02, BR-01) ----
function ReceiptForm({ partnerId: startPartner }) {
  const t = useT('fin'); const clients = useQuery({ queryKey: ['gl', 'ar-clients'], queryFn: ar.clients, retry: false }); const banks = useQuery({ queryKey: ['gl', 'pm-banks'], queryFn: pm.banks, retry: false });
  const [f, setF] = useState({ partnerId: startPartner ? String(startPartner) : '', receiptDate: today(), bankAccountId: '', reference: '', amount: '', tds: '', tdsSection: '393(1)', gstTds: '', retention: '' });
  const [alloc, setAlloc] = useState({}); const [auto, setAuto] = useState(true);
  const open = useQuery({ queryKey: ['gl', 'ar-open', f.partnerId], queryFn: () => ar.openInvoices(f.partnerId), enabled: Boolean(f.partnerId), retry: false });
  const { error, setError, busy, run } = useGlRunner();
  if (clients.error?.status === 403 || banks.error?.status === 403) return <NoPermission what={t('ar.newReceipt')} permission="fin.receipt.create" />;
  if (clients.isPending || banks.isPending) return <Skeleton label={t('ar.newReceipt')} rows={5} />;
  if (clients.isError || banks.isError) return <ErrorState error={clients.error ?? banks.error} onRetry={() => { clients.refetch(); banks.refetch(); }} />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }); const n = (v) => Number(v) || 0;
  const brings = n(f.amount) + n(f.tds) + n(f.gstTds) + n(f.retention);
  // oldest first, as the server does it; or what was typed
  let left = brings; const plan = (open.data ?? []).map((i) => { const a = auto ? Math.min(Math.max(left, 0), i.balance) : n(alloc[i.id]); left -= a; return { ...i, take: a }; });
  const allocated = plan.reduce((s, i) => s + i.take, 0); const onAccount = brings - allocated;
  const labels = { partnerId: t('ar.client'), receiptDate: t('ar.date'), bankAccountId: t('ar.bank'), amount: t('ar.received'), tds: t('ar.tds'), tdsSection: t('ar.tdsSection'), gstTds: t('ar.gstTds'), retention: t('ar.retention'), allocations: t('ar.allocation') };
  const save = async (post) => {
    const bad = (k) => !amountOk(f[k]) && t('arx.v.amount');
    if (!check(setError, {
      partnerId: !f.partnerId && t('arx.v.client'), bankAccountId: !f.bankAccountId && t('arx.v.bank'), receiptDate: (!ISO.test(f.receiptDate) || f.receiptDate > today()) && t('arx.v.date'),
      amount: bad('amount') || (brings <= 0 && t('arx.v.brings')), tds: bad('tds'), tdsSection: n(f.tds) > 0 && !f.tdsSection.trim() && t('arx.v.section'), gstTds: bad('gstTds'), retention: bad('retention'),
      allocations: (onAccount < -0.005 || plan.some((i) => !amountOk(alloc[i.id] ?? '') || i.take > i.balance + 0.005)) && t('arx.v.over'),
    }, summary(t))) return;
    const r = await run(() => ar.createReceipt({ partnerId: Number(f.partnerId), receiptDate: f.receiptDate, bankAccountId: Number(f.bankAccountId), reference: f.reference || null, amount: f.amount || '0', tds: f.tds || '0', tdsSection: n(f.tds) ? f.tdsSection : null, gstTds: f.gstTds || '0', retention: f.retention || '0', auto, ...(auto ? {} : { allocations: plan.filter((i) => i.take > 0).map((i) => ({ invoiceId: i.id, amount: i.take.toFixed(2) })) }), post }), post ? t('ar.posted') : t('jn.saved'));
    if (r) navigateTo(`/finance/receivables?receipt=${r.id}`);
  };
  return (
    <form className="mdm-panel" data-testid="ar-receipt-form" onSubmit={(e) => { e.preventDefault(); save(false); }} noValidate>
      <FormErrors error={error} labels={labels} testid="ar-receipt-errors" />
      <div className="form-grid">
        <Field label={t('ar.client')} name="partnerId" error={error}><select name="partnerId" value={f.partnerId} onChange={set('partnerId')} style={big} data-testid="ar-client"><option value="">—</option>{clients.data.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
        <Field label={t('ar.date')} name="receiptDate" error={error}><input name="receiptDate" type="date" value={f.receiptDate} max={today()} onChange={set('receiptDate')} style={big} /></Field>
        <Field label={t('ar.bank')} name="bankAccountId" error={error}><select name="bankAccountId" value={f.bankAccountId} onChange={set('bankAccountId')} style={big} data-testid="ar-bank"><option value="">—</option>{banks.data.map((b) => <option key={b.id} value={b.id}>{b.name} {b.account}</option>)}</select></Field>
        <Field label={t('ar.reference')} name="reference" error={error}><input name="reference" value={f.reference} onChange={set('reference')} style={big} maxLength={60} data-testid="ar-ref" /></Field>
        <Field label={t('ar.received')} name="amount" error={error}><input name="amount" inputMode="decimal" value={f.amount} onChange={set('amount')} style={big} data-testid="ar-amount" /></Field>
        <Field label={t('ar.tds')} name="tds" error={error}><input name="tds" inputMode="decimal" value={f.tds} onChange={set('tds')} style={big} data-testid="ar-tds" /></Field>
        {n(f.tds) > 0 && <Field label={t('ar.tdsSection')} name="tdsSection" error={error}><input name="tdsSection" value={f.tdsSection} onChange={set('tdsSection')} style={big} maxLength={20} /></Field>}
        <Field label={t('ar.gstTds')} name="gstTds" error={error}><input name="gstTds" inputMode="decimal" value={f.gstTds} onChange={set('gstTds')} style={big} data-testid="ar-gsttds" /></Field>
        <Field label={t('ar.retention')} name="retention" error={error}><input name="retention" inputMode="decimal" value={f.retention} onChange={set('retention')} style={big} data-testid="ar-retention" /></Field>
      </div>
      <h2 id="ar-alloc-h">{t('ar.allocation')}</h2>
      <label className="pe-check"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} data-testid="ar-auto" />{t('ar.oldestFirst')}</label>
      {!f.partnerId ? <p className="muted">{t('ar.pickClient')}</p> : open.isPending ? <Skeleton label={t('ar.allocation')} rows={3} /> : plan.length === 0 ? <EmptyState compact title={t('ar.noOpen')} message={t('ar.noOpenBody')} /> : (
        <ul className="lp-list" aria-labelledby="ar-alloc-h" data-testid="ar-alloc" id="allocations" tabIndex={-1}>{plan.map((i) => (
          <li key={i.id} className="pm-row" data-testid="ar-alloc-row">
            <span className="pm-row-main"><strong>{i.invoiceNo ?? i.docNo}</strong> · {t('ar.due')} {i.dueDate}{i.daysOverdue ? ` · ${t('ar.overdueDays', { n: i.daysOverdue })}` : ''}<br /><span className="muted small">{t('ar.open')} {money(i.balance)}</span></span>
            {auto ? <span className="num" data-testid={`ar-take-${i.id}`}>{money(i.take)}</span> : <input inputMode="decimal" aria-label={t('ar.allocateTo', { ref: i.invoiceNo ?? i.docNo })} value={alloc[i.id] ?? ''} onChange={(e) => setAlloc({ ...alloc, [i.id]: e.target.value })} style={{ ...big, width: '9rem' }} />}
          </li>))}</ul>)}
      <div className="ff-actionbar" data-testid="ar-totals"><span>{t('ar.brings')} <strong data-testid="ar-brings">{money(brings)}</strong></span><span>{t('ar.allocated')} <strong>{money(allocated)}</strong></span><span>{t('ar.onAccount')} <strong data-testid="ar-onaccount" style={onAccount < 0 ? { color: 'var(--erp-color-status-error-fg)' } : undefined}>{money(onAccount)}</strong></span>
        <button type="submit" className="btn" style={big} disabled={busy} aria-busy={busy || undefined} data-testid="ar-save">{t('jn.saveDraft')}</button>
        <button type="button" className="btn btn-primary" style={big} disabled={busy} aria-busy={busy || undefined} onClick={() => save(true)} data-testid="ar-post">{t('ar.post')}</button></div>
    </form>
  );
}

// ---- other income (FR-01) ----
function IncomeForm() {
  const t = useT('fin'); const clients = useQuery({ queryKey: ['gl', 'ap-partners'], queryFn: () => gl.options(), retry: false }); const parties = useQuery({ queryKey: ['gl', 'ar-clients'], queryFn: ar.clients, retry: false });
  const [f, setF] = useState({ partnerId: '', projectId: '', incomeKind: 'SCRAP', incomeAccountId: '', description: '', invoiceNo: '', invoiceDate: today(), amount: '', gst: '' }); const { error, setError, busy, run } = useGlRunner();
  if (parties.error?.status === 403) return <NoPermission what={t('ar.newIncome')} permission="fin.invoice.create" />;
  if (clients.isPending || parties.isPending) return <Skeleton label={t('ar.newIncome')} rows={4} />;
  if (parties.isError) return <ErrorState error={parties.error} onRetry={parties.refetch} />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const labels = { partnerId: t('ar.party'), incomeAccountId: t('ar.incomeAccount'), description: t('ap.for'), invoiceDate: t('ar.date'), amount: t('ap.amount'), gst: t('ap.gst') };
  const save = async (submit) => {
    if (!check(setError, {
      partnerId: !f.partnerId && t('arx.v.party'), incomeAccountId: !f.incomeAccountId && t('arx.v.incomeAccount'), description: f.description.trim().length < 3 && t('arx.v.description'),
      invoiceDate: !ISO.test(f.invoiceDate) && t('arx.v.date'), amount: (!f.amount || !amountOk(f.amount) || Number(f.amount) <= 0) && t('arx.v.amount'), gst: !amountOk(f.gst) && t('arx.v.amount'),
    }, summary(t))) return;
    const r = await run(async () => { const x = await ar.createInvoice({ partnerId: Number(f.partnerId), projectId: f.projectId ? Number(f.projectId) : null, incomeKind: f.incomeKind, incomeAccountId: Number(f.incomeAccountId), description: f.description, invoiceNo: f.invoiceNo || null, invoiceDate: f.invoiceDate, amount: f.amount || '0', gst: f.gst || '0' }); if (submit) await ar.invoiceAct(x.id, 'submit'); return x; }, submit ? t('jn.submitted') : t('jn.saved'));
    if (r) navigateTo(`/finance/receivables?id=${r.id}`);
  };
  return (
    <form className="mdm-panel" data-testid="ar-income-form" onSubmit={(e) => { e.preventDefault(); save(false); }} noValidate>
      <FormErrors error={error} labels={labels} testid="ar-income-errors" />
      <div className="form-grid">
        <Field label={t('ar.party')} name="partnerId" error={error}><select name="partnerId" value={f.partnerId} onChange={set('partnerId')} style={big} data-testid="ar-inc-party"><option value="">—</option>{parties.data.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
        <Field label={t('ap.project')} name="projectId" error={error}><select name="projectId" value={f.projectId} onChange={set('projectId')} style={big}><option value="">—</option>{(clients.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
        <Field label={t('ar.kind')} name="incomeKind" error={error}><select name="incomeKind" value={f.incomeKind} onChange={set('incomeKind')} style={big}>{['SCRAP', 'HIRE_OUT', 'RENT', 'OTHER'].map((k) => <option key={k} value={k}>{t(`ar.k.${k}`)}</option>)}</select></Field>
        <Field label={t('ar.incomeAccount')} name="incomeAccountId" error={error}><select name="incomeAccountId" value={f.incomeAccountId} onChange={set('incomeAccountId')} style={big} data-testid="ar-inc-account"><option value="">—</option>{(clients.data?.accounts ?? []).filter((a) => String(a.code).startsWith('4') && !a.control).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></Field>
        <Field label={t('ap.for')} name="description" error={error}><input name="description" value={f.description} onChange={set('description')} style={big} maxLength={300} data-testid="ar-inc-desc" /></Field>
        <Field label={t('ar.invoiceNo')} name="invoiceNo" error={error}><input name="invoiceNo" value={f.invoiceNo} onChange={set('invoiceNo')} style={big} maxLength={60} /></Field>
        <Field label={t('ar.date')} name="invoiceDate" error={error}><input name="invoiceDate" type="date" value={f.invoiceDate} onChange={set('invoiceDate')} style={big} /></Field>
        <Field label={t('ap.amount')} name="amount" error={error}><input name="amount" inputMode="decimal" value={f.amount} onChange={set('amount')} style={big} data-testid="ar-inc-amount" /></Field>
        <Field label={t('ap.gst')} name="gst" error={error}><input name="gst" inputMode="decimal" value={f.gst} onChange={set('gst')} style={big} /></Field>
      </div>
      <div className="ff-actionbar"><span>{t('pm.total')} <strong>{money((Number(f.amount) || 0) + (Number(f.gst) || 0))}</strong></span><button type="submit" className="btn" style={big} disabled={busy} aria-busy={busy || undefined} data-testid="ar-inc-save">{t('jn.saveDraft')}</button><button type="button" className="btn btn-primary" style={big} disabled={busy} aria-busy={busy || undefined} onClick={() => save(true)} data-testid="ar-inc-submit">{t('jn.saveSubmit')}</button></div>
    </form>
  );
}

// ---- one receivable ----
function Invoice({ id }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'ar-invoice', id], queryFn: () => ar.invoice(id), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); usePageTitle(t('ar.title'));
  const [fu, setFu] = useState({ date: today(), action: 'CALL', notes: '', contact: '', promisedDate: '', promised: '', nextDate: '' }); const [cn, setCn] = useState({ reason: 'RATE_REVISION', taxable: '', description: '' }); const [wo, setWo] = useState({ amount: '', reason: '' });
  // which form the last error belongs to: its summary shows there, with the values typed kept
  const [at, setAt] = useState(null); const [ask, setAsk] = useState(null); const dl = useDownload(); const dun = useDownload();
  const g = guardOf(q, t('ar.title'), 'fin.invoice.view', { testid: 'ar-missing', title: t('arx.missing'), body: t('arx.missingBody'), to: '/finance/receivables', back: t('ar.title') }); if (g) return g; const x = q.data; const c = x.can ?? {};
  const row = (k, v, tid) => <tr><th scope="row">{t(k)}</th><td data-testid={tid}>{v}</td></tr>;
  const errOf = (k) => (at === k ? error : null);
  const act = (k, fn, done) => { setAt(k); return run(fn, done); };
  const fail = (k, problems) => { setAt(k); return check(setError, problems, summary(t)); };
  const sendFu = (e) => {
    e.preventDefault();
    if (!fail('fu', { notes: fu.notes.trim().length < 3 && t('arx.v.notes'), date: (!ISO.test(fu.date) || fu.date > today()) && t('arx.v.date'), promised: !amountOk(fu.promised) && t('arx.v.amount'), promisedDate: Boolean(fu.promised) && !fu.promisedDate && t('arx.v.promise') })) return;
    act('fu', () => ar.followup(x.id, { date: fu.date, action: fu.action, notes: fu.notes, contact: fu.contact || null, promisedDate: fu.promisedDate || null, promised: fu.promised || null, nextDate: fu.nextDate || null }), t('ar.logged')).then((r) => { if (r) setFu({ ...fu, notes: '', promisedDate: '', promised: '' }); });
  };
  const sendCn = (e) => {
    e.preventDefault();
    if (!fail('cn', { taxable: (!cn.taxable || !amountOk(cn.taxable) || Number(cn.taxable) <= 0) && t('arx.v.amount'), description: cn.description.trim().length < 3 && t('arx.v.description') })) return;
    act('cn', () => ar.createCreditNote({ invoiceId: x.id, reason: cn.reason, noteDate: today(), description: cn.description, taxable: cn.taxable || '0' })).then((r) => { if (r) navigateTo(`/finance/receivables?cn=${r.id}`); });
  };
  const sendWo = (e) => {
    e.preventDefault();
    if (!fail('wo', { amount: (!wo.amount || !amountOk(wo.amount) || Number(wo.amount) <= 0 || Number(wo.amount) > x.balance + 0.005) && t('arx.v.writeOff', { amount: money(x.balance) }), reason: wo.reason.trim().length < 5 && t('gl.v.reason') })) return;
    act('wo', async () => { const r = await ar.createWriteOff({ invoiceId: x.id, amount: wo.amount || '0', reason: wo.reason }); await ar.writeOffAct(r.id, 'submit'); return r; }, t('jn.submitted')).then((r) => { if (r) setWo({ amount: '', reason: '' }); });
  };
  return (
    <div data-testid="ar-invoice" data-status={x.status}>
      <PageHeader id="ar-h" title={<>{x.invoiceNo ?? x.docNo} <StatusBadge status={JN_TONE[x.status]} label={t(`pm.st.${x.status}`)} />{x.daysOverdue > 0 && <> <StatusBadge status="REJECTED" label={t('ar.overdueDays', { n: x.daysOverdue })} /></>}</>} subtitle={x.client} meta={<><Link to="/finance/receivables">{t('ar.title')}</Link> · {x.docNo} · {t(`ar.src.${x.source}`)}</>} />
      <KpiRow label={t('ar.title')}><KpiTile label={t('pm.amount')} value={money(x.amount)} amount={x.amount} kind="money" /><KpiTile label={t('ar.balance')} value={money(x.balance)} amount={x.balance} kind="money" valueTestid="ar-balance" /><KpiTile label={t('ar.interest')} value={money(x.interest)} amount={x.interest} kind="money" /></KpiRow>
      {at == null && <FormErrors error={error} testid="ar-errors" />}{note && <p className="mdm-banner" role="status" data-testid="ar-note">{note}</p>}
      <div className="table-scroll"><table className="data-table gl-figures"><tbody>
        {row('ar.date', x.invoiceDate)}{row('ar.due', x.dueDate)}{row('ar.received', money(x.received))}{row('ar.credited', money(x.credited))}{row('ar.writtenOff', money(x.writtenOff))}
        {x.interestPct > 0 && row('ar.interestRate', `${x.interestPct}%`)}{x.promisedDate && row('ar.promised', x.promisedDate)}{x.description && row('ap.for', x.description)}
        {x.journalId && row('jn.voucher', <Link to={`/finance/journals?id=${x.journalId}`}>{t('common.open')}</Link>)}
      </tbody></table></div>
      <div className="actions-row no-print">
        {c.submit && <button type="button" className="btn btn-primary" style={big} disabled={busy} onClick={() => act(null, () => ar.invoiceAct(x.id, 'submit'), t('jn.submitted'))} data-testid="ar-submit">{t('act.submit')}</button>}
        {c.withdraw && <button type="button" className="btn" style={big} disabled={busy} onClick={() => setAsk('withdraw')} data-testid="ar-withdraw">{t('act.withdraw')}</button>}
        {c.cancel && <button type="button" className="btn" style={big} disabled={busy} onClick={() => setAsk('cancel')} data-testid="ar-cancel">{t('act.cancel')}</button>}
        {c.receipt && <button type="button" className="btn btn-primary" style={big} onClick={() => navigateTo(`/finance/receivables?new=receipt&partnerId=${x.partnerId}`)} data-testid="ar-inv-receipt">{t('ar.newReceipt')}</button>}
        {c.print && x.balance > 0 && x.daysOverdue > 0 && <button type="button" className="btn" style={big} disabled={dun.busy} aria-busy={dun.busy || undefined} onClick={() => dun.get(`/invoices/${x.id}/dunning`, `reminder-${x.docNo.replaceAll('/', '-')}.pdf`).then(() => q.refetch())} data-testid="ar-dunning">{dun.busy ? t('gl.exporting') : t('ar.dunning')}</button>}
        {c.print && <DownloadButton dl={dl} path={`/invoices/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('act.print')} testid="ar-print" />}
      </div>
      <DownloadError dl={dl} testid="ar-print-error" /><DownloadError dl={dun} testid="ar-dunning-error" />
      {ask && <AskPanel title={`${t(`act.${ask}`)} · ${x.invoiceNo ?? x.docNo}`} question={t(`arx.${ask}Q`)} needReason confirm={t(`act.${ask}`)} busy={busy} onClose={() => setAsk(null)} onConfirm={({ reason }) => act(null, () => ar.invoiceAct(x.id, ask, { reason })).then((r) => { if (r) setAsk(null); })} testid="ar-ask" />}
      <Decide x={x} run={(fn, done) => act(null, fn, done)} busy={busy} />
      {x.allocations?.length > 0 && <div className="table-scroll"><table className="data-table gl-figures"><caption>{t('ar.settledBy')}</caption><thead><tr><th scope="col">{t('ar.receipt')}</th><th scope="col">{t('ar.date')}</th><th scope="col">{t('ar.reference')}</th><th scope="col" className="num">{t('pm.amount')}</th></tr></thead><tbody>{x.allocations.map((a) => <tr key={a.id}><td data-label={t('ar.receipt')}><Link to={`/finance/receivables?receipt=${a.receiptId}`}>{a.receiptNo}</Link></td><td data-label={t('ar.date')}>{a.date}</td><td data-label={t('ar.reference')}>{a.reference ?? ''}</td><td className="num" data-label={t('pm.amount')}>{money(a.amount)}</td></tr>)}</tbody></table></div>}
      {(x.creditNotes?.length > 0 || x.writeOffs?.length > 0) && <ul className="lp-list" aria-label={t('ar.adjustments')}>{x.creditNotes.map((n) => <li key={`c${n.id}`}><Link to={`/finance/receivables?cn=${n.id}`}>{n.docNo}</Link> · {t(`ar.r.${n.reason}`)} · {money(n.total)} · {t(`pm.st.${n.status}`)}</li>)}{x.writeOffs.map((w) => <li key={`w${w.id}`}><Link to={`/finance/receivables?wo=${w.id}`}>{w.docNo}</Link> · {t('ar.writeOff')} · {money(w.amount)} · {t(`pm.st.${w.status}`)}</li>)}</ul>}
      {c.followup && <form className="mdm-panel no-print" data-testid="ar-followup" onSubmit={sendFu} noValidate>
        <h2>{t('ar.logFollowup')}</h2>
        <FormErrors error={errOf('fu')} labels={{ notes: t('ar.notes'), date: t('ar.date'), promised: t('ar.promisedAmount'), promisedDate: t('ar.promisedDate'), action: t('ar.action'), contact: t('ar.contact') }} testid="ar-fu-errors" />
        <div className="form-grid">
          <Field label={t('ar.action')} name="action" error={errOf('fu')}><select name="action" value={fu.action} onChange={(e) => setFu({ ...fu, action: e.target.value })} style={big}>{['CALL', 'EMAIL', 'VISIT', 'LETTER', 'REMINDER'].map((k) => <option key={k} value={k}>{t(`ar.a.${k}`)}</option>)}</select></Field>
          <Field label={t('ar.date')} name="date" error={errOf('fu')}><input name="date" type="date" value={fu.date} max={today()} onChange={(e) => setFu({ ...fu, date: e.target.value })} style={big} /></Field>
          <Field label={t('ar.notes')} name="notes" error={errOf('fu')}><input name="notes" value={fu.notes} onChange={(e) => setFu({ ...fu, notes: e.target.value })} style={big} maxLength={500} data-testid="ar-fu-notes" /></Field>
          <Field label={t('ar.contact')} name="contact" error={errOf('fu')}><input name="contact" value={fu.contact} onChange={(e) => setFu({ ...fu, contact: e.target.value })} style={big} maxLength={100} /></Field>
          <Field label={t('ar.promisedDate')} name="promisedDate" error={errOf('fu')}><input name="promisedDate" type="date" value={fu.promisedDate} onChange={(e) => setFu({ ...fu, promisedDate: e.target.value })} style={big} data-testid="ar-fu-promise" /></Field>
          <Field label={t('ar.promisedAmount')} name="promised" error={errOf('fu')}><input name="promised" inputMode="decimal" value={fu.promised} onChange={(e) => setFu({ ...fu, promised: e.target.value })} style={big} data-testid="ar-fu-amount" /></Field>
        </div>
        <div className="actions-row"><button type="submit" className="btn btn-primary" style={big} disabled={busy} data-testid="ar-fu-save">{t('ar.log')}</button></div>
      </form>}
      {x.followups?.length > 0 && <ul className="lp-list" aria-label={t('ar.followups')} data-testid="ar-followups">{x.followups.map((f) => <li key={f.id}>{f.date} · <strong>{t(`ar.a.${f.action}`)}</strong> · {f.notes}{f.contact ? ` · ${f.contact}` : ''}{f.promisedDate ? ` · ${t('ar.promised')} ${f.promisedDate}${f.promised ? ` ${money(f.promised)}` : ''}` : ''} · {f.by}{f.taskId ? <> · <Link to={`/tasks/task?id=${f.taskId}`} data-testid="ar-followup-task">{t('ar.followupTask')}</Link></> : null}</li>)}</ul>}
      {c.creditNote && <form className="mdm-panel no-print" data-testid="ar-cn-form" onSubmit={sendCn} noValidate>
        <h2>{t('ar.newCreditNote')}</h2>
        <FormErrors error={errOf('cn')} labels={{ taxable: t('ar.taxable'), description: t('ap.for'), reason: t('ar.reason') }} testid="ar-cn-errors" />
        <div className="form-grid">
          <Field label={t('ar.reason')} name="reason" error={errOf('cn')}><select name="reason" value={cn.reason} onChange={(e) => setCn({ ...cn, reason: e.target.value })} style={big}>{['RATE_REVISION', 'DISPUTE', 'QUANTITY', 'OTHER'].map((k) => <option key={k} value={k}>{t(`ar.r.${k}`)}</option>)}</select></Field>
          <Field label={t('ar.taxable')} name="taxable" error={errOf('cn')}><input name="taxable" inputMode="decimal" value={cn.taxable} onChange={(e) => setCn({ ...cn, taxable: e.target.value })} style={big} data-testid="ar-cn-taxable" /></Field>
          <Field label={t('ap.for')} name="description" error={errOf('cn')}><input name="description" value={cn.description} onChange={(e) => setCn({ ...cn, description: e.target.value })} style={big} maxLength={300} data-testid="ar-cn-desc" /></Field>
        </div>
        <div className="actions-row"><button type="submit" className="btn" style={big} disabled={busy} data-testid="ar-cn-save">{t('jn.saveDraft')}</button></div>
      </form>}
      {c.writeOff && <form className="mdm-panel no-print" data-testid="ar-wo-form" onSubmit={sendWo} noValidate>
        <h2>{t('ar.proposeWriteOff')}</h2>
        <FormErrors error={errOf('wo')} labels={{ amount: t('pm.amount'), reason: t('ar.reason') }} testid="ar-wo-errors" />
        <div className="form-grid">
          <Field label={t('pm.amount')} name="amount" error={errOf('wo')}><input name="amount" inputMode="decimal" value={wo.amount} onChange={(e) => setWo({ ...wo, amount: e.target.value })} style={big} data-testid="ar-wo-amount" /></Field>
          <Field label={t('ar.reason')} name="reason" error={errOf('wo')}><input name="reason" value={wo.reason} onChange={(e) => setWo({ ...wo, reason: e.target.value })} style={big} maxLength={300} data-testid="ar-wo-reason" /></Field>
        </div>
        <div className="actions-row"><button type="submit" className="btn" style={big} disabled={busy} data-testid="ar-wo-save">{t('ar.sendWriteOff')}</button></div>
      </form>}
    </div>
  );
}
function Receipt({ id }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'ar-receipt', id], queryFn: () => ar.receipt(id), retry: false }); const { error, note, busy, run } = useGlRunner(); usePageTitle(t('ar.receipt')); const [ask, setAsk] = useState(false);
  const g = guardOf(q, t('ar.receipt'), 'fin.receipt.view', { testid: 'ar-missing', title: t('arx.recMissing'), body: t('arx.recMissingBody'), to: '/finance/receivables?tab=receipts', back: t('ar.receipts') }); if (g) return g; const x = q.data; const c = x.can ?? {};
  const row = (k, v, tid) => <tr><th scope="row">{t(k)}</th><td data-testid={tid}>{v}</td></tr>;
  return (
    <div data-testid="ar-receipt" data-status={x.status}>
      <PageHeader id="arr-h" title={<>{x.docNo} <StatusBadge status={JN_TONE[x.status]} label={x.status === 'APPROVED' ? t('ar.postedState') : t(`pm.st.${x.status}`)} /></>} subtitle={x.client} meta={<><Link to="/finance/receivables?tab=receipts">{t('ar.receipts')}</Link> · {x.date} · {x.bank}</>} />
      <KpiRow label={t('ar.receipt')}><KpiTile label={t('ar.received')} value={money(x.amount)} amount={x.amount} kind="money" /><KpiTile label={t('ar.brings')} value={money(x.gross)} amount={x.gross} kind="money" /><KpiTile label={t('ar.onAccount')} value={money(x.unallocated)} amount={x.unallocated} kind="money" valueTestid="ar-r-onaccount" /></KpiRow>
      <FormErrors error={error} testid="ar-errors" />{note && <p className="mdm-banner" role="status" data-testid="ar-note">{note}</p>}
      <div className="table-scroll"><table className="data-table gl-figures"><tbody>{row('ar.reference', x.reference ?? '—')}{row('ar.tds', `${money(x.tds)}${x.tdsSection ? ` · ${x.tdsSection} · ${x.tdsQuarter}` : ''}${x.tds ? ` · ${x.tdsMatched ? t('ar.in26as') : t('ar.not26as')}` : ''}`)}{row('ar.gstTds', money(x.gstTds))}{row('ar.retention', money(x.retention))}{x.journalId && row('jn.voucher', <Link to={`/finance/journals?id=${x.journalId}`}>{t('common.open')}</Link>)}</tbody></table></div>
      <div className="actions-row no-print">
        {c.post && <button type="button" className="btn btn-primary" style={big} disabled={busy} onClick={() => run(() => ar.receiptAct(x.id, 'submit'), t('ar.posted'))} data-testid="ar-r-post">{t('ar.post')}</button>}
        {c.allocate && <button type="button" className="btn" style={big} disabled={busy} onClick={() => run(() => ar.receiptAct(x.id, 'allocate', { auto: true }), t('ar.allocatedDone'))} data-testid="ar-r-allocate">{t('ar.allocateOldest')}</button>}
        {c.tdsMatch && <button type="button" className="btn" style={big} disabled={busy} onClick={() => run(() => ar.receiptAct(x.id, 'tds-matched', { matched: !x.tdsMatched }))} data-testid="ar-r-26as">{x.tdsMatched ? t('ar.unmark26as') : t('ar.mark26as')}</button>}
        {c.cancel && <button type="button" className="btn" style={big} disabled={busy} onClick={() => setAsk(true)} data-testid="ar-r-cancel">{t('act.cancel')}</button>}
      </div>
      {ask && <AskPanel title={`${t('act.cancel')} · ${x.docNo}`} question={t('arx.recCancelQ')} needReason confirm={t('act.cancel')} busy={busy} onClose={() => setAsk(false)} onConfirm={({ reason }) => run(() => ar.receiptAct(x.id, 'cancel', { reason })).then((r) => { if (r) setAsk(false); })} testid="ar-ask" />}
      {x.allocations?.length > 0 && <div className="table-scroll"><table className="data-table gl-figures"><caption>{t('ar.allocation')}</caption><thead><tr><th scope="col">{t('ar.invoiceNo')}</th><th scope="col">{t('ar.date')}</th><th scope="col" className="num">{t('pm.amount')}</th></tr></thead><tbody>{x.allocations.map((a) => <tr key={a.id}><td data-label={t('ar.invoiceNo')}><Link to={`/finance/receivables?id=${a.invoiceId}`}>{a.invoiceNo ?? a.docNo}</Link></td><td data-label={t('ar.date')}>{a.on}</td><td className="num" data-label={t('pm.amount')}>{money(a.amount)}</td></tr>)}</tbody></table></div>}
    </div>
  );
}
function Approvable({ id, kind }) {
  const t = useT('fin'); const fetcher = kind === 'cn' ? ar.creditNote : ar.writeOff; const actor = kind === 'cn' ? ar.creditNoteAct : ar.writeOffAct;
  const q = useQuery({ queryKey: ['gl', `ar-${kind}`, id], queryFn: () => fetcher(id), retry: false }); const { error, note, busy, run } = useGlRunner(); usePageTitle(kind === 'cn' ? t('ar.creditNote') : t('ar.writeOff')); const [ask, setAsk] = useState(null);
  const what = kind === 'cn' ? t('ar.creditNote') : t('ar.writeOff');
  const g = guardOf(q, what, kind === 'cn' ? 'fin.credit_note.view' : 'fin.writeoff.view', { testid: 'ar-missing', title: t('arx.docMissing', { what }), body: t('arx.docMissingBody'), to: '/finance/receivables', back: t('ar.title') }); if (g) return g; const x = q.data; const c = x.can ?? {};
  return (
    <div data-testid={`ar-${kind}`} data-status={x.status}>
      <PageHeader id="arx-h" title={<>{x.docNo} <StatusBadge status={JN_TONE[x.status]} label={t(`pm.st.${x.status}`)} /></>} subtitle={x.client} meta={<><Link to={`/finance/receivables?id=${x.invoiceId}`}>{x.invoiceNo ?? x.invoiceDoc ?? t('ar.title')}</Link> · {kind === 'cn' ? t(`ar.r.${x.reason}`) : x.reason}</>} />
      <KpiRow label={x.docNo}><KpiTile label={t('pm.total')} value={money(x.total ?? x.amount)} amount={x.total ?? x.amount} kind="money" />{kind === 'cn' && <KpiTile label={t('arPages.gst')} value={money((x.cgst ?? 0) + (x.sgst ?? 0) + (x.igst ?? 0))} amount={(x.cgst ?? 0) + (x.sgst ?? 0) + (x.igst ?? 0)} kind="money" />}</KpiRow>
      {kind === 'cn' && <p>{x.description}{x.irnRequired ? ` · ${t('ar.irnBy', { date: x.irnDueDate })}` : ''}</p>}
      <FormErrors error={error} testid="ar-errors" />{note && <p className="mdm-banner" role="status" data-testid="ar-note">{note}</p>}
      <div className="actions-row no-print">
        {c.submit && <button type="button" className="btn btn-primary" style={big} disabled={busy} onClick={() => run(() => actor(x.id, 'submit'), t('jn.submitted'))} data-testid="ar-x-submit">{t('act.submit')}</button>}
        {c.withdraw && <button type="button" className="btn" style={big} disabled={busy} onClick={() => setAsk('withdraw')} data-testid="ar-x-withdraw">{t('act.withdraw')}</button>}
        {c.cancel && <button type="button" className="btn" style={big} disabled={busy} onClick={() => setAsk('cancel')} data-testid="ar-x-cancel">{t('act.cancel')}</button>}
      </div>
      {ask && <AskPanel title={`${t(`act.${ask}`)} · ${x.docNo}`} question={t(`arx.doc${ask === 'cancel' ? 'Cancel' : 'Withdraw'}Q`, { what })} needReason confirm={t(`act.${ask}`)} busy={busy} onClose={() => setAsk(null)} onConfirm={({ reason }) => run(() => actor(x.id, ask, { reason })).then((r) => { if (r) setAsk(null); })} testid="ar-ask" />}
      <Decide x={x} run={run} busy={busy} />
    </div>
  );
}
function AgeingTiles() {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'ar-ageing'], queryFn: () => ar.ageing({}), retry: false });
  if (q.isPending) return <Skeleton label={t('ar.ageing')} rows={1} />; if (q.isError) return null; const a = q.data.totals;
  return (<KpiRow label={t('ar.ageing')}><KpiTile label={t('ar.totalOpen')} value={money(a.total)} amount={a.total} kind="money" valueTestid="ar-total-open" /><KpiTile label={t('ar.b.current')} value={money(a.current)} amount={a.current} kind="money" /><KpiTile label={t('ar.b.1')} value={money(a.b1)} amount={a.b1} kind="money" /><KpiTile label={t('ar.b.31')} value={money(a.b31)} amount={a.b31} kind="money" /><KpiTile label={t('ar.b.61')} value={money(a.b61)} amount={a.b61} kind="money" /><KpiTile label={t('ar.b.91')} value={money(a.b91)} amount={a.b91} kind="money" /><KpiTile label={t('arPages.dso')} value={q.data.dso == null ? '—' : t('ar.days', { n: q.data.dso })} /></KpiRow>);
}
function CreditNoteList() {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'ar-cns'], queryFn: ar.creditNotes, retry: false }); const g = guardOf(q, t('ar.creditNotes'), 'fin.credit_note.view'); if (g) return g;
  return q.data.length === 0 ? <EmptyState compact title={t('ar.noCreditNotes')} message={t('ar.noCreditNotesBody')} /> : <ul className="lp-list" aria-label={t('ar.creditNotes')} data-testid="ar-cn-list">{q.data.map((n) => <li key={n.id} style={{ minHeight: 'var(--erp-target-min)' }}><Link to={`/finance/receivables?cn=${n.id}`}>{n.docNo}</Link> · {n.client} · {t(`ar.r.${n.reason}`)} · {money(n.total)} · {t(`pm.st.${n.status}`)}</li>)}</ul>;
}
const AR_TABS = ['invoices', 'receipts', 'notes', 'ageing'];
export function ReceivablesPage() {
  const t = useT('fin'); usePageTitle(t('ar.title')); const sp = useSearch(); const session = useSession();
  const [tab, setTabRaw] = useState(AR_TABS.includes(sp.get('tab')) ? sp.get('tab') : 'invoices');
  const setTab = (k) => { if (k !== tab) clearListAddress(); setTabRaw(k); keepInAddress({ tab: k === 'invoices' ? '' : k }); };
  const n = (k) => Number(sp.get(k)) || null;
  // a form opened by its link is offered only to who may save it (the server checks again)
  const may = (permission, el, what) => (session.isPending ? <Skeleton label={what} rows={4} /> : can(session.data, permission) ? el : <NoPermission what={what} permission={permission} />);
  if (n('id')) return <section aria-labelledby="ar-h" className="fin-masters"><Invoice id={n('id')} /></section>;
  if (n('receipt')) return <section aria-labelledby="arr-h" className="fin-masters"><Receipt id={n('receipt')} /></section>;
  if (n('cn')) return <section aria-labelledby="arx-h" className="fin-masters"><Approvable id={n('cn')} kind="cn" /></section>;
  if (n('wo')) return <section aria-labelledby="arx-h" className="fin-masters"><Approvable id={n('wo')} kind="wo" /></section>;
  if (sp.get('new') === 'receipt') return <section aria-labelledby="arn-h" className="fin-masters"><PageHeader id="arn-h" title={t('ar.newReceipt')} subtitle={t('ar.newReceiptIntro')} meta={<Link to="/finance/receivables">{t('ar.title')}</Link>} />{may('fin.receipt.create', <ReceiptForm partnerId={n('partnerId')} />, t('ar.newReceipt'))}</section>;
  if (sp.get('new') === 'income') return <section aria-labelledby="ari-h" className="fin-masters"><PageHeader id="ari-h" title={t('ar.newIncome')} subtitle={t('ar.newIncomeIntro')} meta={<Link to="/finance/receivables">{t('ar.title')}</Link>} />{may('fin.invoice.create', <IncomeForm />, t('ar.newIncome'))}</section>;
  return (
    <section aria-labelledby="ars-h" data-testid="ar-receivables" className="fin-masters"><PageHeader id="ars-h" title={t('ar.title')} subtitle={t('ar.intro')} meta={<Link to="/finance/collections">{t('ar.collections')}</Link>} actions={can(session.data, 'fin.receipt.create') ? <button type="button" className="btn btn-primary" style={big} onClick={() => navigateTo('/finance/receivables?new=receipt')} data-testid="ar-new-receipt">{t('ar.newReceipt')}</button> : null} />
      <AgeingTiles />
      <Tabs tabs={[['invoices', t('ar.title')], ['receipts', t('ar.receipts')], ['notes', t('ar.creditNotes')], ['ageing', t('ar.ageingDso')]]} tab={tab} setTab={setTab} label={t('ar.title')} prefix="ar-tab" />
      <div role="tabpanel" id="ar-tab-panel" aria-labelledby={`ar-tab-${tab}`}>
        {tab === 'invoices' && <ListReport listCode="fin.ar_invoices" endpoint="/fin/invoices" exportEndpoint="/ui/lists/fin.ar_invoices/export" csvExportEndpoint="/fin/invoices/export" exportPermission="fin.invoice.export" address clampPage title={t('ar.title')} session={session.data} rowHref={(r) => `/finance/receivables?id=${r.id}`} onOpen={(r) => navigateTo(`/finance/receivables?id=${r.id}`)} cardFields={['invoiceNo', 'client', 'dueDate', 'balance', 'overdue', 'status']} statusKey="status" dateKey="dueDate"
          newAction={{ label: t('ar.newIncome'), permission: 'fin.invoice.create', onClick: () => navigateTo('/finance/receivables?new=income') }} empty={{ title: t('ar.emptyTitle'), text: t('ar.emptyBody') }} />}
        {tab === 'receipts' && <ListReport listCode="fin.ar_receipts" endpoint="/fin/receipts" exportEndpoint="/ui/lists/fin.ar_receipts/export" csvExportEndpoint="/fin/receipts/export" exportPermission="fin.receipt.export" address clampPage title={t('ar.receipts')} session={session.data} rowHref={(r) => `/finance/receivables?receipt=${r.id}`} onOpen={(r) => navigateTo(`/finance/receivables?receipt=${r.id}`)} cardFields={['docNo', 'client', 'date', 'amount', 'unallocated', 'status']} statusKey="status" dateKey="date"
          newAction={{ label: t('ar.newReceipt'), permission: 'fin.receipt.create', onClick: () => navigateTo('/finance/receivables?new=receipt') }} empty={{ title: t('ar.noReceipts'), text: t('ar.noReceiptsBody') }} />}
        {tab === 'notes' && <CreditNoteList />}
        {tab === 'ageing' && <Ageing projectId={n('projectId')} />}
      </div>
    </section>
  );
}

// ---- collections: the worklist, the client statement, the ageing and DSO, the TDS deducted by clients ----
const BUCKETS = ['0', '30', '60', '90'];
function Worklist() {
  const t = useT('fin'); const sp = useSearch(); const [bucket, setBucketRaw] = useState(BUCKETS.includes(sp.get('bucket')) ? sp.get('bucket') : '');
  const setBucket = (b) => { setBucketRaw(b); keepInAddress({ bucket: b }); };
  const q = useQuery({ queryKey: ['gl', 'ar-work', bucket], queryFn: () => ar.collections({ bucket: bucket || undefined }), retry: false });
  const g = guardOf(q, t('ar.collections'), 'fin.followup.view'); if (g) return g; const x = q.data;
  return (
    <div data-testid="ar-worklist">
      <KpiRow label={t('ar.collections')}><KpiTile label={t('ar.overdueTotal')} value={money(x.overdue)} amount={x.overdue} kind="money" valueTestid="ar-overdue" /><KpiTile label={t('ar.toFollow')} value={String(x.count)} /><KpiTile label={t('ar.broken')} value={String(x.brokenPromises)} /></KpiRow>
      <div className="form-grid"><Field label={t('ar.bucket')} name="bucket" error={null}><select name="bucket" value={bucket} onChange={(e) => setBucket(e.target.value)} style={big} data-testid="ar-bucket"><option value="">{t('common.all')}</option>{BUCKETS.map((b) => <option key={b} value={b}>{t(`ar.bk.${b}`)}</option>)}</select></Field></div>
      {x.rows.length === 0 ? <EmptyState title={t('ar.nothingOverdue')} message={t('ar.nothingOverdueBody')} /> : <ul className="lp-list" aria-label={t('ar.collections')}>{x.rows.map((r) => (
        <li key={r.id} data-testid="ar-work-card" className="mdm-panel pm-confirm-row" style={{ padding: 'var(--erp-space-3)', margin: 'var(--erp-space-2) 0' }}>
          <div className="pm-row" style={{ justifyContent: 'space-between', paddingBlock: 0 }}><Link to={`/finance/receivables?id=${r.id}`}><strong>{r.invoiceNo ?? r.docNo}</strong></Link><StatusBadge status={SLA_TONE[r.sla]} label={r.daysOverdue > 0 ? t('ar.overdueDays', { n: r.daysOverdue }) : t('ar.promisedOn', { date: r.promisedDate })} /></div>
          <span>{r.client}</span>
          <span className="muted small">{t('ar.due')} {r.dueDate} · {t('ar.balance')} {money(r.balance)}{r.interest ? ` · ${t('ar.interest')} ${money(r.interest)}` : ''}{r.promisedDate ? ` · ${t('ar.promised')} ${r.promisedDate}${r.promiseBroken ? ` (${t('ar.notKept')})` : ''}` : ''}</span>
          <div className="actions-row"><button type="button" className="btn btn-primary" style={big} onClick={() => navigateTo(`/finance/receivables?id=${r.id}`)} data-testid={`ar-follow-${r.id}`}>{t('ar.logFollowup')}</button></div>
        </li>))}</ul>}
    </div>
  );
}
function Statement() {
  const t = useT('fin'); const sp = useSearch(); const session = useSession(); const clients = useQuery({ queryKey: ['gl', 'ar-clients'], queryFn: ar.clients, retry: false });
  const [pid, setPidRaw] = useState(Number(sp.get('partnerId')) ? String(Number(sp.get('partnerId'))) : ''); const setPid = (v) => { setPidRaw(v); keepInAddress({ partnerId: v }); };
  const q = useQuery({ queryKey: ['gl', 'ar-statement', pid], queryFn: () => ar.statement({ partnerId: pid }), enabled: Boolean(pid), retry: false }); const dl = useDownload();
  const g = guardOf(clients, t('ar.statement'), 'fin.invoice.view'); if (g) return g; const x = q.data;
  return (
    <div data-testid="ar-statement">
      <div className="form-grid"><Field label={t('ar.client')} name="partnerId" error={null}><select name="partnerId" value={pid} onChange={(e) => setPid(e.target.value)} style={big} data-testid="ar-st-client"><option value="">—</option>{clients.data.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field></div>
      {!pid ? <EmptyState title={t('ar.statement')} message={t('ar.pickClient')} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : !x ? <Skeleton label={t('ar.statement')} rows={4} /> : <>
        <KpiRow label={t('ar.statement')}><KpiTile label={t('led.opening')} value={money(x.opening)} amount={x.opening} kind="money" /><KpiTile label={t('ar.balanceDue')} value={money(x.closing)} amount={x.closing} kind="money" valueTestid="ar-st-closing" /></KpiRow>
        {can(session.data, 'fin.invoice.export') && <div className="actions-row no-print"><DownloadButton dl={dl} path={`/receivables/statement/pdf?partnerId=${pid}`} name={`client-statement-${x.client.code}.pdf`} label={t('ar.statementPdf')} testid="ar-st-pdf" /></div>}
        <DownloadError dl={dl} testid="ar-st-pdf-error" />
        <div className="table-scroll"><table className="data-table gl-figures" aria-label={t('ar.statement')}><thead><tr><th scope="col">{t('jn.date')}</th><th scope="col">{t('py.entry')}</th><th scope="col">{t('ar.reference')}</th><th scope="col" className="num">{t('jn.debit')}</th><th scope="col" className="num">{t('jn.credit')}</th><th scope="col" className="num">{t('py.balance')}</th></tr></thead>
          <tbody>{x.rows.map((r, i) => <tr key={i} data-testid="ar-st-row"><td data-label={t('jn.date')}>{r.d}</td><td data-label={t('py.entry')}>{t(`ar.e.${r.kind}`)}</td><td data-label={t('ar.reference')}>{r.link ? <Link to={r.link}>{r.ref}</Link> : r.ref}</td><td className="num" data-label={t('jn.debit')}>{r.debit ? money(r.debit) : ''}</td><td className="num" data-label={t('jn.credit')}>{r.credit ? money(r.credit) : ''}</td><td className="num" data-label={t('py.balance')}>{money(r.balance)}</td></tr>)}</tbody>
          <tfoot><tr data-testid="ar-st-total"><th scope="row" colSpan={5}>{t('ar.balanceDue')}</th><td className="num" data-label={t('ar.balanceDue')}><strong>{money(x.closing)}</strong></td></tr></tfoot></table></div></>}
    </div>
  );
}
const COLS = ['current', 'b1', 'b31', 'b61', 'b91', 'total'];
function Ageing({ projectId = null } = {}) {
  const t = useT('fin'); const sp = useSearch();
  const [asOf, setAsOfRaw] = useState(ISO.test(sp.get('asOf') ?? '') ? sp.get('asOf') : today());
  // the date is kept in the address; a date that is not one, or is after today, is said at the field and the last good ageing stays
  const valid = ISO.test(asOf) && asOf <= today(); const [shown, setShown] = useState(asOf);
  useEffect(() => { if (valid) { setShown(asOf); keepInAddress({ asOf: asOf === today() ? '' : asOf }); } }, [asOf, valid]);
  const q = useQuery({ queryKey: ['gl', 'ar-ageing', shown, projectId], queryFn: () => ar.ageing({ asOf: shown, ...(projectId ? { projectId } : {}) }), retry: false });
  const g = guardOf(q, t('ar.ageing'), 'fin.invoice.view'); if (g) return g; const x = q.data;
  const err = valid ? null : { fields: { asOf: t('arx.v.asOf') } };
  return (
    <div data-testid="ar-ageing">
      <div className="form-grid"><Field label={t('ar.asOf')} name="asOf" error={err}><input name="asOf" type="date" value={asOf} max={today()} onChange={(e) => setAsOfRaw(e.target.value)} style={big} data-testid="ar-asof" /></Field></div>
      <KpiRow label={t('ar.ageing')}><KpiTile label={t('arPages.dso')} value={x.dso == null ? '—' : t('ar.days', { n: x.dso })} valueTestid="ar-dso" /><KpiTile label={t('ar.salesOf', { n: x.dsoDays })} value={money(x.sales)} amount={x.sales} kind="money" /><KpiTile label={t('ar.totalOpen')} value={money(x.totals.total)} amount={x.totals.total} kind="money" /></KpiRow>
      {x.rows.length === 0 ? <EmptyState compact title={t('ar.nothingOpen')} message={t('ar.nothingOpenBody')} /> : <div className="table-scroll"><table className="data-table gl-figures" aria-label={`${t('ar.ageing')} · ${t('ar.asOf')} ${shown}`}><thead><tr><th scope="col">{t('ar.client')}</th>{COLS.map((k) => <th key={k} scope="col" className="num">{t(`ar.col.${k}`)}</th>)}</tr></thead>
        <tbody>{x.rows.map((r) => <tr key={r.partnerId} data-testid="ar-ageing-row"><th scope="row" data-label={t('ar.client')}>{r.client}</th>{COLS.map((k) => <td key={k} className="num" data-label={t(`ar.col.${k}`)}>{money(r[k])}</td>)}</tr>)}</tbody>
        <tfoot><tr data-testid="ar-ageing-total"><th scope="row" data-label={t('ar.client')}>{t('arx.total')}</th>{COLS.map((k) => <td key={k} className="num" data-label={t(`ar.col.${k}`)}><strong>{money(x.totals[k])}</strong></td>)}</tr></tfoot></table></div>}
    </div>
  );
}
function TdsByClients() {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'ar-tds'], queryFn: () => ar.tds({}), retry: false }); const g = guardOf(q, t('ar.tdsTab'), 'fin.receipt.view'); if (g) return g; const x = q.data;
  return (
    <div data-testid="ar-tds-report">
      <KpiRow label={t('ar.tdsTab')}><KpiTile label={t('ar.tds')} value={money(x.tds)} amount={x.tds} kind="money" /><KpiTile label={t('ar.gstTds')} value={money(x.gstTds)} amount={x.gstTds} kind="money" /><KpiTile label={t('ar.not26as')} value={money(x.unmatched)} amount={x.unmatched} kind="money" /></KpiRow>
      {x.rows.length === 0 ? <EmptyState compact title={t('ar.noTds')} message={t('ar.noTdsBody')} /> : <ul className="lp-list" aria-label={t('ar.tdsTab')}>{x.rows.map((r) => <li key={r.id}><Link to={`/finance/receivables?receipt=${r.id}`}>{r.docNo}</Link> · {r.date} · {r.client} · {r.section ?? ''} {r.quarter ?? ''}{' '}{t('arPages.tdsGstTds', { tds: money(r.tds), gstTds: money(r.gstTds) })} · {r.matched ? t('ar.in26as') : t('ar.not26as')}</li>)}</ul>}
    </div>
  );
}
export function CollectionsPage() {
  const t = useT('fin'); usePageTitle(t('ar.collections')); const sp = useSearch(); const session = useSession();
  // P657: the TDS deducted by clients is read from the receipts, so its tab is offered only to who may see receipts
  const tabs = [['work', t('ar.followUp')], ['statement', t('ar.statement')], ['ageing', t('ar.ageingDso')], ...(can(session.data, 'fin.receipt.view') ? [['tds', t('ar.tdsTab')]] : [])];
  const [want, setWant] = useState(sp.get('tab') ?? 'work'); const tab = tabs.some(([k]) => k === want) ? want : session.isPending && want === 'tds' ? null : 'work';
  const setTab = (k) => { setWant(k); keepInAddress({ tab: k === 'work' ? '' : k, bucket: '', partnerId: '', asOf: '' }); };
  return (
    <section aria-labelledby="arc-h" data-testid="ar-collections" className="fin-masters"><PageHeader id="arc-h" title={t('ar.collections')} subtitle={t('ar.collectionsIntro')} meta={<Link to="/finance/receivables">{t('ar.title')}</Link>} />
      <Tabs tabs={tabs} tab={tab} setTab={setTab} label={t('ar.collections')} prefix="arc-tab" />
      <div role="tabpanel" id="arc-tab-panel" aria-labelledby={tab ? `arc-tab-${tab}` : undefined}>
        {tab == null && <Skeleton label={t('ar.collections')} rows={3} />}{tab === 'work' && <Worklist />}{tab === 'statement' && <Statement />}{tab === 'ageing' && <Ageing />}{tab === 'tds' && <TdsByClients />}
      </div>
    </section>
  );
}
