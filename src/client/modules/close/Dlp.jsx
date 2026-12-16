import { CloseTable, statusColumn } from './CloseTable.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { authHeaders } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { useT } from '../../platform/i18n/index.js';
import { downloadReport } from '../bi/api.js';
import { useSession } from '../core/api/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { FormErrors, check } from '../fin/masterParts.jsx';
import { ID, dateOk, istToday, summary } from '../fin/pageParts.jsx';
import { qs, post, read } from './common.js';
import { dlpTotals, istTime } from './dlpTotals.js';
import { atField, holds, len, moved, useAct } from './parts.jsx';

// Part 26.03: the defects liability overview (periods, what ends soon, open and overdue complaints), a period (complaints with their
// assignment, rectification and verification, warranty claims, the completion certificate) and the list of complaints. The API checks every rule.
// P709: the overview filters by project and status in the address, says its scope and the day its days are counted to, and its tiles and the
// table's total add up to the rows shown (the server's rule, dlpTotals.js). P710: a period checks what the server checks before sending (the day
// a complaint was reported, who reported it and what; the party of an assignment; the note and evidence of a rectification; the note of a
// send-back and the recovery of a close; a warranty claim's asset, day and warranty), says each problem in a summary and at the field and keeps
// what was typed; each complaint opens its own form; a change made by someone else (409) offers a reload; who may not act is told who does;
// no period chosen and one that does not exist say so. P711: the complaints filter by status, overdue and project in the address, show as one
// table (the server's 1,000-row limit said when reached), open their period and mark the one a notification names; the export is offered only
// with dlp.export, with the same filters, its scope, progress and errors.
const transport = browserTransport(authHeaders);
const TONE = { ACTIVE: 'SUBMITTED', COMPLETION_REVIEW: 'AT_RISK', COMPLETED: 'APPROVED', CANCELLED: 'CANCELLED', OPEN: 'DRAFT', ASSIGNED: 'SUBMITTED', RECTIFIED: 'AT_RISK', CLOSED: 'APPROVED', REJECTED: 'CANCELLED', ACCEPTED: 'SUBMITTED', RESOLVED: 'APPROVED', CRITICAL: 'REJECTED', MAJOR: 'AT_RISK', MINOR: 'DRAFT' };
const PERIOD_ST = ['ACTIVE', 'COMPLETION_REVIEW', 'COMPLETED', 'CANCELLED'];
const COMPLAINT_ST = ['OPEN', 'ASSIGNED', 'RECTIFIED', 'CLOSED', 'REJECTED'];
const PARTIES = ['OWN_CREW', 'SUBCONTRACTOR', 'SUPPLIER'];
const CAP = 1000;
const NOTICE = 'id'; // the complaint an overdue notification names (/close/dlp/complaints?id=…)
const FILE_OK = /^(application\/pdf|image\/)/;
const Badge = ({ t, status }) => <StatusBadge status={TONE[status] ?? 'DRAFT'} label={t(`dl.st.${status}`)} size="sm" />;
const pageClass = 'fin-page fin-masters close-tnc close-dl';
const idOf = (x) => (x && ID.test(x) ? x : '');
/** A wide table in a region of its own: named, and reachable by the keyboard to scroll it on a narrow screen. */
const Scroll = ({ label, children }) => <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>{children}</div>;
const money = (s) => /^\d{1,9}(\.\d{1,2})?$/.test(s);

function Guard({ q, title, children, missing }) {
  if (q.error?.status === 403) return <NoPermission what={title} permission="dlp.view" />;
  if (q.isPending) return <section className={pageClass}><PageHeader title={title} /><Skeleton label={title} rows={6} /></section>;
  if (q.error?.status === 404 && missing) return missing;
  if (q.error) return <section className={pageClass}><PageHeader title={title} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  return children(q.data);
}
/** The projects of the periods the reader can see (the overview's own answer), for the filters. */
const projectsOf = (periods) => [...new Map((periods ?? []).map((p) => [String(p.projectId), { id: p.projectId, code: p.project }])).values()].sort((a, b) => String(a.code).localeCompare(String(b.code)));

export function DlpOverview() {
  const t = useT('close'); useT('fin'); usePageTitle(t('dl.title'));
  const session = useSession(); const seesHandovers = holds(session, 'ho.view');
  const search = useSearch(); const projectId = idOf(search.get('projectId')); const status = PERIOD_ST.includes(search.get('status')) ? search.get('status') : '';
  const q = useQuery({ queryKey: ['close', 'dlp', 'dash'], queryFn: () => read('/dlp/dashboard'), retry: false });
  const go = (k, v) => navigateTo(`/close/dlp${qs({ projectId, status, [k]: v })}`);
  const any = Boolean(projectId || status);
  return <Guard q={q} title={t('dl.title')}>{(d) => {
    const projects = projectsOf(d.periods);
    const rows = d.periods.filter((p) => (!projectId || String(p.projectId) === projectId) && (!status || p.status === status));
    // the server's totals when nothing is filtered; the same rule over the rows shown otherwise
    const k = any ? dlpTotals(rows) : d.totals;
    const project = projectId ? projects.find((p) => String(p.id) === projectId) : null;
    const sum = (f) => rows.reduce((n, p) => n + p.complaints[f], 0);
    const toComplaints = (extra) => `/close/dlp/complaints${qs({ projectId, ...extra })}`;
    return <section className={pageClass} aria-labelledby="dl-h" data-testid="close-dlp">
      <PageHeader id="dl-h" title={t('dl.title')} subtitle={t('dl.subtitle')} actions={<Link className="btn" to={toComplaints({})} data-testid="dl-to-complaints">{t('dl.toComplaints')}</Link>} />
      <div className="filters" role="group" aria-label={t('dl.filters')}>
        <label>{t('f.project')}<select value={projectId} onChange={(e) => go('projectId', e.target.value)} data-testid="dl-project"><option value="">{t('f.allProjects')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></label>
        <label>{t('f.status')}<select value={status} onChange={(e) => go('status', e.target.value)} data-testid="dl-status"><option value="">{t('dl.allStatuses')}</option>{PERIOD_ST.map((s) => <option key={s} value={s}>{t(`dl.st.${s}`)}</option>)}</select></label>
        {any && <button type="button" className="btn" onClick={() => navigateTo('/close/dlp')} data-testid="dl-clear">{t('tp.clear')}</button>}
      </div>
      <p className="muted" data-testid="dl-scope">{t('dl.scope', { n: rows.length, project: project ? project.code : t('f.allProjects'), status: status ? t(`dl.st.${status}`) : t('dl.allStatuses'), today: istToday() })}</p>
      <KpiRow testid="dl-tiles" label={t('dl.kLabel')}>
        <KpiTile testid="dl-k-active" label={t('dl.kActive')} kind="count" value={String(k.active)}>{t('dl.kActiveBody', { n: k.endingIn30 })}</KpiTile>
        <KpiTile testid="dl-k-ended" label={t('dl.kEnded')} kind="count" value={String(k.ended)} tone={k.ended ? 'warning' : 'success'}>{t('dl.kEndedBody')}</KpiTile>
        <KpiTile testid="dl-k-open" label={t('dl.kOpen')} kind="count" value={String(k.openComplaints)} to={toComplaints({})}>{t('dl.kOpenBody')}</KpiTile>
        <KpiTile testid="dl-k-overdue" label={t('dl.kOverdue')} kind="count" value={String(k.overdue)} tone={k.overdue ? 'error' : 'success'} to={toComplaints({ overdue: '1' })}>{t('dl.kOverdueBody')}</KpiTile>
      </KpiRow>
      <p className="muted small" data-testid="dl-k-note">{t('dl.kNote')}</p>
      {!rows.length ? <EmptyState title={any ? t('dl.noMatch') : t('dl.none')} message={any ? t('dl.noMatchBody') : t('dl.noneBody')} action={any ? <button type="button" className="btn" onClick={() => navigateTo('/close/dlp')} data-testid="dl-clear-empty">{t('tp.clear')}</button> : null} />
        : <Card title={t('dl.periods')} testid="dl-periods"><Scroll label={t('dl.periods')}><table className="data-table" data-testid="dl-table">
          <caption className="sr-only">{t('dl.periods')}</caption>
          <thead><tr><th scope="col">{t('f.docNo')}</th><th scope="col">{t('f.project')}</th><th scope="col">{t('dl.f.area')}</th><th scope="col">{t('dl.f.handover')}</th><th scope="col">{t('dl.f.starts')}</th><th scope="col">{t('dl.f.ends')}</th><th scope="col">{t('f.status')}</th><th scope="col" className="num">{t('dl.f.open')}</th><th scope="col" className="num">{t('dl.f.overdue')}</th></tr></thead>
          <tbody>{rows.map((p) => <tr key={p.id} data-testid="dl-row" data-status={p.status}>
            <td data-label={t('f.docNo')}><Link to={`/close/dlp/period?id=${p.id}`}>{p.docNo}</Link></td><td data-label={t('f.project')}>{p.project}</td><td data-label={t('dl.f.area')}>{p.area}</td>
            <td data-label={t('dl.f.handover')}>{seesHandovers ? <Link to={`/close/handover?id=${p.handoverId}`}>{p.handover}</Link> : p.handover}</td><td data-label={t('dl.f.starts')}>{p.startsOn}</td>
            <td data-label={t('dl.f.ends')}>{p.endsOn}{p.status === 'ACTIVE' && <span className="small muted" data-testid="dl-days"> · {p.daysLeft >= 0 ? t('dl.daysLeft', { n: p.daysLeft }) : t('dl.endedAgo', { n: -p.daysLeft })}</span>}</td>
            <td data-label={t('f.status')}><Badge t={t} status={p.status} /></td><td data-label={t('dl.f.open')} className="num">{p.complaints.open}</td><td data-label={t('dl.f.overdue')} className="num">{p.complaints.overdue}</td>
          </tr>)}</tbody>
          <tfoot><tr data-testid="dl-total"><th scope="row" colSpan={7}>{t('dl.total', { n: rows.length })}</th><td data-label={t('dl.f.open')} className="num">{sum('open')}</td><td data-label={t('dl.f.overdue')} className="num">{sum('overdue')}</td></tr></tfoot>
        </table></Scroll></Card>}
    </section>;
  }}</Guard>;
}

function ComplaintTable({ t, rows, actions, links = false, current = '' }) {
  const columns = useMemo(() => [
    { key: 'docNo', label: t('f.docNo') },
    ...(links ? [{ key: 'period', label: t('dl.f.period') }] : []),
    { key: 'reportedOn', label: t('dl.f.reported'), type: 'date' },
    { key: 'description', label: t('f.description'), value: c => [c.description, c.location, c.asset].filter(Boolean).join(' · ') },
    { key: 'severity', label: t('dl.f.severity'), value: c => t(`dl.st.${c.severity}`) },
    { key: 'dueAt', label: t('dl.f.dueIst'), type: 'date' },
    { key: 'partner', label: t('dl.f.party'), value: c => c.responsibleType ? [t(`dl.party.${c.responsibleType}`), c.partner].filter(Boolean).join(' · ') : '' },
    statusColumn(t, 'dl.st.', ['OPEN', 'ASSIGNED', 'RECTIFIED', 'CLOSED', 'REJECTED']),
  ], [links, t]);
  return <CloseTable testid="dc-table" title={t('dl.complaints')} rows={rows} columns={columns} complete={!links} actions={actions && t('f.actions')}>
    {c => <tr key={c.id} data-testid="dc-row" data-status={c.status} data-overdue={c.overdue ? 'yes' : 'no'} aria-current={String(c.id) === current ? 'true' : undefined} className={String(c.id) === current ? 'dc-current' : undefined}>
      <td data-label={t('f.docNo')}>{links ? <Link to={`/close/dlp/period?id=${c.periodId}`}>{c.docNo}</Link> : c.docNo}</td>{links && <td data-label={t('dl.f.period')}>{c.period}</td>}
      <td data-label={t('dl.f.reported')}>{c.reportedOn} · {c.reportedBy}</td><td data-label={t('f.description')}><Truncate text={c.description} lines={2} />{c.location ? <span className="small muted"> · {c.location}</span> : null}{c.asset ? <span className="small muted"> · {c.asset}</span> : null}</td>
      <td data-label={t('dl.f.severity')}><Badge t={t} status={c.severity} /></td><td data-label={t('dl.f.dueIst')}>{istTime(c.dueAt)}{c.overdue && <> <StatusBadge status="REJECTED" label={t('dl.overdue')} size="sm" /></>}</td>
      <td data-label={t('dl.f.party')}>{c.responsibleType ? `${t(`dl.party.${c.responsibleType}`)}${c.partner ? ` · ${c.partner}` : ''}` : ''}</td><td data-label={t('f.status')}><Badge t={t} status={c.status} /></td>
      {actions && <td data-label={t('f.actions')}>{actions(c)}</td>}
    </tr>}
  </CloseTable>;
}

export function DlpPeriod() {
  const t = useT('close'); useT('fin'); const id = useSearch().get('id'); const ok = Boolean(id) && ID.test(id);
  const q = useQuery({ queryKey: ['close', 'dlp', 'one', id], queryFn: () => read(`/dlp/periods/${id}`), retry: false, enabled: ok });
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.area ?? ''}`.trim() : t('dl.one'));
  const back = <Link className="btn" to="/close/dlp" data-testid="dp-back">{t('dl.back')}</Link>;
  if (!ok) return <section className={pageClass} aria-labelledby="dp-h" data-testid="close-dlp-period" data-state="none"><PageHeader id="dp-h" title={t('dl.one')} /><EmptyState title={t('dl.pick')} message={t('dl.pickBody')} action={back} /></section>;
  const missing = <section className={pageClass} aria-labelledby="dp-h" data-testid="dl-missing"><PageHeader id="dp-h" title={t('dl.one')} /><EmptyState title={t('dl.missing')} message={t('dl.missingBody')} action={back} /></section>;
  return <Guard q={q} title={t('dl.one')} missing={missing}>{(p) => {
    const can = p.can; const nothing = !can.report && !can.manage && !can.rectify && !can.verify && !can.complete;
    return <section className={pageClass} aria-labelledby="dp-h" data-testid="close-dlp-period" data-status={p.status}>
      <PageHeader id="dp-h" title={`${p.docNo} ${p.area ?? ''}`} subtitle={`${p.project} · ${p.handover} · ${p.startsOn} → ${p.endsOn}`} status={<Badge t={t} status={p.status} />}
        actions={<>{back}<Link className="btn" to={`/close/dlp/complaints${qs({ projectId: p.projectId })}`} data-testid="dp-to-complaints">{t('dl.toComplaints')}</Link></>} />
      <p className="muted" data-testid="dp-scope">{p.status === 'ACTIVE' ? (p.daysLeft >= 0 ? t('dl.periodLeft', { n: p.daysLeft, today: istToday() }) : t('dl.periodEnded', { n: -p.daysLeft, today: istToday() })) : t(`dl.periodIs.${p.status}`)} {t('dl.counts', { total: p.complaints.total, open: p.complaints.open, overdue: p.complaints.overdue })}</p>
      {nothing && <p className="muted" role="note" data-testid="dp-readonly">{t('dl.readOnly')}</p>}
      <Completion t={t} p={p} />
      <Complaints t={t} p={p} />
      <Claims t={t} p={p} />
    </section>;
  }}</Guard>;
}

function Completion({ t, p }) {
  const act = useAct(); const [sent, setSent] = useState(false); const r = p.readiness;
  const request = async () => { setSent(false); if (await act.go(() => post(`/dlp/periods/${p.id}/complete`))) setSent(true); };
  // the readiness blockers come back as the field 'readiness'; they are listed on the card already
  const shown = act.error?.fields?.readiness ? { ...act.error, fields: null } : act.error;
  return <Card title={t('dl.completion')} subtitle={t('dl.completionBody')} testid="dp-completion">
    <p data-testid="dp-ready" data-ready={r.ready ? 'yes' : 'no'}><StatusBadge status={r.ready ? 'APPROVED' : 'REJECTED'} label={r.ready ? t('sys.ready') : t('sys.notReady')} size="sm" /></p>
    {!r.ready && <ul className="small" aria-label={t('dl.blockers')} data-testid="dp-blockers">{r.blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
    {sent && <p role="status" data-testid="dp-requested">{t('dl.requested')}</p>}
    {p.status === 'COMPLETION_REVIEW' && <p className="muted small" data-testid="dp-in-approval">{t('dl.inApproval')}</p>}
    {p.status === 'COMPLETED' && <p className="small" data-testid="dp-completed">{t('dl.completedOn', { on: (p.completedAt ?? '').slice(0, 10) })}</p>}
    <FormErrors error={shown} labels={{}} testid="dp-complete-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={act.reload} data-testid="dp-reload">{t('dl.reload')}</button> : null} />
    {p.status === 'ACTIVE' && can(p, 'complete') && r.ready && <button type="button" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} onClick={request} data-testid="dp-complete">{act.busy ? t('dl.requesting') : t('dl.requestCompletion')}</button>}
    {p.status === 'ACTIVE' && can(p, 'complete') && !r.ready && <p className="muted small" data-testid="dp-request-later">{t('dl.requestWhenReady')}</p>}
    {p.status === 'ACTIVE' && !can(p, 'complete') && <p className="muted small" data-testid="dp-who-requests">{t('dl.whoRequests')}</p>}
  </Card>;
}
const can = (p, k) => Boolean(p.can[k]);

const EMPTY_C = { reportedOn: '', reportedBy: '', location: '', description: '', severity: 'MINOR' };
function Complaints({ t, p }) {
  const tf = useT('fin'); const session = useSession(); const me = session.data?.user ?? '';
  const [open, setOpen] = useState(null); const [done, setDone] = useState(null);
  const add = useAct(); const [v, setV] = useState(EMPTY_C); const [added, setAdded] = useState(null);
  const today = istToday(); const last = p.endsOn < today ? p.endsOn : today;
  const labels = { reportedOn: t('dl.f.reportedOn'), reportedBy: t('dl.f.reportedBy'), location: t('ca.f.location'), description: t('f.description'), severity: t('dl.f.severity') };
  const report = async (e) => {
    e.preventDefault(); setAdded(null); setDone(null);
    const problems = {
      reportedOn: (!dateOk(v.reportedOn) && t('dl.v.reportedOn')) || ((v.reportedOn < p.startsOn || v.reportedOn > last) && t('dl.v.reportedWithin', { from: p.startsOn, to: last })),
      reportedBy: !len(v.reportedBy, 2, 120) && t('dl.v.reportedBy'),
      location: v.location.length > 200 && t('ca.v.long', { n: 200 }),
      description: !len(v.description, 5, 1000) && t('dl.v.description'),
    };
    if (!check(add.setError, problems, summary(tf))) return;
    const body = { reportedOn: v.reportedOn, reportedBy: v.reportedBy.trim(), description: v.description.trim(), severity: v.severity, ...(v.location.trim() ? { location: v.location.trim() } : {}) };
    const c = await add.go(() => post(`/dlp/periods/${p.id}/complaints`, body));
    if (c) { setAdded(c); setV(EMPTY_C); }
  };
  const kinds = (c) => [
    ['assign', can(p, 'manage') && ['OPEN', 'ASSIGNED'].includes(c.status)],
    ['rectify', can(p, 'rectify') && c.status === 'ASSIGNED'],
    ['verify', can(p, 'verify') && c.status === 'RECTIFIED' && c.rectifiedBy !== me],
  ].filter(([, x]) => x).map(([k]) => k);
  const actions = (c) => {
    const ks = kinds(c);
    const self = can(p, 'verify') && c.status === 'RECTIFIED' && c.rectifiedBy === me;
    if (!ks.length) return self ? <span className="small muted" data-testid={`dc-self-${c.id}`}>{t('dl.notOwn')}</span> : null;
    return <div className="actions-row">{ks.map((k) => { const on = open?.id === c.id && open.kind === k; return <button key={k} type="button" className="btn btn-small" aria-expanded={on} aria-controls={on ? 'dc-act-form' : undefined} aria-label={t(`dl.doOf.${k}`, { doc: c.docNo })} onClick={() => { setDone(null); setOpen(on ? null : { id: c.id, kind: k }); }} data-testid={`dc-${k}-${c.id}`}>{t(`dl.do2.${k}`)}</button>; })}</div>;
  };
  const current = open ? p.complaintList.find((c) => c.id === open.id) : null;
  const any = p.complaintList.some((c) => kinds(c).length || (can(p, 'verify') && c.status === 'RECTIFIED'));
  return <Card title={t('dl.complaints')} testid="dp-complaints">
    {done && <p role="status" data-testid="dc-done">{t(`dl.did.${done.kind}`, { doc: done.doc })}</p>}
    {added && <p role="status" data-testid="dc-added">{t('dl.added', { doc: added.docNo, due: istTime(added.dueAt) })}</p>}
    {!p.complaintList.length ? <EmptyState compact title={t('dl.noComplaints')} message={p.can.report && p.status === 'ACTIVE' ? t('dl.noComplaintsBody') : t('dl.noComplaintsRead')} /> : <ComplaintTable t={t} rows={p.complaintList} actions={any ? actions : null} />}
    {current && <ComplaintAct key={`${current.id}-${open.kind}-${current.version}`} t={t} p={p} c={current} kind={open.kind} onClose={() => setOpen(null)} onDone={() => { setOpen(null); setDone({ kind: open.kind, doc: current.docNo }); }} />}
    {p.can.report && p.status === 'ACTIVE' && <form className="form-grid" onSubmit={report} noValidate aria-label={t('dl.addComplaint')} data-testid="dp-complaint-form">
      <h3>{t('dl.addComplaint')}</h3>
      <FormErrors error={add.error} labels={labels} testid="dc-errors" action={add.error?.status === 409 ? <button type="button" className="btn" onClick={add.reload} data-testid="dc-reload">{t('dl.reload')}</button> : null} />
      <Field name="reportedOn" label={t('dl.f.reportedOn')} error={add.error} hint={t('dl.u.reportedOn', { from: p.startsOn, to: last })}><input id="dc-on" name="reportedOn" type="date" min={p.startsOn} max={last} value={v.reportedOn} onChange={(e) => setV({ ...v, reportedOn: e.target.value })} data-testid="dc-on" /></Field>
      <Field name="reportedBy" label={t('dl.f.reportedBy')} error={add.error} hint={t('dl.u.reportedBy')}><input id="dc-by" name="reportedBy" maxLength={120} autoComplete="off" value={v.reportedBy} onChange={(e) => setV({ ...v, reportedBy: e.target.value })} data-testid="dc-by" /></Field>
      <Field name="location" label={t('ca.f.location')} error={add.error}><input id="dc-loc" name="location" maxLength={200} autoComplete="off" value={v.location} onChange={(e) => setV({ ...v, location: e.target.value })} data-testid="dc-loc" /></Field>
      <Field name="description" label={t('f.description')} error={add.error} hint={t('dl.u.description')}><input id="dc-desc" name="description" maxLength={1000} autoComplete="off" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} data-testid="dc-desc" /></Field>
      <Field name="severity" label={t('dl.f.severity')} error={add.error} hint={t('dl.u.severity')}><select id="dc-sev" name="severity" value={v.severity} onChange={(e) => setV({ ...v, severity: e.target.value })} data-testid="dc-sev">{['CRITICAL', 'MAJOR', 'MINOR'].map((x) => <option key={x} value={x}>{t(`dl.st.${x}`)}</option>)}</select></Field>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={add.busy} aria-busy={add.busy || undefined} data-testid="dc-add">{add.busy ? t('saving') : t('dl.addComplaint')}</button></div>
    </form>}
    {p.can.report && p.status !== 'ACTIVE' && <p className="muted small" data-testid="dp-no-report">{t('dl.reportActive')}</p>}
  </Card>;
}

/** One action on one complaint: the assignment, the rectification (its note and evidence, uploaded once) or the verification (close or send back). */
function ComplaintAct({ t, p, c, kind, onClose, onDone }) {
  const tf = useT('fin'); const act = useAct(); const stored = useRef(null); const [phase, setPhase] = useState(null);
  const [v, setV] = useState({ type: c.responsibleType ?? 'OWN_CREW', partnerId: c.partnerId ? String(c.partnerId) : '', note: '', file: null, recovery: '' });
  const set = (k, x) => setV((s) => ({ ...s, [k]: x }));
  const party = ['SUBCONTRACTOR', 'SUPPLIER'].includes(c.responsibleType);
  const labels = { responsibleType: t('dl.f.party'), partnerId: t('dl.f.partnerId'), note: t('f.note'), file: t('dl.f.evidence'), recovery: t('dl.f.recovery') };
  const run = async (accept) => {
    const note = v.note.trim(); const rec = v.recovery.trim();
    const problems = kind === 'assign' ? { partnerId: v.type !== 'OWN_CREW' && !v.partnerId && t('dl.v.partner') }
      : kind === 'rectify' ? { note: !len(note, 5, 1000) && t('dl.v.rectifyNote'), file: (!v.file && t('dl.v.file')) || (v.file && !FILE_OK.test(v.file.type || '') && t('sign.v.fileType')) }
        : { note: (!accept && !len(note, 5, 1000) && t('dl.v.backNote')) || (note.length > 1000 && t('ho.v.note')), recovery: accept && rec !== '' && !money(rec) && t('dl.v.recovery') };
    if (!check(act.setError, problems, summary(tf))) return;
    const done = await act.go(async () => {
      if (kind === 'assign') return post(`/dlp/complaints/${c.id}/assign`, { responsibleType: v.type, ...(v.type !== 'OWN_CREW' ? { partnerId: Number(v.partnerId) } : {}) });
      if (kind === 'rectify') {
        const key = `${v.file.name}|${v.file.size}|${v.file.lastModified}`;
        if (stored.current?.key !== key) {
          setPhase('upload');
          try { stored.current = { key, id: (await uploadFile(v.file, { transport, entity: 'dlp_complaints', entityId: c.id, stripExif: true })).id }; } catch (err) { throw Object.assign(err instanceof Error ? err : new Error(String(err)), { details: [{ field: 'file', message: t('sign.v.upload') }] }); }
        }
        setPhase('save');
        return post(`/dlp/complaints/${c.id}/rectify`, { note, fileId: stored.current.id });
      }
      return post(`/dlp/complaints/${c.id}/verify`, { accept, ...(note ? { note } : {}), ...(accept && party && rec !== '' ? { recovery: Number(rec) } : {}) });
    });
    setPhase(null);
    if (done) { onDone(); return; }
    act.setError((er) => moved(er, { fileId: 'file' }));
  };
  const title = t(`dl.doOf.${kind}`, { doc: c.docNo });
  return <form className="form-grid" id="dc-act-form" onSubmit={(e) => { e.preventDefault(); run(true); }} noValidate aria-label={title} data-testid="dc-act-form">
    <h3>{title}</h3>
    <p className="muted small">{c.description}</p>
    <FormErrors error={act.error} labels={labels} testid="dc-act-errors" action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => { act.reload(); onClose(); }} data-testid="dc-act-reload">{t('dl.reload')}</button> : null} />
    {kind === 'assign' && <>
      <Field name="responsibleType" label={t('dl.f.party')} error={act.error}><select id={`ty-${c.id}`} name="responsibleType" value={v.type} onChange={(e) => set('type', e.target.value)} data-testid={`dc-type-${c.id}`}>{PARTIES.map((x) => <option key={x} value={x}>{t(`dl.party.${x}`)}</option>)}</select></Field>
      {v.type !== 'OWN_CREW' && <Field name="partnerId" label={t('dl.f.partnerId')} error={act.error} hint={p.partners.length ? undefined : t('dl.u.noPartners')}><select id={`pa-${c.id}`} name="partnerId" value={v.partnerId} onChange={(e) => set('partnerId', e.target.value)} data-testid={`dc-partner-${c.id}`}><option value="">{t('f.choose')}</option>{p.partners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
    </>}
    {kind === 'rectify' && <Field name="file" label={t('dl.f.evidence')} error={act.error} hint={v.file ? t('sign.u.chosen', { name: v.file.name }) : t('dl.u.evidence')}><input id={`fi-${c.id}`} name="file" type="file" accept="image/*,.pdf" onChange={(e) => set('file', e.target.files?.[0] ?? null)} data-testid={`dc-file-${c.id}`} /></Field>}
    {kind === 'verify' && party && <Field name="recovery" label={t('dl.f.recovery')} error={act.error} hint={t('dl.u.recovery', { party: c.partner ?? t(`dl.party.${c.responsibleType}`) })}><input id={`rc-${c.id}`} name="recovery" inputMode="decimal" autoComplete="off" value={v.recovery} onChange={(e) => set('recovery', e.target.value)} data-testid={`dc-recovery-${c.id}`} /></Field>}
    {kind === 'verify' && !party && <p className="muted small" data-testid={`dc-no-recovery-${c.id}`}>{t('dl.u.noRecovery')}</p>}
    {kind === 'verify' && c.rectification && <p className="small" data-testid={`dc-rectified-${c.id}`}>{t('dl.rectifiedBy', { who: c.rectifiedBy, note: c.rectification })}</p>}
    {kind !== 'assign' && <Field name="note" label={t('f.note')} error={act.error} hint={kind === 'rectify' ? t('dl.u.rectifyNote') : t('dl.u.verifyNote')}><input id={`nt-${c.id}`} name="note" maxLength={1000} autoComplete="off" value={v.note} onChange={(e) => set('note', e.target.value)} data-testid={`dc-note-${c.id}`} /></Field>}
    {phase && <p role="status" className="muted" data-testid="dc-phase">{phase === 'upload' ? t('sign.uploading') : t('saving')}</p>}
    <div className="actions-row ff-actionbar">
      {kind === 'verify' ? <>
        <button type="submit" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} data-testid={`dc-close-${c.id}`}>{t('dl.close')}</button>
        <button type="button" className="btn" disabled={act.busy} onClick={() => run(false)} data-testid={`dc-back-${c.id}`}>{t('dl.sendBack')}</button>
      </> : <button type="submit" className="btn btn-primary" disabled={act.busy} aria-busy={act.busy || undefined} data-testid={`dc-save-${c.id}`}>{act.busy ? t('saving') : t('save')}</button>}
      <button type="button" className="btn" onClick={onClose} data-testid="dc-cancel">{t('cancel')}</button>
    </div>
  </form>;
}

const EMPTY_W = { assetId: '', claimedOn: '', description: '' };
const NEXT = { OPEN: ['ACCEPTED', 'REJECTED'], ACCEPTED: ['RESOLVED'] };
function Claims({ t, p }) {
  const tf = useT('fin'); const add = useAct(); const move = useAct();
  const [v, setV] = useState(EMPTY_W); const [added, setAdded] = useState(null); const [moved2, setMoved] = useState(null);
  const today = istToday(); const asset = p.assets.find((a) => String(a.id) === v.assetId);
  const labels = { assetId: t('ca.f.tagNo'), claimedOn: t('dl.f.claimedOn'), description: t('f.description') };
  const make = async (e) => {
    e.preventDefault(); setAdded(null);
    const problems = {
      assetId: !v.assetId && t('dl.v.asset'),
      claimedOn: (!dateOk(v.claimedOn) && t('dl.v.claimedOn')) || (v.claimedOn > today && t('dl.v.claimedFuture', { today })) || (asset?.warrantyUntil && v.claimedOn > asset.warrantyUntil && t('dl.v.warranty', { tag: asset.tagNo, on: asset.warrantyUntil })),
      description: !len(v.description, 5, 1000) && t('dl.v.description'),
    };
    if (!check(add.setError, problems, summary(tf))) return;
    const w = await add.go(() => post(`/dlp/periods/${p.id}/claims`, { assetId: Number(v.assetId), claimedOn: v.claimedOn, description: v.description.trim() }));
    if (w) { setAdded(w.docNo); setV(EMPTY_W); return; }
    // the warranty and the day are refused without a field: they are about the day of the claim
    add.setError((er) => atField(er, 422, 'claimedOn'));
  };
  const step = async (w, status) => { setMoved(null); if (await move.go(() => post(`/dlp/claims/${w.id}`, { status }))) setMoved({ doc: w.docNo, status }); };
  return <Card title={t('dl.claims')} testid="dp-claims">
    {moved2 && <p role="status" data-testid="wc-moved">{t('dl.claimMoved', { doc: moved2.doc, status: t(`dl.st.${moved2.status}`) })}</p>}
    <FormErrors error={move.error} labels={{}} testid="wc-move-errors" action={move.error?.status === 409 ? <button type="button" className="btn" onClick={move.reload} data-testid="wc-reload">{t('dl.reload')}</button> : null} />
    {!p.claims.length ? <EmptyState compact title={t('dl.noClaims')} message={t('dl.noClaimsBody')} /> : <ul className="plain-list">{p.claims.map((w) => <li key={w.id} className="pay-line" data-testid="dp-claim" data-status={w.status}>
      <span>{w.docNo} · {w.asset} · {w.claimedOn} · {w.description} <Badge t={t} status={w.status} /></span>
      {p.can.manage && (NEXT[w.status] ?? []).length > 0 && <span className="actions-row">{NEXT[w.status].map((s) => <button key={s} type="button" className="btn btn-small" disabled={move.busy} aria-label={t(`dl.claimDoOf.${s}`, { doc: w.docNo })} onClick={() => step(w, s)} data-testid={`dp-claim-${s}-${w.id}`}>{t(`dl.claimDo.${s}`)}</button>)}</span>}
    </li>)}</ul>}
    {p.can.manage && p.assets.length > 0 && <form className="form-grid" onSubmit={make} noValidate aria-label={t('dl.addClaim')} data-testid="dp-claim-form">
      <h3>{t('dl.addClaim')}</h3>
      {added && <p role="status" data-testid="wc-added">{t('dl.claimAdded', { doc: added })}</p>}
      <FormErrors error={add.error} labels={labels} testid="wc-errors" />
      <Field name="assetId" label={t('ca.f.tagNo')} error={add.error}><select id="wc-asset" name="assetId" value={v.assetId} onChange={(e) => setV({ ...v, assetId: e.target.value })} data-testid="wc-asset"><option value="">{t('f.choose')}</option>{p.assets.map((a) => <option key={a.id} value={a.id}>{a.tagNo} {a.description}{a.warrantyUntil ? ` · ${t('dl.warrantyTo', { on: a.warrantyUntil })}` : ''}</option>)}</select></Field>
      <Field name="claimedOn" label={t('dl.f.claimedOn')} error={add.error} hint={asset?.warrantyUntil ? t('dl.u.claimedTo', { on: asset.warrantyUntil < today ? asset.warrantyUntil : today }) : t('dl.u.claimedOn', { today })}><input id="wc-on" name="claimedOn" type="date" max={asset?.warrantyUntil && asset.warrantyUntil < today ? asset.warrantyUntil : today} value={v.claimedOn} onChange={(e) => setV({ ...v, claimedOn: e.target.value })} data-testid="wc-on" /></Field>
      <Field name="description" label={t('f.description')} error={add.error} hint={t('dl.u.description')}><input id="wc-desc" name="description" maxLength={1000} autoComplete="off" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} data-testid="wc-desc" /></Field>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn" disabled={add.busy} aria-busy={add.busy || undefined} data-testid="wc-add">{add.busy ? t('saving') : t('dl.addClaim')}</button></div>
    </form>}
    {p.can.manage && !p.assets.length && <p className="muted small" data-testid="wc-no-assets">{t('dl.noAssets')}</p>}
  </Card>;
}

export function DlpComplaints() {
  const t = useT('close'); useT('fin'); usePageTitle(t('dc.title'));
  const session = useSession(); const canExport = holds(session, 'dlp.export');
  const search = useSearch();
  const params = { status: COMPLAINT_ST.includes(search.get('status')) ? search.get('status') : '', overdue: search.get('overdue') === '1' ? '1' : '', projectId: idOf(search.get('projectId')) };
  const current = idOf(search.get(NOTICE));
  const q = useQuery({ queryKey: ['close', 'dlp', 'complaints', params], queryFn: () => read(`/dlp/complaints${qs(params)}`), retry: false, placeholderData: keepPreviousData });
  const dash = useQuery({ queryKey: ['close', 'dlp', 'dash'], queryFn: () => read('/dlp/dashboard'), retry: false });
  const exp = useAct(); const [exported, setExported] = useState(null);
  const projects = projectsOf(dash.data?.periods);
  const project = params.projectId ? projects.find((p) => String(p.id) === params.projectId) : null;
  const to = (o) => { setExported(null); navigateTo(`/close/dlp/complaints${qs(o)}`); };
  const any = Boolean(params.status || params.overdue || params.projectId);
  return <Guard q={q} title={t('dc.title')}>{(rows) => {
    const n = rows.length;
    const exportCsv = async () => {
      setExported(null);
      const done = await exp.go(async () => { await downloadReport(`/api/v1/close/dlp/complaints/export${qs(params)}`, 'dlp-complaints.csv'); return true; });
      if (done) setExported(n);
    };
    return <section className={pageClass} aria-labelledby="dc-h" aria-busy={q.isPlaceholderData || undefined} data-testid="close-dlp-complaints">
      <PageHeader id="dc-h" title={t('dc.title')} subtitle={t('dc.subtitle')} actions={<>
        <Link className="btn" to={`/close/dlp${qs({ projectId: params.projectId })}`} data-testid="dc-to-overview">{t('dl.back')}</Link>
        {canExport && <button type="button" className="btn" disabled={exp.busy || !n} aria-busy={exp.busy || undefined} aria-describedby="dc-export-scope" onClick={exportCsv} data-testid="dc-export">{exp.busy ? t('ca.exporting') : t('ca.export')}</button>}
      </>} />
      <div className="filters" role="group" aria-label={t('dc.filter')}>
        <Field name="dc-project" label={t('f.project')}><select id="dc-project" value={params.projectId} onChange={(e) => to({ ...params, projectId: e.target.value })} data-testid="dc-project"><option value="">{t('f.allProjects')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></Field>
        <Field name="dc-status" label={t('f.status')}><select id="dc-status" value={params.status} onChange={(e) => to({ ...params, status: e.target.value })} data-testid="dc-status"><option value="">{t('dc.all')}</option>{COMPLAINT_ST.map((s) => <option key={s} value={s}>{t(`dl.st.${s}`)}</option>)}</select></Field>
        <label className="check"><input type="checkbox" checked={Boolean(params.overdue)} onChange={(e) => to({ ...params, overdue: e.target.checked ? '1' : '' })} data-testid="dc-overdue" /> {t('dc.overdueOnly')}</label>
        {any && <button type="button" className="btn" onClick={() => to({})} data-testid="dc-clear">{t('tp.clear')}</button>}
      </div>
      <p className="muted" data-testid="dc-scope">{t('dc.scope', { n, project: project ? project.code : t('f.allProjects'), status: params.status ? t(`dl.st.${params.status}`) : t('dc.allStatuses'), overdue: params.overdue ? t('dc.onlyOverdue') : '' })} {t('dc.timesIst')}</p>
      {n >= CAP && <p className="muted" role="note" data-testid="dc-capped">{t('ca.capped', { n: CAP })}</p>}
      {canExport && <p className="muted small" id="dc-export-scope" data-testid="dc-export-scope">{t('dc.exportScope', { n })}</p>}
      <FormErrors error={exp.error} labels={{}} testid="dc-export-errors" />
      {exported != null && <p role="status" data-testid="dc-exported">{t('dc.exported', { n: exported })}</p>}
      {!n ? <EmptyState title={any ? t('dc.noMatch') : t('dl.noComplaints')} message={any ? t('dc.noneBody') : t('dc.noneYet')} action={any ? <button type="button" className="btn" onClick={() => to({})} data-testid="dc-clear-empty">{t('tp.clear')}</button> : null} />
        : <Card title={t('dc.title')} testid="dc-list"><ComplaintTable t={t} rows={rows} links current={current} /></Card>}
    </section>;
  }}</Guard>;
}
