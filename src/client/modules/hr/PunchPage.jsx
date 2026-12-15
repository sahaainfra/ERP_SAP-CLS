import GateClock from './GateClock.jsx';
import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { testPoint } from '../../../shared/geo.js';
import { useOffline, enqueue, isWaiting } from '../../platform/offline/engine.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { RESULT, attp, deviceId, readPosition, smallPhoto } from './api.js';
import { useT } from '../../platform/i18n/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Punch In/Out (HR, part 07.05, FR-01): the phone screen of a person's own attendance. It shows the sites the person is deployed at, reads the location only when asked (a visible notice says so; nothing is tracked in the
// background), tells whether the position is inside the fence of the site (an advisory: the server decides, BR-01), draws a small map of the fence and the position, takes a selfie where the site asks for one, and punches with one
// big button. Without a connection the punch is kept on the phone with its time and position and sent when the connection returns (the offline engine, 04.15); the same punch is never made twice. A punch at a site where the
// person is not deployed asks for the reason and becomes a visit waiting for the manager and the site project manager.
// P203: the site chosen and the visit switch are in the address (`site=`, `visit=1`); a visit's reason says on the page how much more it needs; the punch button shows it is working and cannot be pressed twice;
// the time the punches were read is shown under them; 44 px targets; the texts in en, hi and te.
const R = 6_371_000;
/** The fence and the position in metres around the centre of the fence, for a small SVG map. */
function mapOf(fence, pos) {
  const lat0 = fence?.latitude ?? pos?.lat ?? 0; const lng0 = fence?.longitude ?? pos?.lng ?? 0;
  const xy = (lat, lng) => [((lng - lng0) * Math.PI / 180) * R * Math.cos(lat0 * Math.PI / 180), -((lat - lat0) * Math.PI / 180) * R];
  const shapes = []; let extent = 150;
  if (fence?.type === 'CIRCLE') { shapes.push({ kind: 'circle', r: fence.radiusM }); extent = Math.max(extent, fence.radiusM * 1.4); }
  if (fence?.type === 'POLYGON') { const pts = fence.polygon.map((p) => xy(p.lat ?? p[0], p.lng ?? p[1])); shapes.push({ kind: 'polygon', pts }); extent = Math.max(extent, ...pts.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))) .map((v) => v * 1.3)); }
  let dot = null;
  if (pos) { const [x, y] = xy(pos.lat, pos.lng); dot = { x, y, r: pos.accuracyM }; extent = Math.max(extent, Math.min(Math.hypot(x, y) * 1.3, 4000)); }
  return { shapes, dot, extent };
}
function MiniMap({ fence, pos, inside }) {
  const tt = useT('hr');
  const m = mapOf(fence, pos); const s = m.extent; const sc = (v) => (v / s) * 100;
  return (
    <svg viewBox="-110 -110 220 220" role="img" aria-label={pos ? (inside ? tt('punch.yourPositionIsInside') : tt('punch.yourPositionIsOutside')) : tt('punch.theFenceOfThe')} className="att-map" data-testid="pu-map">
      <rect x="-110" y="-110" width="220" height="220" className="att-map-bg" />
      {m.shapes.map((sh, i) => (sh.kind === 'circle' ? <circle key={i} cx="0" cy="0" r={sc(sh.r)} className="att-map-fence" /> : <polygon key={i} points={sh.pts.map(([x, y]) => `${sc(x)},${sc(y)}`).join(' ')} className="att-map-fence" />))}
      {m.dot && <><circle cx={sc(m.dot.x)} cy={sc(m.dot.y)} r={Math.max(2, sc(m.dot.r))} className="att-map-acc" /><circle cx={sc(m.dot.x)} cy={sc(m.dot.y)} r="3" className={inside ? 'att-map-in' : 'att-map-out'} /></>}
    </svg>
  );
}

export default function PunchPage() {
  const tt = useT('hr');
  usePageTitle(tt('punch.punchInOut'));
  const t = useT('field');
  const [consented, setConsented] = useState(false);
  const qc = useQueryClient();
  const offline = useOffline();
  const ctx = useQuery({ queryKey: ['att', 'context'], queryFn: attp.context, retry: false });
  const [siteId, setSiteId0] = useState(() => new URLSearchParams(window.location.search).get('site') ?? '');
  const [visitSite, setVisitSite] = useState('');
  const [visit, setVisit0] = useState(() => new URLSearchParams(window.location.search).get('visit') === '1');
  const setSiteId = (x) => { setSiteId0(x); writeParam('site', x); };
  const setVisit = (on) => { setVisit0(on); writeParam('visit', on ? '1' : ''); };
  const [reason, setReason] = useState('');
  const [pos, setPos] = useState(null);
  const [posError, setPosError] = useState(null);
  const [selfie, setSelfie] = useState(null);
  const photoRead = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const attempt = useRef(null);
  // the first site by default, and also when the site in the address is not one the person is deployed at
  useEffect(() => { if (ctx.data && ctx.data.sites[0] && !ctx.data.sites.some((s) => String(s.id) === String(siteId))) setSiteId0(String(ctx.data.sites[0].id)); }, [ctx.data, siteId]);
  const queuedId = note?.queuedId;
  const stillQueued = offline.queue.some((command) => command.id === queuedId);
  useEffect(() => {
    if (queuedId && !stillQueued) {
      setNote(null);
      qc.invalidateQueries({ queryKey: ['att'] });
    }
  }, [queuedId, stillQueued, qc]);
  if (ctx.error?.status === 403) return <NoPermission what="attendance" permission="att.punch.own" />;
  if (ctx.isError) return <ErrorState error={ctx.error} onRetry={ctx.refetch} />;
  if (ctx.isPending) return <Skeleton label={tt('punch.loadingYourAttendance')} rows={5} />;
  const c = ctx.data;
  const site = c.sites.find((s) => String(s.id) === String(siteId));
  const target = visit ? visitSite : siteId;
  const inside = pos && site?.geofence?.type && site.geofence.type !== 'NONE' ? testPoint(site.geofence, { lat: pos.lat, lng: pos.lng }, site.tolerance).inside : null;
  const needsSelfie = site?.selfieMode === 'REQUIRED';
  const read = async () => { setPosError(null); try { setPos(await readPosition()); } catch (e) { setPos(null); setPosError(e.message); } };
  const take = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const readId = ++photoRead.current;
    e.target.value = '';
    try {
      const photo = await smallPhoto(file);
      if (readId === photoRead.current) setSelfie(photo);
    } catch (x) { if (readId === photoRead.current) setError(errorInfo(x)); }
  };
  const punch = async () => {
    if (busy) return;
    setBusy(true); setError(null); setNote(null);
    const selectedPhoto = photoRead.current;
    let here = null;
    setPosError(null);
    try { here = await readPosition(); setPos(here); } catch (e) { setPos(null); setPosError(e.message); }
    // the same attempt keeps its key until it is answered, so a dropped connection never makes two punches
    attempt.current = attempt.current ?? globalThis.crypto.randomUUID();
    const deviceTime = new Date().toISOString();
    // Consent may be withdrawn while the location prompt is open.
    const photo = selectedPhoto === photoRead.current ? selfie : null;
    const body = { siteId: Number(target), punchType: c.nextType, deviceTime, lat: here?.lat ?? null, lng: here?.lng ?? null, accuracyM: here?.accuracyM ?? null, mockLocation: here?.mockLocation === true, deviceId: deviceId(), selfie: photo, ...(photo && consented && c.selfieNotice ? { selfieConsent: c.selfieNotice.version } : {}), reason: visit ? reason.trim() : null };
    try {
      if (!navigator.onLine) throw Object.assign(new Error('offline'), { offline: true });
      const out = await attp.punch(body, attempt.current);
      attempt.current = null; setSelfie(null); setConsented(false);
      const side = c.nextType === 'IN' ? 'In' : 'Out';
      setNote({ result: out.result, text: out.result === 'REJECTED' ? tt('punch.noteRejected', { reason: out.reasonText }) : out.result === 'PENDING' ? tt('punch.notePending') : out.result === 'FLAGGED' ? tt(`punch.noteFlagged${side}`) : tt(`punch.noteRecorded${side}`) });
      qc.invalidateQueries({ queryKey: ['att'] });
    } catch (e) {
      if (e.offline || e.code === 'NETWORK' || e.status === undefined || e.message === 'Failed to fetch') {
        try {
          const queued = await enqueue({
            id: attempt.current,
            type: 'attendance_punch',
            values: { siteId: body.siteId, punchType: body.punchType, deviceTime, lat: here?.lat, lng: here?.lng, accuracyM: here?.accuracyM, mockLocation: body.mockLocation, deviceId: body.deviceId, reason: body.reason ?? undefined, hasPhoto: false },
            label: c.nextType === 'IN' ? tt('punch.labelIn') : tt('punch.labelOut'),
          });
          attempt.current = null;
          setNote({ result: 'QUEUED', queuedId: queued.id, text: tt('punch.noteQueued') });
        }
        catch (q) { setError({ form: q.message }); }
      } else setError(errorInfo(e));
    } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="pu-title" data-testid="punch-page" className="att-punch hr-cls hr-workspace">
      <PageHeader id="pu-title" title={tt('punch.punchInOut')} />
      <GateClock>{tt(c.nextType === 'IN' ? 'gate.nextIn' : 'gate.nextOut')}</GateClock>
      <p className="mdm-banner" role="note" data-testid="pu-notice">{c.notice}</p>
      <p className={`att-net${offline.online === false || !navigator.onLine ? ' is-off' : ''}`} role="status" data-testid="pu-net">{navigator.onLine ? tt('punch.online') : tt('punch.offline')}{offline.queue?.filter(isWaiting).length ? ` · ${tt('punch.waitingToSend', { n: offline.queue.filter(isWaiting).length })}` : ''}</p>
      {c.sites.length === 0 && !visit && <p className="mdm-banner is-warning" data-testid="pu-nosite">{tt('punch.youAreNotDeployed')}</p>}
      <div className="mdm-fields">
        {c.sites.length > 0 && !visit && <Field label={tt('punch.site')} name="siteId" error={error}><select value={siteId} onChange={(e) => { setSiteId(e.target.value); setPos(null); }} data-testid="pu-site">{c.sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>}
        <label className="check"><input type="checkbox" checked={visit} onChange={(e) => { setVisit(e.target.checked); setPos(null); }} data-testid="pu-visit" />{' '}{tt('punch.iAmAtA')}</label>
        {visit && <LookupField id="pu-visit-site" label={tt('punch.siteOfTheVisit')} lookup="iam/sites" value={visitSite} onChange={setVisitSite} required />}
        {visit && <Field label={tt('punch.whyAreYouHere')} name="reason" error={error} hint={reason.trim().length < 5 ? tt('punch.reasonMore', { n: 5 - reason.trim().length }) : undefined}><input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} data-testid="pu-reason" /></Field>}
      </div>
      {!visit && site && <MiniMap fence={site.geofence} pos={pos} inside={inside} />}
      <p className="att-fence" role="status" data-testid="pu-fence">
        {pos ? <>{tt('punch.accuracy', { accuracyM: pos.accuracyM ?? '' })} {tt('punch.metres')} · {inside === null ? tt('punch.thisSiteHasNo') : inside ? <strong className="att-in">{tt('punch.insideTheFence')}</strong> : <strong className="att-out">{tt('punch.outsideTheFence')}</strong>}</> : tt('punch.yourLocationHasNot')}
      </p>
      {posError && <p className="field-error" role="alert" data-testid="pu-pos-error">{posError}</p>}
      <div className="actions-row">
        <button type="button" className="btn" onClick={read} data-testid="pu-locate"><Truncate text={tt('punch.checkMyLocation')} /></button>
        <label className="btn"><Truncate text={selfie ? tt('punch.retakeSelfie') : needsSelfie ? tt('punch.takeASelfieRequired') : tt('punch.takeASelfie')} /><input type="file" disabled={Boolean(c.selfieNotice) && !consented} accept="image/*" capture="user" onChange={take} className="sr-only" data-testid="pu-selfie" /></label>
      </div>
      {c.selfieNotice && <div>
        <label className="check"><input type="checkbox" checked={consented} onChange={(e) => {
          setConsented(e.target.checked);
          if (!e.target.checked) { photoRead.current++; setSelfie(null); }
        }} /> {t('punch.selfieConsent', { months: c.selfieNotice.retentionMonths })}</label>
        <p className="muted">{t('punch.liveSelfie')}</p>
      </div>}
      {selfie && <img src={selfie} alt={tt('punch.yourSelfieForThis')} className="att-thumb" data-testid="pu-thumb" />}
      {error?.form && <p className="field-error" role="alert" data-testid="pu-error">{error.form}{error.fields ? ` ${Object.values(error.fields).join('; ')}` : ''}</p>}
      {note && <p className={`mdm-banner${note.result === 'REJECTED' ? ' is-warning' : ''}`} role="status" data-testid="pu-note" data-result={note.result}>{note.text}</p>}
      <div className="att-submit"><button type="button" className="btn btn-primary att-big" disabled={busy || !target || (visit && reason.trim().length < 5)} aria-busy={busy} onClick={punch} data-testid="pu-punch"><Truncate text={busy ? tt('punch.punching') : c.nextType === 'IN' ? tt('punch.punchIn') : tt('punch.punchOut')} /></button></div>
      <h2>{tt('punch.yourLastPunches')}</h2>
      {c.last.length === 0 ? <EmptyState compact title={tt('punch.noPunchYet')} /> : (
        <ul className="mdm-list" data-testid="pu-last">{c.last.map((p) => <li key={p.id}>{formatDateTime(p.effectiveTime)} · {p.type === 'IN' ? tt('punch.in') : tt('punch.out')} · {RESULT[p.result] ? <StatusBadge status={RESULT[p.result][0]} label={optionLabel(RESULT[p.result][1])} /> : p.result}{p.reasonText ? ` · ${p.reasonText}` : ''}{p.offline ? " " + tt('punch.offline2') : ''}</li>)}</ul>
      )}
      <p className="muted small hr-asof" data-testid="pu-asof">{tt('requisition.readAt', readAt(ctx.dataUpdatedAt))}</p>
      <p className="small hr-links"><Link to="/att/today"><Truncate text={tt('punch.todaySAttendance')} /></Link></p>
    </section>
  );
}
