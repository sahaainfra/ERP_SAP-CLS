import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { statusOptions } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { perf } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import { writeParam } from './hrAddress.js';
import './hr-pages.css';

// Goal Setting (HR, part 07.11, FR-02): the goals of the person for the cycle, each with a measure, a target and a weight (together at most 100%). The person writes them and sends them to the manager, who agrees or returns them with a note;
// a goal the manager sets is agreed at once. After agreement the person records the progress. A manager can look at the goals of a person who reports to them.
// P242: the person looked at (`who=`) and the goal being changed (`edit=`) are in the address; what is wrong with a goal is said in a summary before anything is sent (each line moves to its field),
// with the server's refusals, and what was typed stays; a goal is sent only if its weight fits what is left; a progress outside 0-100 is refused on the page; deleting asks first; returning a goal asks
// its reason on the page; one action at a time; "Read on …" (India time).
const TONE = { DRAFT: 'DRAFT', PROPOSED: 'IN_REVIEW', AGREED: 'COMPLETED', RETURNED: 'RETURNED' };
const IDS = { title: 'gs-f-title', measure: 'gs-f-measure', target: 'gs-f-target', weight: 'gs-f-weight' };
const BLANK = { title: '', measure: '', target: '', weight: '20' };
/** What is wrong with a goal before it is saved: a title of at least 3 characters and a whole-number weight from 1 to 100. Returns { field: code }. */
export function checkGoal(v) {
  const out = {};
  if ((v.title ?? '').trim().length < 3) out.title = 'title';
  const w = Number(v.weight);
  if (!Number.isInteger(w) || w < 1 || w > 100) out.weight = 'weight';
  return out;
}
/** A progress the page may send: a whole number from 0 to 100. */
export const progressOk = (x) => { const n = Number(x); return String(x).trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 100; };
const idOf = (k) => { const n = Number(new URLSearchParams(window.location.search).get(k)); return Number.isInteger(n) && n > 0 ? String(n) : ''; };
export default function GoalSettingPage() {
  const t = useT('prf');
  const columns = useMemo(() => [
    { key: 'title', label: t('goal.goal') },
    { key: 'target', label: t('goal.target'), value: row => row.target ?? row.measure },
    { key: 'weight', label: t('my.weight'), type: 'number' },
    { key: 'progress', label: t('goal.progress'), type: 'number', sortable: false, filterable: false },
    { key: 'status', label: t('s.status'), ...statusOptions(TONE, code => t(`goal.st.${code}`)) },
  ], [t]);
  usePageTitle(t('goal.title'));
  const qc = useQueryClient();
  const [who, setWho0] = useState(() => idOf('who'));
  const setWho = (x) => { setWho0(x ? String(x) : ''); writeParam('who', x ? String(x) : ''); setEdit(null); writeParam('edit', ''); };
  const q = useQuery({ queryKey: ['perf', 'goals', who], queryFn: () => perf.goals({ employeeId: who || undefined }), retry: false });
  const [v, setV] = useState(BLANK);
  const [edit, setEdit0] = useState(null);
  const [error, setError] = useState(null); const [rowError, setRowError] = useState(null); const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const [giveBack, setGiveBack] = useState(null);
  const opened = useRef(false);
  const d = q.data;
  const setEdit = (g) => { setEdit0(g); writeParam('edit', g ? String(g.id) : ''); setV(g ? { title: g.title, measure: g.measure ?? '', target: g.target ?? '', weight: String(g.weight) } : BLANK); setError(null); };
  // a reload or a shared link with `edit=` opens that goal again, if it may still be changed
  useEffect(() => { if (!d || opened.current) return; opened.current = true; const id = Number(idOf('edit')); const g = id ? d.goals.find((x) => x.id === id && x.can.edit) : null; if (g) setEdit(g); else writeParam('edit', ''); }, [d]);
  if (q.error?.status === 403) return <NoPermission what={t('goal.title')} permission="hr.perf.own" />;
  const labels = { title: t('goal.goal'), measure: t('goal.measure'), target: t('goal.target'), weight: t('my.weight') };
  const refresh = () => qc.invalidateQueries({ queryKey: ['perf'] });
  /** One action at a time; its result said above the list. Resolves true when the server took it. */
  const act = async (key, fn, done) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key); setRowError(null); setNote(null);
    try { await fn(); if (done) setNote(done); refresh(); return true; } catch (e) { setRowError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const save = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    setNote(null); setRowError(null);
    const local = checkGoal(v);
    if (Object.keys(local).length) { setError({ form: t('goal.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`goal.check.${m}`)])) }); return; }
    const body = { title: v.title.trim(), measure: v.measure.trim() || null, target: v.target.trim() || null, weight: Number(v.weight) };
    busyRef.current = true; setBusy('save'); setError(null);
    try {
      if (edit) await perf.updateGoal(edit.id, { ...body, version: edit.rowVersion }); else await perf.createGoal({ ...body, cycleId: d.cycle.id, employeeId: who ? Number(who) : undefined });
      setNote(t('goal.saved')); setEdit(null); refresh();
    } catch (x) { setError(errorInfo(x)); } finally { busyRef.current = false; setBusy(null); }
  };
  const propose = (g) => {
    if (g.weight > d.weightLeft) { setNote(null); setRowError({ form: t('goal.check.left', { n: d.weightLeft, title: g.title }) }); return; }
    act(`propose-${g.id}`, () => perf.goalAct(g.id, 'propose'), t('goal.sent'));
  };
  const progress = (g, value, input) => {
    if (Number(value) === g.progress) return;
    if (!progressOk(value)) { setNote(null); setRowError({ form: t('goal.check.progress', { title: g.title }) }); input.value = String(g.progress); return; }
    act(`progress-${g.id}`, () => perf.goalAct(g.id, 'progress', { progress: Number(value) }), t('goal.saved'));
  };
  const remove = (g) => { if (window.confirm(t('goal.deleteAsk', { title: g.title }))) act(`delete-${g.id}`, async () => { await perf.removeGoal(g.id); if (edit?.id === g.id) setEdit(null); }, t('goal.deleted')); };
  return (
    <section aria-labelledby="gs-title" data-testid="goals" className="hr-cls hr-workspace">
      <PageHeader id="gs-title" title={t('goal.title')} />
      <div className="mdm-fields no-print"><LookupField id="gs-who" label={t('goal.for')} lookup="hr/employees" value={who} onChange={setWho} hint={t('goal.forHint')} /></div>
      {rowError?.form && !giveBack && <p className="field-error" role="alert" data-testid="gs-error">{rowError.form}{rowError.fields ? ` ${Object.values(rowError.fields).join('; ')}` : ''}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="gs-note">{note}</p>}
      {q.isPending ? <Skeleton label={t('goal.title')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : !d.cycle ? <EmptyState title={t('my.noCycle')} message="" /> : (
        <>
          <p className="muted" data-testid="gs-left">{d.cycle.name} · {t('goal.left', { n: d.weightLeft })}</p>
          <AsOf query={q} t={t} testid="gs-asof" />
          {giveBack && (
            <ReasonPanel title={`${t('goal.giveBack')}: ${giveBack.title}`} label={t('goal.why')} short={t('goal.reasonShort')} go={t('goal.giveBack')} working={t('goal.working')} close={t('act.close')} busy={Boolean(busy)} error={rowError?.form}
              onSend={(why) => act(`return-${giveBack.id}`, () => perf.goalAct(giveBack.id, 'return', { reason: why }), t('goal.returned'))} onClose={() => setGiveBack(null)} testid="gs-reason" />
          )}
          {d.goals.length === 0 ? <div data-testid="gs-none"><EmptyState compact title={t('goal.none')} /></div> : (
            <PlainTable title={t('goal.title')} rows={d.goals} testId="gs-table" actions={t('act.actions')} columns={columns}>
              {(g) => (
                  <tr key={g.id} data-testid="gs-row" data-status={g.status} data-id={g.id}>
                    <th scope="row" data-label={t('goal.goal')}><Truncate text={g.title} />{g.managerNote ? <span className="muted small"> · {g.managerNote}</span> : null}</th><td data-label={t('goal.target')}>{g.target ?? g.measure ?? '—'}</td><td data-label={t('my.weight')}>{g.weight}%</td>
                    <td data-label={t('goal.progress')}>{g.can.progress ? <input type="number" min="0" max="100" step="1" defaultValue={g.progress} aria-label={`${t('goal.progress')} ${g.title}`} disabled={Boolean(busy)} onBlur={(e) => progress(g, e.target.value, e.target)} data-testid="gs-progress" /> : `${g.progress}%`}</td>
                    <td data-label={t('s.status')}><StatusBadge status={TONE[g.status]} label={t(`goal.st.${g.status}`)} /></td>
                    <td data-label={t('act.actions')}><div className="actions-row">
                      {g.can.edit && <button type="button" className="btn btn-small" onClick={() => setEdit(g)} aria-label={`${t('act.edit')}: ${g.title}`} data-testid="gs-edit"><Truncate text={t('act.edit')} /></button>}
                      {g.can.propose && <button type="button" className="btn btn-small btn-primary" disabled={Boolean(busy)} aria-busy={busy === `propose-${g.id}`} onClick={() => propose(g)} data-testid="gs-propose"><Truncate text={busy === `propose-${g.id}` ? t('goal.working') : t('goal.send')} /></button>}
                      {g.can.delete && <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => remove(g)} aria-label={`${t('act.delete')}: ${g.title}`} data-testid="gs-delete">×</button>}
                      {g.can.agree && <button type="button" className="btn btn-small btn-primary" disabled={Boolean(busy)} aria-busy={busy === `agree-${g.id}`} onClick={() => act(`agree-${g.id}`, () => perf.goalAct(g.id, 'agree'), t('goal.agreedNote'))} data-testid="gs-agree"><Truncate text={busy === `agree-${g.id}` ? t('goal.working') : t('goal.agree')} /></button>}
                      {g.can.return && <button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => { setRowError(null); setGiveBack(g); }} data-testid="gs-return"><Truncate text={t('goal.giveBack')} /></button>}
                    </div></td>
                  </tr>)}
            </PlainTable>
          )}
          <form className="mdm-panel mdm-fields" noValidate onSubmit={save} data-testid="gs-form" aria-label={edit ? `${t('act.edit')}: ${edit.title}` : t('goal.add')}>
            <h3>{edit ? `${t('act.edit')}: ${edit.title}` : t('goal.add')}</h3>
            <div className="hr-full" data-testid="gs-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.title, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="gs-summary" /></div>
            <Field label={labels.title} name="title" error={error}><input id={IDS.title} value={v.title} maxLength={150} onChange={(e) => setV({ ...v, title: e.target.value })} required data-testid="gs-title" /></Field>
            <Field label={labels.measure} name="measure" error={error}><input id={IDS.measure} value={v.measure} maxLength={200} onChange={(e) => setV({ ...v, measure: e.target.value })} data-testid="gs-measure" /></Field>
            <Field label={labels.target} name="target" error={error}><input id={IDS.target} value={v.target} maxLength={200} onChange={(e) => setV({ ...v, target: e.target.value })} data-testid="gs-target" /></Field>
            <Field label={`${labels.weight} (%)`} name="weight" error={error} hint={t('goal.left', { n: d.weightLeft })}><input id={IDS.weight} type="number" min="1" max="100" step="1" value={v.weight} onChange={(e) => setV({ ...v, weight: e.target.value })} required data-testid="gs-weight" /></Field>
            <ActionBar>{edit && <button type="button" className="btn" onClick={() => setEdit(null)} data-testid="gs-close"><Truncate text={t('act.close')} /></button>}<button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="gs-save"><Truncate text={busy === 'save' ? t('goal.working') : t('act.save')} /></button></ActionBar>
          </form>
        </>
      )}
      <p className="small hr-links"><Link to="/performance"><Truncate text={t('my.title')} /></Link> · <Link to="/performance/team"><Truncate text={t('team.title')} /></Link></p>
    </section>
  );
}
