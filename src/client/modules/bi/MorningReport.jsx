import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { Card, CardGrid, Section } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { useSession } from '../core/api/index.js';
import { Field, Link, Pager, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from './api.js';
import { FormErrors, check, summary, useAct } from './biParts.jsx';

// Part 27.05: the morning management report (analytical report, UI v3 §3.5). The report is drawn from its stored snapshot (BR-01): the summary,
// the exceptions, then a card for each section with its key figures and the records behind them (cards on a phone). Pill tabs give the archive
// and the settings (maker-checker). Every figure comes from GET /bi/morning-reports.
// P725: a figure the snapshot does not hold is a dash, not ₹0; a day whose report cannot be made yet (before its cut-off, in the future) is said
// at the date field with the way back; a report that is not the person's is said as missing; the export and the check say what they did; the
// settings check what the server checks in a summary and keep what was typed; each waiting change has its own comment; a change decided by
// someone else meanwhile offers Reload.
// P726 (the archive at /bi/morning-reports): a date in the address that is not on the calendar, or a range that ends before it starts, is said at
// its field before asking; one the server refuses is said the same way; the table's total row counts the reports and adds up their exceptions.
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/; // the shape; realDay is the calendar too
const realDay = (v) => { const ms = DAY.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN; return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === v; };

const TABS = ['report', 'archive', 'settings'];
const SECTION_ORDER = ['tower', 'progress', 'attendance', 'stock', 'receivables', 'payables', 'approvals', 'tasks', 'risks', 'incidents'];
const read = async (path) => (await api.get(path)).data;
const write = (path, body) => api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const go = (patch, base = '/bi/morning-report') => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`${base}${p.toString() ? `?${p}` : ''}`);
};

function Table({ columns, rows, testid, label }) {
  if (!rows?.length) return null;
  return <div className="table-scroll" role="region" aria-label={label} tabIndex={0}><table className="data-table" data-testid={testid}>
    <thead><tr>{columns.map(([, l]) => <th key={l} scope="col">{l}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{columns.map(([render, l], ci) => <td key={l} data-label={l}>{ci === 0 && r.route ? <Link to={r.route}>{render(r)}</Link> : render(r)}</td>)}</tr>)}</tbody>
  </table></div>;
}

function Sections({ sections }) {
  const t = useT('mr');
  const { money, number, dateTime } = useFormat();
  // a figure the snapshot does not hold (null) is not a measured zero: it is shown as a dash
  const inr = (v) => (v == null ? '—' : money(String(v)));
  const n = (v) => (v == null ? '—' : number(String(v), { decimals: Number.isInteger(v) ? 0 : 1 }));
  const cards = {
    tower: (s) => <><KpiRow><KpiTile label={t('k.red')} kind="risk" value={n(s.red?.length)} tone={s.red?.length ? 'error' : 'success'} to="/bi/control-tower?tab=matrix&rag=RED" />
      <KpiTile label={t('k.alerts')} kind="risk" value={n(s.openAlerts)} tone={s.criticalAlerts ? 'error' : s.openAlerts ? 'warning' : 'success'} to="/bi/control-tower?tab=alerts" /></KpiRow>
      <Table testid="mr-tower" label={t('s.tower')} columns={[[(r) => r.alertNo, t('c.doc')], [(r) => r.project ?? '—', t('c.project')], [(r) => r.message, t('c.status')]]} rows={s.alerts} /></>,
    progress: (s) => <><KpiRow><KpiTile label={t('k.submitted')} kind="count" value={`${n(s.submitted)} / ${n(s.sites)}`} to={s.route} /><KpiTile label={t('k.missing')} kind="count" value={n(s.missing?.length)} tone={s.missing?.length ? 'warning' : 'success'} to={s.route} /></KpiRow>
      <Table testid="mr-progress" label={t('s.progress')} columns={[[(r) => r.site, t('c.site')], [(r) => r.project, t('c.project')], [(r) => r.status ?? t('k.missing'), t('c.status')]]} rows={[...(s.missing ?? []).map((m) => ({ ...m, status: null })), ...(s.rows ?? [])]} /></>,
    attendance: (s) => <KpiRow><KpiTile label={t('k.present')} kind="people" value={n(s.present)} to={s.route} /><KpiTile label={t('k.absent')} kind="people" value={n(s.absent)} to={s.route} /><KpiTile label={t('k.manHours')} kind="time" value={n(s.manHours)} to={s.route} /></KpiRow>,
    stock: (s) => <><KpiRow><KpiTile label={t('k.stockOuts')} kind="quantity" value={n(s.stockOuts)} tone={s.stockOuts ? 'error' : 'success'} to={s.route} /><KpiTile label={t('k.belowMin')} kind="quantity" value={n(s.belowMinimum)} tone={s.belowMinimum ? 'warning' : 'success'} to={s.route} /></KpiRow>
      <Table testid="mr-stock" label={t('s.stock')} columns={[[(r) => r.item, t('c.item')], [(r) => r.store, t('c.store')], [(r) => `${r.available} ${r.uom}`, t('c.available')], [(r) => `${r.reorderLevel} ${r.uom}`, t('c.min')]]} rows={s.rows} /></>,
    receivables: (s) => <><KpiRow><KpiTile label={t('k.outstanding')} kind="money" amount={s.outstanding} value={inr(s.outstanding)} to={s.route} /><KpiTile label={t('k.overdue')} kind="money" amount={s.overdue} value={inr(s.overdue)} tone={s.overdue ? 'warning' : 'neutral'} to={s.route} />
      <KpiTile label={t('k.dueToday')} kind="money" amount={s.dueToday} value={inr(s.dueToday)} to={s.route} /></KpiRow>
      <Table testid="mr-receivables" label={t('s.receivables')} columns={[[(r) => r.docNo, t('c.doc')], [(r) => r.client ?? '—', t('c.client')], [(r) => inr(r.amount), t('c.amount')]]} rows={s.dueRows} /></>,
    payables: (s) => <KpiRow><KpiTile label={t('k.outstanding')} kind="money" amount={s.outstanding} value={inr(s.outstanding)} to={s.route} /><KpiTile label={t('k.dueToday')} kind="money" amount={s.dueToday} value={inr(s.dueToday)} to={s.route} />
      <KpiTile label={t('k.msme')} kind="money" amount={s.msmeDue} value={inr(s.msmeDue)} tone={s.msmeDue ? 'warning' : 'neutral'} to={s.route} /></KpiRow>,
    approvals: (s) => <><KpiRow><KpiTile label={t('k.pending')} kind="count" value={n(s.pending)} to={s.route} /><KpiTile label={t('k.overdue')} kind="count" value={n(s.overdue)} tone={s.overdue ? 'warning' : 'success'} to={s.route} /></KpiRow>
      <Table testid="mr-approvals" label={t('s.approvals')} columns={[[(r) => `${r.docType} ${r.docRef ?? ''}`, t('c.doc')], [(r) => r.step, t('c.step')], [(r) => (r.dueAt ? dateTime(r.dueAt) : '—'), t('c.due')]]} rows={s.rows} /></>,
    tasks: (s) => <><KpiRow><KpiTile label={t('k.critical')} kind="count" value={n(s.critical)} to={s.route} /><KpiTile label={t('k.overdue')} kind="count" value={n(s.overdue)} tone={s.overdue ? 'warning' : 'success'} to={s.route} /></KpiRow>
      <Table testid="mr-tasks" label={t('s.tasks')} columns={[[(r) => `${r.taskNo} ${r.title}`, t('c.task')], [(r) => r.priority, t('c.priority')], [(r) => r.dueDate ?? '—', t('c.due')]]} rows={s.rows} /></>,
    risks: (s) => <><KpiRow><KpiTile label={t('k.critical')} kind="risk" value={n(s.critical)} tone={s.critical ? 'error' : 'success'} to={s.route} /><KpiTile label={t('k.high')} kind="risk" value={n(s.high)} tone={s.high ? 'warning' : 'success'} to={s.route} /></KpiRow>
      <Table testid="mr-risks" label={t('s.risks')} columns={[[(r) => `${r.docNo} ${r.title}`, t('c.risk')], [(r) => r.project, t('c.project')], [(r) => r.level, t('c.level')]]} rows={s.rows} /></>,
    incidents: (s) => <><KpiRow><KpiTile label={t('k.count')} kind="safety" value={n(s.count)} to={s.route} /><KpiTile label={t('k.lostTime')} kind="safety" value={n(s.lostTime)} tone={s.lostTime ? 'error' : 'success'} to={s.route} /></KpiRow>
      <Table testid="mr-incidents" label={t('s.incidents')} columns={[[(r) => r.docNo, t('c.incident')], [(r) => r.project, t('c.project')], [(r) => r.classification, t('c.class')]]} rows={s.rows} /></>,
  };
  return <CardGrid testid="mr-sections">{SECTION_ORDER.filter((k) => sections[k]).map((k) => <Card key={k} title={t(`s.${k}`)} viewAll={sections[k].route} viewAllLabel={t('viewAllOf', { what: t(`s.${k}`) })} testid={`mr-section-${k}`}>{cards[k](sections[k])}</Card>)}</CardGrid>;
}

function Report({ search }) {
  const t = useT('mr');
  const { date, dateTime } = useFormat();
  const id = search.get('id');
  const day = search.get('date');
  const badDay = day && !DAY.test(day);
  const q = useQuery({ queryKey: ['bi', 'morning', id, day], queryFn: () => read(id ? `/bi/morning-reports/${id}` : `/bi/morning-reports/current${day ? `?date=${day}` : ''}`), retry: false, enabled: !badDay });
  const [format, setFormat] = useState('pdf');
  const exp = useAct(); const [exported, setExported] = useState(null);
  const check2 = useAct(); const [verified, setVerified] = useState(null);
  const today = <button type="button" className="btn" onClick={() => go({ date: '', id: '' })} data-testid="mr-today">{t('todayReport')}</button>;
  // a day whose report cannot be made (before its cut-off, in the future, not a date): said at the date field, which keeps what was given
  const refused = badDay ? { form: t('v.dateSummary'), fields: { date: t('v.date') }, status: 400 }
    : q.error?.status === 400 ? { form: q.error.message, fields: Object.fromEntries((q.error.details ?? []).filter((x) => x?.field).map((x) => [x.field, x.message])), status: 400 } : null;
  const dateField = (value) => <Field name="date" label={t('date')} error={refused}><input id="mr-date" name="date" type="date" value={value ?? ''} onChange={(e) => go({ date: e.target.value, id: '' })} data-testid="mr-f-date" /></Field>;
  if (q.error?.status === 403) return <NoPermission what={t('noPermission')} permission="bi.morning_report.view" />;
  if (refused) return <><div className="actions-row">{dateField(DAY.test(day ?? '') ? day : '')}</div><FormErrors error={refused} labels={{ date: t('date') }} testid="mr-date-errors" action={today} /></>;
  if (q.isPending) return <Skeleton label={t('title')} rows={6} />;
  // a report that does not exist or is someone else's (404): said, with the way to the person's own reports
  if (q.error?.status === 404) return <div data-testid="bi-missing"><EmptyState title={t('missing')} message={t('missingBody')} action={<span className="actions-row">{today}<Link className="btn" to="/bi/morning-reports">{t('tab.archive')}</Link></span>} /></div>;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const s = r.snapshot;
  const counts = ['CRITICAL', 'WARNING', 'INFO'].map((sev) => s.exceptions.filter((e) => e.severity === sev).length);
  const shown = SECTION_ORDER.filter((k) => s.sections[k]);
  const download = async () => {
    setExported(null);
    if (await exp.go(() => downloadReport(`/api/v1/bi/morning-reports/${r.id}/export?format=${format}`, `morning-report.${format}`).then(() => true))) setExported(t('exported', { no: r.reportNo, format: format.toUpperCase(), n: s.exceptions.length, sections: shown.length }));
  };
  const verify = async () => { setVerified(null); const v = await check2.go(() => read(`/bi/morning-reports/${r.id}/verify`)); if (v) setVerified(v); };
  return <>
    <p className="muted" data-testid="mr-asat">{t('asAt', { cutoff: s.cutoff, date: date(s.reportDate), data: date(s.dataDate), no: r.reportNo })} · {dateTime(r.generatedAt)}</p>
    <p className="muted small" data-testid="mr-scope">{t('scope', { n: shown.length })}</p>
    <div className="actions-row">
      {dateField(day ?? s.reportDate)}
      <label className="sr-only" htmlFor="mr-format">{t('format')}</label>
      <select id="mr-format" value={format} onChange={(e) => setFormat(e.target.value)} data-testid="mr-format">{['pdf', 'xlsx', 'csv'].map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select>
      <button type="button" className="btn" onClick={download} disabled={exp.busy} aria-busy={exp.busy || undefined} data-testid="mr-export">{exp.busy ? t('exporting') : t('export')}</button>
      <button type="button" className="btn" onClick={verify} disabled={check2.busy} aria-busy={check2.busy || undefined} data-testid="mr-verify">{check2.busy ? t('verifying') : t('verify')}</button>
    </div>
    <FormErrors error={exp.error ?? check2.error} testid="mr-action-errors" />
    {exported && <p role="status" data-testid="mr-exported">{exported}</p>}
    {verified && <p role="status" data-testid="mr-verified">{verified.identical ? t('verified', { hash: verified.hash.slice(0, 12) }) : t('notVerified')}</p>}
    <KpiRow testid="mr-kpis">
      <KpiTile testid="mr-k-exceptions" label={t('exceptions')} kind="risk" value={String(s.exceptions.length)} tone={counts[0] ? 'error' : counts[1] ? 'warning' : 'success'}>{t('exceptionsOf', { c: counts[0], w: counts[1], i: counts[2] })}</KpiTile>
      {['CRITICAL', 'WARNING', 'INFO'].map((sev, i) => <KpiTile key={sev} testid={`mr-k-${sev}`} label={t(`sev.${sev}`)} kind="risk" value={String(counts[i])} />)}
    </KpiRow>
    <CardGrid>
      <Card title={t('summary')} subtitle={t('summaryKind')} testid="mr-summary">
        <ul data-testid="mr-summary-lines">{s.summary.lines.map((line) => <li key={line}>{line}</li>)}</ul>
      </Card>
      <Card title={t('exceptions')} count={{ shown: Math.min(10, s.exceptions.length), total: s.exceptions.length }} testid="mr-exceptions">
        {s.exceptions.length > 0 && <Chart type="bar" title={t('exceptions')} exportName="morning-exceptions"
          data={{ categories: ['CRITICAL', 'WARNING', 'INFO'].map((sev) => t(`sev.${sev}`)), series: [{ name: t('exceptions'), values: counts }] }} />}
        {s.exceptions.length === 0 ? <EmptyState compact title={t('noExceptions')} />
          : <ul className="wd-todo">{s.exceptions.slice(0, 10).map((e) => <li key={e.text} data-kind={e.kind} data-testid="mr-exception"><StatusBadge status={e.severity} label={t(`sev.${e.severity}`)} size="sm" /> <Link to={e.route}>{e.text}</Link></li>)}</ul>}
        {s.exceptions.length > 10 && <p className="muted small">{t('moreExceptions', { n: s.exceptions.length - 10 })}</p>}
      </Card>
    </CardGrid>
    {shown.length ? <Sections sections={s.sections} /> : <EmptyState title={t('none')} message={t('noneBody')} />}
  </>;
}

function Archive({ search }) {
  const t = useT('mr');
  const { date, dateTime } = useFormat();
  const filters = { from: search.get('from') ?? '', to: search.get('to') ?? '', page: search.get('page') ?? '' };
  // a date that is not on the calendar, or a range that ends before it starts, finds nothing: it is said at its field, and nothing is asked
  const notDays = Object.fromEntries(['from', 'to'].filter((k) => filters[k] && !realDay(filters[k])).map((k) => [k, t('v.date')]));
  const backwards = !Object.keys(notDays).length && filters.from && filters.to && filters.to < filters.from;
  const local = Object.keys(notDays).length ? { form: t('v.datesSummary'), fields: notDays, status: 400 } : backwards ? { form: t('v.rangeSummary'), fields: { to: t('v.range') }, status: 400 } : null;
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
  const q = useQuery({ queryKey: ['bi', 'morning-archive', filters], queryFn: () => read(`/bi/morning-reports${qs ? `?${qs}` : ''}`), retry: false, placeholderData: (p) => p, enabled: !local });
  // the server's refusal of a date (400) is said at the field too, with the way back
  const range = local ?? (q.error?.status === 400 ? { form: t('v.datesSummary'), fields: Object.fromEntries((q.error.details ?? []).filter((x) => x?.field).map((x) => [x.field, t('v.date')])), status: 400 } : null);
  const base = window.location.pathname;
  const filtered = Boolean(filters.from || filters.to);
  const clear = <button type="button" className="btn" onClick={() => go({ from: '', to: '', page: '' }, base)} data-testid="mr-a-clear">{t('a.clear')}</button>;
  if (q.error?.status === 403) return <NoPermission what={t('noPermission')} permission="bi.morning_report.view" />;
  const page = Number(filters.page || 1);
  return <>
    <div className="actions-row" data-testid="mr-a-filters">
      <Field name="from" label={t('a.from')} error={range}><input id="mr-from" name="from" type="date" value={filters.from} onChange={(e) => go({ from: e.target.value, page: '' }, base)} data-testid="mr-a-from" /></Field>
      <Field name="to" label={t('a.to')} error={range}><input id="mr-to" name="to" type="date" value={filters.to} onChange={(e) => go({ to: e.target.value, page: '' }, base)} data-testid="mr-a-to" /></Field>
      {filtered && clear}
    </div>
    {range && <FormErrors error={range} labels={{ from: t('a.from'), to: t('a.to') }} testid="mr-a-errors" action={clear} />}
    {!range && q.isPending && <Skeleton label={t('archiveTitle')} rows={4} />}
    {!range && q.error && <ErrorState error={q.error} onRetry={q.refetch} />}
    {!range && q.data && <p className="muted" data-testid="mr-a-scope">{t('a.scope', { n: q.data.total, range: filtered ? t('a.range', { from: filters.from ? date(filters.from) : '…', to: filters.to ? date(filters.to) : '…' }) : t('a.all') })}</p>}
    {!range && q.data && (q.data.total === 0 ? <EmptyState title={filtered ? t('a.emptyFiltered') : t('a.empty')} message={filtered ? t('a.emptyFilteredBody') : t('a.emptyBody')} action={filtered ? clear : <Link to="/bi/morning-report">{t('title')}</Link>} />
      : <div className="table-scroll" role="region" aria-label={t('archiveTitle')} tabIndex={0}><table className="data-table" data-testid="mr-archive">
        <thead><tr><th scope="col">{t('a.no')}</th><th scope="col">{t('a.date')}</th><th scope="col">{t('a.generated')}</th><th scope="col">{t('a.delivered')}</th><th scope="col" className="num">{t('a.exceptions')}</th></tr></thead>
        <tbody>{q.data.rows.map((r) => <tr key={r.id} data-testid="mr-archive-row">
          <td data-label={t('a.no')}><Link to={`/bi/morning-report?id=${r.id}`}>{r.reportNo}</Link></td>
          <td data-label={t('a.date')}>{date(r.reportDate)}</td>
          <td data-label={t('a.generated')}>{dateTime(r.generatedAt)}</td>
          <td data-label={t('a.delivered')}>{r.deliveredAt ? `${dateTime(r.deliveredAt)} · ${r.channels.map((c) => t(`ch.${c}`)).join(', ')}` : t('a.notDelivered')}</td>
          <td data-label={t('a.exceptions')} className="num">{r.exceptions}</td>
        </tr>)}</tbody>
        <tfoot><tr data-testid="mr-archive-total"><th scope="row" colSpan={4}>{q.data.total > q.data.rows.length ? t('a.totalPage', { n: q.data.rows.length, total: q.data.total }) : t('a.totalOf', { n: q.data.rows.length })}</th>
          <td data-label={t('a.exceptions')} className="num">{q.data.rows.reduce((a, r) => a + (r.exceptions ?? 0), 0)}</td></tr></tfoot>
      </table></div>)}
    {!range && q.data && q.data.total > q.data.pageSize && <nav aria-label={t('a.pages')}><Pager meta={{ page: q.data.page, pageSize: q.data.pageSize, total: q.data.total, totalPages: Math.ceil(q.data.total / q.data.pageSize) }} page={page} setPage={(x) => go({ page: x }, base)} noun={t('a.reports')} /></nav>}
  </>;
}

const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/** A proposed configuration: checked as the server checks it, in a summary that takes the focus; what was typed is kept on an error. */
function SettingsForm({ d, form, setForm, onDone }) {
  const t = useT('mr'); const tf = useT('fin'); const act = useAct();
  const labels = { scopeType: t('st.scope'), scopeRef: t('st.ref'), sections: t('st.sections'), cutoff: t('st.cutoff'), time: t('st.time'), channels: t('st.channels'), reason: t('st.reason') };
  const submit = async (e) => {
    e.preventDefault();
    const ref = form.scopeRef.trim(); const reason = form.reason.trim();
    const problems = {
      scopeRef: (ref.length < 2 || ref.length > 80) && t('v.ref'),
      sections: !form.sections.length && t('v.sections'),
      cutoff: !HHMM.test(form.cutoff) && t('v.time'),
      time: (!HHMM.test(form.time) && t('v.time')) || (HHMM.test(form.cutoff) && form.time < form.cutoff && t('v.afterCutoff')),
      reason: (reason.length < 5 || reason.length > 500) && t('v.reason'),
    };
    if (!check(act.setError, problems, summary(tf))) return;
    const body = { scopeType: form.scopeType, scopeRef: ref, sections: SECTION_ORDER.filter((k) => form.sections.includes(k)).concat(form.sections.filter((k) => !SECTION_ORDER.includes(k))), cutoff: form.cutoff, time: form.time, channels: form.channels.includes('IN_APP') ? form.channels : ['IN_APP', ...form.channels], pdf: form.pdf, active: form.active, reason };
    if (await act.go(() => write('/bi/morning-report-settings/requests', body))) onDone(t('st.submittedOf', { scope: `${form.scopeType === 'ROLE' ? t('st.role') : t('st.user')} ${ref}` }));
  };
  return <Section title={t('st.propose')} testid="mr-settings-form">
    <form className="form-grid" noValidate onSubmit={submit} aria-label={t('st.propose')}>
      <FormErrors error={act.error} labels={labels} testid="mr-settings-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="mr-settings-reload">{t('reload')}</button> : null} />
      <Field name="scopeType" label={t('st.scope')}><select id="mr-s-scope" name="scopeType" value={form.scopeType} onChange={(e) => setForm({ ...form, scopeType: e.target.value })}><option value="ROLE">{t('st.role')}</option><option value="USER">{t('st.user')}</option></select></Field>
      <Field name="scopeRef" label={t('st.ref')} hint={t('st.refHint')} error={act.error}><input id="mr-s-ref" name="scopeRef" autoComplete="off" maxLength={80} value={form.scopeRef} onChange={(e) => setForm({ ...form, scopeRef: e.target.value })} data-testid="mr-s-ref" /></Field>
      <fieldset id="sections" tabIndex={-1} aria-describedby={act.error?.fields?.sections ? 'mr-s-sections-err' : undefined} data-testid="mr-s-sections"><legend>{t('st.sections')}</legend>{d.sections.map((k) => <label key={k} className="check"><input type="checkbox" name="sections" checked={form.sections.includes(k)} onChange={() => setForm({ ...form, sections: toggle(form.sections, k) })} /> {t(`s.${k}`)}</label>)}
        {act.error?.fields?.sections && <span className="field-error" id="mr-s-sections-err">{act.error.fields.sections}</span>}</fieldset>
      <Field name="cutoff" label={t('st.cutoff')} hint={t('st.cutoffHint')} error={act.error}><input id="mr-s-cutoff" name="cutoff" type="time" value={form.cutoff} onChange={(e) => setForm({ ...form, cutoff: e.target.value })} data-testid="mr-s-cutoff" /></Field>
      <Field name="time" label={t('st.time')} hint={t('st.timeHint')} error={act.error}><input id="mr-s-time" name="time" type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} data-testid="mr-s-time" /></Field>
      <fieldset><legend>{t('st.channels')}</legend>{d.channels.map((c) => <label key={c} className="check"><input type="checkbox" name="channels" disabled={c === 'IN_APP'} checked={c === 'IN_APP' || form.channels.includes(c)} onChange={() => setForm({ ...form, channels: toggle(form.channels, c) })} /> {t(`ch.${c}`)}{c === 'IN_APP' ? ` · ${t('st.always')}` : ''}</label>)}</fieldset>
      <label className="check"><input type="checkbox" name="active" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> {t('st.active')}</label>
      <Field name="reason" label={t('st.reason')} hint={t('st.reasonHint')} error={act.error}><textarea id="mr-s-reason" name="reason" rows={3} maxLength={500} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="mr-s-reason" /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} data-testid="mr-s-submit">{act.busy ? t('saving') : t('st.submit')}</button><button type="button" className="btn" onClick={() => setForm(null)} data-testid="mr-s-cancel">{t('st.cancel')}</button></div>
    </form>
  </Section>;
}

/** The decision on one waiting change, with its own comment: a rejection or a return says why (5 characters at least), as the page asks. */
function Decide({ r, onDone }) {
  const t = useT('mr'); const tf = useT('fin'); const act = useAct(); const [comment, setComment] = useState('');
  const decide = async (action) => {
    const text = comment.trim();
    if (!check(act.setError, { comment: ((action !== 'approve' && text.length < 5) || text.length > 500) && t('v.comment') }, summary(tf))) return;
    if (await act.go(() => write(`/bi/morning-report-settings/requests/${r.id}/act`, { action, version: r.version, ...(text ? { comment: text } : {}) }))) onDone(t(`st.done.${action}`, { title: r.title }));
  };
  return <form className="form-grid" noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('st.decideOf', { title: r.title })}>
    <FormErrors error={act.error} labels={{ comment: t('st.comment') }} testid="mr-decide-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="mr-decide-reload">{t('reload')}</button> : null} />
    <Field name="comment" label={t('st.comment')} hint={t('st.commentHint')} error={act.error}><textarea id={`mr-c-${r.id}`} name="comment" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} data-testid="mr-s-comment" /></Field>
    <div className="actions-row">{['approve', 'reject', 'return'].map((action) => <button key={action} type="button" className={`btn${action === 'approve' ? ' btn-primary' : ''}`}
      disabled={act.busy} aria-busy={act.busy || undefined} onClick={() => decide(action)} data-testid={`mr-s-${action}`}>{t(`st.${action}`)}</button>)}</div>
  </form>;
}

function Settings({ session }) {
  const t = useT('mr');
  const own = useSession();
  const me = session?.user ?? own.data?.user; const roles = session?.roles ?? own.data?.roles ?? [];
  const q = useQuery({ queryKey: ['bi', 'morning-settings'], queryFn: () => read('/bi/morning-report-settings'), retry: false });
  const [form, setForm] = useState(null);
  const [sent, setSent] = useState(null); const [decided, setDecided] = useState(null);
  const deliver = useAct(); const [queued, setQueued] = useState(false);
  if (q.isPending) return <Skeleton label={t('tab.settings')} rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const describe = (c) => `${c.sections.map((s) => t(`s.${s}`)).join(', ')} · ${t('st.cutoff')} ${c.cutoff} · ${t('st.time')} ${c.time} · ${(c.channels ?? []).map((ch) => t(`ch.${ch}`)).join(', ')}`;
  const pending = d.requests.filter((r) => r.status === 'SUBMITTED');
  const mayDecide = (r) => me !== r.requestedBy && (r.chain[r.currentStep - 1] ?? '').split('|').some((role) => roles.includes(role));
  const open = (f) => { setSent(null); setForm(f); };
  const start = async () => { setQueued(false); if (await deliver.go(() => write('/bi/morning-reports/deliveries', {}))) setQueued(true); };
  return <>
    <Section title={t('st.mine')} testid="mr-settings-mine"><p>{d.mine.scopeType === 'DEFAULT' ? t('st.default') : `${d.mine.scopeType === 'ROLE' ? t('st.role') : t('st.user')} ${d.mine.scopeRef} · ${t('st.version')} ${d.mine.version}`}</p><p className="muted">{describe(d.mine)}</p></Section>
    <Section title={t('st.configs')} testid="mr-settings-configs" actions={d.can.configure && <span className="actions-row"><button type="button" className="btn" onClick={() => open({ scopeType: 'ROLE', scopeRef: '', sections: [...d.sections], cutoff: '06:00', time: '06:30', channels: ['IN_APP'], pdf: true, active: true, reason: '' })} aria-expanded={Boolean(form) && !form.from} data-testid="mr-s-propose">{t('st.propose')}</button>
      <button type="button" className="btn" onClick={start} disabled={deliver.busy} aria-busy={deliver.busy || undefined} data-testid="mr-s-deliver">{deliver.busy ? t('st.delivering') : t('st.deliverNow')}</button></span>}>
      <p className="muted">{t('st.makerChecker')}</p>
      {!d.can.configure && <p className="muted" role="note" data-testid="mr-settings-readonly">{t('st.readonly')}</p>}
      <FormErrors error={deliver.error} testid="mr-deliver-errors" />
      {queued && <p role="status" data-testid="mr-s-queued">{t('st.queued')}</p>}
      {d.configs.length === 0 ? <p className="muted">{t('st.noConfigs')}</p> : <div className="table-scroll" role="region" aria-label={t('st.configs')} tabIndex={0}><table className="data-table" data-testid="mr-configs">
        <thead><tr><th scope="col">{t('st.scope')}</th><th scope="col">{t('st.sections')}</th><th scope="col">{t('st.active')}</th><th scope="col">{t('st.version')}</th></tr></thead>
        <tbody>{d.configs.map((c) => <tr key={`${c.scopeType}:${c.scopeRef}`} data-testid="mr-config-row"><td data-label={t('st.scope')}>{c.scopeType === 'ROLE' ? t('st.role') : t('st.user')} {c.scopeRef}</td><td data-label={t('st.sections')}>{describe(c)}</td>
          <td data-label={t('st.active')}>{c.active ? t('st.yes') : t('st.no')}</td><td data-label={t('st.version')}>{c.version} · {c.approvedBy}{d.can.configure && <> <button type="button" className="btn" onClick={() => open({ ...c, from: true, reason: '' })} aria-label={t('st.proposeOf', { scope: `${c.scopeType === 'ROLE' ? t('st.role') : t('st.user')} ${c.scopeRef}` })}>{t('st.change')}</button></>}</td></tr>)}</tbody>
      </table></div>}
    </Section>
    {form && <SettingsForm d={d} form={form} setForm={setForm} onDone={(msg) => { setForm(null); setSent(msg); }} />}
    {sent && <p role="status" data-testid="mr-s-sent">{sent}</p>}
    {d.can.configure && <Section title={t('st.pending')} testid="mr-settings-pending">
      {decided && <p role="status" data-testid="mr-s-decided">{decided}</p>}
      {!pending.length ? <p className="muted">{t('st.noPending')}</p> : pending.map((r) => <Card key={r.id} title={r.title} subtitle={r.requestedBy} testid="mr-s-request">
        <p>{describe(r.payload)}</p><p>{r.reason}</p>
        {mayDecide(r) ? <Decide r={r} onDone={setDecided} /> : <p className="muted small" data-testid="mr-s-waiting">{me === r.requestedBy ? t('st.yours') : t('st.notYours')}</p>}
      </Card>)}
    </Section>}
  </>;
}

export function MorningReport({ session, initialTab = 'report' }) {
  const t = useT('mr');
  const search = useSearch();
  const tab = TABS.includes(search.get('tab')) ? search.get('tab') : initialTab;
  usePageTitle(tab === 'archive' ? t('archiveTitle') : t('title'));
  return <section aria-labelledby="mr-h" data-testid="bi-morning-report" className="fin-page fin-masters bi-mr" data-tab={tab}>
    <PageHeader id="mr-h" title={tab === 'archive' ? t('archiveTitle') : t('title')} />
    <div role="tablist" aria-label={t('title')} className="tabs" data-testid="mr-tabs">
      {TABS.map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} aria-controls="mr-panel" className={`btn${tab === k ? ' btn-primary' : ''}`}
        onClick={() => navigateTo(k === 'archive' ? '/bi/morning-reports' : `/bi/morning-report${k === 'report' ? '' : `?tab=${k}`}`)}>{t(`tab.${k}`)}</button>)}
    </div>
    <div id="mr-panel" role="tabpanel" aria-label={t(`tab.${tab}`)}>
      {tab === 'report' && <Report search={search} />}
      {tab === 'archive' && <Archive search={search} />}
      {tab === 'settings' && <Settings session={session} />}
    </div>
  </section>;
}

export function ReportArchive({ session }) {
  return <MorningReport session={session} initialTab="archive" />;
}
