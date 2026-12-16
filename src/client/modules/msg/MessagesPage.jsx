import '../core/pages/setup.css';
import { useEffect, useState } from 'react';
import Icon from '../../platform/design/Icon.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { useMedia } from '../../platform/list/Toolbar.jsx';
import { ConversationList, ConversationView, Details, VIEWS, chatWindows } from '../../platform/messages/Chat.jsx';
import { navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './MessagesPage.css';

// Messages (part 05.01, section 7.1): one list of conversations (direct, group, department, project, site, team, record-linked and the external threads of the gateway), one conversation with its composer and its details.
// Details live below the desktop conversation or open over smaller screens.
const fromUrl = () => Number(new URLSearchParams(window.location.search).get('c')) || null;
// the chosen view (All, Unread, Teams...) is part of the address with the conversation, so a reload, a shared link or Back keeps it
const VIEW_KEYS = VIEWS.map(([k]) => k);
const viewFromUrl = () => { const v = new URLSearchParams(window.location.search).get('view'); return VIEW_KEYS.includes(v) ? v : 'all'; };
const urlFor = (id, messageId, view) => {
  const s = new URLSearchParams();
  if (id) s.set('c', String(id));
  if (id && messageId) s.set('m', String(messageId));
  if (view && view !== 'all') s.set('view', view);
  const search = s.toString();
  return `/collab/messages${search ? `?${search}` : ''}`;
};
const messageFromUrl = () => Number(new URLSearchParams(window.location.search).get('m')) || null;

export default function MessagesPage({ session }) {
  const t = useT('msg');
  usePageTitle(t('messages.messages'));
  const compact = useMedia('(width < 600px)');
  const wide = useMedia('(width >= 1200px)');
  const layout = compact ? 'phone' : wide ? 'desktop' : 'tablet';
  const [active, setActive] = useState(fromUrl);
  const [around, setAround] = useState(messageFromUrl);
  const [details, setDetails] = useState(null); // null: the default for the width (open on a computer, closed on a tablet and a phone)
  const [filters, setFilters] = useState({ view: viewFromUrl(), q: '' });
  useEffect(() => {
    const onPop = () => { setActive(fromUrl()); setAround(messageFromUrl()); setFilters((f) => ({ ...f, view: viewFromUrl() })); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const open = (id, messageId = null) => { window.history.pushState(null, '', urlFor(id, messageId, filters.view)); setActive(id); setAround(messageId); setDetails(null); };
  const changeFilters = (n) => { if (n.view !== filters.view) window.history.replaceState(window.history.state, '', urlFor(active, around, n.view)); setFilters(n); };
  const phone = layout === 'phone';
  const showList = !phone || !active;
  const showConv = !phone || Boolean(active);
  const detailsOpen = details ?? layout === 'desktop';
  const showDetails = Boolean(active) && detailsOpen;
  const panel = showDetails && <Details id={active} session={session} onClose={() => setDetails(false)} onLeft={() => open(null)} />;
  return (
    <section data-setup-page="" aria-labelledby="msg-title" className={`msg-app msg-${layout}`} data-testid="messages" data-layout={layout}>
      <PageHeader id="msg-title" title={t('messages.messages')} actions={<><button type="button" className="btn btn-primary" onClick={() => navigateTo('/collab/messages/new')} data-testid="msg-new"><Icon name="erp.action.create" size={18} />{' '}{t('messages.new')}</button></>} />
      <div className="msg-panes">
        {showList && <div className="msg-pane msg-pane-list"><ConversationList activeId={active} onOpen={open} filters={filters} setFilters={changeFilters} session={session} /></div>}
        {showConv && (
          <div className="msg-pane msg-pane-conv">
            {active ? <ConversationView id={active} around={around} session={session} onBack={phone ? () => open(null) : undefined} onDetails={() => setDetails(!detailsOpen)} onPopOut={layout === 'desktop' ? () => { chatWindows.open(active); open(null); } : undefined} />
              : <EmptyState title={t('messages.chooseAConversation')} message={t('ui.pickOneFromTheListOr')} action={{ label: t('ui.newConversation'), onClick: () => navigateTo('/collab/messages/new') }} />}
            {layout === 'desktop' && panel}
          </div>
        )}
        {showDetails && layout !== 'desktop' && <div className="msg-pane msg-pane-details is-overlay">{panel}</div>}
      </div>
    </section>
  );
}
