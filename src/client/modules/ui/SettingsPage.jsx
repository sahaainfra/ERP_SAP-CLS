import { useEffect, useRef, useState } from 'react';
import {
  Bell, Check, ChevronRight, Contrast, Gauge, Globe, House, KeyRound, LayoutPanelTop, LogOut,
  MonitorSmartphone, Moon, Palette, ShieldCheck, Sun, Type, UserRound, UserRoundCheck, X,
} from 'lucide-react';
import { useTextSize } from '../../platform/design/useTextSize.js';
import { Skeleton } from '../../platform/feedback/states.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { Card } from '../../platform/design/Card.jsx';
import SegmentedControl from '../../platform/design/SegmentedControl.jsx';
import { DENSITIES, LANGUAGES, TEXT_SIZES, THEMES, announceAppearance, applyAppearance, storedAppearance } from '../../platform/design/appearance.js';
import { useDeviceSettings } from '../../platform/device/DeviceMenu.jsx';
import { needsInstallForPush } from '../../platform/device/push.js';
import { SwitchField } from '../../platform/forms/fields.jsx';
import { useT } from '../../platform/i18n/index.js';
import { entryFor } from '../../platform/shell/nav.js';
import { APPEARANCE_FLAG, useContextOptions, useFlag } from '../../platform/shell/api.js';
import { QueryState } from '../core/pages/ui.jsx';
import { useAppearanceForm } from './useAppearanceForm.js';
import './SettingsPage.css';

const names = { en: 'English', hi: 'हिन्दी', te: 'తెలుగు' };
const themeIcons = { light: Sun, dark: Moon, 'high-contrast': Contrast };
const destinations = [
  ['security', ShieldCheck, 'green'], ['sessions', MonitorSmartphone, 'purple'],
  ['elevation', KeyRound, 'amber'], ['access-review', UserRoundCheck, 'teal'],
];

function Label({ icon: Icon, title, tone = 'blue', hint }) {
  return <>
    <span className={'pref-icon pref-' + tone}><Icon size={20} aria-hidden="true" /></span>
    <span className="pref-label">{title}{hint && <small>{hint}</small>}</span>
  </>;
}

function LinkRow({ route, go, ...label }) {
  return <a className="pref-row" href={route} onClick={go?.(route)}>
    <Label {...label} /><ChevronRight size={20} aria-hidden="true" />
  </a>;
}

function Panel({ title, children }) {
  return <section className="pref-panel">
    <h2>{title}</h2>
    <Card className="pref-card" as="div">{children}</Card>
  </section>;
}

// A native modal keeps keyboard focus in the picker and restores it to the opening control.
function Picker({ title, anchor, close, children }) {
  const t = useT('shell');
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const left = Math.max(0, rect.right - dialog.offsetWidth);
      const top = rect.bottom + dialog.offsetHeight <= window.innerHeight ? rect.bottom : Math.max(0, rect.top - dialog.offsetHeight);
      dialog.style.setProperty('--picker-top', top + 'px');
      dialog.style.setProperty('--picker-left', left + 'px');
    };
    dialog.showModal();
    position();
    dialog.querySelector('input[type="search"], input:checked, button[aria-pressed=true]')?.focus();
    window.addEventListener('resize', position);
    return () => { window.removeEventListener('resize', position); dialog.close(); };
  }, [anchor]);
  return <dialog className="pref-picker" aria-label={title} ref={ref}
    onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === ref.current) close(); }}>
    <div className="pref-picker-body">
      <div className="pref-picker-head"><h2>{title}</h2>
        <button type="button" aria-label={t('menu.close')} onClick={close}><X size={20} aria-hidden="true" /></button>
      </div>
      {children}
    </div>
  </dialog>;
}

function ChoiceRow({ title, icon, tone, choices, value, onChange, searchable }) {
  const t = useT('shell');
  const [anchor, setAnchor] = useState(null);
  const [query, setQuery] = useState('');
  const close = () => { setAnchor(null); setQuery(''); };
  const matches = anchor ? choices.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase())) : [];
  const [limit, setLimit] = useState(40);
  return <>
    <button type="button" className="pref-row" aria-haspopup="dialog" aria-expanded={!!anchor} onClick={(e) => { setLimit(40); setAnchor(e.currentTarget); }}>
      <Label title={title} icon={icon} tone={tone} />
      <span className="pref-value">{choices.find((item) => item.key === value)?.label ?? value}</span>
      <ChevronRight size={20} aria-hidden="true" />
    </button>
    {anchor && <Picker title={title} anchor={anchor} close={close}>
      {searchable && <input type="search" aria-label={t('settings.search')} placeholder={t('settings.search')} value={query}
        onChange={(e) => { setQuery(e.target.value); setLimit(40); }} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />}
      <div className="pref-list">
        {!matches.length && <p role="status">{t('settings.noPages')}</p>}
        {matches.slice(0, limit).map(({ key, label, lang }) => (
          <button type="button" key={key} aria-pressed={key === value} lang={lang} onClick={() => { onChange(key); close(); }}>
            {label}{key === value && <Check size={20} aria-hidden="true" />}
          </button>
        ))}
        {matches.length > limit && <button type="button" onClick={() => setLimit(limit + 40)}>{t('bottom.more')}</button>}
      </div>
    </Picker>}
  </>;
}

function TextSize({ phone }) {
  const t = useT('shell');
  const [size, choose] = useTextSize();
  const [anchor, setAnchor] = useState(null);
  const timer = useRef(null);
  const clear = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);
  const title = t('settings.size');
  const heading = <Label icon={Type} tone="teal" title={title} />;
  return <div className="pref-block">
    {phone ? <button type="button" className="pref-row" aria-haspopup="dialog" onClick={(e) => setAnchor(e.currentTarget)}>{heading}<ChevronRight size={20} aria-hidden="true" /></button>
      : <div className="pref-row">{heading}</div>}
    <div className="pref-sizes" role="group" aria-label={title}>
      {TEXT_SIZES.map((key) => (
        <button type="button" key={key} aria-pressed={size === key} onClick={() => { if (!anchor) choose(key); }}
          onPointerDown={(e) => { const button = e.currentTarget; if (phone) timer.current = setTimeout(() => setAnchor(button), 550); }}
          onPointerLeave={clear} onPointerUp={clear} onPointerCancel={clear}>
          <b aria-hidden="true" data-sample={key}>{t('settings.sample')}</b>
          {t('account.textSize.' + key)}
        </button>
      ))}
    </div>
    {anchor && <Picker title={title} anchor={anchor} close={() => setAnchor(null)}>
      <p className="muted">{t('settings.only')}</p>
      <p className="pref-preview">{t('settings.preview')}</p>
      {TEXT_SIZES.map((key) => <label key={key} className="pref-radio">
        {t('account.textSize.' + key)}
        <input type="radio" name="device-size" checked={key === size} onChange={() => choose(key)} />
      </label>)}
      <button className="btn btn-primary" type="button" onClick={() => setAnchor(null)}>{t('settings.done')}</button>
    </Picker>}
  </div>;
}

function Segments({ icon, tone, title, hint, values, value, change, icons }) {
  const t = useT('shell');
  return <div className="pref-block">
    <div className="pref-row"><Label icon={icon} title={title} tone={tone} hint={hint} /></div>
    <SegmentedControl label={title} value={value} onChange={change}
      options={values.map((key) => ({ key, label: t('settings.' + key), icon: icons?.[key] }))} />
  </div>;
}

function DeviceRows() {
  const t = useT('shell');
  const field = useT('field');
  const { low, status, busy, enable, disable, test } = useDeviceSettings();
  const blocked = status.permission === 'denied';
  const state = status.subscribed ? 'on' : blocked ? 'blocked' : 'off';
  const label = t('settings.notifications');
  return <>
    <div className="pref-block">
      <div className="pref-row">
        <Label icon={Bell} tone="amber" title={label} hint={status.supported ? t('settings.' + state) : field('device.push.unsupported')} />
        <SwitchField id="settings-push" label={<span className="sr-only">{label}</span>} value={status.subscribed}
          disabled={busy || !status.supported || (blocked && !status.subscribed)} onChange={status.subscribed ? disable : enable} />
      </div>
      {needsInstallForPush() && <p className="muted">{field('device.push.ios')}</p>}
      <button type="button" className="btn pref-test" disabled={!status.subscribed || busy} onClick={test}>{t('settings.test')}</button>
    </div>
    <Segments title={t('settings.data')} hint={t('settings.faster')} icon={Gauge} tone="green"
      values={['auto', 'on', 'off']} value={low.setting} change={low.set} />
  </>;
}

function Profile({ session, displayName, profile, context, go }) {
  const t = useT('shell');
  const { data } = useContextOptions(Boolean(context));
  const project = data?.projects.find((p) => p.id === Number(context?.projectId || data.selected.projectId));
  const name = displayName || session?.user || '';
  return <Card className="pref-card">
    <div className="pref-row pref-person">
      <span className="sh-avatar" aria-hidden="true">{name.trim().split(/\s+/).slice(0, 2).map((part) => [...part][0]).join('').toUpperCase()}</span>
      <span className="pref-label">{name}<small>{[session?.roles?.[0], project?.name || (data && t('contextSwitcher.allProjects'))].filter(Boolean).join(' · ')}</small></span>
    </div>
    {profile && <LinkRow route={profile.route} go={go} title={t('settings.profile')} icon={UserRound} />}
  </Card>;
}

export default function SettingsPage({ session, nav, displayName, onSignOut, context, device, phone, go, profile }) {
  const t = useT('shell');
  const flag = useFlag(APPEARANCE_FLAG);
  const { prefs, form, preview, pages, teluguOn, dirty, error, notice, save, submit, cancel, reload } =
    useAppearanceForm(session, t('settings.saved'), flag.on);
  const [local, setLocal] = useState(storedAppearance);
  const look = flag.on ? form : local;
  const change = (key) => (value) => {
    if (flag.on) preview({ ...form, [key]: value });
    else {
      setLocal({ ...local, [key]: value });
      applyAppearance({ [key]: value });
      announceAppearance({ [key]: value });
    }
  };
  const loading = !flag.known || (flag.on && !form && !prefs.isError);
  const links = destinations.filter(([key]) => entryFor(nav, '/account/' + key));
  return <div className="settings-page" data-testid="settings-page">
    <PageHeader id="settings-title" title={t('phone.settings')} srOnly={phone} />
    <Profile {...{ session, displayName, profile, context, go }} />
    <form onSubmit={submit}>
      {flag.on && prefs.isError && <QueryState query={prefs} what={t('settings.appearance')} />}
      <Panel title={t('settings.appearance')}>
        {loading && <Skeleton label={t('settings.appearance')} rows={4} />}
        {flag.known && look && <>
          <ChoiceRow title={t('account.language')} icon={Globe} value={look.language} onChange={change('language')}
            choices={LANGUAGES.filter((key) => key !== 'te' || teluguOn || look.language === key).map((key) => ({ key, label: names[key], lang: key }))} />
          <Segments title={t('account.theme')} icon={Palette} tone="purple" values={THEMES} icons={themeIcons} value={look.theme} change={change('theme')} />
        </>}
        {!loading && <TextSize phone={phone} />}
        {flag.on && form && <Segments title={t('settings.layout')} icon={LayoutPanelTop} values={DENSITIES} value={form.density} change={change('density')} />}
      </Panel>
      {(device || (flag.on && form)) && <Panel title={t(phone ? 'settings.phone' : 'settings.device')}>
        {device && <DeviceRows />}
        {flag.on && form && <ChoiceRow title={t('settings.start')} icon={House} tone="purple" searchable value={form.startPage}
          choices={[{ key: '', label: t('settings.default') }, ...pages.map((r) => ({ key: r.path, label: r.label }))]} onChange={change('startPage')} />}
      </Panel>}
      {flag.on && form && <>
        {notice && <p role="status">{notice}</p>}
        {error && <div role="alert" className="field-error">{error.form} {Object.values(error.fields ?? {}).join(' ')} {error.correlationId}
          {error.status === 409 && <button type="button" className="btn" onClick={reload}>{t('settings.reload')}</button>}
        </div>}
        <div className="pref-actions">
          <button type="button" className="btn" disabled={!dirty} onClick={cancel}>{t('settings.cancel')}</button>
          <button className="btn btn-primary" type="submit" disabled={!dirty || save.isPending}>{t('settings.save')}</button>
        </div>
      </>}
    </form>
    {links.length > 0 && <Panel title={t('settings.account')}>
      {links.map(([key, icon, tone]) => <LinkRow key={key} route={'/account/' + key} go={go} title={t('settings.' + key)}
        icon={icon} tone={tone} hint={key === 'sessions' && t('settings.where')} />)}
    </Panel>}
    {onSignOut && <button type="button" className="btn pref-sign-out" onClick={onSignOut}><LogOut size={20} aria-hidden="true" />{t('account.signOut')}</button>}
  </div>;
}
