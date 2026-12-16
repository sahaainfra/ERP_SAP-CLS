import Truncate from '../../platform/design/Truncate.jsx';
import FinanceTable from './FinanceTable.jsx';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import Chart from '../../platform/charts/Chart.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { JN_TONE, NATURES, ap, gl, money } from './api.js';
import { AskPanel, DownloadButton, DownloadError, GlError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, Tabs, check, keepInAddress } from './masterParts.jsx';

// Part 23.03: the pages of accounts payable — AP bills (List Report; one bill with its TDS, holds, what is set against it; the direct expense bill and its
// approval), debit notes, and the vendor ledger with the payables reports (ageing, MSME due, TDS deducted).
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const can = (session, p) => Boolean(session?.permissions?.includes(p));
// P650: a bill that does not exist (404) says so with the way back to the list; only a refusal (403) is a missing right
const guardOf = (q, what, permission, missing) => (q.error?.status === 403 || (q.error?.status === 404 && !missing) ? <NoPermission what={what} permission={permission} /> : q.error?.status === 404 ? <div data-testid={missing.testid}><EmptyState title={missing.title} message={missing.body} action={<Link className="btn" to={missing.to}>{what}</Link>} /></div> : q.isPending ? <Skeleton label={what} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : null);
const AMOUNT = /^\d+(\.\d{1,2})?$/;

function Decide({ x, run, busy, setError }) {
  const t = useT('fin'); const [comment, setComment] = useState(''); const [err, setErr] = useState(null);
  if (!x.approve || !x.taskId) return null;
  const decide = (action) => { setErr(null); if (action !== 'approve' && comment.trim().length < 5) { setError(null); setErr({ form: t('act.sayWhy'), fields: { comment: t('gl.v.reason') } }); return; } run(() => gl.decide(x.taskId, action, comment.trim() || null), t(`done.${action}`)); };
  return (
    <div className="mdm-panel no-print" data-testid="ap-decide"><h2>{t('act.decision')}</h2>
      <FormErrors error={err} labels={{ comment: t('act.comment') }} testid="ap-decide-errors" />
      <Field label={t('act.comment')} name="comment" error={err}><textarea className="fin-comment" name="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} data-testid="ap-comment" /></Field>
      <div className="actions-row"><button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={() => decide('approve')} data-testid="ap-approve">{t('act.approve')}</button><button type="button" className="btn fin-control" disabled={busy} onClick={() => decide('return')}>{t('act.return')}</button><button type="button" className="btn fin-control" disabled={busy} onClick={() => decide('reject')}>{t('act.reject')}</button></div>
    </div>
  );
}

// ---- the direct expense bill ----
function DirectForm() {
  const t = useT('fin'); const opt = useQuery({ queryKey: ['gl', 'options'], queryFn: gl.options, retry: false }); const partners = useQuery({ queryKey: ['gl', 'ap-partners'], queryFn: ap.partners, retry: false });
  const [f, setF] = useState({ partnerId: '', projectId: '', billNo: '', billDate: today(), creditDays: '', description: '', expenseAccountId: '', amount: '', gst: '', tdsNature: 'CONTRACTOR' }); const { error, setError, busy, run } = useGlRunner(); const made = useRef(null);
  const tds = useQuery({ queryKey: ['gl', 'tds', f.partnerId, f.tdsNature, f.billDate, f.amount], queryFn: () => ap.tdsPreview({ partnerId: f.partnerId, nature: f.tdsNature, date: f.billDate, amount: f.amount }), enabled: Boolean(f.partnerId && f.tdsNature && Number(f.amount) > 0), retry: false, placeholderData: (p) => p });
  if (opt.error?.status === 403 || partners.error?.status === 403) return <NoPermission what={t('ap.new')} permission="fin.bill.create" />;
  if (opt.isPending || partners.isPending) return <Skeleton label={t('ap.new')} rows={5} />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const total = (Number(f.amount) || 0) + (Number(f.gst) || 0); const tdsAmt = f.tdsNature ? (tds.data?.amount ?? 0) : 0;
  // P650: the bill is checked before it is sent (the summary lists each problem and moves to the field; what was typed is kept), and a second
  // click while it is saving, or a send that failed after the draft was made, makes no second draft
  const problems = () => ({ partnerId: !f.partnerId && t('apx.v.vendor'), billDate: !f.billDate && t('gl.v.date'), creditDays: f.creditDays !== '' && !(/^\d{1,3}$/.test(f.creditDays) && Number(f.creditDays) <= 365) && t('apx.v.days'), description: f.description.trim().length < 3 && t('apx.v.desc'), expenseAccountId: !f.expenseAccountId && t('apx.v.expense'), amount: !(AMOUNT.test(f.amount.trim()) && Number(f.amount) > 0) && t('apx.v.amount'), gst: f.gst.trim() !== '' && !AMOUNT.test(f.gst.trim()) && t('apx.v.gst') });
  const labels = { partnerId: t('ap.vendor'), billDate: t('ap.billDate'), creditDays: t('ap.creditDays'), description: t('ap.for'), expenseAccountId: t('ap.expense'), amount: t('ap.amount'), gst: t('ap.gst') };
  const save = async (submit) => { if (busy) return; if (!check(setError, problems(), (n) => t('masters.v.summary', { n }))) return; const body = { partnerId: Number(f.partnerId), projectId: f.projectId ? Number(f.projectId) : null, billNo: f.billNo || null, billDate: f.billDate, creditDays: f.creditDays === '' ? null : Number(f.creditDays), description: f.description, expenseAccountId: Number(f.expenseAccountId), amount: f.amount || '0', gst: f.gst || '0', tdsNature: f.tdsNature || null }; const r = await run(async () => { const b = made.current ?? await ap.createBill(body); made.current = b; if (submit) await ap.billAct(b.id, 'submit'); return b; }, submit ? t('jn.submitted') : t('jn.saved')); if (r) navigateTo(`/finance/ap-bills?id=${r.id}`); else if (made.current) navigateTo(`/finance/ap-bills?id=${made.current.id}`); };
  return (
    <form className="mdm-panel" data-testid="ap-direct-form" onSubmit={(e) => { e.preventDefault(); save(false); }} noValidate>
      <FormErrors error={error} labels={labels} testid="ap-form-errors" />
      <div className="form-grid">
        <Field label={t('ap.vendor')} name="partnerId" error={error}><select className="fin-control" name="partnerId" value={f.partnerId} onChange={set('partnerId')} data-testid="ap-partner"><option value="">—</option>{partners.data.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}{p.msme ? ` · MSME ${p.msme}` : ''}</option>)}</select></Field>
        <Field label={t('ap.project')} name="projectId" error={error}><select className="fin-control" name="projectId" value={f.projectId} onChange={set('projectId')} data-testid="ap-project"><option value="">—</option>{opt.data.projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
        <Field label={t('ap.billNo')} name="billNo" error={error}><input className="fin-control" name="billNo" value={f.billNo} onChange={set('billNo')} maxLength={60} data-testid="ap-billno" /></Field>
        <Field label={t('ap.billDate')} name="billDate" error={error}><input className="fin-control" type="date" name="billDate" value={f.billDate} onChange={set('billDate')} data-testid="ap-billdate" /></Field>
        <Field label={t('ap.creditDays')} name="creditDays" error={error}><input className="fin-control" inputMode="numeric" name="creditDays" value={f.creditDays} onChange={set('creditDays')} /></Field>
        <Field label={t('ap.for')} name="description" error={error}><input className="fin-control" name="description" value={f.description} onChange={set('description')} maxLength={300} data-testid="ap-desc" /></Field>
        <Field label={t('ap.expense')} name="expenseAccountId" error={error}><select className="fin-control" name="expenseAccountId" value={f.expenseAccountId} onChange={set('expenseAccountId')} data-testid="ap-expense"><option value="">—</option>{opt.data.accounts.filter((a) => a.nature === 'EXPENSE' && !a.control).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></Field>
        <Field label={t('ap.amount')} name="amount" error={error}><input className="fin-control" inputMode="decimal" name="amount" value={f.amount} onChange={set('amount')} data-testid="ap-amount" /></Field>
        <Field label={t('ap.gst')} name="gst" error={error}><input className="fin-control" inputMode="decimal" name="gst" value={f.gst} onChange={set('gst')} data-testid="ap-gst" /></Field>
        <Field label={t('ap.tdsNature')} name="tdsNature" error={error}><select className="fin-control" name="tdsNature" value={f.tdsNature} onChange={set('tdsNature')} data-testid="ap-nature"><option value="">{t('ap.noTds')}</option>{NATURES.map((n) => <option key={n} value={n}>{t(`ap.n.${n}`)}</option>)}</select></Field>
      </div>
      {tds.data && f.tdsNature && <p className="mdm-banner" role="status" data-testid="ap-tds-preview">{tds.data.section ? `${t('ap.tdsLine', { section: tds.data.section, act: tds.data.act, rate: tds.data.ratePct, base: money(tds.data.base) })} · ${t(`ap.tdsBasis.${tds.data.basis}`)} · ${money(tds.data.amount)}` : t(`ap.tdsBasis.${tds.data.basis}`)}</p>}
      <div className="ff-actionbar" data-testid="ap-totals"><span>{t('ap.total')} <strong>{money(total)}</strong></span><span>{t('ap.tds')} <strong data-testid="ap-tds-amount">{money(tdsAmt)}</strong></span><span>{t('ap.net')} <strong>{money(total - tdsAmt)}</strong></span>
        <button type="submit" className="btn fin-control" disabled={busy} aria-busy={busy || undefined} data-testid="ap-save">{busy ? t('gl.saving') : t('jn.saveDraft')}</button><button type="button" className="btn btn-primary fin-control" disabled={busy} aria-busy={busy || undefined} onClick={() => save(true)} data-testid="ap-save-submit">{busy ? t('gl.saving') : t('jn.saveSubmit')}</button></div>
    </form>
  );
}

function Bill({ id }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'ap-bill', id], queryFn: () => ap.bill(id), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [adv, setAdv] = useState({ advanceId: '', amount: '' }); const [ask, setAsk] = useState(null); const dl = useDownload(); usePageTitle(t('ap.title'));
  const g = guardOf(q, t('ap.title'), 'fin.bill.view', { testid: 'ap-bill-missing', title: t('apx.missing'), body: t('apx.missingBody'), to: '/finance/ap-bills' }); if (g) return g; const x = q.data; const c = x.can ?? {};
  // P650: hold, release, withdraw, cancel and delete ask on the page (they were browser prompts, and delete did not ask at all)
  const asked = async ({ reason }) => {
    const a = ask; setAsk(null);
    if (a === 'hold' || a === 'release') await run(() => ap.billAct(x.id, 'hold', { hold: a === 'hold', reason }), t(a === 'hold' ? 'apx.held' : 'apx.released'));
    else if (a === 'delete') await run(async () => { await ap.removeBill(x.id); navigateTo('/finance/ap-bills'); }, t('jn.deleted'));
    else await run(() => ap.billAct(x.id, a, { reason }), t(a === 'withdraw' ? 'act.withdrawn' : 'act.cancelled'));
  };
  const askTitle = { hold: t('ap.hold'), release: t('ap.release'), withdraw: t('act.withdraw'), cancel: t('act.cancel'), delete: t('jn.delete') };
  const row = (k, v) => <tr><th scope="row">{t(k)}</th><td>{v}</td></tr>;
  return (
    <div data-testid="ap-bill" data-status={x.status} data-hold={x.onHold ? 'yes' : 'no'} className="fin-masters">
      <PageHeader id="ap-h" title={<>{x.docNo} <StatusBadge status={JN_TONE[x.status]} label={t(`st.${x.status}`)} />{x.onHold && <> <StatusBadge status="RETURNED" label={t('ap.held')} /></>}</>} subtitle={x.payee} meta={<><Link to="/finance/ap-bills">{t('ap.title')}</Link> · {x.sourceLabel}{x.billNo ? ` · ${x.billNo}` : ''} · {x.billDate}</>} />
      <KpiRow label={t('ap.title')}><KpiTile label={t('ap.total')} value={money(x.total)} amount={x.total} kind="money" /><KpiTile label={t('ap.tds')} value={money(x.tds)} amount={x.tds} kind="money" valueTestid="ap-bill-tds" /><KpiTile label={t('ap.outstanding')} value={money(x.outstanding)} amount={x.outstanding} kind="money" valueTestid="ap-bill-outstanding" /><KpiTile label={t('ap.due')} value={x.msmeDue ?? x.dueDate} tone={x.msmeDue && x.msmeDue < today() ? 'danger' : 'neutral'} /></KpiRow>
      <GlError error={error} />{note && <p className="mdm-banner" role="status" data-testid="ap-note">{note}</p>}
      <div className="table-scroll" data-testid="ap-facts"><table className="data-table"><tbody>
        {row('ap.payee', x.payee)}{row('ap.from', `${x.sourceLabel}${x.sourceRef ? ` · ${x.sourceRef}` : ''}`)}{row('ap.due', x.dueDate)}{x.msme && row('ap.msmeDue', x.msmeDue)}{x.description && row('ap.for', x.description)}
        {row('ap.amount', money(x.gross))}{row('ap.gst', money(x.gst))}
        {row('ap.tds', x.tdsSection ? `${money(x.tds)} · ${t('ap.tdsLine', { section: x.tdsSection, act: x.tdsAct ?? '', rate: x.tdsRate, base: money(x.tdsBase) })} · ${t(`ap.tdsBasis.${x.tdsBasis}`)}` : t('ap.noTds'))}
        {x.tdsCertificate && row('ap.certificate', `${x.tdsCertificate}${x.tdsPaymentCode ? ` · ${t('ap.paymentCode')} ${x.tdsPaymentCode}` : ''}${x.ldcNo ? ` · LDC ${x.ldcNo}` : ''}`)}
        {row('ap.net', money(x.netPayable))}{row('ap.adjusted', money(x.adjusted))}{row('ap.paid', money(x.paid))}
        {x.journalId && row('jn.voucher', <Link to={`/finance/journals?id=${x.journalId}`}>{t('common.open')}</Link>)}
      </tbody></table></div>
      <div className="mdm-panel" data-testid="ap-holds"><h2>{t('ap.holds')}</h2>{x.holds.length ? <ul>{x.holds.map((h, i) => <li key={i}><strong>{h.code}</strong> · {h.reason}</li>)}</ul> : <p className="muted">{t('ap.noHolds')}</p>}
        {c.hold && <div className="actions-row no-print">{x.holds.some((h) => h.code === 'BILL') ? <button type="button" className="btn fin-control" disabled={busy} aria-expanded={ask === 'release'} onClick={() => setAsk('release')} data-testid="ap-release">{t('ap.release')}</button> : <button type="button" className="btn fin-control" disabled={busy} aria-expanded={ask === 'hold'} onClick={() => setAsk('hold')} data-testid="ap-hold">{t('ap.hold')}</button>}</div>}</div>
      {c.adjust && x.advances?.length > 0 && <form className="mdm-panel form-grid no-print" data-testid="ap-advance" noValidate onSubmit={(e) => { e.preventDefault(); if (!check(setError, { advanceId: !adv.advanceId && t('apx.v.advance'), amount: !(AMOUNT.test(adv.amount.trim()) && Number(adv.amount) > 0) && t('apx.v.amount') }, (n) => t('masters.v.summary', { n }))) return; run(() => ap.billAct(x.id, 'adjust-advance', { advanceId: Number(adv.advanceId), amount: adv.amount.trim() })); }}>
        <h2>{t('ap.advance')}</h2>
        <Field label={t('ap.advanceSel')} name="advanceId" error={error}><select className="fin-control" name="advanceId" value={adv.advanceId} onChange={(e) => setAdv({ ...adv, advanceId: e.target.value })}><option value="">—</option>{x.advances.map((a) => <option key={a.id} value={a.id}>{a.docNo} · {money(a.available)}</option>)}</select></Field>
        <Field label={t('ap.amount')} name="amount" error={error}><input className="fin-control" name="amount" inputMode="decimal" value={adv.amount} onChange={(e) => setAdv({ ...adv, amount: e.target.value })} /></Field>
        <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary fin-control" disabled={busy}>{t('ap.adjust')}</button></div></form>}
      {x.payments?.length > 0 && <FinanceTable title={t('pm.payments')} rows={x.payments} newest="paidOn" testId="ap-bill-payments" caption={t('pm.payments')}
        columns={[
          { key: 'docNo', label: t('pm.payment') },
          { key: 'mode', label: t('pm.mode') },
          { key: 'paidOn', label: t('jn.date'), type: 'date', value: p => p.paidOn ?? p.releasedOn },
          { key: 'status', label: t('pm.status'), type: 'status', value: p => t(`pm.ps.${p.status}`) },
          { key: 'amount', label: t('pm.amount'), type: 'money' },
        ]}>
        {(p) => <tr key={p.id}><td data-label={t('pm.payment')}><Link to={`/finance/payments?id=${p.id}`}>{p.docNo}</Link></td><td data-label={t('pm.mode')}>{p.mode}{p.utr ? ` · UTR ${p.utr}` : p.chequeNo ? ` · ${t('pm.cheque')} ${p.chequeNo}` : ''}</td><td data-label={t('jn.date')}>{p.paidOn ?? p.releasedOn}</td><td data-label={t('pm.status')}>{t(`pm.ps.${p.status}`)}</td><td className="num" data-label={t('pm.amount')}>{money(p.amount)}</td></tr>}
      </FinanceTable>}
      {(x.adjustments?.length > 0 || x.debitNotes?.length > 0) && <div className="table-scroll"><table className="data-table"><caption>{t('ap.adjustments')}</caption><tbody>
        {x.adjustments.map((a) => <tr key={`a${a.id}`}><td data-label={t('py.entry')}>{a.kind === 'ADVANCE' ? t('py.e.ADVANCE') : t('py.e.DEBIT_NOTE')}</td><td data-label={t('jn.date')}>{a.on}</td><td data-label={t('pm.amount')} className="num">{money(a.amount)}</td></tr>)}
        {x.debitNotes.map((n) => <tr key={`n${n.id}`}><td data-label={t('dn.title')}><Link to={`/finance/debit-notes?id=${n.id}`}>{n.docNo}</Link></td><td data-label={t('dn.reason')}>{t(`dn.r.${n.reason}`)}</td><td data-label={t('pm.amount')} className="num">{money(n.total)}</td></tr>)}</tbody></table></div>}
      <div className="actions-row no-print">
        {c.edit && <span className="muted">{t('jn.edit')}</span>}
        {c.submit && <button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={() => run(() => ap.billAct(x.id, 'submit'), t('jn.submitted'))} data-testid="ap-submit">{t('act.submit')}</button>}
        {c.withdraw && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'withdraw'} onClick={() => setAsk('withdraw')} data-testid="ap-withdraw">{t('act.withdraw')}</button>}
        {c.cancel && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'cancel'} onClick={() => setAsk('cancel')} data-testid="ap-cancel">{t('act.cancel')}</button>}
        {c.delete && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'delete'} onClick={() => setAsk('delete')} data-testid="ap-delete">{t('jn.delete')}</button>}
        {c.print && <DownloadButton dl={dl} path={`/bills/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('act.print')} testid="ap-print" />}
      </div>
      <DownloadError dl={dl} testid="ap-print-error" />
      {ask && <AskPanel key={ask} testid="ap-ask" busy={busy} needReason={ask !== 'delete'} onClose={() => setAsk(null)} onConfirm={asked} title={askTitle[ask]} question={ask === 'delete' ? t('apx.deleteQuestion', { doc: x.docNo }) : ask === 'hold' ? t('apx.holdQuestion', { doc: x.docNo }) : t('gl.reasonQuestion', { doc: x.docNo })} confirm={askTitle[ask]} />}
      <Decide x={x} run={run} busy={busy} setError={setError} />
    </div>
  );
}

export function ApBillsPage() {
  const t = useT('fin'); usePageTitle(t('ap.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  if (id) return <section className="fin-view" aria-labelledby="ap-h"><Bill id={id} /></section>;
  // P650: the direct bill form is offered only to who may make one (the CFO, who may not, was shown the form)
  if (sp.get('new')) return <section aria-labelledby="apn-h" className="fin-masters fin-view"><PageHeader id="apn-h" title={t('ap.new')} subtitle={t('ap.newIntro')} meta={<Link to="/finance/ap-bills">{t('ap.title')}</Link>} />{!session.data ? <Skeleton label={t('ap.new')} rows={5} /> : can(session.data, 'fin.bill.create') ? <DirectForm /> : <NoPermission what={t('ap.new')} permission="fin.bill.create" />}</section>;
  return (
    <section aria-labelledby="aps-h" data-testid="ap-bills" className="fin-masters fin-view"><PageHeader id="aps-h" title={t('ap.title')} subtitle={t('ap.intro')} meta={<><Link to="/finance/debit-notes">{t('dn.title')}</Link> · <Link to="/finance/payables">{t('py.title')}</Link></>} />
      <ListReport listCode="fin.ap_bills" endpoint="/fin/bills" exportEndpoint="/ui/lists/fin.ap_bills/export" csvExportEndpoint="/fin/bills/export" exportPermission="fin.bill.export" address clampPage title={t('ap.title')} session={session.data} rowHref={(r) => `/finance/ap-bills?id=${r.id}`} onOpen={(r) => navigateTo(`/finance/ap-bills?id=${r.id}`)} cardFields={['docNo', 'payee', 'dueDate', 'outstanding', 'hold', 'status']} statusKey="status" dateKey="dueDate"
        newAction={{ label: t('ap.new'), permission: 'fin.bill.create', onClick: () => navigateTo('/finance/ap-bills?new=1') }} empty={{ title: t('ap.emptyTitle'), text: t('ap.emptyBody') }} />
    </section>
  );
}

// ---- debit notes ----
// P651: the note is checked before it is sent (the vendor, the date, what it is for, the amount and GST): the summary lists each problem and moves to
// its field; what was typed is kept. A second click while saving makes no second note.
function NoteForm() {
  const t = useT('fin'); const partners = useQuery({ queryKey: ['gl', 'ap-partners'], queryFn: ap.partners, retry: false });
  const [f, setF] = useState({ kind: 'DEBIT', partnerId: '', billId: '', reason: 'RATE_DIFFERENCE', noteDate: today(), vendorNoteNo: '', description: '', amount: '', gst: '' }); const { error, setError, busy, run } = useGlRunner();
  // the vendor's approved bills, read from the vendor ledger (fin.bill.view), to choose the bill the note is against; if the ledger cannot be read the bill's number is typed
  const ledger = useQuery({ queryKey: ['gl', 'ap-ledger-bills', f.partnerId], queryFn: () => ap.ledger({ partnerId: f.partnerId }), enabled: Boolean(f.partnerId), retry: false });
  const billsOf = (ledger.data?.rows ?? []).filter((r) => r.kind === 'BILL').map((r) => ({ id: (/[?&]id=(\d+)/.exec(r.link ?? '') ?? [])[1], ...r })).filter((r) => r.id);
  if (partners.error?.status === 403) return <NoPermission what={t('dn.new')} permission="fin.debit_note.create" />; if (partners.isPending) return <Skeleton label={t('dn.new')} rows={4} />;
  if (partners.isError) return <ErrorState error={partners.error} onRetry={partners.refetch} />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, ...(k === 'partnerId' ? { billId: '' } : {}) });
  const problems = () => ({ partnerId: !f.partnerId && t('apx.v.vendor'), billId: f.billId.trim() !== '' && !/^[1-9]\d{0,9}$/.test(f.billId.trim()) && t('dnx.v.bill'), noteDate: (!f.noteDate || f.noteDate > today()) && t('dnx.v.date'), description: f.description.trim().length < 3 && t('dnx.v.desc'), amount: !(AMOUNT.test(f.amount.trim()) && Number(f.amount) > 0) && t('apx.v.amount'), gst: f.gst.trim() !== '' && !AMOUNT.test(f.gst.trim()) && t('apx.v.gst') });
  const labels = { kind: t('dn.kind'), partnerId: t('ap.vendor'), billId: t('dn.bill'), reason: t('dn.reason'), noteDate: t('dn.date'), vendorNoteNo: t('dn.vendorNo'), description: t('ap.for'), amount: t('ap.amount'), gst: t('ap.gst') };
  const save = async () => { if (busy) return; if (!check(setError, problems(), (n) => t('masters.v.summary', { n }))) return; const r = await run(() => ap.createNote({ kind: f.kind, partnerId: Number(f.partnerId), billId: f.billId.trim() ? Number(f.billId) : null, reason: f.reason, noteDate: f.noteDate, vendorNoteNo: f.vendorNoteNo.trim() || null, description: f.description.trim(), amount: f.amount.trim(), gst: f.gst.trim() || '0' }), t('jn.saved')); if (r) navigateTo(`/finance/debit-notes?id=${r.id}`); };
  return (
    <form className="mdm-panel" data-testid="ap-note-form" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
      <FormErrors error={error} labels={labels} testid="dn-form-errors" />
      <div className="form-grid">
        <Field label={t('dn.kind')} name="kind" error={error}><select className="fin-control" name="kind" value={f.kind} onChange={set('kind')}>{['DEBIT', 'VENDOR_CREDIT'].map((k) => <option key={k} value={k}>{t(`dn.kind.${k}`)}</option>)}</select></Field>
        <Field label={t('ap.vendor')} name="partnerId" error={error}><select className="fin-control" name="partnerId" value={f.partnerId} onChange={set('partnerId')} data-testid="dn-partner"><option value="">—</option>{partners.data.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
        {ledger.isError ? <Field label={t('dn.bill')} name="billId" error={error}><input className="fin-control" name="billId" inputMode="numeric" value={f.billId} onChange={set('billId')} data-testid="dn-bill" /></Field>
          : <Field label={t('dn.bill')} name="billId" error={error} hint={!f.partnerId ? t('dnx.pickVendorFirst') : ledger.isSuccess && billsOf.length === 0 ? t('dnx.noBills') : undefined}><select className="fin-control" name="billId" value={f.billId} onChange={set('billId')} disabled={!f.partnerId || ledger.isFetching} aria-busy={ledger.isFetching || undefined} data-testid="dn-bill"><option value="">{t('dnx.noBill')}</option>{billsOf.map((b) => <option key={b.id} value={b.id}>{b.ref}{b.theirRef ? ` · ${b.theirRef}` : ''} · {b.d} · {money(b.credit)}</option>)}</select></Field>}
        <Field label={t('dn.reason')} name="reason" error={error}><select className="fin-control" name="reason" value={f.reason} onChange={set('reason')}>{['RTV', 'RATE_DIFFERENCE', 'BACK_CHARGE', 'PENALTY', 'SHORT_SUPPLY', 'OTHER'].map((k) => <option key={k} value={k}>{t(`dn.r.${k}`)}</option>)}</select></Field>
        <Field label={t('dn.date')} name="noteDate" error={error}><input className="fin-control" name="noteDate" type="date" max={today()} value={f.noteDate} onChange={set('noteDate')} /></Field>
        <Field label={t('dn.vendorNo')} name="vendorNoteNo" error={error}><input className="fin-control" name="vendorNoteNo" value={f.vendorNoteNo} onChange={set('vendorNoteNo')} maxLength={60} /></Field>
        <Field label={t('ap.for')} name="description" error={error}><input className="fin-control" name="description" value={f.description} onChange={set('description')} maxLength={300} data-testid="dn-desc" /></Field>
        <Field label={t('ap.amount')} name="amount" error={error}><input className="fin-control" name="amount" inputMode="decimal" value={f.amount} onChange={set('amount')} data-testid="dn-amount" /></Field>
        <Field label={t('ap.gst')} name="gst" error={error}><input className="fin-control" name="gst" inputMode="decimal" value={f.gst} onChange={set('gst')} /></Field>
      </div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary fin-control" disabled={busy} aria-busy={busy || undefined} data-testid="dn-save">{busy ? t('gl.saving') : t('jn.saveDraft')}</button></div>
    </form>
  );
}
function Note({ id }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'ap-note', id], queryFn: () => ap.note(id), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [ask, setAsk] = useState(null); usePageTitle(t('dn.title'));
  const g = guardOf(q, t('dn.title'), 'fin.debit_note.view', { testid: 'ap-note-missing', title: t('dnx.missing'), body: t('dnx.missingBody'), to: '/finance/debit-notes' }); if (g) return g; const x = q.data; const c = x.can ?? {};
  // P651: withdraw and cancel ask for the reason on the page (they were browser prompts)
  const asked = async ({ reason }) => { const a = ask; setAsk(null); await run(() => ap.noteAct(x.id, a, { reason }), t(a === 'withdraw' ? 'act.withdrawn' : 'act.cancelled')); };
  return (
    <div data-testid="ap-note" data-status={x.status} className="fin-masters">
      <PageHeader id="dn-h" title={<>{x.docNo} <StatusBadge status={JN_TONE[x.status]} label={t(`st.${x.status}`)} /></>} subtitle={`${t(`dn.kind.${x.kind}`)} · ${x.partner}`} meta={<><Link to="/finance/debit-notes">{t('dn.title')}</Link> · {t(`dn.r.${x.reason}`)} · {x.noteDate}</>} />
      <KpiRow label={t('dn.title')}><KpiTile label={t('ap.amount')} value={money(x.amount)} amount={x.amount} kind="money" /><KpiTile label={t('ap.gst')} value={money(x.gst)} amount={x.gst} kind="money" /><KpiTile label={t('ap.total')} value={money(x.total)} amount={x.total} kind="money" /></KpiRow>
      <p>{x.description}{x.billId ? <> · <Link to={`/finance/ap-bills?id=${x.billId}`}>{t('dn.bill')}</Link></> : null}{x.journalId ? <> · <Link to={`/finance/journals?id=${x.journalId}`}>{t('jn.voucher')}</Link></> : null}</p>
      <GlError error={error} />{note && <p className="mdm-banner" role="status" data-testid="dn-note">{note}</p>}
      <div className="actions-row no-print">
        {c.submit && <button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={() => run(() => ap.noteAct(x.id, 'submit'), t('jn.submitted'))} data-testid="dn-submit">{t('act.submit')}</button>}
        {c.withdraw && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'withdraw'} onClick={() => setAsk('withdraw')} data-testid="dn-withdraw">{t('act.withdraw')}</button>}
        {c.cancel && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'cancel'} onClick={() => setAsk('cancel')} data-testid="dn-cancel">{t('act.cancel')}</button>}
      </div>
      {ask && <AskPanel key={ask} testid="dn-ask" busy={busy} needReason onClose={() => setAsk(null)} onConfirm={asked} title={t(ask === 'withdraw' ? 'act.withdraw' : 'act.cancel')} question={t('gl.reasonQuestion', { doc: x.docNo })} confirm={t(ask === 'withdraw' ? 'act.withdraw' : 'act.cancel')} />}
      <Decide x={x} run={run} busy={busy} setError={setError} />
    </div>
  );
}
export function DebitNotesPage() {
  const t = useT('fin'); usePageTitle(t('dn.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  if (id) return <section className="fin-view" aria-labelledby="dn-h"><Note id={id} /></section>;
  // P651: the form is offered only to who may make a note (the CFO, who may not, was shown the form)
  if (sp.get('new')) return <section aria-labelledby="dnn-h" className="fin-masters fin-view"><PageHeader id="dnn-h" title={t('dn.new')} meta={<Link to="/finance/debit-notes">{t('dn.title')}</Link>} />{!session.data ? <Skeleton label={t('dn.new')} rows={5} /> : can(session.data, 'fin.debit_note.create') ? <NoteForm /> : <NoPermission what={t('dn.new')} permission="fin.debit_note.create" />}</section>;
  return (
    <section aria-labelledby="dns-h" data-testid="ap-notes" className="fin-masters fin-view"><PageHeader id="dns-h" title={t('dn.title')} subtitle={t('dn.intro')} meta={<Link to="/finance/ap-bills">{t('ap.title')}</Link>} />
      <ListReport listCode="fin.debit_notes" endpoint="/fin/debit-notes" exportEndpoint="/ui/lists/fin.debit_notes/export" csvExportEndpoint="/fin/debit-notes/export" exportPermission="fin.debit_note.export" address clampPage title={t('dn.title')} session={session.data} rowHref={(r) => `/finance/debit-notes?id=${r.id}`} onOpen={(r) => navigateTo(`/finance/debit-notes?id=${r.id}`)} cardFields={['docNo', 'partner', 'reason', 'total', 'status']} statusKey="status" dateKey="noteDate"
        newAction={{ label: t('dn.new'), permission: 'fin.debit_note.create', onClick: () => navigateTo('/finance/debit-notes?new=1') }} empty={{ title: t('dn.emptyTitle'), text: t('dn.emptyBody') }} />
    </section>
  );
}

// ---- the vendor ledger and the payables reports ----
// P652: the tab, the vendor and the dates are kept in the address (a reload, a shared link or Back keeps them); each report says its date and that
// amounts are in rupees; the statement, the confirmation and the CSVs are offered only with fin.bill.export and say on the page when they fail; on a
// phone each cell of a table, its totals included, is named by its column.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function ReportExport({ session, kind, query, name, testid }) {
  const t = useT('fin'); const dl = useDownload();
  if (!can(session, 'fin.bill.export')) return null;
  return <div className="actions-row no-print"><DownloadButton dl={dl} path={`/payables/${kind}/export${query ? `?${query}` : ''}`} name={name} label={t('led.export')} testid={testid} /><DownloadError dl={dl} testid={`${testid}-error`} /></div>;
}
function VendorLedger({ session }) {
  const t = useT('fin'); const sp = useSearch(); const partners = useQuery({ queryKey: ['gl', 'ap-partners'], queryFn: ap.partners, retry: false }); const [pid, setPidState] = useState(sp.get('partnerId') ?? ''); const dl = useDownload();
  const setPid = (v) => { setPidState(v); keepInAddress({ partnerId: v }); };
  const q = useQuery({ queryKey: ['gl', 'vledger', pid], queryFn: () => ap.ledger({ partnerId: pid }), enabled: Boolean(pid), retry: false });
  if (partners.isPending) return <Skeleton label={t('py.tab.ledger')} rows={4} />;
  if (partners.isError) return <ErrorState error={partners.error} onRetry={partners.refetch} />;
  const x = q.data; const L = { d: t('jn.date'), kind: t('py.entry'), ref: t('jn.voucher'), debit: t('jn.debit'), credit: t('jn.credit'), balance: t('led.balance') };
  return (
    <div data-testid="ap-vledger">
      <div className="form-grid"><Field label={t('ap.vendor')} name="partnerId" error={null}><select className="fin-control" name="partnerId" value={pid} onChange={(e) => setPid(e.target.value)} data-testid="ap-ledger-partner"><option value="">—</option>{(partners.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field></div>
      {!pid ? <EmptyState title={t('py.tab.ledger')} message={t('py.pick')} /> : q.error?.status === 404 ? <EmptyState title={t('pyx.noVendor')} message={t('py.pick')} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : !x ? <Skeleton label={t('py.tab.ledger')} rows={4} /> : <>
        <p className="muted" data-testid="ap-ledger-context">{t('pyx.ledgerContext', { name: x.partner.name, to: x.to })}</p>
        <KpiRow label={t('py.tab.ledger')}><KpiTile label={t('led.opening')} value={money(x.opening)} amount={x.opening} kind="money" /><KpiTile label={t('py.balance')} value={money(x.closing)} amount={x.closing} kind="money" valueTestid="ap-ledger-closing" /></KpiRow>
        {can(session, 'fin.bill.export') && <><div className="actions-row no-print"><DownloadButton dl={dl} path={`/payables/statement?partnerId=${pid}`} name={`statement-${x.partner.code}.pdf`} label={t('py.statement')} testid="ap-statement" /><DownloadButton dl={dl} path={`/payables/confirmation?partnerId=${pid}`} name={`balance-confirmation-${x.partner.code}.pdf`} label={t('py.confirm')} testid="ap-confirmation" /></div><DownloadError dl={dl} testid="ap-statement-error" /></>}
        {x.rows.length === 0 ? <EmptyState compact title={t('py.tab.ledger')} message={t('pyx.noEntries')} /> : <div className="table-scroll"><table className="data-table gl-figures" aria-label={t('py.tab.ledger')}><thead><tr><th scope="col">{L.d}</th><th scope="col">{L.kind}</th><th scope="col">{L.ref}</th><th scope="col" className="num">{L.debit}</th><th scope="col" className="num">{L.credit}</th><th scope="col" className="num">{L.balance}</th></tr></thead>
          <tbody>{x.rows.map((r, i) => <tr key={i} data-testid="ap-ledger-row"><td data-label={L.d}>{r.d}</td><td data-label={L.kind}>{t(`py.e.${r.kind}`)}</td><td data-label={L.ref}>{r.link ? <Link to={r.link}>{r.ref}</Link> : r.ref}{r.theirRef ? ` · ${r.theirRef}` : ''}</td><td data-label={L.debit} className="num">{r.debit ? money(r.debit) : ''}</td><td data-label={L.credit} className="num">{r.credit ? money(r.credit) : ''}</td><td data-label={L.balance} className="num">{money(r.balance)}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row" colSpan={5}>{t('py.balance')}</th><td data-label={t('py.balance')} className="num"><strong>{money(x.closing)}</strong></td></tr></tfoot></table></div>}
        </>}
    </div>
  );
}
function Ageing({ session }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'ageing'], queryFn: () => ap.ageing(), retry: false }); const g = guardOf(q, t('py.tab.ageing'), 'fin.bill.view'); if (g) return g; const x = q.data;
  const chart = { categories: [t('py.b0'), t('py.b31'), t('py.b61'), t('py.b91')], series: [{ name: t('ap.outstanding'), values: [x.totals.b0, x.totals.b31, x.totals.b61, x.totals.b91].map((v) => Math.round(v)) }], unit: '' };
  const L = { payee: t('ap.payee'), b0: t('py.b0'), b31: t('py.b31'), b61: t('py.b61'), b91: t('py.b91'), total: t('tb.total'), overdue: t('py.overdue') };
  return (
    <div data-testid="ap-ageing"><p className="muted" data-testid="ap-report-context">{t('pyx.asOf', { date: x.asOf })}</p>
      <ReportExport session={session} kind="ageing" query={`asOf=${x.asOf}`} name={`ageing-${x.asOf}.csv`} testid="ap-ageing-export" />
      {x.rows.length > 0 && <div className="mdm-panel"><Chart type="bar" data={chart} title={t('py.tab.ageing')} exportName={`ageing-${x.asOf}`} tableSwitch /></div>}
      {x.rows.length === 0 ? <EmptyState title={t('py.tab.ageing')} message={t('ap.emptyBody')} /> : <FinanceTable title={t('py.tab.ageing')} rows={x.rows}
        columns={[
          { key: 'payee', label: L.payee },
          { key: 'b0', label: L.b0, type: 'money' },
          { key: 'b31', label: L.b31, type: 'money' },
          { key: 'b61', label: L.b61, type: 'money' },
          { key: 'b91', label: L.b91, type: 'money' },
          { key: 'total', label: L.total, type: 'money' },
          { key: 'overdue', label: L.overdue, type: 'money' },
        ]}
        footer={<tfoot data-testid="ap-ageing-totals"><tr><th scope="row">{t('tb.total')}</th><td data-label={L.b0} className="num">{money(x.totals.b0)}</td><td data-label={L.b31} className="num">{money(x.totals.b31)}</td><td data-label={L.b61} className="num">{money(x.totals.b61)}</td><td data-label={L.b91} className="num">{money(x.totals.b91)}</td><td data-label={L.total} className="num"><strong>{money(x.totals.total)}</strong></td><td data-label={L.overdue} className="num">{money(x.rows.reduce((a, r) => a + r.overdue, 0))}</td></tr></tfoot>}>
        {(r, i) => <tr key={i}><td data-label={L.payee}>{r.partnerId ? <Link to={`/finance/payables?tab=ledger&partnerId=${r.partnerId}`}>{r.payee}</Link> : r.payee}</td><td data-label={L.b0} className="num">{money(r.b0)}</td><td data-label={L.b31} className="num">{money(r.b31)}</td><td data-label={L.b61} className="num">{money(r.b61)}</td><td data-label={L.b91} className="num">{money(r.b91)}</td><td data-label={L.total} className="num"><strong>{money(r.total)}</strong></td><td data-label={L.overdue} className="num">{money(r.overdue)}</td></tr>}
      </FinanceTable>}
    </div>
  );
}
function Msme({ session }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'msme'], queryFn: () => ap.msme(), retry: false }); const g = guardOf(q, t('py.tab.msme'), 'fin.bill.view'); if (g) return g; const x = q.data;
  const tone = { OK: 'APPROVED', DUE_SOON: 'RETURNED', OVERDUE: 'REJECTED' };
  const L = { doc: t('jn.voucher'), payee: t('ap.payee'), due: t('ap.msmeDue'), left: t('py.daysLeft'), out: t('ap.outstanding'), state: t('jn.kind') };
  return (
    <div data-testid="ap-msme"><p className="muted" data-testid="ap-report-context">{t('pyx.asOf', { date: x.asOf })}</p>
      <KpiRow label={t('py.tab.msme')}><KpiTile label={t('py.state.OVERDUE')} value={money(x.overdue)} amount={x.overdue} kind="money" tone={x.overdue ? 'danger' : 'neutral'} /><KpiTile label={t('py.state.DUE_SOON')} value={money(x.dueSoon)} amount={x.dueSoon} kind="money" /></KpiRow>
      <ReportExport session={session} kind="msme" query={`asOf=${x.asOf}`} name={`msme-${x.asOf}.csv`} testid="ap-msme-export" />
      {x.rows.length === 0 ? <EmptyState title={t('py.tab.msme')} message={t('ap.emptyBody')} /> : <FinanceTable title={t('py.tab.msme')} rows={x.rows} newest="msmeDue"
        columns={[
          { key: 'docNo', label: L.doc },
          { key: 'payee', label: L.payee },
          { key: 'msmeDue', label: L.due, type: 'date' },
          { key: 'daysLeft', label: L.left, type: 'number' },
          { key: 'outstanding', label: L.out, type: 'money' },
          { key: 'state', label: L.state, type: 'status', value: r => t(`py.state.${r.state}`) },
        ]}>
        {(r) => <tr key={r.id}><td data-label={L.doc}><Link to={`/finance/ap-bills?id=${r.id}`}>{r.docNo}</Link></td><td data-label={L.payee}><Truncate text={r.payee} /></td><td data-label={L.due}>{r.msmeDue}</td><td data-label={L.left} className="num">{r.daysLeft}</td><td data-label={L.out} className="num">{money(r.outstanding)}</td><td data-label={L.state}><StatusBadge status={tone[r.state]} label={t(`py.state.${r.state}`)} /></td></tr>}
      </FinanceTable>}
    </div>
  );
}
function Tds({ session }) {
  const t = useT('fin'); const sp = useSearch();
  const [f, setF] = useState(() => ({ from: DATE.test(sp.get('from') ?? '') ? sp.get('from') : '2026-04-01', to: DATE.test(sp.get('to') ?? '') ? sp.get('to') : today() })); const [shown, setShown] = useState(f); const [err, setErr] = useState(null);
  const q = useQuery({ queryKey: ['gl', 'tds-rep', shown], queryFn: () => ap.tds(shown), retry: false, placeholderData: (p) => p });
  // the range is checked before it is shown: both dates, the start not after the end; the range shown is kept in the address
  const show = (e) => { e.preventDefault(); if (!check(setErr, { from: !f.from && t('gl.v.date'), to: (!f.to ? t('gl.v.date') : f.from && f.to < f.from ? t('pyx.v.range') : false) }, (n) => t('masters.v.summary', { n }))) return; setErr(null); setShown(f); keepInAddress({ from: f.from, to: f.to }); };
  const g = guardOf(q, t('py.tab.tds'), 'fin.bill.view'); if (g) return g; const x = q.data;
  const S = { section: t('py.section'), nature: t('ap.tdsNature'), base: t('py.base'), tds: t('ap.tds') };
  const L = { doc: t('jn.voucher'), quarter: t('py.quarter'), payee: t('ap.payee'), pan: t('py.pan'), section: t('py.section'), base: t('py.base'), tds: t('ap.tds'), cert: t('ap.certificate') };
  return (
    <div data-testid="ap-tds">
      <form className="form-grid" onSubmit={show} noValidate data-testid="ap-tds-range">
        <FormErrors error={err} labels={{ from: t('led.from'), to: t('led.to') }} testid="ap-tds-errors" />
        <Field label={t('led.from')} name="from" error={err}><input className="fin-control" type="date" name="from" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} data-testid="ap-tds-from" /></Field><Field label={t('led.to')} name="to" error={err}><input className="fin-control" type="date" name="to" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} data-testid="ap-tds-to" /></Field>
        <div className="actions-row ff-actionbar"><button type="submit" className="btn fin-control" data-testid="ap-tds-show">{t('pyx.show')}</button></div>
      </form>
      <p className="muted" data-testid="ap-report-context">{t('pyx.range', { from: x.from, to: x.to })}</p>
      <KpiRow label={t('py.tab.tds')}><KpiTile label={t('ap.tds')} value={money(x.total)} amount={x.total} kind="money" valueTestid="ap-tds-total" /></KpiRow>
      <ReportExport session={session} kind="tds" query={`from=${x.from}&to=${x.to}`} name={`tds-${x.to}.csv`} testid="ap-tds-export" />
      {x.rows.length === 0 ? <EmptyState compact title={t('py.tab.tds')} message={t('pyx.noTds')} /> : <>
      <FinanceTable title={t('py.bySection')} rows={x.bySection}
        columns={[
          { key: 'section', label: S.section },
          { key: 'nature', label: S.nature, value: s => t(`ap.n.${s.nature}`) },
          { key: 'base', label: S.base, type: 'money' },
          { key: 'tds', label: S.tds, type: 'money' },
        ]}
        footer={<tfoot><tr><th scope="row" colSpan={3}>{t('tb.total')}</th><td data-label={S.tds} className="num"><strong>{money(x.total)}</strong></td></tr></tfoot>}>
        {(s) => <tr key={`${s.section}${s.nature}`}><td data-label={S.section}>{s.section} ({s.act})</td><td data-label={S.nature}>{t(`ap.n.${s.nature}`)}</td><td data-label={S.base} className="num">{money(s.base)}</td><td data-label={S.tds} className="num">{money(s.tds)}</td></tr>}
      </FinanceTable>
      <FinanceTable title={t('py.tab.tds')} rows={x.rows}
        columns={[
          { key: 'docNo', label: L.doc },
          { key: 'quarter', label: L.quarter },
          { key: 'payee', label: L.payee },
          { key: 'pan', label: L.pan },
          { key: 'section', label: L.section },
          { key: 'base', label: L.base, type: 'money' },
          { key: 'tds', label: L.tds, type: 'money' },
          { key: 'certificate', label: L.cert, value: r => [r.certificate, r.paymentCode].filter(Boolean).join(' ') },
        ]}>
        {(r) => <tr key={r.id}><td data-label={L.doc}><Link to={`/finance/ap-bills?id=${r.id}`}>{r.docNo}</Link></td><td data-label={L.quarter}>{r.quarter}</td><td data-label={L.payee}><Truncate text={r.payee} /></td><td data-label={L.pan}>{r.pan}</td><td data-label={L.section}>{r.section}</td><td data-label={L.base} className="num">{money(r.base)}</td><td data-label={L.tds} className="num">{money(r.tds)}</td><td data-label={L.cert}>{r.certificate ?? ''}{r.paymentCode ? ` · ${r.paymentCode}` : ''}</td></tr>}
      </FinanceTable></>}
    </div>
  );
}
const PY_TABS = ['ledger', 'ageing', 'msme', 'tds'];
export function PayablesPage() {
  const t = useT('fin'); usePageTitle(t('py.title')); const sp = useSearch(); const session = useSession(); const [tab, setTabState] = useState(PY_TABS.includes(sp.get('tab')) ? sp.get('tab') : 'ledger');
  const setTab = (k) => { setTabState(k); keepInAddress({ tab: k === 'ledger' ? '' : k, ...(k !== 'ledger' ? { partnerId: '' } : {}), ...(k !== 'tds' ? { from: '', to: '' } : {}) }); };
  if (session.data && !can(session.data, 'fin.bill.view')) return <NoPermission what={t('py.title')} permission="fin.bill.view" />;
  return (
    <section aria-labelledby="py-h" data-testid="ap-payables" className="fin-masters fin-view"><PageHeader id="py-h" title={t('py.title')} subtitle={t('py.intro')} meta={<><Link to="/finance/ap-bills">{t('ap.title')}</Link> · {t('pyx.units')}</>} />
      <Tabs tabs={PY_TABS.map((k) => [k, t(`py.tab.${k}`)])} value={tab} onChange={setTab} label={t('py.title')} prefix="ap" />
      <div id="ap-panel" role="tabpanel" aria-labelledby={`ap-tab-${tab}`}>
        {tab === 'ledger' && <VendorLedger session={session.data} />}{tab === 'ageing' && <Ageing session={session.data} />}{tab === 'msme' && <Msme session={session.data} />}{tab === 'tds' && <Tds session={session.data} />}
      </div>
    </section>
  );
}

export { money };
