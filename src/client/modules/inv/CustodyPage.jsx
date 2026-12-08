import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { at, download, fmtDate, fmtRs, saveCsv } from './api.js';
import { Act, Related, Said, useAddress, useInvAct } from './inv-cls.jsx';
import { checkDueDays } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Custody statement by person and calibration due (part 16.09, FR-03, FR-05): what a person holds (used at exit clearance), and the instruments and tools whose calibration or inspection is due or overdue.
// P481: the tab, the person and the window of days are kept in the address (a reload, a shared link and Back show the same), each read with its time. The statement names the person, says whether they
// are clear, lists what they hold with each tag as the row's header and a foot that adds the values up again against the server's total (a difference is said); printing and the CSV go one at a time,
// say when the file is ready and why it failed. The window of days is checked before it is asked for (0 to 365) and the tiles are counted against the rows. Values stay the server's (masked without
// inv.stock.values); nothing on this page changes custody.
const TABS = [['statement', 'at.statementTab'], ['calibration', 'at.calTitle']];

function Statement({ t, perms, emp, setEmp }) {
  const act = useInvAct();
  const oq = useQuery({ queryKey: ['inv', 'asset-options'], queryFn: at.options, retry: false });
  const q = useQuery({ queryKey: ['inv', 'custody-statement', emp], queryFn: () => at.statement(emp), retry: false, enabled: Boolean(emp) });
  const s = q.data; const people = oq.data?.employees ?? [];
  const valued = s ? s.assets.every((a) => a.value != null) : false; const sum = s ? s.assets.reduce((n, a) => n + Number(a.value || 0), 0) : 0;
  const print = () => act.run('print', () => download(`/custody-statement/print?employeeId=${emp}`, `custody-${s.employee.code}.pdf`), t('cls.fileReady'));
  const csv = () => act.run('csv', async () => saveCsv(`custody-${s.employee.code}.csv`, [[t('at.tag'), t('item'), t('at.serial'), t('at.condition'), t('at.since'), t('at.value')], ...s.assets.map((a) => [a.tag, a.item, a.serialNo ?? '', t(`at.c.${a.condition}`), a.since ?? '', a.value == null ? '' : a.value / 100]), [t('at.total'), '', '', '', '', s.totalValue == null ? '' : s.totalValue / 100]]), t('cls.fileReady'));
  return (
    <div data-testid="custody-statement">
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('at.statementTab')} data-testid="cs-params"><div className="form-grid">
        <Field label={t('at.person')} name="emp" error={null}><select id="cs-person-i" value={emp} onChange={(ev) => setEmp(ev.target.value)} data-testid="cs-person"><option value="">{t('at.pickPerson')}</option>{people.map((e) => <option key={e.id} value={e.id}>{e.code} · {e.name}</option>)}</select></Field></div></form>
      {!emp ? <p className="muted" data-testid="cs-pick">{t('at.pickPerson')}</p> : q.isPending ? <Skeleton label={t('at.custodyTitle')} rows={3} /> : q.error?.status === 403 ? <NoPermission what={t('at.custodyTitle')} permission="inv.small_asset.statement" /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (<>
        <AsOf query={q} t={t} testid="cs-asof" />
        <h2 data-testid="cs-name">{s.employee.code} · {s.employee.name}</h2>
        <p className={s.clear ? 'mdm-banner' : 'field-error'} role="status" data-testid="cs-clear">{s.clear ? t('at.clear') : t('at.notClear', { n: s.assets.length + s.waiting.length })}</p>
        <Said t={t} act={act} fallback="cs-name" testid="cs" />
        <div className="pr-actions pr-big no-print"><Act t={t} act={act} k="print" label={t('g.print')} onClick={print} testid="cs-print" />{perms.includes('inv.small_asset.export') && s.assets.length > 0 && <Act t={t} act={act} k="csv" label={t('i.exportCsv')} onClick={csv} testid="cs-export" />}</div>
        {s.assets.length === 0 ? <p className="muted" data-testid="cs-none">{t('at.holdsNothing')}</p> : (
          <Region label={t('at.custodyTitle')} testid="cs-region"><table className="data-table" data-testid="cs-table"><caption>{t('at.holds', { n: s.assets.length })}</caption>
            <thead><tr><th scope="col">{t('at.tag')}</th><th scope="col">{t('item')}</th><th scope="col">{t('at.serial')}</th><th scope="col">{t('at.condition')}</th><th scope="col">{t('at.since')}</th><th scope="col" className="num">{t('at.valueRs')}</th></tr></thead>
            <tbody>{s.assets.map((a) => <tr key={a.assetId} data-testid={`cs-row-${a.tag}`}><th scope="row" data-label={t('at.tag')}>{perms.includes('inv.small_asset.view') ? <Link to={`/inv/small-assets?id=${a.assetId}`}>{a.tag}</Link> : a.tag}</th><td data-label={t('item')}>{a.item}</td><td data-label={t('at.serial')}>{a.serialNo ?? '—'}</td><td data-label={t('at.condition')}>{t(`at.c.${a.condition}`)}</td><td data-label={t('at.since')}>{a.since ? fmtDate(a.since) : '—'}</td><td className="num" data-label={t('at.valueRs')}>{a.value == null ? '—' : fmtRs(a.value)}</td></tr>)}</tbody>
            <tfoot><tr><th scope="row" colSpan={5}>{t('at.total')}</th><td className="num" data-testid="cs-total">{s.totalValue == null ? '—' : fmtRs(s.totalValue)}</td></tr></tfoot></table></Region>)}
        {valued && s.totalValue != null && sum !== s.totalValue && <p className="field-error" role="alert" data-testid="cs-mismatch">{t('at.totalDiffers', { rows: fmtRs(sum), total: fmtRs(s.totalValue) })}</p>}
        {s.waiting.length > 0 && <p data-testid="cs-waiting">{t('at.waitingList', { list: s.waiting.map((w) => `${w.tag} ${w.item}`).join(', ') })}</p>}
        {s.recoveries.length > 0 && <Region label={t('at.recoveries')} testid="cs-rec-region"><table className="data-table" data-testid="cs-recoveries"><caption>{t('at.recoveries')}</caption><thead><tr><th scope="col">{t('at.lossTitle')}</th><th scope="col">{t('at.lossKind')}</th><th scope="col" className="num">{t('at.amountRs')}</th><th scope="col">{t('tr.status')}</th></tr></thead><tbody>{s.recoveries.map((r) => <tr key={r.docNo}><th scope="row" data-label={t('at.lossTitle')}>{r.docNo}</th><td data-label={t('at.lossKind')}>{t(`at.lk.${r.kind}`)}</td><td className="num" data-label={t('at.amountRs')}>{fmtRs(r.amount)}</td><td data-label={t('tr.status')}>{t(`at.ls.${r.status}`)}</td></tr>)}</tbody></table></Region>}</>)}
    </div>
  );
}

function Calibration({ t, days, setDays }) {
  const found = checkDueDays(days); const ok = Object.keys(found).length === 0;
  const q = useQuery({ queryKey: ['inv', 'calibration-due', days], queryFn: () => at.calibration(days === '' ? undefined : Number(days)), retry: false, enabled: ok, placeholderData: (x) => x });
  if (q.error?.status === 403) return <NoPermission what={t('at.calTitle')} permission="inv.small_asset.view" />;
  const d = q.data; const err = ok ? null : mineOf(t, found);
  const counted = d ? { overdue: d.rows.filter((r) => r.status === 'OVERDUE').length, soon: d.rows.filter((r) => r.status !== 'OVERDUE').length } : null;
  const off = d && (counted.overdue !== d.totals.overdue || counted.soon !== d.totals.dueSoon);
  return (
    <div data-testid="calibration-due">
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('at.calTitle')} data-testid="cal-params"><div className="form-grid">
        <Field label={t('at.withinDays')} name="days" error={err}><input id="cal-days-i" type="number" inputMode="numeric" min="0" max="365" step="1" value={days} onChange={(ev) => setDays(ev.target.value)} aria-describedby="cal-days-help" data-testid="cal-days" /></Field></div>
        <p className="muted small" id="cal-days-help">{t('at.withinHelp')}</p></form>
      {!ok ? <p className="field-error" role="alert" data-testid="cal-days-error">{t(`check.${found.days}`)}</p> : q.isPending ? <Skeleton label={t('at.calTitle')} rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (<>
        <AsOf query={q} t={t} testid="cal-asof" />
        <p className="muted" data-testid="cal-scope">{t('at.calScope', { n: d.withinDays })}</p>
        <ul className="kpi-row iv-rows-reset" aria-label={t('at.calTitle')} data-testid="cal-kpis">
          <li><div className="kpi-tile" data-testid="cal-overdue-tile"><span className="kpi-value" data-testid="cal-overdue">{d.totals.overdue}</span><span className="kpi-label">{t('at.overdue')}</span></div></li>
          <li><div className="kpi-tile" data-testid="cal-soon-tile"><span className="kpi-value" data-testid="cal-soon">{d.totals.dueSoon}</span><span className="kpi-label">{t('at.dueSoon')}</span></div></li></ul>
        {off && <p className="field-error" role="alert" data-testid="cal-mismatch">{t('i.totalsDiffer')}</p>}
        {d.rows.length === 0 ? <div className="mdm-panel" data-testid="cal-empty"><h2>{t('at.calEmptyTitle')}</h2><p>{t('at.calEmptyBody')}</p></div> : (
          <Region label={t('at.calTitle')} testid="cal-region"><table className="data-table" data-testid="cal-table"><caption>{t('at.calTitle')} <span className="muted">({d.rows.length})</span></caption>
            <thead><tr><th scope="col">{t('at.tag')}</th><th scope="col">{t('item')}</th><th scope="col">{t('at.dueFor')}</th><th scope="col">{t('at.due')}</th><th scope="col" className="num">{t('at.daysLeft')}</th><th scope="col">{t('at.with')}</th><th scope="col">{t('at.blocks')}</th></tr></thead>
            <tbody>{d.rows.map((r) => <tr key={`${r.assetId}-${r.kind}`} className={r.status === 'OVERDUE' ? 'is-warn' : ''} data-testid={`cal-row-${r.tag}-${r.kind}`} data-status={r.status}><th scope="row" data-label={t('at.tag')}><Link to={`/inv/small-assets?id=${r.assetId}`}>{r.tag}</Link></th><td data-label={t('item')}>{r.item}</td><td data-label={t('at.dueFor')}>{t(`at.k.${r.kind}`)}</td><td data-label={t('at.due')}>{fmtDate(r.due)}</td><td className="num" data-label={t('at.daysLeft')}>{r.daysLeft < 0 ? t('at.daysOver', { n: -r.daysLeft }) : r.daysLeft}</td><td data-label={t('at.with')}>{r.custodian ?? t('at.inStore')}</td><td data-label={t('at.blocks')}>{r.blocksIssue ? t('at.blocksIssue') : '—'}</td></tr>)}</tbody></table></Region>)}</>)}
    </div>
  );
}

export default function CustodyPage() {
  const t = useT('inv'); usePageTitle(t('at.custodyTitle')); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [p, setP] = useAddress({ tab: 'statement', employeeId: '', days: '' }); const tab = p.tab === 'calibration' ? 'calibration' : 'statement';
  if (session.isSuccess && !perms.includes('inv.small_asset.view') && !perms.includes('inv.small_asset.statement') && !perms.includes('inv.small_asset.acknowledge')) return <NoPermission what={t('at.custodyTitle')} permission="inv.small_asset.statement" />;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="cu-h" data-testid="custody"><PageHeader id="cu-h" title={t('at.custodyTitle')} subtitle={t('at.custodyIntro')} />
      <nav className="pr-actions pr-big no-print" aria-label={t('at.custodyTitle')}>{TABS.map(([k, l]) => <button key={k} type="button" className={`st-tab${tab === k ? ' is-current' : ''}`} aria-current={tab === k ? 'page' : undefined} onClick={() => setP('tab', k)} data-testid={`custody-tab-${k}`}>{t(l)}</button>)}</nav>
      <Related t={t} links={[{ to: '/inv/small-assets', text: t('at.title'), testid: 'custody-assets', show: perms.includes('inv.small_asset.view') }, { to: '/inv/asset-scan', text: t('at.scanTitle'), testid: 'custody-scan', show: perms.includes('inv.small_asset.acknowledge') }]} testid="custody-related" />
      {tab === 'statement' ? <Statement t={t} perms={perms} emp={p.employeeId} setEmp={(v) => setP('employeeId', v)} /> : <Calibration t={t} days={p.days} setDays={(v) => setP('days', v)} />}
    </section>
  );
}
