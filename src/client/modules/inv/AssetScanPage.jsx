import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { at, ro } from './api.js';
import { ScanInput } from './ScanParts.jsx';
import { Related, Said, Why, useAddress, useInvAct } from './inv-cls.jsx';
import { checkAssetAction } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Issue or return by QR with the receiver's code (part 16.09, FR-02, mobile): the keeper scans the tag, chooses the person and issues; the person gets a code on their own phone and confirms it here or reads it out. Employees see their tools and confirm what is waiting.
// P480: the scanned tag is kept in the address (a reload or Back shows the same tool), named with the time it was read. The person, the six-digit code and the name of who signed are checked before they
// are sent, said in one summary linked to the field, and kept when the server refuses or the connection drops; each action goes once however often it is pressed. Cancelling a hand-over asks the reason on
// the page instead of sending a fixed one. Targets are large enough to press with a glove.
const CONDS = ['GOOD', 'FAIR', 'REPAIRABLE', 'DAMAGED', 'SCRAP'];
function Mine({ t }) {
  const q = useQuery({ queryKey: ['inv', 'asset-mine'], queryFn: at.mine, retry: false }); const act = useInvAct(); const [codes, setCodes] = useState({});
  if (q.isPending) return <Skeleton label={t('at.mine')} rows={2} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const confirm = (a) => {
    const found = checkAssetAction('ack', { otp: codes[a.id] }); if (found.otp) { act.setError(mineOf(t, { [`otp.${a.id}`]: found.otp })); return; }
    act.run(`ack-${a.id}`, () => at.act(a.id, 'acknowledge', { method: 'OTP', otp: String(codes[a.id]).trim() }), t('at.acknowledged'));
  };
  const fieldOf = Object.fromEntries(q.data.map((a) => [`otp.${a.id}`, [`mine-code-${a.tag}-i`, `${t('at.code')} · ${a.tag}`]]));
  return (
    <section className="mdm-panel pr-form" aria-labelledby="mine-h" data-testid="asset-mine"><h2 id="mine-h">{t('at.mine')}</h2>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="mine-h" testid="mine" />
      {q.data.length === 0 ? <p className="muted" data-testid="mine-empty">{t('at.mineEmpty')}</p> : <ul className="iv-rows">{q.data.map((a) => <li key={a.id} className="mdm-panel" data-testid={`mine-${a.tag}`}><span><strong>{a.tag}</strong> · {a.item}<span className="muted"> · {a.pendingLogId ? t('at.waitingForYou') : t('at.withYou')}</span></span>
        {a.pendingLogId && <form className="pr-actions pr-big" noValidate onSubmit={(ev) => { ev.preventDefault(); confirm(a); }}><input id={`mine-code-${a.tag}-i`} inputMode="numeric" maxLength={6} autoComplete="one-time-code" aria-label={`${t('at.code')} · ${a.tag}`} placeholder={t('at.code')} value={codes[a.id] ?? ''} onChange={(ev) => setCodes({ ...codes, [a.id]: ev.target.value })} aria-invalid={Boolean(act.error?.fields?.[`otp.${a.id}`])} className="iv-result pr-cell" data-testid={`mine-code-${a.tag}`} /><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === `ack-${a.id}`} data-testid={`mine-confirm-${a.tag}`}>{act.busy === `ack-${a.id}` ? t('cls.working') : t('at.confirmCode')}</button></form>}</li>)}</ul>}</section>
  );
}
function Tool({ t, tag, perms, onClear }) {
  const q = useQuery({ queryKey: ['inv', 'asset-scan', tag], queryFn: async () => { const r = await ro.scan(`ERP:A:${tag}`); return at.asset(r.assetId); }, retry: false }); const oq = useQuery({ queryKey: ['inv', 'asset-options'], queryFn: at.options, retry: false });
  const act = useInvAct(); const [who, setWho] = useState(''); const [otp, setOtp] = useState(''); const [cond, setCond] = useState('GOOD'); const [signed, setSigned] = useState('');
  if (q.isPending) return <Skeleton label={t('at.scanTitle')} rows={2} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can;
  const go = (kind, action, values, body, msg) => { const found = checkAssetAction(kind, values); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } act.run(kind, () => at.act(x.id, action, body), msg); };
  const fieldOf = { custodianId: ['scan-who-i', t('at.custodian')], otp: ['scan-otp-i', t('at.code')], signedBy: ['scan-signed-i', t('at.signedBy')] };
  const btn = (k, label, onClick, testid, primary = true) => <button type="button" className={primary ? 'btn btn-primary' : 'btn'} disabled={Boolean(act.busy)} aria-busy={act.busy === k} onClick={onClick} data-testid={testid}>{act.busy === k ? t('cls.working') : label}</button>;
  return (
    <section className="mdm-panel pr-form" aria-labelledby="scan-tool-h" data-testid="scan-tool" data-state={x.state}><h2 id="scan-tool-h">{x.tag}</h2>
      <p>{x.item} · <span data-testid="scan-state">{t(`at.st.${x.state}`)}</span> · {x.custodian ?? '—'}</p>
      <AsOf query={q} t={t} testid="scan-asof" />
      <Related t={t} links={[{ to: `/inv/small-assets?id=${x.id}`, text: t('at.openAsset'), testid: 'scan-open' }]} testid="scan-related" />
      <div className="pr-actions pr-big"><button type="button" className="btn" onClick={onClear} data-testid="scan-clear">{t('at.scanAnother')}</button></div>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="scan-tool-h" testid="scan" />
      {x.calibrationState === 'OVERDUE' && <p className="mdm-banner" role="alert" data-testid="scan-cal-overdue">{t('at.calOverdueShort')}</p>}
      {can.issue && <><Field label={t('at.custodian')} name="custodianId" error={act.error}><select id="scan-who-i" value={who} onChange={(ev) => setWho(ev.target.value)} className="iv-result" data-testid="scan-who"><option value="">{t('choose')}</option>{(oq.data?.employees ?? []).map((e) => <option key={e.id} value={e.id}>{e.code} · {e.name}</option>)}</select></Field>
        <div className="pr-actions pr-big">{btn('issue', t('at.issueAndSend'), () => go('issue', 'issue', { custodianId: who }, { custodianType: 'EMPLOYEE', custodianId: Number(who) }, t('at.codeSent')), 'scan-issue')}</div></>}
      {can.acknowledge && <><Field label={t('at.code')} name="otp" error={act.error}><input id="scan-otp-i" inputMode="numeric" maxLength={6} value={otp} onChange={(ev) => setOtp(ev.target.value)} className="iv-result" autoComplete="one-time-code" data-testid="scan-otp" /></Field>
        <div className="pr-actions pr-big">{btn('ack', t('at.confirmCode'), () => go('ack', 'acknowledge', { otp }, { method: 'OTP', otp: otp.trim() }, t('at.acknowledged')), 'scan-confirm')}{can.cancelIssue && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel-handover')} data-testid="scan-cancel">{t('at.cancelHandover')}</button>}</div>
        {perms.includes('inv.small_asset.custody') && <><Field label={t('at.signedBy')} name="signedBy" error={act.error}><input id="scan-signed-i" value={signed} onChange={(ev) => setSigned(ev.target.value)} maxLength={80} data-testid="scan-signed" /></Field><div className="pr-actions pr-big">{btn('sign', t('at.recordSignature'), () => go('sign', 'acknowledge', { signedBy: signed }, { method: 'SIGNATURE', signedBy: signed.trim() }, t('at.acknowledged')), 'scan-sign', false)}</div></>}</>}
      <Why t={t} act={act} titles={{ 'cancel-handover': t('at.cancelHandover') }} send={(k, reason) => at.act(x.id, k, { reason }).then((r) => { act.setNote(t('at.handoverCancelled')); return r; })} testid="scan-why" />
      {can.return && <><Field label={t('at.condition')} name="condition" error={act.error}><select id="scan-cond-i" value={cond} onChange={(ev) => setCond(ev.target.value)} className="iv-result" data-testid="scan-cond">{CONDS.map((c) => <option key={c} value={c}>{t(`at.c.${c}`)}</option>)}</select></Field><div className="pr-actions pr-big">{btn('return', t('at.return'), () => act.run('return', () => at.act(x.id, 'return', { condition: cond }), t('at.returned')), 'scan-return')}</div></>}
    </section>
  );
}
export default function AssetScanPage() {
  const t = useT('inv'); usePageTitle(t('at.scanTitle')); const session = useSession(); const perms = session.data?.permissions ?? []; const [p, setP] = useAddress({ tag: '' }); const tag = p.tag;
  if (session.isSuccess && !perms.includes('inv.small_asset.view') && !perms.includes('inv.small_asset.acknowledge')) return <NoPermission what={t('at.scanTitle')} permission="inv.small_asset.view" />;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="sc-h" data-testid="asset-scan"><PageHeader id="sc-h" title={t('at.scanTitle')} subtitle={t('at.scanHelp')} />
      {perms.includes('inv.small_asset.view') && <Related t={t} links={[{ to: '/inv/small-assets', text: t('at.title'), testid: 'sc-register' }, { to: '/inv/custody', text: t('at.custodyTitle'), testid: 'sc-custody' }]} />}
      {perms.includes('inv.small_asset.view') && <ScanInput t={t} testId="asset-scan-input" onResult={(r) => { if (r.type === 'ASSET') setP('tag', r.tag); }} />}
      {tag && perms.includes('inv.small_asset.view') && <Tool key={tag} t={t} tag={tag} perms={perms} onClear={() => setP('tag', '')} />}
      {perms.includes('inv.small_asset.acknowledge') && <Mine t={t} />}
    </section>
  );
}
