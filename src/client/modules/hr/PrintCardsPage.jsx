import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { api } from '../../platform/api/index.js';
import { Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { lab } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Print Labour ID Cards (HR, part 07.08, FR-05): choose the workers (by contractor, or those named in the address), see them, and print a sheet of cards, each with the photo, name, code, trade, contractor and a QR code that
// holds the token of the card. The QR is read at the site kiosk, the gate and the PPE store. A lost card is reissued: the old token stops working. Cards are issued to approved, working workers only.
// P227: the contractor chosen is in the address (`contractor=`) beside the workers named (`ids=`), so a reload or a shared link opens the same choice; the count of workers is the server's own and the
// time it was read is shown; reissuing asks first (the old cards stop working); making the cards shows it is working and cannot be pressed twice; 44 px targets; the texts in en, hi and te.
export default function PrintCardsPage() {
  const t = useT('hr');
  usePageTitle(t('printCards.printLabourIdCards'));
  const preset = (new URLSearchParams(window.location.search).get('ids') ?? '').split(',').map(Number).filter(Boolean);
  const [contractorId, setContractorId0] = useState(() => { const k = new URLSearchParams(window.location.search).get('contractor'); return /^\d+$/.test(k ?? '') ? Number(k) : ''; });
  const setContractorId = (k) => { setContractorId0(k ?? ''); writeParam('contractor', k ? String(k) : ''); };
  const [picked, setPicked] = useState(preset);
  useEffect(() => { writeParam('ids', picked.join(',')); }, [picked]);
  const [reissue, setReissue] = useState(false);
  const [cards, setCards] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const list = useQuery({ queryKey: ['lab', 'cardlist', contractorId], queryFn: async () => (await api.get(`/hr/workers?pageSize=100&filter[status]=APPROVED&filter[workerStatus]=ACTIVE${contractorId ? `&filter[contractorId]=${contractorId}` : ''}`)).data, retry: false });
  if (list.error?.status === 403) return <NoPermission what={t('printCards.workers')} permission="hr.worker.view" />;
  const rows = list.data ?? [];
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const make = async () => {
    if (busy || !picked.length) return;
    if (reissue && !window.confirm(t('printCards.reissueConfirm', { n: picked.length }))) return;
    setBusy(true); setError(null);
    try { setCards((await lab.workers.cards(picked, reissue)).cards); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="pc-title" data-testid="cards" className="hr-cls hr-workspace">
      <PageHeader id="pc-title" className="no-print" title={t('printCards.printLabourIdCards')} />
      <div className="no-print">
        <LookupField id="pc-contractor" label={t('printCards.contractor')} lookup="mdm/labour-contractors" value={contractorId} onChange={setContractorId} />
        {list.data && <p className="muted small hr-asof" data-testid="pc-asof">{t('printCards.countRead', { n: rows.length, picked: picked.length, ...readAt(list.dataUpdatedAt) })}</p>}
        {error?.form && <p className="field-error" role="alert" data-testid="pc-error">{error.form}</p>}
        {list.isPending ? <Skeleton label={t('printCards.loadingTheWorkers')} rows={3} /> : list.isError ? <ErrorState error={list.error} onRetry={list.refetch} /> : rows.length === 0 ? <div data-testid="pc-empty"><EmptyState compact title={t('printCards.noApprovedWorkerTo')} /></div> : (
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('printCards.workers')}>
            <table className="grid" data-testid="pc-table"><thead><tr><th><span className="sr-only">{t('printCards.pick')}</span></th><th>{t('printCards.worker')}</th><th>{t('printCards.name')}</th><th>{t('printCards.trade')}</th><th>{t('printCards.contractor')}</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.id} data-testid="pc-row"><td data-label={t('printCards.pick')}><input type="checkbox" checked={picked.includes(r.id)} onChange={() => toggle(r.id)} aria-label={t('printCards.pickRow', { code: r.workerCode, name: r.name })} data-testid="pc-pick" /></td><td data-label={t('printCards.worker')}>{r.workerCode}</td><td data-label={t('printCards.name')}><Truncate text={r.name} /></td><td data-label={t('printCards.trade')}>{r.trade}</td><td data-label={t('printCards.contractor')}><Truncate text={r.contractor} /></td></tr>)}</tbody></table>
          </div>
        )}
        <label className="check"><input type="checkbox" checked={reissue} onChange={(e) => setReissue(e.target.checked)} data-testid="pc-reissue" />{' '}{t('printCards.reissueALostCard')}</label>
        <ActionBar><button type="button" className="btn btn-primary" disabled={busy || !picked.length} aria-busy={busy} onClick={make} data-testid="pc-make"><Truncate text={busy ? t('printCards.makingTheCards') : t(picked.length === 1 ? 'printCards.makeOne' : 'printCards.makeN', { n: picked.length || '' })} /></button>{cards && <button type="button" className="btn" onClick={() => window.print()} data-testid="pc-print"><Truncate text={t('printCards.print')} /></button>}</ActionBar>
      </div>
      {cards && (
        <div className="lab-cards" data-testid="pc-sheet">
          {cards.map((c) => (
            <article key={c.workerId} className="lab-card" data-testid="pc-card" aria-label={t('printCards.cardOf', { name: c.name })}>
              <div className="lab-card-id"><strong><Truncate text={c.name} /></strong><span>{c.workerCode}</span><span>{c.trade.replace(/_/g, ' ').toLowerCase()} · {c.skill}</span><span><Truncate text={c.contractor} /></span><span className="muted small">{c.cleared ? t('printCards.clearedForWork') : t('printCards.clearancePending')}{' '}{t('printCards.card', { cardVersion: c.cardVersion ?? '' })}</span></div>
              <div className="lab-card-qr" dangerouslySetInnerHTML={{ __html: c.qrSvg }} />
            </article>))}
        </div>
      )}
      <p className="small no-print hr-links"><Link to="/labour/workers"><Truncate text={t('printCards.workersRegister')} /></Link></p>
    </section>
  );
}
