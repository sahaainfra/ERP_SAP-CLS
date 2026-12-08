import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Summary, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, fmtQty, tr } from './api.js';
import { OfflineNotice, PhotoButton, filePhoto, useOnline } from './GateParts.jsx';
import { Related } from './inv-cls.jsx';
import { checkReceive } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Receive Transfer (part 16.05, FR-03), a mobile screen for the storekeeper of the destination: what came and in what state, photos of any damage, and whether this is everything (the rest is then recorded as short).
// P465: the receipt is checked before it is sent (received and damaged of zero or more, together no more than is on the road; something received, or the receipt marked final), each problem linked to its
// line, and what was typed stays when the server refuses or the connection drops (said first when the device is offline). Each line says what would be recorded short on a final receipt. A receipt
// recorded whose damage photo did not go is not recorded twice: the page says so and trying again sends only the photo. The postings, the discrepancies and the value stay the server's.
const num = (x) => (x == null || String(x).trim() === '' ? 0 : Number(x));
function Receive({ t, id }) {
  const online = useOnline(); const qc = useQueryClient(); const q = useQuery({ queryKey: ['inv', 'transfer', id], queryFn: () => tr.transfer(id), retry: false });
  const [v, setV] = useState({}); const [final, setFinal] = useState(false); const [photo, setPhoto] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false); const [made, setMade] = useState(null); usePageTitle(t('tr.receiveTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('tr.receiveTitle')} permission="inv.transfer.receive" />; if (q.isPending) return <Skeleton label={t('tr.receiveTitle')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const rows = made ? [] : x.lines.filter((l) => l.inTransitQty > 0);
  const put = (lid, k, val) => setV((o) => ({ ...o, [lid]: { ...o[lid], [k]: val } }));
  const send = async () => {
    if (busy) return;
    if (!made) { const found = checkReceive(rows, v, final); if (Object.keys(found).length) { setError(mineOf(t, found)); return; } }
    if (!online) { setError({ form: t('tr.offlineKept') }); return; }
    setError(null); setBusy(true); let d = made;
    try {
      if (!d) { d = await tr.act(x.id, 'receive', { final, lines: rows.map((l) => ({ lineId: l.id, receivedQty: num(v[l.id]?.rec), damagedQty: num(v[l.id]?.dam), note: v[l.id]?.note?.trim() || undefined })).filter((l) => l.receivedQty > 0 || l.damagedQty > 0 || final) }); setMade(d); }
      if (photo) { const up = await filePhoto(photo, 'inv_transfer', x.id); d = await tr.act(x.id, 'photos', { fileId: up.id, kind: 'DAMAGE' }); setPhoto(null); }
      qc.setQueryData(['inv', 'transfer', d.id], d); qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/inv/transfers?id=${d.id}`);
    } catch (e) { const info = errorInfo(e); setError(d ? { ...info, form: t('tr.receivedNotDone', { no: x.docNo, why: info.form ?? '' }) } : info); } finally { setBusy(false); }
  };
  const fieldOf = { lines: [rows[0] ? `rc-rec-${rows[0].lineNo}-i` : 'rc-h', t('r.lines')], ...Object.fromEntries(rows.flatMap((l) => [[`l.${l.id}.rec`, [`rc-rec-${l.lineNo}-i`, `${l.item} · ${t('tr.receivedQty')}`]], [`l.${l.id}.dam`, [`rc-dam-${l.lineNo}-i`, `${l.item} · ${t('tr.damagedQty')}`]], [`l.${l.id}.note`, [`rc-note-${l.lineNo}-i`, `${l.item} · ${t('tr.note')}`]]])) };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rc-h" data-testid="transfer-receive-form"><PageHeader id="rc-h" title={x.docNo} subtitle={<>{x.from} → {x.to} · {t('tr.dispatched')} {x.dispatchDate ? fmtDate(x.dispatchDate) : ''} · {x.vehicleNo ?? ''}</>} />
      <Related t={t} links={[{ to: '/inv/transfer-receive', text: t('tr.receiveTitle'), testid: 'rc-back' }, { to: `/inv/transfers?id=${x.id}`, text: x.docNo, testid: 'rc-transfer' }]} />
      <OfflineNotice t={t} on={online} /><AsOf query={q} t={t} testid="rc-asof" />
      {made && <p className="mdm-banner" role="status" data-testid="rc-made">{t('tr.receivedAs', { no: x.docNo })}</p>}
      {rows.length === 0 && !made ? <p className="muted" data-testid="rc-none">{t('tr.nothingToReceive')}</p> : (
        <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); send(); }} noValidate>
          <Summary t={t} error={error} fieldOf={fieldOf} fallback="rc-h" testid="rc-error" />
          {rows.map((l) => { const got = num(v[l.id]?.rec) + num(v[l.id]?.dam); const short = Math.max(0, Number(l.inTransitQty) - got); return (
            <fieldset key={l.id} className="mdm-panel iv-fieldset" data-testid={`rc-line-${l.lineNo}`}><legend><strong>{l.item}</strong></legend><p className="muted">{t('tr.onTheRoad')}: {fmtQty(l.inTransitQty)} {l.uom}{final && short > 0 ? ` · ${t('tr.shortIfFinal', { q: fmtQty(short), uom: l.uom })}` : ''}</p>
              <div className="form-grid"><Field label={`${t('tr.receivedQty')} (${l.uom})`} name={`l.${l.id}.rec`} error={error}><input id={`rc-rec-${l.lineNo}-i`} type="number" inputMode="decimal" min="0" step="0.001" max={l.inTransitQty} value={v[l.id]?.rec ?? ''} onChange={(ev) => put(l.id, 'rec', ev.target.value)} className="iv-result" data-testid={`rc-rec-${l.lineNo}`} /></Field>
                <Field label={`${t('tr.damagedQty')} (${l.uom})`} name={`l.${l.id}.dam`} error={error}><input id={`rc-dam-${l.lineNo}-i`} type="number" inputMode="decimal" min="0" step="0.001" max={l.inTransitQty} value={v[l.id]?.dam ?? ''} onChange={(ev) => put(l.id, 'dam', ev.target.value)} className="iv-result" data-testid={`rc-dam-${l.lineNo}`} /></Field>
                <Field label={t('tr.note')} name={`l.${l.id}.note`} error={error}><input id={`rc-note-${l.lineNo}-i`} value={v[l.id]?.note ?? ''} maxLength={300} onChange={(ev) => put(l.id, 'note', ev.target.value)} data-testid={`rc-note-${l.lineNo}`} /></Field></div></fieldset>); })}
          {!made && <label className="check"><input type="checkbox" checked={final} onChange={(ev) => setFinal(ev.target.checked)} data-testid="rc-final" /> {t('tr.finalReceipt')}</label>}
          <div className="pr-actions pr-big"><PhotoButton label={t('tr.photoDamage')} done={Boolean(photo)} onPick={setPhoto} testId="rc-photo" /></div>
          <div className="pr-actions pr-big"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="rc-send">{busy ? t('cls.working') : made ? t('g.tryAgain') : t('tr.recordReceipt')}</button>{made && <Link to={`/inv/transfers?id=${x.id}`} className="btn" data-testid="rc-open">{t('tr.openTransfer')}</Link>}</div></form>)}</section>
  );
}

export default function TransferReceivePage() {
  const t = useT('inv'); usePageTitle(t('tr.receiveTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  const lq = useQuery({ queryKey: ['inv', 'transfers-incoming'], queryFn: tr.incoming, retry: false, enabled: !id });
  if (session.isSuccess && !perms.includes('inv.transfer.receive')) return <NoPermission what={t('tr.receiveTitle')} permission="inv.transfer.receive" />;
  if (id) return <Receive key={id} t={t} id={id} />;
  const mine = (lq.data ?? []).filter((x) => x.can.receive);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rcs-h" data-testid="transfer-receive"><PageHeader id="rcs-h" title={t('tr.receiveTitle')} subtitle={t('tr.receiveHelp')} />
      <Related t={t} links={[{ to: '/inv/transfers', text: t('tr.title'), testid: 'rcs-list' }]} />
      <AsOf query={lq} t={t} testid="rcs-asof" />
      {lq.isPending ? <Skeleton label={t('tr.receiveTitle')} rows={2} /> : lq.isError ? <ErrorState error={lq.error} onRetry={lq.refetch} /> : mine.length === 0 ? <div className="mdm-panel" data-testid="rc-empty"><h2>{t('tr.nothingIncoming')}</h2></div>
        : <ul className="iv-rows" aria-label={t('tr.incoming', { n: mine.length })} data-testid="rc-list">{mine.map((x) => <li key={x.id} className="mdm-panel"><span><strong>{x.docNo}</strong> · {x.from} → {x.to}{x.vehicleNo ? ` · ${x.vehicleNo}` : ''}</span><button type="button" className="btn btn-primary" aria-label={`${t('tr.receive')} ${x.docNo}`} onClick={() => navigateTo(`/inv/transfer-receive?id=${x.id}`)} data-testid={`rc-open-${x.id}`}>{t('tr.receive')}</button></li>)}</ul>}</section>
  );
}
