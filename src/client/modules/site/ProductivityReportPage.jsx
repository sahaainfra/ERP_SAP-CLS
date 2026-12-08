import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { LOSS_CODES, fetchSiteFile, fmtDate, fmtPct, fmtQty, st, today } from './api.js';
import { ProdFilters, qsOf, rangeError, useFilters } from './ProductivityDashboardPage.jsx';
import { checkLoss } from './checks.js';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, Summary, mineOf } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Productivity Variance and Loss Reasons (part 14.06, FR-03, FR-04): output per man-day and machine-hour against the norm by activity, work type, crew, contractor, site or week; the man-days lost by reason with the losses the
// site records; the benchmarks of a work type across the sites; the records behind every figure; exports to Excel, CSV and PDF.
// P404: the filters and the grouping in the address (a dashboard link, a reload and Back open the same report); the dates checked first; a loss checked before it is saved (the site, the day, the reason,
// hours above zero up to 240) in a summary linked to the field, what was typed kept when the server refuses; removing a loss asked first; the exports with a working label that say what went wrong;
// "Read on … at …" (India time); the totals as labelled values; each chart's exact values in its table; the tables with row headers in labelled regions. Who may record and see stays the server's.
const GROUPS = ['ACTIVITY', 'WORK_TYPE', 'CREW', 'CONTRACTOR', 'SITE', 'WEEK'];
const DRILL = { ACTIVITY: 'activity', WORK_TYPE: 'workType', CREW: 'crew', CONTRACTOR: 'contractor', SITE: 'site' };
const FORMATS = ['xlsx', 'csv', 'pdf'];
function LossForm({ t, sites, activities }) {
  const [f, setF] = useState({ siteId: sites.length === 1 ? String(sites[0].id) : '', date: today(), activityCode: '', reasonCode: 'IDLE', hoursLost: '', note: '' });
  const act = useAct('site'); const { busy, error, note } = act;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async (e) => {
    e.preventDefault();
    const found = checkLoss(f, { today: today() }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('save', () => st.prodLossCreate({ siteId: Number(f.siteId), date: f.date, activityCode: f.activityCode || null, reasonCode: f.reasonCode, hoursLost: Number(f.hoursLost), note: f.note.trim() || null }), t('prr.lossSaved'))) setF((x) => ({ ...x, hoursLost: '', note: '' }));
  };
  const fieldOf = { siteId: ['pr-loss-site', t('f.site')], date: ['pr-loss-date', t('f.date')], activityCode: ['pr-loss-activity', t('cnd.prg.activity')], reasonCode: ['pr-loss-reason', t('cnd.prd.reason')], hoursLost: ['pr-loss-hours', t('cnd.prd.hours')], note: ['pr-loss-note', t('cnd.notes')] };
  return (
    <form className="mdm-panel no-print st-params" onSubmit={save} aria-labelledby="pr-loss-h" noValidate data-testid="pr-loss-form"><h2 id="pr-loss-h">{t('cnd.prd.recordLoss')}</h2><p className="muted">{t('cnd.prd.recordLossHelp')}</p>
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="pr-loss-save" testid="pr-loss-error" />
      {note && <p className="mdm-banner" role="status" data-testid="pr-loss-note">{note}</p>}
      <div className="form-grid">
        <Field label={t('f.site')} name="siteId" error={error}><select id="pr-loss-site" value={f.siteId} onChange={(e) => set('siteId', e.target.value)} data-testid="pr-loss-site"><option value="">{t('f.chooseSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}</select></Field>
        <Field label={t('f.date')} name="date" error={error}><input id="pr-loss-date" type="date" value={f.date} max={today()} onChange={(e) => set('date', e.target.value)} data-testid="pr-loss-date" /></Field>
        <Field label={t('cnd.prg.activity')} name="activityCode" error={error}><select id="pr-loss-activity" value={f.activityCode} onChange={(e) => set('activityCode', e.target.value)} data-testid="pr-loss-activity"><option value="">{t('cnd.prd.wholeSite')}</option>{activities.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}</select></Field>
        <Field label={t('cnd.prd.reason')} name="reasonCode" error={error}><select id="pr-loss-reason" value={f.reasonCode} onChange={(e) => set('reasonCode', e.target.value)} data-testid="pr-loss-reason">{LOSS_CODES.map((c) => <option key={c} value={c}>{t(`cnd.prd.r.${c}`)}</option>)}</select></Field>
        <Field label={t('cnd.prd.hours')} name="hoursLost" error={error} hint={t('prr.hoursHint')}><input id="pr-loss-hours" type="number" min="0" max="240" step="0.5" inputMode="decimal" value={f.hoursLost} onChange={(e) => set('hoursLost', e.target.value)} data-testid="pr-loss-hours" /></Field>
        <Field label={t('cnd.notes')} name="note" error={error}><input id="pr-loss-note" value={f.note} maxLength={500} onChange={(e) => set('note', e.target.value)} data-testid="pr-loss-note-input" /></Field>
      </div>
      <div className="actions-row st-row-actions"><button type="submit" id="pr-loss-save" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="pr-loss-save">{busy === 'save' ? t('cls.working') : t('act.save')}</button></div>
    </form>
  );
}

export default function ProductivityReportPage() {
  const t = useT('site'); usePageTitle(t('cnd.prr.title')); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [f, set] = useFilters({ groupBy: 'ACTIVITY' }); const by = GROUPS.includes(f.groupBy) ? f.groupBy : 'ACTIVITY'; const bad = rangeError(t, f);
  const act = useAct('site'); const { busy, error, note } = act;
  const qs = qsOf(f, { groupBy: by });
  const q = useQuery({ queryKey: ['site', 'prod-report', qs], queryFn: () => st.prodReport(qs), enabled: !bad, retry: false, placeholderData: (x) => x });
  const meta = useQuery({ queryKey: ['site', 'prod-dashboard', qsOf(f)], queryFn: () => st.prodDashboard(qsOf(f)), enabled: !bad, retry: false, placeholderData: (x) => x });
  const oq = useQuery({ queryKey: ['site', 'prod-options', f.projectId], queryFn: () => st.prodOptions(f.projectId), enabled: Boolean(f.projectId), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('cnd.prr.title')} permission="site.productivity.view" />;
  const r = bad ? null : q.data; const sites = (meta.data?.sites ?? []).filter((s) => s.canRecord);
  const canExport = !session.data || perms.includes('site.productivity.export');
  const exp = (format) => act.run(format, () => fetchSiteFile(`/productivity/report/export?${qs}&format=${format}`, { name: `productivity.${format}`, t }), t('dr.downloaded', { f: format.toUpperCase() }));
  const remove = async (l) => { if (act.ask(t('prr.removeAsk', { d: fmtDate(l.date), s: l.siteCode }))) await act.run(`rm-${l.id}`, () => st.prodLossRemove(l.id), t('prr.removed')); };
  const groupName = t(`cnd.prr.g.${by}`);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="pr-h" data-testid="site-productivity-report">
      <PageHeader id="pr-h" title={t('cnd.prr.title')} />
      <ProdFilters t={t} f={f} set={set} projects={meta.data?.projects ?? []} sites={meta.data?.sites ?? []} error={bad} testId="pr" />
      <div className="mdm-panel no-print st-params"><div className="form-grid"><Field label={t('cnd.prr.groupBy')} name="groupBy"><select id="pr-groupby" value={by} onChange={(e) => set({ groupBy: e.target.value })} data-testid="pr-groupby">{GROUPS.map((g) => <option key={g} value={g}>{t(`cnd.prr.g.${g}`)}</option>)}</select></Field></div>
        <Summary t={t} error={error} fieldOf={{}} fallback="pr-actions" testid="pr-file-error" />
        {note && <p className="muted" role="status" data-testid="pr-file-note">{note}</p>}
        {r && <div className="actions-row st-row-actions" id="pr-actions" tabIndex={-1}>{canExport && FORMATS.map((x) => <button key={x} type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === x} onClick={() => exp(x)} aria-label={t('rep.exportOf', { f: x.toUpperCase() })} data-testid={`pr-export-${x}`}>{busy === x ? t('cls.working') : x.toUpperCase()}</button>)}<Link className="st-tab" to={`/site/productivity?${qsOf(f)}`}>{t('cnd.prd.title')}</Link></div>}
      </div>
      {q.isPending && !bad && <Skeleton label={t('cnd.prr.title')} rows={6} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {r && (
        <>
          <AsOf query={q} t={t} testid="pr-read" />
          <section className="mdm-panel" aria-labelledby="pr-totals-h" data-testid="pr-totals"><h2 id="pr-totals-h">{fmtDate(r.from)} – {fmtDate(r.to)}</h2>
            <dl className="kv"><div><dt>{t('cnd.prd.efficiency')}</dt><dd data-testid="pr-total-efficiency">{fmtPct(r.efficiency)}</dd></div><div><dt>{t('cnd.prd.lost')}</dt><dd data-testid="pr-total-lost">{fmtQty(r.lostManDays)} {t('prd.manDaysUnit')}</dd></div><div><dt>{t('cnd.prd.records')}</dt><dd data-testid="pr-total-records">{r.records}</dd></div><div><dt>{t('cnd.prd.toCheck')}</dt><dd>{r.outlierCount}</dd></div></dl>
          </section>
          <section className="mdm-panel" aria-labelledby="pr-groups-h" data-testid="pr-groups"><h2 id="pr-groups-h">{groupName}</h2>
            {r.groups.length === 0 ? <p className="muted" data-testid="pr-empty">{t('cnd.prd.noData')}</p> : (
              <>
                <Chart type="bar" data={{ categories: r.groups.map((g) => String(g.label).replace('UOM:', '').slice(0, 14)), series: [{ name: t('cnd.prd.efficiency'), values: r.groups.map((g) => g.efficiency ?? 0) }] }} title={`${groupName} (%)`} />
                <Region label={groupName}><table className="data-table"><caption className="sr-only">{groupName}</caption><thead><tr><th scope="col">{groupName}</th><th scope="col" className="num">{t('cnd.prd.output')}</th><th scope="col" className="num">{t('cnd.prd.manDays')}</th><th scope="col" className="num">{t('cnd.prd.machineHours')}</th><th scope="col" className="num">{t('cnd.prd.perMd')}</th><th scope="col" className="num">{t('cnd.prd.perMh')}</th><th scope="col" className="num">{t('cnd.prd.efficiency')}</th><th scope="col" className="num">{t('cnd.prd.lost')}</th></tr></thead>
                  <tbody>{r.groups.map((g) => <tr key={g.key} data-testid="pr-group-row"><th scope="row">{DRILL[by] ? <Link className="st-tab" to={`/site/productivity-records?filter[${DRILL[by]}]=${encodeURIComponent(g.label)}`}>{g.label}</Link> : g.label}</th><td className="num">{fmtQty(g.qty)} {g.uom ?? ''}</td><td className="num">{fmtQty(g.manDays)}</td><td className="num">{fmtQty(g.machineHours)}</td><td className="num">{g.outputPerMd == null ? '—' : fmtQty(g.outputPerMd)}</td><td className="num">{g.outputPerMh == null ? '—' : fmtQty(g.outputPerMh)}</td><td className="num">{fmtPct(g.efficiency)}</td><td className="num">{fmtQty(g.lostManDays)}</td></tr>)}</tbody></table></Region>
              </>
            )}
          </section>
          <section className="mdm-panel" aria-labelledby="pr-reasons-h" data-testid="pr-reasons"><h2 id="pr-reasons-h">{t('cnd.prd.reasons')}</h2>
            {r.reasons.length === 0 ? <p className="muted">{t('cnd.prd.noLoss')}</p> : (
              <>
                <Chart type="bar" data={{ categories: r.reasons.map((x) => t(`cnd.prd.r.${x.reason}`)), series: [{ name: t('cnd.prd.lost'), values: r.reasons.map((x) => x.lostManDays) }] }} title={t('cnd.prd.lostByReason')} />
                <Region label={t('cnd.prd.reasons')}><table className="data-table"><caption className="sr-only">{t('cnd.prd.reasons')}</caption><thead><tr><th scope="col">{t('cnd.prd.reason')}</th><th scope="col" className="num">{t('cnd.prd.lost')}</th><th scope="col" className="num">{t('cnd.prd.share')}</th><th scope="col" className="num">{t('cnd.prd.records')}</th></tr></thead><tbody>{r.reasons.map((x) => <tr key={x.reason} data-testid="pr-reason-row"><th scope="row"><Link className="st-tab" to={`/site/productivity-records?filter[reason]=${x.reason}`}>{t(`cnd.prd.r.${x.reason}`)}</Link></th><td className="num">{fmtQty(x.lostManDays)}</td><td className="num">{fmtPct(x.sharePct)}</td><td className="num">{x.records}</td></tr>)}</tbody></table></Region>
              </>
            )}
          </section>
          {sites.length > 0 && <LossForm t={t} sites={sites} activities={oq.data?.activities ?? []} />}
          <section className="mdm-panel" aria-labelledby="pr-losses-h" data-testid="pr-losses"><h2 id="pr-losses-h">{t('cnd.prd.recorded')}</h2>
            {r.losses.length === 0 ? <p className="muted">{t('cnd.prd.noRecorded')}</p> : <Region label={t('cnd.prd.recorded')}><table className="data-table"><caption className="sr-only">{t('cnd.prd.recorded')}</caption><thead><tr><th scope="col">{t('f.date')}</th><th scope="col">{t('f.site')}</th><th scope="col">{t('cnd.prg.activity')}</th><th scope="col">{t('cnd.prd.reason')}</th><th scope="col" className="num">{t('cnd.prd.hours')}</th><th scope="col">{t('cnd.notes')}</th><th scope="col"><span className="sr-only">{t('act.remove')}</span></th></tr></thead>
              <tbody>{r.losses.map((l) => <tr key={l.id} data-testid="pr-loss-row"><th scope="row">{fmtDate(l.date)}</th><td>{l.siteCode}</td><td>{l.activityCode ?? t('cnd.prd.wholeSite')}</td><td>{t(`cnd.prd.r.${l.reasonCode}`)}</td><td className="num">{fmtQty(l.hoursLost)}</td><td>{l.note ?? ''}</td><td className="st-row-actions">{l.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `rm-${l.id}`} onClick={() => remove(l)} aria-label={t('prr.removeOf', { d: fmtDate(l.date), s: l.siteCode })} data-testid="pr-loss-remove">{busy === `rm-${l.id}` ? t('cls.working') : '×'}</button>}</td></tr>)}</tbody></table></Region>}
          </section>
          <section className="mdm-panel" aria-labelledby="pr-bench-h" data-testid="pr-benchmarks"><h2 id="pr-bench-h">{t('cnd.prd.benchmarks')}</h2><p className="muted">{t('cnd.prd.benchmarksHelp')}</p>
            {r.benchmarks.length === 0 ? <p className="muted">{t('cnd.prd.noData')}</p> : r.benchmarks.map((b) => <Region key={b.workType} label={b.workType.replace('UOM:', '')}><table className="data-table" data-testid="pr-benchmark"><caption>{b.workType.replace('UOM:', '')} · {t('cnd.prd.average')} {b.averageOutputPerMd == null ? '—' : fmtQty(b.averageOutputPerMd)} {b.uom ?? ''}/{t('cnd.prd.manDay')}{b.best ? ` · ${t('cnd.prd.best')} ${b.best.project} ${b.best.site}` : ''}</caption><thead><tr><th scope="col">{t('cnd.prg.project')}</th><th scope="col">{t('f.site')}</th><th scope="col" className="num">{t('cnd.prd.perMd')}</th><th scope="col" className="num">{t('cnd.prd.vsAverage')}</th><th scope="col" className="num">{t('cnd.prd.efficiency')}</th></tr></thead>
              <tbody>{b.sites.map((s) => <tr key={s.siteId}><th scope="row">{s.project}</th><td>{s.site}</td><td className="num">{s.outputPerMd == null ? '—' : fmtQty(s.outputPerMd)}</td><td className="num">{fmtPct(s.vsAveragePct)}</td><td className="num">{fmtPct(s.efficiency)}</td></tr>)}</tbody></table></Region>)}
          </section>
          <p data-testid="pr-records"><Link className="st-tab" to="/site/productivity-records">{t('cnd.prr.records')}</Link></p>
        </>
      )}
    </section>
  );
}
