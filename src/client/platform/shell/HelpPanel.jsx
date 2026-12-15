import { labelIn, useLang, useT } from '../i18n/index.js';
import { GUIDE_ROUTES } from '../../../shared/guides/routes.js';
import { findRoute } from './registry.js';
import { navigateTo } from '../../modules/core/pages/ui.jsx';

export default function HelpPanel({ route, data: d, onClose, onTour, raise }) {
  const t = useT('hd');
  const lang = useLang();
  const tour = d.tour;
  return <div className="hd-panel" role="dialog" aria-label={t('helpTitle')} data-testid="hd-panel">
    <div className="actions-row"><strong>{t('helpTitle')}</strong><button type="button" className="btn" onClick={onClose} aria-label={t('close')}>×</button></div>
    {tour && <button type="button" className="btn" onClick={onTour} data-testid="hd-tour">{tour.title}{d.tourSeen ? '' : ` · ${t('newTour')}`}</button>}
    <h3 className="hd-h">{t('onThisPage')}</h3>
    {!d.articles.length ? <p className="muted small">{t('noArticles')}</p> : <ul className="hd-links">{d.articles.map((a) => <li key={a.id}><a href={`/help?tab=kb&article=${a.id}`} onClick={(e) => { e.preventDefault(); onClose(); navigateTo(`/help?tab=kb&article=${a.id}`); }}>{a.title}</a></li>)}</ul>}
    {/* PACK-51: the role-guide steps done on this page, and the section of its module's manual (the Documentation Library finds the manual by its code) */}
    {(() => { const guides = GUIDE_ROUTES[route] ?? []; const page = findRoute(route); const link = (href) => (e) => { e.preventDefault(); onClose(); navigateTo(href); }; return <>
      {guides.length > 0 && <p className="small"><a href={`/help?tab=guide&task=${guides[0]}`} onClick={link(`/help?tab=guide&task=${guides[0]}`)} data-testid="hd-guide-here">{t('guideHere')}</a></p>}
      {page?.module && <p className="small"><a href={`/help/documentation?kind=MODULE&q=module.${page.module}.`} onClick={link(`/help/documentation?kind=MODULE&q=module.${page.module}.`)} data-testid="hd-manual-here">{t('manualHere')}</a> <span className="muted">{t('manualOf', { module: page.module, page: labelIn(page, lang) })}</span></p>}
    </>; })()}
    {d.release && <p className="small muted">{t('latestRelease', { v: d.release.version })} <a href="/help?tab=releases" onClick={(e) => { e.preventDefault(); onClose(); navigateTo('/help?tab=releases'); }}>{t('whatsNew')}</a></p>}
    <button type="button" className="btn btn-primary hd-raise" onClick={raise} data-testid="hd-raise">{t('raise')}</button>
  </div>;
}
