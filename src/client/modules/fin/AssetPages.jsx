import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import Chart from '../../platform/charts/Chart.jsx';
import ListReport from '../../platform/list/ListReport.jsx';
import { EmptyState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { JN_TONE, fa, money } from './api.js';
import { AskPanel, DownloadButton, DownloadError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';
import { Decide, HSN, ID, ISO, RUPEES, Rows, Tabs, can, clearListAddress, fyNow, fyOk, guardOf, istToday, lastMonth, monthOk, summary, useKept, useOpened } from './pageParts.jsx';

// Part 23.09: the asset register (list, the asset with its depreciation schedule, transfer, disposal and their approvals, physical verification by QR tag) and the
// asset accounting page (capitalise from a bill, CWIP, the equipment register or a small asset; run the month's depreciation; the fixed asset schedule; the tax
// depreciation by block).
// P666–P667: the sections carry fin-masters (44 px targets); the register's tab, its list's search, filters, sort and page, the open verification, the step, the
// month and the financial year are kept in the address; a missing asset, disposal or verification says so (only a refusal is No permission); Export follows
// fin.asset.export and covers every row; each form (capitalise, CWIP, transfer, disposal, the decision, the scan, the tax opening) checks itself before it is
// sent with a summary that takes the focus and keeps the values typed, the server's message at its field; posting the depreciation, closing a verification and
// removing a tax opening are asked on the page; the print says it is working and a failure is said on the page; the steps are offered only with their grant.
const missing = (t) => ({ testid: 'fa-missing', body: t('fx.missingBody'), to: '/finance/assets', back: t('fx.backRegister') });

// ---- one asset ----
function DisposeForm({ asset, onDone, onClose }) {
  const t = useT('fa'); const tf = useT('fin'); const [f, setF] = useState({ date: istToday(), method: 'SALE', buyerPartnerId: '', proceeds: '', hsn: asset.hsn ?? '', reason: '' }); const { error, setError, busy, run } = useGlRunner(); const { head, back } = useOpened();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }); const close = () => { onClose(); back(); };
  const labels = { method: t('fa.method'), date: t('fa.date'), proceeds: t('fa.proceeds'), buyerPartnerId: t('fa.buyer'), hsn: t('fa.hsn'), reason: t('fa.reason') };
  // checked as the server checks them: a date not after today, the proceeds of a sale or scrap in rupees, the buyer's number, the HSN and why
  const send = async (e) => {
    e.preventDefault();
    if (!check(setError, { date: !(ISO.test(f.date) && f.date <= istToday()) && t('fx.v.date'), proceeds: f.method !== 'WRITE_OFF' && !(f.method === 'SCRAP' && f.proceeds.trim() === '') && !RUPEES.test(f.proceeds.trim()) && t('fx.v.amount'), buyerPartnerId: f.method === 'SALE' && f.buyerPartnerId.trim() !== '' && !ID.test(f.buyerPartnerId.trim()) && t('fx.v.id'), hsn: f.method !== 'WRITE_OFF' && f.hsn.trim() !== '' && !HSN.test(f.hsn.trim()) && t('fx.v.hsn'), reason: f.reason.trim().length < 5 && t('fx.v.reason') }, summary(tf))) return;
    const r = await run(async () => { const d = await fa.createDisposal({ assetId: asset.id, date: f.date, method: f.method, buyerPartnerId: f.method === 'SALE' && f.buyerPartnerId.trim() ? Number(f.buyerPartnerId) : null, proceeds: f.method === 'WRITE_OFF' ? undefined : f.proceeds.trim() || '0', hsn: f.method === 'WRITE_OFF' ? null : f.hsn.trim() || null, reason: f.reason.trim() }); await fa.disposalAct(d.id, 'submit'); return d; }, t('fa.disposalSent')); if (r) onDone();
  };
  return (
    <form className="mdm-panel gl-ask" data-testid="fa-dispose-form" onSubmit={send} noValidate aria-labelledby="fa-dispose-h">
      <h2 id="fa-dispose-h" tabIndex={-1} ref={head}>{t('fa.dispose')}</h2><p className="muted small">{t('fa.disposeIntro')}</p>
      <FormErrors error={error} labels={labels} testid="fa-dispose-errors" />
      <div className="form-grid">
        <Field label={t('fa.method')} name="method" error={error}><select name="method" value={f.method} onChange={set('method')}>{['SALE', 'SCRAP', 'WRITE_OFF'].map((m) => <option key={m} value={m}>{t(`fa.m.${m}`)}</option>)}</select></Field>
        <Field label={t('fa.date')} name="date" error={error}><input name="date" type="date" value={f.date} max={istToday()} onChange={set('date')} /></Field>
        {f.method !== 'WRITE_OFF' && <Field label={t('fa.proceeds')} name="proceeds" error={error} hint={t('fx.u.rupees')}><input name="proceeds" inputMode="decimal" value={f.proceeds} onChange={set('proceeds')} data-testid="fa-proceeds" /></Field>}
        {f.method === 'SALE' && <Field label={t('fa.buyer')} name="buyerPartnerId" error={error}><input name="buyerPartnerId" inputMode="numeric" value={f.buyerPartnerId} onChange={set('buyerPartnerId')} /></Field>}
        {f.method !== 'WRITE_OFF' && <Field label={t('fa.hsn')} name="hsn" error={error}><input name="hsn" inputMode="numeric" value={f.hsn} onChange={set('hsn')} maxLength={8} /></Field>}
        <Field label={t('fa.reason')} name="reason" error={error}><input name="reason" value={f.reason} onChange={set('reason')} maxLength={300} required data-testid="fa-reason" /></Field>
      </div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="fa-dispose-go">{t('fa.sendDisposal')}</button><button type="button" className="btn" onClick={close} data-testid="fa-dispose-close">{tf('masters.notNow')}</button></div>
    </form>
  );
}
function TransferForm({ x, onDone, onClose, onReload }) {
  const t = useT('fa'); const tf = useT('fin'); const [to, setTo] = useState({ projectId: '', custodian: '', reason: '' }); const { error, setError, busy, run } = useGlRunner(); const { head, back } = useOpened();
  const set = (k) => (e) => setTo({ ...to, [k]: e.target.value }); const close = () => { onClose(); back(); };
  const labels = { toProjectId: t('fa.toProject'), toCustodian: t('fa.toCustodian'), reason: t('fa.reason') };
  const send = async (e) => {
    e.preventDefault();
    if (!check(setError, { toProjectId: to.projectId.trim() !== '' && !ID.test(to.projectId.trim()) && t('fx.v.id'), reason: to.reason.trim().length < 5 && t('fx.v.reason') }, summary(tf))) return;
    const r = await run(() => fa.transfer(x.id, { date: istToday(), toProjectId: to.projectId.trim() ? Number(to.projectId) : null, toCustodian: to.custodian.trim() || null, reason: to.reason.trim(), version: x.version }), t('fa.transferred')); if (r) onDone();
  };
  return (
    <form className="mdm-panel gl-ask" onSubmit={send} noValidate aria-labelledby="fa-transfer-h" data-testid="fa-transfer-form">
      <h2 id="fa-transfer-h" tabIndex={-1} ref={head}>{t('fa.transfer')}</h2>
      <FormErrors error={error} labels={labels} testid="fa-transfer-errors" action={error?.status === 409 ? <button type="button" className="btn" onClick={() => { setError(null); onReload(); }} data-testid="fa-reload">{t('fx.reload')}</button> : null} />
      <div className="form-grid">
        <Field label={t('fa.toProject')} name="toProjectId" error={error}><input name="toProjectId" inputMode="numeric" value={to.projectId} onChange={set('projectId')} data-testid="fa-to-project" /></Field>
        <Field label={t('fa.toCustodian')} name="toCustodian" error={error}><input name="toCustodian" value={to.custodian} onChange={set('custodian')} maxLength={100} data-testid="fa-to-custodian" /></Field>
        <Field label={t('fa.reason')} name="reason" error={error}><input name="reason" value={to.reason} onChange={set('reason')} maxLength={300} required data-testid="fa-transfer-reason" /></Field>
      </div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="fa-transfer-go">{t('fa.transfer')}</button><button type="button" className="btn" onClick={close} data-testid="fa-transfer-close">{tf('masters.notNow')}</button></div>
    </form>
  );
}
function Asset({ id }) {
  const t = useT('fa'); const q = useQuery({ queryKey: ['gl', 'fa-asset', id], queryFn: () => fa.asset(id), retry: false }); const { error, note, busy, run } = useGlRunner(); const [tab, setTab] = useState('schedule'); const [mode, setMode] = useState(null); const [sent, setSent] = useState(null); usePageTitle(t('fa.asset'));
  const dl = useDownload();
  const g = guardOf(q, t('fa.asset'), 'fin.asset.view', { ...missing(t), title: t('fx.missingAsset') }); if (g) return g; const x = q.data; const c = x.can; const sched = x.depreciation;
  const done = (msg) => () => { setMode(null); setSent(msg); q.refetch(); };
  return (
    <div data-testid="fa-asset" data-status={x.status} data-state={x.state}>
      <PageHeader id="faa-h" title={<>{x.docNo} <StatusBadge status={x.state === 'DISPOSED' ? 'CANCELLED' : JN_TONE[x.status] ?? 'DRAFT'} label={x.state === 'IN_USE' ? t('fa.s.IN_USE') : x.state === 'DISPOSED' ? t('fa.s.DISPOSED') : t(`fa.st.${x.status}`)} /></>} subtitle={`${x.description} · ${x.className}`} meta={<Link to="/finance/assets">{t('fa.register')}</Link>} />
      {!mode && <FormErrors error={error} testid="fa-errors" />}{(note ?? sent) && <p className="mdm-banner" role="status" data-testid="fa-note">{note ?? sent}</p>}
      <KpiRow label={t('fa.asset')}><KpiTile label={t('fa.nbv')} value={money(x.wdv)} amount={x.wdv} kind="money" valueTestid="fa-nbv" /><KpiTile label={t('fa.cost')} value={money(x.cost)} amount={x.cost} kind="money" /><KpiTile label={t('fa.accumulated')} value={money(x.accumulated)} amount={x.accumulated} kind="money" /></KpiRow>
      <div className="mdm-panel"><Rows rows={[[t('fa.capDate'), x.capDate], [t('fa.source'), x.sourceLabel], [t('fa.project'), x.project], [t('fa.custodian'), x.custodian], [t('fa.methodL'), `${x.method}${x.wdvRatePct ? ` ${x.wdvRatePct}%` : ''} · ${t('fa.life', { n: x.lifeMonths })} · ${t('fa.residualL')} ${money(x.residual)}`], [t('fa.taxBlock'), `${x.taxBlock} · ${x.taxRate}%`], [t('fa.qr'), x.qr], [t('fa.verified'), x.lastVerifiedOn]]} /></div>
      {(x.components?.length > 0 || x.parent) && <div className="mdm-panel" data-testid="fa-components"><h2>{x.parent ? t('fa.componentOf') : t('fa.components')}</h2>{x.parent ? <p><Link to={`/finance/assets?id=${x.parent.id}`}>{x.parent.docNo} · {x.parent.description}</Link></p> : <><ul className="lp-list gst-log">{x.components.map((k) => <li key={k.id}><Link to={`/finance/assets?id=${k.id}`}>{k.docNo}</Link><span>{k.description} · {k.capDate} · {money(k.cost)} → {money(k.wdv)}</span><StatusBadge status={JN_TONE[k.status] ?? 'CANCELLED'} label={t(`fa.st.${k.status}`)} /></li>)}</ul><Rows rows={[[t('fa.totalCost'), money(x.totalCost)], [t('fa.totalWdv'), money(x.totalWdv)]]} /></>}</div>}
      <Decide x={x} run={run} busy={busy} t={t} p="fa" testid="fa-decide" />
      {x.disposals.map((d) => <div key={d.id} className="mdm-panel" data-testid="fa-disposal" data-status={d.status}><h2 className="gst-card-head">{d.docNo} · {d.methodLabel} <StatusBadge status={JN_TONE[d.status] ?? 'CANCELLED'} label={t(`fa.st.${d.status}`)} /></h2><Rows rows={[[t('fa.date'), d.date], [t('fa.depToDate'), money(d.depToDate)], [t('fa.wdv'), money(d.wdv)], [t('fa.proceeds'), `${money(d.proceeds)}${d.gst ? ` + GST ${money(d.gst)}` : ''}`], [d.gainLoss >= 0 ? t('fa.gain') : t('fa.loss'), money(Math.abs(d.gainLoss))], [t('fa.reason'), d.reason], [t('fa.receivable'), d.arInvoiceRef]]} /><Decide x={d} run={run} busy={busy} t={t} p="fa" testid="fa-disposal-decide" /></div>)}
      {!mode && <div className="actions-row ff-actionbar">
        {c.submit && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => fa.assetAct(x.id, 'submit'), t('fa.sent'))} data-testid="fa-submit">{t('fa.submit')}</button>}
        {c.transfer && <button type="button" className="btn" onClick={() => { setSent(null); setMode('transfer'); }} data-testid="fa-transfer">{t('fa.transfer')}</button>}
        {c.addComponent && <button type="button" className="btn" onClick={() => navigateTo(`/finance/asset-accounting?step=capitalise&parent=${x.id}`)} data-testid="fa-add-component">{t('fa.addComponent')}</button>}
        {c.dispose && <button type="button" className="btn" onClick={() => { setSent(null); setMode('dispose'); }} data-testid="fa-dispose">{t('fa.dispose')}</button>}
        {c.print && <DownloadButton dl={dl} path={`/assets/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('fa.print')} testid="fa-print" />}
      </div>}
      <DownloadError dl={dl} testid="fa-file-error" />
      {mode === 'transfer' && <TransferForm x={x} onClose={() => setMode(null)} onDone={done(t('fa.transferred'))} onReload={() => q.refetch()} />}
      {mode === 'dispose' && <DisposeForm asset={x} onClose={() => setMode(null)} onDone={done(t('fa.disposalSent'))} />}
      <Tabs tabs={[['schedule', t('fa.schedule')], ['history', t('fa.history')]]} tab={tab} setTab={setTab} label={t('fa.asset')} prefix="fa-tab" />
      <div role="tabpanel" id="fa-tab-panel" aria-labelledby={`fa-tab-${tab}`}>
        {tab === 'schedule' && (sched.length === 0 ? <EmptyState compact title={t('fa.noDep')} message={t('fa.noDepBody')} /> : <ul className="lp-list gst-log" data-testid="fa-schedule" aria-label={t('fa.schedule')}>{sched.map((d) => <li key={`${d.period}${d.kind}`} className="gst-card-head"><span>{d.period} {d.kind === 'TO_DISPOSAL' ? `(${t('fa.toDisposal')})` : ''}</span><span className="num">{money(d.dep)} → {money(d.wdvAfter)}</span><StatusBadge status={d.posted ? 'APPROVED' : 'DRAFT'} label={d.posted ? t('fa.posted') : t('fa.projected')} /></li>)}</ul>)}
        {tab === 'history' && <ul className="lp-list gst-log" aria-label={t('fa.history')}>{[...x.transfers.map((tr) => ({ at: tr.date, what: `${t('fa.transfer')} ${tr.from ?? ''} → ${tr.to ?? ''} · ${tr.toCustodian ?? ''} · ${tr.reason}` })), ...x.history.approvals.map((h) => ({ at: String(h.at), what: `${h.event}${h.step_code ? ` (${h.step_code})` : ''} · ${h.actor}${h.comment ? ` · ${h.comment}` : ''}` })), ...x.history.audit.map((h) => ({ at: String(h.at), what: `${h.action} · ${h.actor}${h.reason ? ` · ${h.reason}` : ''}` }))].sort((a, b) => a.at.localeCompare(b.at)).map((h, i) => <li key={i}>{h.at.slice(0, 19).replace('T', ' ')} · {h.what}</li>)}</ul>}
      </div>
    </div>
  );
}

// ---- physical verification (phone) ----
function Verify() {
  const t = useT('fa'); const tf = useT('fin'); const session = useSession(); const sp = useSearch(); const list = useQuery({ queryKey: ['gl', 'fa-ver'], queryFn: fa.verifications, retry: false });
  const [id, setIdRaw] = useState(Number(sp.get('verification')) || null); const setId = (v) => { setIdRaw(v); keepInAddress({ verification: v ?? '' }); };
  const one = useQuery({ queryKey: ['gl', 'fa-ver', id], queryFn: () => fa.verification(id), enabled: Boolean(id), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [code, setCode] = useState(''); const [project, setProject] = useState(''); const [closing, setClosing] = useState(false);
  const g = guardOf(list, t('fa.verify'), 'fin.asset.view'); if (g) return g;
  if (id) {
    const g1 = guardOf(one, t('fa.verify'), 'fin.asset.view', { ...missing(t), title: t('fx.missingVerification'), action: <button type="button" className="btn" onClick={() => setId(null)}>{t('fa.allVerifications')}</button> }); if (g1) return g1; const v = one.data;
    const scan = (e) => { e.preventDefault(); if (!check(setError, { code: code.trim().length < 2 && t('fx.v.code') }, summary(tf))) return; run(() => fa.scan(v.id, { code: code.trim() }), t('fa.scanned')).then((r) => { if (r) { setCode(''); one.refetch(); } }); };
    return (
      <div data-testid="fa-verification" data-status={v.status}>{!closing && <FormErrors error={error} labels={{ code: t('fa.tag') }} testid="fa-verify-errors" />}{note && <p className="mdm-banner" role="status" data-testid="fa-note">{note}</p>}
        <KpiRow label={t('fa.verify')}><KpiTile label={t('fa.expected')} value={String(v.expected)} /><KpiTile label={t('fa.found')} value={String(v.found)} valueTestid="fa-found" /></KpiRow>
        {v.can.scan && !closing && <form className="mdm-panel" onSubmit={scan} noValidate><Field label={t('fa.tag')} name="code" error={error}><input name="code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={60} autoCapitalize="characters" data-testid="fa-scan" /></Field><div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="fa-scan-go">{t('fa.record')}</button><button type="button" className="btn" disabled={busy} onClick={() => { setError(null); setClosing(true); }} data-testid="fa-verify-close">{t('fa.close')}</button></div></form>}
        {closing && <AskPanel title={`${t('fa.close')} · ${v.docNo ?? ''}`} question={t('fx.closeQ', { found: v.found, expected: v.expected })} confirm={t('fa.close')} busy={busy} serverError={error} onClose={() => setClosing(false)} onConfirm={() => run(() => fa.closeVerification(v.id), t('fa.closed')).then((r) => { if (r) { setClosing(false); one.refetch(); } })} testid="fa-ask" />}
        <ul className="lp-list" aria-label={t('fa.verify')}>{v.lines.map((l) => <li key={l.assetId} className="mdm-panel gst-card"><div className="gst-card-head"><strong>{l.docNo}</strong><StatusBadge status={l.status === 'FOUND' ? 'APPROVED' : l.status === 'MISSING' ? 'REJECTED' : l.status === 'FOUND_ELSEWHERE' ? 'RETURNED' : 'DRAFT'} label={t(`fa.v.${l.status}`)} /></div><span className="muted small">{l.description}{l.custodian ? ` · ${l.custodian}` : ''}</span></li>)}</ul>
        <button type="button" className="btn" onClick={() => setId(null)} data-testid="fa-verify-all">{t('fa.allVerifications')}</button>
      </div>);
  }
  const start = async (e) => { e.preventDefault(); if (!check(setError, { project: project.trim() !== '' && !ID.test(project.trim()) && t('fx.v.id') }, summary(tf))) return; const r = await run(() => fa.createVerification({ projectId: project.trim() ? Number(project) : null, date: istToday() }), t('fa.started')); if (r) setId(r.id); };
  return (
    <div data-testid="fa-verifications">
      {can(session.data, 'fin.asset.verify') && <form className="mdm-panel" onSubmit={start} noValidate><p className="muted small">{t('fa.verifyIntro')}</p><FormErrors error={error} labels={{ project: t('fa.projectId') }} testid="fa-verify-errors" /><Field label={t('fa.projectId')} name="project" error={error} hint={t('fx.u.allProjects')}><input name="project" inputMode="numeric" value={project} onChange={(e) => setProject(e.target.value)} /></Field><div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="fa-verify-start">{t('fa.startVerify')}</button></div></form>}
      {list.data.length === 0 ? <EmptyState compact title={t('fa.noVerifications')} message={t('fa.noVerificationsBody')} /> : <ul className="lp-list" aria-label={t('fa.verify')}>{list.data.map((v) => <li key={v.id} className="pm-row"><button type="button" className="btn" onClick={() => setId(v.id)}>{v.docNo} · {v.date}</button><span className="muted small pm-row-main">{v.found}/{v.expected} · {t(`fa.vs.${v.status}`)}</span></li>)}</ul>}
    </div>
  );
}

export function AssetRegisterPage() {
  const t = useT('fa'); usePageTitle(t('fa.register')); const sp = useSearch(); const session = useSession();
  // the tab is kept in the address (the register is left out); the list's state belongs to it
  const [tab, setTabRaw] = useState(sp.get('tab') === 'verify' ? 'verify' : 'list'); const setTab = (k) => { if (k !== tab) clearListAddress(); setTabRaw(k); keepInAddress({ tab: k === 'list' ? '' : k, verification: '' }); };
  const disp = Number(sp.get('disposal')) || null; const dq = useQuery({ queryKey: ['gl', 'fa-disp', disp], queryFn: () => fa.disposal(disp), enabled: Boolean(disp), retry: false });
  // the accounting page is offered to who may use one of its steps
  const accounting = ['fin.asset.create', 'fin.depreciation.view'].some((p) => can(session.data, p));
  if (Number(sp.get('id'))) return <section aria-labelledby="faa-h" className="fin-masters fin-view"><Asset id={Number(sp.get('id'))} /></section>;
  if (disp) return <section aria-labelledby="faa-h" className="fin-masters fin-view">{dq.data ? <Asset id={dq.data.assetId} /> : guardOf(dq, t('fa.asset'), 'fin.disposal.view', { ...missing(t), title: t('fx.missingDisposal') })}</section>;
  return (
    <section aria-labelledby="fa-h" data-testid="fa-register" className="fin-masters fin-view">
      <PageHeader id="fa-h" title={t('fa.register')} subtitle={t('fa.intro')} meta={accounting ? <Link to="/finance/asset-accounting">{t('fa.accounting')}</Link> : null} />
      <Tabs tabs={[['list', t('fa.tabList')], ['verify', t('fa.verify')]]} tab={tab} setTab={setTab} label={t('fa.register')} prefix="fa-reg" />
      <div role="tabpanel" id="fa-reg-panel" aria-labelledby={`fa-reg-${tab}`}>
        {tab === 'list' ? <ListReport listCode="fin.fa_assets" endpoint="/fin/assets" exportEndpoint="/ui/lists/fin.fa_assets/export" csvExportEndpoint="/fin/assets/export" exportPermission="fin.asset.export" address clampPage title={t('fa.register')} session={session.data} rowHref={(r) => `/finance/assets?id=${r.id}`} onOpen={(r) => navigateTo(`/finance/assets?id=${r.id}`)} cardFields={['docNo', 'description', 'project', 'wdv', 'state', 'status']} statusKey="status" dateKey="capDate"
          newAction={{ label: t('fa.new'), permission: 'fin.asset.create', onClick: () => navigateTo('/finance/asset-accounting?step=capitalise') }} empty={{ title: t('fa.emptyTitle'), text: t('fa.emptyBody') }} /> : <Verify />}
      </div>
    </section>
  );
}

// ---- capitalise, depreciate, the schedules ----
function Capitalise() {
  const parent = Number(useSearch().get('parent')) || null; const t = useT('fa'); const tf = useT('fin'); const q = useQuery({ queryKey: ['gl', 'fa-sources'], queryFn: fa.sources, retry: false }); const { error, setError, note, busy, run } = useGlRunner();
  const cwipRun = useGlRunner(); const [src, setSrc] = useState(''); const [f, setF] = useState({ classCode: '', description: '', capDate: '', projectId: '', custodian: '', cost: '' }); const [pick, setPick] = useState([]); const [title, setTitle] = useState('');
  const g = guardOf(q, t('fa.capitalise'), 'fin.asset.create'); if (g) return g; const x = q.data; const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const [kind, idStr] = src.split(':'); const cls = x.classes.find((c) => c.code === f.classCode);
  const labels = { src: t('fa.source'), classCode: t('fa.class'), description: t('fa.description'), capDate: t('fa.capDate'), cost: t('fa.cost'), projectId: t('fa.projectId'), custodian: t('fa.custodian') };
  // the server's messages of the source come back as billId, cwipId, ...: they are shown at the source
  const shown = error?.fields ? { ...error, fields: Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [['billId', 'cwipId', 'equipmentId', 'smallAssetId', 'source'].includes(k) ? 'src' : k, v])) } : error;
  const submit = async (e) => {
    e.preventDefault();
    if (!check(setError, { src: !src && t('fx.v.source'), classCode: !f.classCode && t('fx.v.class'), description: f.description.trim() !== '' && f.description.trim().length < 3 && t('fx.v.description'), capDate: f.capDate !== '' && !(ISO.test(f.capDate) && f.capDate <= istToday()) && t('fx.v.date'), cost: kind === 'OPENING' ? !RUPEES.test(f.cost.trim()) && t('fx.v.amount') : f.cost.trim() !== '' && !RUPEES.test(f.cost.trim()) && t('fx.v.amount'), projectId: f.projectId.trim() !== '' && !ID.test(f.projectId.trim()) && t('fx.v.id') }, summary(tf))) return;
    const body = { source: kind, ...(parent ? { parentAssetId: parent } : {}), classCode: f.classCode, description: f.description.trim() || undefined, capDate: f.capDate || undefined, projectId: f.projectId.trim() ? Number(f.projectId) : null, custodian: f.custodian.trim() || null, cost: f.cost.trim() || undefined, ...(kind === 'AP_BILL' ? { billId: Number(idStr) } : kind === 'CWIP' ? { cwipId: Number(idStr) } : kind === 'EQUIPMENT' ? { equipmentId: Number(idStr) } : kind === 'SMALL_ASSET' ? { smallAssetId: Number(idStr) } : {}) };
    const r = await run(async () => { const a = await fa.createAsset(body); await fa.assetAct(a.id, 'submit'); return a; }, t('fa.sent')); if (r) navigateTo(`/finance/assets?id=${r.id}`);
  };
  const makeCwip = () => { if (!check(cwipRun.setError, { bills: pick.length === 0 && t('fx.v.bills'), title: title.trim().length < 3 && t('fx.v.description') }, summary(tf))) return; cwipRun.run(() => fa.createCwip({ title: title.trim(), billIds: pick }), t('fa.cwipMade')).then((r) => { if (r) { setPick([]); setTitle(''); q.refetch(); } }); };
  return (
    <div data-testid="fa-capitalise">{note && <p className="mdm-banner" role="status" data-testid="fa-note">{note}</p>}{parent && <p className="mdm-banner" role="status" data-testid="fa-cap-parent">{t('fa.addingTo', { id: parent })}</p>}
      {x.cwipBills.length > 0 && <div className="mdm-panel" data-testid="fa-cwip"><h2>{t('fa.cwipNew')}</h2><p className="muted small">{t('fa.cwipIntro')}</p>{cwipRun.note && <p className="mdm-banner" role="status">{cwipRun.note}</p>}
        <FormErrors error={cwipRun.error} labels={{ bills: t('fx.bills'), title: t('fa.cwipTitle') }} testid="fa-cwip-errors" />
        <fieldset id="bills" tabIndex={-1}><legend>{t('fx.bills')}</legend><ul className="lp-list">{x.cwipBills.map((b) => <li key={b.id}><label className="check"><input type="checkbox" checked={pick.includes(b.id)} onChange={(e) => setPick(e.target.checked ? [...pick, b.id] : pick.filter((v) => v !== b.id))} />{b.docNo} · {b.payee} · {b.date} · {money(b.amount)}</label></li>)}</ul></fieldset>
        <Field label={t('fa.cwipTitle')} name="title" error={cwipRun.error}><input name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} /></Field>
        <div className="actions-row"><button type="button" className="btn" disabled={cwipRun.busy} aria-busy={cwipRun.busy || undefined} onClick={makeCwip} data-testid="fa-cwip-go">{t('fa.cwipMake')}</button></div></div>}
      <form className="mdm-panel" onSubmit={submit} noValidate aria-labelledby="fa-cap-h"><h2 id="fa-cap-h"><span className="pill">1</span> {t('fa.from')}</h2>
        <FormErrors error={shown} labels={labels} testid="fa-cap-errors" />
        <Field label={t('fa.source')} name="src" error={shown}><select name="src" value={src} onChange={(e) => { setSrc(e.target.value); setError(null); }} data-testid="fa-src"><option value="">—</option>
          {x.bills.length > 0 && <optgroup label={t('fa.src.AP_BILL')}>{x.bills.map((b) => <option key={`b${b.id}`} value={`AP_BILL:${b.id}`}>{b.docNo} · {b.payee} · {money(b.left)}</option>)}</optgroup>}
          {x.cwip.length > 0 && <optgroup label={t('fa.src.CWIP')}>{x.cwip.map((w) => <option key={`w${w.id}`} value={`CWIP:${w.id}`}>{w.docNo} · {w.title} · {money(w.left)}</option>)}</optgroup>}
          {x.equipment.length > 0 && <optgroup label={t('fa.src.EQUIPMENT')}>{x.equipment.map((e) => <option key={`e${e.id}`} value={`EQUIPMENT:${e.id}`}>{e.label} · {money(e.value)}</option>)}</optgroup>}
          {x.smallAssets.length > 0 && <optgroup label={t('fa.src.SMALL_ASSET')}>{x.smallAssets.map((s) => <option key={`s${s.id}`} value={`SMALL_ASSET:${s.id}`}>{s.label} · {money(s.value)}</option>)}</optgroup>}
          <option value="OPENING:0">{t('fa.src.OPENING')}</option></select></Field>
        {src && <><h2><span className="pill">2</span> {t('fa.details')}</h2><div className="form-grid">
          <Field label={t('fa.class')} name="classCode" error={shown}><select name="classCode" value={f.classCode} onChange={set('classCode')} required data-testid="fa-class"><option value="">—</option>{x.classes.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>
          <Field label={t('fa.description')} name="description" error={shown}><input name="description" value={f.description} onChange={set('description')} maxLength={300} /></Field>
          <Field label={t('fa.capDate')} name="capDate" error={shown}><input name="capDate" type="date" value={f.capDate} onChange={set('capDate')} max={istToday()} /></Field>
          <Field label={t('fa.cost')} name="cost" error={shown} hint={kind === 'OPENING' ? t('fx.u.rupees') : t('fx.u.costFromSource')}><input name="cost" inputMode="decimal" value={f.cost} onChange={set('cost')} data-testid="fa-cost" /></Field>
          <Field label={t('fa.projectId')} name="projectId" error={shown}><input name="projectId" inputMode="numeric" value={f.projectId} onChange={set('projectId')} /></Field>
          <Field label={t('fa.custodian')} name="custodian" error={shown}><input name="custodian" value={f.custodian} onChange={set('custodian')} maxLength={100} /></Field>
        </div>{cls && <p className="muted small" data-testid="fa-class-note">{t('fa.classNote', { method: cls.method, life: cls.lifeMonths, residual: cls.residualPct, block: cls.taxBlock, rate: cls.taxRate })}</p>}</>}
        <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="fa-cap-go">{t('fa.capitaliseSend')}</button></div>
      </form>
    </div>
  );
}
function Depreciation() {
  const t = useT('fa'); const session = useSession(); const sp = useSearch(); const m = useKept(sp, 'period', lastMonth, monthOk); const period = m.value;
  const q = useQuery({ queryKey: ['gl', 'fa-dep', period], queryFn: () => fa.depreciation({ period }), retry: false }); const { error, note, busy, run } = useGlRunner(); const [asking, setAsking] = useState(false);
  const runButton = useRef(null);
  const g = guardOf(q, t('fa.depreciation'), 'fin.depreciation.view'); const x = q.data;
  return (
    <div data-testid="fa-dep"><div className="form-grid"><Field label={t('fa.period')} name="period" error={m.valid ? null : { fields: { period: t('fx.v.month') } }}><input name="period" type="month" value={m.typed} max={istToday().slice(0, 7)} onChange={(e) => m.setTyped(e.target.value)} data-testid="fa-period" /></Field></div>
      {!asking && <FormErrors error={error} testid="fa-dep-errors" />}{note && <p className="mdm-banner" role="status" data-testid="fa-note">{note}</p>}
      {g ?? <>
        <p className="muted small" data-testid="fa-dep-scope">{t('fx.depScope', { period })}</p>
        <KpiRow label={t('fa.depreciation')}><KpiTile label={t('fa.depTotal')} value={money(x.total)} amount={x.total} kind="money" valueTestid="fa-dep-total" /><KpiTile label={t('fa.assets')} value={String(x.lines.length)} /><KpiTile label={t('fa.lastRun')} value={x.lastRun ?? '—'} /></KpiRow>
        {x.done ? <p className="mdm-banner" data-testid="fa-dep-done">{t('fa.runDone', { doc: x.done.docNo, by: x.done.by })}</p> : <p className="muted small">{t('fa.preview')}</p>}
        {x.byClass.length > 0 && <div className="mdm-panel"><Chart type="bar" data={{ categories: x.byClass.map((c) => c.classCode), series: [{ name: t('fa.depTotal'), values: x.byClass.map((c) => Math.round(c.dep)) }], unit: '₹' }} title={t('fa.byClass')} exportName={`depreciation-${period}`} tableSwitch /></div>}
        {x.lines.length === 0 ? <EmptyState compact title={t('fa.nothingToDep')} message={t('fa.nothingToDepBody')} /> : <ul className="lp-list" aria-label={t('fa.depreciation')}>{x.lines.map((l) => <li key={l.assetId} className="mdm-panel gst-card"><div className="gst-card-head"><span><strong>{l.docNo}</strong> · {l.description} <span className="muted small">{l.from} – {l.to}</span></span><span className="num">{money(l.dep)} → {money(l.wdvAfter)}</span></div></li>)}</ul>}
        {asking && <AskPanel returnFocus={runButton} title={t('fa.run', { period })} question={t('fx.runQ', { n: x.lines.length, total: money(x.total), period })} confirm={t('fa.run', { period })} busy={busy} serverError={error} onClose={() => setAsking(false)} onConfirm={() => run(() => fa.runDepreciation({ period }), t('fa.ran')).then((r) => { if (r) setAsking(false); })} testid="fa-ask" />}
        <div className="ff-actionbar gst-totals" role="group" aria-label={t('fx.totals', { period })}><span>{t('fa.depTotal')} <strong>{money(x.total)}</strong></span>{x.canRun && can(session.data, 'fin.depreciation.run') && x.lines.length > 0 && !asking && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setAsking(true)} ref={runButton} data-testid="fa-dep-run">{t('fa.run', { period })}</button>}</div>
      </>}
    </div>
  );
}
function FyField({ m, t, testid }) {
  return <div className="form-grid"><Field label={t('fa.fy')} name="fy" error={m.valid ? null : { fields: { fy: t('fx.v.fy') } }}><input name="fy" value={m.typed} onChange={(e) => m.setTyped(e.target.value.trim())} maxLength={7} data-testid={testid} /></Field></div>;
}
function ScheduleIII() {
  const t = useT('fa'); const sp = useSearch(); const m = useKept(sp, 'fy', fyNow, fyOk); const fy = m.value; const q = useQuery({ queryKey: ['gl', 'fa-sch', fy], queryFn: () => fa.schedule({ fy }), retry: false });
  const g = guardOf(q, t('fa.sch3'), 'fin.depreciation.view'); const x = q.data;
  return (<div data-testid="fa-sch3"><FyField m={m} t={t} testid="fa-fy" />{g ?? <><p className="muted small" data-testid="fa-fy-scope">{t('fx.fyScope', { fy })}</p>{x.rows.length === 0 ? <EmptyState compact title={t('fa.noAssets')} message={t('fa.noAssetsBody')} /> : <>
    <ul className="lp-list" aria-label={t('fa.sch3')}>{x.rows.map((r) => <li key={r.classCode} className="mdm-panel gst-card"><strong>{r.className}</strong><Rows rows={[[t('fa.grossOpen'), money(r.grossOpen)], [t('fa.additions'), money(r.additions)], [t('fa.deletions'), money(r.deletions)], [t('fa.grossClose'), money(r.grossClose)], [t('fa.depYear'), money(r.depYear)], [t('fa.depClose'), money(r.depClose)], [t('fa.netClose'), money(r.netClose)]]} /></li>)}</ul>
    <div className="ff-actionbar gst-totals" role="group" aria-label={t('fx.fyTotals', { fy })}><span>{t('fa.grossClose')} <strong>{money(x.totals.grossClose)}</strong></span><span>{t('fa.netClose')} <strong>{money(x.totals.netClose)}</strong></span></div></>}</>}</div>);
}
function TaxBlocks() {
  const t = useT('fa'); const sp = useSearch(); const m = useKept(sp, 'fy', fyNow, fyOk); const fy = m.value; const q = useQuery({ queryKey: ['gl', 'fa-tax', fy], queryFn: () => fa.taxBlocks({ fy }), retry: false });
  const g = guardOf(q, t('fa.taxDep'), 'fin.depreciation.view'); const x = q.data;
  return (<div data-testid="fa-tax"><FyField m={m} t={t} testid="fa-fy" />{g ?? <><p className="muted small" data-testid="fa-fy-scope">{t('fx.fyScope', { fy })}</p>{x.blocks.length === 0 ? <EmptyState compact title={t('fa.noAssets')} message={t('fa.noAssetsBody')} /> : <>
    <ul className="lp-list" aria-label={t('fa.taxDep')}>{x.blocks.map((b) => <li key={b.block} className="mdm-panel gst-card"><strong>{b.block} · {b.ratePct}%</strong><Rows rows={[[t('fa.opening'), money(b.opening)], [t('fa.addFull'), money(b.additionsFull)], [t('fa.addHalf'), money(b.additionsHalf)], [t('fa.deletions'), money(b.deletions)], [t('fa.taxDepL'), money(b.depreciation)], [t('fa.closing'), money(b.closing)], [t('fa.stcg'), b.stcg ? money(b.stcg) : null]]} /></li>)}</ul>
    <p className="muted small">{x.note}</p><div className="ff-actionbar gst-totals" role="group" aria-label={t('fx.fyTotals', { fy })}><span>{t('fa.taxDepL')} <strong>{money(x.totals.depreciation)}</strong></span></div></>}</>}<TaxOpenings fy={fy} /></div>);
}
/** D-740: the opening WDV of a block for the first tax year the register computes (assets taken over at go-live). */
function TaxOpenings({ fy }) {
  const t = useT('fa'); const tf = useT('fin'); const session = useSession(); const q = useQuery({ queryKey: ['gl', 'fa-tax-open'], queryFn: () => fa.taxOpenings(), retry: false }); const { error, setError, note, busy, run } = useGlRunner();
  const [f, setF] = useState({ block: '', fy, openingWdv: '' }); const [removing, setRemoving] = useState(null); const edit = can(session.data, 'fin.depreciation.run'); const rows = q.data ?? [];
  if (!q.data && !edit) return null;
  const labels = { block: t('fa.block'), fy: t('fa.fy'), openingWdv: t('fa.openingWdv') };
  const save = (e) => { e.preventDefault(); if (!check(setError, { block: f.block.trim().length < 2 && t('fx.v.block'), fy: !/^(\d{4})-(\d{2})$/.test(f.fy) && t('fx.v.fy'), openingWdv: !RUPEES.test(String(f.openingWdv).trim()) && t('fx.v.amount') }, summary(tf))) return; run(() => fa.setTaxOpening({ block: f.block.trim(), fy: f.fy, openingWdv: Number(f.openingWdv) }), t('fa.savedOpening')).then((r) => { if (r) { setF({ block: '', fy, openingWdv: '' }); q.refetch(); } }); };
  return (<div className="mdm-panel" data-testid="fa-tax-open"><h3>{t('fa.taxOpening')}</h3><p className="muted small">{t('fa.taxOpeningIntro')}</p>{!removing && <FormErrors error={error} labels={labels} testid="fa-open-errors" />}{note && <p className="mdm-banner" role="status">{note}</p>}
    {rows.length > 0 && <ul className="lp-list gst-log" aria-label={t('fa.taxOpening')}>{rows.map((o) => <li key={o.id}><strong>{o.block}</strong><span className="pm-row-main">{o.fy} · {money(o.openingWdv)}</span>{edit && removing !== o.id && <button type="button" className="btn" disabled={busy} aria-label={`${t('fa.removeOpening')}: ${o.block} ${o.fy}`} onClick={() => { setError(null); setRemoving(o.id); }} data-testid={`fa-open-remove-${o.id}`}>{t('fa.removeOpening')}</button>}
      {removing === o.id && <AskPanel title={`${t('fa.removeOpening')} · ${o.block} ${o.fy}`} question={t('fx.removeOpeningQ')} confirm={t('fa.removeOpening')} busy={busy} serverError={error} onClose={() => setRemoving(null)} onConfirm={() => run(() => fa.removeTaxOpening(o.id), t('fa.removedOpening')).then((r) => { if (r) { setRemoving(null); q.refetch(); } })} testid="fa-ask" />}</li>)}</ul>}
    {edit && <form onSubmit={save} noValidate><div className="form-grid"><Field label={t('fa.block')} name="block" error={error}><input name="block" value={f.block} onChange={(e) => setF({ ...f, block: e.target.value.toUpperCase() })} maxLength={40} data-testid="fa-open-block" /></Field><Field label={t('fa.fy')} name="fy" error={error}><input name="fy" value={f.fy} onChange={(e) => setF({ ...f, fy: e.target.value.trim() })} maxLength={7} /></Field><Field label={t('fa.openingWdv')} name="openingWdv" error={error} hint={t('fx.u.rupees')}><input name="openingWdv" inputMode="decimal" value={f.openingWdv} onChange={(e) => setF({ ...f, openingWdv: e.target.value })} data-testid="fa-open-wdv" /></Field></div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="fa-open-save">{t('fa.saveOpening')}</button></div></form>}</div>);
}
export function AssetAccountingPage() {
  const t = useT('fa'); usePageTitle(t('fa.accounting')); const sp = useSearch(); const session = useSession();
  // each step is offered only with its grant (capitalising needs fin.asset.create, the others fin.depreciation.view); the step is kept in the address
  const steps = [['capitalise', `1 · ${t('fa.capitalise')}`, 'fin.asset.create'], ['depreciation', `2 · ${t('fa.depreciation')}`, 'fin.depreciation.view'], ['sch3', `3 · ${t('fa.sch3')}`, 'fin.depreciation.view'], ['tax', `4 · ${t('fa.taxDep')}`, 'fin.depreciation.view']].filter(([, , p]) => can(session.data, p));
  const [want, setWant] = useState(sp.get('step') ?? ''); const step = steps.some(([k]) => k === want) ? want : (steps[0]?.[0] ?? '');
  const setStep = (k) => { setWant(k); keepInAddress({ step: k, period: '', fy: '', parent: k === 'capitalise' ? sp.get('parent') ?? '' : '' }); };
  return (
    <section aria-labelledby="fac-h" data-testid="fa-accounting" className="fin-masters fin-view">
      <PageHeader id="fac-h" title={t('fa.accounting')} subtitle={t('fa.accountingIntro')} meta={<Link to="/finance/assets">{t('fa.register')}</Link>} />
      {session.isPending ? <Skeleton label={t('fa.accounting')} rows={4} /> : steps.length === 0 ? <NoPermission what={t('fa.accounting')} permission="fin.depreciation.view" /> : <>
        <Tabs tabs={steps} tab={step} setTab={setStep} label={t('fa.accounting')} prefix="fa-step" />
        <div role="tabpanel" id="fa-step-panel" aria-labelledby={`fa-step-${step}`}>{step === 'capitalise' && <Capitalise />}{step === 'depreciation' && <Depreciation />}{step === 'sch3' && <ScheduleIII key="sch3" />}{step === 'tax' && <TaxBlocks key="tax" />}</div>
      </>}
    </section>
  );
}
