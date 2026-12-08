import { ScanInput } from './ScanParts.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Summary, mineOf } from '../site/records-parts.jsx';
import { fmtQty, is, iv } from './api.js';
import { OfflineNotice, useOnline, useQrScan } from './GateParts.jsx';
import { Related } from './inv-cls.jsx';
import { checkIssue } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Issue Material (part 16.04, FR-01, FR-02), a mobile screen for the storekeeper: pick the work authorisation (the authorised quantities are filled in), who receives the material, and the lines (an item QR can be scanned); then the receiver acknowledges with a code or a signature on the slip.
// P459: the slip is checked before anything is sent (the work authorisation, the store, who receives it, at least one line with a quantity above zero, batch up to 40, a chargeable issue's rate), each
// problem said in a summary that moves to its field, and what was typed stays when the server refuses (no free stock, beyond the authorisation without an exception) or the connection drops. The lines
// say how many are filled; a line beyond its balance says it needs an exception. Changing the work authorisation keeps the receiver. Free stock, the rate, the exception and the approval stay the server's.
const TYPES = ['OWN_CREW', 'SUBCO_FREE', 'SUBCO_CHARGEABLE', 'EQUIPMENT'];
export default function IssueNewPage() {
  const t = useT('inv'); usePageTitle(t('i.newTitle')); const qc = useQueryClient(); const online = useOnline(); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [f, setF] = useState({ waId: '', storeId: '', type: 'OWN_CREW', toKind: 'PERSON', toId: '', toName: '', receiverUser: '', reason: '', lines: [] }); const [q, setQ] = useState(''); const [code, setCode] = useState(''); const [error, setError] = useState(null); const [busy, setBusy] = useState(null); const [found, setFound] = useState(null); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const wq = useQuery({ queryKey: ['inv', 'issue-was'], queryFn: is.was, retry: false }); const sq = useQuery({ queryKey: ['inv', 'stores-pick'], queryFn: iv.stores, retry: false }); const tq = useQuery({ queryKey: ['inv', 'issue-targets', q], queryFn: () => is.targets(q), retry: false });
  const pf = useQuery({ queryKey: ['inv', 'issue-prefill', f.waId], queryFn: () => is.prefill({ waId: f.waId }), enabled: Boolean(f.waId), retry: false });
  // the lines follow the work authorisation chosen (also when its lines come from the cache)
  useEffect(() => { if (pf.data) setF((x) => ({ ...x, lines: pf.data.lines.map((l) => ({ itemId: l.itemId, item: l.item, uom: l.uom, authorised: l.authorisedQty, balance: l.balanceQty, qty: '', batchNo: '', chargeRate: '' })) })); }, [pf.data]);
  const { video, scanning, scan } = useQrScan((c) => setCode(c), () => setError({ form: t('i.noCamera') }));
  if (wq.error?.status === 403 || (session.isSuccess && !perms.includes('inv.issue.create'))) return <NoPermission what={t('i.newTitle')} permission="inv.issue.create" />;
  if (wq.isPending) return <Skeleton label={t('i.newTitle')} rows={4} />; if (wq.isError) return <ErrorState error={wq.error} onRetry={wq.refetch} />;
  const line = (i, k, v) => setF((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
  const lookup = () => { const w = code.trim().toLowerCase(); const i = w ? f.lines.findIndex((l) => l.item.toLowerCase().includes(w)) : -1; if (i < 0) { setFound(null); setError({ form: t('i.notOnWa') }); } else { setError(null); setFound(f.lines[i].item); document.getElementById(`is-qty-${i}-i`)?.focus(); } };
  const kind = f.type.startsWith('SUBCO') ? 'SUBCONTRACTOR' : f.type === 'EQUIPMENT' ? 'EQUIPMENT' : null; const toKind = kind ?? (f.toKind === 'CREW' ? 'CREW' : 'PERSON');
  const body = () => ({ storeId: Number(f.storeId), type: f.type, ...(f.waId ? { waId: Number(f.waId) } : {}), receiverUser: f.receiverUser.trim() || null, reason: f.reason.trim() || null, issuedTo: toKind === 'SUBCONTRACTOR' ? { type: 'SUBCONTRACTOR', id: Number(f.toId) } : toKind === 'CREW' ? { type: 'CREW', id: Number(f.toId) } : { type: toKind, name: f.toName.trim() },
    lines: f.lines.filter((l) => Number(l.qty) > 0).map((l) => ({ itemId: l.itemId, qty: Number(l.qty), uom: l.uom, batchNo: l.batchNo.trim() || null, ...(l.chargeRate !== '' ? { chargeRate: Number(l.chargeRate) } : {}) })) });
  const save = async (send) => {
    if (busy) return;
    const problems = checkIssue({ ...f, toKind }); if (Object.keys(problems).length) { setError(mineOf(t, problems)); return; }
    setError(null); setBusy(send ? 'send' : 'save');
    try { let d = await is.create(body()); if (send) d = await is.act(d.id, 'submit'); qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/inv/issues?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(null); }
  };
  const fieldOf = { waId: ['is-wa-i', t('i.wa')], storeId: ['is-store-i', t('g.store')], type: ['is-type-i', t('i.type')], toKind: ['is-tokind-i', t('i.toKind')], toId: ['is-to-i', toKind === 'SUBCONTRACTOR' ? t('i.subcontractor') : t('i.crew')], toName: ['is-name-i', toKind === 'EQUIPMENT' ? t('i.equipment') : t('i.person')], issuedTo: ['is-name-i', t('i.toKind')], receiverUser: ['is-receiver-i', t('i.receiverUser')], lines: ['is-qty-0-i', t('i.lines')], wbsId: ['is-wa-i', t('i.wa')], projectId: ['is-wa-i', t('i.wa')],
    ...Object.fromEntries(f.lines.flatMap((l, i) => [['qty', 'i.qty'], ['batchNo', 'r.batchNo'], ['chargeRate', 'i.chargeRate']].map(([k, key]) => [`lines.${i}.${k}`, [`is-${k === 'qty' ? 'qty' : k === 'batchNo' ? 'batch' : 'rate'}-${i}-i`, `${l.item} · ${t(key)}`]]))) };
  const filled = f.lines.filter((l) => Number(l.qty) > 0).length;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="in-h" data-testid="issue-new"><PageHeader id="in-h" title={t('i.newTitle')} subtitle={t('i.newHelp')} />
      <Related t={t} links={[{ to: '/inv/issues', text: t('i.issuesTitle'), testid: 'is-list' }, { to: '/inv/balances', text: t('balancesTitle'), testid: 'is-balances', show: perms.includes('inv.stock.view') }]} />
      <OfflineNotice t={t} on={online} />
      <ScanInput t={t} testId="is-scan" onResult={(r) => { const i = f.lines.findIndex((l) => l.itemId === r.itemId || String(l.item).startsWith(`${r.code} `)); if (i >= 0) setTimeout(() => document.getElementById(`is-qty-${i}-i`)?.focus(), 0); }} />
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="in-h" testid="is-error" />
        <div className="form-grid">
          <Field label={t('i.wa')} name="waId" error={error}><select id="is-wa-i" required value={f.waId} onChange={(ev) => setF((x) => ({ ...x, waId: ev.target.value, lines: [] }))} data-testid="is-wa"><option value="">{t('choose')}</option>{wq.data.map((w) => <option key={w.id} value={w.id}>{w.waNo} · {w.activity ?? ''} · {w.date}</option>)}</select></Field>
          <Field label={t('g.store')} name="storeId" error={error}><select id="is-store-i" required value={f.storeId} onChange={(ev) => set('storeId', ev.target.value)} data-testid="is-store"><option value="">{t('choose')}</option>{(sq.data ?? []).filter((s) => s.status === 'ACTIVE').map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
          <Field label={t('i.type')} name="type" error={error}><select id="is-type-i" value={f.type} onChange={(ev) => setF((x) => ({ ...x, type: ev.target.value, toKind: ev.target.value.startsWith('SUBCO') ? 'SUBCONTRACTOR' : ev.target.value === 'EQUIPMENT' ? 'EQUIPMENT' : 'PERSON', toId: '', toName: '' }))} data-testid="is-type">{TYPES.map((x) => <option key={x} value={x}>{t(`i.it.${x}`)}</option>)}</select></Field>
          {!kind && <Field label={t('i.toKind')} name="toKind" error={error}><select id="is-tokind-i" value={f.toKind} onChange={(ev) => setF((x) => ({ ...x, toKind: ev.target.value, toId: '', toName: '' }))} data-testid="is-tokind"><option value="PERSON">{t('i.person')}</option><option value="CREW">{t('i.crew')}</option></select></Field>}
          {toKind === 'SUBCONTRACTOR' ? <><Field label={t('i.search')} name="q" error={null}><input value={q} onChange={(ev) => setQ(ev.target.value)} maxLength={60} data-testid="is-q" /></Field><Field label={t('i.subcontractor')} name="toId" error={error}><select id="is-to-i" required value={f.toId} onChange={(ev) => set('toId', ev.target.value)} data-testid="is-sub"><option value="">{t('choose')}</option>{(tq.data?.subcontractors ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field></>
            : toKind === 'CREW' ? <Field label={t('i.crew')} name="toId" error={error}><select id="is-to-i" required value={f.toId} onChange={(ev) => set('toId', ev.target.value)} data-testid="is-crew"><option value="">{t('choose')}</option>{(tq.data?.crews ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            : <Field label={toKind === 'EQUIPMENT' ? t('i.equipment') : t('i.person')} name="toName" error={error}><input id="is-name-i" required value={f.toName} onChange={(ev) => set('toName', ev.target.value)} maxLength={120} data-testid="is-name" /></Field>}
          <Field label={t('i.receiverUser')} name="receiverUser" error={error} hint={t('i.receiverHint')}><input id="is-receiver-i" value={f.receiverUser} onChange={(ev) => set('receiverUser', ev.target.value)} maxLength={60} autoComplete="off" data-testid="is-receiver" /></Field></div>
        {f.waId && pf.isPending ? <Skeleton label={t('i.lines')} rows={2} /> : f.waId && pf.isError ? <ErrorState error={pf.error} onRetry={pf.refetch} /> : f.waId && f.lines.length === 0 ? <p className="muted" role="status" data-testid="is-no-lines">{t('i.noLines')}</p> : f.lines.length > 0 && (<>
          <h2 id="is-lines-h">{t('i.lines')} <span className="muted" data-testid="is-filled">{t('i.filledOf', { n: filled, of: f.lines.length })}</span></h2>
          <div className="pr-actions pr-big"><input aria-label={t('i.scanItem')} value={code} onChange={(ev) => setCode(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); lookup(); } }} placeholder={t('i.scanItem')} className="pr-grow" data-testid="is-scan-code" /><button type="button" className="btn" onClick={scan} disabled={scanning} data-testid="is-scan">{t('g.scan')}</button><button type="button" className="btn" onClick={lookup} data-testid="is-find">{t('i.find')}</button></div>
          {found && <p className="muted" role="status" data-testid="is-found">{t('i.foundItem', { item: found })}</p>}
          {scanning && <video ref={video} className="att-video" playsInline muted aria-label={t('g.cameraLabel')} />}{!scanning && <video ref={video} hidden />}
          {f.lines.map((l, i) => (<section key={l.itemId} className="mdm-panel" aria-labelledby={`is-line-${i}-h`} data-testid={`is-line-${i}`}><h3 id={`is-line-${i}-h`}>{l.item}</h3><p className="muted">{t('i.authorised')}: {fmtQty(l.authorised)} {l.uom} · {t('i.balance')}: {fmtQty(l.balance)} {l.uom}</p>
            <div className="form-grid"><Field label={`${t('i.qty')} (${l.uom})`} name={`lines.${i}.qty`} error={error}><input id={`is-qty-${i}-i`} type="number" inputMode="decimal" min="0" step="0.001" value={l.qty} onChange={(ev) => line(i, 'qty', ev.target.value)} style={{ fontSize: 18 }} data-testid={`is-qty-${i}`} /></Field>
              <Field label={t('r.batchNo')} name={`lines.${i}.batchNo`} error={error}><input id={`is-batch-${i}-i`} value={l.batchNo} onChange={(ev) => line(i, 'batchNo', ev.target.value)} maxLength={40} data-testid={`is-batch-${i}`} /></Field>
              {f.type === 'SUBCO_CHARGEABLE' && <Field label={t('i.chargeRateRs')} name={`lines.${i}.chargeRate`} error={error}><input id={`is-rate-${i}-i`} type="number" inputMode="decimal" min="0" step="0.01" value={l.chargeRate} onChange={(ev) => line(i, 'chargeRate', ev.target.value)} data-testid={`is-rate-${i}`} /></Field>}</div>
            {Number(l.qty) > l.balance && <p className="mdm-banner" role="status" data-testid={`is-over-${i}`}>{t('i.overBy', { n: fmtQty(Number(l.qty) - l.balance), uom: l.uom })} {t('i.overNote')}</p>}</section>))}</>)}
        <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="is-save">{busy === 'save' ? t('cls.working') : t('saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy) || !online} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="is-send">{busy === 'send' ? t('cls.working') : t('i.makeReady')}</button></div></form></section>
  );
}
