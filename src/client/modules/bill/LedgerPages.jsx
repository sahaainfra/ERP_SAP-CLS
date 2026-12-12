import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { AttachmentPanel } from '../../platform/object/panels.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { bill, fmtDate, qs } from './api.js';
import './mb.css';
import { DocBar, ErrorLine, Missing, Status, big, checked, holds, keepInAddress, useRecord, useRunner } from './BillParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';

// Retention, security deposit and advance ledgers (part 22.07).
const mf = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (v) => (v == null ? '—' : `₹ ${mf.format(v)}`); const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const BUCKET_TONE = { OVERDUE: 'REJECTED', D30: 'RETURNED', D90: 'IN_REVIEW', LATER: 'APPROVED', UNKNOWN: 'DRAFT', NONE: 'DRAFT' };

// P635: the side, the project and the open ledger are kept in the address (reload, Back and a shared link keep them). The projects to choose
// are those of the role's own summary (the quantity reconciliation options needed a grant the CFO does not hold). Export shows only with
// bill.retention.export and says when it fails; a new release request shows only with bill.release.create and carries the project.
export function RetentionPage() {
  const t = useT('bill'); usePageTitle(t('rt.title')); const sp = useSearch(); const session = useSession(); const { run, busy, error } = useRunner();
  const [f, setF] = useState(() => ({ partyType: sp.get('side') === 'SUBCONTRACTOR' ? 'SUBCONTRACTOR' : 'CLIENT', projectId: sp.get('projectId') ?? '' }));
  const [open, setOpen] = useState(() => (sp.get('kind') && Number(sp.get('scopeId')) ? { kind: sp.get('kind') === 'SD' ? 'SD' : 'RETENTION', scopeId: Number(sp.get('scopeId')) } : null));
  useEffect(() => { keepInAddress({ side: f.partyType === 'CLIENT' ? '' : f.partyType, projectId: f.projectId, kind: open?.kind ?? '', scopeId: open?.scopeId ?? '' }); }, [f, open]);
  const q = useQuery({ queryKey: ['bill', 'retention', f.partyType, f.projectId], queryFn: () => bill.get(`/retention${qs({ partyType: f.partyType, projectId: f.projectId })}`), retry: false, placeholderData: (p) => p });
  const all = useQuery({ queryKey: ['bill', 'retention', f.partyType, ''], queryFn: () => bill.get(`/retention${qs({ partyType: f.partyType })}`), retry: false });
  const en = useQuery({ queryKey: ['bill', 'retention-entries', f.partyType, open?.kind, open?.scopeId], queryFn: () => bill.get(`/retention/entries${qs({ partyType: f.partyType, kind: open.kind, scopeId: open.scopeId })}`), enabled: Boolean(open), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('rt.title')} permission="bill.retention.view" />; if (q.isPending) return <Skeleton label={t('rt.title')} rows={5} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />; const d = q.data; const client = f.partyType === 'CLIENT';
  const projects = [...new Map((all.data?.rows ?? []).map((r) => [String(r.projectId), r.project])).entries()].sort((a, b) => a[1].localeCompare(b[1])); if (f.projectId && !projects.some(([id]) => id === f.projectId)) projects.push([f.projectId, d.rows[0]?.project ?? f.projectId]);
  const row = open ? d.rows.find((r) => r.kind === open.kind && r.scopeId === open.scopeId) : null;
  return (
    <section aria-labelledby="rt-h" data-testid="bill-retention" className="bill-register bill-figures"><PageHeader id="rt-h" title={t('rt.title')} subtitle={t('rt.intro')} />
      <div className="form-grid no-print"><Field label={t('rt.side')} name="partyType" error={null}><select value={f.partyType} onChange={(e) => { setF({ partyType: e.target.value, projectId: '' }); setOpen(null); }} style={big} data-testid="bill-rt-side"><option value="CLIENT">{t('rt.client')}</option><option value="SUBCONTRACTOR">{t('rt.sub')}</option></select></Field>
        <Field label={t('project')} name="projectId" error={null}><select value={f.projectId} onChange={(e) => { setF({ ...f, projectId: e.target.value }); setOpen(null); }} style={big} data-testid="bill-rt-project"><option value="">{t('rc.allLevels')}</option>{projects.map(([id, code]) => <option key={id} value={id}>{code}</option>)}</select></Field></div>
      <div className="actions-row no-print">{holds(session, 'bill.retention.export') && <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => run(() => bill.exportFile(`/retention/export${qs({ partyType: f.partyType, projectId: f.projectId })}`, `retention-${f.partyType.toLowerCase()}.csv`))} data-testid="bill-rt-export">{busy ? t('rc.exporting') : t('rc.export')}</button>}
        {holds(session, 'bill.advance.view') && <Link to="/bill/advances">{t('adv.title')}</Link>}{holds(session, 'bill.release.view') && <Link to="/bill/releases">{t('rel.title')}</Link>}</div>
      <ErrorLine error={error} id="bill-rt-error" />
      <KpiRow data-testid="bill-rt-totals">{[['deducted', d.totals.deducted], ['released', d.totals.released], ['balance', d.totals.balance]].map(([k, v]) => <KpiTile label={t(`rt.t.${k}`)} value={money(v)} amount={v} kind="money" key={k} data-testid={`bill-rt-t-${k}`} />)}</KpiRow>
      <h2 id="rt-age-h">{t('rt.ageing')}</h2><div className="table-scroll" role="region" aria-labelledby="rt-age-h" tabIndex={0}><table className="data-table" data-testid="bill-rt-ageing"><thead><tr><th>{t('rt.when')}</th><th className="num">{t('rt.count')}</th><th className="num">{t('rt.t.balance')}</th></tr></thead><tbody>{d.ageing.map((a) => <tr key={a.bucket} data-bucket={a.bucket}><td><StatusBadge status={BUCKET_TONE[a.bucket]} label={t(`rt.b.${a.bucket}`)} /></td><td className="num">{a.count}</td><td className="num">{money(a.balance)}</td></tr>)}</tbody></table></div>
      {d.rows.length === 0 ? <div className="empty-state" data-testid="bill-rt-empty"><h2>{t('rt.emptyTitle')}</h2><p>{t('rt.emptyBody')}</p></div> : (
        <><h2 id="rt-led-h">{client ? t('rt.byContract') : t('rt.byWo')}</h2><div className="table-scroll" role="region" aria-labelledby="rt-led-h" tabIndex={0}><table className="data-table" data-testid="bill-rt-table"><thead><tr><th>{client ? t('rt.contract') : t('rt.wo')}</th><th>{t('project')}</th><th>{t('rt.party')}</th><th>{t('rt.kind')}</th><th className="num">{t('rt.t.deducted')}</th><th className="num">{t('rt.t.released')}</th><th className="num">{t('rt.t.balance')}</th><th className="num">{t('rt.guarantee')}</th><th>{t('rt.expected')}</th><th>{t('rt.when')}</th></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={`${r.kind}-${r.scopeId}`} data-testid="bill-rt-row" data-bucket={r.bucket}><td><button type="button" className="btn" aria-pressed={row === r} aria-label={t('rt.openLedger', { ref: r.ref, kind: t(`rt.k.${r.kind}`) })} onClick={() => setOpen({ kind: r.kind, scopeId: r.scopeId })} data-testid="bill-rt-open">{r.ref}</button></td><td>{r.project}</td><td>{r.party ?? '—'}</td><td>{t(`rt.k.${r.kind}`)}</td><td className="num">{money(r.deducted)}</td><td className="num">{money(r.released)}</td><td className="num">{money(r.balance)}</td><td className="num">{money(r.guarantee)}</td><td>{r.expectedDate ? fmtDate(r.expectedDate) : '—'}</td><td><StatusBadge status={BUCKET_TONE[r.bucket]} label={t(`rt.b.${r.bucket}`)} /></td></tr>)}</tbody></table></div></>)}
      {open && <div className="mdm-panel" data-testid="bill-rt-entries" role="region" aria-labelledby="rt-en-h"><h2 id="rt-en-h">{row?.ref ?? t('rt.entries')} · {t(`rt.k.${open.kind}`)}</h2>
        {en.isError ? <ErrorState error={en.error} onRetry={en.refetch} /> : en.isPending ? <Skeleton label={t('rt.entries')} rows={2} /> : en.data.rows.length === 0 ? <p className="muted" data-testid="bill-rt-no-entries">{t('rt.noEntries')}</p> : <div className="table-scroll" role="region" aria-label={t('rt.entries')} tabIndex={0}><table className="data-table"><thead><tr><th>{t('when')}</th><th>{t('rt.txn')}</th><th>{t('rt.ref')}</th><th className="num">{t('cb.amount')}</th><th className="num">{t('rt.t.balance')}</th></tr></thead><tbody>{en.data.rows.map((e) => <tr key={e.id} data-testid="bill-rt-entry"><td>{fmtDate(e.date)}</td><td>{t(`rt.x.${e.type}`)}</td><td>{e.ref ?? '—'}</td><td className="num">{money(e.amount)}</td><td className="num">{money(e.balance)}</td></tr>)}</tbody></table></div>}
        <div className="actions-row no-print">{holds(session, 'bill.release.create') && row && <Link to={`/bill/releases?new=1${qs({ projectId: row.projectId, partyType: f.partyType, scopeId: open.scopeId, kind: open.kind }).replace(/^\?/, '&')}`} data-testid="bill-rt-release">{t('rel.new')}</Link>} <button type="button" className="btn" onClick={() => setOpen(null)}>{t('rc.close')}</button></div></div>}
    </section>
  );
}

function AdvanceForm() {
  const t = useT('bill'); const { error, setError, run, busy } = useRunner(); const o = useQuery({ queryKey: ['bill', 'adv-options'], queryFn: () => bill.get('/advances/options'), retry: false });
  const [v, setV] = useState({ projectId: '', partyType: 'SUBCONTRACTOR', scopeId: '', refNo: '', type: 'MOBILISATION', amount: '', advanceDate: today(), ruleMode: 'PCT_OF_BILL', rulePct: '20', ruleFixed: '', interestPct: '0', bgId: '', notes: '' });
  if (o.error?.status === 403) return <NoPermission what={t('adv.new')} permission="bill.advance.create" />; if (o.isPending) return <Skeleton label={t('adv.new')} rows={4} />; if (o.isError) return <ErrorState error={o.error} onRetry={o.refetch} />;
  const d = o.data; const set = (k) => (e) => setV({ ...v, [k]: e.target.value }); const client = v.partyType === 'CLIENT'; const scopes = (client ? d.contracts : d.workOrders).filter((x) => String(x.projectId) === String(v.projectId)); const scope = scopes.find((x) => String(x.id) === String(v.scopeId));
  // P636: the server names the work order or contract field by its kind; the page shows it on the one field it has for both
  const fe = error && { ...error, fields: { ...error.fields, scopeId: error.fields?.scopeId ?? error.fields?.contractId ?? error.fields?.woId ?? error.fields?.partyId } };
  const pos = (x) => Number(x) > 0 && Number.isFinite(Number(x));
  const problems = () => ({ projectId: !v.projectId && t('adv.v.project'), scopeId: !scope && t(client ? 'adv.v.contract' : 'adv.v.wo'), refNo: !v.refNo.trim() && t('adv.v.ref'), amount: !pos(v.amount) && t('adv.v.amount'), advanceDate: !v.advanceDate && t('adv.v.date'), rulePct: v.ruleMode === 'PCT_OF_BILL' && !(pos(v.rulePct) && Number(v.rulePct) <= 100) && t('adv.v.pct'), ruleFixed: v.ruleMode === 'FIXED' && !pos(v.ruleFixed) && t('adv.v.fixed'), interestPct: !(Number(v.interestPct || 0) >= 0 && Number(v.interestPct || 0) <= 100) && t('adv.v.interest') });
  const body = scope && v.refNo && v.amount ? { projectId: Number(v.projectId), siteId: null, direction: client ? 'RECEIVED' : 'GIVEN', partyType: v.partyType, partyId: scope.partyId ?? 0, contractId: client ? scope.id : null, woId: client ? null : scope.id, poId: null, refNo: v.refNo, type: v.type, amount: Number(v.amount), advanceDate: v.advanceDate, ruleMode: v.ruleMode, rulePct: v.ruleMode === 'PCT_OF_BILL' ? Number(v.rulePct) : 0, ruleFixed: v.ruleMode === 'FIXED' ? Number(v.ruleFixed) : 0, interestPct: Number(v.interestPct || 0), bgId: v.bgId ? Number(v.bgId) : null, notes: v.notes || null } : null;
  return (
    <form className="mdm-panel" data-testid="bill-adv-form" noValidate aria-busy={busy} onSubmit={async (e) => { e.preventDefault(); if (busy || !checked(setError, e.currentTarget, (k) => t('ce.v.summary', { n: k }), problems())) return; const r = await run(() => bill.post('/advances', body)); if (r) navigateTo(`/bill/advances?id=${r.id}`); }}>
      <ErrorLine error={error} id="bill-error" />
      <div className="form-grid"><Field label={t('project')} name="projectId" error={fe}><select name="projectId" value={v.projectId} onChange={(e) => setV({ ...v, projectId: e.target.value, scopeId: '' })} style={big} data-testid="bill-adv-project"><option value="">—</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
        <Field label={t('adv.side')} name="partyType" error={fe}><select name="partyType" value={v.partyType} onChange={(e) => setV({ ...v, partyType: e.target.value, scopeId: '' })} style={big} data-testid="bill-adv-side"><option value="SUBCONTRACTOR">{t('adv.toSub')}</option><option value="CLIENT">{t('adv.fromClient')}</option></select></Field>
        <Field label={client ? t('rt.contract') : t('rt.wo')} name="scopeId" error={fe}><select name="scopeId" value={v.scopeId} onChange={set('scopeId')} style={big} data-testid="bill-adv-scope"><option value="">—</option>{scopes.map((x) => <option key={x.id} value={x.id}>{x.contractNo ?? x.woNo}</option>)}</select></Field>
        <Field label={t('adv.ref')} name="refNo" error={fe}><input name="refNo" value={v.refNo} onChange={set('refNo')} style={big} maxLength={60} data-testid="bill-adv-ref" /></Field>
        <Field label={t('cb.type')} name="type" error={fe}><select name="type" value={v.type} onChange={set('type')} style={big}>{d.types.map((x) => <option key={x.id} value={x.id}>{t(`adv.t.${x.id}`)}</option>)}</select></Field>
        <Field label={t('cb.amount')} name="amount" error={fe}><input name="amount" type="number" min="0" step="any" inputMode="decimal" value={v.amount} onChange={set('amount')} style={big} data-testid="bill-adv-amount" /></Field><Field label={t('rec.date')} name="advanceDate" error={fe}><input name="advanceDate" type="date" value={v.advanceDate} onChange={set('advanceDate')} style={big} /></Field>
        <Field label={t('adv.rule')} name="ruleMode" error={fe}><select name="ruleMode" value={v.ruleMode} onChange={set('ruleMode')} style={big} data-testid="bill-adv-mode"><option value="PCT_OF_BILL">{t('adv.pctOfBill')}</option><option value="FIXED">{t('adv.fixed')}</option></select></Field>
        {v.ruleMode === 'PCT_OF_BILL' ? <Field label={t('adv.pct')} name="rulePct" error={fe}><input name="rulePct" type="number" min="0" max="100" step="any" value={v.rulePct} onChange={set('rulePct')} style={big} data-testid="bill-adv-pct" /></Field> : <Field label={t('adv.perBill')} name="ruleFixed" error={fe}><input name="ruleFixed" type="number" min="0" step="any" value={v.ruleFixed} onChange={set('ruleFixed')} style={big} data-testid="bill-adv-fixed" /></Field>}
        <Field label={t('adv.interest')} name="interestPct" error={fe}><input name="interestPct" type="number" min="0" max="100" step="any" value={v.interestPct} onChange={set('interestPct')} style={big} /></Field>
        <Field label={t('adv.bg')} name="bgId" error={fe}><select name="bgId" value={v.bgId} onChange={set('bgId')} style={big}><option value="">—</option>{d.guarantees.map((g) => <option key={g.id} value={g.id}>{g.bgNo}</option>)}</select></Field></div>
      <div className="actions-row"><button type="submit" className="btn btn-primary" style={big} disabled={busy} data-testid="bill-adv-save">{t('cb.saveDraft')}</button></div></form>
  );
}
function Advance({ id }) {
  const t = useT('bill'); const { q, guard } = useRecord('/advances', id, t('adv.one'), 'bill.advance.view'); const [tab, setTab] = useState('recovery'); usePageTitle(t('adv.one')); const sched = useQuery({ queryKey: ['bill', 'adv-sched', id], queryFn: () => bill.get(`/advances/${id}/recovery-preview?bills=200000,250000,300000&asOf=${today()}`), enabled: Boolean(q.data) && q.data.state === 'ACTIVE', retry: false });
  if (q.error?.status === 404) return <><PageHeader id="adv-h" title={t('adv.one')} /><Missing title={t('adv.missingTitle')} body={t('adv.missingBody')} to="/bill/advances" back={t('adv.title')} testid="bill-adv-missing" /></>;
  if (guard) return guard; const x = q.data;
  return (
    <div data-testid="bill-adv-object" data-status={x.status} data-state={x.state}><PageHeader id="adv-h" title={<>{x.refNo} <Status x={x} /> <StatusBadge status={x.state === 'RECOVERED' ? 'APPROVED' : x.state === 'ACTIVE' ? 'IN_REVIEW' : 'DRAFT'} label={t(`adv.s.${x.state}`)} /></>} meta={<><Link to="/bill/advances">{t('adv.title')}</Link> · {x.docNo} · {x.project} · {x.party} · {t(`adv.d.${x.direction}`)} · {t(`adv.t.${x.type}`)}</>} />
      <KpiRow><KpiTile label={t('cb.amount')} value={money(x.amount)} amount={x.amount} kind="money" valueTestid="bill-adv-amount-value" /><KpiTile label={t('adv.recovered')} value={money(x.recovered)} amount={x.recovered} kind="money" valueTestid="bill-adv-recovered"><span className="muted">({x.recoveredPct}%)</span></KpiTile><KpiTile label={t('adv.outstanding')} value={money(x.outstanding)} amount={x.outstanding} kind="money" valueTestid="bill-adv-outstanding">{x.interestPct > 0 && <div className="muted">{t('adv.interestDue', { pct: x.interestPct, amount: money(x.interestAccrued) })}</div>}</KpiTile></KpiRow>
      <p className="muted">{x.rule.mode === 'FIXED' ? t('adv.ruleFixed', { amount: money(x.rule.fixed) }) : t('adv.rulePct', { pct: x.rule.pct })}{x.bg ? ` · ${t('adv.bg')} ${x.bg.bg_no}` : ''}</p>
      <div className="actions-row no-print" role="tablist">{['recovery', 'schedule', 'documents'].map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)} data-testid={`bill-adv-tab-${k}`}>{t(`adv.tab.${k}`)}</button>)}</div>
      {tab === 'recovery' && <div className="table-scroll" role="region" aria-label={t('adv.tab.recovery')} tabIndex={0} data-testid="bill-adv-recoveries">{x.recoveries.length === 0 ? <p className="muted">{t('adv.noRecoveries')}</p> : <table className="data-table"><thead><tr><th>{t('when')}</th><th>{t('rt.ref')}</th><th className="num">{t('adv.principal')}</th><th className="num">{t('adv.interestCol')}</th><th className="num">{t('adv.outstanding')}</th></tr></thead><tbody>{x.recoveries.map((r) => <tr key={r.id}><td>{fmtDate(r.date)}</td><td>{r.billRef ?? r.source}</td><td className="num">{money(r.principal)}</td><td className="num">{money(r.interest)}</td><td className="num">{money(r.outstanding)}</td></tr>)}</tbody></table>}</div>}
      {tab === 'schedule' && <div className="table-scroll" role="region" aria-label={t('adv.tab.schedule')} tabIndex={0} data-testid="bill-adv-schedule"><p className="muted">{t('adv.scheduleNote')}</p>{sched.data ? <table className="data-table"><thead><tr><th>{t('adv.bill')}</th><th className="num">{t('cb.s.gross')}</th><th className="num">{t('adv.principal')}</th><th className="num">{t('adv.outstanding')}</th></tr></thead><tbody>{sched.data.rows.map((r) => <tr key={r.bill}><td>{r.bill}</td><td className="num">{money(r.gross)}</td><td className="num">{money(r.principal)}</td><td className="num">{money(r.outstandingAfter)}</td></tr>)}</tbody></table> : <p className="muted">{t('adv.noSchedule')}</p>}</div>}
      {tab === 'documents' && <AttachmentPanel type="bill_advances" id={x.id} entity="bill_advances" canEdit={x.can.edit} />}
      <DocBar kind="/advances" x={x} printName={`${x.docNo.replaceAll('/', '-')}.pdf`} />
    </div>
  );
}
// P636: New shows only with bill.advance.create (a direct ?new=1 without it is refused on the page); the list keeps its search, filters, sort
// and page in the address; the export is the list as shown, within the view and export grants.
export function AdvancesPage() {
  const t = useT('bill'); usePageTitle(t('adv.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const canCreate = holds(session, 'bill.advance.create');
  if (id) return <section aria-labelledby="adv-h" className="bill-workspace bill-figures"><Advance id={id} /></section>;
  if (sp.get('new') && session.isSuccess && !canCreate) return <NoPermission what={t('adv.new')} permission="bill.advance.create" />;
  if (sp.get('new')) return <section aria-labelledby="advn-h" className="bill-workspace"><PageHeader id="advn-h" title={t('adv.new')} meta={<Link to="/bill/advances">{t('adv.title')}</Link>} /><AdvanceForm /></section>;
  return (
    <section aria-labelledby="advs-h" data-testid="bill-advances" className="bill-register bill-figures"><PageHeader id="advs-h" title={t('adv.title')} subtitle={t('adv.intro')} />
      <div className="actions-row no-print">{canCreate && <Link className="btn btn-primary" to="/bill/advances?new=1" data-testid="bill-adv-new">{t('adv.new')}</Link>}{holds(session, 'bill.retention.view') && <Link to="/bill/retention">{t('rt.title')}</Link>}</div>
      <ListReport listCode="bill.advances" endpoint="/bill/advances" address clampPage exportPermission="bill.advance.export" exportEndpoint="/ui/lists/bill.advances/export" csvExportEndpoint="/bill/advances/export" title={t('adv.title')} session={session.data} rowHref={(r) => `/bill/advances?id=${r.id}`} onOpen={(r) => navigateTo(`/bill/advances?id=${r.id}`)} cardFields={['refNo', 'party', 'amount', 'recovered', 'outstanding', 'state']} statusKey="status" empty={{ title: t('adv.emptyTitle'), text: t('adv.emptyBody') }} />
    </section>
  );
}

function ReleaseForm({ defaults }) {
  const t = useT('bill'); const { error, setError, run, busy } = useRunner(); const o = useQuery({ queryKey: ['bill', 'rel-options'], queryFn: () => bill.get('/releases/options'), retry: false });
  const [v, setV] = useState({ projectId: defaults.projectId ?? '', partyType: defaults.partyType === 'CLIENT' ? 'CLIENT' : 'SUBCONTRACTOR', scopeId: defaults.scopeId ?? '', releaseType: defaults.kind === 'SD' ? 'SD' : 'RETENTION', basis: 'DLP_END', amount: '', bgId: '', waiverReason: '', notes: '' });
  const client = v.partyType === 'CLIENT'; const body = v.projectId && v.scopeId && v.amount ? { projectId: Number(v.projectId), releaseType: v.releaseType, partyType: v.partyType, contractId: client ? Number(v.scopeId) : null, woId: client ? null : Number(v.scopeId), basis: v.basis, amount: Number(v.amount), bgId: v.bgId ? Number(v.bgId) : null } : null;
  const pv = useQuery({ queryKey: ['bill', 'rel-preview', JSON.stringify(body)], queryFn: () => bill.post('/releases/preview', body), enabled: Boolean(body), retry: false, placeholderData: (p) => p });
  if (o.error?.status === 403) return <NoPermission what={t('rel.new')} permission="bill.release.create" />; if (o.isPending) return <Skeleton label={t('rel.new')} rows={4} />; if (o.isError) return <ErrorState error={o.error} onRetry={o.refetch} />;
  const d = o.data; const set = (k) => (e) => setV({ ...v, [k]: e.target.value }); const scopes = (client ? d.contracts : d.workOrders).filter((x) => String(x.projectId) === String(v.projectId));
  // P637: the work order or contract error on its one field; the form is checked on submit (Save is not disabled without saying why)
  const fe = error && { ...error, fields: { ...error.fields, scopeId: error.fields?.scopeId ?? error.fields?.contractId ?? error.fields?.woId } };
  const problems = () => ({ projectId: !v.projectId && t('adv.v.project'), scopeId: !scopes.some((x) => String(x.id) === String(v.scopeId)) && t(client ? 'adv.v.contract' : 'adv.v.wo'), amount: !(Number(v.amount) > 0) && t('adv.v.amount'), bgId: v.basis === 'AGAINST_BG' && !v.bgId && t('rel.v.bg') });
  return (
    <form className="mdm-panel" data-testid="bill-rel-form" noValidate aria-busy={busy} onSubmit={async (e) => { e.preventDefault(); if (busy || !checked(setError, e.currentTarget, (k) => t('ce.v.summary', { n: k }), problems())) return; const r = await run(() => bill.post('/releases', { ...body, siteId: null, waiverReason: v.waiverReason || null, notes: v.notes || null })); if (r) navigateTo(`/bill/releases?id=${r.id}`); }}>
      <ErrorLine error={error} id="bill-error" />
      <div className="form-grid"><Field label={t('project')} name="projectId" error={fe}><select name="projectId" value={v.projectId} onChange={(e) => setV({ ...v, projectId: e.target.value, scopeId: '' })} style={big} data-testid="bill-rel-project"><option value="">—</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
        <Field label={t('rt.side')} name="partyType" error={fe}><select name="partyType" value={v.partyType} onChange={(e) => setV({ ...v, partyType: e.target.value, scopeId: '' })} style={big} data-testid="bill-rel-side"><option value="SUBCONTRACTOR">{t('rt.sub')}</option><option value="CLIENT">{t('rt.client')}</option></select></Field>
        <Field label={client ? t('rt.contract') : t('rt.wo')} name="scopeId" error={fe}><select name="scopeId" value={v.scopeId} onChange={set('scopeId')} style={big} data-testid="bill-rel-scope"><option value="">—</option>{scopes.map((x) => <option key={x.id} value={x.id}>{x.contractNo ?? x.woNo}</option>)}</select></Field>
        <Field label={t('rt.kind')} name="releaseType" error={fe}><select name="releaseType" value={v.releaseType} onChange={set('releaseType')} style={big}><option value="RETENTION">{t('rt.k.RETENTION')}</option><option value="SD">{t('rt.k.SD')}</option></select></Field>
        <Field label={t('rel.basis')} name="basis" error={fe}><select name="basis" value={v.basis} onChange={set('basis')} style={big} data-testid="bill-rel-basis">{d.bases.map((b) => <option key={b.id} value={b.id}>{t(`rel.b.${b.id}`)}</option>)}</select></Field>
        <Field label={t('cb.amount')} name="amount" error={fe}><input name="amount" type="number" min="0" step="any" inputMode="decimal" value={v.amount} onChange={set('amount')} style={big} data-testid="bill-rel-amount" /></Field>
        {v.basis === 'AGAINST_BG' && <Field label={t('adv.bg')} name="bgId" error={fe}><select name="bgId" value={v.bgId} onChange={set('bgId')} style={big} data-testid="bill-rel-bg"><option value="">—</option>{d.guarantees.map((g) => <option key={g.id} value={g.id}>{g.bgNo}</option>)}</select></Field>}</div>
      <h2>{t('rel.checklist')}</h2>{!body ? <p className="muted">{t('rel.pick')}</p> : pv.isError ? <div data-testid="bill-rel-preview-error">{pv.error?.status === 422 || pv.error?.status === 400 ? <p className="field-error" role="alert">{pv.error.message}</p> : <ErrorState error={pv.error} onRetry={pv.refetch} />}</div> : pv.isPending ? <Skeleton label={t('rel.checklist')} rows={2} /> : (<div data-testid="bill-rel-preview"><p>{t('rel.balance', { amount: money(pv.data.balance) })}{pv.data.expectedDate ? ` · ${t('rt.expected')} ${fmtDate(pv.data.expectedDate)}` : ''}</p><Checklist items={pv.data.checklist} /></div>)}
      <Field label={t('rel.waiver')} name="waiverReason" error={fe}><input name="waiverReason" value={v.waiverReason} onChange={set('waiverReason')} style={big} maxLength={500} data-testid="bill-rel-waiver" /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" style={big} disabled={busy} data-testid="bill-rel-save">{t('cb.saveDraft')}</button></div></form>
  );
}
function Checklist({ items }) {
  const t = useT('bill');
  return <ul data-testid="bill-rel-checklist">{items.map((c) => <li key={c.code} data-code={c.code} data-ok={c.ok ? '1' : '0'}>{c.ok ? '✔' : c.required ? '⛔' : 'ℹ'} <strong>{t(`rel.c.${c.code}`)}</strong>: {c.note}{c.required ? '' : ` (${t('rel.notRequired')})`}</li>)}</ul>;
}
function Release({ id }) {
  const t = useT('bill'); const { q, guard } = useRecord('/releases', id, t('rel.one'), 'bill.release.view'); usePageTitle(t('rel.one'));
  if (q.error?.status === 404) return <><PageHeader id="rel-h" title={t('rel.one')} /><Missing title={t('rel.missingTitle')} body={t('rel.missingBody')} to="/bill/releases" back={t('rel.title')} testid="bill-rel-missing" /></>;
  if (guard) return guard; const x = q.data;
  return (
    <div data-testid="bill-rel-object" data-status={x.status}><PageHeader id="rel-h" title={<>{x.docNo} <Status x={x} /></>} meta={<><Link to="/bill/releases">{t('rel.title')}</Link> · {x.project} · {t(`rt.k.${x.releaseType}`)} · {t(`rt.${x.partyType === 'CLIENT' ? 'client' : 'sub'}`)} {x.party ?? ''} · {t(`rel.b.${x.basis}`)}</>} />
      <KpiRow><KpiTile label={t('cb.amount')} value={money(x.amount)} amount={x.amount} kind="money" valueTestid="bill-rel-amount-value" /><KpiTile label={t('rel.balanceBefore')} value={money(x.balanceBefore)} amount={x.balanceBefore} kind="money">{x.releasedOn && <div className="muted">{t('rel.releasedOn', { date: fmtDate(x.releasedOn) })}</div>}</KpiTile></KpiRow>
      <h2>{t('rel.checklist')}</h2><Checklist items={x.checklist} />{x.waiverReason && <p data-testid="bill-rel-waived">{t('rel.waived')}: {x.waiverReason}</p>}
      <AttachmentPanel type="bill_releases" id={x.id} entity="bill_releases" canEdit={x.can.edit} />
      <DocBar kind="/releases" x={x} printName={`${x.docNo.replaceAll('/', '-')}.pdf`} />
    </div>
  );
}
// P637: as the advances (P636), with bill.release.create and bill.release.export; a request opened from the retention summary keeps its project.
export function ReleasesPage() {
  const t = useT('bill'); usePageTitle(t('rel.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const canCreate = holds(session, 'bill.release.create');
  if (id) return <section aria-labelledby="rel-h" className="bill-workspace bill-figures"><Release id={id} /></section>;
  if (sp.get('new') && session.isSuccess && !canCreate) return <NoPermission what={t('rel.new')} permission="bill.release.create" />;
  if (sp.get('new')) return <section aria-labelledby="reln-h" className="bill-workspace"><PageHeader id="reln-h" title={t('rel.new')} meta={<Link to="/bill/releases">{t('rel.title')}</Link>} /><ReleaseForm defaults={{ projectId: sp.get('projectId'), partyType: sp.get('partyType'), scopeId: sp.get('scopeId'), kind: sp.get('kind') }} /></section>;
  return (
    <section aria-labelledby="rels-h" data-testid="bill-releases" className="bill-register bill-figures"><PageHeader id="rels-h" title={t('rel.title')} subtitle={t('rel.intro')} />
      <div className="actions-row no-print">{canCreate && <Link className="btn btn-primary" to="/bill/releases?new=1" data-testid="bill-rel-new">{t('rel.new')}</Link>}{holds(session, 'bill.retention.view') && <Link to="/bill/retention">{t('rt.title')}</Link>}</div>
      <ListReport listCode="bill.releases" endpoint="/bill/releases" address clampPage exportPermission="bill.release.export" exportEndpoint="/ui/lists/bill.releases/export" csvExportEndpoint="/bill/releases/export" title={t('rel.title')} session={session.data} rowHref={(r) => `/bill/releases?id=${r.id}`} onOpen={(r) => navigateTo(`/bill/releases?id=${r.id}`)} cardFields={['docNo', 'project', 'kind', 'party', 'amount', 'status']} statusKey="status" empty={{ title: t('rel.emptyTitle'), text: t('rel.emptyBody') }} />
    </section>
  );
}
