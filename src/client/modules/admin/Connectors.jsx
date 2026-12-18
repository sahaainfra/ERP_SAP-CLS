import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from '../bi/api.js';
import { todayIst } from '../../platform/forms/dates.js';
import { ExportOutcome, FormErrors, Tabs, check, onFields, summary, useAdmAct, useExport } from './adminParts.jsx';

// Part 29.02: business connectors (operations console, UI v3 §3.6). The connectors with their health and their syncs, the field mappings
// (used only once the data owner approves them), the sync runs with their errors, and the Tally export. Every sync goes through the owning
// module's own service, so the data obeys the same rules as a person's entry (BR-01). P739: each sync, mapping and decision is checked on
// submit with a summary at its own card (no silently disabled button), keeps what was typed when the server refuses, says while it runs and
// what it did; the run list and its exports say their scope and outcome.

const read = async (path) => (await api.get(path)).data;
const write = (path, body) => api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/admin/connectors${p.toString() ? `?${p}` : ''}`);
};
const HEALTH = { HEALTHY: 'APPROVED', DEGRADED: 'IN_REVIEW', DOWN: 'REJECTED', UNKNOWN: 'DRAFT', NOT_ENABLED: 'CANCELLED' };
const RUN = { SUCCEEDED: 'APPROVED', PARTIAL: 'IN_REVIEW', FAILED: 'REJECTED', RUNNING: 'DRAFT' };
const MAP = { PENDING: 'IN_REVIEW', ACTIVE: 'APPROVED', REJECTED: 'REJECTED', RETIRED: 'CANCELLED' };
const ENTITIES = ['gl_account', 'gst_rate', 'tds_section', 'biometric_user', 'equipment'];
const today = () => todayIst();
const monthStart = () => `${today().slice(0, 8)}01`;
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '');
const denied = (t) => <NoPermission what={t('title')} permission="adm.connector.view" />;
const Notice = ({ text, testid }) => (text ? <p role="status" className="muted small" data-testid={testid}>{text}</p> : null);
/** A period's checks: both dates, the start not after the end, and the end not in the future. */
const period = (t, from, to, fk, tk) => ({ [fk]: !isDate(from) ? t('v.date') : null, [tk]: !isDate(to) ? t('v.date') : isDate(from) && to < from ? t('v.order') : to > today() ? t('v.future') : null });

function RunResult({ run }) {
  const t = useT('con');
  const { number } = useFormat();
  if (!run) return null;
  return <div className="con-result" role="status" data-testid="con-result">
    <StatusBadge status={RUN[run.status]} label={t(`r.${run.status}`)} size="sm" /> {t('records', { n: number(run.records ?? 0, { decimals: 0 }), e: number(run.errors ?? 0, { decimals: 0 }) })}
    {run.detail?.matched != null && <span> · {t('matched', { m: number(run.detail.matched, { decimals: 0 }), u: number(run.detail.unmatched, { decimals: 0 }), d: number(run.detail.duplicates ?? 0, { decimals: 0 }) })}</span>}
    {run.detail?.replayed != null && <span> · {t('replayed', { n: number(run.detail.replayed, { decimals: 0 }) })}</span>}
    {run.detail?.nameScore != null && <span> · {t('nameScore', { n: number(run.detail.nameScore, { decimals: 0 }) })}</span>}
    {run.problems?.slice(0, 3).map((p, i) => <p key={i} className="small con-problem">{p.message}</p>)}
  </div>;
}

function ConnectorCard({ c, data }) {
  const t = useT('con'); const tf = useT('fin');
  const { dateTime, number } = useFormat();
  const [form, setForm] = useState({ bankAccountId: data.bankAccounts[0]?.id ?? '', from: monthStart(), to: today(), since: new Date(`${today()}T00:00:00+05:30`).toISOString(), ifsc: '', accountNo: '', name: '' });
  const [result, setResult] = useState(null);
  const [tested, setTested] = useState(null);
  const [busyOn, setBusyOn] = useState(null); // which action of the card is running, so only its button says so
  const act = useAdmAct('con');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const off = c.status !== 'ENABLED';
  const id = (k) => `con-${k}-${c.id}`;
  const fields = { bankAccountId: id('acct'), from: id('from'), to: id('to'), ifsc: id('ifsc'), accountNo: id('ac'), name: id('name'), since: id('since') };
  const run = async (what, path, body, problems) => {
    setResult(null); setTested(null);
    if (!check(act.setError, problems, summary(tf))) return;
    setBusyOn(what);
    const r = await act.go(() => write(`/admin/connectors/${c.code}/${path}`, body));
    setBusyOn(null);
    if (r) { if (path === 'health') setTested(r.data); else setResult(r.data); } else act.setError((x) => onFields(x, fields));
  };
  const labels = { [id('acct')]: t('bankAccount'), [id('from')]: t('from'), [id('to')]: t('to'), [id('ifsc')]: t('ifsc'), [id('ac')]: t('accountNo'), [id('name')]: t('payeeName'), [id('since')]: t('since') };
  const label = (what, idle, busy) => (busyOn === what ? busy : idle);
  return <li className="con-card" data-testid="con-connector" data-code={c.code}>
    <div className="actions-row"><strong>{c.name}</strong><StatusBadge status={HEALTH[c.health]} label={t(`h.${c.health}`)} size="sm" /></div>
    <p className="muted small">{c.code} · {t(`type.${c.type}`)} · {c.provider} · {c.environment}</p>
    <p className="small">{c.lastCall ? t('lastCall', { s: c.lastCall.status, at: dateTime(c.lastCall.at) }) : t('noCall')}{c.failures24h ? ` · ${t('fails', { n: number(c.failures24h, { decimals: 0 }) })}` : ''}</p>
    {c.lastCall?.error && <p className="small con-problem">{c.lastCall.error}</p>}
    {c.lastRun && <p className="muted small">{t('lastRun', { s: t(`r.${c.lastRun.status}`), at: c.lastRun.at ? dateTime(c.lastRun.at) : '—' })}</p>}
    {c.lastRun?.providerError && c.lastRun.providerError !== c.lastCall?.error && <p className="small con-problem">{c.lastRun.providerError}</p>}
    {data.canRun && !off && <div className="con-actions" aria-busy={act.busy}>
      <FormErrors error={act.error} labels={labels} testid="con-errors" />
      <div className="actions-row"><button type="button" className="btn" disabled={act.busy} onClick={() => run('test', 'health', {}, {})} data-testid="con-test"><Truncate text={label('test', t('test'), t('testing'))} /></button></div>
      {tested && <p className="small" role="status" data-testid="con-test-result">{tested.status === 'ok' ? t('testOk') : t('testFail', { m: tested.message })}</p>}
      {c.kinds.includes('BANK_STATEMENT') && <form className="con-form" noValidate onSubmit={(e) => { e.preventDefault(); run('bank', 'bank-statement', { bankAccountId: Number(form.bankAccountId), from: form.from, to: form.to }, { [id('acct')]: !form.bankAccountId ? t('v.bankAccount') : null, ...period(t, form.from, form.to, id('from'), id('to')) }); }}>
        <Field name={id('acct')} label={`${t('bankAccount')} *`} error={act.error}><select id={id('acct')} name={id('acct')} value={form.bankAccountId} onChange={set('bankAccountId')}>{!data.bankAccounts.length && <option value="">{t('noBankAccount')}</option>}{data.bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></Field>
        <Field name={id('from')} label={`${t('from')} *`} error={act.error}><input id={id('from')} name={id('from')} type="date" value={form.from} onChange={set('from')} /></Field>
        <Field name={id('to')} label={`${t('to')} *`} error={act.error}><input id={id('to')} name={id('to')} type="date" max={today()} value={form.to} onChange={set('to')} /></Field>
        <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="con-fetch"><Truncate text={label('bank', t('fetchStatement'), t('fetching'))} /></button>
      </form>}
      {c.kinds.includes('PENNY_DROP') && <form className="con-form" noValidate onSubmit={(e) => { e.preventDefault(); const ifsc = form.ifsc.trim().toUpperCase(); const ac = form.accountNo.trim(); run('penny', 'validate-account', { ifsc, accountNo: ac, name: form.name.trim() }, { [id('ifsc')]: !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc) ? t('v.ifsc') : null, [id('ac')]: !/^\d{6,18}$/.test(ac) ? t('v.accountNo') : null, [id('name')]: form.name.trim().length < 2 ? t('v.name') : null }); }}>
        <Field name={id('ifsc')} label={`${t('ifsc')} *`} hint={t('ifscHint')} error={act.error}><input id={id('ifsc')} name={id('ifsc')} value={form.ifsc} onChange={set('ifsc')} autoCapitalize="characters" /></Field>
        <Field name={id('ac')} label={`${t('accountNo')} *`} error={act.error}><input id={id('ac')} name={id('ac')} value={form.accountNo} onChange={set('accountNo')} inputMode="numeric" autoComplete="off" /></Field>
        <Field name={id('name')} label={`${t('payeeName')} *`} error={act.error}><input id={id('name')} name={id('name')} value={form.name} onChange={set('name')} /></Field>
        <button type="submit" className="btn" disabled={act.busy} data-testid="con-validate"><Truncate text={label('penny', t('validate'), t('validating'))} /></button>
      </form>}
      {(c.kinds.includes('BIOMETRIC') || (c.kinds.includes('TELEMATICS') && c.provider === 'telematics_http')) && <form className="con-form" noValidate onSubmit={(e) => { e.preventDefault(); run('pull', c.type === 'biometric' ? 'biometric' : 'telematics', { since: form.since }, { [id('since')]: Number.isNaN(Date.parse(form.since)) ? t('v.since') : Date.parse(form.since) > Date.now() ? t('v.future') : null }); }}>
        <Field name={id('since')} label={`${t('since')} *`} hint={t('sinceHint')} error={act.error}><input id={id('since')} name={id('since')} value={form.since} onChange={set('since')} /></Field>
        <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="con-pull"><Truncate text={label('pull', c.type === 'biometric' ? t('pullPunches') : t('pullReadings'), t('pulling'))} /></button>
      </form>}
    </div>}
    {off && <p className="muted small">{t('enableFirst')}</p>}
    <RunResult run={result} />
  </li>;
}

function Overview() {
  const t = useT('con'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const q = useQuery({ queryKey: ['con', 'list'], queryFn: () => read('/admin/connectors'), retry: false });
  const [ex, setEx] = useState({ from: monthStart(), to: today(), companyName: '' });
  const [exRun, setExRun] = useState(null);
  const exp = useAdmAct('con');
  const file = useExport();
  if (q.isPending) return <Skeleton label={t('tab.connectors')} rows={4} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const count = (h) => d.rows.filter((c) => c.health === h).length;
  const doExport = async (e) => {
    e.preventDefault(); setExRun(null);
    if (!check(exp.setError, period(t, ex.from, ex.to, 'con-ex-from', 'con-ex-to'), summary(tf))) return;
    const r = await exp.go(() => write('/admin/connectors/accounting-export', { from: ex.from, to: ex.to, ...(ex.companyName.trim() ? { companyName: ex.companyName.trim() } : {}) }));
    if (r) setExRun(r.data); else exp.setError((x) => onFields(x, { from: 'con-ex-from', to: 'con-ex-to', companyName: 'con-ex-co' }));
  };
  return <>
    {d.rows.length > 0 && <p className="muted small" data-testid="con-scope">{t('scope', { n: d.rows.length, ok: count('HEALTHY'), down: count('DOWN'), other: d.rows.length - count('HEALTHY') - count('DOWN'), at: dateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p>}
    {!d.rows.length ? <EmptyState title={t('none')} message={t('noneBody')} action={<Link to="/admin/integrations">{t('openHub')}</Link>} /> :
      <ul className="con-cards" data-testid="con-connectors">{d.rows.map((c) => <ConnectorCard key={c.id} c={c} data={d} />)}</ul>}
    {d.canExport && <Card title={t('tally')} subtitle={t('tallySub')} testid="con-tally">
      <form className="con-form" noValidate onSubmit={doExport} aria-busy={exp.busy}>
        <FormErrors error={exp.error} labels={{ 'con-ex-from': t('from'), 'con-ex-to': t('to'), 'con-ex-co': t('tallyCompany') }} testid="con-ex-errors" />
        <Field name="con-ex-from" label={`${t('from')} *`} error={exp.error}><input id="con-ex-from" name="con-ex-from" type="date" value={ex.from} onChange={(e) => setEx({ ...ex, from: e.target.value })} /></Field>
        <Field name="con-ex-to" label={`${t('to')} *`} error={exp.error}><input id="con-ex-to" name="con-ex-to" type="date" max={today()} value={ex.to} onChange={(e) => setEx({ ...ex, to: e.target.value })} /></Field>
        <Field name="con-ex-co" label={t('tallyCompany')} error={exp.error}><input id="con-ex-co" name="con-ex-co" value={ex.companyName} onChange={(e) => setEx({ ...ex, companyName: e.target.value })} maxLength={120} /></Field>
        <p className="muted small" id="con-ex-note">{t('tallyNote')}</p>
        <button type="submit" className="btn btn-primary" disabled={exp.busy} aria-describedby="con-ex-note" data-testid="con-export"><Truncate text={exp.busy ? t('exporting') : t('export')} /></button>
      </form>
      {exRun && <><RunResult run={exRun} /><p className="small" data-testid="con-recon">{t('recon', { j: exRun.detail.journals, x: exRun.detail.exported, dr: exRun.detail.debit, cr: exRun.detail.credit })} {exRun.detail.balanced ? t('balanced') : t('unbalanced')}</p>
        {exRun.hasOutput && <div className="actions-row"><button type="button" className="btn" disabled={file.busy} onClick={() => file.get(() => downloadReport(`/api/v1/admin/connectors/runs/${exRun.id}/output`, `tally-${ex.from}-${ex.to}.xml`), t('xmlSaved', { from: ex.from, to: ex.to }))} data-testid="con-xml"><Truncate text={file.busy ? t('exporting') : t('downloadXml')} /></button></div>}
        <ExportOutcome x={file} testid="con-xml-outcome" /></>}
    </Card>}
  </>;
}

function Mappings() {
  const t = useT('con'); const tf = useT('fin');
  const l = useQuery({ queryKey: ['con', 'list'], queryFn: () => read('/admin/connectors'), retry: false });
  const q = useQuery({ queryKey: ['con', 'maps'], queryFn: () => read('/admin/connectors/mappings'), retry: false });
  const [f, setF] = useState({ connector: '', entity: 'gl_account', internal: '', external: '', reason: '' });
  const [comment, setComment] = useState({});
  const [notice, setNotice] = useState(null);
  const propose = useAdmAct('con'); const act = useAdmAct('con');
  if (q.isPending || l.isPending) return <Skeleton label={t('tab.mappings')} rows={4} />;
  if (q.error?.status === 403 || l.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async (e) => {
    e.preventDefault(); setNotice(null);
    if (!check(propose.setError, { 'con-m-int': !f.internal.trim() ? t('v.internal') : null, 'con-m-ext': !f.external.trim() ? t('v.external') : null, 'con-m-reason': f.reason.trim().length < 5 ? t('v.reason') : null }, summary(tf))) return;
    const r = await propose.go(() => write('/admin/connectors/mappings', { ...f, internal: f.internal.trim(), external: f.external.trim(), reason: f.reason.trim(), connector: f.connector || 'ACCOUNTING_EXPORT' }));
    if (r) { setF({ ...f, internal: '', external: '', reason: '' }); setNotice(t('n.proposed', { who: r.data.approver })); } else propose.setError((x) => onFields(x, { internal: 'con-m-int', external: 'con-m-ext', reason: 'con-m-reason', connector: 'con-m-conn' }));
  };
  const decide = async (m, action) => {
    const k = `con-c-${m.id}`; const c = (comment[m.id] ?? '').trim(); setNotice(null);
    const tag = (x) => act.setError(x && { ...x, at: m.id });
    if (action === 'reject' && !check(tag, { [k]: c.length < 5 ? t('v.comment') : null }, summary(tf))) return;
    const r = await act.go(() => write(`/admin/connectors/mappings/requests/${m.requestId}/act`, { action, comment: c || undefined }));
    if (r) setNotice(t(`n.${action}`, { what: `${m.internal} → ${m.external}` })); else act.setError((x) => (x ? { ...onFields(x, { comment: k }), at: m.id } : x));
  };
  const rows = q.data.rows; const pending = rows.filter((m) => m.status === 'PENDING').length;
  return <>
    {l.data?.canConfigure && <Card title={t('propose')} subtitle={t('proposeSub')} testid="con-propose">
      <form className="con-form" noValidate onSubmit={send} aria-busy={propose.busy}>
        <FormErrors error={propose.error} labels={{ 'con-m-int': t('internal'), 'con-m-ext': t('external'), 'con-m-reason': t('reason'), 'con-m-conn': t('connector') }} testid="con-m-errors" />
        <Field name="con-m-conn" label={t('connector')} error={propose.error}><select id="con-m-conn" name="con-m-conn" value={f.connector} onChange={set('connector')}><option value="">{t('accountingExport')}</option>{l.data.rows.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>
        <Field name="con-m-entity" label={t('entity')}><select value={f.entity} onChange={set('entity')}>{ENTITIES.map((k) => <option key={k} value={k}>{t(`e.${k}`)}</option>)}</select></Field>
        <Field name="con-m-int" label={`${t('internal')} *`} error={propose.error}><input id="con-m-int" name="con-m-int" value={f.internal} onChange={set('internal')} maxLength={120} /></Field>
        <Field name="con-m-ext" label={`${t('external')} *`} error={propose.error}><input id="con-m-ext" name="con-m-ext" value={f.external} onChange={set('external')} maxLength={120} /></Field>
        <Field name="con-m-reason" label={`${t('reason')} *`} error={propose.error}><input id="con-m-reason" name="con-m-reason" value={f.reason} onChange={set('reason')} maxLength={500} /></Field>
        <p className="muted small" id="con-m-note">{t('m.note')}</p>
        <button type="submit" className="btn btn-primary" disabled={propose.busy} aria-describedby="con-m-note" data-testid="con-m-send"><Truncate text={propose.busy ? t('sending') : t('send')} /></button>
      </form>
    </Card>}
    <p className="muted small" data-testid="con-m-scope">{t('m.scope', { n: rows.length, p: pending })}</p>
    <Notice text={notice} testid="con-m-notice" />
    {!rows.length ? <EmptyState title={t('noMaps')} message={t('noMapsBody')} /> :
      <ul className="con-cards" data-testid="con-maps">{rows.map((m) => { const mine = act.error?.at === m.id ? act.error : null; return <li key={m.id} className="con-card" data-testid="con-map">
        <div className="actions-row"><strong>{m.internal} → {m.external}</strong><StatusBadge status={MAP[m.status] ?? 'DRAFT'} label={t(`m.${m.status}`)} size="sm" /></div>
        <p className="muted small">{t(`e.${m.entity}`)} · {m.connector === 'ACCOUNTING_EXPORT' ? t('accountingExport') : m.connector} · {t('by', { who: m.by })}{m.approvedBy ? ` · ${t('approvedBy', { who: m.approvedBy })}` : ''}</p>
        {m.canApprove && m.status === 'PENDING' && <form className="con-decide" noValidate onSubmit={(e) => { e.preventDefault(); decide(m, 'approve'); }} aria-busy={act.busy}>
          <FormErrors error={mine} labels={{ [`con-c-${m.id}`]: t('comment') }} testid="con-act-errors" />
          <Field name={`con-c-${m.id}`} label={t('commentReject')} error={mine}><input id={`con-c-${m.id}`} name={`con-c-${m.id}`} value={comment[m.id] ?? ''} onChange={(e) => setComment({ ...comment, [m.id]: e.target.value })} /></Field>
          <ActionBar><button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="con-m-approve"><Truncate text={t('approve')} /></button>
            <button type="button" className="btn" disabled={act.busy} onClick={() => decide(m, 'reject')} data-testid="con-m-reject"><Truncate text={t('reject')} /></button></ActionBar>
        </form>}
      </li>; })}</ul>}
  </>;
}

function Runs() {
  const t = useT('con');
  const { dateTime, number } = useFormat();
  const search = useSearch();
  const status = search.get('status') ?? '';
  const q = useQuery({ queryKey: ['con', 'runs', status], queryFn: () => read(`/admin/connectors/runs${status ? `?status=${status}` : ''}`), retry: false });
  const x = useExport();
  const what = status ? t(`r.${status}`) : t('all');
  const exp = (format) => x.get(() => downloadReport(`/api/v1/admin/connectors/runs/export?format=${format}${status ? `&status=${status}` : ''}`, `sync-runs.${format}`), t('runsSaved', { n: q.data?.total ?? 0, status: what, f: format.toUpperCase() }));
  const none = !q.data?.total;
  return <>
    <div className="toolbar">
      <Field name="con-status" label={t('status')}><select value={status} onChange={(e) => go({ status: e.target.value })}><option value="">{t('all')}</option>{['SUCCEEDED', 'PARTIAL', 'FAILED', 'RUNNING'].map((s) => <option key={s} value={s}>{t(`r.${s}`)}</option>)}</select></Field>
      <button type="button" className="btn" disabled={x.busy || none} aria-describedby="con-runs-note" onClick={() => exp('xlsx')} data-testid="con-runs-xlsx"><Truncate text={x.busy ? t('exporting') : t('exportXlsx')} /></button>
      <button type="button" className="btn" disabled={x.busy || none} aria-describedby="con-runs-note" onClick={() => exp('csv')} data-testid="con-runs-csv"><Truncate text={x.busy ? t('exporting') : t('exportCsv')} /></button>
    </div>
    {q.data && <p className="muted small" id="con-runs-note" data-testid="con-runs-scope">{t('runs.scope', { shown: q.data.rows.length, n: q.data.total, status: what })}</p>}
    <ExportOutcome x={x} testid="con-runs-outcome" />
    {q.isPending ? <Skeleton label={t('tab.runs')} rows={5} /> : q.error?.status === 403 ? denied(t) : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : !q.data.rows.length
      ? <EmptyState title={status ? t('noRunsOf', { status: what }) : t('noRuns')} message={status ? t('noRunsOfBody') : t('noRunsBody')} action={<button type="button" className="btn" onClick={() => go(status ? { status: '' } : { tab: '', status: '' })}><Truncate text={status ? t('showAll') : t('tab.connectors')} /></button>} /> :
      <Card title={t('tab.runs')} count={{ shown: q.data.rows.length, total: q.data.total }} testid="con-runs">
        <ul className="con-cards">{q.data.rows.map((r) => <li key={r.id} className="con-card" data-testid="con-run">
          <div className="actions-row"><strong>{t(`k.${r.kind}`)} · {r.connector === 'ACCOUNTING_EXPORT' ? t('accountingExport') : r.connector}</strong><StatusBadge status={RUN[r.status]} label={t(`r.${r.status}`)} size="sm" /></div>
          <p className="muted small">{dateTime(r.startedAt)} · {r.by ?? '—'} · {t('records', { n: number(r.records ?? 0, { decimals: 0 }), e: number(r.errors ?? 0, { decimals: 0 }) })}</p>
          {r.problems.slice(0, 2).map((p, i) => <p key={i} className="small con-problem">{p.message}</p>)}
        </li>)}</ul>
      </Card>}
  </>;
}

export function BusinessConnectors() {
  const t = useT('con');
  const search = useSearch();
  usePageTitle(t('title'));
  const tabs = ['connectors', 'mappings', 'runs'];
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : 'connectors';
  return <section aria-labelledby="con-h" className="admin-page fin-page fin-masters adm-con" data-testid="con-page">
    <PageHeader id="con-h" title={t('title')} subtitle={t('subtitle')} />
    <div data-testid="con-tabs"><Tabs prefix="con" label={t('title')} tabs={tabs.map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => go({ tab: k === 'connectors' ? '' : k, status: '' })} /></div>
    <div id="con-panel" role="tabpanel" aria-labelledby={`con-tab-${tab}`}>
      {tab === 'connectors' && <Overview />}
      {tab === 'mappings' && <Mappings />}
      {tab === 'runs' && <Runs />}
    </div>
  </section>;
}
