import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { att, hoursText } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { readAt } from './hrAddress.js';
import './hr-pages.css';

// Shift editor (HR, part 07.04, FR-01): code, name, start and end (an end at or before the start crosses midnight: a night shift), break, grace, the hours for a half and a full day, when overtime starts and how times are rounded.
// A shift in use (assigned or in a roster) keeps its times: only its name and status change, and the server says so. The summary under the form is read from the same rule the server applies.
// P198: before anything is sent the editor checks what the server checks (a code of letters, digits, dots, dashes or underscores, a name, a shift of at least an hour, a full day within the paid time,
// overtime from a full day on) and says every problem in a summary at the top, each a link to its field, with the server's refusals in the same summary; the time a saved shift was read is said; Close asks
// first when something was changed; Save says it is working and cannot be pressed twice; 44 px targets; the texts in en, hi and te.
const IDS = { code: 'se-f-code', name: 'se-f-name', startTime: 'se-f-start', endTime: 'se-f-end', breakMinutes: 'se-f-break', graceMinutes: 'se-f-grace', halfDayHours: 'se-f-half', fullDayHours: 'se-f-full', otAfterHours: 'se-f-ot', roundingMinutes: 'se-f-round', roundingMode: 'se-f-mode', status: 'se-f-status' };
const minutesOf = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
/** What is wrong with a shift before it is sent (the same rules as the server). */
export function checkShift(v, isNew) {
  const out = {};
  if (isNew && !/^[A-Za-z0-9._-]{1,20}$/.test(v.code.trim())) out.code = 'code';
  if (v.name.trim().length < 2) out.name = 'name';
  if (!v.startTime) out.startTime = 'time';
  if (!v.endTime) out.endTime = 'time';
  const span = minutesOf(v.endTime) - minutesOf(v.startTime) + (minutesOf(v.endTime) <= minutesOf(v.startTime) ? 1440 : 0);
  if (v.startTime && v.endTime && span < 60) out.endTime = 'hour';
  const n = (x) => (x === '' || x == null ? NaN : Number(x));
  for (const k of ['halfDayHours', 'fullDayHours']) if (!(n(v[k]) >= 0.5 && n(v[k]) <= 24)) out[k] = 'hours';
  if (!(n(v.breakMinutes) >= 0 && n(v.breakMinutes) <= 480)) out.breakMinutes = 'break';
  if (!(n(v.graceMinutes) >= 0 && n(v.graceMinutes) <= 120)) out.graceMinutes = 'grace';
  if (!out.fullDayHours && !out.breakMinutes && n(v.fullDayHours) * 60 > span - n(v.breakMinutes)) out.fullDayHours = 'fullOverPaid';
  if (v.otAfterHours !== '' && v.otAfterHours != null) { if (!(n(v.otAfterHours) >= 0.5 && n(v.otAfterHours) <= 24)) out.otAfterHours = 'hours'; else if (!out.fullDayHours && n(v.otAfterHours) < n(v.fullDayHours)) out.otAfterHours = 'otBeforeFull'; }
  return out;
}
const blank = () => ({ code: '', name: '', startTime: '09:00', endTime: '18:00', breakMinutes: 60, graceMinutes: 10, halfDayHours: 4, fullDayHours: 8, otAfterHours: 8, roundingMinutes: 0, roundingMode: 'NEAREST', nightShift: false, status: 'ACTIVE' });
export default function ShiftEditorPage() {
  const t = useT('hr');
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  usePageTitle(id ? t('shiftEditor.shift') : t('shiftEditor.newShift'));
  const q = useQuery({ queryKey: ['hr', 'shift', id], queryFn: () => att.shifts.get(id), enabled: Boolean(id), retry: false });
  const [v, setV] = useState(blank);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (p) => setV((x) => ({ ...x, ...p }));
  useEffect(() => { const s = q.data; if (s) setV({ code: s.code, name: s.name, startTime: s.startTime, endTime: s.endTime, breakMinutes: s.breakMinutes, graceMinutes: s.graceMinutes, halfDayHours: s.halfDayHours, fullDayHours: s.fullDayHours, otAfterHours: s.otAfterHours ?? '', roundingMinutes: s.roundingMinutes, roundingMode: s.roundingMode, nightShift: s.nightShift, status: s.status }); }, [q.data]);
  if (id && q.error?.status === 403) return <NoPermission what="shifts" permission="att.shift.view" />;
  if (id && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (id && q.isPending) return <Skeleton label={t('shiftEditor.loadingTheShift')} rows={5} />;
  const s = q.data;
  const canEdit = id ? s.can.edit : true;
  const crosses = minutesOf(v.endTime) <= minutesOf(v.startTime);
  const length = minutesOf(v.endTime) - minutesOf(v.startTime) + (crosses ? 1440 : 0);
  const body = () => ({ code: v.code.trim(), name: v.name.trim(), startTime: v.startTime, endTime: v.endTime, breakMinutes: Number(v.breakMinutes), graceMinutes: Number(v.graceMinutes), halfDayHours: Number(v.halfDayHours), fullDayHours: Number(v.fullDayHours), otAfterHours: v.otAfterHours === '' ? null : Number(v.otAfterHours), roundingMinutes: Number(v.roundingMinutes), roundingMode: v.roundingMode, nightShift: v.nightShift });
  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const local = checkShift(v, !id);
    if (Object.keys(local).length) { setNote(null); setError({ form: t('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`shiftEditor.check.${m}`)])) }); return; }
    setBusy(true); setError(null); setNote(null);
    try {
      if (id) { await att.shifts.update(id, { ...body(), status: v.status, version: s.rowVersion }); setNote(t('shiftEditor.noteSaved')); q.refetch(); } else { const out = await att.shifts.create(body()); navigateTo(`/hr/attendance/shifts/shift?id=${out.id}`, { force: true }); }
    } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  const locked = id && s.inUse;
  const labels = { code: t('shiftEditor.codeRequired'), name: t('shiftEditor.nameRequired'), startTime: t('shiftEditor.starts'), endTime: t('shiftEditor.ends'), breakMinutes: t('shiftEditor.breakMinutes'), graceMinutes: t('shiftEditor.graceForComingLate'), halfDayHours: t('shiftEditor.hoursForAHalf'), fullDayHours: t('shiftEditor.hoursForAFull'), otAfterHours: t('shiftEditor.overtimeStartsAfterHours'), roundingMinutes: t('shiftEditor.roundWorkedTimeTo'), roundingMode: t('shiftEditor.rounding'), status: t('shiftEditor.status') };
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? 'se-f-name', labels[k] ?? k, m]);
  const saved = s ? { code: s.code, name: s.name, startTime: s.startTime, endTime: s.endTime, breakMinutes: s.breakMinutes, graceMinutes: s.graceMinutes, halfDayHours: s.halfDayHours, fullDayHours: s.fullDayHours, otAfterHours: s.otAfterHours ?? '', roundingMinutes: s.roundingMinutes, roundingMode: s.roundingMode, nightShift: s.nightShift, status: s.status } : blank();
  const changed = Object.keys(saved).some((k) => String(saved[k]) !== String(v[k]));
  const close = () => { if (!canEdit || !changed || window.confirm(t('newRequisition.leaveTyped'))) navigateTo('/hr/attendance/shifts'); };
  return (
    <section aria-labelledby="se-title" data-testid="shift-editor" className="hr-cls hr-workspace">
      <p className="hr-back"><Link to="/hr/attendance/shifts"><Truncate text={t('shiftEditor.shifts')} /></Link></p>
      <PageHeader id="se-title" title={id ? `${s.code} · ${s.name}` : t('shiftEditor.newShift')} />
      {locked && <p className="mdm-banner" role="status" data-testid="se-locked">{t('shiftEditor.thisShiftIsIn')}</p>}
      {id && <p className="muted small hr-asof" data-testid="se-asof">{t('requisition.readAt', readAt(q.dataUpdatedAt))}</p>}
      <div data-testid="se-error"><FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('newRequisition.correlationId')} testid="se-errors" /></div>
      <form className="mdm-fields" noValidate onSubmit={save}>
        <Field label={t('shiftEditor.codeRequired')} name="code" error={error}><input id="se-f-code" value={v.code} maxLength={20} onChange={(e) => set({ code: e.target.value })} disabled={Boolean(id) || !canEdit} data-testid="se-code" /></Field>
        <Field label={t('shiftEditor.nameRequired')} name="name" error={error}><input id="se-f-name" value={v.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} disabled={!canEdit} data-testid="se-name" /></Field>
        <Field label={t('shiftEditor.starts')} name="startTime" error={error}><input id="se-f-start" type="time" value={v.startTime} onChange={(e) => set({ startTime: e.target.value })} disabled={!canEdit || locked} data-testid="se-start" /></Field>
        <Field label={t('shiftEditor.ends')} name="endTime" error={error} hint={translate('hr', 'people.anEndAtOrBeforeThe')}><input id="se-f-end" type="time" value={v.endTime} onChange={(e) => set({ endTime: e.target.value })} disabled={!canEdit || locked} data-testid="se-end" /></Field>
        <Field label={t('shiftEditor.breakMinutes')} name="breakMinutes" error={error}><input id="se-f-break" type="number" min="0" max="480" value={v.breakMinutes} onChange={(e) => set({ breakMinutes: e.target.value })} disabled={!canEdit || locked} /></Field>
        <Field label={t('shiftEditor.graceForComingLate')} name="graceMinutes" error={error}><input id="se-f-grace" type="number" min="0" max="120" value={v.graceMinutes} onChange={(e) => set({ graceMinutes: e.target.value })} disabled={!canEdit || locked} data-testid="se-grace" /></Field>
        <Field label={t('shiftEditor.hoursForAHalf')} name="halfDayHours" error={error}><input type="number" step="0.25" min="0.5" max="24" id="se-f-half" value={v.halfDayHours} onChange={(e) => set({ halfDayHours: e.target.value })} disabled={!canEdit || locked} /></Field>
        <Field label={t('shiftEditor.hoursForAFull')} name="fullDayHours" error={error}><input type="number" step="0.25" min="0.5" max="24" id="se-f-full" value={v.fullDayHours} onChange={(e) => set({ fullDayHours: e.target.value })} disabled={!canEdit || locked} data-testid="se-full" /></Field>
        <Field label={t('shiftEditor.overtimeStartsAfterHours')} name="otAfterHours" error={error} hint={translate('hr', 'people.emptyNoOvertimeOnThisShift')}><input type="number" step="0.25" min="0.5" max="24" id="se-f-ot" value={v.otAfterHours} onChange={(e) => set({ otAfterHours: e.target.value })} disabled={!canEdit || locked} data-testid="se-ot" /></Field>
        <Field label={t('shiftEditor.roundWorkedTimeTo')} name="roundingMinutes" error={error}><select id="se-f-round" value={v.roundingMinutes} onChange={(e) => set({ roundingMinutes: e.target.value })} disabled={!canEdit || locked}>{[0, 5, 10, 15, 30].map((n) => <option key={n} value={n}>{n === 0 ? t('shiftEditor.noRounding') : t('shiftEditor.nMinutes', { n })}</option>)}</select></Field>
        <Field label={t('shiftEditor.rounding')} name="roundingMode" error={error}><select id="se-f-mode" value={v.roundingMode} onChange={(e) => set({ roundingMode: e.target.value })} disabled={!canEdit || locked}><option value="NEAREST">{t('shiftEditor.toTheNearest')}</option><option value="UP">{t('shiftEditor.up')}</option><option value="DOWN">{t('shiftEditor.down')}</option></select></Field>
        <label className="check"><input type="checkbox" checked={crosses || v.nightShift} disabled={crosses || !canEdit || locked} onChange={(e) => set({ nightShift: e.target.checked })} />{' '}{t('shiftEditor.nightShift')}</label>
        {id && <Field label={t('shiftEditor.status')} name="status" error={error}><select id="se-f-status" value={v.status} onChange={(e) => set({ status: e.target.value })} disabled={!canEdit}><option value="ACTIVE">{t('shiftEditor.active')}</option><option value="INACTIVE">{t('shiftEditor.inactiveCannotBeNewly')}</option></select></Field>}
        <p className="muted" data-testid="se-summary">{t('shiftEditor.to', { startTime: v.startTime ?? '', endTime: v.endTime ?? '' })}{crosses ? " " + t('shiftEditor.theNextDay') : ''}: {hoursText(length)}{' '}{t('shiftEditor.onSite')}{' '}{hoursText(Math.max(0, length - Number(v.breakMinutes || 0)))}{' '}{t('shiftEditor.paid')}</p>
        <ActionBar><button type="button" className="btn" onClick={close} data-testid="se-close"><Truncate text={t('shiftEditor.close')} /></button>{canEdit && <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="se-save"><Truncate text={busy ? t('shiftEditor.saving') : t('shiftEditor.save')} /></button>}</ActionBar>
      </form>
      {note && <p role="status" className="mdm-banner" data-testid="se-note">{note}</p>}
    </section>
  );
}
