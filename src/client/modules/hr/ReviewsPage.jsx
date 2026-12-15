import Truncate from '../../platform/design/Truncate.jsx';
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { perf } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './hr-pages.css';

// Appraisal Reviews (HR, part 07.11): the List Report of reviews for the person (their own), the manager (their team) and HR (everybody): stage, status, KPI score. HR opens a cycle's reviews with "Make the reviews" once the cycle is open.
// P244: the list's search, sort, page, size and filters are in the address (a reload, a shared link or Back from a review opens the same rows); making the reviews of a cycle asks first, says it is
// working and cannot be pressed twice; the links under the list only to pages the person may open.
export default function ReviewsPage() {
  const t = useT('prf');
  usePageTitle(t('rvl.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const cycles = useQuery({ queryKey: ['perf', 'cycles'], queryFn: perf.cycles, retry: false });
  const [note, setNote] = useState(null); const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const open = (cycles.data ?? []).filter((c) => c.status === 'OPEN');
  const launch = async (c) => {
    if (busyRef.current || !window.confirm(t('rvl.launchAsk', { name: c.name }))) return;
    busyRef.current = true; setBusy(c.id); setError(null); setNote(null);
    try { const r = await perf.launch(c.id); setNote(t('rvl.made', { n: r.made, name: c.name })); qc.invalidateQueries({ queryKey: ['ui', 'list'] }); qc.invalidateQueries({ queryKey: ['perf'] }); } catch (e) { setError(errorInfo(e)); } finally { busyRef.current = false; setBusy(null); }
  };
  return (
    <section aria-labelledby="rl-title" data-testid="reviews" className="hr-cls hr-workspace">
      <PageHeader id="rl-title" srOnly title={t('rvl.title')} />
      {error?.form && <p className="field-error" role="alert" data-testid="rl-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="rl-note">{note}</p>}
      {perms.includes('hr.review.create') && open.length > 0 && <div className="actions-row no-print">{open.map((c) => <button key={c.id} type="button" className="btn btn-primary" disabled={busy != null} aria-busy={busy === c.id} onClick={() => launch(c)} data-testid="rl-launch"><Truncate text={busy === c.id ? t('rvl.launching') : t('rvl.launch', { name: c.name })} /></button>)}</div>}
      <ListReport listCode="hr.reviews" endpoint="/hr/reviews" title={t('rvl.title')} session={session.data} address
        rowHref={(r) => `/performance/review?id=${r.id}`} onOpen={(r) => navigateTo(`/performance/review?id=${r.id}`)} cardFields={['employee', 'cycle', 'stage', 'status']} statusKey="status"
        empty={{ title: t('rvl.emptyTitle'), text: t('rvl.emptyText') }} />
      <p className="small hr-links" data-testid="rl-links">
        {perms.includes('hr.perf.team') && <Link to="/performance/team"><Truncate text={t('team.title')} /></Link>}
        {perms.includes('hr.perf.team') && perms.includes('hr.perf.configure') && ' · '}
        {perms.includes('hr.perf.configure') && <Link to="/performance/kpis"><Truncate text={t('kpi.title')} /></Link>}
      </p>
    </section>
  );
}
