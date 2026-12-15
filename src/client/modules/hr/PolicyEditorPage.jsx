import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { DiscussionTab, TimelineTab } from '../../platform/collab/CollabTabs.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { MISSING_MODES, REQ_STATUS, att, dayIST, hoursText } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import FormSummary from './FormSummary.jsx';
import { readAt, shownTab, useAddressTab } from './hrAddress.js';
import './hr-pages.css';

// Policy rules editor (HR, part 07.04, FR-04): the rules of one attendance policy version: late marks (3 lates = half a day), early going, missing punch, comp-off and overtime (who is eligible, the multiplier, the limits).
// The examples under the rules are computed by the server with the rules as they stand in the form, for the shift chosen, so a change is seen before it is sent. A new policy or a new version takes effect from its date only; it goes to
// the HR manager and, when it touches pay, the director. An approved version is read-only; "New version" makes the next one.
// P201: the tab is in the address (`tab=`); the form says what is wrong in a summary at the top before anything is sent, each line a link to its field, with the server's refusals in the same summary, and keeps what
// was typed; a reason of at least 5 characters is asked on the page; an action shows it is working and cannot be pressed twice; the time the policy was read is shown; 44 px targets; the texts in en, hi and te.
const BLANK = () => ({ late: { enabled: true, countPerHalfDay: 3 }, earlyGoing: { enabled: true, graceMinutes: 10, countPerHalfDay: 3 }, missingPunch: { mode: 'REGULARISE' }, compOff: { enabled: false, minMinutes: 240, expiryDays: 60 },
  ot: { enabled: false, multiplier: 2, holidayMultiplier: '', maxPerDayMinutes: 120, maxPerWeekMinutes: 600, eligibleGrades: '', eligibleCategories: [] } });
const CATS = [['PERMANENT', 'people.permanent'], ['CONTRACT', 'people.contract'], ['TRAINEE', 'people.trainee'], ['CONSULTANT', 'people.consultant']];
const num = (v) => (v === '' || v == null ? 0 : Number(v));
const toRules = (r) => ({ late: { enabled: r.late.enabled, countPerHalfDay: num(r.late.countPerHalfDay) }, earlyGoing: { enabled: r.earlyGoing.enabled, graceMinutes: num(r.earlyGoing.graceMinutes), countPerHalfDay: num(r.earlyGoing.countPerHalfDay) }, missingPunch: { mode: r.missingPunch.mode },
  compOff: { enabled: r.compOff.enabled, minMinutes: num(r.compOff.minMinutes), expiryDays: num(r.compOff.expiryDays) },
  ot: { enabled: r.ot.enabled, multiplier: num(r.ot.multiplier), holidayMultiplier: r.ot.holidayMultiplier === '' ? null : Number(r.ot.holidayMultiplier), maxPerDayMinutes: num(r.ot.maxPerDayMinutes), maxPerWeekMinutes: num(r.ot.maxPerWeekMinutes), eligibleGrades: String(r.ot.eligibleGrades).split(',').map((x) => x.trim()).filter(Boolean), eligibleCategories: r.ot.eligibleCategories } });
const fromRules = (r) => ({ ...r, ot: { ...r.ot, holidayMultiplier: r.ot.holidayMultiplier ?? '', eligibleGrades: (r.ot.eligibleGrades ?? []).join(', ') } });
const TABS = [['rules', 'policyEditor.tab.rules'], ['versions', 'policyEditor.tab.versions'], ['approvals', 'offerBuilder.approvals'], ['timeline', 'policyEditor.tab.timeline'], ['discussion', 'policyEditor.tab.discussion']];
const CODE = /^[A-Za-z0-9._-]{2,20}$/;
const RANGES = [['rules.late.countPerHalfDay', 'late', 'countPerHalfDay', 0, 31], ['rules.earlyGoing.graceMinutes', 'earlyGoing', 'graceMinutes', 0, 240], ['rules.earlyGoing.countPerHalfDay', 'earlyGoing', 'countPerHalfDay', 0, 31],
  ['rules.compOff.minMinutes', 'compOff', 'minMinutes', 30, 1440], ['rules.compOff.expiryDays', 'compOff', 'expiryDays', 1, 365], ['rules.ot.multiplier', 'ot', 'multiplier', 1, 5], ['rules.ot.holidayMultiplier', 'ot', 'holidayMultiplier', 1, 5, true],
  ['rules.ot.maxPerDayMinutes', 'ot', 'maxPerDayMinutes', 0, 720], ['rules.ot.maxPerWeekMinutes', 'ot', 'maxPerWeekMinutes', 0, 5000]];
/** What is wrong with a policy before it is sent: a code of 2 to 20 letters, digits, dots, dashes or underscores (a new policy), a name of at least 2 characters, the date it takes effect and each number in its range. Values are [check, min, max]. */
export function checkPolicy(v, isNew) {
  const out = {};
  if (isNew && !CODE.test(v.code.trim())) out.code = ['code'];
  if (v.name.trim().length < 2) out.name = ['name'];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.effectiveFrom)) out.effectiveFrom = ['from'];
  for (const [key, part, field, min, max, optional] of RANGES) {
    const raw = v.rules[part][field];
    if (optional && (raw === '' || raw == null)) continue;
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n) || n < min || n > max) out[key] = ['range', min, max];
  }
  return out;
}
/** The control id of a field of the form, for the summary's links. */
const fid = (name) => `pe-f-${name.replace(/\./g, '-')}`;
const LABEL = { code: 'codeRequired', name: 'nameRequired', effectiveFrom: 'effectiveFrom', 'rules.late.countPerHalfDay': 'lateMarksThatMake', 'rules.earlyGoing.graceMinutes': 'graceBeforeTheEnd', 'rules.earlyGoing.countPerHalfDay': 'earlyGoingMarksThat',
  'rules.compOff.minMinutes': 'minutesWorkedForA', 'rules.compOff.expiryDays': 'validForDays', 'rules.ot.multiplier': 'multiplierForExample2', 'rules.ot.holidayMultiplier': 'multiplierOnAHoliday', 'rules.ot.maxPerDayMinutes': 'atMostADay',
  'rules.ot.maxPerWeekMinutes': 'atMostAWeek', 'rules.ot.eligibleGrades': 'gradesEligibleCommaSeparated', 'rules.missingPunch.mode': 'aMissingPunch', changeNote: 'whatChangedAndWhy' };
const minOf = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const at = (date, startTime, plusMin) => { const t = Date.parse(`${date}T${startTime}:00Z`) + plusMin * 60_000; return new Date(t).toISOString().slice(0, 16); };

export default function PolicyEditorPage() {
  const t = useT('hr');
  const sp = new URLSearchParams(window.location.search);
  const id = Number(sp.get('id')) || null;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['hr', 'policy', id], queryFn: () => att.policies.get(id), enabled: Boolean(id), retry: false });
  usePageTitle(q.data ? `${q.data.code} v${q.data.version}` : t('policyEditor.newPolicy'));
  const [tab0, setTab] = useAddressTab('rules');
  const [v, setV] = useState({ code: '', name: '', effectiveFrom: dayIST(1), changeNote: '', rules: BLANK() });
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [mode, setMode] = useState(null);
  const [reason, setReason] = useState('');
  const [amendFrom, setAmendFrom] = useState(dayIST(30));
  const [busy, setBusy] = useState(false);
  useEffect(() => { const p = q.data; if (p) setV({ code: p.code, name: p.name, effectiveFrom: p.effectiveFrom, changeNote: p.changeNote ?? '', rules: fromRules(p.rules) }); }, [q.data]);
  if (id && q.error?.status === 403) return <NoPermission what={translate('hr', 'people.attendancePolicies')} permission="att.policy.view" />;
  if (id && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (id && q.isPending) return <Skeleton label={t('policyEditor.loadingThePolicy')} rows={6} />;
  const p = q.data;
  const editable = id ? p.can.edit : true;
  const tab = id ? shownTab(tab0, TABS) : 'rules';
  const setRule = (part, patch) => setV((x) => ({ ...x, rules: { ...x.rules, [part]: { ...x.rules[part], ...patch } } }));
  const refresh = () => { qc.invalidateQueries({ queryKey: ['hr'] }); };
  const run = async (fn, done) => { if (busy) return null; setError(null); setNote(null); setBusy(true); try { const out = await fn(); setNote(done); setMode(null); setReason(''); refresh(); return out; } catch (e) { setError(errorInfo(e)); return null; } finally { setBusy(false); } };
  const save = async (submit) => {
    if (busy) return;
    const local = checkPolicy(v, !id);
    if (Object.keys(local).length) { setNote(null); setError({ form: t('newRequisition.fixBeforeSending'), fields: Object.fromEntries(Object.entries(local).map(([k, [m, min, max]]) => [k, t(`policyEditor.check.${m}`, { min, max })])) }); return; }
    setBusy(true); setError(null); setNote(null);
    try {
      const body = { name: v.name.trim(), effectiveFrom: v.effectiveFrom, rules: toRules(v.rules), changeNote: v.changeNote.trim() || null };
      if (id) { await att.policies.update(id, { ...body, version: p.rowVersion }); if (submit) await att.policies.submit(id); setNote(submit ? t('policyEditor.noteSent') : t('policyEditor.noteSaved')); refresh(); } else { const out = await att.policies.create({ ...body, code: v.code.trim(), submit }); navigateTo(`/hr/attendance/policies/policy?id=${out.id}${submit ? '&sent=1' : ''}`, { force: true }); }
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const status = p ? (REQ_STATUS[p.status] ?? ['DRAFT', p.statusLabel]) : null;
  return (
    <section aria-labelledby="pe-title" data-testid="policy-editor" className="hr-cls hr-workspace">
      <p className="hr-back hr-links"><Link to="/hr/attendance/policies"><Truncate text={t('policyEditor.attendancePolicies')} /></Link></p>
      <header className="op-header">
        <PageHeader id="pe-title" title={id ? `${p.code} · ${p.name}` : t('policyEditor.newPolicy')} actions={<>{status && <StatusBadge status={status[0]} label={optionLabel(status[1])} />}{id && <span className="muted">{t('policyEditor.version', { version: p.version ?? '' })}</span>}</>} />
        {id && <dl className="op-figures"><div><dt>{t('policyEditor.effectiveFrom')}</dt><dd data-testid="pe-effective">{formatDate(p.effectiveFrom)}</dd></div><div><dt>{t('policyEditor.touchesPay')}</dt><dd data-testid="pe-band">{p.band === 'PAY_IMPACTING' ? t('policyEditor.yesTheDirectorAlso') : t('policyEditor.no')}</dd></div></dl>}
        {sp.get('sent') === '1' && <p className="mdm-banner" role="status" data-testid="pe-sent">{t('policyEditor.sentForApproval')}</p>}
        {id && <p className="muted small hr-asof" data-testid="pe-asof">{t('requisition.readAt', readAt(q.dataUpdatedAt))}</p>}
        {id && actions()}
      </header>
      {!mode && <div data-testid="pe-error"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [fid(k), LABEL[k] ? t(`policyEditor.${LABEL[k]}`) : k, m])} correlationId={error?.correlationId} correlationLabel={t('newRequisition.correlationId')} testid="pe-summary" /></div>}
      {note && <p role="status" className="mdm-banner" data-testid="pe-note">{note}</p>}
      {id && <div role="tablist" aria-label={t('policyEditor.policySections')} className="op-tabs">{TABS.map(([k]) => <button key={k} type="button" role="tab" id={`pe-tab-${k}`} aria-selected={tab === k} aria-controls={`pe-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={`op-tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)}><Truncate text={t(`policyEditor.tab.${k}`)} /></button>)}</div>}
      <div role="tabpanel" id={`pe-panel-${tab}`} className="op-panel" tabIndex={0}>
        {tab === 'rules' && (
          <>
            <form className="mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} aria-label={t('policyEditor.rules')}>
              {!id && <Field label={t('policyEditor.codeRequired')} name="code" error={error}><input id={fid('code')} value={v.code} maxLength={20} onChange={(e) => setV({ ...v, code: e.target.value })} data-testid="pe-code" /></Field>}
              <Field label={t('policyEditor.nameRequired')} name="name" error={error}><input id={fid('name')} value={v.name} maxLength={80} onChange={(e) => setV({ ...v, name: e.target.value })} disabled={!editable} data-testid="pe-name" /></Field>
              <Field label={t('policyEditor.effectiveFrom')} name="effectiveFrom" error={error} hint={t('policyEditor.fromHint')}><input id={fid('effectiveFrom')} type="date" value={v.effectiveFrom} onChange={(e) => setV({ ...v, effectiveFrom: e.target.value })} disabled={!editable} data-testid="pe-from" /></Field>
              <fieldset><legend>{t('policyEditor.lateComing')}</legend>
                <label className="check"><input type="checkbox" checked={v.rules.late.enabled} disabled={!editable} onChange={(e) => setRule('late', { enabled: e.target.checked })} data-testid="pe-late-on" />{' '}{t('policyEditor.countALateMark')}</label>
                <Field label={t('policyEditor.lateMarksThatMake')} name="rules.late.countPerHalfDay" error={error}><input id={fid('rules.late.countPerHalfDay')} type="number" min="0" max="31" value={v.rules.late.countPerHalfDay} disabled={!editable} onChange={(e) => setRule('late', { countPerHalfDay: e.target.value })} data-testid="pe-late-count" /></Field></fieldset>
              <fieldset><legend>{t('policyEditor.earlyGoing')}</legend>
                <label className="check"><input type="checkbox" checked={v.rules.earlyGoing.enabled} disabled={!editable} onChange={(e) => setRule('earlyGoing', { enabled: e.target.checked })} />{' '}{t('policyEditor.countAnEarlyGoing')}</label>
                <Field label={t('policyEditor.graceBeforeTheEnd')} name="rules.earlyGoing.graceMinutes" error={error}><input id={fid('rules.earlyGoing.graceMinutes')} type="number" min="0" max="240" value={v.rules.earlyGoing.graceMinutes} disabled={!editable} onChange={(e) => setRule('earlyGoing', { graceMinutes: e.target.value })} /></Field>
                <Field label={t('policyEditor.earlyGoingMarksThat')} name="rules.earlyGoing.countPerHalfDay" error={error}><input id={fid('rules.earlyGoing.countPerHalfDay')} type="number" min="0" max="31" value={v.rules.earlyGoing.countPerHalfDay} disabled={!editable} onChange={(e) => setRule('earlyGoing', { countPerHalfDay: e.target.value })} /></Field></fieldset>
              <Field label={t('policyEditor.aMissingPunch')} name="rules.missingPunch.mode" error={error}><select id={fid('rules.missingPunch.mode')} value={v.rules.missingPunch.mode} disabled={!editable} onChange={(e) => setRule('missingPunch', { mode: e.target.value })} data-testid="pe-missing">{MISSING_MODES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
              <fieldset><legend>{t('policyEditor.compOff')}</legend>
                <label className="check"><input type="checkbox" checked={v.rules.compOff.enabled} disabled={!editable} onChange={(e) => setRule('compOff', { enabled: e.target.checked })} />{' '}{t('policyEditor.aDayOffIs')}</label>
                <Field label={t('policyEditor.minutesWorkedForA')} name="rules.compOff.minMinutes" error={error}><input id={fid('rules.compOff.minMinutes')} type="number" min="30" max="1440" value={v.rules.compOff.minMinutes} disabled={!editable} onChange={(e) => setRule('compOff', { minMinutes: e.target.value })} /></Field>
                <Field label={t('policyEditor.validForDays')} name="rules.compOff.expiryDays" error={error}><input id={fid('rules.compOff.expiryDays')} type="number" min="1" max="365" value={v.rules.compOff.expiryDays} disabled={!editable} onChange={(e) => setRule('compOff', { expiryDays: e.target.value })} /></Field></fieldset>
              <fieldset><legend>{t('policyEditor.overtime')}</legend>
                <label className="check"><input type="checkbox" checked={v.rules.ot.enabled} disabled={!editable} onChange={(e) => setRule('ot', { enabled: e.target.checked })} data-testid="pe-ot-on" />{' '}{t('policyEditor.payOvertimeAfterThe')}</label>
                <Field label={t('policyEditor.multiplierForExample2')} name="rules.ot.multiplier" error={error}><input id={fid('rules.ot.multiplier')} type="number" step="0.25" min="1" max="5" value={v.rules.ot.multiplier} disabled={!editable} onChange={(e) => setRule('ot', { multiplier: e.target.value })} data-testid="pe-ot-mult" /></Field>
                <Field label={t('policyEditor.multiplierOnAHoliday')} name="rules.ot.holidayMultiplier" error={error}><input id={fid('rules.ot.holidayMultiplier')} type="number" step="0.25" min="1" max="5" value={v.rules.ot.holidayMultiplier} disabled={!editable} onChange={(e) => setRule('ot', { holidayMultiplier: e.target.value })} /></Field>
                <Field label={t('policyEditor.atMostADay')} name="rules.ot.maxPerDayMinutes" error={error}><input id={fid('rules.ot.maxPerDayMinutes')} type="number" min="0" max="720" value={v.rules.ot.maxPerDayMinutes} disabled={!editable} onChange={(e) => setRule('ot', { maxPerDayMinutes: e.target.value })} data-testid="pe-ot-day" /></Field>
                <Field label={t('policyEditor.atMostAWeek')} name="rules.ot.maxPerWeekMinutes" error={error}><input id={fid('rules.ot.maxPerWeekMinutes')} type="number" min="0" max="5000" value={v.rules.ot.maxPerWeekMinutes} disabled={!editable} onChange={(e) => setRule('ot', { maxPerWeekMinutes: e.target.value })} /></Field>
                <Field label={t('policyEditor.gradesEligibleCommaSeparated')} name="rules.ot.eligibleGrades" error={error}><input id={fid('rules.ot.eligibleGrades')} value={v.rules.ot.eligibleGrades} disabled={!editable} onChange={(e) => setRule('ot', { eligibleGrades: e.target.value })} /></Field>
                <div role="group" aria-label={t('policyEditor.categoriesEligible')}>{CATS.map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={v.rules.ot.eligibleCategories.includes(k)} disabled={!editable} onChange={(e) => setRule('ot', { eligibleCategories: e.target.checked ? [...v.rules.ot.eligibleCategories, k] : v.rules.ot.eligibleCategories.filter((x) => x !== k) })} /> {t(l)}</label>)}</div></fieldset>
              <Field label={t('policyEditor.whatChangedAndWhy')} name="changeNote" error={error}><textarea id={fid('changeNote')} rows="2" value={v.changeNote} disabled={!editable} onChange={(e) => setV({ ...v, changeNote: e.target.value })} data-testid="pe-note-field" /></Field>
              {editable && <ActionBar><button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => save(false)} data-testid="pe-save"><Truncate text={t('policyEditor.saveDraft')} /></button><button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => save(true)} data-testid="pe-send"><Truncate text={busy ? t('policyEditor.saving') : t('policyEditor.sendForApproval')} /></button></ActionBar>}
            </form>
            <Examples rules={v.rules} />
          </>
        )}
        {tab === 'versions' && <Versions p={p} />}
        {tab === 'approvals' && <Approvals p={p} />}
        {tab === 'timeline' && <TimelineTab entity="att_policy" id={p.id} />}
        {tab === 'discussion' && <DiscussionTab entity="att_policy" id={p.id} />}
      </div>
    </section>
  );

  // a render function, not a component: a component made inside the page would be a new one at each render, and the reason box would lose what is typed and its focus
  function actions() {
    const c = p.can;
    return (
      <div data-testid="pe-actions">
        <div className="actions-row">
          {c.withdraw && <button type="button" className="btn" disabled={busy} onClick={() => { setError(null); setMode('withdraw'); }} data-testid="pe-withdraw"><Truncate text={t('policyEditor.withdraw')} /></button>}
          {c.cancel && <button type="button" className="btn" disabled={busy} onClick={() => { setError(null); setMode('cancel'); }} data-testid="pe-cancel"><Truncate text={t('policyEditor.cancel')} /></button>}
          {c.delete && <button type="button" className="btn" disabled={busy} onClick={() => { if (window.confirm(t('policyEditor.deleteConfirm'))) run(() => att.policies.remove(p.id), t('policyEditor.noteDeleted')).then((o) => o !== null && navigateTo('/hr/attendance/policies')); }} data-testid="pe-delete"><Truncate text={t('policyEditor.deleteDraft')} /></button>}
          {c.amend && <button type="button" className="btn" disabled={busy} onClick={() => { setError(null); setMode('amend'); }} data-testid="pe-amend"><Truncate text={t('policyEditor.newVersion')} /></button>}
          {c.print && <a className="btn" href={`/api/v1/hr/att/policies/${p.id}/print`} target="_blank" rel="noreferrer" data-testid="pe-print"><Truncate text={t('policyEditor.print')} /></a>}
        </div>
        {mode && <form className="mdm-panel hr-reason" noValidate data-testid="pe-reason-form" aria-label={t(`policyEditor.mode.${mode}`)} onSubmit={(e) => { e.preventDefault(); if (reason.trim().length < 5) { setError({ fields: { reason: t('requisition.reasonTooShort') } }); return; } if (mode === 'amend') run(() => att.policies.amend(p.id, amendFrom, reason.trim()), t('policyEditor.noteAmended')).then((o) => o && navigateTo(`/hr/attendance/policies/policy?id=${o.id}`, { force: true })); else run(() => (mode === 'withdraw' ? att.policies.withdraw(p.id, reason.trim()) : att.policies.cancel(p.id, reason.trim())), mode === 'withdraw' ? t('requisition.noteWithdrawn') : t('policyEditor.noteCancelled')); }}>
          <h2 className="h3">{t(`policyEditor.mode.${mode}`)}</h2>
          {mode === 'amend' && <Field label={t('policyEditor.theNewVersionTakes')} name="effectiveFrom" error={error}><input type="date" value={amendFrom} onChange={(e) => setAmendFrom(e.target.value)} data-testid="pe-amend-from" /></Field>}
          <Field label={t('policyEditor.reasonRequired')} name="reason" error={error}><textarea rows="2" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="pe-reason" /></Field>
          {error?.form && <p className="field-error" role="alert" data-testid="pe-reason-error">{error.form}</p>}
          <ActionBar><button type="button" className="btn" onClick={() => { setMode(null); setError(null); }} data-testid="pe-reason-close"><Truncate text={t('policyEditor.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="pe-reason-go"><Truncate text={busy ? t('requisition.working') : t('policyEditor.confirm')} /></button></ActionBar></form>}
      </div>
    );
  }
}

/** Examples: scenarios worked out by the server with the rules as they are in the form, on the shift chosen. */
function Examples({ rules }) {
  const tt = useT('hr');
  const shifts = useQuery({ queryKey: ['hr', 'shifts', 'active'], queryFn: att.shifts.active, retry: false });
  const [shiftId, setShiftId] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const shift = shifts.data?.find((s) => String(s.id) === String(shiftId)) ?? shifts.data?.[0];
  const key = JSON.stringify(rules);
  const date = useMemo(() => dayIST(0), []);
  useEffect(() => {
    if (!shift) return undefined;
    const t = setTimeout(async () => {
      const len = shift.lengthMinutes; const st = shift.startTime; const r = toRules(rules);
      const sc = [
        [tt('policyEditor.sc.whole'), 0, len],
        [tt('policyEditor.sc.late'), 25, len],
        [tt('policyEditor.sc.early'), 0, len - 45],
        [tt('policyEditor.sc.more'), 0, len + 180],
        [tt('policyEditor.sc.third'), 25, len, { lateMarksBefore: 2 }],
        [tt('policyEditor.sc.noOut'), 0, null],
        [tt('policyEditor.sc.weeklyOff'), 0, len, { day: 'WEEKLY_OFF' }],
      ];
      try {
        const out = await Promise.all(sc.map(async ([label, inMin, outMin, extra]) => {
          const punchIn = at(date, st, inMin); const punchOut = outMin == null ? null : at(date, st, outMin);
          const res = await att.evaluate({ shiftId: shift.id, rules: r, date, punchIn, punchOut, ...(extra ?? {}) });
          return { label, punchIn, punchOut, res };
        }));
        setRows(out); setError(null);
      } catch (e) { setError(errorInfo(e)); setRows(null); }
    }, 350);
    return () => clearTimeout(t);
  }, [shift?.id, key, date]);
  return (
    <section className="mdm-panel" aria-labelledby="ex-title" data-testid="pe-examples">
      <h2 id="ex-title">{tt('policyEditor.examples')}</h2>
      <Field label={tt('policyEditor.shiftForTheExamples')} name="shift" error={null}><select value={shift?.id ?? ''} onChange={(e) => setShiftId(e.target.value)} data-testid="pe-ex-shift">{(shifts.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.startTime}{' '}{tt('policyEditor.to', { endTime: s.endTime ?? '' })}</option>)}</select></Field>
      {shifts.isSuccess && !shifts.data.length && <EmptyState compact title={tt('policyEditor.makeAShiftFirst')} />}
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {rows && (
        <PlainTable title={tt('policyEditor.examples')} rows={rows} testId="pe-ex-table" columns={[
          { key: 'label', label: tt('policyEditor.whatHappens') },
          { key: 'punchIn', label: tt('policyEditor.punches'), value: row => row.punchIn.slice(11) },
          { key: 'status', label: tt('policyEditor.result'), type: 'status', value: row => row.res.status },
          { key: 'workedMinutes', label: tt('policyEditor.worked'), type: 'number', value: row => row.res.workedMinutes },
          { key: 'marks', label: tt('policyEditor.marks'), sortable: false, filterable: false },
          { key: 'otPaidMinutes', label: tt('policyEditor.overtime'), type: 'number', value: row => row.res.otPaidMinutes },
          { key: 'notes', label: tt('policyEditor.notes'), value: row => row.res.notes.join('; ') },
        ]}>
          {(x) => <tr key={x.label} data-testid="pe-ex-row"><td data-label={tt('policyEditor.whatHappens')}>{x.label}</td><td data-label={tt('policyEditor.punches')}>{x.punchIn.slice(11)}{' '}{tt('policyEditor.to2')}{' '}{x.punchOut ? x.punchOut.slice(11) : tt('policyEditor.none')}</td><td data-label={tt('policyEditor.result')}>{x.res.status.replace(/_/g, ' ').toLowerCase()}</td><td data-label={tt('policyEditor.worked')}>{hoursText(x.res.workedMinutes)}</td>
            <td data-label={tt('policyEditor.marks')}>{[x.res.lateMark && tt('policyEditor.mk.late', { n: x.res.lateMinutes }), x.res.earlyMark && tt('policyEditor.mk.early', { n: x.res.earlyMinutes }), x.res.lateDeduction && tt('policyEditor.mk.halfDay'), x.res.compOff > 0 && tt('policyEditor.mk.compOff', { n: x.res.compOff })].filter(Boolean).join(', ') || '—'}</td>
            <td data-label={tt('policyEditor.overtime')}>{x.res.otPaidMinutes ? `${hoursText(x.res.otPaidMinutes)} × ${x.res.otMultiplier}` : '—'}</td><td data-label={tt('policyEditor.notes')}>{x.res.notes.join('; ') || '—'}</td></tr>}
        </PlainTable>
      )}
      <p className="muted small">{minOf('00:00') === 0 ? tt('policyEditor.workedOutByThe') : ''}</p>
    </section>
  );
}

function Versions({ p }) {
  const t = useT('hr');
  const cmp = useQuery({ queryKey: ['hr', 'policy', p.id, 'compare'], queryFn: () => att.policies.compare(p.id), enabled: p.version > 1, retry: false });
  const changes = useMemo(() => cmp.data?.rows.filter(row => row.changed) ?? [], [cmp.data]);
  return (
    <div data-testid="pe-versions">
      <ol className="mdm-list">{p.versions.map((x) => <li key={x.id}>{x.id === p.id ? <strong>{t('policyEditor.version2', { version: x.version ?? '' })}</strong> : <Link to={`/hr/attendance/policies/policy?id=${x.id}`}><Truncate text={t('policyEditor.version2', { version: x.version ?? '' })} /></Link>}{' '}{t('policyEditor.from', { effectiveFrom: formatDate(x.effectiveFrom) })} · {optionLabel(REQ_STATUS[x.status]?.[1]) ?? x.status}</li>)}</ol>
      {p.version > 1 && (cmp.isPending ? <Skeleton label={t('policyEditor.comparing')} rows={2} /> : cmp.isError ? <ErrorState error={cmp.error} onRetry={cmp.refetch} /> : (
        <PlainTable title={t('policyEditor.comparisonWithTheVersion')} rows={changes} testId="pe-compare" columns={[
          { key: 'field', label: t('policyEditor.rule') },
          { key: 'before', label: t('policyEditor.before') },
          { key: 'after', label: t('policyEditor.thisVersion') },
        ]}>
          {(x) => <tr key={x.field}><td>{x.field}</td><td>{String(x.before ?? '—')}</td><td>{String(x.after ?? '—')}</td></tr>}
        </PlainTable>
      ))}
    </div>
  );
}

function Approvals({ p }) {
  const t = useT('hr');
  const items = (p.history?.approvals ?? []);
  if (!items.length) return <EmptyState compact title={t('policyEditor.nothingSentForApproval')} />;
  return <ol className="mdm-list" data-testid="pe-approvals">{items.map((a, i) => <li key={i}>{formatDateTime(a.at)} · {a.event} · {a.actor}{a.comment ? `: ${a.comment}` : ''}</li>)}</ol>;
}
void api;
