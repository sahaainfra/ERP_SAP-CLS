import { useFavouriteActions, useFlag, useLaunchpad, useNavigation } from '../../platform/shell/api.js';
import DashboardView, { HomeSkeleton } from '../../platform/dashboard/DashboardView.jsx';
import Chart from '../../platform/charts/Chart.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { ReportLinks } from '../../platform/dashboard/ReportLinks.jsx';
import { useGreeting, useDashboardClock } from '../../platform/dashboard/clock.js';
import { todayIst } from '../../platform/forms/dates.js';
import { flatPages, entryFor } from '../../platform/shell/nav.js';
import { storedAppearance } from '../../platform/design/appearance.js';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { QueryState, errorInfo } from '../core/pages/ui.jsx';
import Icon from '../../platform/design/Icon.jsx';
import { confirmLeave } from '../../platform/forms/guard.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { labelIn, useFormat, useT } from '../../platform/i18n/index.js';

const go = (to) => (e) => {
  e.preventDefault();
  if (!confirmLeave()) return;
  window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

/** Home: the launchpad (FR-06): what is waiting for the person, tiles for the pages their role opens, favourites and recent records. */
export default function LaunchpadPage({ session }) {
  const tt = useT('shell') /* PACK-45: the Home page's text is in the first download, so its header paints without waiting for a text chunk */;
  const t = useT('plat');
  const format = useFormat();
  const now = useDashboardClock();
  const name = (session?.displayName || session?.name || session?.user || '').trim().split(/\s+/)[0];
  const greeting = useGreeting(name, new Date(now));
  const lp = useLaunchpad();
  const { on: insights, known } = useFlag('ff.ui.p16605'); // part 166.5, FR-03: the insight cards of the person's role
  const navQuery = useNavigation();
  const { remove, order } = useFavouriteActions();
  const language = storedAppearance().language;
  const text = (t) => labelIn(t, language);
  const nav = navQuery.isSuccess ? navQuery.data : undefined;
  const pending = lp.data?.pending;
  // Pending counts are personal launchpad data. Only link to pages present in navigation.
  const cards = pending ? [
    { code: 'approvals', label: t('board.approvals'), icon: 'erp.action.approve', tint: 'blue', n: pending.approvals, to: entryFor(nav, '/admin/approvals')?.route ?? entryFor(nav, '/approvals')?.route },
    { code: 'drafts', label: t('board.drafts'), icon: 'erp.action.edit', tint: 'amber', n: pending.drafts, to: entryFor(nav, '/account/drafts')?.route },
    { code: 'exports', label: t('board.exports'), icon: 'erp.action.export', tint: 'green', n: pending.exports, to: entryFor(nav, '/account/exports')?.route },
  ] : [];
  const summary = lp.isSuccess && (
    <KpiRow className="db-summary" label={tt('launchpad.whatIsWaitingFor')}>
      {cards.map(c => <KpiTile key={c.code} label={c.label} value={format.number(c.n, { decimals: 0 })} icon={c.icon} tint={c.tint}
        testid={`pending-${c.code}`} data-count={c.n} to={c.to} />)}
      <KpiTile label={t('board.pages')} value={lp.data.tiles.length} icon="erp.group.home" tint="purple" />
      <KpiTile label={t('board.favourites')} value={lp.data.favourites.length} icon="erp.action.pin" tint="pink" />
      <KpiTile label={t('board.recent')} value={lp.data.recent.length} icon="erp.action.history" tint="teal" />
    </KpiRow>
  );
  const reports = ({ filters, layout, catalogue, metrics, take }) => {
    // Build a chart only from non-masked monetary measures already on this role's dashboard.
    const amounts = layout.flatMap(({ id, widget }) => {
      const metric = metrics[id];
      const label = catalogue.find(w => w.code === widget)?.title;
      if (!label || !/^ov\.(qs|tower)\./.test(widget) || metric?.kind !== 'money' || metric.value == null || !Number.isFinite(Number(metric.value))) return [];
      return [{ label, value: Number(metric.value) }];
    });
    const billing = amounts.some(m => m.value !== 0) && <Chart type="bar" title={t('board.cash')} tableSwitch exportName="home-billing"
      data={{ categories: amounts.map(m => m.label), series: [{ name: t('board.amount'), values: amounts.map(m => m.value) }], unit: '₹' }} />;
    const cards = {
      approvals: take?.('ov.todo.mine'),
      safety: take?.('ov.hse.safe_hours', 'ov.hse.ltifr', 'ov.hse.observations'),
      stock: take?.('ov.stores.reorder_list', 'ov.stores.below_reorder'),
      messages: take?.('ov.feed.notifications'),
    };
    return <ReportLinks cards={cards} pages={flatPages(nav)} context={{ projectId: filters.projectId, siteId: filters.siteId }} billing={billing} />;
  };
  const move = (i, d) => {
    const ids = lp.data.favourites.map((f) => f.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    order.mutate(ids);
  };

  return (
    <section aria-labelledby="page-title" className="launchpad">
      <PageHeader id="page-title" title={tt('launchpad.home')} subtitle={<span className="db-greeting">
        <strong>{greeting}</strong>
        <time dateTime={todayIst(now)}>{format.date(todayIst(now))}</time>
      </span>} />
      {lp.isPending || (lp.isSuccess && !known) ? <HomeSkeleton /> : <QueryState query={lp} what="your home page" />}
      {lp.isSuccess && known && (
        <>
          {navQuery.isError && <QueryState query={navQuery} what="your page links" />}
          {insights ? <div data-testid="home-insights">
            <DashboardView code="home-insights" heading={t('board.insights')} embedded summary={summary} reports={reports} />
          </div> : summary}
          <h2>{tt('launchpad.yourPages')}</h2>
          {lp.data.tiles.length === 0 ? <EmptyState compact title={tt('launchpad.noTilesForYour')} message="Your role opens no pages that are offered as tiles. The menu on the left lists everything you can open." /> : (
            <ul className="lp-tiles" aria-label={tt('launchpad.pagesForYourRole')}>
              {lp.data.tiles.map((t) => (
                <li key={t.code}>
                  <a href={t.route} onClick={go(t.route)} data-testid={`tile-${t.code}`}><Icon name={t.icon ?? 'erp.action.info'} size={24} /><strong>{text(t)}</strong><span className="muted small">{t.group}</span></a>
                </li>
              ))}
            </ul>
          )}
          <div className="lp-columns">
            <div>
              <h2>{tt('launchpad.favourites')}</h2>
              {(order.isError || remove.isError) && <p role="alert">{errorInfo(order.error ?? remove.error).form}</p>}
              {lp.data.favourites.length === 0 ? <p className="muted" data-testid="no-favourites">{tt('launchpad.nothingPinnedYetUse')}</p> : (
                <ul className="lp-list" aria-label={tt('launchpad.favourites')}>
                  {lp.data.favourites.map((f, i) => (
                    <li key={f.id}>
                      <a href={f.route} onClick={go(f.route)}>{f.title}</a>
                      <span className="lp-actions">
                        <button type="button" className="btn btn-small" aria-label={`Move ${f.title} up`} disabled={i === 0 || order.isPending} onClick={() => move(i, -1)}>{tt('launchpad.up')}</button>
                        <button type="button" className="btn btn-small" aria-label={`Move ${f.title} down`} disabled={i === lp.data.favourites.length - 1 || order.isPending} onClick={() => move(i, 1)}>{tt('launchpad.down')}</button>
                        <button type="button" className="btn btn-small" aria-label={`Remove ${f.title} from favourites`} disabled={remove.isPending} onClick={() => remove.mutate(f.id)}>{tt('launchpad.remove')}</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h2>{tt('launchpad.recentRecords')}</h2>
              {lp.data.recent.length === 0 ? <p className="muted" data-testid="no-recent">{tt('launchpad.recordsYouOpenAppear')}</p> : (
                <ul className="lp-list" aria-label={tt('launchpad.recentRecords')}>
                  {lp.data.recent.map((r) => (
                    <li key={`${r.entity}-${r.entityId}`}><a href={r.route} onClick={go(r.route)}>{r.title}</a> <span className="muted small">{r.type}</span></li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
