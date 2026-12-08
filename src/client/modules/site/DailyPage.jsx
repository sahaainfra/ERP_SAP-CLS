import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { DP_TONE, WA_TONE, fmtDate, fmtQty, st, today } from './api.js';
import { checkDailyLines, checkWindow } from './checks.js';
import { SiteDay, useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, whenIST, writeParam } from '../bd/cls.js';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Daily Work Plan builder (part 14.01, FR-02): the plan of a site and a supervisor for a day, started from the approved weekly plans (13.04), copied from the day before or empty; a line grid
// of activity, front, crew and quantity checked by the server; issued, each line becomes a work authorisation in draft with the time window given.
// P387: the new plan's site, day and source in the address; the lines checked before saving (each with an activity and a quantity above zero; blank lines were dropped without a word) and the time
// window before issuing, in a summary linked to the cell; each cell named by its line; unsaved changes said; read in India time with Refresh; cancel with its reason in a panel (it was a browser prompt),
// issue asked first, each with a working label; the grid a table on a phone too, with row headers, in a labelled region. The plan's checks and the WAs issued stay the server's.
const tomorrow = () => new Date(Date.now() + 5.5 * 3600_000 + 86_400_000).toISOString().slice(0, 10);

const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const LINE_ID = { activityId: 'act', workFrontId: 'front', crewId: 'crew', plannedQty: 'qty' };
const lineId = (k) => { const m = /^lines\.(\d+)\.(\w+)$/.exec(k); return m ? `dp-${LINE_ID[m[2]] ?? 'qty'}-${m[1]}` : k === 'startTime' ? 'dp-start' : k === 'endTime' ? 'dp-end' : 'dp-grid'; };

function Plan({ t, id }) {
  const q = useQuery({ queryKey: ['site', 'daily', id], queryFn: () => st.daily(id), retry: false });
  const oq = useQuery({ queryKey: ['site', 'options', q.data?.siteId, q.data?.planDate], queryFn: () => st.options(q.data.siteId, q.data.planDate), enabled: Boolean(q.data?.can.edit), retry: false });
  const [lines, setLines] = useState(null); const [win, setWin] = useState({ startTime: '08:00', endTime: '17:00' });
  const act = useAct('site'); const { error, note, busy } = act;
  usePageTitle(q.data ? `${q.data.docNo} · ${t('dp.title')}` : t('dp.title'));
  if (q.error?.status === 403) return <NoPermission what={t('dp.title')} permission="site.daily_plan.view" />;
  if (q.isPending) return <Skeleton label={t('dp.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const p = q.data; const o = oq.data; const rows = lines ?? p.lines.map((l) => ({ activityId: String(l.activityId), workFrontId: l.workFrontId ? String(l.workFrontId) : '', crewId: l.crewId ? String(l.crewId) : '', plannedQty: String(l.plannedQty) }));
  const set = (i, k, v) => setLines(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const label = (key, text) => (busy === key ? t('cls.working') : text);
  const fieldOf = (k) => { const m = /^lines\.(\d+)\.(\w+)$/.exec(k); return m ? t('dp.lineField', { n: Number(m[1]) + 1, f: m[2] === 'activityId' ? t('wa.activity') : m[2] === 'crewId' ? t('wa.crew') : m[2] === 'workFrontId' ? t('wa.front') : t('wa.qtyShort') }) : k === 'startTime' ? t('wa.start') : k === 'endTime' ? t('wa.end') : t('dp.grid'); };
  const bad = (k) => Boolean(error?.fields?.[k]);
  const save = async () => {
    if (lines == null) { act.setNote(t('dp.noChange')); return; }
    const b = checkDailyLines(rows); if (Object.keys(b).length) { act.setError(mineOf(t, b)); return; }
    if (await act.run('save', () => st.updateDaily(p.id, { lines: rows.map((r) => ({ activityId: Number(r.activityId), workFrontId: r.workFrontId ? Number(r.workFrontId) : null, crewId: r.crewId ? Number(r.crewId) : null, plannedQty: Number(r.plannedQty) })), rowVersion: p.rowVersion }), t('act.saved'))) setLines(null);
  };
  const issue = async (e) => {
    e.preventDefault();
    if (lines != null) { act.setError({ form: t('dp.saveFirst') }); return; }
    if (p.lines.length === 0) { act.setError({ form: t('dp.noLines') }); return; }
    const b = checkWindow(win); if (Object.keys(b).length) { act.setError(mineOf(t, b)); return; }
    if (act.ask(t('dp.issueAsk', { n: p.lines.length }))) await act.run('issue', () => st.dailyAct(p.id, 'issue', win), t('dp.issuedNote'));
  };
  const total = rows.reduce((s, r) => s + (Number(r.plannedQty) || 0), 0);
  return (
    <div data-testid="dp-object" data-status={p.status}>
      <PageHeader id="dp-h" title={<>{p.docNo} · {fmtDate(p.planDate)} <StatusBadge status={DP_TONE[p.status]} label={t(`dps.${p.status}`)} /></>} meta={<><Link to="/site/daily-plans">{t('dp.back')}</Link> · <Link to={`/site/board?siteId=${p.siteId}&date=${p.planDate}`}>{t('bd.title')}</Link></>} />
      <AsOf query={q} t={t} testid="dp-asof" />
      <dl className="kv"><div><dt>{t('f.site')}</dt><dd>{p.projectCode} · {p.siteCode} {p.siteName}</dd></div><div><dt>{t('wa.supervisor')}</dt><dd>{p.supervisor}</dd></div><div><dt>{t('dp.lines')}</dt><dd data-testid="dp-count">{p.lines.length}</dd></div>{p.issuedAt && <div><dt>{t('dp.issued')}</dt><dd>{p.issuedBy} · {whenIST(p.issuedAt)}</dd></div>}</dl>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [lineId(k), fieldOf(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dp-error" />
      {note && <p className="mdm-banner" role="status" data-testid="dp-note">{note}</p>}
      {lines != null && <p className="muted" role="status" data-testid="dp-unsaved">{t('dp.unsaved')}</p>}
      <div className="table-scroll" role="region" aria-label={t('dp.grid')} tabIndex={0} id="dp-grid"><table className="data-table" data-testid="dp-grid" data-no-cards=""><caption>{t('dp.grid')}</caption>
        <thead><tr><th scope="col">#</th><th scope="col">{t('wa.activity')}</th><th scope="col">{t('wa.front')}</th><th scope="col">{t('wa.crew')}</th><th scope="col" className="num">{t('wa.qtyShort')}</th><th scope="col">{p.can.edit ? <span className="sr-only">{t('act.actions')}</span> : t('dp.wa')}</th></tr></thead>
        <tbody>{p.can.edit && o ? rows.map((r, i) => (
          <tr key={i} data-testid="dp-line">
            <th scope="row">{i + 1}</th>
            <td><select id={`dp-act-${i}`} aria-label={t('dp.lineField', { n: i + 1, f: t('wa.activity') })} aria-invalid={bad(`lines.${i}.activityId`)} value={r.activityId} onChange={(e) => set(i, 'activityId', e.target.value)} data-testid="dp-activity"><option value="">{t('f.choose')}</option>{o.activities.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}{a.remaining != null ? ` (${fmtQty(a.remaining)} ${a.uom ?? ''})` : ''}</option>)}</select></td>
            <td><select id={`dp-front-${i}`} aria-label={t('dp.lineField', { n: i + 1, f: t('wa.front') })} value={r.workFrontId} onChange={(e) => set(i, 'workFrontId', e.target.value)}><option value="">{t('wa.frontAuto')}</option>{o.fronts.map((f) => <option key={f.id} value={f.id}>{f.code} {f.name}</option>)}</select></td>
            <td><select id={`dp-crew-${i}`} aria-label={t('dp.lineField', { n: i + 1, f: t('wa.crew') })} value={r.crewId} onChange={(e) => set(i, 'crewId', e.target.value)} data-testid="dp-crew"><option value="">—</option>{o.crews.map((c) => <option key={c.id} value={c.id}>{c.code} {c.trade}</option>)}</select></td>
            <td className="num"><input id={`dp-qty-${i}`} className="st-num" aria-label={t('dp.lineField', { n: i + 1, f: t('wa.qtyShort') })} aria-invalid={bad(`lines.${i}.plannedQty`)} type="number" min="0.001" step="0.001" inputMode="decimal" value={r.plannedQty} onChange={(e) => set(i, 'plannedQty', e.target.value)} data-testid="dp-qty" /></td>
            <td><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => setLines(rows.filter((_, j) => j !== i))} aria-label={t('dp.removeLine', { n: i + 1 })} data-testid="dp-remove">{t('act.remove')}</button></td>
          </tr>
        )) : p.lines.map((l, i) => <tr key={l.id} data-testid="dp-line"><th scope="row">{i + 1}</th><td>{l.activity}</td><td>{l.workFront ?? '—'}</td><td>{l.crew ?? '—'}</td><td className="num">{fmtQty(l.plannedQty)} {l.uom ?? ''}</td><td>{l.waId ? <><Link to={`/site/work-authorisations?id=${l.waId}`}>{l.waNo}</Link> <StatusBadge status={WA_TONE[l.waStatus]} label={t(`wst.${l.waStatus}`)} /></> : '—'}</td></tr>)}</tbody>
        {p.can.edit && <tfoot><tr><th scope="row" colSpan={4}>{t('f.total')}</th><td className="num" data-testid="dp-total">{fmtQty(total)}</td><td /></tr></tfoot>}
      </table></div>
      {p.can.edit && oq.isPending && <Skeleton label={t('dp.grid')} rows={2} />}
      {p.lines.length === 0 && !p.can.edit && <p className="muted">{t('dp.noLines')}</p>}
      {p.can.edit && (
        <div className="actions-row no-print st-row-actions">
          <button type="button" className="btn" disabled={Boolean(busy) || !o} onClick={() => setLines([...rows, { activityId: '', workFrontId: '', crewId: '', plannedQty: '' }])} data-testid="dp-add">{t('dp.addLine')}</button>
          <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} onClick={save} data-testid="dp-save">{label('save', t('act.save'))}</button>
          <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="dp-cancel">{t('act.cancel')}</button>
        </div>
      )}
      {act.asking === 'cancel' && <ReasonPanel title={`${t('act.cancel')}: ${p.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={t('act.cancel')} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form} onSend={async (reason) => { const r = await act.run('cancel', () => st.dailyAct(p.id, 'cancel', { reason }), t('act.cancelled'), act.setAskError); if (r) setLines(null); return Boolean(r); }} onClose={act.stop} testid="dp-reason" />}
      {p.can.issue && (
        <form className="mdm-panel no-print st-params" onSubmit={issue} aria-labelledby="dp-issue-h" noValidate data-testid="dp-issue-form">
          <h2 id="dp-issue-h">{t('dp.issue')}</h2><p className="muted">{t('dp.issueHelp')}</p>
          <div className="form-grid"><Field label={t('wa.start')} name="startTime" error={error}><input id="dp-start" type="time" value={win.startTime} aria-invalid={bad('startTime')} onChange={(e) => setWin({ ...win, startTime: e.target.value })} required data-testid="dp-start" /></Field><Field label={t('wa.end')} name="endTime" error={error}><input id="dp-end" type="time" value={win.endTime} aria-invalid={bad('endTime')} onChange={(e) => setWin({ ...win, endTime: e.target.value })} required data-testid="dp-end" /></Field></div>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'issue'} data-testid="dp-issue">{label('issue', t('dp.issue'))}</button></div>
        </form>
      )}
    </div>
  );
}

export default function DailyPage() {
  const t = useT('site'); usePageTitle(t('dp.title'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  const [siteId, setSiteId] = useState(Number(sp.get('siteId')) || null); const [date, setDate] = useState(sp.get('date') ?? tomorrow()); const [from, setFrom] = useState(['WEEKLY', 'YESTERDAY', 'EMPTY'].includes(sp.get('from')) ? sp.get('from') : 'WEEKLY');
  const act = useAct('site'); const { error, busy } = act;
  const onSite = useCallback((v) => { setSiteId(v); writeParam('siteId', v ? String(v) : ''); }, []);
  const onDate = (v) => { setDate(v); writeParam('date', v, tomorrow()); };
  const onFrom = (v) => { setFrom(v); writeParam('from', v, 'WEEKLY'); };
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="dp-h" data-testid="site-daily"><Plan key={id} t={t} id={id} /></section>;
  const create = async (e) => {
    e.preventDefault();
    const b = {}; if (!siteId) b.siteId = 'site'; if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) b.planDate = 'date';
    if (Object.keys(b).length) { act.setError(mineOf(t, b)); return; }
    const p = await act.run('create', () => st.createDaily({ siteId, planDate: date, from }), null); if (p?.id) navigateTo(`/site/daily-plans?id=${p.id}`);
  };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="dp-h" data-testid="site-daily" aria-busy={Boolean(busy)}>
      <PageHeader id="dp-h" title={t('dp.title')} />
      {perms.includes('site.daily_plan.manage') && (
        <form className="mdm-panel no-print st-params" onSubmit={create} aria-labelledby="dp-new-h" data-testid="dp-new-form" noValidate>
          <h2 id="dp-new-h">{t('dp.new')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'planDate' ? 'dp-date' : 'dp-site', k === 'planDate' ? t('f.date') : t('f.site'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dp-new-error" />
          <SiteDay siteId={siteId} date={date} onSite={onSite} onDate={onDate} testId="dp" />
          <fieldset className="st-pick"><legend>{t('dp.from')}</legend>{['WEEKLY', 'YESTERDAY', 'EMPTY'].map((k) => <label key={k}><input type="radio" name="from" value={k} checked={from === k} onChange={() => onFrom(k)} data-testid={`dp-from-${k}`} /> {t(`dp.from.${k}`)}</label>)}</fieldset>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="dp-create">{busy === 'create' ? t('cls.working') : t('dp.create')}</button></div>
        </form>
      )}
      <ListReport listCode="site.daily_plans" endpoint="/site/daily-plans" exportEndpoint="/ui/lists/site.daily_plans/export" title={t('dp.list')} session={session.data} address rowHref={(r) => `/site/daily-plans?id=${r.id}`} onOpen={(r) => navigateTo(`/site/daily-plans?id=${r.id}`)}
        cardFields={['docNo', 'planDate', 'site', 'supervisor', 'status']} statusKey="status"
        empty={{ title: t('dp.emptyTitle'), text: t('dp.emptyBody') }} />
      <p className="muted"><Link to="/site/board" data-testid="dp-to-board">{t('bd.title')}</Link> · <Link to="/plan/weekly" data-testid="dp-to-weekly">{t('dp.weekly')}</Link> · {t('dp.today', { d: fmtDate(today()) })}</p>
    </section>
  );
}
