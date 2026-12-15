import GateClock from './GateClock.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { formatDateTime } from '../../platform/format.js';
import { Field, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { attp, smallPhoto } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { useT } from '../../platform/i18n/index.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Kiosk Mode (HR, part 07.05, FR-04): a tablet at the site gate. The worker holds the ID card to the camera (the QR holds the employee code) or the code is typed, and a photo is taken; the punch is made against the
// site chosen for the tablet and the screen answers in large type for five seconds, then clears for the next person. The site stays chosen on the tablet. The QR is read with the browser's own detector where it has one.
// P205: In or Out is in the address (`type=OUT`), so a tablet kept at an exit gate opens on Out; the answer counts down the seconds before the screen clears; a punch shows it is working and cannot be sent twice;
// the time the list of recent punches was read is shown; 44 px targets; the texts in en, hi and te.
const RESET_MS = 5000;
export default function KioskPage() {
  const tt = useT('hr');
  usePageTitle(tt('kiosk.kioskMode'));
  const qc = useQueryClient();
  const [siteId, setSiteId] = useState(() => { try { return localStorage.getItem('erp.att.kiosk.site') ?? ''; } catch { return ''; } });
  const [type, setType0] = useState(() => (new URLSearchParams(window.location.search).get('type') === 'OUT' ? 'OUT' : 'IN'));
  const setType = (x) => { setType0(x); writeParam('type', x, 'IN'); };
  const [left, setLeft] = useState(0);
  const [badge, setBadge] = useState('');
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [answer, setAnswer] = useState(null);
  const [scanning, setScanning] = useState(false);
  const video = useRef(null);
  const timer = useRef(null);
  const today = useQuery({ queryKey: ['att', 'today', siteId], queryFn: () => attp.today({ siteId }), enabled: Boolean(siteId), retry: false });
  useEffect(() => () => clearTimeout(timer.current), []);
  // the seconds before the answer clears, said on the screen
  useEffect(() => { if (!answer) return undefined; setLeft(RESET_MS / 1000); const iv = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000); return () => clearInterval(iv); }, [answer]);
  const choose = (x) => { setSiteId(x); try { localStorage.setItem('erp.att.kiosk.site', x); } catch { /* the choice is only a convenience */ } };
  const reset = () => { clearTimeout(timer.current); setBadge(''); setPhoto(null); setAnswer(null); setError(null); };
  const take = async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setPhoto(await smallPhoto(f)); } catch (x) { setError(errorInfo(x)); } };
  const scan = async () => {
    if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) { setError({ form: tt('kiosk.noQr') }); return; }
    setScanning(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.current.srcObject = stream; await video.current.play();
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const stop = () => { stream.getTracks().forEach((t) => t.stop()); setScanning(false); };
      const tick = async () => { try { const found = await detector.detect(video.current); if (found[0]) { setBadge(found[0].rawValue); stop(); return; } } catch { /* try again */ } if (video.current?.srcObject) requestAnimationFrame(tick); };
      tick();
    } catch { setScanning(false); setError({ form: tt('kiosk.noCamera') }); }
  };
  const go = async (e) => {
    e.preventDefault();
    if (busy || !siteId || !badge.trim()) return;
    setBusy(true); setError(null);
    try {
      const out = await attp.kiosk({ siteId: Number(siteId), badge: badge.trim(), punchType: type, deviceTime: new Date().toISOString(), selfie: photo }, globalThis.crypto.randomUUID());
      setAnswer(out); qc.invalidateQueries({ queryKey: ['att', 'today'] });
      timer.current = setTimeout(reset, RESET_MS);
    } catch (x) { setError(errorInfo(x)); timer.current = setTimeout(reset, RESET_MS); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="ki-title" data-testid="kiosk" className="att-punch att-kiosk hr-cls hr-workspace">
      <PageHeader id="ki-title" title={tt('kiosk.kioskMode')} />
      <GateClock>{tt(type === 'IN' ? 'kiosk.punchIn' : 'kiosk.punchOut')}</GateClock>
      {today.isLoading && <Skeleton label={tt('kiosk.loadingTheSiteS')} rows={2} />}{today.isError && today.error?.status !== 403 && <ErrorState error={today.error} onRetry={today.refetch} />}
      {answer ? (
        <div className={`att-answer ${answer.result === 'REJECTED' ? 'is-bad' : 'is-good'}`} role="status" aria-live="assertive" data-testid="ki-answer"><p className="att-answer-big">{answer.result === 'REJECTED' ? tt('kiosk.notAccepted') : answer.type === 'IN' ? tt('kiosk.welcome') : tt('kiosk.goodbye')}</p><p><strong>{answer.person ?? ''}</strong> {answer.result === 'REJECTED' ? answer.reasonText : tt(answer.type === 'IN' ? 'kiosk.inAt' : 'kiosk.outAt', { at: formatDateTime(answer.effectiveTime) })}</p><p className="small" data-testid="ki-left">{tt('kiosk.clearsIn', { n: left })}</p><button type="button" className="btn" onClick={reset} data-testid="ki-next"><Truncate text={tt('kiosk.nextPerson')} /></button></div>
      ) : (
        <form className="mdm-fields" onSubmit={go} aria-label={tt('kiosk.punchWithABadge')}>
          <LookupField id="ki-site" label={tt('kiosk.siteOfThisTablet')} lookup="iam/sites" value={siteId} onChange={choose} required />
          <div role="group" aria-label={tt('kiosk.inOrOut')} className="att-toggle"><button type="button" className="btn" aria-pressed={type === 'IN'} onClick={() => setType('IN')} data-testid="ki-in"><Truncate text={tt('kiosk.in')} /></button><button type="button" className="btn" aria-pressed={type === 'OUT'} onClick={() => setType('OUT')} data-testid="ki-out"><Truncate text={tt('kiosk.out')} /></button></div>
          <Field label={tt('kiosk.codeOnTheCard')} name="badge" error={error}><input value={badge} onChange={(e) => setBadge(e.target.value)} autoComplete="off" autoFocus data-testid="ki-badge" /></Field>
          <div className="actions-row"><button type="button" className="btn" onClick={scan} data-testid="ki-scan"><Truncate text={tt('kiosk.scanTheQr')} /></button><label className="btn"><Truncate text={photo ? tt('kiosk.retakePhoto') : tt('kiosk.takeAPhoto')} /><input type="file" accept="image/*" capture="user" onChange={take} className="sr-only" data-testid="ki-photo" /></label></div>
          {scanning && <video ref={video} className="att-video" playsInline muted aria-label={tt('kiosk.cameraForTheQr')} />}
          {photo && <img src={photo} alt={tt('kiosk.photoOfTheWorker')} className="att-thumb" data-testid="ki-thumb" />}
          {error?.form && <p className="field-error" role="alert" data-testid="ki-error">{error.form}</p>}
          <div className="att-submit"><button type="submit" className="btn btn-primary att-big" disabled={busy || !siteId || !badge.trim()} aria-busy={busy} data-testid="ki-go"><Truncate text={busy ? tt('kiosk.punching') : type === 'IN' ? tt('kiosk.punchIn') : tt('kiosk.punchOut')} /></button></div>
        </form>
      )}
      {siteId && today.data?.length > 0 && <><h2>{tt('kiosk.justNowAtThis')}</h2><p className="muted small hr-asof" data-testid="ki-asof">{tt('requisition.readAt', readAt(today.dataUpdatedAt))}</p><ul className="mdm-list" data-testid="ki-recent">{today.data.slice(0, 8).map((p) => <li key={p.id}>{p.person} · {p.type === 'IN' ? tt('kiosk.in2') : tt('kiosk.out2')} · {formatDateTime(p.effectiveTime)} · {p.result === 'REJECTED' ? tt('kiosk.rejected') : tt('kiosk.ok')}</li>)}</ul></>}
    </section>
  );
}
