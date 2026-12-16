import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { JN_TONE, gl, ic, money } from './api.js';
import { AskPanel, DownloadButton, DownloadError, GlError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';
import { Decide as DecideOn, ID, RUPEES, Rows as Figures, Tabs, can, dateOk, guardOf as guardPage, fyStartOf, istToday, lastMonth, monthOk, summary, useKept, useOpened } from './pageParts.jsx';

// Part 23.15: inter-company transactions (a list report of what the company sent and received; one transaction with its mirror, the approval, the counterpart's
// acceptance or dispute, the reversal; the relationships), the inter-company reconciliation, the consolidated statements and the JV partner statement.
// P680: the transactions page and a transaction carry fin-masters (44 px targets); the tab and the direction are kept in the address and the list keeps its
// rows while another direction loads; a missing transaction says so with the way back. A new transaction, the acceptance and a relationship check
// themselves as the server does (the company of the group, a date, an amount above nil in rupees, the account, the description; the company's number and a
// holding from 0 to 100 %) with a summary that takes the focus and keeps what was typed; the new transaction's form takes the focus and Not now gives it
// back. Deleting a draft is confirmed, and dropping, reversing and disputing ask their reason on the page (they were browser prompts). New, Add a
// relationship, Export and Print are offered only to who may use them, say they are working, and a file that cannot be made is said on the page.
const TYPES = ['CHARGE', 'TRANSFER', 'LOAN', 'SETTLEMENT'];
const SIDES = ['all', 'out', 'in'];
const REL_TYPES = ['SUBSIDIARY', 'ASSOCIATE', 'JOINT_VENTURE', 'FELLOW'];
const when = (at) => String(at).slice(0, 16).replace('T', ' ');

/** The counterpart's acceptance: the account of its side (and a cost centre), said at the field; a dispute asks its reason on the page. */
function Accept({ x, t, onNote }) {
  const tf = useT('fin'); const oq = useQuery({ queryKey: ['gl', 'jn-options'], queryFn: gl.options, retry: false }); const { error, setError, busy, run } = useGlRunner();
  const [accountId, setAccountId] = useState(''); const [cc, setCc] = useState(''); const [asking, setAsking] = useState(false);
  const go = async (e) => {
    e.preventDefault();
    if (!check(setError, { accountId: !accountId && t('ix.v.account') }, summary(tf))) return;
    const r = await run(() => ic.act(x.id, 'accept', { accountId: Number(accountId), ...(cc ? { dimensions: { costCentreId: Number(cc) } } : {}) })); if (r) onNote(t('ic.accepted'));
  };
  const dispute = async ({ reason }) => { const r = await run(() => ic.act(x.id, 'dispute', { reason })); if (r) { setAsking(false); onNote(t('ic.disputed')); } };
  const centres = oq.data?.costCentres ?? [];
  return (<>
    <form className="mdm-panel" onSubmit={go} noValidate aria-labelledby="ic-accept-h" data-testid="ic-accept"><h2 id="ic-accept-h">{t('ic.acceptTitle')}</h2><p className="muted small">{t('ic.acceptBody')}</p>
      <FormErrors error={asking ? null : error} labels={{ accountId: t('ic.yourAccount'), dimensions: t('ic.costCentre') }} testid="ic-accept-errors" />
      <div className="form-grid">
        <Field label={t('ic.yourAccount')} name="accountId" error={error}><select name="accountId" value={accountId} onChange={(e) => setAccountId(e.target.value)} disabled={oq.isPending} aria-busy={oq.isPending || undefined} data-testid="ic-accept-account"><option value="">{t('ic.choose')}</option>{(oq.data?.accounts ?? []).filter((a) => !a.control).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></Field>
        {centres.length > 0 && <Field label={t('ic.costCentre')} name="costCentreId" error={error} hint={t('ix.u.optional')}><select name="costCentreId" value={cc} onChange={(e) => setCc(e.target.value)} data-testid="ic-accept-cc"><option value="">—</option>{centres.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></Field>}
      </div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="ic-accept-save">{t('ic.accept')}</button>
        <button type="button" className="btn" disabled={busy || asking} aria-expanded={asking} onClick={() => setAsking(true)} data-testid="ic-dispute">{t('ic.dispute')}</button></div>
    </form>
    {asking && <AskPanel title={t('ix.disputeTitle', { doc: x.docNo })} question={t('ic.whyDispute')} needReason confirm={t('ic.dispute')} busy={busy} serverError={error} onConfirm={dispute} onClose={() => setAsking(false)} testid="ic-dispute-ask" />}
  </>);
}

function Txn({ id }) {
  const t = useT('ic'); const session = useSession(); const q = useQuery({ queryKey: ['gl', 'ic', id], queryFn: () => ic.get(id), retry: false }); const { error, note, setNote, busy, run } = useGlRunner(); const dl = useDownload(); const [asking, setAsking] = useState(null); usePageTitle(t('ic.title'));
  const g = guardPage(q, t('ic.title'), 'fin.transaction.view', { testid: 'ic-missing', title: t('ix.missing'), body: t('ix.missingBody'), to: '/finance/inter-company', back: t('ic.back') });
  if (g) return <section aria-label={t('ic.title')} className="fin-masters fin-view">{g}</section>;
  const x = q.data; const c = x.can;
  // the questions of the actions: deleting a draft is confirmed; dropping and reversing say why
  const ASK = {
    delete: { title: t('ix.deleteTitle', { doc: x.docNo }), question: t('ix.deleteQ'), reason: false, confirm: t('ic.delete'), go: () => run(() => ic.remove(x.id), t('ic.deleted')).then((r) => { if (r) navigateTo('/finance/inter-company'); return r; }) },
    drop: { title: t('ix.dropTitle', { doc: x.docNo }), question: t('ix.dropQ'), reason: true, confirm: t('ic.drop'), go: ({ reason }) => run(() => ic.act(x.id, 'drop', { reason }), t('ic.dropped')) },
    reverse: { title: t('ix.reverseTitle', { doc: x.docNo }), question: t('ix.reverseQ'), reason: true, confirm: t('ic.reverse'), go: ({ reason }) => run(() => ic.act(x.id, 'reverse', { reason }), t('ic.reversed')) },
  };
  const ask = asking ? ASK[asking] : null;
  const opener = (k, label, testid) => <button type="button" className="btn" disabled={busy || Boolean(asking)} aria-expanded={asking === k} onClick={() => setAsking(k)} data-testid={testid}>{label}</button>;
  return (<section aria-labelledby="ict-h" data-testid="ic-txn" data-state={x.state} data-status={x.status} className="fin-masters fin-view">
    <PageHeader id="ict-h" title={`${x.docNo} · ${t(`ic.type.${x.type}`)}`} subtitle={`${x.from} → ${x.to} · ${x.date}`} meta={<StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`ic.state.${x.state}`)} />} />
    <p><Link to="/finance/inter-company">{t('ic.back')}</Link></p><GlError error={asking ? null : error} />{note && <p className="mdm-banner" role="status">{note}</p>}
    <KpiRow label={t('ic.title')}><KpiTile label={t('ic.amount')} value={money(x.amount)} amount={x.amount} kind="money" valueTestid="ic-amount" /><KpiTile label={t('ic.status')} value={t(`ic.st.${x.status}`)} /></KpiRow>
    <div className="mdm-panel"><Figures rows={[[t('ic.description'), x.description], [t('ic.reference'), x.reference], [t('ic.disputeReason'), x.disputeReason], [t('ic.acceptedBy'), x.acceptedBy ? `${x.acceptedBy} · ${when(x.acceptedAt)}` : null]]} /></div>
    {x.mirror && <div className="mdm-panel" data-testid="ic-mirror"><h2>{t('ic.mirror')}</h2>{[['from', x.from], ['to', x.to]].map(([k, who]) => <div key={k} className="ic-side"><strong>{who}</strong><p className="small">{t('ic.icAccount')} {x.mirror[k].ic} · {t('ic.otherAccount')} {x.mirror[k].account ?? t('ic.onAcceptance')}{x.mirror[k].journal ? ` · ${x.mirror[k].journal.voucher_no ?? x.mirror[k].journal.doc_no}` : ''}</p></div>)}</div>}
    {c.accept && <Accept x={x} t={t} onNote={setNote} />}
    <DecideOn x={x} run={run} busy={busy} t={t} p="ic" testid="ic-decide" />
    {ask && <AskPanel title={ask.title} question={ask.question} needReason={ask.reason} confirm={ask.confirm} busy={busy} serverError={error} onConfirm={(v) => ask.go(v).then((r) => r && setAsking(null))} onClose={() => setAsking(null)} testid="ic-ask" />}
    <div className="actions-row ff-actionbar fin-unpin-phone">
      {c.submit && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => ic.act(x.id, 'submit'), t('ic.sent'))} data-testid="ic-submit">{t('ic.submit')}</button>}
      {c.delete && opener('delete', t('ic.delete'), 'ic-delete')}
      {c.drop && opener('drop', t('ic.drop'), 'ic-drop')}
      {c.reverse && opener('reverse', t('ic.reverse'), 'ic-reverse')}
      {can(session.data, 'fin.transaction.print') && <DownloadButton dl={dl} path={`/ic-transactions/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('ic.print')} testid="ic-print" />}
    </div>
    <DownloadError dl={dl} testid="ic-file-error" />
    {x.history?.approvals?.length > 0 && <div className="mdm-panel"><h2>{t('ic.history')}</h2><ul className="lp-list gst-log">{x.history.approvals.map((h, i) => <li key={i}>{when(h.at)} · {h.event}{h.step_code ? ` (${h.step_code})` : ''} · {h.actor}</li>)}</ul></div>}
  </section>);
}

/** A new transaction: the company of the group (the only one when there is one), the type, the date (today), the amount in rupees, the account and what it is. */
function NewTxn({ t, rels, onClose, onSaved }) {
  const tf = useT('fin'); const oq = useQuery({ queryKey: ['gl', 'jn-options'], queryFn: gl.options, retry: false }); const { error, setError, busy, run } = useGlRunner(); const { head, back } = useOpened();
  const active = rels.filter((r) => r.status === 'ACTIVE');
  const [f, setF] = useState({ counterpartCompanyId: active.length === 1 ? String(active[0].otherId) : '', type: 'CHARGE', date: istToday(), amount: '', accountId: '', description: '' }); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const labels = { counterpartCompanyId: t('ic.counterpart'), type: t('ic.typeLabel'), date: t('ic.date'), amount: t('ic.amount'), accountId: t('ic.yourAccount'), description: t('ic.description') };
  const go = async (e) => {
    e.preventDefault();
    if (!check(setError, { counterpartCompanyId: !f.counterpartCompanyId && t('ix.v.counterpart'), date: !dateOk(f.date) && t('ix.v.date'), amount: !(RUPEES.test(f.amount.trim()) && Number(f.amount) > 0) && t('ix.v.amount'), accountId: !f.accountId && t('ix.v.account'), description: f.description.trim().length < 3 && t('ix.v.description') }, summary(tf))) return;
    const r = await run(() => ic.create({ counterpartCompanyId: Number(f.counterpartCompanyId), type: f.type, date: f.date, amount: Number(f.amount), accountId: Number(f.accountId), description: f.description.trim() }), t('ic.created'));
    if (r) onSaved(r.id);
  };
  return (<form className="mdm-panel gl-ask" onSubmit={go} noValidate aria-labelledby="ic-new-h" data-testid="ic-new"><h2 id="ic-new-h" tabIndex={-1} ref={head}>{t('ic.new')}</h2>
    {active.length === 0 ? <p className="muted" data-testid="ic-new-norel">{t('ix.noRel')}</p> : <>
      <FormErrors error={error} labels={labels} testid="ic-new-errors" />
      <div className="form-grid">
        <Field label={t('ic.counterpart')} name="counterpartCompanyId" error={error}><select name="counterpartCompanyId" value={f.counterpartCompanyId} onChange={set('counterpartCompanyId')} data-testid="ic-new-cp"><option value="">{t('ic.choose')}</option>{active.map((r) => <option key={r.id} value={r.otherId}>{r.other}</option>)}</select></Field>
        <Field label={t('ic.typeLabel')} name="type" error={error}><select name="type" value={f.type} onChange={set('type')} data-testid="ic-new-type">{TYPES.map((k) => <option key={k} value={k}>{t(`ic.type.${k}`)}</option>)}</select></Field>
        <Field label={t('ic.date')} name="date" error={error}><input type="date" name="date" value={f.date} onChange={set('date')} data-testid="ic-new-date" /></Field>
        <Field label={t('ic.amount')} name="amount" error={error} hint={t('ix.u.rupees')}><input name="amount" inputMode="decimal" value={f.amount} onChange={set('amount')} data-testid="ic-new-amount" /></Field>
        <Field label={t('ic.yourAccount')} name="accountId" error={error}><select name="accountId" value={f.accountId} onChange={set('accountId')} disabled={oq.isPending} aria-busy={oq.isPending || undefined} data-testid="ic-new-account"><option value="">{t('ic.choose')}</option>{(oq.data?.accounts ?? []).filter((a) => !a.control).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></Field>
        <Field label={t('ic.description')} name="description" error={error}><input name="description" value={f.description} maxLength={500} onChange={set('description')} data-testid="ic-new-desc" /></Field>
      </div></>}
    <div className="actions-row ff-actionbar">{active.length > 0 && <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="ic-new-save">{busy ? t('ix.saving') : t('ic.save')}</button>}<button type="button" className="btn" onClick={() => { onClose(); back(); }} data-testid="ic-new-close">{tf('masters.notNow')}</button></div>
  </form>);
}

/** The relationships of the company; the CFO adds one: the company's number, the relationship and a holding from 0 to 100 %. */
function Relationships({ t, q, configure, onNote }) {
  const tf = useT('fin'); const { error, setError, busy, run } = useGlRunner(); const blank = { counterpartCompanyId: '', type: 'SUBSIDIARY', holdingPct: '100' }; const [f, setF] = useState(blank); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const go = async (e) => {
    e.preventDefault(); const h = f.holdingPct.trim();
    if (!check(setError, { counterpartCompanyId: !ID.test(f.counterpartCompanyId.trim()) && t('ix.v.company'), holdingPct: !(RUPEES.test(h) && Number(h) <= 100) && t('ix.v.holding') }, summary(tf))) return;
    const r = await run(() => ic.saveRelationship({ counterpartCompanyId: Number(f.counterpartCompanyId), type: f.type, holdingPct: Number(h) })); if (r) { setF(blank); q.refetch(); onNote(t('ic.relSaved')); }
  };
  return (<div className="mdm-panel" data-testid="ic-rels"><h2>{t('ic.relationships')}</h2>{q.data.length === 0 ? <p className="muted">{t('ic.noRelationships')}</p> : <ul className="lp-list">{q.data.map((r) => <li key={r.id} className="fin-row"><span className="gst-card-head"><strong>{r.other}</strong><span>{t(`ic.rel.${r.type}`)} · {r.holdingPct} %</span></span><span className="muted small">{t('ic.yourAccounts')} {r.accounts.own.rec} / {r.accounts.own.pay} · {r.side === 'PARENT' ? t('ic.youKeep') : t('ic.theyKeep')}</span></li>)}</ul>}
    {configure && <form onSubmit={go} noValidate aria-labelledby="ic-rel-h" data-testid="ic-rel-form"><h3 id="ic-rel-h">{t('ic.addRelationship')}</h3>
      <FormErrors error={error} labels={{ counterpartCompanyId: t('ic.companyId'), type: t('ic.relType'), holdingPct: t('ic.holding') }} testid="ic-rel-errors" />
      <div className="form-grid"><Field label={t('ic.companyId')} name="counterpartCompanyId" error={error} hint={t('ix.u.companyId')}><input name="counterpartCompanyId" inputMode="numeric" value={f.counterpartCompanyId} onChange={set('counterpartCompanyId')} data-testid="ic-rel-company" /></Field>
        <Field label={t('ic.relType')} name="type" error={error}><select name="type" value={f.type} onChange={set('type')} data-testid="ic-rel-type">{REL_TYPES.map((k) => <option key={k} value={k}>{t(`ic.rel.${k}`)}</option>)}</select></Field>
        <Field label={t('ic.holding')} name="holdingPct" error={error} hint={t('ix.u.holding')}><input name="holdingPct" inputMode="decimal" value={f.holdingPct} onChange={set('holdingPct')} data-testid="ic-rel-holding" /></Field></div>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn" disabled={busy} aria-busy={busy || undefined} data-testid="ic-rel-save">{t('ic.save')}</button></div></form>}
  </div>);
}

function IcList({ sp }) {
  const t = useT('ic'); const session = useSession(); const may = (p) => can(session.data, p); const { note, setNote } = useGlRunner(); const dl = useDownload();
  const [side, setSideRaw] = useState(SIDES.includes(sp.get('side')) ? sp.get('side') : 'all'); const setSide = (k) => { setSideRaw(k); keepInAddress({ side: k === 'all' ? '' : k }); };
  const [tab, setTabRaw] = useState(sp.get('tab') === 'rels' ? 'rels' : 'list'); const setTab = (k) => { setTabRaw(k); keepInAddress({ tab: k === 'list' ? '' : k }); };
  const [newOpen, setNewOpen] = useState(false);
  // the rows of the last direction stay while the next one loads, so the tab keeps the focus
  const q = useQuery({ queryKey: ['gl', 'ic-list', side], queryFn: () => ic.list({ side, pageSize: 25 }), retry: false, placeholderData: (prev) => prev }); const rq = useQuery({ queryKey: ['gl', 'ic-rels'], queryFn: ic.relationships, retry: false });
  const g = q.data === undefined ? guardPage(q, t('ic.title'), 'fin.transaction.view') : null; if (g) return <section aria-label={t('ic.title')} className="fin-masters fin-view">{g}</section>;
  return (<section aria-labelledby="ic-h" data-testid="ic-page" className="fin-masters fin-view"><PageHeader id="ic-h" title={t('ic.title')} subtitle={t('ic.intro')} meta={<span className="actions-row"><Link to="/finance/ic-reconciliation">{t('icr.title')}</Link>{may('fin.consolidation.view') && <Link to="/finance/consolidation">{t('con.title')}</Link>}</span>} />
    {note && <p className="mdm-banner" role="status">{note}</p>}
    {may('fin.transaction.create') && <button type="button" className="btn btn-primary ic-new" aria-expanded={newOpen} onClick={() => setNewOpen(!newOpen)} data-testid="ic-new-btn">{t('ic.new')}</button>}
    {newOpen && rq.data && <NewTxn t={t} rels={rq.data} onClose={() => setNewOpen(false)} onSaved={(nid) => navigateTo(`/finance/inter-company?id=${nid}`)} />}
    <Tabs tabs={[['list', t('ic.tab.list')], ['rels', t('ic.relationships')]]} tab={tab} setTab={setTab} label={t('ic.title')} prefix="ic-tab" />
    <div role="tabpanel" id="ic-tab-panel" aria-labelledby={`ic-tab-${tab}`}>
      {tab === 'rels' ? (rq.data ? <Relationships t={t} q={rq} configure={may('fin.ic.configure')} onNote={setNote} /> : guardPage(rq, t('ic.relationships'), 'fin.transaction.view')) : <>
        <Tabs tabs={SIDES.map((k) => [k, t(`ic.side.${k}`)])} tab={side} setTab={setSide} label={t('ic.side.label')} prefix="ic-side" />
        <div role="tabpanel" id="ic-side-panel" aria-labelledby={`ic-side-${side}`} aria-busy={q.isFetching || undefined}>
          {q.data.length === 0 ? <EmptyState compact title={t('ic.none')} message={may('fin.transaction.create') ? t('ic.noneBody') : t('ix.noneBodyRead')} /> : <ul className="lp-list" data-testid="ic-list">{q.data.map((x) => <li key={x.id} className="mdm-panel gst-card"><Link to={`/finance/inter-company?id=${x.id}`} className="fin-row pf-link ic-row">
            <span className="gst-card-head"><strong>{x.docNo}</strong><span className="num">{money(x.amount)} ›</span></span><span className="small">{x.side === 'OUT' ? `→ ${x.to}` : `← ${x.from}`} · {t(`ic.type.${x.type}`)} · {x.date}</span><span className="small"><StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`ic.state.${x.state}`)} /> {x.description}</span></Link></li>)}</ul>}
        </div>
        {may('fin.transaction.export') && <div className="actions-row"><DownloadButton dl={dl} path={`/ic-transactions/export?side=${side}`} name="inter-company-transactions.csv" label={t('ic.export')} testid="ic-export" /></div>}
        <DownloadError dl={dl} testid="ic-file-error" /></>}
    </div>
  </section>);
}

export function InterCompanyPage() {
  const t = useT('ic'); usePageTitle(t('ic.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null;
  return id ? <Txn id={id} /> : <IcList sp={sp} />;
}

// P681: the reconciliation keeps its day in the address (a day up to today, said at its field when it is not) and its figures while another day loads; the
// signs of the two sides are explained; a journal of a one-sided line is a link only for who may open journals.
const asOfOk = (v) => dateOk(v) && v <= istToday();
export function IcReconciliationPage() {
  const t = useT('ic'); usePageTitle(t('icr.title')); const sp = useSearch(); const session = useSession(); const may = (p) => can(session.data, p);
  const { typed, setTyped, valid, value: asOf } = useKept(sp, 'asOf', istToday, asOfOk);
  const q = useQuery({ queryKey: ['gl', 'icr', asOf], queryFn: () => ic.reconciliation({ asOf }), retry: false, placeholderData: (prev) => prev }); const x = q.data;
  const g = x === undefined ? guardPage(q, t('icr.title'), 'fin.transaction.view') : null;
  return (<section aria-labelledby="icr-h" data-testid="icr-page" className="fin-masters fin-view"><PageHeader id="icr-h" title={t('icr.title')} subtitle={t('icr.intro')} meta={<span className="actions-row"><Link to="/finance/inter-company">{t('ic.title')}</Link>{may('fin.consolidation.view') && <Link to="/finance/consolidation">{t('con.title')}</Link>}</span>} />
    <div className="form-grid"><Field label={t('icr.asOf')} name="asOf" error={valid ? null : { fields: { asOf: t('iy.v.asOf') } }} hint={t('iy.u.asOf')}><input type="date" name="asOf" value={typed} max={istToday()} onChange={(e) => setTyped(e.target.value)} data-testid="icr-asof" /></Field></div>
    {g ?? <div aria-busy={q.isFetching || undefined}>
      <p className="muted small" role="status" data-testid="icr-scope">{t('iy.scope', { asOf: x.asOf, pairs: x.pairs.length, strays: x.strays.length, open: x.open.length })}</p>
      {x.pairs.length === 0 ? <EmptyState compact title={t('ic.noRelationships')} message={t('icr.noPairsBody')} /> : <>
        <ul className="lp-list" data-testid="icr-pairs">{x.pairs.map((p) => <li key={p.relationshipId} className="mdm-panel gst-card fin-row" data-testid={`icr-pair-${p.counterpartId}`}>
          <span className="gst-card-head"><strong>{p.counterpart}</strong>{p.matched ? <span>{t('icr.matched')}</span> : <span className="num-neg">{t('icr.difference')} {money(p.difference)}</span>}</span>
          <span className="small">{t('icr.ours')} {money(p.own)} · {t('icr.theirs')} {money(p.theirs)}</span></li>)}</ul>
        <p className="muted small">{t('iy.signs')}</p></>}
      <div className="mdm-panel" data-testid="icr-strays"><h2>{t('icr.strays')}</h2>{x.strays.length === 0 ? <p className="muted">{t('icr.noStrays')}</p> : <ul className="lp-list">{x.strays.map((s) => { const label = `${s.voucherNo ?? s.journalId} · ${s.date} · ${s.account}`; return <li key={s.lineId} className="gst-card-head fin-row" data-testid={`icr-stray-${s.lineId}`}>{may('fin.journal.view') ? <Link to={`/finance/journals?id=${s.journalId}`}>{label}</Link> : <span>{label}</span>}<span className="num">{s.debit ? `Dr ${money(s.debit)}` : `Cr ${money(s.credit)}`}</span></li>; })}</ul>}<p className="muted small">{t('icr.strayHelp')}</p></div>
      <div className="mdm-panel" data-testid="icr-open"><h2>{t('icr.open')}</h2>{x.open.length === 0 ? <p className="muted">{t('icr.noOpen')}</p> : <ul className="lp-list">{x.open.map((o) => <li key={o.id} className="gst-card-head fin-row"><Link to={`/finance/inter-company?id=${o.id}`}>{o.docNo} · {o.from} → {o.to}</Link><span>{t(`ic.state.${o.state}`)} · {money(o.amount)}</span></li>)}</ul>}</div>
    </div>}</section>);
}

// P682: the month (one that has started, said at its field), the period and the statement are kept in the address and the figures stay while another month
// loads; a month no financial year covers says so. The statements are keyboard tabs; Save the run is offered only to who may run it and Finalise only to
// who may finalise, after a question on the page that shows the server's answer (still unmatched, or already finalised elsewhere). Export says it is working
// and a file that cannot be made is said on the page; on a phone the actions are not pinned over the keyboard.
const BASES = ['MONTH', 'QUARTER', 'YTD', 'YEAR']; const CON_TABS = ['BS', 'PL', 'EL'];
const Neg = ({ v, t, children }) => (v < 0 ? <span className="num-neg">{children}<span className="sr-only"> ({t('iy.negative')})</span></span> : children);
export function ConsolidationPage() {
  const t = useT('ic'); usePageTitle(t('con.title')); const sp = useSearch(); const session = useSession(); const may = (p) => can(session.data, p); const dl = useDownload();
  const { typed, setTyped, valid, value: period } = useKept(sp, 'period', lastMonth, monthOk);
  const [basis, setBasisRaw] = useState(BASES.includes(sp.get('basis')) ? sp.get('basis') : 'YTD'); const setBasis = (b) => { setBasisRaw(b); keepInAddress({ basis: b === 'YTD' ? '' : b }); };
  const [tab, setTabRaw] = useState(CON_TABS.includes(sp.get('tab')) ? sp.get('tab') : 'BS'); const setTab = (k) => { setTabRaw(k); keepInAddress({ tab: k === 'BS' ? '' : k }); };
  const { error, setError, note, setNote, busy, run } = useGlRunner(); const [asking, setAsking] = useState(null);
  const q = useQuery({ queryKey: ['gl', 'con', period, basis], queryFn: () => ic.preview({ period, basis }), retry: false, placeholderData: (prev) => prev }); const rq = useQuery({ queryKey: ['gl', 'con-runs'], queryFn: ic.runs, retry: false }); const x = q.data;
  const body = q.error?.status === 422 ? <div data-testid="con-no-year"><EmptyState compact title={t('iy.noYear', { period })} message={t('iy.noYearBody')} /></div> : x === undefined ? guardPage(q, t('con.title'), 'fin.consolidation.view') : null;
  const save = () => run(() => ic.run({ period, basis })).then((r) => r && setNote(t('iy.saved', { doc: r.docNo })));
  const finalise = (r) => run(() => ic.finalise(r.id), t('iy.finalised', { doc: r.docNo })).then((done) => { if (done) setAsking(null); else rq.refetch(); });
  const lines = (rows) => rows.map((r) => <li key={r.code} className="fin-row"><span className="gst-card-head"><span>{r.label}</span><span className="num"><Neg v={r.amount} t={t}>{money(r.amount)}</Neg></span></span>{r.byCompany.length > 0 && <span className="muted small">{r.byCompany.map((b) => `${b.company}: ${money(b.amount)}`).join(' · ')}</span>}</li>);
  return (<section aria-labelledby="con-h" data-testid="con-page" className="fin-masters fin-view"><PageHeader id="con-h" title={t('con.title')} subtitle={t('con.intro')} meta={may('fin.transaction.view') ? <Link to="/finance/ic-reconciliation">{t('icr.title')}</Link> : null} />
    {!asking && <GlError error={error} />}{note && <p className="mdm-banner" role="status" data-testid="con-note">{note}</p>}
    <div className="form-grid"><Field label={t('con.month')} name="period" error={valid ? null : { fields: { period: t('iy.v.month') } }} hint={t('iy.u.month')}><input type="month" name="period" value={typed} max={istToday().slice(0, 7)} onChange={(e) => setTyped(e.target.value)} data-testid="con-period" /></Field>
      <Field label={t('con.basis')} name="basis" error={null} hint={t('iy.u.basis')}><select name="basis" value={basis} onChange={(e) => setBasis(e.target.value)} data-testid="con-basis">{BASES.map((b) => <option key={b} value={b}>{t(`con.b.${b}`)}</option>)}</select></Field></div>
    {body ?? <div aria-busy={q.isFetching || undefined}>
      <p className="muted small" role="status" data-testid="con-scope">{x.from} – {x.to} · {x.companies.map((c) => `${c.name} (${c.holdingPct} %)`).join(', ')}</p>
      <KpiRow label={t('con.title')}><KpiTile label={t('con.assets')} value={money(x.balanceSheet.totals.assets)} amount={x.balanceSheet.totals.assets} kind="money" valueTestid="con-assets" /><KpiTile label={t('con.pat')} value={money(x.profitAndLoss.totals.pat)} amount={x.profitAndLoss.totals.pat} kind="money" /><KpiTile label={t('con.eliminations')} value={money(x.eliminations.debit)} amount={x.eliminations.debit} kind="money" valueTestid="con-elim" /><KpiTile label={t('con.unmatched')} value={x.unmatched ? money(x.unmatched) : t('con.none')} valueTestid="con-unmatched" /></KpiRow>
      <p className="small" data-testid="con-check">{x.balanceSheet.totals.balanced && x.eliminations.balanced ? t('con.balanced') : t('con.notBalanced')}{x.canFinalise ? '' : ` · ${t('con.blocked')}`}</p>
      <Tabs tabs={CON_TABS.map((k) => [k, t(`con.${k.toLowerCase()}`)])} tab={tab} setTab={setTab} label={t('con.title')} prefix="con-tab" />
      <div className="mdm-panel" role="tabpanel" id="con-tab-panel" aria-labelledby={`con-tab-${tab}`}>
        {tab === 'EL' ? <ul className="lp-list" data-testid="con-EL">{x.eliminations.entries.map((e, i) => <li key={i} className="fin-row"><span className="gst-card-head"><span>{e.description}</span><span className="num">{e.debit ? `Dr ${money(e.debit)}` : `Cr ${money(e.credit)}`}</span></span><span className="muted small">{e.line}</span></li>)}<li className="gst-card-head pl-subtotal"><span>{t('con.total')}</span><span className="num">{money(x.eliminations.debit)} / {money(x.eliminations.credit)}</span></li></ul>
          : <ul className="lp-list" data-testid={`con-${tab}`}>{lines(tab === 'BS' ? x.balanceSheet.rows : x.profitAndLoss.rows)}</ul>}
        {tab === 'PL' && <Figures rows={[[t('con.pat'), money(x.profitAndLoss.totals.pat)], [t('con.owners'), money(x.profitAndLoss.totals.attributableToOwners)], [t('con.nci'), money(x.profitAndLoss.totals.attributableToNci)]]} />}</div>
      <div className="actions-row ff-actionbar fin-unpin-phone">{may('fin.consolidation.run') && <button type="button" className="btn btn-primary" disabled={busy || !valid} aria-busy={busy || undefined} onClick={save} data-testid="con-run">{busy && !asking ? t('iy.working') : t('con.run')}</button>}
        <DownloadButton dl={dl} path={`/consolidations/export?period=${period}&basis=${basis}`} name={`consolidated-${period}-${basis.toLowerCase()}.csv`} label={t('ic.export')} testid="con-export" /></div>
      <DownloadError dl={dl} testid="con-file-error" />
    </div>}
    {rq.data?.length > 0 && <div className="mdm-panel" data-testid="con-runs"><h2>{t('con.runs')}</h2><ul className="lp-list">{rq.data.map((r) => <li key={r.id} className="gst-card-head fin-row" data-testid={`con-run-${r.id}`}><span>{r.docNo} · {t(`con.rs.${r.status}`)}{r.unmatched ? ` · ${t('con.unmatched')} ${money(r.unmatched)}` : ''}{r.finalisedBy ? ` · ${t('iy.finalisedBy', { who: r.finalisedBy })}` : ''}</span>
      {r.status === 'DRAFT' && may('fin.consolidation.finalise') && <button type="button" className="btn" disabled={busy} aria-expanded={asking?.id === r.id} onClick={() => { setError(null); setNote(null); setAsking(r); }} data-testid={`con-finalise-${r.id}`}>{t('con.finalise')}</button>}</li>)}</ul>
      {asking && <AskPanel title={t('iy.finaliseTitle', { doc: asking.docNo })} question={t('iy.finaliseQ', { period: asking.period })} confirm={t('con.finalise')} busy={busy} serverError={error} onConfirm={() => finalise(asking)} onClose={() => { setAsking(null); setError(null); }} testid="con-ask" />}</div>}
  </section>);
}

// P683: the project, the start and the end are kept in the address (two calendar dates, the end on or after the start; the start defaults to the first day
// of this financial year) and the figures stay while others load; a project that does not exist says so; a range with nothing posted says so. The lines of
// the statement are shown with the shares. Adding a partner is offered only to who may keep the shares: it checks the name and the share before sending,
// the server's answer (the partners would reach 100 %, the partner already has a share) is said at its field or in the summary, and what was typed stays.
const SHARE = /^\d{1,2}(\.\d{1,4})?$/;
function AddPartner({ t, tf, projectId, own }) {
  const { error, setError, note, setNote, busy, run } = useGlRunner(); const empty = { partnerName: '', sharePct: '' }; const [f, setF] = useState(empty); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const go = async (e) => {
    e.preventDefault(); setNote(null); const name = f.partnerName.trim(); const share = f.sharePct.trim();
    if (!check(setError, { partnerName: name.length < 2 && t('jy.v.partner'), sharePct: !(SHARE.test(share) && Number(share) > 0) && t('jy.v.share') }, summary(tf))) return;
    if (await run(() => ic.saveJvShare({ projectId: Number(projectId), partnerName: name, sharePct: Number(share) }), t('jy.saved', { name, share }))) setF(empty);
  };
  return (<form className="mdm-panel" onSubmit={go} noValidate aria-labelledby="jv-add-h" data-testid="jv-add"><h2 id="jv-add-h">{t('jv.addPartner')}</h2>
    {note && <p className="mdm-banner" role="status" data-testid="jv-note">{note}</p>}
    <FormErrors error={error} labels={{ partnerName: t('jv.partner'), sharePct: t('jv.share') }} testid="jv-add-errors" />
    <div className="form-grid"><Field label={t('jv.partner')} name="partnerName" error={error} hint={t('jy.u.partner')}><input name="partnerName" maxLength={200} value={f.partnerName} onChange={set('partnerName')} data-testid="jv-partner" /></Field>
      <Field label={t('jv.share')} name="sharePct" error={error} hint={t('jy.u.share', { own })}><input name="sharePct" inputMode="decimal" value={f.sharePct} onChange={set('sharePct')} data-testid="jv-share" /></Field></div>
    <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="jv-save">{busy ? t('ix.saving') : t('ic.save')}</button></div>
  </form>);
}

export function JvStatementPage() {
  const t = useT('ic'); const tf = useT('fin'); usePageTitle(t('jv.title')); const sp = useSearch(); const session = useSession(); const may = (p) => can(session.data, p);
  const oq = useQuery({ queryKey: ['gl', 'jn-options'], queryFn: gl.options, retry: false });
  const p = useKept(sp, 'projectId', () => '', (v) => v === '' || ID.test(v)); const projectId = p.value;
  const fr = useKept(sp, 'from', () => fyStartOf(istToday()), dateOk); const to = useKept(sp, 'to', istToday, dateOk); const range = fr.value <= to.value;
  const q = useQuery({ queryKey: ['gl', 'jvs', projectId, fr.value, to.value], queryFn: () => ic.jvStatement({ projectId, from: fr.value, to: to.value }), retry: false, enabled: Boolean(projectId) && range, placeholderData: (prev) => prev }); const x = q.data;
  const missing = { testid: 'jv-missing', title: t('jy.missing'), body: t('jy.missingBody'), action: <button type="button" className="btn" onClick={() => p.setTyped('')}>{t('jy.pickAnother')}</button> };
  const body = !projectId ? <EmptyState compact title={t('jv.choose')} message={t('jv.chooseBody')} /> : x === undefined ? (range ? guardPage(q, t('jv.title'), 'fin.jv.view', missing) : <span />) : null;
  const toError = !to.valid ? t('jy.v.date') : !range ? t('jy.v.range') : null;
  return (<section aria-labelledby="jv-h" data-testid="jv-page" className="fin-masters fin-view"><PageHeader id="jv-h" title={t('jv.title')} subtitle={t('jv.intro')} />
    <div className="form-grid"><Field label={t('jv.project')} name="projectId" error={null}><select name="projectId" value={p.typed} onChange={(e) => p.setTyped(e.target.value)} data-testid="jv-project"><option value="">{t('ic.choose')}</option>{(oq.data?.projects ?? []).map((o) => <option key={o.id} value={o.id}>{o.code} {o.name}</option>)}</select></Field>
      <Field label={t('jv.from')} name="from" error={fr.valid ? null : { fields: { from: t('jy.v.date') } }} hint={t('jy.u.from')}><input type="date" name="from" value={fr.typed} onChange={(e) => fr.setTyped(e.target.value)} data-testid="jv-from" /></Field>
      <Field label={t('jv.to')} name="to" error={toError ? { fields: { to: toError } } : null}><input type="date" name="to" value={to.typed} onChange={(e) => to.setTyped(e.target.value)} data-testid="jv-to" /></Field></div>
    {body ?? <div aria-busy={q.isFetching || undefined}>
      <p className="muted small" role="status" data-testid="jv-scope">{t('jy.scope', { project: x.project, from: x.from, to: x.to })}</p>
      {x.revenue === 0 && x.cost === 0 && <p className="mdm-banner" data-testid="jv-nothing">{t('jy.nothing')}</p>}
      <KpiRow label={x.project}><KpiTile label={t('jv.revenue')} value={money(x.revenue)} amount={x.revenue} kind="money" valueTestid="jv-revenue" /><KpiTile label={t('jv.cost')} value={money(x.cost)} amount={x.cost} kind="money" /><KpiTile label={t('jv.result')} value={money(x.result)} amount={x.result} kind="money" /></KpiRow>
      {x.lines.length > 0 && <div className="mdm-panel"><h2>{t('jy.lines')}</h2><ul className="lp-list" data-testid="jv-lines">{x.lines.map((l) => <li key={l.code} className="gst-card-head fin-row"><span>{l.label}</span><span className="num"><Neg v={l.amount} t={t}>{money(l.amount)}</Neg></span></li>)}</ul></div>}
      <h2>{t('jy.shares')}</h2>
      <ul className="lp-list" data-testid="jv-shares">{x.shares.map((s) => <li key={s.name} className="mdm-panel gst-card fin-row"><span className="gst-card-head"><strong>{s.name}{s.own ? ` · ${t('jv.own')}` : s.role === 'LEAD' ? ` · ${t('jy.lead')}` : ''}</strong><span>{s.sharePct} %</span></span><span className="small">{t('jv.revenue')} {money(s.revenue)} · {t('jv.cost')} {money(s.cost)} · {t('jv.result')} <Neg v={s.result} t={t}>{money(s.result)}</Neg></span></li>)}</ul>
      {may('fin.jv.manage') && <AddPartner key={projectId} t={t} tf={tf} projectId={projectId} own={x.shares.find((s) => s.own)?.sharePct ?? 100} />}
    </div>}</section>);
}
