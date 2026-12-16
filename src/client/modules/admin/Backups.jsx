import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from '../bi/api.js';
import { ExportOutcome, FormErrors, Tabs, check, onFields, summary, useAdmAct, useExport } from './adminParts.jsx';

// Part 29.06: Backup & DR status (overview page, UI v3 §3.4): the health checks with their alerts, the backups, the restore tests and
// quarterly drills with their reports, and production restores approved by ITADM then DIR.
// P743: the status says its scope and as-of time; each long action (backup, snapshot, drill, test, check) says it is running and then its
// outcome, or why it failed, with the way to try again; the restore request and the decisions are checked on submit with a summary that
// links to the field and keeps what was typed (no silently disabled button); a request decided elsewhere offers Reload; the lists say what
// they show, and a filter with nothing in it offers to show everything; each report says its outcome.

const read = async (path) => (await api.get(path)).data;
const send = (path, body) => api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/admin/backups${p.toString() ? `?${p}` : ''}`);
};
const BT = { VERIFIED: 'APPROVED', FAILED: 'REJECTED', RUNNING: 'IN_REVIEW', EXPIRED: 'CANCELLED' };
const TT = { PASSED: 'APPROVED', FAILED: 'REJECTED', RUNNING: 'IN_REVIEW' };
const RQ = { SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', REJECTED: 'REJECTED', EXECUTED: 'COMPLETED' };
const mb = (b) => (b == null ? '—' : `${(b / 1048576).toFixed(1)} MB`);
const Notice = ({ text, testid }) => (text ? <p role="status" className="muted small" data-testid={testid}>{text}</p> : null);

/** A long action of the page: what is running, then what it did or why it failed (with the way to run it again). */
function useJob() {
  const act = useAdmAct('bkp');
  const [job, setJob] = useState(null);
  const [done, setDone] = useState(null);
  const run = async (key, fn, said) => { setJob(key); setDone(null); const r = await act.go(fn); setJob(null); if (r) setDone({ key, text: said(r.data) }); return r; };
  return { ...act, job, done, run, again: () => act.setError(null) };
}

function Status({ s, at }) {
  const t = useT('bkp');
  const { dateTime } = useFormat();
  const j = useJob();
  const h = Object.fromEntries(s.health.map((x) => [x.code, x]));
  const backup = (type) => j.run(type, () => send('/admin/backups', { type }), (b) => t('took', { name: b.name, status: t(`bs.${b.status}`) }));
  const drill = () => j.run('drill', () => send('/admin/backups/tests', { kind: 'DRILL', note: 'Drill from the status page' }), (x) => t('drillResult', { status: t(`ts.${x.status}`), rto: Number(x.restoreMinutes).toFixed(2), rpo: Number(x.dataLossMinutes).toFixed(1) }));
  const monitor = () => j.run('monitor', () => send('/admin/backups/monitor', {}), (x) => t('checked', { raised: (x?.raised ?? []).length, resolved: (x?.resolved ?? []).length }));
  const label = (key, idle) => (j.job === key ? t(`busy.${key}`) : idle);
  return <>
    <p className="muted small" data-testid="bkp-asof">{t('asof', { at: dateTime(new Date(at).toISOString()), rpo: s.targets.rpoMinutes, rto: s.targets.rtoMinutes })}</p>
    {!s.healthy && <p role="alert" className="bkp-banner" data-testid="bkp-unhealthy">{t('unhealthy')}</p>}
    <KpiRow testid="bkp-tiles" label={t('tab.status')}>
      <KpiTile testid="bkp-k-full" kind="time" label={t('k.full')} value={h.full.value ? dateTime(h.full.value) : t('never')} tone={h.full.ok ? 'success' : 'error'}>{h.full.message}</KpiTile>
      <KpiTile testid="bkp-k-rpo" kind="time" label={t('k.rpo', { n: s.targets.rpoMinutes })} value={h.rpo.value ? dateTime(h.rpo.value) : t('never')} tone={h.rpo.ok ? 'success' : 'error'}>{h.rpo.message}</KpiTile>
      <KpiTile testid="bkp-k-offsite" label={t('k.offsite')} value={h.offsite.ok ? t('ok') : t('missing')} tone={h.offsite.ok ? 'success' : 'error'}>{h.offsite.message}</KpiTile>
      <KpiTile testid="bkp-k-drill" kind="time" label={t('k.drill', { n: s.targets.rtoMinutes })} value={s.lastDrill ? t(`ts.${s.lastDrill.status}`) : t('never')} tone={h.drill.ok ? 'success' : 'warning'} to="/admin/backups?tab=tests">{h.drill.message}</KpiTile>
    </KpiRow>
    {s.canRun ? <div className="actions-row bkp-actions" aria-busy={j.busy}>
      <button type="button" className="btn btn-primary" disabled={j.busy} onClick={() => backup('FULL')} data-testid="bkp-full"><Truncate text={label('FULL', t('backupNow'))} /></button>
      <button type="button" className="btn" disabled={j.busy} onClick={() => backup('SNAPSHOT')} data-testid="bkp-snapshot"><Truncate text={label('SNAPSHOT', t('snapshotNow'))} /></button>
      <button type="button" className="btn" disabled={j.busy} onClick={drill} data-testid="bkp-drill"><Truncate text={label('drill', t('runDrill'))} /></button>
      <button type="button" className="btn" disabled={j.busy} onClick={monitor} data-testid="bkp-monitor"><Truncate text={label('monitor', t('checkNow'))} /></button>
    </div> : <p className="muted small" data-testid="bkp-readonly">{t('readOnly')}</p>}
    {j.busy && <p className="small muted" role="status" data-testid="bkp-running">{t('running')}</p>}
    {j.error && <div role="alert" className="field-error" data-testid="bkp-failed"><p>{t('failed', { why: j.error.form ?? j.error.message ?? '' })}</p><button type="button" className="btn" onClick={j.again}><Truncate text={t('dismiss')} /></button></div>}
    {j.done?.key === 'FULL' || j.done?.key === 'SNAPSHOT' ? <p className="small" role="status" data-testid="bkp-result">{j.done.text}</p> : null}
    {j.done?.key === 'drill' && <p className="small" role="status" data-testid="bkp-drill-result">{j.done.text}</p>}
    {j.done?.key === 'monitor' && <p className="small" role="status" data-testid="bkp-monitor-result">{j.done.text}</p>}
    <Card title={t('alerts')} count={{ shown: s.alerts.length, total: s.alerts.length }} testid="bkp-alerts">{!s.alerts.length ? <p className="muted">{t('noAlerts')}</p> : <ul className="bkp-list">{s.alerts.map((a) => <li key={a.id} className="small bkp-problem">{t(`c.${a.check}`)}: {a.message} · {dateTime(a.firedAt)}</li>)}</ul>}</Card>
    <Card title={t('policy')} testid="bkp-policy">
      <p className="small">{t('retention', { d: s.retention.daily, w: s.retention.weekly, m: s.retention.monthly, y: s.retention.yearly, h: s.retention.snapshotHours })}</p>
      <p className="small">{t('targets', { rpo: s.targets.rpoMinutes, rto: s.targets.rtoMinutes, days: s.targets.drillDays })}</p>
      <p className="small">{t('where', { local: s.locations.local, offsite: s.locations.offsite })} {s.locations.keyConfigured ? t('keyOk') : t('keyDev')}</p>
    </Card>
  </>;
}

function Backups() {
  const t = useT('bkp');
  const { dateTime, number } = useFormat();
  const search = useSearch();
  const type = search.get('type') ?? '';
  const q = useQuery({ queryKey: ['bkp', 'list', type], queryFn: () => read(`/admin/backups${type ? `?type=${type}` : ''}`), retry: false });
  return <>
    <div className="toolbar"><Field name="bkp-type" label={t('type')}><select id="bkp-type" value={type} onChange={(e) => go({ type: e.target.value })}><option value="">{t('all')}</option><option value="FULL">{t('bt.FULL')}</option><option value="SNAPSHOT">{t('bt.SNAPSHOT')}</option></select></Field></div>
    {q.isPending ? <Skeleton label={t('tab.backups')} rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <p className="muted small" data-testid="bkp-list-scope">{t('list.scope', { n: number(q.data.rows.length, { decimals: 0 }), total: number(q.data.total, { decimals: 0 }), type: type ? t(`bt.${type}`) : t('all') })}</p>
      {!q.data.rows.length ? (type
        ? <EmptyState title={t('noBackupsOf', { type: t(`bt.${type}`) })} message={t('noBackupsOfBody')} action={<button type="button" className="btn" onClick={() => go({ type: '' })} data-testid="bkp-show-all"><Truncate text={t('showAll')} /></button>} />
        : <EmptyState title={t('noBackups')} message={t('noBackupsBody')} />) :
        <Card title={t('tab.backups')} count={{ shown: q.data.rows.length, total: q.data.total }} testid="bkp-backups">
          <ul className="bkp-cards">{q.data.rows.map((b) => <li key={b.id} className="bkp-card" data-testid="bkp-backup">
            <div className="actions-row"><strong>{b.name}</strong><StatusBadge status={BT[b.status]} label={t(`bs.${b.status}`)} size="sm" /></div>
            <p className="muted small">{t(`bt.${b.type}`)} · {dateTime(b.finishedAt ?? b.startedAt)} · {mb(b.sizeBytes)} · {t('rows', { n: number(b.rows ?? 0, { decimals: 0 }), t: number(b.tables ?? 0, { decimals: 0 }) })}</p>
            <p className="small">{b.encrypted ? t('encrypted') : ''}{b.offsite ? ` · ${t('offsiteCopy')}` : ''}{b.tiers.length ? ` · ${b.tiers.map((x) => t(`tier.${x}`)).join(', ')}` : ''}{b.files ? ` · ${t('filesRep', { c: b.files.copied, p: b.files.present })}` : ''}</p>
            {b.error && <p className="small bkp-problem">{b.error}</p>}
          </li>)}</ul>
        </Card>}
    </>}
  </>;
}

function Tests({ s }) {
  const t = useT('bkp');
  const { dateTime, number } = useFormat();
  const search = useSearch();
  const kind = search.get('kind') ?? '';
  const q = useQuery({ queryKey: ['bkp', 'tests', kind], queryFn: () => read(`/admin/backups/tests${kind ? `?kind=${kind}` : ''}`), retry: false });
  const j = useJob();
  const x = useExport();
  const runTest = (k) => j.run(k, () => send('/admin/backups/tests', { kind: k }), (r) => t('testResult', { kind: t(`tk.${r.kind ?? k}`), status: t(`ts.${r.status}`), rto: Number(r.restoreMinutes ?? 0).toFixed(2) }));
  return <>
    <div className="toolbar">
      <Field name="bkp-kind" label={t('kind')}><select id="bkp-kind" value={kind} onChange={(e) => go({ kind: e.target.value })}><option value="">{t('all')}</option><option value="TEST">{t('tk.TEST')}</option><option value="DRILL">{t('tk.DRILL')}</option></select></Field>
      {s.canRun && <><button type="button" className="btn" disabled={j.busy} onClick={() => runTest('TEST')} data-testid="bkp-test"><Truncate text={j.job === 'TEST' ? t('busy.test') : t('runTest')} /></button>
        <button type="button" className="btn" disabled={j.busy} onClick={() => runTest('DRILL')} data-testid="bkp-test-drill"><Truncate text={j.job === 'DRILL' ? t('busy.drill') : t('runDrill')} /></button></>}
    </div>
    {j.busy && <p className="small muted" role="status">{t('running')}</p>}
    {j.error && <div role="alert" className="field-error" data-testid="bkp-test-failed"><p>{t('failed', { why: j.error.form ?? '' })}</p><button type="button" className="btn" onClick={j.again}><Truncate text={t('dismiss')} /></button></div>}
    <Notice text={j.done?.text} testid="bkp-test-result" />
    <ExportOutcome x={x} testid="bkp-report-outcome" />
    {q.isPending ? <Skeleton label={t('tab.tests')} rows={4} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <p className="muted small" data-testid="bkp-tests-scope">{t('tests.scope', { n: number(q.data.rows.length, { decimals: 0 }), total: number(q.data.total, { decimals: 0 }), kind: kind ? t(`tk.${kind}`) : t('all') })}</p>
      {!q.data.rows.length ? (kind
        ? <EmptyState title={t('noTestsOf', { kind: t(`tk.${kind}`) })} message={t('noTestsOfBody')} action={<button type="button" className="btn" onClick={() => go({ kind: '' })} data-testid="bkp-show-all"><Truncate text={t('showAllTests')} /></button>} />
        : <EmptyState title={t('noTests')} message={t('noTestsBody')} />) :
        <Card title={t('tab.tests')} count={{ shown: q.data.rows.length, total: q.data.total }} testid="bkp-tests">
          <ul className="bkp-cards">{q.data.rows.map((y) => <li key={y.id} className="bkp-card" data-testid="bkp-testrow">
            <div className="actions-row"><strong>{t(`tk.${y.kind}`)} #{y.id}</strong><StatusBadge status={TT[y.status]} label={t(`ts.${y.status}`)} size="sm" /></div>
            <p className="muted small">{y.backup} · {dateTime(y.startedAt)} · {y.by}</p>
            <p className="small">{t('measured', { rto: Number(y.restoreMinutes ?? 0).toFixed(2), rtoT: y.rtoTarget, rpo: Number(y.dataLossMinutes ?? 0).toFixed(1), rpoT: y.rpoTarget })}</p>
            <ul className="bkp-checks">{y.checks.map((c) => <li key={c.check} className={`small${c.ok ? '' : ' bkp-problem'}`}>{c.ok ? '✓' : '✗'} {c.check}: {c.detail}</li>)}</ul>
            <button type="button" className="btn" disabled={x.busy} onClick={() => x.get(() => downloadReport(`/api/v1/admin/backups/tests/${y.id}/report?format=pdf`, `restore-test-${y.id}.pdf`), t('x.report', { kind: t(`tk.${y.kind}`), id: y.id }))} data-testid="bkp-report"><Truncate text={x.busy ? t('x.saving') : t('report')} /></button>
          </li>)}</ul>
        </Card>}
    </>}
  </>;
}

function Restores({ s }) {
  const t = useT('bkp'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const list = useQuery({ queryKey: ['bkp', 'list', 'VERIFIED'], queryFn: () => read('/admin/backups?status=VERIFIED'), retry: false });
  const [f, setF] = useState({ backupId: '', incidentRef: '', incident: '' });
  const [comment, setComment] = useState({});
  const [notice, setNotice] = useState(null);
  const ask = useAdmAct('bkp');
  const act = useAdmAct('bkp');
  const request = async () => {
    setNotice(null);
    const problems = { 'bkp-r-backup': f.backupId ? null : t('v.backup'), 'bkp-r-ref': f.incidentRef.trim().length < 3 ? t('v.ref') : null, 'bkp-r-inc': f.incident.trim().length < 5 ? t('v.incident') : null };
    if (!check(ask.setError, problems, summary(tf))) return;
    const r = await ask.go(() => send('/admin/backups/restores', { backupId: Number(f.backupId), incidentRef: f.incidentRef.trim(), incident: f.incident.trim() }));
    if (r) { setF({ backupId: '', incidentRef: '', incident: '' }); setNotice(t('n.requested', { ref: r.data.incidentRef ?? f.incidentRef.trim() })); } else ask.setError((e) => onFields(e, { backupId: 'bkp-r-backup', incidentRef: 'bkp-r-ref', incident: 'bkp-r-inc' }));
  };
  const decide = async (r, action) => {
    const fld = `bkp-c-${r.id}`; const c = (comment[r.id] ?? '').trim(); setNotice(null);
    const tag = (x) => act.setError(x && { ...x, at: r.id });
    if (action !== 'approve' && !check(tag, { [fld]: c.length < 5 ? t('v.comment') : null }, summary(tf))) return;
    const res = await act.go(() => send(`/admin/backups/restores/${r.id}/act`, { action, comment: c || undefined }));
    if (res) { setComment({ ...comment, [r.id]: '' }); setNotice(t(`n.${action}`, { ref: r.incidentRef })); } else act.setError((e) => (e ? { ...onFields(e, { comment: fld }), at: r.id } : e));
  };
  const usable = list.data?.rows ?? [];
  const labels = { 'bkp-r-backup': t('backup'), 'bkp-r-ref': t('incidentRef'), 'bkp-r-inc': t('incident') };
  return <>
    <p className="small muted">{t('restoreRule')}</p>
    <Notice text={notice} testid="bkp-r-notice" />
    {s.canRequest && <Card title={t('requestRestore')} testid="bkp-request">
      <form className="bkp-form" noValidate onSubmit={(e) => { e.preventDefault(); request(); }} aria-busy={ask.busy}>
        <FormErrors error={ask.error} labels={labels} testid="bkp-r-errors" />
        <Field name="bkp-r-backup" label={t('backup')} error={ask.error}><select id="bkp-r-backup" name="bkp-r-backup" value={f.backupId} onChange={(e) => setF({ ...f, backupId: e.target.value })}><option value="">{t('choose')}</option>{usable.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
        {list.isSuccess && !usable.length && <p className="muted small" data-testid="bkp-r-none">{t('noUsable')}</p>}
        <Field name="bkp-r-ref" label={t('incidentRef')} error={ask.error}><input id="bkp-r-ref" name="bkp-r-ref" value={f.incidentRef} onChange={(e) => setF({ ...f, incidentRef: e.target.value })} maxLength={60} /></Field>
        <Field name="bkp-r-inc" label={t('incident')} error={ask.error}><input id="bkp-r-inc" name="bkp-r-inc" value={f.incident} onChange={(e) => setF({ ...f, incident: e.target.value })} maxLength={500} /></Field>
        <p className="muted small" id="bkp-r-note">{t('requestNote')}</p>
        <button type="submit" className="btn btn-primary" disabled={ask.busy} aria-describedby="bkp-r-note" data-testid="bkp-r-send"><Truncate text={ask.busy ? t('sending') : t('send')} /></button>
      </form>
    </Card>}
    <p className="muted small" data-testid="bkp-r-scope">{t('r.scope', { n: s.requests.length })}</p>
    {!s.requests.length ? <EmptyState title={t('noRequests')} message={t('noRequestsBody')} /> : <ul className="bkp-cards" data-testid="bkp-requests">{s.requests.map((r) => { const mine = act.error?.at === r.id ? act.error : null; return <li key={r.id} className="bkp-card" data-testid="bkp-request-card">
      <div className="actions-row"><strong>{r.incidentRef} · {r.backup}</strong><StatusBadge status={RQ[r.status]} label={t(`rs.${r.status}`)} size="sm" /></div>
      <p className="small">{r.incident}</p><p className="muted small">{r.by}{r.approvedBy ? ` · ${t('approvedBy', { who: r.approvedBy })}` : ''}{r.executedAt ? ` · ${t('executed', { at: dateTime(r.executedAt), who: r.executedBy })}` : ''}</p>
      {r.command && <p className="small">{t('operator')} <code className="bkp-code">{r.command}</code></p>}
      {r.canDecide && <form className="bkp-form" noValidate onSubmit={(e) => { e.preventDefault(); decide(r, 'approve'); }} aria-busy={act.busy}>
        <FormErrors error={mine} labels={{ [`bkp-c-${r.id}`]: t('comment') }} testid="bkp-act-errors"
          action={mine?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="bkp-reload"><Truncate text={t('reload')} /></button> : null} />
        <Field name={`bkp-c-${r.id}`} label={t('comment')} error={mine}><input id={`bkp-c-${r.id}`} name={`bkp-c-${r.id}`} value={comment[r.id] ?? ''} onChange={(e) => setComment({ ...comment, [r.id]: e.target.value })} maxLength={500} /></Field>
        <p className="muted small" id={`bkp-act-note-${r.id}`}>{t('decideNote')}</p>
        <ActionBar><button type="submit" className="btn btn-primary" disabled={act.busy} aria-describedby={`bkp-act-note-${r.id}`} data-testid="bkp-approve"><Truncate text={t('approve')} /></button>
          <button type="button" className="btn" disabled={act.busy} onClick={() => decide(r, 'reject')} data-testid="bkp-reject"><Truncate text={t('reject')} /></button></ActionBar>
      </form>}
    </li>; })}</ul>}
  </>;
}

export function BackupDr() {
  const t = useT('bkp');
  const search = useSearch();
  usePageTitle(t('title'));
  const q = useQuery({ queryKey: ['bkp', 'status'], queryFn: () => read('/admin/backups/status'), retry: false });
  const tabs = ['status', 'backups', 'tests', 'restores'];
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : 'status';
  return <section aria-labelledby="bkp-h" data-testid="bkp-page" className="admin-page fin-page fin-masters adm-bkp">
    <PageHeader id="bkp-h" title={t('title')} subtitle={t('subtitle')} />
    <div data-testid="bkp-tabs"><Tabs prefix="bkp" label={t('title')} tabs={tabs.map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => go({ tab: k === 'status' ? '' : k, type: '', kind: '' })} /></div>
    <div id="bkp-panel" role="tabpanel" aria-labelledby={`bkp-tab-${tab}`}>
      {q.isPending ? <Skeleton label={t('title')} rows={6} /> : q.error?.status === 403 ? <NoPermission what={t('title')} permission="adm.backup.view" /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
        {tab === 'status' && <Status s={q.data} at={q.dataUpdatedAt} />}
        {tab === 'backups' && <Backups />}
        {tab === 'tests' && <Tests s={q.data} />}
        {tab === 'restores' && <Restores s={q.data} />}
      </>}
    </div>
  </section>;
}
