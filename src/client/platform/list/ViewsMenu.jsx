import { useRef, useState } from 'react';
import Icon from '../design/Icon.jsx';
import { useT } from '../i18n/index.js';
import { moveColumn } from './state.js';

export function ViewsMenu({ list, views, current, canShare, onApply, onSave, onDelete, roles }) {
  const t = useT('plat');
  const nameInput = useRef(null);
  const [manage, setManage] = useState(false);
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const [shareRoles, setShareRoles] = useState('');
  const [makeDefault, setMakeDefault] = useState(false);
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await onSave({ name: name.trim(), isShared: shared, shareScope: shared ? { roles: shareRoles.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) } : {}, isDefault: makeDefault });
      setName('');
    } catch (err) { setError(err.message); }
  };
  return (
    <details className="lr-menu" data-testid="views-menu">
      <summary className="btn"><Icon name="erp.action.pin" size={20} /><span>{current ? t('lr.view', { name: current.name }) : t('listReport.views')}</span></summary>
      <div className="lr-pop" role="group" aria-label={t('listReport.savedViews')}>
        {views.length === 0 && <p className="muted small">{t('listReport.noSavedViewsYet')}</p>}
        {[false, true].map(sharedGroup => <section key={String(sharedGroup)}>
          <strong>{t(sharedGroup ? 'lr.sharedViews' : 'lr.myViews')}</strong>
          <ul className="lr-views">
            {views.filter(v => Boolean(v.isShared) === sharedGroup).map(v => <li key={v.id}>
              <button type="button" className="link" onClick={e => {
                onApply(v);
                const menu = e.currentTarget.closest('details.lr-menu');
                menu.open = false;
                menu.querySelector('summary').focus();
              }} aria-current={current?.id === v.id ? 'true' : undefined}>
                {current?.id === v.id && <Icon name="erp.action.approve" size={16} />}{v.name}
              </button>
              <span className="muted small">{v.isShared && [v.mine ? '' : v.owner, ...(v.shareScope?.roles ?? [])].filter(Boolean).join(' · ')}{v.isDefault && t('listReport.default')}</span>
              {manage && v.mine && <button type="button" className="link" aria-label={t('lr.deleteView', { name: v.name })} onClick={() => onDelete(v)}>{t('listReport.delete')}</button>}
            </li>)}
          </ul>
        </section>)}
        <button type="button" className="btn" aria-pressed={manage} onClick={() => setManage(!manage)}>{t('lr.manage')}</button>
        <button type="button" className="btn" onClick={() => nameInput.current.focus()}>{t('lr.saveCurrent')}</button>
        <form onSubmit={save} className="lr-saveview">
          <label className="ff-mini">{t('listReport.saveTheCurrentView')}<input ref={nameInput} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required aria-label={t('listReport.viewName')} /></label>
          <label className="ff-check"><input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />{' '}{t('listReport.openWithThisView')}</label>
          {canShare && <label className="ff-check"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />{' '}{t('listReport.shareIt')}</label>}
          {canShare && shared && <label className="ff-mini">{t('listReport.withRolesCommaSeparated')}<input value={shareRoles} onChange={(e) => setShareRoles(e.target.value)} placeholder={roles.join(', ')} aria-label={t('listReport.shareWithRoles')} /></label>}
          <button type="submit" className="btn btn-small btn-primary" disabled={!name.trim()}>{t('listReport.saveView')}</button>
          {error && <p className="ff-error" role="alert">{error}</p>}
          <p className="muted small">{t('listReport.listViewsKeepColumns', { list: list ?? '' })}</p>
        </form>
      </div>
    </details>
  );
}

export function ColumnChooser({ all, order, hidden, onChange, onReset }) {
  const t = useT('plat');
  const keys = [...order.filter((k) => all.some((c) => c.key === k)), ...all.map((c) => c.key).filter((k) => !order.includes(k))];
  return (
    <details className="lr-menu" data-testid="column-chooser">
      <summary className="btn"><Icon name="erp.action.settings" size={20} />{t('listReport.columns')}</summary>
      <div className="lr-pop" role="group" aria-label={t('listReport.chooseAndOrderColumns')}>
        {/* the first column is always shown: one moved there is shown, and a saved view whose first column is hidden can show it again */}
        <ul className="lr-cols">
          {keys.map((k, i) => {
            const c = all.find((x) => x.key === k);
            return (
              <li key={k}>
                <label className="ff-check"><input type="checkbox" checked={!hidden.includes(k)} disabled={i === 0 && !hidden.includes(k)} onChange={(e) => onChange({ order: keys, hidden: e.target.checked ? hidden.filter((h) => h !== k) : [...hidden, k] })} /> {c.label}</label>
                <span className="lr-move">
                  <button type="button" className="btn btn-small" aria-label={t('lr.moveLeft', { name: c.label })} disabled={i === 0} onClick={() => onChange({ order: moveColumn(keys, k, -1), hidden: i === 1 ? hidden.filter((h) => h !== k) : hidden })}><Icon name="erp.action.drill" className="lr-ascending" size={16} /></button>
                  <button type="button" className="btn btn-small" aria-label={t('lr.moveRight', { name: c.label })} disabled={i === keys.length - 1} onClick={() => onChange({ order: moveColumn(keys, k, 1), hidden: i === 0 ? hidden.filter((h) => h !== keys[1]) : hidden })}><Icon name="erp.action.drill" className="lr-descending" size={16} /></button>
                </span>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn btn-small" onClick={onReset}>{t('listReport.resetColumns')}</button>
      </div>
    </details>
  );
}
