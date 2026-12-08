import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtTime, gt } from './api.js';
import { OfflineNotice, useOnline, useQrScan } from './GateParts.jsx';
import { Act, Related, Said, useInvAct } from './inv-cls.jsx';
import { checkVerify } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Gate Exit verification (part 16.02, FR-05, BR-01), a mobile screen for the guard: scan (or type) the QR code of a gate pass; only an approved pass that has not been used opens the gate. Delivery vehicles that are handed over to stores leave from the same screen.
// P452: the code (6 to 60 characters) and the vehicle number are checked before anything is sent, each problem said in a summary linked to its field; what the server refuses (used, not approved, another
// vehicle, expired) is said with the code kept so the guard can read it again; the verdict is said large and stays until the next code. A pass is verified once and a vehicle let out once: each press
// goes once with a working label. The vehicles ready to leave say when they were read. Who may verify, and the verdict, stay the server's (inv.pass.verify).
export default function GateExitPage() {
  const t = useT('inv'); usePageTitle(t('g.exitTitle')); const online = useOnline(); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [code, setCode] = useState(''); const [vehicle, setVehicle] = useState(''); const [result, setResult] = useState(null); const act = useInvAct();
  const { video, scanning, scan } = useQrScan((c) => { setCode(c); act.setError(null); }, () => act.setError({ form: t('g.noCamera') }));
  const wq = useQuery({ queryKey: ['inv', 'ready-to-leave'], queryFn: gt.waiting, retry: false });
  if (wq.error?.status === 403 || (session.isSuccess && !perms.includes('inv.pass.verify'))) return <NoPermission what={t('g.exitTitle')} permission="inv.pass.verify" />;
  const verify = () => {
    const found = checkVerify({ code, vehicleNo: vehicle }); if (Object.keys(found).length) { setResult(null); act.setError(mineOf(t, found)); return; }
    if (!online) { act.setError({ form: t('g.offline') }); return; }
    setResult(null);
    act.run('verify', async () => { const r = await gt.verify({ code: code.trim(), ...(vehicle.trim() ? { vehicleNo: vehicle.trim() } : {}) }); setResult(r); setCode(''); setVehicle(''); return r; }, null);
  };
  const leave = (r) => act.run(`leave-${r.id}`, () => gt.inAct(r.id, 'exit'), t('g.leftNamed', { vehicle: r.vehicle }));
  const fieldOf = { code: ['gx-code-i', t('g.passCode')], vehicleNo: ['gx-vehicle-i', t('g.vehicleNo')] };
  const rows = wq.data ?? [];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="gx-h" data-testid="gate-exit"><PageHeader id="gx-h" title={t('g.exitTitle')} subtitle={t('g.exitHelp')} />
      <Related t={t} links={[{ to: '/inv/gate-register', text: t('g.registerTitle'), testid: 'gx-register' }, { to: '/inv/gate-passes', text: t('g.returnables'), testid: 'gx-passes', show: perms.includes('inv.pass.view') }]} />
      <OfflineNotice t={t} on={online} />
      <form className="mdm-panel pr-form" aria-labelledby="gx-form-h" onSubmit={(ev) => { ev.preventDefault(); verify(); }} noValidate>
        <h2 id="gx-form-h" className="sr-only">{t('g.verify')}</h2>
        <Said t={t} act={act} fieldOf={fieldOf} fallback="gx-h" testid="gx" />
        <div className="form-grid">
          <Field label={t('g.passCode')} name="code" error={act.error} hint={t('g.passCodeHint')}><input id="gx-code-i" required value={code} onChange={(ev) => setCode(ev.target.value.trim())} autoCapitalize="characters" autoComplete="off" maxLength={60} placeholder={t('gateExit.gp')} style={{ fontSize: 18 }} data-testid="gx-code" /></Field>
          <Field label={t('g.vehicleNo')} name="vehicleNo" error={act.error}><input id="gx-vehicle-i" value={vehicle} onChange={(ev) => setVehicle(ev.target.value.toUpperCase())} maxLength={20} autoComplete="off" data-testid="gx-vehicle" /></Field></div>
        {scanning && <video ref={video} className="att-video" playsInline muted aria-label={t('g.cameraLabel')} />}{!scanning && <video ref={video} hidden />}
        <div className="pr-actions pr-big"><button type="button" className="btn" onClick={scan} disabled={scanning} data-testid="gx-scan">{t('g.scan')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy) || !online} aria-busy={act.busy === 'verify'} data-testid="gx-verify">{act.busy === 'verify' ? t('cls.working') : t('g.verify')}</button></div>
        {result && <div className="mdm-banner iv-result" role="status" data-testid="gx-ok"><strong>✅ {t('g.openGate')}</strong><br />{result.docNo} · {result.typeLabel} · {result.destination}{result.expectedReturn ? ` · ${t('g.backBy')} ${result.expectedReturn}` : ''}<ul>{result.items.map((l, i) => <li key={i}>{l.description}: {l.qty} {l.uom}</li>)}</ul></div>}</form>
      <h2 id="gx-ready-h">{t('g.readyToLeave')} {wq.isSuccess && <span className="muted">({rows.length})</span>}</h2>
      <AsOf query={wq} t={t} testid="gx-asof" />
      {wq.isPending ? <Skeleton label={t('g.readyToLeave')} rows={2} /> : wq.isError ? <ErrorState error={wq.error} onRetry={wq.refetch} /> : rows.length === 0 ? <p className="muted" data-testid="gx-none">{t('g.noneReady')}</p>
        : <ul className="iv-rows" aria-labelledby="gx-ready-h" data-testid="gx-ready">{rows.map((r) => <li key={r.id} className="mdm-panel"><span><strong>{r.vehicle}</strong> · {r.docNo} · {r.vendor ?? '—'} · {t('g.timeIn')} {fmtTime(r.timeIn)}</span><Act t={t} act={act} k={`leave-${r.id}`} primary label={t('g.recordExit')} onClick={() => leave(r)} testid={`gx-leave-${r.id}`} /></li>)}</ul>}
    </section>
  );
}
