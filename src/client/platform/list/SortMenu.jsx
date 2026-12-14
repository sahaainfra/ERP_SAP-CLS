import { useRef, useState } from 'react';
import Icon from '../design/Icon.jsx';
import { useT } from '../i18n/index.js';
import PhoneDialog from '../shell/PhoneDialog.jsx';
import { sortLabels } from './state.js';

export function SortArrow({ direction }) {
  return direction === 'none' ? <Icon name="erp.action.sort" size={16} className="lr-unsorted" />
    : <Icon name="erp.action.drill" size={16} className={'lr-' + direction} />;
}

// Native disclosures keep Tab navigation. Arrows cycle through the visible choices.
export function menuKeys(e) {
  const menu = e.target.closest('details.lr-menu, .lr-sort-sheet');
  if (!menu) return;
  if (e.key === 'Escape' && menu.open && menu.matches('details')) {
    e.stopPropagation();
    menu.open = false;
    menu.querySelector('summary').focus();
    return;
  }
  if (e.target.matches('input, select, textarea')) return;
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  if (menu.matches('details')) menu.open = true;
  const items = [...menu.querySelectorAll('button:enabled, summary, select, input:enabled')]
    .filter(el => el !== menu.firstElementChild && el.getClientRects().length);
  const i = items.indexOf(e.target);
  const up = e.key === 'ArrowUp';
  const next = e.key === 'Home' ? 0 : e.key === 'End' || (up && i < 0) ? items.length - 1 : (i + (up ? -1 : 1) + items.length) % items.length;
  items[next]?.focus();
}

export default function SortMenu({ columns, sort, defaultSort, statusKey, phone, update }) {
  const t = useT('plat');
  const [open, setOpen] = useState(false);
  const button = useRef(null);
  const choice = (value, label, field) => {
    const active = field ? sort === value && value !== defaultSort : !sort || sort === defaultSort;
    return <button type="button" key={value} aria-pressed={active} aria-label={field ? field + ', ' + label : label}
      onClick={() => {
        update({ sort: value });
        if (phone) setOpen(false);
        else { button.current.parentElement.open = false; button.current.focus(); }
      }}>{label}{active && <Icon name="erp.action.approve" size={16} />}</button>;
  };
  const choices = <div className="lr-sort-options">
    {choice(defaultSort, t('lr.defaultOrder'))}
    {columns.filter(c => c.sortable).map(c => <fieldset key={c.key}>
      <legend>{c.label}</legend>
      {sortLabels(c, statusKey).map((id, i) => choice((i ? '-' : '') + c.key, t('lr.' + id), c.label))}
    </fieldset>)}
  </div>;
  const label = <><Icon name="erp.action.sort" size={20} />{t('lr.sort')}</>;
  return phone ? <>
    <button type="button" className="btn" ref={button} aria-haspopup="dialog" onClick={() => setOpen(true)}>{label}</button>
    {open && <PhoneDialog open returnFocus={button} onClose={() => setOpen(false)} label={t('lr.sort')} className="lr-sheet lr-sort-sheet">
      <div className="lr-sheet-head"><strong>{t('lr.sort')}</strong><button type="button" className="btn" onClick={() => setOpen(false)}>{t('listReport.done')}</button></div>
      {choices}
    </PhoneDialog>}
  </> : <details className="lr-menu lr-sort-menu">
    <summary className="btn" ref={button}>{label}</summary>
    <div className="lr-pop">{choices}</div>
  </details>;
}
