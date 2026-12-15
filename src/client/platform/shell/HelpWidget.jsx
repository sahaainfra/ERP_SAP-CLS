import Icon from '../design/Icon.jsx';
import { Suspense, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../api/index.js';
import { useT } from '../i18n/index.js';
import { lazyPage } from './lazyPage.js';
import { navigateTo } from '../../modules/core/pages/ui.jsx';

const HelpPanel = lazyPage(() => import('./HelpPanel.jsx'));

// Part 29.08 FR-03 FR-04: the help of every page. A "Help" button opens the articles linked to the page, the tour for the person's roles,
// the current announcements and the latest release, and "Raise a ticket", which carries the page and the last failed call to the form.
// It shows only where the help desk is on for the company and the person may raise tickets (the context call answers enabled: false otherwise).
export default function HelpWidget({ path, inHeader = false, fallback = null }) {
  const t = useT('hd');
  const route = path.split('?')[0];
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(-1);
  const q = useQuery({ queryKey: ['hd', 'context', route], queryFn: async () => (await api.get(`/admin/help/context?route=${encodeURIComponent(route)}`)).data, retry: false, staleTime: 60_000 });
  const seen = useMutation({ mutationFn: (id) => api.post(`/admin/help/tours/${id}/seen`, {}, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } }) });
  if (!q.data?.enabled || route.startsWith('/help')) return fallback;
  const d = q.data;
  const tour = d.tour;
  const raise = () => { setOpen(false); navigateTo(`/help?tab=raise&from=${encodeURIComponent(path)}&title=${encodeURIComponent(document.title)}`); };
  return <>
    {d.announcements.length > 0 && !open && <div className="hd-announce" role="status" data-testid="hd-announcement"><strong>{d.announcements[0].title}</strong> {d.announcements[0].body}</div>}
    <button type="button" className={inHeader ? 'sh-icon' : 'hd-fab btn btn-primary'} aria-label={t('help')} title={t('help')} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)} data-testid="hd-fab">{inHeader ? <Icon name="erp.action.why" size={20} /> : t('help')}</button>
    {open && <Suspense fallback={null}>
      <HelpPanel route={route} data={d} onClose={() => setOpen(false)} onTour={() => { setStep(0); setOpen(false); }} raise={raise} />
    </Suspense>}
    {tour && step >= 0 && step < tour.steps.length && <div className="hd-tour" role="dialog" aria-label={tour.title} data-testid="hd-tour-step">
      <p className="small muted">{t('stepOf', { n: step + 1, of: tour.steps.length })}</p>
      <strong>{tour.steps[step].title}</strong><p>{tour.steps[step].body}</p>
      <div className="actions-row">
        <button type="button" className="btn" onClick={() => { setStep(-1); seen.mutate(tour.id); }}>{t('skip')}</button>
        <button type="button" className="btn btn-primary" onClick={() => { if (step + 1 >= tour.steps.length) { setStep(-1); seen.mutate(tour.id); } else setStep(step + 1); }}>{step + 1 >= tour.steps.length ? t('done') : t('next')}</button>
      </div>
    </div>}
  </>;
}
