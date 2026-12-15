import Truncate from '../../platform/design/Truncate.jsx';
import ReportTable from './ReportTable.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { useSession } from '../core/api/index.js';
import { Field, Link, can, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from '../bi/api.js';
import { ExportOutcome, FormErrors, Tabs, check, onFields, summary, useAdmAct, useExport } from './adminParts.jsx';

// Part 29.01: the Enterprise Control Center (overview page, UI v3 §3.4) with the admin change approvals (worklist), the configuration
// export/import with its diff (form) and the company onboarding checklist (wizard). Every configuration change is a request a checker
// approves (BR-01); the emergency controls act at once and are ratified within 24 hours. P738: the figures say their scope and as-of time
// and have an exact-value table; every decision and form is checked on submit with a summary (no silently disabled button), keeps what was
// typed, offers a reload when the record changed elsewhere, and says what it did.

const read = async (path) => (await api.get(path)).data;
const write = (path, body) => api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/admin/control${p.toString() ? `?${p}` : ''}`);
};
const ST = { SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', REJECTED: 'REJECTED', RETURNED: 'RETURNED', WITHDRAWN: 'CANCELLED' };
const TONE = { error: 'error', warning: 'warning', success: 'success' };
const denied = (t) => <NoPermission what={t('title')} permission="adm.control.view" />;
const Notice = ({ text, testid }) => (text ? <p role="status" className="muted small" data-testid={testid}>{text}</p> : null);

function Dashboard() {
  const t = useT('adm');
  const { number, dateTime } = useFormat();
  const q = useQuery({ queryKey: ['adm', 'dash'], queryFn: () => read('/admin/dashboard'), retry: false });
  const [table, setTable] = useState(false);
  if (q.isPending) return <Skeleton label={t('tab.dashboard')} rows={6} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const by = Object.fromEntries(d.metrics.map((m) => [m.key, m]));
  const tone = (m) => (m.value ? TONE[m.tone] ?? 'warning' : 'success');
  const shown = (m) => (m.key === 'backup' ? (m.lastStatus ? t(`b.${m.lastStatus}`) : t('b.none')) : number(m.value, { decimals: 0 }));
  const note = (m) => (m.key === 'approvals' ? t('mine', { n: d.myApprovals }) : m.key === 'backup' ? (m.lastAt ? dateTime(m.lastAt) : t('b.noneBody')) : m.key === 'ai' ? t('aiCost', { cost: m.costRupees }) : m.never ? t('never') : t(`h.${m.key}`));
  return <>
    {d.readOnly && <p role="alert" className="adm-banner" data-testid="adm-readonly">{t('readOnlyOn')}</p>}
    <p className="muted small" data-testid="adm-asof">{t('dash.scope', { env: d.environment, at: dateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p>
    <KpiRow testid="adm-tiles" label={t('tab.dashboard')}>
      <KpiTile testid="adm-approvals" label={t('m.approvals')} value={number(by.approvals.value, { decimals: 0 })} tone={by.approvals.value ? 'warning' : 'success'} to={by.approvals.drill}>{note(by.approvals)}</KpiTile>
      {d.metrics.filter((m) => m.key !== 'approvals').map((m) => <KpiTile key={m.key} testid={`adm-m-${m.key}`} label={t(`m.${m.key}`)} value={shown(m)}
        tone={m.key === 'ai' ? 'neutral' : tone(m)} to={m.drill}>{note(m)}</KpiTile>)}
    </KpiRow>
    <div className="actions-row"><button type="button" className="btn" aria-expanded={table} aria-controls="adm-metrics" onClick={() => setTable(!table)} data-testid="adm-table-toggle"><Truncate text={table ? t('dash.hideTable') : t('dash.showTable')} /></button></div>
    {table && <ReportTable title={t('dash.table')} id="adm-metrics" data-testid="adm-metrics" rows={d.metrics} columns={[
        { key: 'key', label: t('dash.figure'), value: m => t(`m.${m.key}`) },
        { key: 'value', label: t('dash.value'), type: 'number', value: m => m.key === 'backup' ? null : m.value },
        { key: 'note', label: t('dash.counts'), value: note },
        { key: 'open', label: t('dash.open'), sortable: false, filterable: false },
      ]}>
        {(m) => <tr key={m.key} data-key={m.key}><th scope="row">{t(`m.${m.key}`)}</th><td className="num" data-label={t('dash.value')}>{shown(m)}</td><td data-label={t('dash.counts')}>{note(m)}</td><td data-label={t('dash.open')}>{m.drill ? <Link to={m.drill}>{t('dash.see', { what: t(`m.${m.key}`) })}</Link> : '—'}</td></tr>}
      </ReportTable>}
    <p className="muted small">{t('env', { env: d.environment })}</p>
  </>;
}

function Approvals() {
  const t = useT('adm'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const status = new URLSearchParams(window.location.search).get('status') ?? 'SUBMITTED';
  const q = useQuery({ queryKey: ['adm', 'changes', status], queryFn: () => read(`/admin/changes?status=${status}`), retry: false });
  const [comment, setComment] = useState({});
  const [notice, setNotice] = useState(null);
  const act = useAdmAct('adm');
  if (q.isPending) return <Skeleton label={t('tab.approvals')} rows={4} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const decide = async (r, action) => {
    const f = `adm-c-${r.id}`; const c = (comment[r.id] ?? '').trim(); setNotice(null);
    const tag = (x) => act.setError(x && { ...x, at: r.id });
    if (action !== 'approve' && !check(tag, { [f]: c.length < 5 ? t('v.comment') : null }, summary(tf))) return;
    const res = await act.go(() => write(`/admin/changes/${r.id}/act`, { action, comment: c || undefined, version: r.version }));
    if (res) { setNotice(t(`n.${action}`, { title: r.title })); setComment({ ...comment, [r.id]: '' }); } else act.setError((e) => (e ? { ...onFields(e, { comment: f }), at: r.id } : e));
  };
  const rows = q.data.rows;
  return <>
    <div className="toolbar"><Field name="adm-status" label={t('status')}><select value={status} onChange={(e) => go({ status: e.target.value === 'SUBMITTED' ? '' : e.target.value })}>{['SUBMITTED', 'APPROVED', 'REJECTED', 'RETURNED'].map((s) => <option key={s} value={s}>{t(`s.${s}`)}</option>)}</select></Field></div>
    <p className="muted small" data-testid="adm-scope">{t('ap.scope', { n: rows.length, status: t(`s.${status}`) })}</p>
    <Notice text={notice} testid="adm-notice" />
    {!rows.length ? <EmptyState title={t('noRequests')} message={t('noRequestsBody')} action={<button type="button" className="btn" onClick={() => go({ tab: 'change', status: '' })}><Truncate text={t('raise')} /></button>} /> :
      <ul className="adm-cards" data-testid="adm-requests">{rows.map((r) => { const mine = act.error?.at === r.id ? act.error : null; return <li key={r.id} className="adm-card" data-testid="adm-request">
        <div className="actions-row"><strong>{r.title}</strong><StatusBadge status={ST[r.status]} label={t(`s.${r.status}`)} size="sm" /></div>
        <p className="muted small">{t('by', { by: r.requestedBy, at: dateTime(r.requestedAt) })} · {t('chain', { chain: r.chain.join(' → '), step: r.currentStep })}</p>
        <p className="small">{r.reason}</p>
        {r.steps?.filter((s) => s.decision).map((s) => <p key={`${s.stepNo}-${s.decidedAt}`} className="muted small">{t('decided', { role: s.role, who: s.decidedBy, d: t(`d.${s.decision}`) })}{s.comment ? `: ${s.comment}` : ''}</p>)}
        {r.canDecide && <form className="adm-decide" noValidate onSubmit={(e) => { e.preventDefault(); decide(r, 'approve'); }} aria-busy={act.busy}>
          <FormErrors error={mine} labels={{ [`adm-c-${r.id}`]: t('comment') }} testid="adm-act-errors"
            action={mine?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="adm-reload"><Truncate text={t('reload')} /></button> : null} />
          <Field name={`adm-c-${r.id}`} label={t('comment')} error={mine}><input id={`adm-c-${r.id}`} name={`adm-c-${r.id}`} value={comment[r.id] ?? ''} onChange={(e) => setComment({ ...comment, [r.id]: e.target.value })} /></Field>
          <p className="muted small" id={`adm-act-note-${r.id}`}>{t('ap.note')}</p>
          <div className="actions-row adm-actions"><button type="submit" className="btn btn-primary" disabled={act.busy} aria-describedby={`adm-act-note-${r.id}`} data-testid="adm-approve"><Truncate text={t('approve')} /></button>
            <button type="button" className="btn" disabled={act.busy} onClick={() => decide(r, 'return')} data-testid="adm-return"><Truncate text={t('return')} /></button>
            <button type="button" className="btn" disabled={act.busy} onClick={() => decide(r, 'reject')} data-testid="adm-reject"><Truncate text={t('reject')} /></button></div>
        </form>}
      </li>; })}</ul>}
  </>;
}

const P360_TABS = ['overview', 'time', 'cost', 'resources', 'quality_hse', 'commercial', 'documents', 'activity']; // the tabs of Project 360 (proj/constants.js)

function Change() {
  const t = useT('adm'); const tf = useT('fin');
  const q = useQuery({ queryKey: ['adm', 'areas'], queryFn: () => read('/admin/areas'), retry: false });
  const [f, setF] = useState({ area: 'FEATURE_FLAG', key: '', value: '', reason: '' });
  const [lay, setLay] = useState({ visible: true, tab: 'overview', slot: 'main', sort: '100' }); // a Project 360 slot (D-432)
  const [sent, setSent] = useState(null);
  const act = useAdmAct('adm');
  const layoutText = (v) => (!v ? '—' : v.visible ? t('p360.shown', { tab: v.tab, slot: t(`p360.${v.slot}`), sort: v.sort }) : t('p360.hidden'));
  if (q.isPending) return <Skeleton label={t('tab.change')} rows={4} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const list = q.data[f.area]; const cur = list.find((x) => x.key === f.key);
  const p360 = f.area === 'P360_LAYOUT'; const flag = f.area === 'FEATURE_FLAG';
  const labels = { 'adm-key': t('key'), 'adm-value': t('newValue'), 'adm-p360-sort': t('p360.sort'), 'adm-reason': t('reason') };
  const submit = async (e) => {
    e.preventDefault(); setSent(null);
    const sort = Number(lay.sort);
    if (!check(act.setError, {
      'adm-key': !f.key.trim() ? t('v.key') : !cur ? t('v.keyUnknown', { area: t(`a.${f.area}`) }) : null,
      'adm-value': !p360 && f.value.trim() === '' ? t('v.value') : null,
      'adm-p360-sort': p360 && !(Number.isInteger(sort) && sort >= 0 && sort <= 999 && lay.sort.trim() !== '') ? t('v.sort') : null,
      'adm-reason': f.reason.trim().length < 5 ? t('v.reason') : null,
    }, summary(tf))) return;
    const r = await act.go(() => write('/admin/changes', { area: f.area, key: f.key.trim(), value: flag ? f.value === 'true' : p360 ? { ...lay, sort } : f.value, reason: f.reason.trim() }));
    if (r) { setSent(r.data); setF({ ...f, key: '', value: '', reason: '' }); } else act.setError((x) => onFields(x, { key: 'adm-key', value: 'adm-value', reason: 'adm-reason' }));
  };
  return <Card title={t('tab.change')} subtitle={t('changeSub')} testid="adm-change">
    <form className="form-grid" noValidate onSubmit={submit} aria-busy={act.busy}>
      <FormErrors error={act.error} labels={labels} testid="adm-change-errors" />
      <Field name="adm-area" label={`${t('area')} *`}><select value={f.area} onChange={(e) => setF({ ...f, area: e.target.value, key: '', value: '' })}>{Object.keys(q.data).map((a) => <option key={a} value={a}>{t(`a.${a}`)}</option>)}</select></Field>
      <Field name="adm-key" label={`${t('key')} *`} error={act.error}><input id="adm-key" name="adm-key" list="adm-keys" value={f.key} onChange={(e) => { const k = e.target.value; setF({ ...f, key: k }); const c = list.find((x) => x.key === k); if (p360 && c?.value) setLay({ ...c.value, sort: String(c.value.sort) }); }} /><datalist id="adm-keys">{list.map((x) => <option key={x.key} value={x.key} />)}</datalist></Field>
      {cur && <p className="muted small" data-testid="adm-current">{t('current', { v: p360 ? layoutText(cur.value) : String(cur.value) })}{cur.description ? ` · ${cur.description}` : ''}</p>}
      {p360 ? <>
        <Field name="adm-p360-visible" label={t('p360.visible')}><input type="checkbox" checked={lay.visible} onChange={(e) => setLay({ ...lay, visible: e.target.checked })} data-testid="adm-p360-visible" /></Field>
        <Field name="adm-p360-tab" label={`${t('p360.tab')} *`}><select value={lay.tab} onChange={(e) => setLay({ ...lay, tab: e.target.value })}>{P360_TABS.map((x) => <option key={x} value={x}>{x.replace('_', ' & ')}</option>)}</select></Field>
        <Field name="adm-p360-slot" label={`${t('p360.slot')} *`}><select value={lay.slot} onChange={(e) => setLay({ ...lay, slot: e.target.value })}><option value="main">{t('p360.main')}</option><option value="side">{t('p360.side')}</option></select></Field>
        <Field name="adm-p360-sort" label={`${t('p360.sort')} *`} error={act.error}><input id="adm-p360-sort" name="adm-p360-sort" type="number" min={0} max={999} step={1} inputMode="numeric" value={lay.sort} onChange={(e) => setLay({ ...lay, sort: e.target.value })} /></Field>
      </>
      : flag ? <Field name="adm-value" label={`${t('newValue')} *`} error={act.error}><select id="adm-value" name="adm-value" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })}><option value="">{t('choose')}</option><option value="true">{t('on')}</option><option value="false">{t('off')}</option></select></Field>
        : <Field name="adm-value" label={`${t('newValue')} *`} error={act.error}><input id="adm-value" name="adm-value" value={f.value} inputMode={['integer', 'decimal'].includes(cur?.type) ? 'decimal' : 'text'} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>}
      <Field name="adm-reason" label={`${t('reason')} *`} error={act.error}><input id="adm-reason" name="adm-reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      <p className="muted small" id="adm-change-note">{t('changeNote')}</p>
      <ActionBar><button type="submit" className="btn btn-primary" disabled={act.busy} aria-describedby="adm-change-note" data-testid="adm-submit-change"><Truncate text={act.busy ? t('sending') : t('send')} /></button></ActionBar>
      {sent && <p role="status" data-testid="adm-sent">{t('sent', { chain: sent.chain.join(' → ') })}</p>}
    </form>
  </Card>;
}

function Emergency() {
  const t = useT('adm'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const q = useQuery({ queryKey: ['adm', 'emergency'], queryFn: () => read('/admin/emergency'), retry: false });
  const [why, setWhy] = useState(''); const [flag, setFlag] = useState('');
  const [notice, setNotice] = useState(null);
  const act = useAdmAct('adm');
  if (q.isPending) return <Skeleton label={t('tab.emergency')} rows={4} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const e = q.data;
  const run = async (path, body, done, more = {}) => {
    setNotice(null);
    if (!check(act.setError, { 'adm-why': why.trim().length < 5 ? t('v.reason') : null, ...more }, summary(tf))) return;
    const r = await act.go(() => write(`/admin/emergency/${path}`, { ...body, reason: why.trim() }));
    if (r) { setWhy(''); setFlag(''); setNotice(done); } else act.setError((x) => onFields(x, { reason: 'adm-why', key: 'adm-flag' }));
  };
  return <>
    <Card title={t('tab.emergency')} subtitle={t('emergencySub')} testid="adm-emergency">
      <p><StatusBadge status={e.readOnly ? 'REJECTED' : 'APPROVED'} label={e.readOnly ? t('roOn', { by: e.readOnlyBy }) : t('roOff')} /></p>
      <Notice text={notice} testid="adm-em-notice" />
      {e.canExecute ? <form className="form-grid" noValidate onSubmit={(x) => { x.preventDefault(); run('read-only', { on: !e.readOnly }, e.readOnly ? t('n.roEnded') : t('n.roStarted')); }} aria-busy={act.busy}>
        <FormErrors error={act.error} labels={{ 'adm-why': t('reason'), 'adm-flag': t('killFlag') }} testid="adm-em-errors" />
        <Field name="adm-why" label={`${t('reason')} *`} hint={t('em.hint')} error={act.error}><input id="adm-why" name="adm-why" value={why} onChange={(x) => setWhy(x.target.value)} /></Field>
        <div className="actions-row adm-actions">
          <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="adm-ro"><Truncate text={e.readOnly ? t('roEnd') : t('roStart')} /></button>
          <button type="button" className="btn" disabled={act.busy} onClick={() => run('force-logout', {}, t('n.loggedOut'))} data-testid="adm-logout"><Truncate text={t('logout')} /></button>
        </div>
        <Field name="adm-flag" label={t('killFlag')} error={act.error}><input id="adm-flag" name="adm-flag" value={flag} placeholder={t('control.ffModulePnnnn')} onChange={(x) => setFlag(x.target.value)} /></Field>
        <div className="actions-row adm-actions"><button type="button" className="btn" disabled={act.busy} onClick={() => run('kill', { key: flag.trim() }, t('n.killed', { key: flag.trim() }), { 'adm-flag': !/^ff\.[a-z0-9_.-]+$/i.test(flag.trim()) ? t('v.flag') : null })} data-testid="adm-kill"><Truncate text={t('kill')} /></button></div>
      </form> : <p className="muted small" data-testid="adm-em-readonly">{t('em.viewOnly')}</p>}
    </Card>
    <Card title={t('actions')} testid="adm-actions">
      {!e.actions.length ? <p className="muted">{t('noActions')}</p> : <><p className="muted small" data-testid="adm-em-count">{t('em.count', { n: e.actions.length, open: e.actions.filter((a) => a.status !== 'RATIFIED').length })}</p><ul className="adm-cards">{e.actions.map((a) => <li key={a.id} className="adm-card">
        <div className="actions-row"><strong>{t(`e.${a.action}`)}</strong><StatusBadge status={a.status === 'RATIFIED' ? 'APPROVED' : a.overdue ? 'REJECTED' : 'AT_RISK'} label={a.status === 'RATIFIED' ? t('ratified', { by: a.ratifiedBy }) : a.overdue ? t('overdue') : t('ratifyBy', { at: dateTime(a.ratifyDue) })} size="sm" /></div>
        <p className="muted small">{a.by} · {dateTime(a.at)} · {a.reason}</p>
      </li>)}</ul></>}
    </Card>
  </>;
}

function Snapshots() {
  const t = useT('adm'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const cache = useQueryClient();
  const q = useQuery({ queryKey: ['adm', 'snapshots'], queryFn: () => read('/admin/snapshots'), retry: false });
  const [note, setNote] = useState(''); const [file, setFile] = useState(undefined); const [pick, setPick] = useState([]); const [why, setWhy] = useState('');
  const [diff, setDiff] = useState(null); const [notice, setNotice] = useState(null); const [imported, setImported] = useState(null);
  const take = useAdmAct('adm'); const cmp = useAdmAct([]); const imp = useAdmAct('adm');
  const x = useExport();
  const load = async (e) => {
    const f = e.target.files?.[0]; setDiff(null); setPick([]); setImported(null); if (!f) return;
    let parsed; try { parsed = JSON.parse(await f.text()); } catch { setFile(null); return; }
    setFile(parsed);
    const r = await cmp.go(async () => (await api.post('/admin/snapshots/diff', { file: parsed })).data);
    if (r) setDiff(r);
  };
  if (q.isPending) return <Skeleton label={t('tab.snapshots')} rows={4} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = diff;
  const doTake = async () => { setNotice(null); const r = await take.go(() => write('/admin/snapshots', { note: note.trim() || undefined })); if (r) { setNote(''); setNotice(t('n.taken')); await cache.invalidateQueries({ queryKey: ['adm', 'snapshots'] }); } };
  const doImport = async (e) => {
    e.preventDefault(); setImported(null);
    if (!check(imp.setError, { 'adm-imp-why': why.trim().length < 5 ? t('v.reason') : null }, summary(tf))) return;
    const r = await imp.go(() => write('/admin/snapshots/import', { file, keys: pick, reason: why.trim() }));
    if (r) { setPick([]); setWhy(''); setImported(r.data.length); } else imp.setError((y) => onFields(y, { reason: 'adm-imp-why' }));
  };
  return <>
    <Card title={t('takeTitle')} subtitle={t('takeSub')} testid="adm-take">
      <div className="form-grid"><Field name="adm-note" label={t('note')}><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="actions-row adm-actions"><button type="button" className="btn btn-primary" onClick={doTake} disabled={take.busy} data-testid="adm-take-btn"><Truncate text={take.busy ? t('taking') : t('take')} /></button></div></div>
      <FormErrors error={take.error} testid="adm-take-errors" />
      <Notice text={notice} testid="adm-take-notice" />
      {!q.data.length ? <p className="muted">{t('noSnapshots')}</p> : <>
        <p className="muted small" id="adm-export-note">{t('snap.exportNote', { n: q.data.length })}</p>
        <ul className="adm-cards" data-testid="adm-snapshots">{q.data.map((s) => <li key={s.id} className="adm-card">
          <div className="actions-row"><strong>{s.environment} · {dateTime(s.takenAt)}</strong><button type="button" className="btn" aria-describedby="adm-export-note" disabled={x.busy} onClick={() => x.get(() => downloadReport(`/api/v1/admin/snapshots/${s.id}/export`, `config-${s.environment}.json`), t('snap.exported', { env: s.environment, at: dateTime(s.takenAt) }))} data-testid="adm-export"><Truncate text={x.busy ? t('exporting') : t('export')} /></button></div>
          <p className="muted small">{s.note ?? ''} <code>{s.checksum.slice(0, 12)}</code></p></li>)}</ul>
        <ExportOutcome x={x} testid="adm-export-outcome" />
      </>}
    </Card>
    <Card title={t('diffTitle')} subtitle={t('diffSub')} testid="adm-diff">
      <Field name="adm-file" label={t('file')}><input type="file" accept="application/json,.json" onChange={load} data-testid="adm-file" /></Field>
      {file === null && <p role="alert" className="field-error" data-testid="adm-bad-file">{t('badFile')}</p>}
      {cmp.busy && <p role="status" className="muted small">{t('comparing')}</p>}
      <FormErrors error={cmp.error} testid="adm-diff-errors" />
      {d && <>
        <p className="muted small" data-testid="adm-diff-summary">{t('diffSummary', { from: d.from.environment, at: dateTime(d.from.takenAt), to: d.to.environment, n: d.differences.length })}</p>
        {!d.differences.length ? <p>{t('same')}</p> : <ReportTable title={t('diffTitle')} data-testid="adm-diff-table" rows={d.differences} columns={[
          { key: 'pick', label: t('pick'), sortable: false, filterable: false },
          { key: 'area', label: t('area'), value: y => t(`a.${y.area}`) },
          { key: 'key', label: t('key') },
          { key: 'current', label: t('here') },
          { key: 'incoming', label: t('there') },
          { key: 'change', label: t('change'), value: y => t(`c.${y.change}`) },
        ]}>
        {(y) => { const k = `${y.area}:${y.key}`; return <tr key={k} data-testid="adm-diff-row">
            <td data-label={t('pick')}>{y.canApply ? <input type="checkbox" aria-label={t('pickOne', { key: y.key })} checked={pick.includes(k)} onChange={(e) => setPick(e.target.checked ? [...pick, k] : pick.filter((p) => p !== k))} /> : '—'}</td>
            <td data-label={t('area')}>{t(`a.${y.area}`)}</td><td data-label={t('key')}><code>{y.key}</code></td><td data-label={t('here')}>{y.current ?? '—'}</td><td data-label={t('there')}>{y.incoming ?? '—'}</td><td data-label={t('change')}>{t(`c.${y.change}`)}</td></tr>; }}
      </ReportTable>}
        {pick.length > 0 && <form className="form-grid" noValidate onSubmit={doImport} aria-busy={imp.busy}>
          <FormErrors error={imp.error} labels={{ 'adm-imp-why': t('reason') }} testid="adm-imp-errors" />
          <Field name="adm-imp-why" label={`${t('reason')} *`} error={imp.error}><input id="adm-imp-why" name="adm-imp-why" value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
          <ActionBar><button type="submit" className="btn btn-primary" disabled={imp.busy} data-testid="adm-import"><Truncate text={t('importN', { n: pick.length })} /></button></ActionBar></form>}
        {imported != null && <p role="status" data-testid="adm-imported">{t('imported', { n: imported })}</p>}
      </>}
    </Card>
  </>;
}

function Onboarding() {
  const t = useT('adm');
  const q = useQuery({ queryKey: ['adm', 'onboarding'], queryFn: () => read('/admin/onboarding'), retry: false });
  if (q.isPending) return <Skeleton label={t('tab.onboarding')} rows={4} />;
  if (q.error?.status === 403) return <NoPermission what={t('tab.onboarding')} permission="adm.onboarding.run" />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const o = q.data;
  return <Card title={t('obTitle', { company: o.company.name })} subtitle={t('obSub', { done: o.done, total: o.total })} testid="adm-onboarding">
    <ol className="adm-steps">{o.steps.map((s, i) => <li key={s.key} data-testid="adm-step" data-done={s.done}>
      <span className="adm-step-no" aria-hidden="true">{i + 1}</span><div><strong>{t(`ob.${s.key}`)}</strong> <StatusBadge status={s.done ? 'APPROVED' : 'DRAFT'} label={s.done ? t('done') : t('todo')} size="sm" />
        <div className="muted small">{t(`obh.${s.key}`)}{s.detail != null && s.done ? ` · ${s.detail}` : ''}</div><Link to={s.route}>{s.done ? t('review') : t('start')}</Link></div></li>)}</ol>
  </Card>;
}

function Catalogue() {
  const t = useT('adm');
  const { dateTime } = useFormat();
  const [qText, setQ] = useState('');
  const term = qText.trim();
  const q = useQuery({ queryKey: ['adm', 'cat', term.length >= 2 ? term : ''], queryFn: () => read(`/admin/catalogue${term.length >= 2 ? `?q=${encodeURIComponent(term)}` : ''}`), retry: false });
  return <>
    <Field name="adm-q" label={t('searchPages')} hint={t('cat.hint')}><input type="search" inputMode="search" value={qText} onChange={(e) => setQ(e.target.value)} /></Field>
    {term.length === 1 && <p className="muted small" role="status" data-testid="adm-cat-short">{t('cat.short')}</p>}
    {q.isPending ? <Skeleton label={t('tab.pages')} rows={4} /> : q.error?.status === 403 ? denied(t) : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <p className="muted small" data-testid="adm-cat-scope">{term.length >= 2 ? t('cat.found', { n: q.data.pages.length, term }) : t('cat.all', { n: q.data.pages.length })}</p>
      <Card title={t('tab.pages')} count={{ shown: q.data.pages.length, total: q.data.pages.length }} testid="adm-pages">
        {!q.data.pages.length ? <p className="muted">{t('noPages')}</p> : <ul className="adm-links">{q.data.pages.map((p) => <li key={p.code}><Link to={p.route}>{p.label}</Link></li>)}</ul>}
      </Card>
      <Card title={t('history')} testid="adm-history">
        {!q.data.recent.length ? <p className="muted">{t('noHistory')}</p> : <ul className="adm-cards">{q.data.recent.map((r) => <li key={r.id} className="adm-card"><div className="actions-row"><strong>{r.title}</strong><StatusBadge status={ST[r.status] ?? 'DRAFT'} label={t(`s.${r.status}`)} size="sm" /></div><p className="muted small">{r.by} · {dateTime(r.at)}</p></li>)}</ul>}
      </Card>
    </>}
  </>;
}

export function ControlCenter() {
  const t = useT('adm');
  const session = useSession();
  const search = useSearch();
  usePageTitle(t('title'));
  const tabs = ['dashboard', 'approvals', ...(can(session.data, 'adm.change.create') ? ['change'] : []), 'emergency', ...(can(session.data, 'adm.snapshot.manage') ? ['snapshots'] : []), ...(can(session.data, 'adm.onboarding.run') ? ['onboarding'] : []), 'pages'];
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : 'dashboard';
  return <section aria-labelledby="adm-h" className="admin-page fin-page fin-masters adm-cc" data-testid="adm-page">
    <PageHeader id="adm-h" title={t('title')} subtitle={t('subtitle')} />
    <div data-testid="adm-tabs"><Tabs prefix="adm" label={t('title')} tabs={tabs.map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => go({ tab: k === 'dashboard' ? '' : k, status: '' })} /></div>
    <div id="adm-panel" role="tabpanel" aria-labelledby={`adm-tab-${tab}`}>
      {tab === 'dashboard' && <Dashboard />}
      {tab === 'approvals' && <Approvals />}
      {tab === 'change' && <Change />}
      {tab === 'emergency' && <Emergency />}
      {tab === 'snapshots' && <Snapshots />}
      {tab === 'onboarding' && <Onboarding />}
      {tab === 'pages' && <Catalogue />}
    </div>
  </section>;
}
