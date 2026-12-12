import { useFlagOn } from '../../platform/shell/api.js';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import Chart from '../../platform/charts/Chart.jsx';
import { authHeaders } from '../../platform/excel/api.js';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { enqueue, useOffline } from '../../platform/offline/engine.js';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { JN_TONE, cb, gl, money, pm } from './api.js';
import { AskPanel, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';

// Part 23.06: the pages of cash and bank — the bank reconciliation (import the statement, match what is left, the BRS and its sign-off), the site imprest on the phone
// (a voucher with the photo of its bill, kept while offline and sent when the phone is back; replenishments; the cash count) and the daily cash and bank position
// (with the contra entries).
// P658–P660: the sections carry fin-masters (44 px targets); the bank, the step and the date of the reconciliation, the tab of the imprest and the date of the
// position are kept in the address; each form checks itself before it is sent (a summary that takes the focus, the values typed kept, the offline path
// of the voucher unchanged); setting a line aside and cancelling a voucher are asked on the page, not in a browser prompt.
const big = { minHeight: 'var(--erp-target-large)', fontSize: '1rem' };
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const can = (session, p) => Boolean(session?.permissions?.includes(p));
const transport = browserTransport(authHeaders);
const AMOUNT = /^\d+(\.\d{1,2})?$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const amountBad = (v) => !v || !AMOUNT.test(String(v).trim()) || Number(v) <= 0;
const summary = (t) => (n) => t('masters.v.summary', { n });
// a record that does not exist (404) says so with the way back; only a refusal (403) is a missing right
const guardOf = (q, what, permission, missing) => (q.error?.status === 403 || (q.error?.status === 404 && !missing) ? <NoPermission what={what} permission={permission} /> : q.error?.status === 404 ? <div data-testid={missing.testid}><EmptyState title={missing.title} message={missing.body} action={<Link className="btn" to={missing.to}>{missing.back}</Link>} /></div> : q.isPending ? <Skeleton label={what} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : null);
// Left and Right (and Home, End) move between the tabs; the panel is named by its tab
const Tabs = ({ tabs, tab, setTab, label, prefix }) => {
  const keys = tabs.map(([k]) => k);
  const move = (e) => { const i = keys.indexOf(tab); const next = e.key === 'ArrowRight' ? keys[(i + 1) % keys.length] : e.key === 'ArrowLeft' ? keys[(i - 1 + keys.length) % keys.length] : e.key === 'Home' ? keys[0] : e.key === 'End' ? keys.at(-1) : null; if (next == null) return; e.preventDefault(); setTab(next); requestAnimationFrame(() => document.getElementById(`${prefix}-${next}`)?.focus()); };
  return <div className="actions-row" role="tablist" aria-label={label} onKeyDown={move}>{tabs.map(([k, l]) => <button key={k} id={`${prefix}-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls={`${prefix}-panel`} tabIndex={tab === k ? 0 : -1} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)} data-testid={`${prefix}-${k}`}>{l}</button>)}</div>;
};
function Decide({ x, run, busy, ns = 'fin' }) {
  const t = useT(ns); const tf = useT('fin'); const [comment, setComment] = useState(''); const [err, setErr] = useState(null);
  if (!x?.approve || !x.taskId) return null;
  const decide = (action) => { if (!check(setErr, { comment: action !== 'approve' && comment.trim().length < 5 && t('act.sayWhy') }, summary(tf))) return; setErr(null); run(() => gl.decide(x.taskId, action, comment.trim() || null), t(`done.${action}`)); };
  return (
    <form className="mdm-panel no-print" data-testid="cb-decide" onSubmit={(e) => e.preventDefault()} noValidate><h2>{t('act.decision')}</h2>
      <FormErrors error={err} labels={{ comment: t('act.comment') }} testid="cb-decide-errors" />
      <Field label={t('act.comment')} name="comment" error={err}><textarea name="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} style={{ width: '100%', fontSize: '1rem' }} data-testid="cb-decide-comment" /></Field>
      <div className="actions-row"><button type="button" className="btn btn-primary" style={big} disabled={busy} onClick={() => decide('approve')} data-testid="cb-approve">{t('act.approve')}</button><button type="button" className="btn" style={big} disabled={busy} onClick={() => decide('return')} data-testid="cb-return">{t('act.return')}</button><button type="button" className="btn" style={big} disabled={busy} onClick={() => decide('reject')} data-testid="cb-reject">{t('act.reject')}</button></div>
    </form>
  );
}

// ---- the bank reconciliation: import, match, BRS ----
function ImportStep({ bankId, onDone }) {
  const t = useT('fin'); const [file, setFile] = useState(null); const { error, setError, note, busy, run } = useGlRunner(); const [res, setRes] = useState(null);
  const workbookEnabled = useFlagOn('ff.fin.bank_excel');
  const go = async () => {
    if (!check(setError, { file: !file && t('cbx.v.file') }, summary(t))) return;
    const r = await run(async () => {
      let content;
      if (/\.xlsx$/i.test(file.name)) {
        if (!workbookEnabled || file.size > 5_000_000) throw new Error(t('cb.xlsxError'));
        try {
          const { readSheet } = await import('read-excel-file/browser');
          const rows = await readSheet(file, 1);
          content = rows.map((row) => row.map((cell) => {
            const value = cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell ?? '');
            return '"' + value.replaceAll('"', '""') + '"';
          }).join(',')).join('\n');
        } catch { throw new Error(t('cb.xlsxError')); }
      } else {
        content = await file.text();
      }
      return cb.importStatement({ bankAccountId: Number(bankId), fileName: file.name, content });
    }, t('cb.imported'));
    if (r) { setRes(r); onDone?.(); }
  };
  return (
    <div className="mdm-panel" data-testid="cb-import"><FormErrors error={error} labels={{ file: t('cb.chooseFile'), content: t('cb.chooseFile') }} testid="cb-import-errors" />{note && <p className="mdm-banner" role="status">{note}</p>}
      <p className="muted">{t('cb.importIntro')} {workbookEnabled && t('cb.xlsxHint')}</p>
      <label className="btn pm-upload" style={big}>{file ? file.name : t('cb.chooseFile')}<input type="file" id="file" name="file" className="sr-only" accept={workbookEnabled ? '.xlsx,.csv,.txt,.sta,.mt940,text/csv,text/plain' : '.csv,.txt,.sta,.mt940,text/csv,text/plain'} onChange={(e) => setFile(e.target.files?.[0] ?? null)} data-testid="cb-file" /></label>
      {res && <KpiRow label={t('cb.result')}><KpiTile label={t('cb.linesRead')} value={String(res.lines)} /><KpiTile label={t('cb.matchedAuto')} value={String(res.matched)} valueTestid="cb-matched" /><KpiTile label={t('cb.toMatch')} value={String(res.unmatched)} /><KpiTile label={t('cb.duplicates')} value={String(res.duplicates)} /></KpiRow>}
      <div className="ff-actionbar"><button type="button" className="btn btn-primary" style={big} disabled={busy || !bankId} aria-busy={busy || undefined} onClick={go} data-testid="cb-import-go">{t('cb.import')}</button></div>
    </div>
  );
}
function MatchStep({ bankId }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'cb-lines', bankId], queryFn: () => cb.lines({ bankAccountId: bankId, status: 'UNMATCHED' }), enabled: Boolean(bankId), retry: false }); const opt = useQuery({ queryKey: ['gl', 'options'], queryFn: gl.options, retry: false });
  const { error, setError, note, busy, run } = useGlRunner(); const [open, setOpen] = useState(null); const [cand, setCand] = useState([]); const [post, setPost] = useState({ accountId: '', narration: '' }); const [aside, setAside] = useState(null);
  const g = guardOf(q, t('cb.match'), 'fin.bank_statement.view'); if (g) return g; const x = q.data;
  const show = async (l) => { setOpen(l.id); setAside(null); setError(null); setCand(await cb.candidates(l.id).catch(() => [])); setPost({ accountId: '', narration: l.debit ? t('cb.chargesNarration') : t('cb.interestNarration') }); };
  return (
    <div data-testid="cb-match">{open == null && <FormErrors error={error} testid="cb-match-errors" />}{note && <p className="mdm-banner" role="status" data-testid="cb-note">{note}</p>}
      <KpiRow label={t('cb.match')}><KpiTile label={t('cb.autoRate')} value={x.autoRate == null ? '—' : `${x.autoRate}%`} valueTestid="cb-auto-rate" /><KpiTile label={t('cb.reconciled')} value={x.reconciledRate == null ? '—' : `${x.reconciledRate}%`} /><KpiTile label={t('cb.toMatch')} value={String(x.counts.UNMATCHED ?? 0)} /></KpiRow>
      {x.rows.length === 0 ? <EmptyState title={t('cb.allMatched')} message={t('cb.allMatchedBody')} /> : <ul className="lp-list" aria-label={t('cb.match')}>{x.rows.map((l) => (
        <li key={l.id} className="mdm-panel pm-confirm-row" data-testid="cb-line" style={{ padding: 'var(--erp-space-3)', margin: 'var(--erp-space-2) 0' }}>
          <div className="pm-row" style={{ justifyContent: 'space-between', paddingBlock: 0 }}><strong>{l.date}</strong><span className="num">{l.debit ? `− ${money(l.debit)}` : `+ ${money(l.credit)}`}</span></div>
          <span>{l.description}{l.ref ? ` · ${l.ref}` : ''}{l.chequeNo ? ` · ${t('pm.cheque')} ${l.chequeNo}` : ''}</span>
          {open !== l.id ? <div className="actions-row"><button type="button" className="btn btn-primary" style={big} onClick={() => show(l)} data-testid={`cb-open-${l.id}`}>{t('cb.settle')}</button></div> : <>
            {cand.length > 0 && <ul className="lp-list" aria-label={t('cb.candidates')}>{cand.map((c) => <li key={`${c.entity}${c.id}`} className="pm-row"><span className="pm-row-main">{c.date} · {c.label} · {money(c.amount)}</span><button type="button" className="btn" disabled={busy} aria-label={`${t('cb.thisOne')}: ${c.label} ${money(c.amount)}`} onClick={() => run(() => cb.lineAct(l.id, 'match', { entity: c.entity, id: c.id }), t('cb.matched')).then((r) => { if (r) setOpen(null); })}>{t('cb.thisOne')}</button></li>)}</ul>}
            <form onSubmit={(e) => { e.preventDefault(); if (!check(setError, { accountId: !post.accountId && t('cbx.v.account'), narration: post.narration.trim().length < 3 && t('cbx.v.narration') }, summary(t))) return; run(() => cb.lineAct(l.id, 'post', { accountId: Number(post.accountId), narration: post.narration }), t('cb.posted')).then((r) => { if (r) setOpen(null); }); }} noValidate>
            <FormErrors error={error} labels={{ accountId: t('cb.postTo'), narration: t('jn.narration'), id: t('cb.candidates') }} testid="cb-line-errors" />
            <div className="form-grid">
              <Field label={t('cb.postTo')} name="accountId" error={error}><select name="accountId" value={post.accountId} onChange={(e) => setPost({ ...post, accountId: e.target.value })} style={big} data-testid="cb-post-account"><option value="">—</option>{(opt.data?.accounts ?? []).filter((a) => !a.control && /^[45]/.test(a.code)).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></Field>
              <Field label={t('jn.narration')} name="narration" error={error}><input name="narration" value={post.narration} onChange={(e) => setPost({ ...post, narration: e.target.value })} style={big} maxLength={200} /></Field>
            </div>
            <div className="actions-row"><button type="submit" className="btn" style={big} disabled={busy} data-testid="cb-post">{t('cb.post')}</button>
              <button type="button" className="btn" style={big} disabled={busy} onClick={() => setAside(l.id)} data-testid="cb-aside">{t('cb.aside')}</button></div></form>
            {aside === l.id && <AskPanel title={`${t('cb.aside')} · ${l.date} ${l.debit ? `− ${money(l.debit)}` : `+ ${money(l.credit)}`}`} question={t('cb.asideWhy')} needReason confirm={t('cb.aside')} busy={busy} onClose={() => setAside(null)} onConfirm={({ reason }) => run(() => cb.lineAct(l.id, 'ignore', { reason }), t('cb.setAside')).then((r) => { if (r) { setAside(null); setOpen(null); } })} testid="cb-ask" />}</>}
        </li>))}</ul>}
    </div>
  );
}
function BrsStep({ bankId }) {
  const t = useT('fin'); const sp = useSearch(); const session = useSession(); const [typed, setTyped] = useState(ISO.test(sp.get('asOf') ?? '') ? sp.get('asOf') : today());
  // the date is kept in the address; one that is not a date, or is after today, is said at the field and the last good statement stays
  const valid = ISO.test(typed) && typed <= today(); const [asOf, setAsOf] = useState(typed);
  useEffect(() => { if (valid) { setAsOf(typed); keepInAddress({ asOf: typed === today() ? '' : typed }); } }, [typed, valid]);
  const q = useQuery({ queryKey: ['gl', 'cb-brs', bankId, asOf], queryFn: () => cb.brs({ bankAccountId: bankId, asOf }), enabled: Boolean(bankId), retry: false }); const { error, note, busy, run } = useGlRunner();
  const g = guardOf(q, t('cb.brs'), 'fin.brs.view'); if (g) return g; const x = q.data;
  const row = (k, v, tid) => <tr><th scope="row">{t(k)}</th><td className="num" data-label={t(k)} data-testid={tid}>{v}</td></tr>;
  return (
    <div data-testid="cb-brs"><FormErrors error={error} testid="cb-brs-errors" />{note && <p className="mdm-banner" role="status" data-testid="cb-note">{note}</p>}
      <div className="form-grid"><Field label={t('ar.asOf')} name="asOf" error={valid ? null : { fields: { asOf: t('arx.v.asOf') } }}><input name="asOf" type="date" value={typed} max={today()} onChange={(e) => setTyped(e.target.value)} style={big} data-testid="cb-asof" /></Field></div>
      <div className="table-scroll"><table className="data-table gl-figures" aria-label={`${t('cb.brs')} · ${t('ar.asOf')} ${asOf}`}><tbody>
        {row('cb.bookBalance', money(x.book))}{row('cb.addUnpresented', money(x.unpresented.total))}{row('cb.lessUncredited', money(x.uncredited.total))}{row('cb.lessBankDebits', money(x.bankOnly.debit))}{row('cb.addBankCredits', money(x.bankOnly.credit))}{row('cb.computed', money(x.computed))}{row('cb.statementBalance', x.statement == null ? '—' : money(x.statement))}{row('cb.difference', x.difference == null ? '—' : money(x.difference), 'cb-diff')}
      </tbody></table></div>
      {x.balanced ? <StatusBadge status="APPROVED" label={t('cb.balances')} /> : <StatusBadge status="RETURNED" label={t('cb.notBalanced')} />}
      {x.signed ? <p data-testid="cb-signed">{t('cb.signedBy', { who: x.signed.by, at: x.signed.at.slice(0, 16).replace('T', ' ') })}</p> : can(session.data, 'fin.brs.sign') && <div className="actions-row"><button type="button" className="btn btn-primary" style={big} disabled={busy || !x.can.sign} onClick={() => run(() => cb.signBrs({ bankAccountId: Number(bankId), asOf }), t('cb.signed'))} data-testid="cb-sign">{t('cb.sign')}</button></div>}
      {x.unpresented.rows.length > 0 && <><h2>{t('cb.unpresented')}</h2><ul className="lp-list">{x.unpresented.rows.map((r) => <li key={`${r.entity}${r.id}`}>{r.date} · {r.label} · {money(r.amount)}</li>)}</ul></>}
      {x.uncredited.rows.length > 0 && <><h2>{t('cb.uncredited')}</h2><ul className="lp-list">{x.uncredited.rows.map((r) => <li key={`${r.entity}${r.id}`}>{r.date} · {r.label} · {money(r.amount)}</li>)}</ul></>}
    </div>
  );
}
export function BankReconciliationPage() {
  const t = useT('fin'); usePageTitle(t('cb.recon')); const sp = useSearch(); const banks = useQuery({ queryKey: ['gl', 'pm-banks'], queryFn: pm.banks, retry: false });
  const [bid, setBidRaw] = useState(Number(sp.get('bank')) ? String(Number(sp.get('bank'))) : ''); const [step, setStepRaw] = useState(['import', 'match', 'brs'].includes(sp.get('step')) ? sp.get('step') : 'import');
  const setBid = (v) => { setBidRaw(v); keepInAddress({ bank: v }); }; const setStep = (k) => { setStepRaw(k); keepInAddress({ step: k === 'import' ? '' : k, ...(k === 'brs' ? {} : { asOf: '' }) }); };
  // a bank of the address that is not one of the company's falls back to the first
  const g = guardOf(banks, t('cb.recon'), 'fin.bank.view'); const chosen = (bid && banks.data?.some((b) => String(b.id) === bid) ? bid : '') || String(banks.data?.[0]?.id ?? '');
  return (
    <section aria-labelledby="cbr-h" data-testid="cb-recon" className="fin-masters"><PageHeader id="cbr-h" title={t('cb.recon')} subtitle={t('cb.reconIntro')} meta={<Link to="/finance/cash-position">{t('cb.position')}</Link>} />
      {g ?? (banks.data.length === 0 ? <EmptyState title={t('pm.noBank')} message={t('pm.noBankBody')} /> : <>
        <div className="form-grid"><Field label={t('pm.bank')} name="bank" error={null}><select name="bank" value={chosen} onChange={(e) => setBid(e.target.value)} style={big} data-testid="cb-bank">{banks.data.map((b) => <option key={b.id} value={b.id}>{b.name} {b.account}</option>)}</select></Field></div>
        <Tabs tabs={[['import', `1 · ${t('cb.import')}`], ['match', `2 · ${t('cb.match')}`], ['brs', `3 · ${t('cb.brs')}`]]} tab={step} setTab={setStep} label={t('cb.recon')} prefix="cb-step" />
        <div role="tabpanel" id="cb-step-panel" aria-labelledby={`cb-step-${step}`}>{step === 'import' && <ImportStep key={chosen} bankId={chosen} />}{step === 'match' && <MatchStep bankId={chosen} />}{step === 'brs' && <BrsStep bankId={chosen} />}</div>
      </>)}
    </section>
  );
}

// ---- the site imprest on the phone ----
const CATS = ['MATERIAL', 'TRANSPORT', 'FOOD', 'REPAIRS', 'SITE_EXPENSE', 'TRAVEL', 'POSTAGE', 'OTHER'];
function VoucherForm({ imp, onDone }) {
  const t = useT('cash'); const tf = useT('fin'); const off = useOffline(); const { error, setError, note, setNote, busy, run } = useGlRunner();
  const [f, setF] = useState({ date: today(), payee: '', category: 'MATERIAL', description: '', amount: '', gst: '', expenseAccountId: '' }); const [photo, setPhoto] = useState(null);
  const heads = imp.heads ?? [];
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const labels = { photo: t('cb.billPhoto'), amount: t('pm.amount'), payee: t('cb.payee'), description: t('ap.for'), expenseAccountId: t('cb.head'), gst: t('ap.gst'), date: t('ar.date') };
  const values = () => ({ imprestId: imp.id, date: f.date, payee: f.payee, category: f.category, description: f.description, amount: f.amount || '0', ...(f.gst ? { gst: f.gst } : {}), expenseAccountId: Number(f.expenseAccountId || imp.defaultHead || 0) });
  const save = async () => {
    // the checks of the server (part 23.06), made on the phone first so that a voucher kept offline is not refused later
    if (!check(setError, { amount: amountBad(f.amount) && tf('cbx.v.amount'), payee: f.payee.trim().length < 2 && tf('cbx.v.payee'), description: f.description.trim().length < 3 && tf('cbx.v.description'), gst: Boolean(f.gst) && !AMOUNT.test(f.gst.trim()) && tf('cbx.v.amount'), date: (!ISO.test(f.date) || f.date > today()) && tf('cbx.v.date'), expenseAccountId: !(f.expenseAccountId || imp.defaultHead) && tf('cbx.v.head'), photo: !photo && imp.photoAbove != null && (Number(f.amount) || 0) + (Number(f.gst) || 0) > imp.photoAbove && tf('cbx.v.photo', { amount: imp.photoAbove }) }, summary(tf))) return;
    if (off?.online === false) { const r = await run(() => enqueue({ type: 'imprest_voucher', values: values(), label: `${t('cb.voucher')}: ${f.payee} ${f.amount}`, photos: photo ? [photo] : [] })); if (r) { setNote(t('cb.queued')); setF({ ...f, payee: '', description: '', amount: '', gst: '' }); setPhoto(null); } return; }
    const r = await run(async () => { const v = await cb.createVoucher(values()); if (photo) await uploadFile(photo, { transport, entity: 'fin_imprest_vouchers', entityId: v.id, stripExif: true }); return cb.voucherAct(v.id, 'submit'); }, t('cb.voucherSent'));
    if (r) { setF({ ...f, payee: '', description: '', amount: '', gst: '' }); setPhoto(null); onDone?.(); }
  };
  return (
    <form className="mdm-panel" data-testid="cb-voucher-form" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
      <h2>{t('cb.newVoucher')}</h2><FormErrors error={error} labels={labels} testid="cb-voucher-errors" />{note && <p className="mdm-banner" role="status" data-testid="cb-note">{note}</p>}
      {off?.online === false && <p className="mdm-banner" role="status">{t('cb.offline')}</p>}
      <Field label={t('pm.amount')} name="amount" error={error}><input name="amount" inputMode="decimal" value={f.amount} onChange={set('amount')} style={{ ...big, fontSize: '1.5rem' }} data-testid="cb-v-amount" /></Field>
      <div className="actions-row" role="group" aria-label={t('cb.category')}>{CATS.map((c) => <button key={c} type="button" className={`btn${f.category === c ? ' btn-primary' : ''}`} aria-pressed={f.category === c} onClick={() => setF({ ...f, category: c })}>{t(`cb.c.${c}`)}</button>)}</div>
      <Field label={t('cb.payee')} name="payee" error={error}><input name="payee" value={f.payee} onChange={set('payee')} style={big} maxLength={100} data-testid="cb-v-payee" /></Field>
      <Field label={t('ap.for')} name="description" error={error}><input name="description" value={f.description} onChange={set('description')} style={big} maxLength={300} data-testid="cb-v-desc" /></Field>
      <Field label={t('cb.head')} name="expenseAccountId" error={error}><select name="expenseAccountId" value={f.expenseAccountId || String(imp.defaultHead ?? '')} onChange={set('expenseAccountId')} style={big}>{heads.length === 0 && <option value="">{t('cb.siteOverheads')}</option>}{heads.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></Field>
      <Field label={t('ap.gst')} name="gst" error={error}><input name="gst" inputMode="decimal" value={f.gst} onChange={set('gst')} style={big} /></Field>
      <Field label={t('ar.date')} name="date" error={error}><input name="date" type="date" value={f.date} max={today()} onChange={set('date')} style={big} /></Field>
      <label className="btn pm-upload" style={{ ...big, justifyContent: 'center' }} data-testid="cb-photo-label">{photo ? `✓ ${photo.name}` : t('cb.billPhoto')}<input type="file" id="photo" name="photo" className="sr-only" accept="image/*" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} data-testid="cb-photo" /></label>{error?.fields?.photo && <span className="field-error" data-testid="cb-photo-error">{error.fields.photo}</span>}
      <div className="ff-actionbar"><span>{t('cb.inHand')} <strong>{money(imp.available)}</strong></span><button type="submit" className="btn btn-primary" style={{ ...big, flex: '1 1 100%' }} disabled={busy} aria-busy={busy || undefined} data-testid="cb-v-save">{off?.online === false ? t('cb.saveOffline') : t('cb.saveSend')}</button></div>
    </form>
  );
}
function Voucher({ id }) {
  const t = useT('cash'); const tf = useT('fin'); const q = useQuery({ queryKey: ['gl', 'cb-voucher', id], queryFn: () => cb.voucher(id), retry: false }); const { error, note, busy, run } = useGlRunner(); usePageTitle(t('cb.voucher')); const [ask, setAsk] = useState(false);
  const g = guardOf(q, t('cb.voucher'), 'fin.imprest_voucher.view', { testid: 'cb-missing', title: tf('cbx.voucherMissing'), body: tf('cbx.voucherMissingBody'), to: '/finance/imprest?tab=vouchers', back: t('cb.vouchers') }); if (g) return g; const x = q.data;
  return (
    <div data-testid="cb-voucher" data-status={x.status}>
      <PageHeader id="cbv-h" title={<>{x.docNo} <StatusBadge status={JN_TONE[x.status]} label={t(`pm.st.${x.status}`)} /></>} subtitle={`${x.payee} · ${money(x.total)}`} meta={<Link to="/finance/imprest">{t('cb.imprest')}</Link>} />
      <p>{x.categoryLabel} · {x.description} · {x.date}{x.photos.length ? ` · ${t('cb.photos', { n: x.photos.length })}` : ''}</p>
      <FormErrors error={error} testid="cb-errors" />{note && <p className="mdm-banner" role="status" data-testid="cb-note">{note}</p>}
      <div className="actions-row no-print">{x.can.submit && <button type="button" className="btn btn-primary" style={big} disabled={busy} onClick={() => run(() => cb.voucherAct(x.id, 'submit'), t('cb.voucherSent'))} data-testid="cb-v-submit">{t('act.submit')}</button>}{x.can.cancel && <button type="button" className="btn" style={big} disabled={busy} onClick={() => setAsk(true)} data-testid="cb-v-cancel">{t('act.cancel')}</button>}</div>
      {ask && <AskPanel title={`${t('act.cancel')} · ${x.docNo}`} question={tf('cbx.voucherCancelQ')} needReason confirm={t('act.cancel')} busy={busy} onClose={() => setAsk(false)} onConfirm={({ reason }) => run(() => cb.voucherAct(x.id, 'cancel', { reason })).then((r) => { if (r) setAsk(false); })} testid="cb-ask" />}
      <Decide x={x} run={run} busy={busy} ns="cash" />
    </div>
  );
}
function Replenishment({ id }) {
  const t = useT('cash'); const q = useQuery({ queryKey: ['gl', 'cb-repl', id], queryFn: () => cb.replenishment(id), retry: false }); const tf = useT('fin'); const { error, note, busy, run } = useGlRunner(); usePageTitle(t('cb.replenishment'));
  const g = guardOf(q, t('cb.replenishment'), 'fin.imprest_replenishment.view', { testid: 'cb-missing', title: tf('cbx.replMissing'), body: tf('cbx.voucherMissingBody'), to: '/finance/imprest?tab=repl', back: t('cb.replenishments') }); if (g) return g; const x = q.data;
  return (
    <div data-testid="cb-repl" data-status={x.status}>
      <PageHeader id="cbp-h" title={<>{x.docNo} <StatusBadge status={JN_TONE[x.status]} label={t(`pm.st.${x.status}`)} /></>} subtitle={`${t('cb.vouchersN', { n: x.vouchers })} · ${money(x.amount)}`} meta={<Link to="/finance/imprest">{t('cb.imprest')}</Link>} />
      <FormErrors error={error} testid="cb-errors" />{note && <p className="mdm-banner" role="status" data-testid="cb-note">{note}</p>}<Decide x={x} run={run} busy={busy} ns="cash" />
    </div>
  );
}
export function ImprestPage() {
  const t = useT('cash'); const tf = useT('fin'); usePageTitle(t('cb.imprest')); const sp = useSearch(); const session = useSession();
  const list = useQuery({ queryKey: ['gl', 'cb-imprests'], queryFn: cb.imprests, retry: false }); const banks = useQuery({ queryKey: ['gl', 'pm-banks'], queryFn: pm.banks, retry: false, enabled: can(session.data, 'fin.imprest_replenishment.create') });
  const [sel, setSelRaw] = useState(Number(sp.get('imprest')) ? String(Number(sp.get('imprest'))) : ''); const [tab, setTabRaw] = useState(['voucher', 'vouchers', 'repl', 'count'].includes(sp.get('tab')) ? sp.get('tab') : 'voucher'); const [den, setDen] = useState({}); const [bank, setBank] = useState(''); const { error, setError, note, busy, run } = useGlRunner();
  const setSel = (v) => { setSelRaw(v); keepInAddress({ imprest: v }); }; const setTab = (k) => { setTabRaw(k); setError(null); keepInAddress({ tab: k === 'voucher' ? '' : k }); };
  const chosen = (sel && list.data?.some((i) => String(i.id) === sel) ? sel : '') || String(list.data?.find((i) => i.mine)?.id ?? list.data?.[0]?.id ?? '');
  const one = useQuery({ queryKey: ['gl', 'cb-imprest', chosen], queryFn: () => cb.imprest(chosen), enabled: Boolean(chosen), retry: false });
  const repls = useQuery({ queryKey: ['gl', 'cb-repls'], queryFn: cb.replenishments, retry: false, enabled: can(session.data, 'fin.imprest_replenishment.view') });
  if (Number(sp.get('voucher'))) return <section aria-labelledby="cbv-h" className="fin-masters"><Voucher id={Number(sp.get('voucher'))} /></section>;
  if (Number(sp.get('replenishment'))) return <section aria-labelledby="cbp-h" className="fin-masters"><Replenishment id={Number(sp.get('replenishment'))} /></section>;
  const g = guardOf(list, t('cb.imprest'), 'fin.imprest.view'); const x = one.data;
  const DENS = ['500', '200', '100', '50', '20', '10', '5', '2', '1'];
  const saveCount = (e) => {
    e.preventDefault();
    if (!check(setError, Object.fromEntries(DENS.map((dn) => [`d${dn}`, den[dn] && !/^\d{1,6}$/.test(String(den[dn]).trim()) && tf('cbx.v.count')])), summary(tf))) return;
    run(() => cb.count(x.id, { denominations: Object.fromEntries(Object.entries(den).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])) }), t('cb.counted')).then((r) => { if (r) { setDen({}); one.refetch(); } });
  };
  const replenish = (e) => { e.preventDefault(); const b = bank || String(banks.data?.[0]?.id ?? ''); if (!check(setError, { bank: !b && tf('cbx.v.bank') }, summary(tf))) return; run(() => cb.replenish({ imprestId: x.id, bankAccountId: Number(b) }), t('cb.replenishSent')).then((r) => { if (r) { one.refetch(); repls.refetch(); } }); };
  return (
    <section aria-labelledby="cbi-h" data-testid="cb-imprest" className="fin-masters"><PageHeader id="cbi-h" title={t('cb.imprest')} subtitle={t('cb.imprestIntro')} />
      {g ?? (list.data.length === 0 ? <EmptyState title={t('cb.noImprest')} message={t('cb.noImprestBody')} /> : <>
        {list.data.length > 1 && <div className="form-grid"><Field label={t('cb.imprest')} name="imprest" error={null}><select name="imprest" value={chosen} onChange={(e) => setSel(e.target.value)} style={big} data-testid="cb-imprest-pick">{list.data.map((i) => <option key={i.id} value={i.id}>{i.name} · {i.custodian}</option>)}</select></Field></div>}
        {!x ? <Skeleton label={t('cb.imprest')} rows={3} /> : <>
          <KpiRow label={x.name}><KpiTile label={t('cb.inHand')} value={money(x.balance)} amount={x.balance} kind="money" valueTestid="cb-balance" /><KpiTile label={t('cb.limit')} value={money(x.limit)} amount={x.limit} kind="money" /><KpiTile label={t('cb.toReplenish')} value={money(x.toReplenish)} amount={x.toReplenish} kind="money" /><KpiTile label={t('cb.pending')} value={money(x.pending)} amount={x.pending} kind="money" /></KpiRow>
          <Tabs tabs={[['voucher', t('cb.newVoucher')], ['vouchers', t('cb.vouchers')], ['repl', t('cb.replenishments')], ['count', t('cb.count')]]} tab={tab} setTab={setTab} label={t('cb.imprest')} prefix="cb-tab" />
          <div role="tabpanel" id="cb-tab-panel" aria-labelledby={`cb-tab-${tab}`}>
          {tab !== 'count' && tab !== 'repl' && <FormErrors error={error} testid="cb-errors" />}{note && <p className="mdm-banner" role="status" data-testid="cb-note">{note}</p>}
          {tab === 'voucher' && (x.mine || can(session.data, 'fin.imprest.manage') ? <VoucherForm imp={x} onDone={() => one.refetch()} /> : <p className="muted">{t('cb.custodianOnly', { who: x.custodian })}</p>)}
          {tab === 'vouchers' && (x.vouchers.length === 0 ? <EmptyState compact title={t('cb.noVouchers')} message={t('cb.noVouchersBody')} /> : <ul className="lp-list" aria-label={t('cb.vouchers')} data-testid="cb-vouchers">{x.vouchers.map((v) => <li key={v.id} className="mdm-panel pm-confirm-row" style={{ padding: 'var(--erp-space-3)', margin: 'var(--erp-space-2) 0' }}><div className="pm-row" style={{ justifyContent: 'space-between', paddingBlock: 0 }}><Link to={`/finance/imprest?voucher=${v.id}`}><strong>{v.docNo}</strong></Link><StatusBadge status={JN_TONE[v.status]} label={t(`pm.st.${v.status}`)} /></div><span>{v.payee} · {money(v.total)}</span><span className="muted small">{v.date} · {v.categoryLabel}{v.photos.length ? ` · ${t('cb.photos', { n: v.photos.length })}` : ''}{v.replenishmentId ? ` · ${t('cb.inReplenishment')}` : ''}</span></li>)}</ul>)}
          {tab === 'repl' && <div data-testid="cb-repls">
            {x.mine && x.vouchersToReplenish > 0 && <form className="mdm-panel" onSubmit={replenish} noValidate data-testid="cb-replenish-form">
              <p>{t('cb.replenishWhat', { n: x.vouchersToReplenish, amount: money(x.toReplenish) })}</p>
              <FormErrors error={error} labels={{ bank: t('cb.fromBank') }} testid="cb-repl-errors" />
              <Field label={t('cb.fromBank')} name="bank" error={error}><select name="bank" value={bank || String(banks.data?.[0]?.id ?? '')} onChange={(e) => setBank(e.target.value)} style={big}>{(banks.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name} {b.account}</option>)}</select></Field>
              <div className="actions-row"><button type="submit" className="btn btn-primary" style={big} disabled={busy} data-testid="cb-replenish">{t('cb.askReplenish')}</button></div></form>}
            {!(x.mine && x.vouchersToReplenish > 0) && <FormErrors error={error} testid="cb-repl-errors" />}
            {(repls.data ?? []).length === 0 ? <EmptyState compact title={t('cb.noRepl')} message={t('cb.noReplBody')} /> : <ul className="lp-list">{(repls.data ?? []).map((r) => <li key={r.id} style={{ minHeight: 'var(--erp-target-min)' }}><Link to={`/finance/imprest?replenishment=${r.id}`}>{r.docNo}</Link> · {t('cb.vouchersN', { n: r.vouchers })} · {money(r.amount)} · {t(`pm.st.${r.status}`)}</li>)}</ul>}
          </div>}
          {tab === 'count' && <form className="mdm-panel" data-testid="cb-count" onSubmit={saveCount} noValidate>
            <FormErrors error={error} labels={Object.fromEntries(DENS.map((dn) => [`d${dn}`, `₹${dn} ×`]))} testid="cb-count-errors" />
            <div className="form-grid">{DENS.map((dn) => <Field key={dn} label={`₹${dn} ×`} name={`d${dn}`} error={error}><input name={`d${dn}`} inputMode="numeric" data-testid={`cb-d${dn}`} value={den[dn] ?? ''} onChange={(e) => setDen({ ...den, [dn]: e.target.value })} style={big} /></Field>)}</div>
            <div className="ff-actionbar"><span>{t('cb.counted')} <strong>{money(Object.entries(den).reduce((s, [k, v]) => s + Number(k) * (Number(v) || 0), 0))}</strong></span><button type="submit" className="btn btn-primary" style={big} disabled={busy} data-testid="cb-count-save">{t('cb.saveCount')}</button></div>
            {x.counts.length > 0 && <ul className="lp-list" aria-label={t('cb.count')} data-testid="cb-counts">{x.counts.map((c) => <li key={c.id}>{c.date} · {money(c.counted)} · {t('cb.diff')} {money(c.difference)} · {c.by}</li>)}</ul>}
          </form>}
          </div>
        </>}
      </>)}
    </section>
  );
}

// ---- the daily cash and bank position, and contra entries ----
function ContraForm({ banks, imprests, onDone, onClose }) {
  const t = useT('fin'); const [f, setF] = useState({ kind: 'WITHDRAWAL', date: today(), fromBankId: '', toBankId: '', fromImprestId: '', toImprestId: '', amount: '', reference: '', purpose: '' }); const { error, setError, busy, run } = useGlRunner();
  const head = useRef(null); useEffect(() => { head.current?.focus(); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }); const n = (v) => (v ? Number(v) : null);
  const bankSel = (k) => <select name={k} value={f[k]} onChange={set(k)} style={big}><option value="">—</option>{banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>;
  const impSel = (k) => <select name={k} value={f[k]} onChange={set(k)} style={big}><option value="">—</option>{imprests.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>;
  return (
    <form className="mdm-panel" data-testid="cb-contra-form" aria-labelledby="cb-contra-h" noValidate onSubmit={(e) => { e.preventDefault();
      const fromK = f.kind === 'DEPOSIT' ? 'fromImprestId' : 'fromBankId'; const toK = f.kind === 'WITHDRAWAL' ? 'toImprestId' : 'toBankId';
      if (!check(setError, { [fromK]: !f[fromK] && t(fromK === 'fromBankId' ? 'cbx.v.bank' : 'cbx.v.cash'), [toK]: (!f[toK] && t(toK === 'toBankId' ? 'cbx.v.bank' : 'cbx.v.cash')) || (f.kind === 'TRANSFER' && f.toBankId && f.toBankId === f.fromBankId && t('cbx.v.otherBank')), amount: amountBad(f.amount) && t('cbx.v.amount'), date: (!ISO.test(f.date) || f.date > today()) && t('cbx.v.date'), purpose: f.purpose.trim().length < 3 && t('cbx.v.purpose') }, summary(t))) return;
      run(async () => { const r = await cb.createContra({ kind: f.kind, date: f.date, fromBankId: n(f.fromBankId), toBankId: n(f.toBankId), fromImprestId: n(f.fromImprestId), toImprestId: n(f.toImprestId), amount: f.amount || '0', reference: f.reference || null, purpose: f.purpose }); await cb.contraAct(r.id, 'submit'); return r; }, t('jn.submitted')).then((r) => { if (r) onDone(); }); }}>
      <h2 id="cb-contra-h" tabIndex={-1} ref={head}>{t('cb.newContra')}</h2><FormErrors error={error} labels={{ kind: t('cb.kind'), fromBankId: t('cb.fromBankAcc'), toBankId: t('cb.toBankAcc'), fromImprestId: t('cb.fromCash'), toImprestId: t('cb.toCash'), amount: t('pm.amount'), date: t('ar.date'), reference: t('ar.reference'), purpose: t('pm.purpose') }} testid="cb-contra-errors" />
      <div className="form-grid">
        <Field label={t('cb.kind')} name="kind" error={error}><select name="kind" value={f.kind} onChange={set('kind')} style={big} data-testid="cb-contra-kind">{['WITHDRAWAL', 'DEPOSIT', 'TRANSFER'].map((k) => <option key={k} value={k}>{t(`cb.k.${k}`)}</option>)}</select></Field>
        {f.kind === 'DEPOSIT' ? <Field label={t('cb.fromCash')} name="fromImprestId" error={error}>{impSel('fromImprestId')}</Field> : <Field label={t('cb.fromBankAcc')} name="fromBankId" error={error}>{bankSel('fromBankId')}</Field>}
        {f.kind === 'WITHDRAWAL' ? <Field label={t('cb.toCash')} name="toImprestId" error={error}>{impSel('toImprestId')}</Field> : <Field label={t('cb.toBankAcc')} name="toBankId" error={error}>{bankSel('toBankId')}</Field>}
        <Field label={t('pm.amount')} name="amount" error={error}><input name="amount" inputMode="decimal" value={f.amount} onChange={set('amount')} style={big} data-testid="cb-contra-amount" /></Field>
        <Field label={t('ar.date')} name="date" error={error}><input name="date" type="date" value={f.date} max={today()} onChange={set('date')} style={big} /></Field>
        <Field label={t('ar.reference')} name="reference" error={error}><input name="reference" value={f.reference} onChange={set('reference')} style={big} maxLength={60} /></Field>
        <Field label={t('pm.purpose')} name="purpose" error={error}><input name="purpose" value={f.purpose} onChange={set('purpose')} style={big} maxLength={200} data-testid="cb-contra-purpose" /></Field>
      </div>
      <div className="actions-row"><button type="submit" className="btn btn-primary" style={big} disabled={busy} aria-busy={busy || undefined} data-testid="cb-contra-save">{t('jn.saveSubmit')}</button><button type="button" className="btn" style={big} onClick={onClose} data-testid="cb-contra-cancel">{t('masters.notNow')}</button></div>
    </form>
  );
}
function Contra({ id }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'cb-contra', id], queryFn: () => cb.contra(id), retry: false }); const { error, note, busy, run } = useGlRunner(); usePageTitle(t('cb.contra'));
  const g = guardOf(q, t('cb.contra'), 'fin.contra.view', { testid: 'cb-missing', title: t('cbx.contraMissing'), body: t('cbx.contraMissingBody'), to: '/finance/cash-position', back: t('cb.position') }); if (g) return g; const x = q.data;
  return (<div data-testid="cb-contra" data-status={x.status}><PageHeader id="cbc-h" title={<>{x.docNo} <StatusBadge status={JN_TONE[x.status]} label={t(`pm.st.${x.status}`)} /></>} subtitle={`${x.kindLabel} · ${money(x.amount)}`} meta={<Link to="/finance/cash-position">{t('cb.position')}</Link>} /><p>{x.purpose} · {x.date}{x.reference ? ` · ${x.reference}` : ''}</p><FormErrors error={error} testid="cb-errors" />{note && <p className="mdm-banner" role="status" data-testid="cb-note">{note}</p>}<Decide x={x} run={run} busy={busy} /></div>);
}
export function CashPositionPage() {
  const t = useT('fin'); usePageTitle(t('cb.position')); const sp = useSearch(); const session = useSession(); const [adding, setAdding] = useState(false); const [back, setBack] = useState(false);
  // P660: the date is kept in the address; one that is not a date, or is after today, is said at the field and the last good position stays
  const [typed, setTyped] = useState(ISO.test(sp.get('date') ?? '') ? sp.get('date') : today()); const valid = ISO.test(typed) && typed <= today(); const [date, setDate] = useState(typed);
  useEffect(() => { if (valid) { setDate(typed); keepInAddress({ date: typed === today() ? '' : typed }); } }, [typed, valid]);
  // the button that opened the contra form takes the focus back when it closes
  useEffect(() => { if (back && !adding) { document.querySelector('[data-testid="cb-new-contra"]')?.focus(); setBack(false); } }, [back, adding]);
  const q = useQuery({ queryKey: ['gl', 'cb-position', date], queryFn: () => cb.position(date), retry: false }); const contras = useQuery({ queryKey: ['gl', 'cb-contras'], queryFn: cb.contras, retry: false, enabled: can(session.data, 'fin.contra.view') });
  if (Number(sp.get('contra'))) return <section aria-labelledby="cbc-h" className="fin-masters"><Contra id={Number(sp.get('contra'))} /></section>;
  const g = guardOf(q, t('cb.position'), 'fin.cash_position.view'); const x = q.data;
  const chart = x ? { categories: [...x.banks.map((b) => b.name), ...x.cash.map((c) => c.name)], series: [{ name: t('cb.balance'), values: [...x.banks.map((b) => Math.round(b.book)), ...x.cash.map((c) => Math.round(c.balance))] }], unit: '₹' } : null;
  return (
    <section aria-labelledby="cbpos-h" data-testid="cb-position" className="fin-masters"><PageHeader id="cbpos-h" title={t('cb.position')} subtitle={t('cb.positionIntro')} meta={<Link to="/finance/bank-reconciliation">{t('cb.recon')}</Link>} actions={can(session.data, 'fin.contra.create') && !adding ? <button type="button" className="btn btn-primary" style={big} onClick={() => setAdding(true)} data-testid="cb-new-contra">{t('cb.newContra')}</button> : null} />
      <div className="form-grid"><Field label={t('ar.date')} name="date" error={valid ? null : { fields: { date: t('arx.v.asOf') } }}><input name="date" type="date" value={typed} max={today()} onChange={(e) => setTyped(e.target.value)} style={big} data-testid="cb-pos-date" /></Field></div>
      {adding && x && <ContraForm banks={x.banks} imprests={x.cash} onDone={() => { setAdding(false); setBack(true); contras.refetch(); }} onClose={() => { setAdding(false); setBack(true); }} />}
      {g ?? <>
        {chart && chart.categories.length > 0 && <div className="mdm-panel"><Chart type="bar" data={chart} title={t('cb.position')} exportName={`cash-position-${date}`} tableSwitch /></div>}
        <KpiRow label={t('cb.position')}><KpiTile label={t('cb.available')} value={money(x.totals.available)} amount={x.totals.available} kind="money" valueTestid="cb-available" /><KpiTile label={t('cb.inBanks')} value={money(x.totals.bank)} amount={x.totals.bank} kind="money" /><KpiTile label={t('cb.inCash')} value={money(x.totals.cash)} amount={x.totals.cash} kind="money" /><KpiTile label={t('cb.toMatch')} value={String(x.totals.unmatched)} /></KpiRow>
        {x.banks.length + x.cash.length === 0 ? <EmptyState title={t('pm.noBank')} message={t('pm.noBankBody')} /> : <ul className="lp-list" aria-label={t('cb.position')}>
          {x.banks.map((b) => <li key={`b${b.id}`} className="mdm-panel pm-confirm-row" data-testid="cb-pos-bank" style={{ padding: 'var(--erp-space-3)', margin: 'var(--erp-space-2) 0' }}><div className="pm-row" style={{ justifyContent: 'space-between', paddingBlock: 0 }}><strong>{b.name} {b.account}</strong><span className="num">{money(b.book)}</span></div><span className="muted small">{b.kindLabel} · {t('cb.inToday')} {money(b.received)} · {t('cb.outToday')} {money(b.paid)}{b.statement ? ` · ${t('cb.bankSays', { date: b.statement.date, amount: money(b.statement.balance) })}` : ''}{b.odLimit ? ` · ${t('cb.odLimit')} ${money(b.odLimit)}` : ''}{b.unmatched ? ` · ${t('cb.unmatchedN', { n: b.unmatched })}` : ''}</span></li>)}
          {x.cash.map((c) => <li key={`c${c.id}`} className="mdm-panel pm-confirm-row" data-testid="cb-pos-cash" style={{ padding: 'var(--erp-space-3)', margin: 'var(--erp-space-2) 0' }}><div className="pm-row" style={{ justifyContent: 'space-between', paddingBlock: 0 }}><strong>{c.name}</strong><span className="num">{money(c.balance)}</span></div><span className="muted small">{c.custodian} · {t('cb.limit')} {money(c.limit)}{c.lastCount ? ` · ${t('cb.lastCount', { date: c.lastCount.date })}` : ''}</span></li>)}
        </ul>}
        <div className="ff-actionbar" data-testid="cb-pos-totals" role="group" aria-label={`${t('cb.position')} · ${date}`}><span>{t('cb.inBanks')} <strong>{money(x.totals.bank)}</strong></span><span>{t('cb.inCash')} <strong>{money(x.totals.cash)}</strong></span><span>{t('cb.available')} <strong>{money(x.totals.available)}</strong></span></div>
        {(contras.data ?? []).length > 0 && <><h2 id="cb-contras-h">{t('cb.contras')}</h2><ul className="lp-list" aria-labelledby="cb-contras-h" data-testid="cb-contras">{contras.data.map((k) => <li key={k.id} style={{ minHeight: 'var(--erp-target-min)' }}><Link to={`/finance/cash-position?contra=${k.id}`}>{k.docNo}</Link> · {k.kindLabel} · {money(k.amount)} · {t(`pm.st.${k.status}`)}</li>)}</ul></>}
      </>}
    </section>
  );
}
