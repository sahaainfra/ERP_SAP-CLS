import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { attp, deploy, deviceId, readPosition, smallPhoto } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Crew Punch (HR, part 07.05, FR-03): the supervisor marks the crew members who are on site (tick all, then untick), takes one group photo and sends. The supervisor's own position is read at that moment; every member's punch
// names the supervisor as the recorder. The same group sent twice is the same punches. Only the supervisor of the crew punches for it.
export default function CrewPunchPage() {
  const tt = useT('hr');
  usePageTitle(tt('crewPunch.crewPunch'));
  const qc = useQueryClient();
  const [crewId, setCrewId] = useState('');
  const [type, setType] = useState('IN');
  const [ticked, setTicked] = useState([]);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [out, setOut] = useState(null);
  const group = useRef(null);
  const crew = useQuery({ queryKey: ['att', 'crew', crewId], queryFn: () => deploy.crews.get(crewId), enabled: Boolean(crewId), retry: false });
  const members = (crew.data?.members ?? []).filter((m) => m.current && m.personType === 'EMPLOYEE');
  const all = members.length > 0 && ticked.length === members.length;
  const toggle = (id) => setTicked((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));
  const take = async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setPhoto(await smallPhoto(f)); } catch (x) { setError(errorInfo(x)); } };
  const send = async () => {
    setBusy(true); setError(null); setOut(null);
    try {
      let pos = null; try { pos = await readPosition(); } catch { pos = null; }
      group.current = group.current ?? globalThis.crypto.randomUUID();
      const r = await attp.crew({ crewId: Number(crewId), punchType: type, deviceTime: new Date().toISOString(), personIds: ticked, photo, groupUuid: group.current, lat: pos?.lat ?? null, lng: pos?.lng ?? null, accuracyM: pos?.accuracyM ?? null, mockLocation: pos?.mockLocation === true, deviceId: deviceId() });
      group.current = null; setOut(r); setTicked([]); setPhoto(null); qc.invalidateQueries({ queryKey: ['att'] });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="cp-title" data-testid="crew-punch" className="att-punch">
      <PageHeader id="cp-title" title={tt('crewPunch.crewPunch')} />
      <div className="mdm-fields">
        <LookupField id="cp-crew" label={tt('crewPunch.crew')} lookup="hr/crews" value={crewId} onChange={(x) => { setCrewId(x); setTicked([]); }} required />
        <Field label={tt('crewPunch.inOrOut')} name="punchType" error={error}><select value={type} onChange={(e) => setType(e.target.value)} data-testid="cp-type"><option value="IN">{tt('crewPunch.in')}</option><option value="OUT">{tt('crewPunch.out')}</option></select></Field>
      </div>
      {!crewId ? <p className="muted">{tt('crewPunch.chooseYourCrewTo')}</p> : crew.isPending ? <Skeleton label={tt('crewPunch.loadingTheCrew')} rows={3} /> : crew.isError ? <ErrorState error={crew.error} onRetry={crew.refetch} /> : members.length === 0 ? <p className="muted">{tt('crewPunch.thisCrewHasNo')}</p> : (
        <>
          <label className="check att-all"><input type="checkbox" checked={all} onChange={(e) => setTicked(e.target.checked ? members.map((m) => m.personId) : [])} data-testid="cp-all" />{' '}{tt('crewPunch.tickAll', { membersCount: members.length ?? '' })})</label>
          <ul className="att-members" data-testid="cp-members">{members.map((m) => <li key={m.id}><label className="check att-member"><input type="checkbox" checked={ticked.includes(m.personId)} onChange={() => toggle(m.personId)} data-testid="cp-member" /> {m.name} <span className="muted small">{m.code ?? ''}</span></label></li>)}</ul>
          <div className="actions-row"><label className="btn">{photo ? tt('crewPunch.retakeGroupPhoto') : tt('crewPunch.takeTheGroupPhoto')}<input type="file" accept="image/*" capture="environment" onChange={take} className="sr-only" data-testid="cp-photo" /></label></div>
          {photo && <img src={photo} alt={tt('crewPunch.groupPhotoOfThe')} className="att-thumb" data-testid="cp-thumb" />}
          {error?.form && <p className="field-error" role="alert" data-testid="cp-error">{error.form}{error.fields ? ` ${Object.values(error.fields).join('; ')}` : ''}</p>}
          <button type="button" className="btn btn-primary att-big" disabled={busy || !ticked.length || !photo} onClick={send} data-testid="cp-send">{busy ? tt('crewPunch.sending') : `Punch ${type} for ${ticked.length}`}</button>
        </>
      )}
      {out && <p className="mdm-banner" role="status" data-testid="cp-result">{tt('crewPunch.ofRecorded', { accepted: out.accepted ?? '', count: out.count ?? '' })}{out.rejected ? `, ${out.rejected} rejected` : ''}{out.replayed ? ` (${out.replayed} were already recorded)` : ''}{tt('crewPunch.eachPunchNamesYou')}</p>}
      <p className="small"><Link to="/hr/crews">{tt('crewPunch.crewsGangs')}</Link> · <Link to="/att/today">{tt('crewPunch.todaySAttendance')}</Link></p>
    </section>
  );
}
