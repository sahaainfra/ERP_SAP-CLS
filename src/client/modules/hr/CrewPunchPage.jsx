import GateClock from './GateClock.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { attp, deploy, deviceId, readPosition, smallPhoto } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { enqueue, useOffline } from '../../platform/offline/engine.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Crew Punch (HR, part 07.05, FR-03): the supervisor marks the crew members who are on site (tick all, then untick), takes one group photo and sends. The supervisor's own position is read at that moment; every member's punch
// names the supervisor as the recorder. The same group sent twice is the same punches. Only the supervisor of the crew punches for it.
// P204: the crew and In or Out are in the address (`crew=`, `type=OUT`); the page says what is still needed before the punch can be sent (a member ticked, the group photo); sending shows it is working and
// cannot be pressed twice; the time the crew was read is shown; 44 px targets; the texts in en, hi and te.
export default function CrewPunchPage() {
  const tt = useT('hr');
  usePageTitle(tt('crewPunch.crewPunch'));
  const qc = useQueryClient();
  const sp = new URLSearchParams(window.location.search);
  const [crewId, setCrewId0] = useState(() => sp.get('crew') ?? '');
  const [type, setType0] = useState(() => (sp.get('type') === 'OUT' ? 'OUT' : 'IN'));
  const setCrewId = (x) => { setCrewId0(x); writeParam('crew', x); };
  const setType = (x) => { setType0(x); writeParam('type', x, 'IN'); };
  const [ticked, setTicked] = useState([]);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [out, setOut] = useState(null);
  const group = useRef(null);
  // PACK-66 (D-674): without a connection the supervisor's crews come from the phone's copy (master my_crews) and the punch is kept as a command
  // of the offline engine (form crew_punch) with the group photo; the server checks it when the connection returns.
  const off = useOffline(); const offForm = (off.forms ?? []).find((f) => f.code === 'crew_punch' && f.available);
  const useOff = Boolean(offForm) && (off.online === false || (typeof navigator !== 'undefined' && navigator.onLine === false));
  const offCrews = off.masters?.my_crews ?? [];
  const crew = useQuery({ queryKey: ['att', 'crew', crewId], queryFn: () => deploy.crews.get(crewId), enabled: Boolean(crewId) && !useOff, retry: false });
  const offCrew = offCrews.find((c) => String(c.id) === String(crewId));
  const members = useOff ? (offCrew?.members ?? []).filter((m) => m.personType === 'EMPLOYEE').map((m) => ({ ...m, id: m.personId, current: true })) : (crew.data?.members ?? []).filter((m) => m.current && m.personType === 'EMPLOYEE');
  const all = members.length > 0 && ticked.length === members.length;
  const toggle = (id) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));
  const take = async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setPhoto(await smallPhoto(f)); } catch (x) { setError(errorInfo(x)); } };
  const send = async () => {
    if (busy) return;
    setBusy(true); setError(null); setOut(null);
    try {
      let pos = null; try { pos = await readPosition(); } catch { pos = null; }
      group.current = group.current ?? globalThis.crypto.randomUUID();
      if (useOff) {
        // the photo is a data URL: decoded here, as a fetch is refused without a connection
        const [head, b64] = String(photo).split(','); const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)); const blob = new Blob([bytes], { type: /data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg' });
        await enqueue({ type: 'crew_punch', values: { crewId: Number(crewId), punchType: type, deviceTime: new Date().toISOString(), personIds: ticked, lat: pos?.lat ?? null, lng: pos?.lng ?? null, accuracyM: pos?.accuracyM ?? null, mockLocation: pos?.mockLocation === true, deviceId: deviceId(), hasPhoto: true },
          label: `${tt('crewPunch.crewPunch')} ${offCrew?.code ?? ''} ${type}`, photos: [new File([blob], 'group-photo.jpg', { type: blob.type || 'image/jpeg' })] });
        group.current = null; setOut({ offline: true, count: ticked.length }); setTicked([]); setPhoto(null); return;
      }
      const r = await attp.crew({ crewId: Number(crewId), punchType: type, deviceTime: new Date().toISOString(), personIds: ticked, photo, groupUuid: group.current, lat: pos?.lat ?? null, lng: pos?.lng ?? null, accuracyM: pos?.accuracyM ?? null, mockLocation: pos?.mockLocation === true, deviceId: deviceId() });
      group.current = null; setOut(r); setTicked([]); setPhoto(null); qc.invalidateQueries({ queryKey: ['att'] });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="cp-title" data-testid="crew-punch" className="att-punch hr-cls hr-workspace">
      <PageHeader id="cp-title" title={tt('crewPunch.crewPunch')} />
      <GateClock>{tt('gate.crewSelected', { count: ticked.length })}</GateClock>
      <div className="mdm-fields">
        {useOff ? <Field label={tt('crewPunch.crew')} name="crewId" error={null}><select value={crewId} onChange={(e) => { setCrewId(e.target.value); setTicked([]); }} data-testid="cp-crew-offline"><option value="">{tt('crewPunch.chooseCrew')}</option>{offCrews.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></Field>
          : <LookupField id="cp-crew" label={tt('crewPunch.crew')} lookup="hr/crews" value={crewId} onChange={(x) => { setCrewId(x); setTicked([]); }} required />}
        <Field label={tt('crewPunch.inOrOut')} name="punchType" error={error}><select value={type} onChange={(e) => setType(e.target.value)} data-testid="cp-type"><option value="IN">{tt('crewPunch.in')}</option><option value="OUT">{tt('crewPunch.out')}</option></select></Field>
      </div>
      {useOff && <p className="mdm-banner" role="status" data-testid="cp-offline">{tt('crewPunch.offline')}</p>}
      {!crewId ? <EmptyState compact title={tt('crewPunch.chooseYourCrewTo')} /> : !useOff && crew.isPending ? <Skeleton label={tt('crewPunch.loadingTheCrew')} rows={3} /> : !useOff && crew.isError ? <ErrorState error={crew.error} onRetry={crew.refetch} /> : members.length === 0 ? <EmptyState compact title={tt('crewPunch.thisCrewHasNo')} /> : (
        <>
          <label className="check att-all"><input type="checkbox" checked={all} onChange={(e) => setTicked(e.target.checked ? members.map((m) => m.personId) : [])} data-testid="cp-all" />{' '}{tt('crewPunch.tickAll', { membersCount: members.length ?? '' })})</label>
          {!useOff && crew.data && <p className="muted small hr-asof" data-testid="cp-asof">{tt('crewPunch.shownRead', { n: members.length, ...readAt(crew.dataUpdatedAt) })}</p>}
          <ul className="att-members" data-testid="cp-members">{members.map((m) => <li key={m.id}><label className="check att-member"><input type="checkbox" checked={ticked.includes(m.personId)} onChange={() => toggle(m.personId)} data-testid="cp-member" /> {m.name} <span className="muted small">{m.code ?? ''}</span></label></li>)}</ul>
          <div className="actions-row"><label className="btn"><Truncate text={photo ? tt('crewPunch.retakeGroupPhoto') : tt('crewPunch.takeTheGroupPhoto')} /><input type="file" accept="image/*" capture="environment" onChange={take} className="sr-only" data-testid="cp-photo" /></label></div>
          {photo && <img src={photo} alt={tt('crewPunch.groupPhotoOfThe')} className="att-thumb" data-testid="cp-thumb" />}
          {error?.form && <p className="field-error" role="alert" data-testid="cp-error">{error.form}{error.fields ? ` ${Object.values(error.fields).join('; ')}` : ''}</p>}
          {(!ticked.length || !photo) && <p className="muted small" role="status" data-testid="cp-needs">{!ticked.length && !photo ? tt('crewPunch.needsBoth') : !ticked.length ? tt('crewPunch.needsMember') : tt('crewPunch.needsPhoto')}</p>}
          <div className="att-submit"><button type="button" className="btn btn-primary att-big" disabled={busy || !ticked.length || !photo} aria-busy={busy} onClick={send} data-testid="cp-send"><Truncate text={busy ? tt('crewPunch.sending') : tt(type === 'IN' ? 'crewPunch.punchInFor' : 'crewPunch.punchOutFor', { n: ticked.length })} /></button></div>
        </>
      )}
      {out?.offline && <p className="mdm-banner" role="status" data-testid="cp-offline-saved">{tt('crewPunch.savedOffline', { count: out.count })}</p>}
      {out && !out.offline && <p className="mdm-banner" role="status" data-testid="cp-result">{tt('crewPunch.ofRecorded', { accepted: out.accepted ?? '', count: out.count ?? '' })}{out.rejected ? `, ${tt('crewPunch.nRejected', { n: out.rejected })}` : ''}{out.replayed ? ` (${tt('crewPunch.nReplayed', { n: out.replayed })})` : ''}{tt('crewPunch.eachPunchNamesYou')}</p>}
      <p className="small hr-links"><Link to="/hr/crews"><Truncate text={tt('crewPunch.crewsGangs')} /></Link> · <Link to="/att/today"><Truncate text={tt('crewPunch.todaySAttendance')} /></Link></p>
    </section>
  );
}
