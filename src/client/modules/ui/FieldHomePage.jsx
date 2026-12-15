import { useEffect, useState } from 'react';
import { useGreeting, useDashboardClock } from '../../platform/dashboard/clock.js';
import IconBox from '../../platform/design/IconBox.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { OPEN_CONTEXT_EVENT, readContext } from '../../platform/shell/ContextSwitcher.jsx';
import { ReportLinks } from '../../platform/dashboard/ReportLinks.jsx';
import '../../platform/dashboard/dashboard.css';
import { useContextOptions, useNavigation, useLaunchpad, useFieldToday, useFlagOn } from '../../platform/shell/api.js';
import { flatPages } from '../../platform/shell/nav.js';
import { useFormat, useLang, useT, labelIn } from '../../platform/i18n/index.js';
import { useOnline } from '../../platform/device/layout.js';
import { useSyncQueue } from '../../platform/device/syncQueue.js';
import { useLowBandwidth } from '../../platform/device/lowBandwidth.js';
import { usePullToRefresh } from '../../platform/device/gestures.js';
import { useOffline } from '../../platform/offline/engine.js';
import { EmptyState } from '../../platform/feedback/states.jsx';
import LocationNotice from '../../platform/device/LocationNotice.jsx';
import { QueryState } from '../core/pages/ui.jsx';
import Icon from '../../platform/design/Icon.jsx';
import { confirmLeave } from '../../platform/forms/guard.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { todayIst } from '../../platform/forms/dates.js';

const go = (to) => (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (!confirmLeave()) return;
  window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

// the icon of each of today's task cards (part 166.3)
const TASK_ICON = { approvals: 'erp.action.inbox', dpr: 'erp.group.projects', dprDraft: 'erp.action.edit', inspections: 'erp.kpi.quality', ncrs: 'erp.kpi.risk', observations: 'erp.kpi.safety', permits: 'erp.kpi.safety', gate: 'erp.group.supply' };
/** The label of each of today's task cards, written out so that the catalogue check sees every key. */
const taskLabel = (t, code) => ({
  approvals: t('today.approvals'), dpr: t('today.dpr'), dprDraft: t('today.dprDraft'), attendance: t('today.attendance'), inspections: t('today.inspections'),
  ncrs: t('today.ncrs'), observations: t('today.observations'), permits: t('today.permits'), gate: t('today.gate'), equipment: t('today.equipment'),
})[code] ?? code;

/**
 * Field Home (Mobile, part 03.06 FR-07; part 166.3 FR-01): a site person's home on the phone. With ff.field.p16603 ON it opens with a greeting
 * band, today's tasks as cards with counts from the records (each opens its list, so the daily task is one tap away), the quick actions of the
 * person's role as large coloured tiles, and whether the phone is online, how many things are not sent yet and when it last sent. A tile is
 * there when its page exists and the person may open it.
 */
export default function FieldHomePage({ session }) {
  const nav = useNavigation();
  const v3 = useFlagOn('ff.field.p16603');
  const lp = useLaunchpad(!v3);
  const online = useOnline();
  const queue = useSyncQueue();
  const low = useLowBandwidth();
  const language = useLang();
  const t = useT('field');
  const f = useFormat();
  const syncEnabled = useFlagOn('ff.eng.p0415');
  const now = useDashboardClock();
  // Subscribe to the shell's existing context without fetching a separate copy.
  const options = useContextOptions(false);
  const [context, setContext] = useState(readContext);
  useEffect(() => {
    const update = () => setContext(readContext());
    window.addEventListener('erp:context', update);
    return () => window.removeEventListener('erp:context', update);
  }, []);
  const site = options.data?.sites.find(s => s.id === Number(context.siteId));
  const day = todayIst(now);
  const today = useFieldToday(v3, { company: session?.companyId, user: session?.user, roles: session?.roles, day });
  const report = today.isSuccess ? today.data : null;
  const cards = report?.cards.filter(card => card.count > 0) ?? [];
  const syncLabel = queue.length === 0 ? t('sync.none') : t('sync.notSent', { count: queue.length });
  const off = useOffline();
  // part 166.4 (CLS): the tiles and the location notice are drawn once today's cards have arrived (or failed), so the cards do not push them down
  const holdTiles = useFlagOn('ff.perf.p16604') && v3 && today.isPending && today.fetchStatus === 'fetching'; // never while offline (a paused query)
  const pull = usePullToRefresh(async () => { await Promise.all([nav.refetch(), v3 ? today.refetch() : lp.refetch()]); });
  const pages = flatPages(nav.data);
  const inScope = p => (p.requiresContext !== 'site' || context.siteId) && (p.requiresContext !== 'project' || context.projectId);
  const tiles = pages.filter(p => p.field && (!v3 || inScope(p))).sort((a, b) => a.field.order - b.field.order);
  // Only offer destinations present in this person's filtered navigation.
  const shortcuts = [
    ['/site/dpr-entry', 'dpr', t('board.daily'), 'erp.group.projects', 'blue'],
    ['/att/punch', 'punch', t('board.punch'), 'erp.kpi.people', 'green'],
    ['/proc/material-requests/new', 'material-request', t('board.material'), 'erp.group.supply', 'amber'],
    ['/hse/observation', 'observation', t('board.check'), 'erp.kpi.safety', 'purple'],
    ['/site/dpr-entry', 'photo', t('board.photo'), 'erp.action.camera', 'pink'],
    ['/field/scan', 'scan', t('board.scan'), 'erp.action.scan', 'teal'],
  ].flatMap(([path, code, label, icon, tint]) => {
    const page = pages.find(p => p.route.split('?')[0] === path);
    if (!page || !inScope(page)) return [];
    const isPhoto = code === 'photo';
    const route = isPhoto ? path + '?step=photos' + (site ? '&siteId=' + site.id : '') : page.route;
    return [{ route, code: isPhoto ? code : page.field?.code ?? code, label, icon, tint, page }];
  });
  const extra = v3 ? tiles.filter(tile => !shortcuts.some(action => action.page === tile)) : tiles;
  const text = (tile) => labelIn(tile.field, language);
  const pending = lp.data?.pending;
  const name = session?.displayName ?? session?.name ?? session?.user ?? '';
  const greeting = useGreeting(name, new Date(now));

  return (
    <section aria-labelledby="page-title" className={`field-home${v3 ? ' field-home-v3' : ''}`}>
      {v3 ? (
        <PageHeader className="fh-band" testid="field-band" id="page-title" title={greeting} meta={<span className="fh-eyebrow" data-testid="field-title">{t('title')}</span>} subtitle={t('greet.date', { date: f.date(day) })}>
          <button type="button" className="btn db-site" disabled={!options.data?.projects.length} onClick={() => window.dispatchEvent(new CustomEvent(OPEN_CONTEXT_EVENT))}>
            <Icon name="erp.action.location" size={16} /><Truncate text={site ? [site.code, site.name].filter(Boolean).join(' · ') : t('board.site')} />
          </button>
          <ul className="fh-status" aria-label={t('status.aria')}>
            <li data-testid="field-online" data-online={online}><Icon name={online ? 'erp.state.sync' : 'erp.action.offline'} size={18} /> {online ? t('online') : t('offline')}</li>
            <li data-testid="sync-count" data-count={queue.length}><Icon name="erp.action.inbox" size={18} /> {syncEnabled ? <a href="/field/sync" title={t('sync.open')} onClick={go('/field/sync')}>{syncLabel}</a> : syncLabel}</li>
            <li data-testid="last-sync"><Icon name="erp.action.history" size={18} /> {off.lastSync ? t('sync.last', { time: f.dateTime(off.lastSync) }) : t('sync.never')}</li>
            {low.low && <li data-testid="field-lowbw"><Icon name="erp.action.info" size={18} /> {t('lowbw')}</li>}
          </ul>
        </PageHeader>
      ) : (
        <>
          <PageHeader id="page-title" title={t('title')} />
          <ul className="field-status" aria-label={t('status.aria')}>
            <li data-testid="field-online" data-online={online}><Icon name={online ? 'erp.state.sync' : 'erp.action.offline'} size={18} /> {online ? t('online') : t('offline')}</li>
            <li data-testid="sync-count" data-count={queue.length}><Icon name="erp.action.inbox" size={18} /> {queue.length === 0 ? t('sync.none') : t('sync.some', { count: queue.length })}</li>
            {low.low && <li data-testid="field-lowbw"><Icon name="erp.action.info" size={18} /> {t('lowbw')}</li>}
          </ul>
        </>
      )}
      {(pull.offset > 0 || pull.refreshing) && <p className="pull-indicator" role="status" style={{ height: pull.offset }}>{pull.refreshing ? t('pull.refreshing') : pull.ready ? t('pull.ready') : t('pull.pull')}</p>}

      {v3 && (
        <section aria-labelledby="fh-today" className="fh-today">
          <div className="fh-report-head">
            <h2 id="fh-today">{t('today.title')}</h2>
            <button type="button" className="btn" disabled={!online || today.isFetching} onClick={() => today.refetch()}>{t('today.refresh')}</button>
          </div>
          {report && <p className="muted small" data-testid="field-report-scope">{t('today.scope', { company: session.companyId, date: f.date(report.date) })}</p>}
          {online && <QueryState query={today} what={t('today.what')} />}
          {!online && <p role="status">{report ? t('today.cached') : t('today.offline')}</p>}
          {report && cards.length === 0 && <p className="muted" data-testid="field-today-none">{report.cards.length ? t('today.none') : t('today.unavailable')}</p>}
          {cards.length > 0 && (
            <ul className="fh-cards" aria-label={t('today.aria')}>
              {cards.map((c) => (
                <li key={c.code}>
                  <a href={c.route} onClick={go(c.route)} className="fh-card" data-testid={`field-today-${c.code}`} data-count={c.count}>
                    <Icon name={TASK_ICON[c.code] ?? 'erp.action.info'} size={24} />
                    <Truncate className="fh-card-label" lines={2} text={taskLabel(t, c.code)} />
                    <strong className="fh-card-count">{f.number(c.count, { decimals: 0 })}</strong>
                    <Icon name="erp.action.next" size={18} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <QueryState query={nav} what={t('tiles.what')} />
      {nav.data && !tiles.length && !(v3 && shortcuts.length) && <EmptyState title={t('empty.title')} message={t('empty.body')} />}
      {v3 && shortcuts.length > 0 && !holdTiles && <section className="db-quick" aria-labelledby="db-quick-head">
        <h2 id="db-quick-head">{t('actions.title')}</h2>
        <ul>
          {shortcuts.map(({ route, code, label, icon, tint, page }) => (
            <li key={code}><a href={route} onClick={go(route)} data-testid={`field-tile-${code}`} data-tone={page.field?.tone ?? tint}>
              <IconBox name={icon} box={40} size={24} tint={tint} />
              <Truncate text={label} lines={2} />
            </a></li>
          ))}
        </ul>
      </section>}
      {v3 && !holdTiles && <ReportLinks pages={pages} context={context} field />}
      {extra.length > 0 && !holdTiles && (
        <>
          {v3 && <h2>{t('board.more')}</h2>}
          <ul className="field-tiles" aria-label={t('tiles.aria')}>
            {extra.map((tile) => (
              <li key={tile.field.code}>
                <a href={tile.route} onClick={go(tile.route)} data-testid={`field-tile-${tile.field.code}`} data-tone={v3 ? tile.field.tone ?? 'navy' : undefined}><Icon name={tile.icon ?? 'erp.action.info'} size={32} /><strong>{text(tile)}</strong></a>
              </li>
            ))}
          </ul>
        </>
      )}
      {!v3 && pending && (pending.approvals > 0 || pending.drafts > 0) && (
        <p className="muted" data-testid="field-pending">{t('pending.line', { items: [pending.approvals > 0 && t('pending.approvals', { count: pending.approvals }), pending.drafts > 0 && t('pending.drafts', { count: pending.drafts })].filter(Boolean).join(', ') })}</p>
      )}
      {!holdTiles && <LocationNotice purpose={t('location.purpose')} />}
    </section>
  );
}
