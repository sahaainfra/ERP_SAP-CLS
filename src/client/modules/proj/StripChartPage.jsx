import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, fetchProjFile, gs } from './api.js';
import { checkProgress } from './checks.js';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import ProjectPicker from './ProjectPicker.jsx';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './proj-cls.css';

// Chainage Progress Strip Chart (part 10.07, FR-04, FR-05): the linear schedule of a linear project: chainage along the axis, one band per activity, each segment filled to its percent complete from the latest reading; a table below carries the same figures,
// each segment opens the location. Progress is recorded here until the daily progress module (14.05) supplies it.
// P330: the activity in the address (a reload, a shared link and Back keep it); read in India time with Refresh; the chart in a labelled scroll region at a readable size with the chainage marked along the
// axis (on a phone the words were too small to read) and the same figures in the table below with row headers; Excel, CSV and PDF saying they are working and what went wrong (a failure was silent),
// each named with the activity it covers; progress checked before sending (the location, an activity of 2, a percentage of 0 to 100, the date) in a summary linked to the field, the values kept (Save
// was greyed out without saying why), Save saying it is working and sent once; 44 px targets. The segments, totals and exports are the server's, within the person's project scope.
const color = (tone) => `var(--erp-color-status-${tone}-fg)`;
const toneOf = (p) => (p == null ? 'muted' : p < 25 ? 'danger' : p < 50 ? 'warning' : p < 75 ? 'info' : 'success');
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { locationId: 'rec-location', activity: 'rec-activity', pct: 'rec-pct', asOf: 'rec-asof' };
const ticks = (from, to) => { const span = Math.max(1, to - from); const step = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000].find((s) => span / s <= 8) ?? 100000; const out = []; for (let m = Math.ceil(from / step) * step; m <= to; m += step) out.push(m); return out; };
const km = (m) => `${Math.floor(m / 1000)}+${String(m % 1000).padStart(3, '0')}`;
export default function StripChartPage() {
  const t = useT('proj');
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const sp = useSearch(); const projectId = Number(sp.get('projectId')) || null;
  const [activity, setAct0] = useState(sp.get('activity') ?? ''); const setActivity = (v) => { setAct0(v); writeParam('activity', v, ''); };
  const act = useAct('proj'); const { error, note, busy } = act; const [where, setWhere] = useState(null);
  const [f, setF] = useState({ locationId: '', activity: '', pct: '', asOf: dayIST() });
  usePageTitle(t('gis.stripTitle'));
  const q = useQuery({ queryKey: ['proj', 'strip', projectId, activity], queryFn: () => gs.strip(projectId, activity), enabled: Boolean(projectId), retry: false });
  const hm = useQuery({ queryKey: ['proj', 'heat', projectId], queryFn: () => gs.heatmap(projectId), enabled: Boolean(projectId) && perms.includes('proj.gis.progress'), retry: false });
  const head = <header><PageHeader id="strip-h" title={t('gis.stripTitle')} /><div className="actions-row no-print"><ProjectPicker route="/proj/strip-chart" projectId={projectId} testId="strip-project" /><span className="hr-links"><Link to={projectId ? `/proj/map?projectId=${projectId}` : '/proj/map'}>{t('gis.mapTitle')}</Link></span></div></header>;
  if (!projectId) return <section aria-labelledby="strip-h" data-testid="strip-chart" className="hr-cls bd-pages">{head}<p className="muted">{t('gis.chooseProject')}</p></section>;
  if (q.error?.status === 403) return <NoPermission what={t('gis.stripTitle')} permission="proj.gis.view" />;
  if (q.isPending) return <Skeleton label={t('gis.stripTitle')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const s = q.data; const W = 900; const rowH = 40; const left = 150; const x = (m) => left + ((m - s.from) / Math.max(1, s.to - s.from)) * (W - left - 20);
  const H = s.rows.length * rowH + 44; const axisY = s.rows.length * rowH + 14;
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const file = (fmt) => { setWhere(null); act.run(`x-${fmt}`, () => fetchProjFile(`/gis/strip/export?projectId=${projectId}&format=${fmt}${activity ? `&activity=${encodeURIComponent(activity)}` : ''}`, { name: `strip-chart.${fmt}`, t }), t('bl.downloaded')); };
  const record = async (e) => {
    e.preventDefault();
    const bad = checkProgress(f); if (Object.keys(bad).length) { setWhere('rec'); act.setError(mineOf(t, bad)); return; }
    setWhere('rec');
    if (await act.run('rec', () => gs.record({ projectId, locationId: Number(f.locationId), activity: f.activity.trim(), pct: String(f.pct).trim(), asOf: f.asOf }), t('gis.recorded'))) setF({ ...f, pct: '' });
  };
  const label = { locationId: t('gis.location'), activity: t('gis.activity'), pct: t('gis.pct'), asOf: t('gis.asOf') };
  return (
    <section aria-labelledby="strip-h" data-testid="strip-chart" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      {head}
      <AsOf query={q} t={t} testid="strip-asof" />
      {where === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="strip-file-error" />}
      {where === null && note && <p className="mdm-banner" role="status" data-testid="strip-file-note">{note}</p>}
      <div className="actions-row no-print">
        <Field label={t('gis.activity')} name="activity"><select value={activity} onChange={(e) => setActivity(e.target.value)} id="strip-activity" data-testid="strip-activity"><option value="">{t('gis.allActivities')}</option>{s.activities.map((a) => <option key={a} value={a}>{a}</option>)}</select></Field>
        {perms.includes('proj.gis.export') && ['xlsx', 'csv', 'pdf'].map((fmt) => <button key={fmt} type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `x-${fmt}`} aria-label={t('gis.exportAs', { fmt: fmt.toUpperCase(), what: activity || t('gis.allActivities') })} onClick={() => file(fmt)} data-testid={`strip-export-${fmt}`}>{w(`x-${fmt}`, fmt.toUpperCase())}</button>)}
      </div>
      {s.rows.length === 0 ? <p className="mdm-banner" data-testid="strip-empty">{t('gis.stripEmpty')}</p> : (
        <div className="mdm-panel strip-scroll" role="region" aria-label={t('gis.stripRegion', { from: km(s.from), to: km(s.to) })} tabIndex={0} data-testid="strip-region">
          <svg role="img" aria-label={t('gis.stripAlt', { n: s.rows.length, from: km(s.from), to: km(s.to) })} viewBox={`0 0 ${W} ${H}`} className="strip-svg" data-testid="strip-svg">
            {s.rows.map((r, i) => (
              <g key={r.activity} data-activity={r.activity}>
                <text x="4" y={i * rowH + 24} fontSize="13">{r.activity} · {r.pct}%</text>
                {r.segments.map((g) => (
                  <g key={g.locationId} data-testid={`strip-seg-${i}-${g.code}`} data-pct={g.pct ?? ''}>
                    <rect x={x(g.from)} y={i * rowH + 6} width={Math.max(1, x(g.to) - x(g.from) - 1)} height={rowH - 12} fill="none" stroke="currentColor" opacity="0.5"><title>{`${g.code}: ${g.from}–${g.to} m`}</title></rect>
                    <rect x={x(g.from)} y={i * rowH + 6} width={Math.max(0, (x(g.to) - x(g.from) - 1) * (g.pct ?? 0) / 100)} height={rowH - 12} fill={color(toneOf(g.pct))}><title>{`${g.code}: ${g.pct ?? 0}%`}</title></rect>
                  </g>
                ))}
              </g>
            ))}
            <line x1={x(s.from)} y1={axisY} x2={x(s.to)} y2={axisY} stroke="currentColor" opacity="0.6" />
            {ticks(s.from, s.to).map((m) => <g key={m}><line x1={x(m)} y1={axisY - 4} x2={x(m)} y2={axisY + 4} stroke="currentColor" /><text x={x(m)} y={axisY + 18} fontSize="12" textAnchor="middle">{km(m)}</text></g>)}
          </svg>
        </div>
      )}
      <div className="mdm-panel" data-testid="strip-table"><h2>{t('gis.stripTable')}</h2>
        <div className="table-wrap" role="region" aria-label={t('gis.stripTable')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('gis.stripTable')}</caption><thead><tr><th scope="col">{t('gis.activity')}</th><th scope="col">{t('gis.col.name')}</th><th scope="col">{t('gis.chainage')}</th><th scope="col" className="num">{t('gis.col.progress')}</th></tr></thead>
          <tbody>{s.rows.flatMap((r) => [...r.segments.map((g) => <tr key={`${r.activity}${g.locationId}`}><td>{r.activity}</td><th scope="row"><Link to={`/proj/map?projectId=${projectId}`}>{g.code}</Link></th><td>{km(g.from)} – {km(g.to)}</td><td className="num">{g.pct == null ? '—' : `${g.pct}%`}</td></tr>),
            <tr key={`${r.activity}tot`}><th scope="row" colSpan={3}>{t('gis.total', { activity: r.activity })}</th><td className="num" data-testid={`strip-total-${r.activity}`}>{r.pct}% ({r.completeM} / {s.lengthM} m)</td></tr>])}</tbody></table></div>
      </div>
      {perms.includes('proj.gis.progress') && (
        <form className="mdm-panel" noValidate aria-label={t('gis.record')} data-testid="strip-record" onSubmit={record}><h2>{t('gis.record')}</h2>
          {where === 'rec' && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k] ?? 'rec-location', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="strip-error" />}
          <div className="form-grid">
            <Field label={t('gis.location')} name="locationId" error={where === 'rec' ? error : null}><select value={f.locationId} onChange={(e) => setF({ ...f, locationId: e.target.value })} required id="rec-location" data-testid="rec-location"><option value="">—</option>{(hm.data?.locations ?? []).map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}</select></Field>
            <Field label={t('gis.activity')} name="activity" error={where === 'rec' ? error : null}><input value={f.activity} onChange={(e) => setF({ ...f, activity: e.target.value })} required maxLength={80} list="strip-activities" id="rec-activity" data-testid="rec-activity" /><datalist id="strip-activities">{s.activities.map((a) => <option key={a} value={a} />)}</datalist></Field>
            <Field label={t('gis.pct')} name="pct" error={where === 'rec' ? error : null}><input value={f.pct} onChange={(e) => setF({ ...f, pct: e.target.value })} inputMode="decimal" required id="rec-pct" data-testid="rec-pct" /></Field>
            <Field label={t('gis.asOf')} name="asOf" error={where === 'rec' ? error : null}><input type="date" value={f.asOf} onChange={(e) => setF({ ...f, asOf: e.target.value })} id="rec-asof" data-testid="rec-asof" /></Field>
          </div>
          {where === 'rec' && note && <p className="mdm-banner" role="status" data-testid="strip-note">{note}</p>}
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'rec'} data-testid="rec-save">{w('rec', t('act.save'))}</button></div>
        </form>
      )}
    </section>
  );
}
