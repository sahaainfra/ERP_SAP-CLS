import { useEffect, useRef, useState } from 'react';
import Icon, { knownIcon } from '../design/Icon.jsx';
import { LANGUAGES, TEXT_SIZES, THEMES, applyAppearance, storedAppearance } from '../design/appearance.js';
import { breadcrumbs, entryFor, groupHolds } from './nav.js';
import { useFavouriteActions, useFavourites, useFlagOn } from './api.js';
import { useToast } from '../feedback/Feedback.jsx';
import { useT, labelIn } from '../i18n/index.js';

const LANGUAGE_LABEL = { en: 'English', hi: 'हिन्दी', te: 'తెలుగు' };
// Telugu is offered while part 166.3 is switched on (ff.field.p16603); a person who chose it keeps it
const offered = (l, teluguOn, current) => l !== 'te' || teluguOn || current === 'te';
const labelOf = (item, language) => labelIn(item, language);

/** Open a popover; it closes on Escape, on a click outside it, and returns focus to its button. */
export function usePopover() {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const button = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return { open, setOpen, box, button };
}

const useStored = (key, initial) => {
  const [value, setValue] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? initial; } catch { return initial; }
  });
  const set = (next) => {
    setValue(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* kept for this page view only */ }
  };
  return [value, set];
};
export const useStoredFlag = (key, initial) => useStored(key, initial);

function NavLink({ item, path, go, language }) {
  const text = labelOf(item, language);
  return (
    <a href={item.route} onClick={go(item.route)} aria-current={item.route.split('?')[0] === path ? 'page' : undefined} title={text}>
      <Icon name={knownIcon(item.icon) ? item.icon : 'erp.action.info'} size={20} /><span className="sh-label">{text}</span>
    </a>
  );
}

function Section({ collapsed, group, path, go, language, name, closedGroups, setClosedGroups }) {
  const { open, setOpen, box, button } = usePopover();
  const label = name ?? labelOf(group, language);
  useEffect(() => { setOpen(false); }, [collapsed, path]);
  const closed = collapsed ? !open : closedGroups.includes(group.code) && !groupHolds(group, path);
  const toggle = (e) => {
    e.preventDefault();
    if (collapsed) { setOpen(!open); return; }
    setClosedGroups(closed ? closedGroups.filter((c) => c !== group.code) : [...closedGroups, group.code]);
  };
  return (
    <section ref={box} className="sh-group" data-group={group.code} aria-label={label}
      onBlur={(e) => { if (collapsed && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <h2>
        <button ref={button} type="button" aria-expanded={!closed} aria-label={label} onClick={toggle} title={label}
          data-current={collapsed && groupHolds(group, path)}>
          <Icon name={knownIcon(group.icon) ? group.icon : 'erp.group.admin'} size={20} /><span className="sh-label">{label}</span>
          <span className="sh-caret" aria-hidden="true">{closed ? '▸' : '▾'}</span>
        </button>
      </h2>
      {!closed && <div className={collapsed ? 'sh-flyout' : undefined}>
        {collapsed && <strong>{label}</strong>}
        <ul>
          {group.pages.map((p) => <li key={p.code}><NavLink item={p} path={path} go={(to) => (e) => { setOpen(false); go(to)(e); }} language={language} /></li>)}
        </ul>
      </div>}
    </section>
  );
}

/** The sidebar: the registry's groups the person may see, then the account pages and the technical console (FR-01, FR-02, FR-09). */
export function Sidebar({ groups, account, consoleGroup, path, go, language, open, onClose, collapsed, drawOnOpen = false }) {
  const t = useT('shell');
  const [closedGroups, setClosedGroups] = useStored('erp.shell.closed-groups', []);
  const wrapped = (to) => (e) => { go(to)(e); onClose(); };
  const navRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // the phone menu: opening it moves focus to the current page's entry (or the first one); Escape closes it and gives focus back to what opened it
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const el = navRef.current;
    const shown = (n) => n && n.getClientRects().length > 0;
    const current = el?.querySelector('a[aria-current="page"]');
    (shown(current) ? current : [...(el?.querySelectorAll('a[href], button') ?? [])].find(shown))?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return; // a dialog on top takes its own Escape
      closeRef.current?.();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  // part 166.4 (with ff.perf.p16604, on a phone): the menu is a closed drawer; its hundreds of entries are drawn when it is opened, not at start
  if (drawOnOpen && !open) return <nav id="sh-nav" ref={navRef} className="sh-nav" aria-label={t('nav.main')} data-open={open} data-collapsed={collapsed} />;
  return (
    <nav id="sh-nav" ref={navRef} className="sh-nav" aria-label={t('nav.main')} data-open={open} data-collapsed={collapsed}>
      {groups.map((g) => <Section collapsed={collapsed} key={g.code} group={g} path={path} go={wrapped} language={language} closedGroups={closedGroups} setClosedGroups={setClosedGroups} />)}
      {account && <Section collapsed={collapsed} group={account} path={path} go={wrapped} language={language} name={t('nav.account')} closedGroups={closedGroups} setClosedGroups={setClosedGroups} />}
      {consoleGroup && <Section collapsed={collapsed} group={consoleGroup} path={path} go={wrapped} language={language} name={t('nav.console')} closedGroups={closedGroups} setClosedGroups={setClosedGroups} />}
    </nav>
  );
}

export function QuickCreate({ items, go }) {
  const t = useT('shell');
  const { open, setOpen, box, button } = usePopover();
  if (items.length === 0) return null;
  return (
    <span className="sh-menu" ref={box}>
      <button type="button" ref={button} className="sh-icon sh-create" aria-haspopup="menu" aria-expanded={open} aria-label={t('quickCreate.label')} title={t('quickCreate.title')} onClick={() => setOpen(!open)} data-testid="quick-create"><Icon name="erp.action.create" size={20} /></button>
      {open && (
        <ul className="sh-pop" role="menu" aria-label={t('quickCreate.menu')}>
          {items.map((q) => (
            <li key={q.code} role="none"><a role="menuitem" href={q.route} onClick={(e) => { setOpen(false); go(q.route)(e); }}>{q.label}</a></li>
          ))}
        </ul>
      )}
    </span>
  );
}

/** The bell: until the notification service (04.06) exists it counts the requests waiting for this person and opens them. */
export function Bell({ count, to, go }) {
  const t = useT('shell');
  if (!to) return null;
  return (
    <a className="sh-icon sh-bell" href={to} onClick={go(to)} aria-label={count > 0 ? t('bell.waiting', { count }) : t('bell.none')} title={t('bell.title')} data-testid="bell">
      <Icon name="erp.action.notify" size={20} />
      {count > 0 && <span className="sh-badge" data-testid="bell-count">{count > 99 ? '99+' : count}</span>}
    </a>
  );
}

const applyTextSize = (textSize) => { applyAppearance({ textSize }); return textSize; };

export function UserMenu({ desktop, phone, role, name, theme, setTheme, language, setLanguage, profileRoute, go, onSignOut, deviceMenu = null }) {
  const teluguOn = useFlagOn('ff.field.p16603');
  const t = useT('shell');
  const tc = useT('common');
  const { open, setOpen, box, button } = usePopover();
  // the text size is this device's choice (not saved with the person's preferences): it applies at once
  const [textSize, setTextSize] = useState(() => storedAppearance().textSize);
  return (
    <span className="sh-menu" ref={box}>
      <button type="button" ref={button} className="sh-user" aria-haspopup="menu" aria-expanded={open} aria-label={t('account.menuFor', { name })} onClick={() => setOpen(!open)} data-testid="user-menu">
        {phone ? <Icon name="erp.admin.iam" size={18} /> : <span className="sh-avatar" aria-hidden="true">{(name ?? '').trim().split(/\s+/).slice(0, 2).map((part) => [...part][0]).join('').toUpperCase()}</span>}
        <span className={desktop || phone ? 'sh-person' : 'sr-only'}>
          <span className="sh-user-name" data-testid="signed-in-as">{name}</span>
          {desktop && role && <small>{role}</small>}
        </span>
      </button>
      {open && (
        <div className="sh-pop sh-user-pop" role="menu" aria-label={t('account.menu')}>
          {profileRoute && <a role="menuitem" href={profileRoute} onClick={(e) => { setOpen(false); go(profileRoute)(e); }}>{t('account.profile')}</a>}
          <label className="shell-field"><span>{t('account.language')}</span>
            <select value={language} onChange={(e) => setLanguage(e.target.value)}>{LANGUAGES.filter((l) => offered(l, teluguOn, language)).map((l) => <option key={l} value={l} lang={l}>{LANGUAGE_LABEL[l] ?? l}</option>)}</select>
          </label>
          <label className="shell-field"><span>{t('account.theme')}</span>
            <select value={theme} onChange={(e) => setTheme(e.target.value)}>{THEMES.map((th) => <option key={th} value={th}>{tc(`theme.${th}`)}</option>)}</select>
          </label>
          <label className="shell-field"><span>{t('account.textSize')}</span>
            <select value={textSize} onChange={(e) => setTextSize(applyTextSize(e.target.value))} data-testid="text-size">{TEXT_SIZES.map((v) => <option key={v} value={v}>{t(`account.textSize.${v}`)}</option>)}</select>
          </label>
          {deviceMenu}
          {onSignOut && <button type="button" role="menuitem" className="btn btn-small" onClick={() => { setOpen(false); onSignOut(); }}>{t('account.signOut')}</button>}
        </div>
      )}
    </span>
  );
}

/**
 * The bottom navigation of a phone (part 03.06, FR-01): Home, My Work, Scan, Messages and More, each a thumb-sized target. An item is there only
 * when its page exists for the person (Messages appears once the Messages part registers a page). More opens the whole menu.
 */
export function BottomNav({ items, path, go, moreOpen, onMore }) {
  const t = useT('shell');
  return (
    <nav className="sh-bottom" aria-label={t('bottom.aria')} data-testid="bottom-nav">
      {items.map((i) => (
        <a key={i.key} href={i.route} onClick={go(i.route)} aria-current={i.route.split('?')[0] === path ? 'page' : undefined} data-testid={`bottom-${i.key}`}>
          <Icon name={i.icon} size={22} /><span>{i.label}</span>
        </a>
      ))}
      <button type="button" aria-label={moreOpen ? t('menu.close') : t('menu.open')} aria-expanded={moreOpen} aria-controls="sh-nav" onClick={onMore} data-testid="bottom-more">
        <Icon name="erp.action.more" size={22} /><span>{t('bottom.more')}</span>
      </button>
    </nav>
  );
}

/** Add the current page to the person's favourites, or take it out again. */
function FavouriteToggle({ nav, path }) {
  const t = useT('shell');
  const favs = useFavourites();
  const { add, remove } = useFavouriteActions();
  const toast = useToast();
  const entry = entryFor(nav, path);
  const keepRoom = useFlagOn('ff.perf.p16604'); // part 166.4 (CLS): the button's room is kept while the favourites load, so the page does not move
  if (!entry || entry.code === 'home') return null;
  if (!favs.data) {
    return keepRoom && favs.isPending && favs.fetchStatus === 'fetching'
      ? <span className="btn btn-small sh-fav" aria-hidden="true" style={{ visibility: 'hidden' }}><Icon name="erp.action.pin" size={14} /> {t('fav.add')}</span>
      : null;
  }
  const mine = favs.data.find((f) => f.kind === 'page' && f.navCode === entry.code);
  const busy = add.isPending || remove.isPending;
  const toggle = () => {
    if (mine) remove.mutate(mine.id, { onSuccess: () => toast.info(t('fav.removed', { page: entry.label })) });
    else add.mutate({ navCode: entry.code }, { onSuccess: () => toast.success(t('fav.added', { page: entry.label })), onError: (e) => toast.error(e.message) });
  };
  return (
    <button type="button" className="btn btn-small sh-fav" aria-pressed={Boolean(mine)} disabled={busy} onClick={toggle} data-testid="favourite-toggle">
      <Icon name="erp.action.pin" size={14} /> {mine ? t('fav.remove') : t('fav.add')}
    </button>
  );
}

/** Home › group › page, from the registry (FR-05), and the favourite toggle of the page. */
export function Breadcrumbs({ nav, path, go, language = 'en' }) {
  const t = useT('shell');
  const inLanguage = useFlagOn('ff.field.p16603') && language !== 'en'; // part 166.3: the trail in the language of the screens
  const entry = entryFor(nav, path);
  const group = nav?.groups?.find((g) => g.code === entry?.group);
  const crumbs = breadcrumbs(nav, path).map((c, i, all) => {
    if (!inLanguage) return c;
    if (i === all.length - 1 && entry) return { ...c, label: labelIn(entry, language) };
    if (c.to === '/home') return { ...c, label: t('bottom.home') };
    return group ? { ...c, label: labelIn(group, language) } : c;
  });
  if (crumbs.length === 0) return null;
  return (
    <div className="sh-crumbs">
      <nav aria-label={t('crumbs.aria')}>
        <ol>
          {crumbs.map((c, i) => (
            <li key={`${c.label}-${i}`} aria-current={i === crumbs.length - 1 ? 'page' : undefined}>
              {c.to ? <a href={c.to} onClick={go(c.to)}>{c.label}</a> : c.label}
            </li>
          ))}
        </ol>
      </nav>
      <FavouriteToggle nav={nav} path={path} />
    </div>
  );
}
