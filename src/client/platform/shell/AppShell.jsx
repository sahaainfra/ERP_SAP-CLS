import { ArrowLeft, Menu } from 'lucide-react';
import PhoneDialog from './PhoneDialog.jsx';
import NotificationBell from '../notifications/NotificationBell.jsx';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Icon from '../design/Icon.jsx';
import { NoPermission, EmptyState, Skeleton, ErrorState } from '../feedback/states.jsx';
import PageHeader from '../design/PageHeader.jsx';
import { shellKeys, useBell, useFavourites, useFlagOn, useNavigation, useRecent } from './api.js';
import { labelIn, useT } from '../i18n/index.js';
import I18nSync from '../i18n/I18nSync.jsx';
import { landsOnField } from '../../../shared/device/breakpoints.js';
import { useShellWidth } from './useShellWidth.js';
import { setLowBandwidthExtras, useLowBandwidth } from '../device/lowBandwidth.js';
import PwaBanners from '../device/PwaBanners.jsx';
import RoutePage from './RoutePage.jsx';
import { usePrefetchBottomBar } from './prefetch.js';
import { setSwStrategy } from '../api/identity.js';
import { API_UPDATED_EVENT, pwa } from '../device/pwa.js';
import { useQueryClient } from '@tanstack/react-query';
import DeviceMenu from '../device/DeviceMenu.jsx';
import ContextSwitcher, { OPEN_CONTEXT_EVENT, readContext } from './ContextSwitcher.jsx';
import { lazyPage } from './lazyPage.js';
import { BottomNav, Bell, Breadcrumbs, QuickCreate, Sidebar, UserMenu, useStoredFlag } from './ShellParts.jsx';
import HelpWidget from './HelpWidget.jsx';
import { accountGroup, consoleGroup, entryFor, forOnboarding, guard, shortcutMap, sidebarGroups, titleFor } from './nav.js';

// Search and shortcut help share one chunk, fetched on first use.
const loadPalette = () => import('./CommandPalette.jsx');
const CommandPalette = lazyPage(loadPalette);
const ShortcutHelp = lazyPage(loadPalette, 'ShortcutHelp');

const typing = (el) => el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);

/** A page whose flag is OFF: its PageHeader (the page's one level-1 heading, as UI v3 and the Page Completion Checklist ask) and its title. */
function FlagOff({ verdict, go }) {
  const t = useT('shell');
  const title = t('guard.flagTitle', { page: verdict.label ?? t('guard.page') });
  useEffect(() => { document.title = `${title} - ERP`; }, [title]);
  return (
    <div data-testid="flag-off">
      <PageHeader id="flag-off" title={title} />
      <div className="state" role="status">
        <p>{t('guard.flagBody', { flag: verdict.featureFlag })}</p>
        <a className="btn" href="/home" onClick={go('/home')}>{t('guard.home')}</a>
      </div>
    </div>
  );
}

/** What a page that cannot be drawn says (FR-08): the missing right, a flag that is OFF, a project to choose, or no such page. */
function GuardState({ verdict, path, go }) {
  const t = useT('shell');
  if (verdict.reason === 'permission') {
    return <NoPermission what={verdict.label ?? t('guard.page')} permission={verdict.permissionKey} />;
  }
  if (verdict.reason === 'flag') return <FlagOff verdict={verdict} go={go} />;
  if (verdict.reason === 'context') {
    const need = t(verdict.need === 'site' ? 'need.site' : 'need.project');
    return (
      <div className="state" role="status" data-testid="context-needed">
        <h2>{t('guard.contextTitle', { need })}</h2>
        <p>{t('guard.contextBody', { page: verdict.entry.label, need })}</p>
        <button type="button" className="btn btn-primary" onClick={() => window.dispatchEvent(new CustomEvent(OPEN_CONTEXT_EVENT))}>{t('guard.contextAction', { need })}</button>
      </div>
    );
  }
  return (
    <EmptyState title={t('guard.missingTitle')} message={t('guard.missingBody', { path })} action={<a className="btn" href="/home" onClick={go('/home')}>{t('guard.home')}</a>} />
  );
}

/**
 * The application shell (part 03.05): header with search, working context, quick create, bell and the account menu; a sidebar built from
 * the navigation registry; breadcrumbs; route guards; keyboard shortcuts. Everything the person may open comes from the server's
 * registry, so the menu never shows what the person cannot use and no page's own list of links is needed.
 */
export default function AppShell({ path, go, route, session, onboarding, displayName, theme, setTheme, language, setLanguage, onSignOut, identityBar, extras }) {
  const t = useT('shell');
  const navQuery = useNavigation();
  const fullNav = navQuery.data;
  const nav = useMemo(() => (fullNav ? forOnboarding(fullNav, onboarding) : null), [fullNav, onboarding]);
  const favs = useFavourites(Boolean(nav));
  const recent = useRecent(Boolean(nav));
  const approvalsEntry = entryFor(nav, '/admin/approvals');
  const bell = useBell(Boolean(nav));
  const [context, setContext] = useState(readContext);
  const [menuOpen, setMenuOpen] = useState(false);
  const searchOn = useFlagOn('ff.ui.p0308'); // global search and the command palette (part 03.08)
  const device = useFlagOn('ff.ui.p0306'); // layouts, install and device capabilities (part 03.06)
  const uiV3 = useFlagOn('ff.ui.p16602'); // the UI v3 page patterns (part 166.2): src/client/ui-v3.css styles them under :root[data-ui-v3]
  // Apply the header padding and border before the browser paints the page.
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (uiV3) root.dataset.uiV3 = 'on'; else delete root.dataset.uiV3;
    return () => { delete root.dataset.uiV3; };
  }, [uiV3]);
  // Part 166.4: prefetch of the bottom bar's pages (FR-01), the service worker's caching of this part (FR-02), drafts saved before a reload (FR-04)
  const perf = useFlagOn('ff.perf.p16604');
  useEffect(() => { setSwStrategy(perf); pwa.configure({ saveDraftsFirst: perf }); setLowBandwidthExtras(perf); }, [perf]);
  usePrefetchBottomBar(nav, path, perf);
  const qc = useQueryClient();
  useEffect(() => {
    const onUpdated = (e) => { if (e.detail?.path === '/api/v1/ui/navigation') qc.invalidateQueries({ queryKey: shellKeys.nav }); };
    window.addEventListener(API_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(API_UPDATED_EVENT, onUpdated);
  }, [qc]);
  const phone = !useShellWidth(600);
  const desktop = useShellWidth(1200);
  const layout = phone ? 'phone' : desktop ? 'desktop' : 'tablet';
  const { low } = useLowBandwidth(); // keeps the page's low-bandwidth mark (the data saver, a slow connection, or the person's choice) in step
  // the menu is a rail on a tablet unless the person chose otherwise
  const [storedCollapsed, setCollapsed] = useStoredFlag('erp.shell.collapsed', null);
  const collapsed = !phone && (storedCollapsed ?? !desktop);
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const mainRef = useRef(null);
  const menuTrigger = useRef(null);
  const pending = useRef(null);

  const goTo = useCallback((to) => (e) => {
    e?.preventDefault?.();
    go(to)(e);
    setMenuOpen(false);
  }, [go]);
  const open = useCallback((to) => goTo(to)(), [goTo]);

  const settings = route?.path === '/account/settings';
  const phoneSettings = settings && phone;
  const previous = useRef(null);
  useEffect(() => { if (!settings) previous.current = path; }, [settings, path]);
  // A late catalogue refresh must not replace the page's more specific title with the menu label.
  const shellTitle = nav && (settings ? t('phone.settings') + ' - ERP' : titleFor(nav, path, route?.label ? `${route.label} - ERP` : 'ERP'));
  useLayoutEffect(() => { if (shellTitle) document.title = shellTitle; }, [shellTitle, path]);
  useEffect(() => { setMenuOpen(false); }, [path, phone]);

  // keyboard: Ctrl/Cmd+K, ? for help, "g" then a letter to go to a page
  useEffect(() => {
    const map = shortcutMap(nav);
    const onKey = (e) => {
      if (document.querySelector('dialog:modal')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || typing(document.activeElement)) return;
      if (pending.current) {
        clearTimeout(pending.current);
        pending.current = null;
        const hit = map[e.key.toLowerCase()];
        if (hit) { e.preventDefault(); open(hit.route); }
        return;
      }
      if (e.key === '?') { e.preventDefault(); setHelp(true); }
      else if (e.key === 'g') pending.current = setTimeout(() => { pending.current = null; }, 1500);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav, open]);

  // Keep the menu stable while header queries and page data settle.
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const pathname = path.split('?')[0];
  const sidebar = useMemo(() => nav && (
    <Sidebar groups={sidebarGroups(nav)} account={accountGroup(nav)} consoleGroup={consoleGroup(nav)}
      path={pathname} go={goTo} language={language} open={menuOpen} onClose={closeMenu}
      collapsed={collapsed} drawOnOpen={perf && phone} />
  ), [nav, pathname, goTo, language, menuOpen, closeMenu, collapsed, perf, phone]);

  if (navQuery.isError) {
    return (
      <div className="app-shell"><main id="main"><ErrorState title={t('menu.error')} error={navQuery.error} onRetry={() => navQuery.refetch()} /></main></div>
    );
  }
  if (!nav) return <div className="app-shell"><main id="main"><Skeleton label={t('menu.loading')} rows={4} /></main></div>;

  const knownRoute = Boolean(route);
  const verdict = guard(nav, path, { knownRoute, context, route, permissions: session?.permissions })
  const profile = entryFor(nav, '/account/profile') ?? accountGroup(nav)?.pages.find((p) => p.code === 'profile');
  const home = (landsOnField(session?.roles) && entryFor(nav, '/field')) || entryFor(nav, '/home');
  const work = nav.groups.find((g) => g.code === 'g-mywork')?.pages[0];
  const scan = entryFor(nav, '/field/scan');
  const messages = nav.groups.find((g) => g.code === 'g-messages')?.pages[0];
  const inbox = entryFor(nav, '/collab/messages') ?? messages;
  const builtIn = { home: home && { key: 'home', label: t('bottom.home.short'), icon: 'erp.group.home', route: home.route }, work: work && { key: 'work', label: t('bottom.work.short'), icon: 'erp.action.inbox', route: work.route }, scan: scan && { key: 'scan', label: t('bottom.scan.short'), icon: 'erp.action.scan', route: scan.route }, messages: messages && { key: 'messages', label: t('bottom.messages.short'), icon: 'erp.group.collab', route: messages.route } };
  // Part 166.3, FR-02: with ff.field.p16603 ON the four slots come from the navigation registry for the person's role (ui_bottom_bar)
  const bottom = (nav.bottomBar?.length ? nav.bottomBar.map((b) => (b.item === 'page' ? { key: b.code, label: labelIn(b, language), icon: b.icon ?? 'erp.action.info', route: b.route } : builtIn[b.item])) : [builtIn.home, builtIn.work, builtIn.scan, builtIn.messages]).filter(Boolean);
  const shortcuts = <button type="button" className="sh-icon" aria-label={t('shortcuts.title')} title={t('shortcuts.title')} onClick={() => setHelp(true)}><Icon name="erp.action.why" size={20} /></button>;
  const openMenu = (event) => { menuTrigger.current = event.currentTarget; setMenuOpen(true); };
  const tools = !onboarding && <>
    <ContextSwitcher context={context} onChange={setContext} />
    <QuickCreate items={nav.quickCreate} go={goTo} />
  </>;

  return (
    <div className="app-shell" data-collapsed={collapsed} data-device={device ? 'on' : 'off'} data-layout={layout}>
      <I18nSync />
      <a href="#main" className="skip">{t('skip')}</a>
      <header className="sh-header">
        {phoneSettings ? <>
          <button type="button" className="sh-icon" aria-label={t('settings.back')} onClick={() => previous.current ? window.history.back() : open(home?.route ?? '/')}><ArrowLeft size={24} aria-hidden="true" /></button>
          <strong className="sh-settings-title">{t('phone.settings')}</strong>
        </> : <>
          <button type="button" className="sh-icon sh-burger" aria-label={menuOpen ? t('menu.close') : t('menu.open')} aria-expanded={menuOpen} aria-controls="sh-nav" onClick={openMenu}>
            <Menu aria-hidden="true" size={24} />
          </button>
          <button type="button" className="sh-icon sh-collapse" aria-label={collapsed ? t('menu.expand') : t('menu.collapse')} aria-pressed={collapsed} onClick={() => setCollapsed(!collapsed)} title={collapsed ? t('menu.expand') : t('menu.collapse')}>
            <Icon name={collapsed ? 'erp.action.next' : 'erp.action.previous'} size={18} />
          </button>
          <a className="sh-brand" href="/home" onClick={goTo('/home')} aria-label={t('brand.aria')}>
            <span className="sh-tile"><Icon name="erp.group.site" size={24} /></span>
            <span className="sh-wordmark"><strong>{phone ? t('phone.brand') : 'ERP'}</strong>
              {phone && low && <span className="sh-low">{t('phone.lowData')}</span>}
            </span>
          </a>
        </>}
        <span className="spacer" />
        <button type="button" className="sh-search" onClick={() => setPalette(true)} aria-label={t('search.aria')} aria-keyshortcuts="Control+K" data-testid="search-trigger">
          <Icon name="erp.action.search" size={phone ? 24 : 16} /><span className="sh-search-text">{t('search.button')}</span><kbd className="sh-kbd">Ctrl K</kbd>
        </button>
        {!phone && tools}
        {extras}
        {!phone && !onboarding && inbox && <a className="sh-icon sh-messages" href={inbox.route} onClick={goTo(inbox.route)} aria-label={t('bottom.messages')} title={t('bottom.messages')}><Icon name="erp.group.collab" size={20} /></a>}
        {phoneSettings ? shortcuts : <>
          {/* Keep Search in place until the phone's notification control is known. */}
          {phone && !onboarding && !approvalsEntry && bell.isPending && (
            <span aria-hidden="true" className="sh-icon" style={{ visibility: 'hidden' }} />
          )}
          {!onboarding && (bell.data?.source === 'notifications' ? <NotificationBell count={bell.data.unread} user={session?.user} go={goTo} /> : approvalsEntry && <Bell count={bell.data?.unread ?? 0} to={approvalsEntry.route} go={goTo} />)}
          {!phone && (!onboarding && session ? <HelpWidget path={path} inHeader fallback={shortcuts} /> : shortcuts)}
          <UserMenu desktop={desktop} role={session?.roles?.[0]} name={displayName} theme={theme} setTheme={setTheme} language={language} setLanguage={setLanguage} profileRoute={profile?.route} go={goTo} onSignOut={onSignOut} deviceMenu={device ? <DeviceMenu /> : null} />
        </>}
      </header>
      {device && <PwaBanners />}
      {identityBar}
      {session?.sandbox && <div className="sh-sandbox" role="status" data-testid="sandbox-banner">{t('sandbox.banner')}</div>}
      <div className="sh-body">
        {phone ? (
          <PhoneDialog open={menuOpen} returnFocus={menuTrigger} onClose={closeMenu} label={t('nav.main')} className="sh-drawer">
            <div className="sh-drawer-head">
              <strong>{t('phone.brand')}</strong>
              <button type="button" className="sh-icon" aria-label={t('menu.close')} onClick={closeMenu}><Icon name="erp.action.reject" size={24} /></button>
            </div>
            {sidebar}
            <div className="sh-drawer-foot">
              <a href="/account/settings" onClick={goTo('/account/settings')}><Icon name="erp.action.settings" size={20} />{t('phone.settings')}</a>
              {onSignOut && <button type="button" onClick={() => { closeMenu(); onSignOut(); }}>{t('account.signOut')}</button>}
            </div>
          </PhoneDialog>
        ) : sidebar}
        <main id="main" tabIndex={-1} ref={mainRef}>
          {!settings && <Breadcrumbs tools={phone && tools} nav={nav} path={path} go={goTo} language={language} />}
          {verdict.ok && route ? <RoutePage route={route} session={session} path={path} pageProps={settings ? { nav, displayName, onSignOut, context: onboarding ? null : context, device, phone, go: goTo, profile } : undefined} /> : <GuardState verdict={verdict.ok ? { reason: 'unknown' } : verdict} path={path} go={goTo} />}
        </main>
      </div>
      {device && phone && <BottomNav items={bottom} path={path.split('?')[0]} go={goTo} moreOpen={menuOpen} onMore={openMenu} />}
      <Suspense fallback={null}>
        {palette && <CommandPalette open onClose={() => setPalette(false)} nav={nav} favourites={favs.data ?? []} recent={recent.data ?? []} go={open} searchOn={searchOn} path={path} language={language} actions={{ setTheme, setLanguage, openHelp: () => setHelp(true) }} />}
        {help && <ShortcutHelp open onClose={() => setHelp(false)} nav={nav} language={language} />}
      </Suspense>
      {phone && !onboarding && session && <HelpWidget path={path} />}
    </div>
  );
}
