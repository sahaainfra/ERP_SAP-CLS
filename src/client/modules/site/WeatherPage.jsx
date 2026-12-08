import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import Chart from '../../platform/charts/Chart.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, Tile, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { fmtQty, st, today } from './api.js';
import { checkWeather } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, Summary, mineOf, useAddressParams } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';

// Weather Log (part 14.03, FR-01): one record a site and day, typed or fetched through the integration hub, with the hours lost, the shutdown and the concrete-pour restriction (worked out by the server),
// the delay draft a shutdown raised, and the rainfall by month. A record opens from the list for change; the chart and its table follow the site and the year.
// P393: the record's numbers checked before it is sent (the ranges of the server, the lowest temperature not above the highest, a shutdown's reason) in a summary linked to each field, what was typed kept
// when the server refuses; delete asked first; working labels; the year and site of the chart and the list's search, sort and page in the address; "Read on … at …" (India time) with Refresh; units on
// every figure; the months with row headers in a labelled region. The pour restriction, the condition and the delay draft stay the server's.
const blank = (siteId = null, date = today()) => ({ siteId, date, rainfallMm: '', tempMin: '', tempMax: '', humidityPct: '', windKmh: '', hoursLost: '', shutdown: false, shutdownReason: '', notes: '' });
const num = (v) => (v === '' || v == null ? null : Number(v));
const fromRecord = (w) => ({ siteId: w.siteId, date: w.date, rainfallMm: w.rainfallMm ?? '', tempMin: w.tempMin ?? '', tempMax: w.tempMax ?? '', humidityPct: w.humidityPct ?? '', windKmh: w.windKmh ?? '', hoursLost: w.hoursLost || '', shutdown: w.shutdown, shutdownReason: w.shutdownReason ?? '', notes: w.notes ?? '' });
const body = (f, withKey) => ({ ...(withKey ? { siteId: f.siteId, date: f.date } : {}), rainfallMm: num(f.rainfallMm), tempMin: num(f.tempMin), tempMax: num(f.tempMax), humidityPct: num(f.humidityPct), windKmh: num(f.windKmh), hoursLost: num(f.hoursLost) ?? 0, shutdown: f.shutdown, shutdownReason: f.shutdown ? f.shutdownReason.trim() || null : null, notes: f.notes.trim() || null });

function Form({ t, sites, editing, onDone }) {
  const [f, setF] = useState(editing ? fromRecord(editing) : blank(sites.length === 1 ? sites[0].id : null));
  const act = useAct('site'); const { busy, error, note } = act;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const site = sites.find((s) => s.id === f.siteId); const may = editing ? editing.can.edit : site?.canCreate;
  useEffect(() => { if (!editing && sites.length === 1 && !f.siteId) set('siteId', sites[0].id); }, [sites, editing, f.siteId]);
  const summary = (w) => `${t('cnd.saved')} ${w.conditionLabel ? `${t('cnd.condition')}: ${w.conditionLabel}.` : ''} ${w.pourRestricted ? t('cnd.pourNo', { r: w.pourReason }) : t('cnd.pourOk')}${w.delay ? ` ${t('cnd.delayMade', { n: w.delay.docNo })}` : w.delayDrafting ? ` ${t('cnd.delayQueued')}` : ''}`;
  const go = async (key, fn) => { let w = null; const r = await act.run(key, async () => { w = await fn(); return w; }, null); if (r && w) { act.setNote(summary(w)); onDone(w); } return w; };
  const save = (e) => {
    e.preventDefault();
    const found = checkWeather(f, { editing: Boolean(editing) }); if (Object.keys(found).length) { act.setNote(null); act.setError(mineOf(t, found)); return; }
    go('save', () => (editing ? st.updateWeather(editing.id, { ...body(f, false), rowVersion: editing.rowVersion }) : st.createWeather(body(f, true))));
  };
  const fetchIt = async () => { if (!f.siteId) { act.setError(mineOf(t, { siteId: 'site' })); return; } const w = await go('fetch', () => st.fetchWeather({ siteId: f.siteId, date: f.date })); if (w) setF(fromRecord(w)); };
  const remove = async () => { if (act.ask(t('cnd.wx.deleteAsk')) && await act.run('delete', () => st.removeWeather(editing.id), null)) onDone(null); };
  const fieldOf = { siteId: ['wx-site', t('f.site')], date: ['wx-date', t('f.date')], rainfallMm: ['wx-rain', t('cnd.rain')], tempMin: ['wx-tmin', t('cnd.tempMin')], tempMax: ['wx-tmax', t('cnd.tempMax')], humidityPct: ['wx-hum', t('cnd.humidity')], windKmh: ['wx-wind', t('cnd.wind')], hoursLost: ['wx-hours', t('cnd.hoursLost')], shutdownReason: ['wx-reason', t('cnd.shutdownReason')], notes: ['wx-notes', t('cnd.notes')] };
  const label = (k, text) => (busy === k ? t('cls.working') : text);
  return (
    <form className="mdm-panel st-params" onSubmit={save} aria-label={editing ? t('cnd.wx.edit') : t('cnd.wx.new')} data-testid="wx-form" noValidate>
      <h2>{editing ? t('cnd.wx.edit') : t('cnd.wx.new')}</h2>
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="wx-actions" testid="wx-error" />
      <div className="form-grid">
        <Field label={t('f.site')} name="siteId" error={error}><select id="wx-site" value={f.siteId ?? ''} disabled={Boolean(editing)} onChange={(e) => set('siteId', e.target.value ? Number(e.target.value) : null)} data-testid="wx-site"><option value="">{t('f.chooseSite')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.projectCode} · {s.code} {s.name}</option>)}</select></Field>
        <Field label={t('f.date')} name="date" error={error}><input id="wx-date" type="date" value={f.date} max={today()} disabled={Boolean(editing)} onChange={(e) => e.target.value && set('date', e.target.value)} data-testid="wx-date" /></Field>
        <Field label={t('cnd.rainMm')} name="rainfallMm" error={error}><input id="wx-rain" type="number" min="0" max="2000" step="0.1" inputMode="decimal" value={f.rainfallMm} onChange={(e) => set('rainfallMm', e.target.value)} data-testid="wx-rain" /></Field>
        <Field label={t('cnd.tempMinC')} name="tempMin" error={error}><input id="wx-tmin" type="number" min="-80" max="70" step="0.1" inputMode="decimal" value={f.tempMin} onChange={(e) => set('tempMin', e.target.value)} data-testid="wx-tmin" /></Field>
        <Field label={t('cnd.tempMaxC')} name="tempMax" error={error}><input id="wx-tmax" type="number" min="-80" max="70" step="0.1" inputMode="decimal" value={f.tempMax} onChange={(e) => set('tempMax', e.target.value)} data-testid="wx-tmax" /></Field>
        <Field label={t('cnd.humidityPct')} name="humidityPct" error={error}><input id="wx-hum" type="number" min="0" max="100" step="1" inputMode="numeric" value={f.humidityPct} onChange={(e) => set('humidityPct', e.target.value)} data-testid="wx-hum" /></Field>
        <Field label={t('cnd.windKmh')} name="windKmh" error={error}><input id="wx-wind" type="number" min="0" max="500" step="0.1" inputMode="decimal" value={f.windKmh} onChange={(e) => set('windKmh', e.target.value)} data-testid="wx-wind" /></Field>
        <Field label={t('cnd.hoursLostH')} name="hoursLost" error={error}><input id="wx-hours" type="number" min="0" max="24" step="0.5" inputMode="decimal" value={f.hoursLost} onChange={(e) => set('hoursLost', e.target.value)} data-testid="wx-hours" /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={f.shutdown} onChange={(e) => set('shutdown', e.target.checked)} data-testid="wx-shutdown" /> <span>{t('cnd.shutdown')}</span></label>
      {f.shutdown && <Field label={t('cnd.shutdownReason')} name="shutdownReason" error={error}><input id="wx-reason" value={f.shutdownReason} maxLength={500} onChange={(e) => set('shutdownReason', e.target.value)} data-testid="wx-reason" /></Field>}
      <Field label={t('cnd.notes')} name="notes" error={error}><input id="wx-notes" value={f.notes} maxLength={1000} onChange={(e) => set('notes', e.target.value)} /></Field>
      {note && <p className="mdm-banner" role="status" data-testid="wx-note">{note}</p>}
      <div className="actions-row st-row-actions" id="wx-actions" tabIndex={-1}>
        {may !== false && <button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="wx-save">{label('save', t('act.save'))}</button>}
        {!editing && site?.canCreate && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'fetch'} onClick={fetchIt} data-testid="wx-fetch">{label('fetch', t('cnd.fetch'))}</button>}
        {editing?.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={remove} data-testid="wx-delete">{label('delete', t('act.delete'))}</button>}
        {editing && <button type="button" className="btn" onClick={() => onDone(null)} data-testid="wx-close">{t('cnd.close')}</button>}
      </div>
      {editing && editing.delay && <p className="muted">{t('cnd.delayLink')} <Link to={`/plan/delays?id=${editing.delay.id}`}>{editing.delay.docNo}</Link> ({editing.delay.status})</p>}
    </form>
  );
}

export default function WeatherPage() {
  const t = useT('site'); usePageTitle(t('cnd.wx.title'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const qc = useQueryClient(); const session = useSession(); const perms = session.data?.permissions ?? [];
  const sitesQ = useQuery({ queryKey: ['site', 'wx-sites'], queryFn: st.wxSites, retry: false });
  const [p, setP] = useAddressParams({ year: today().slice(0, 4), chartSite: '' });
  const [yearText, setYearText] = useState(p.year); const yearOk = /^\d{4}$/.test(yearText) && Number(yearText) >= 2000 && Number(yearText) <= 2100;
  const qs = useMemo(() => new URLSearchParams({ year: p.year, ...(p.chartSite ? { siteId: p.chartSite } : {}) }).toString(), [p]);
  const mq = useQuery({ queryKey: ['site', 'wx-monthly', qs], queryFn: () => st.wxMonthly(qs), retry: false });
  const rq = useQuery({ queryKey: ['site', 'wx', id], queryFn: () => st.weather(id), enabled: Boolean(id), retry: false });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['site'] }); qc.invalidateQueries({ queryKey: ['list'] }); };
  if (sitesQ.error?.status === 403 || mq.error?.status === 403) return <NoPermission what={t('cnd.wx.title')} permission="site.weather.view" />;
  if (sitesQ.isPending) return <Skeleton label={t('cnd.wx.title')} rows={5} />;
  if (sitesQ.isError) return <ErrorState error={sitesQ.error} onRetry={sitesQ.refetch} />;
  const sites = sitesQ.data; const m = mq.data; const canCreate = perms.includes('site.weather.create');
  return (
    <section className="hr-cls bd-pages" aria-labelledby="wx-h" data-testid="site-weather">
      <PageHeader id="wx-h" title={t('cnd.wx.title')} subtitle={t('cnd.wx.intro')} />
      {id && rq.isPending && <Skeleton label={t('cnd.wx.edit')} rows={3} />}
      {id && rq.isError && <ErrorState error={rq.error} onRetry={rq.refetch} />}
      {id && rq.data && <AsOf query={rq} t={t} testid="wx-rec-asof" />}
      {(canCreate || rq.data) && (!id || rq.data) && <Form key={rq.data ? `e${rq.data.id}-${rq.data.rowVersion}` : 'new'} t={t} sites={sites} editing={rq.data ?? null} onDone={(w) => { refresh(); if (!w || rq.data) navigateTo('/site/weather'); }} />}
      <section className="mdm-panel st-params" aria-labelledby="wx-month-h" data-testid="wx-chart-panel">
        <h2 id="wx-month-h">{t('cnd.wx.byMonth')}</h2>
        <div className="form-grid no-print">
          <Field label={t('f.site')} name="chartSite"><select id="wx-chart-site" value={p.chartSite} onChange={(e) => setP({ chartSite: e.target.value })} data-testid="wx-chart-site"><option value="">{t('dpr.allSites')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.projectCode} · {s.code}</option>)}</select></Field>
          <Field label={t('cnd.year')} name="year" error={yearOk ? null : { fields: { year: t('check.year') } }}><input id="wx-year" type="number" min="2000" max="2100" inputMode="numeric" value={yearText} onChange={(e) => { setYearText(e.target.value); if (/^\d{4}$/.test(e.target.value) && Number(e.target.value) >= 2000 && Number(e.target.value) <= 2100) setP({ year: e.target.value }); }} data-testid="wx-year" /></Field>
        </div>
        <p className="muted" data-testid="wx-showing">{t('wx.showing', { y: p.year, s: (sites.find((s) => String(s.id) === String(p.chartSite))?.code) ?? t('dpr.allSites') })}</p>
        {mq.isPending && <Skeleton label={t('cnd.wx.byMonth')} rows={3} />}
        {mq.isError && mq.error?.status !== 403 && <ErrorState error={mq.error} onRetry={mq.refetch} />}
        {m && (
          <>
            <AsOf query={mq} t={t} testid="wx-asof" />
            <KpiRow data-testid="wx-tiles">
              <Tile label={t('cnd.totalRain')} value={fmtQty(m.totals.rainfallMm)} unit="mm" testId="wx-total-rain" /><Tile label={t('cnd.daysRecorded')} value={m.totals.days} unit={t('dc.days')} testId="wx-total-days" />
              <Tile label={t('cnd.shutdownDays')} value={m.totals.shutdownDays} unit={t('dc.days')} status={m.totals.shutdownDays ? 'warning' : 'success'} testId="wx-total-shut" /><Tile label={t('cnd.totalHoursLost')} value={fmtQty(m.totals.hoursLost)} unit={t('wx.hoursUnit')} status={m.totals.hoursLost ? 'warning' : 'success'} testId="wx-total-lost" />
            </KpiRow>
            {m.totals.days === 0 ? <p className="muted" data-testid="wx-chart-empty">{t('cnd.wx.noData', { y: p.year })}</p> : (
              <Chart type="bar" data={{ categories: m.months.map((x) => x.month.slice(5)), series: [{ name: t('cnd.rainMm'), values: m.months.map((x) => x.rainfallMm) }] }} title={t('cnd.wx.byMonth')} />
            )}
            <Region label={t('cnd.wx.byMonth')}><table className="data-table" data-testid="wx-month-table"><caption className="sr-only">{t('cnd.wx.byMonth')}</caption>
              <thead><tr><th scope="col">{t('cnd.month')}</th><th scope="col" className="num">{t('cnd.rainMm')}</th><th scope="col" className="num">{t('cnd.rainyDays')}</th><th scope="col" className="num">{t('cnd.hoursLostH')}</th><th scope="col" className="num">{t('cnd.shutdownDays')}</th><th scope="col" className="num">{t('cnd.pourDays')}</th></tr></thead>
              <tbody>{m.months.map((x) => <tr key={x.month} data-testid="wx-month-row"><th scope="row">{x.month}</th><td className="num">{fmtQty(x.rainfallMm)}</td><td className="num">{x.rainyDays}</td><td className="num">{fmtQty(x.hoursLost)}</td><td className="num">{x.shutdownDays}</td><td className="num">{x.pourRestrictedDays}</td></tr>)}</tbody>
              <tfoot><tr><th scope="row">{t('f.total')}</th><td className="num">{fmtQty(m.totals.rainfallMm)}</td><td /><td className="num">{fmtQty(m.totals.hoursLost)}</td><td className="num">{m.totals.shutdownDays}</td><td /></tr></tfoot></table></Region>
          </>
        )}
      </section>
      <ListReport listCode="site.weather" endpoint="/site/weather" title={t('cnd.wx.title')} session={session.data} address rowHref={(r) => `/site/weather?id=${r.id}`} onOpen={(r) => navigateTo(`/site/weather?id=${r.id}`)}
        cardFields={['date', 'site', 'rainfall', 'shutdown']}
        empty={{ title: t('cnd.wx.emptyTitle'), text: t('cnd.wx.emptyBody') }} />
      <p className="muted small hr-links">{t('cnd.links')} <Link to="/site/hindrances">{t('cnd.hin.title')}</Link> · <Link to="/site/diary">{t('cnd.diary.title')}</Link> · <Link to="/site/dprs">{t('dpr.register')}</Link></p>
    </section>
  );
}
