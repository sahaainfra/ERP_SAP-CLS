import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { attp, dayIST } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Today's Attendance by Site (HR, part 07.05): for each site the people deployed, those expected today (not on a weekly off or a holiday by their shift and calendar, 07.04), present, absent, late, punches outside the fence,
// rejected, waiting for a visit approval, with a bar of present against absent. A count opens the punches behind it. Export gives the table as CSV. HR sets, per site, whether a selfie is asked and the accuracy and fence
// tolerance used (the fence itself is drawn on the site, 02.02).
// P207: the day, the project and the punches opened are in the address (`date=`, `project=`, `open=<site>.<bucket>`), so a reload, a shared link or Back shows the same; the time the report was read is said with the
// totals; the settings say what is wrong before they are sent, show they are being saved and cannot be sent twice; 44 px targets, the counts that open punches included; the texts in en, hi and te.
const BUCKETS = { present: ['ACCEPTED,FLAGGED', 'todayAttendance.present'], rejected: ['REJECTED', 'todayAttendance.rejected'], pending: ['PENDING', 'people.waitingForAVisitApproval'], flagged: ['FLAGGED', 'people.flagged'] };
/** The report's parameters in the address: today, every project and nothing opened when absent. */
export function todayParamsOf(search) {
  const p = new URLSearchParams(search);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(p.get('date') ?? '') ? p.get('date') : dayIST(0);
  const [site, bucket] = (p.get('open') ?? '').split('.');
  return { date, projectId: /^\d+$/.test(p.get('project') ?? '') ? p.get('project') : '', open: /^\d+$/.test(site ?? '') && BUCKETS[bucket] ? { siteId: Number(site), bucket } : null };
}
/** What is wrong with a site's punch settings before they are sent: each number in its range, and the accuracy that rejects not below the one that flags. */
export function checkSettings(f) {
  const out = {};
  const n = (v) => (v === '' || v == null ? NaN : Number(v));
  for (const [k, min, max] of [['flagAccuracyM', 5, 1000], ['rejectAccuracyM', 10, 5000], ['toleranceM', 0, 100]]) { const x = n(f[k]); if (!Number.isInteger(x) || x < min || x > max) out[k] = [min, max]; }
  if (!out.flagAccuracyM && !out.rejectAccuracyM && n(f.rejectAccuracyM) < n(f.flagAccuracyM)) out.rejectAccuracyM = 'order';
  return out;
}
export default function TodayAttendancePage() {
  const t = useT('hr');
  usePageTitle(t('todayAttendance.todaySAttendance'));
  const qc = useQueryClient();
  const [prm, setPrm] = useState(() => todayParamsOf(window.location.search));
  useEffect(() => { const back = () => setPrm(todayParamsOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const { date, projectId } = prm;
  const setDate = (x) => { setPrm((v) => ({ ...v, date: x, open: null })); writeParam('date', x, dayIST(0)); writeParam('open', ''); };
  const setProjectId = (x) => { setPrm((v) => ({ ...v, projectId: x, open: null })); writeParam('project', x); writeParam('open', ''); };
  const setOpen = (o) => { setPrm((v) => ({ ...v, open: o })); writeParam('open', o ? `${o.siteId}.${o.bucket}` : ''); };
  const q = useQuery({ queryKey: ['att', 'report', date, projectId], queryFn: () => attp.report({ date, projectId: projectId || undefined }), retry: false });
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.theAttendanceReport')} permission="att.punch.view" />;
  const d = q.data;
  const openRow = prm.open && d?.rows.find((r) => r.siteId === prm.open.siteId);
  const drill = openRow ? { site: openRow.site, siteId: openRow.siteId, bucket: prm.open.bucket } : null;
  const qs = new URLSearchParams(Object.entries({ date, projectId }).filter(([, v]) => v)).toString();
  return (
    <section aria-labelledby="td-title" data-testid="today" className="hr-cls hr-workspace">
      <PageHeader id="td-title" title={t('todayAttendance.todaySAttendance')} />
      <form className="srch-form" aria-label={t('todayAttendance.parameters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('todayAttendance.day')} name="date" error={null}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="td-date" /></Field>
        <LookupField id="td-project" label={t('todayAttendance.project')} lookup="iam/projects" value={projectId} onChange={(x) => setProjectId(x)} />
        <a className="btn" href={`/api/v1/att/report/today/export?${qs}`} data-testid="td-export"><Truncate text={t('todayAttendance.exportCsv')} /></a>
        <button type="button" className="btn" onClick={() => window.print()}><Truncate text={t('todayAttendance.print')} /></button>
      </form>
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('todayAttendance.loadingTheReport')} rows={4} /> : d.rows.length === 0 ? <EmptyState title={t('todayAttendance.noSiteToShow')} message={t('todayAttendance.emptyHelp')} /> : (
        <>
          <p className="muted small hr-asof" data-testid="td-asof">{t('todayAttendance.shownRead', { n: d.rows.length, ...readAt(q.dataUpdatedAt) })}</p>
          <dl className="op-figures" data-testid="td-totals"><div><dt>{t('todayAttendance.expected')}</dt><dd>{d.totals.expected}</dd></div><div><dt>{t('todayAttendance.present')}</dt><dd data-testid="td-present">{d.totals.present}</dd></div><div><dt>{t('todayAttendance.absent')}</dt><dd>{d.totals.absent}</dd></div><div><dt>{t('todayAttendance.late')}</dt><dd>{d.totals.late}</dd></div><div><dt>{t('todayAttendance.outsideTheFence')}</dt><dd>{d.totals.outsideFence}</dd></div><div><dt>{t('todayAttendance.openAnomalies')}</dt><dd>{d.totals.openAnomalies}</dd></div></dl>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('todayAttendance.bySite')}>
            <table className="grid" data-testid="td-table"><thead><tr><th>{t('todayAttendance.site')}</th><th className="num">{t('todayAttendance.deployed')}</th><th className="num">{t('todayAttendance.expected')}</th><th className="num">{t('todayAttendance.present')}</th><th className="num">{t('todayAttendance.absent')}</th><th className="num">{t('todayAttendance.late')}</th><th className="num">{t('todayAttendance.outsideFence')}</th><th className="num">{t('todayAttendance.rejected')}</th><th className="num">{t('todayAttendance.waiting')}</th><th>{t('todayAttendance.presentOfExpected')}</th></tr></thead>
              <tbody>{d.rows.map((r) => {
                const pct = r.expected ? Math.min(100, Math.round((r.present / r.expected) * 100)) : 0;
                const open = (bucket) => setOpen({ siteId: r.siteId, bucket });
                return (
                  <tr key={r.siteId} data-testid="td-row"><th scope="row" data-label={t('todayAttendance.site')}>{r.project} / {r.site}</th><td className="num" data-label={t('todayAttendance.deployed')}>{r.deployed}</td><td className="num" data-label={t('todayAttendance.expected')}>{r.expected}</td>
                    <td className="num" data-label={t('todayAttendance.present')}><button type="button" className="btn-link" onClick={() => open('present')} aria-label={t('todayAttendance.openPresent', { n: r.present, site: r.site })} data-testid="td-open-present">{r.present}</button></td><td className="num" data-label={t('todayAttendance.absent')}>{r.absent}</td><td className="num" data-label={t('todayAttendance.late')}>{r.late}</td>
                    <td className="num" data-label={t('todayAttendance.outsideFence')}><button type="button" className="btn-link" onClick={() => open('rejected')} aria-label={t('todayAttendance.openOutside', { n: r.outsideFence, site: r.site })} data-testid="td-open-outside">{r.outsideFence}</button></td><td className="num" data-label={t('todayAttendance.rejected')}><button type="button" className="btn-link" onClick={() => open('rejected')} aria-label={t('todayAttendance.openRejected', { n: r.rejected, site: r.site })} data-testid="td-open-rejected">{r.rejected}</button></td>
                    <td className="num" data-label={t('todayAttendance.waiting')}><button type="button" className="btn-link" onClick={() => open('pending')} aria-label={t('todayAttendance.openPending', { n: r.pending, site: r.site })} data-testid="td-open-pending">{r.pending}</button></td>
                    <td data-label={t('todayAttendance.presentOfExpected')}><span className="att-bar" role="img" aria-label={t('todayAttendance.pctPresent', { pct })}><span className="att-bar-fill" style={{ inlineSize: `${pct}%` }} /></span> {pct}%</td></tr>
                );
              })}</tbody></table>
          </div>
        </>
      )}
      {drill && <Drill drill={drill} date={date} close={() => setOpen(null)} />}
      <Settings sites={d?.rows ?? []} refresh={() => qc.invalidateQueries({ queryKey: ['att'] })} />
      <p className="small hr-links"><Link to="/att/anomalies"><Truncate text={t('todayAttendance.attendanceAnomalies')} /></Link> · <Link to="/hr/deployment-board"><Truncate text={t('todayAttendance.deploymentBoard')} /></Link></p>
    </section>
  );
}

function Drill({ drill, date, close }) {
  const t = useT('hr');
  const [result] = BUCKETS[drill.bucket];
  const q = useQuery({ queryKey: ['att', 'drill', drill.siteId, date, drill.bucket], queryFn: async () => { const out = []; for (const r of result.split(',')) out.push(...(await attp.list({ siteId: drill.siteId, date, result: r, limit: 200 })).data); return out.sort((a, b) => b.effectiveTime.localeCompare(a.effectiveTime)); }, retry: false });
  return (
    <section className="mdm-panel" aria-labelledby="dr-title" data-testid="td-drill">
      <h2 id="dr-title">{t('todayAttendance.at', { v: t(BUCKETS[drill.bucket][1]) ?? '', site: drill.site ?? '' })}</h2>
      {q.isPending ? <Skeleton label={t('todayAttendance.loadingThePunches')} rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.length === 0 ? <EmptyState compact title={t('todayAttendance.noPunch')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('todayAttendance.punches')}><table className="grid"><thead><tr><th>{t('todayAttendance.person')}</th><th>{t('todayAttendance.punch')}</th><th>{t('todayAttendance.time')}</th><th>{t('todayAttendance.method')}</th><th>{t('todayAttendance.result')}</th></tr></thead>
          <tbody>{q.data.map((p) => <tr key={p.id} data-testid="td-drill-row"><td data-label={t('todayAttendance.person')}>{p.person} <span className="muted small">{p.code}</span></td><td data-label={t('todayAttendance.punch')}>{p.type === 'IN' ? t('todayAttendance.in') : t('todayAttendance.out')}</td><td data-label={t('todayAttendance.time')}>{formatDateTime(p.effectiveTime)}</td><td data-label={t('todayAttendance.method')}>{p.method.toLowerCase()}{p.offline ? t('todayAttendance.offline') : ''}</td><td data-label={t('todayAttendance.result')}>{p.result.toLowerCase()}{p.reasonText ? `: ${p.reasonText}` : ''}{p.flags.length ? ` (${p.flags.join(', ').toLowerCase().replace(/_/g, ' ')})` : ''}</td></tr>)}</tbody></table></div>
      )}
      <ActionBar><button type="button" className="btn" onClick={close} data-testid="td-drill-close"><Truncate text={t('todayAttendance.close')} /></button></ActionBar>
    </section>
  );
}

function Settings({ sites, refresh }) {
  const t = useT('hr');
  const [siteId, setSiteId] = useState('');
  const q = useQuery({ queryKey: ['att', 'settings', siteId], queryFn: () => attp.settings(siteId), enabled: Boolean(siteId), retry: false });
  const [v, setV] = useState(null);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const s = q.data;
  const f = v ?? (s ? { selfieMode: s.selfieMode, flagAccuracyM: s.flagAccuracy, rejectAccuracyM: s.rejectAccuracy, toleranceM: s.tolerance, kioskEnabled: s.kioskEnabled } : null);
  const set = (p) => setV({ ...f, ...p });
  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    setNote(null);
    const local = checkSettings(f);
    if (Object.keys(local).length) { setError({ form: t('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, m === 'order' ? t('todayAttendance.check.order') : t('todayAttendance.check.range', { min: m[0], max: m[1] })])) }); return; }
    setError(null); setBusy(true);
    try { await attp.setSettings(siteId, { selfieMode: f.selfieMode, flagAccuracyM: Number(f.flagAccuracyM), rejectAccuracyM: Number(f.rejectAccuracyM), toleranceM: Number(f.toleranceM), kioskEnabled: f.kioskEnabled, version: s.rowVersion }); setNote(t('todayAttendance.noteSaved')); setV(null); q.refetch(); refresh(); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  if (!sites.length) return null;
  return (
    <section className="mdm-panel" aria-labelledby="st-title" data-testid="td-settings">
      <h2 id="st-title">{t('todayAttendance.punchSettingsOfA')}</h2>
      <Field label={t('todayAttendance.site')} name="site" error={null}><select value={siteId} onChange={(e) => { setSiteId(e.target.value); setV(null); }} data-testid="st-site"><option value="">{t('todayAttendance.chooseASite')}</option>{sites.map((r) => <option key={r.siteId} value={r.siteId}>{r.site}</option>)}</select></Field>
      {s && f && (
        <form className="mdm-fields" onSubmit={save} noValidate aria-label={t('todayAttendance.punchSettings')}>
          <Field label={t('todayAttendance.selfie')} name="selfieMode" error={error}><select value={f.selfieMode} disabled={!s.can.edit} onChange={(e) => set({ selfieMode: e.target.value })} data-testid="st-selfie"><option value="NONE">{t('todayAttendance.notAsked')}</option><option value="OPTIONAL">{t('todayAttendance.optional')}</option><option value="REQUIRED">{t('todayAttendance.required')}</option></select></Field>
          <Field label={t('todayAttendance.flagAPunchWhen')} name="flagAccuracyM" error={error}><input type="number" min="5" max="1000" value={f.flagAccuracyM} disabled={!s.can.edit} onChange={(e) => set({ flagAccuracyM: e.target.value })} data-testid="st-flag" /></Field>
          <Field label={t('todayAttendance.rejectAPunchWhen')} name="rejectAccuracyM" error={error}><input type="number" min="10" max="5000" value={f.rejectAccuracyM} disabled={!s.can.edit} onChange={(e) => set({ rejectAccuracyM: e.target.value })} data-testid="st-reject" /></Field>
          <Field label={t('todayAttendance.fenceToleranceAtThe')} name="toleranceM" error={error}><input type="number" min="0" max="100" value={f.toleranceM} disabled={!s.can.edit} onChange={(e) => set({ toleranceM: e.target.value })} /></Field>
          <label className="check"><input type="checkbox" checked={f.kioskEnabled} disabled={!s.can.edit} onChange={(e) => set({ kioskEnabled: e.target.checked })} />{' '}{t('todayAttendance.theKioskMayBe')}</label>
          {error?.form && <p className="field-error" role="alert" data-testid="st-error">{error.form}</p>}
          {s.can.edit ? <ActionBar><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="st-save"><Truncate text={busy ? t('requisition.working') : t('todayAttendance.save')} /></button></ActionBar> : <p className="muted">{t('todayAttendance.onlyHrChangesThese')}</p>}
        </form>
      )}
      {note && <p role="status" className="mdm-banner" data-testid="st-note">{note}</p>}
    </section>
  );
}
