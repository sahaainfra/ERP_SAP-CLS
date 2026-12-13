import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from './api.js';
import { FormErrors, Scroll, check, summary, useAct } from './biParts.jsx';

// Part 27.11: the Scenario Builder (form / wizard, UI v3 §3.3) and the Scenario Comparison (report). The impact is computed by the server on copies
// of the approved forecast, the schedule and the cash forecast (POST /bi/scenarios/preview) — live as the drivers change — and nothing live changes.
// P718: saving checks the name, the project and every driver before sending, in a summary that takes the focus and at the fields, and keeps what
// was typed (the buttons no longer sit disabled with no reason); an edit carries its version (409: Reload); a scenario that does not exist says
// so; the list and the comparison say their scope and units; turning a scenario into an action and sharing it are checked, show their progress
// and say what happened; the comparison's export shows its progress and outcome.

const read = async (path) => (await api.get(path)).data;
const write = async (method, path, body) => (await api[method](path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } })).data;
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/bi/scenarios${p.toString() ? `?${p}` : ''}`);
};
const EMPTY = { name: '', projectId: '', overheadPerDay: '0', drivers: [{ type: 'MATERIAL_PRICE', match: 'steel', pct: '10' }] };
function useDebounced(value, ms = 400) { const [v, setV] = useState(value); useEffect(() => { const h = setTimeout(() => setV(value), ms); return () => clearTimeout(h); }, [value, ms]); return v; }
const numberish = (defs, d) => { const def = defs.find((x) => x.type === d.type); const out = { type: d.type }; for (const f of def?.fields ?? []) { const v = d[f.key]; if (v === '' || v == null) continue; out[f.key] = f.kind === 'number' ? Number(v) : v; } return out; };

function Impact({ r, compact = false }) {
  const t = useT('scn');
  const { money, number, date } = useFormat();
  const inr = (v) => (v == null ? '—' : money(String(v)));
  const sign = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${money(String(v))}`);
  if (!r) return null;
  return <KpiRow testid="scn-impact" label={t('impact')}>
    <KpiTile testid="scn-eac" valueTestid="scn-eac-value" label={t('t.eac')} kind="money" amount={r.cost?.eac} value={inr(r.cost?.eac)} tone={r.cost?.eacDelta > 0 ? 'error' : 'neutral'}>{r.cost ? `${sign(r.cost.eacDelta)} ${t('vsBase')}` : t('noForecast')}</KpiTile>
    <KpiTile label={t('t.margin')} kind="money" amount={r.cost?.margin} value={inr(r.cost?.margin)} tone={r.cost?.marginDelta < 0 ? 'warning' : 'neutral'}>{r.cost ? sign(r.cost.marginDelta) : null}</KpiTile>
    <KpiTile testid="scn-finish" label={t('t.finish')} kind="time" value={r.schedule?.finish ? date(r.schedule.finish) : '—'} tone={r.schedule?.shiftDays > 0 ? 'warning' : 'neutral'}>{r.schedule?.finish ? t('later', { n: number(String(r.schedule.shiftDays), { decimals: 0 }) }) : t('noSchedule')}</KpiTile>
    {!compact && <KpiTile testid="scn-cash" label={t('t.cash')} kind="money" amount={r.cash?.lowest} value={inr(r.cash?.lowest)} tone={r.cash?.weeksBelowFloor?.length ? 'error' : 'neutral'}>{r.cash ? `${sign(r.cash.lowestDelta)} · ${r.cash.weeksBelowFloor.length ? t('belowFloor', { n: r.cash.weeksBelowFloor.length }) : t('aboveFloor')}` : t('noCash')}</KpiTile>}
  </KpiRow>;
}

function Builder({ projects, defs, can }) {
  const t = useT('scn'); const tf = useT('fin');
  const { money } = useFormat();
  const search = useSearch();
  const editId = search.get('id');
  const save = useAct();
  const existing = useQuery({ queryKey: ['bi', 'scenario', editId], queryFn: () => read(`/bi/scenarios/${editId}`), enabled: Boolean(editId), retry: false });
  const [form, setForm] = useState(EMPTY);
  const [step, setStep] = useState(1);
  useEffect(() => { if (existing.data) setForm({ name: existing.data.name, projectId: String(existing.data.projectId), overheadPerDay: String(existing.data.overheadPerDay ?? 0), drivers: existing.data.drivers.map((d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, String(v)]))) }); }, [existing.data]);
  const body = { projectId: Number(form.projectId), overheadPerDay: Number(form.overheadPerDay || 0), drivers: form.drivers.map((d) => numberish(defs, d)) };
  // the same rules as the server (inline validation): a driver is complete when every required field is filled and every number is in range
  const invalid = form.drivers.flatMap((d, i) => (defs.find((x) => x.type === d.type)?.fields ?? []).filter((f) => {
    const v = d[f.key]; if (v === '' || v == null) return f.required;
    return f.kind === 'number' && (Number.isNaN(Number(v)) || Number(v) < f.min || Number(v) > f.max);
  }).map((f) => `drivers.${i}.${f.key}`));
  const live = useDebounced(JSON.stringify(body));
  const preview = useQuery({ queryKey: ['bi', 'scn-preview', live], queryFn: () => api.post('/bi/scenarios/preview', JSON.parse(live)).then((r) => r.data), enabled: JSON.parse(live).projectId > 0 && live === JSON.stringify(body) && form.drivers.length > 0 && !invalid.length, retry: false, placeholderData: (p) => p });
  const labels = { name: t('f.name'), projectId: t('f.project'), overheadPerDay: t('f.overhead'), drivers: t('step.2'), ...Object.fromEntries(form.drivers.flatMap((d, i) => (defs.find((x) => x.type === d.type)?.fields ?? []).map((f) => [`drivers.${i}.${f.key}`, `${t('driver', { n: i + 1 })}, ${t(`k.${f.key}`)}`]))) };
  const store = async (saved) => {
    const overhead = Number(form.overheadPerDay || 0);
    const problems = {
      name: !(form.name.trim().length >= 3 && form.name.trim().length <= 120) && t('v.name'),
      projectId: !form.projectId && t('v.project'),
      overheadPerDay: (Number.isNaN(overhead) || overhead < 0) && t('v.overhead'),
      ...Object.fromEntries(invalid.map((k) => [k, t('invalid')])),
    };
    if (!check(save.setError, problems, summary(tf))) { const first = Object.entries(problems).find(([, v]) => v)?.[0]; setStep(first === 'name' || first === 'projectId' || first === 'overheadPerDay' ? 1 : 2); return; }
    const res = await save.go(() => (editId && existing.data ? write('patch', `/bi/scenarios/${editId}`, { name: form.name.trim(), drivers: body.drivers, overheadPerDay: body.overheadPerDay, save: saved, rowVersion: existing.data.rowVersion })
      : write('post', '/bi/scenarios', { name: form.name.trim(), ...body, save: saved })));
    if (res) go({ tab: 'saved', id: res.id, saved: saved ? 'saved' : 'draft' });
  };
  const setDriver = (i, patch) => setForm({ ...form, drivers: form.drivers.map((d, k) => (k === i ? { ...d, ...patch } : d)) });
  const fieldErrors = { ...Object.fromEntries((preview.error?.details ?? []).map((d) => [d.field, d.message])), ...(save.error?.fields ?? {}) };
  if (editId && existing.isPending) return <Skeleton label={t('tab.builder')} rows={6} />;
  if (editId && existing.error?.status === 404) return <EmptyState title={t('missing')} message={t('missingBody')} action={<button type="button" className="btn" onClick={() => go({ id: '' })} data-testid="scn-new">{t('newOne')}</button>} />;
  return <form data-testid="scn-builder" noValidate aria-label={t('tab.builder')} onSubmit={(e) => { e.preventDefault(); store(true); }}>
    {!can.create && <p className="muted" role="note" data-testid="scn-readonly">{t('readOnly')}</p>}
    <FormErrors error={save.error} labels={labels} testid="scn-errors" action={save.error?.status === 409 ? <button type="button" className="btn" onClick={() => { save.reload(); }} data-testid="scn-reload">{t('reload')}</button> : null} />
    <ol className="tabs scn-steps" aria-label={t('steps')} data-testid="scn-steps">
      {[1, 2, 3].map((n) => <li key={n}><button type="button" className={`btn${step === n ? ' btn-primary' : ''}`} aria-current={step === n ? 'step' : undefined} onClick={() => setStep(n)}>{n}. {t(`step.${n}`)}</button></li>)}
    </ol>
    {step === 1 && <Card title={t('step.1')} testid="scn-scope">
      <Field name="name" label={t('f.name')} required error={save.error} hint={t('u.name')}><input id="scn-name" name="name" maxLength={120} autoComplete="off" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="scn-name" /></Field>
      <Field name="projectId" label={t('f.project')} required error={save.error} hint={projects.length ? undefined : t('u.noProjects')}><select id="scn-project" name="projectId" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} data-testid="scn-project"><option value="">{t('f.choose')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
      <Field name="overheadPerDay" label={t('f.overhead')} hint={t('f.overheadHint')} error={save.error}><input id="scn-overhead" name="overheadPerDay" type="text" inputMode="decimal" autoComplete="off" value={form.overheadPerDay} onChange={(e) => setForm({ ...form, overheadPerDay: e.target.value })} data-testid="scn-overhead" /></Field>
      <button type="button" className="btn btn-primary" onClick={() => setStep(2)} data-testid="scn-next-1">{t('next')}</button>
    </Card>}
    {step === 2 && <Card title={t('step.2')} subtitle={t('driversHint')} testid="scn-drivers">
      {form.drivers.map((d, i) => { const def = defs.find((x) => x.type === d.type); return <fieldset key={i} className="scn-driver" data-testid="scn-driver">
        <legend className="sr-only">{t('driver', { n: i + 1 })}</legend>
        <Field name={`scn-d${i}-type`} label={t('f.driver')}><select value={d.type} onChange={(e) => setDriver(i, { type: e.target.value })}>{defs.map((x) => <option key={x.type} value={x.type}>{t(`d.${x.type}`)}</option>)}</select></Field>
        {(def?.fields ?? []).map((f) => <Field key={f.key} name={`scn-d${i}-${f.key}`} label={`${t(`k.${f.key}`)}${f.required ? ' *' : ''}`} error={fieldErrors[`drivers.${i}.${f.key}`] ?? (save.error && invalid.includes(`drivers.${i}.${f.key}`) ? t('invalid') : undefined)} hint={f.kind === 'number' ? `${f.min} – ${f.max}` : f.required ? t('u.required') : undefined}>
          {f.kind === 'number' ? <input name={`drivers.${i}.${f.key}`} type="text" inputMode="decimal" autoComplete="off" aria-invalid={fieldErrors[`drivers.${i}.${f.key}`] || (save.error && invalid.includes(`drivers.${i}.${f.key}`)) ? true : undefined} value={d[f.key] ?? ''} onChange={(e) => setDriver(i, { [f.key]: e.target.value })} />
            : <input name={`drivers.${i}.${f.key}`} type="text" maxLength={60} autoComplete="off" value={d[f.key] ?? ''} onChange={(e) => setDriver(i, { [f.key]: e.target.value })} />}
        </Field>)}
        {form.drivers.length > 1 && <button type="button" className="btn" aria-label={t('removeOf', { n: i + 1 })} onClick={() => setForm({ ...form, drivers: form.drivers.filter((_, k) => k !== i) })}>{t('remove')}</button>}
      </fieldset>; })}
      <div className="actions-row"><button type="button" className="btn" onClick={() => setForm({ ...form, drivers: [...form.drivers, { type: 'SCHEDULE_DELAY', days: '5' }] })} data-testid="scn-add">{t('add')}</button>
        <button type="button" className="btn btn-primary" onClick={() => setStep(3)}>{t('next')}</button></div>
    </Card>}
    {step === 3 && <Card title={t('step.3')} subtitle={preview.data?.method} testid="scn-results">
      {preview.isPending && form.projectId ? <Skeleton label={t('impact')} rows={4} /> : preview.data && <>
        {preview.data.cost && <><h3>{t('r.cost')}</h3><p className="muted small">{t('source')}: {preview.data.cost.source}</p>
          <div className="table-scroll"><table className="data-table" data-testid="scn-lines"><thead><tr><th>{t('r.line')}</th><th className="num">{t('r.base')}</th><th className="num">{t('r.change')}</th><th className="num">{t('r.scenario')}</th></tr></thead>
            <tbody>{preview.data.cost.lines.map((l) => <tr key={l.label}><td data-label={t('r.line')}>{l.label}</td><td data-label={t('r.base')} className="num">{money(String(l.baseEac))}</td><td data-label={t('r.change')} className="num">{money(String(l.delta))}</td><td data-label={t('r.scenario')} className="num">{money(String(l.eac))}</td></tr>)}</tbody></table></div></>}
        <ul className="wd-todo" data-testid="scn-effects">{preview.data.effects.map((e, k) => <li key={k}>{t(`d.${e.driver}`)}: {e.why}{e.amount ? ` → ${money(String(e.amount))}` : ''}</li>)}</ul>
        {preview.data.cash && <Chart type="line" title={t('r.cash')} exportName="scenario-cash" data={{ categories: preview.data.cash.series.map((s) => s.week.slice(5)), unit: '₹', series: [{ name: t('r.base'), values: preview.data.cash.series.map((s) => s.base) }, { name: t('r.scenario'), values: preview.data.cash.series.map((s) => s.scenario) }] }} />}
      </>}
    </Card>}
    {preview.error && !Object.keys(fieldErrors).length && <ErrorState error={preview.error} />}
    <div className="scn-sticky" data-testid="scn-sticky">
      <Impact r={preview.data} compact />
      <div className="actions-row">
        {can.create && <button type="button" className="btn" onClick={() => store(false)} disabled={save.busy} data-testid="scn-draft">{t('saveDraft')}</button>}
        {can.create && <button type="submit" className="btn btn-primary" disabled={save.busy} aria-busy={save.busy || undefined} data-testid="scn-save">{save.busy ? t('saving') : t('save')}</button>}
        <button type="button" className="btn" onClick={() => { if (window.confirm(t('confirmCancel'))) { setForm(EMPTY); setStep(1); go({ id: '' }); } }}>{t('cancel')}</button>
      </div>
    </div>
  </form>;
}

function Record({ one, id }) {
  const t = useT('scn'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const savedAs = useSearch().get('saved');
  const conv = useAct(); const shr = useAct();
  const [action, setAction] = useState({ kind: 'TASK', assignee: '', note: '' });
  const [shareTo, setShareTo] = useState((one.sharedWith ?? []).join(', '));
  const [note, setNote] = useState(null);
  const convert = async (e) => {
    e.preventDefault(); setNote(null);
    const problems = { assignee: !action.assignee.trim() && t('v.assignee'), note: !(action.note.trim().length >= 5 && action.note.length <= 1000) && t('v.note') };
    if (!check(conv.setError, problems, summary(tf))) return;
    if (await conv.go(() => write('post', `/bi/scenarios/${id}/actions`, { kind: action.kind, assignee: action.assignee.trim(), note: action.note.trim() }))) { setNote(t('converted', { kind: t(`a.${action.kind}`), who: action.assignee.trim() })); setAction({ kind: 'TASK', assignee: '', note: '' }); }
  };
  const share = async () => {
    setNote(null);
    const users = shareTo.split(',').map((x) => x.trim()).filter(Boolean);
    if (!check(shr.setError, { users: users.length > 50 && t('v.share') }, summary(tf))) return;
    if (await shr.go(() => write('put', `/bi/scenarios/${id}/share`, { users }))) setNote(users.length ? t('shared', { n: users.length }) : t('unshared'));
  };
  return <Card title={`${one.docNo} · ${one.name}`} subtitle={`${one.project ?? ''} · ${t(`st.${one.status}`)}`} testid="scn-record" menu={<button type="button" className="btn" onClick={() => go({ id: '', saved: '' })} data-testid="scn-back">{t('back')}</button>}>
    {savedAs && <p role="status" data-testid="scn-stored">{t(savedAs === 'draft' ? 'storedDraft' : 'stored', { doc: one.docNo })}</p>}
    {note && <p role="status" data-testid="scn-done">{note}</p>}
    <Impact r={one.results} />
    <p className="muted small" data-testid="scn-method">{one.results?.method} {t('computedAt', { at: dateTime(one.computedAt) })} {t('units')}</p>
    <div className="actions-row">{one.can.edit && <Link to={`/bi/scenarios?tab=builder&id=${one.id}`} data-testid="scn-edit">{t('edit')}</Link>}</div>
    {one.can.share && <div className="actions-row">
      <FormErrors error={shr.error} labels={{ users: t('shareWith') }} testid="scn-share-errors" />
      <Field name="users" label={t('shareWith')} hint={t('shareHint')} error={shr.error}><input id="scn-share-to" name="users" autoComplete="off" value={shareTo} onChange={(e) => setShareTo(e.target.value)} data-testid="scn-share-to" /></Field>
      <button type="button" className="btn" onClick={share} disabled={shr.busy} aria-busy={shr.busy || undefined} data-testid="scn-share">{shr.busy ? t('saving') : t('share')}</button></div>}
    {one.can.convert ? <form data-testid="scn-convert" className="form-grid" noValidate aria-label={t('a.kind')} onSubmit={convert}>
      <FormErrors error={conv.error} labels={{ assignee: t('a.assignee'), note: t('a.note') }} testid="scn-convert-errors" />
      <Field name="kind" label={t('a.kind')}><select id="scn-kind" name="kind" value={action.kind} onChange={(e) => setAction({ ...action, kind: e.target.value })}><option value="TASK">{t('a.TASK')}</option><option value="ASSUMPTION">{t('a.ASSUMPTION')}</option></select></Field>
      <Field name="assignee" label={t('a.assignee')} required error={conv.error} hint={t('u.assignee')}><input id="scn-assignee" name="assignee" autoComplete="off" value={action.assignee} onChange={(e) => setAction({ ...action, assignee: e.target.value })} data-testid="scn-assignee" /></Field>
      <Field name="note" label={t('a.note')} required error={conv.error} hint={t('u.note')}><textarea id="scn-note" name="note" maxLength={1000} value={action.note} onChange={(e) => setAction({ ...action, note: e.target.value })} data-testid="scn-note" /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={conv.busy} aria-busy={conv.busy || undefined} data-testid="scn-convert-submit">{conv.busy ? t('saving') : t('a.submit')}</button></div>
    </form> : one.status !== 'SAVED' ? <p className="muted small" data-testid="scn-convert-later">{t('convertLater')}</p> : null}
    {one.actions.length > 0 && <ul className="wd-todo" data-testid="scn-actions">{one.actions.map((a, k) => <li key={k}>{t(`a.${a.kind}`)} · {a.assignee} · <Link to={`/tasks?open=${a.taskId}`}>{t('a.task')}</Link></li>)}</ul>}
  </Card>;
}

function Saved() {
  const t = useT('scn');
  const { money } = useFormat();
  const search = useSearch();
  const id = search.get('id');
  const q = useQuery({ queryKey: ['bi', 'scenarios'], queryFn: () => read('/bi/scenarios'), retry: false });
  const one = useQuery({ queryKey: ['bi', 'scenario', id], queryFn: () => read(`/bi/scenarios/${id}`), enabled: Boolean(id), retry: false });
  const [pick, setPick] = useState([]);
  if (q.isPending) return <Skeleton label={t('tab.saved')} rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const sign = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${money(String(v))}`);
  const rows = q.data.rows;
  const total = rows.reduce((a, s) => a + (s.summary.eacDelta ?? 0), 0);
  return <>
    {id && one.isPending && <Skeleton label={t('tab.saved')} rows={3} />}
    {id && one.error?.status === 404 && <EmptyState title={t('missing')} message={t('missingBody')} action={<button type="button" className="btn" onClick={() => go({ id: '' })} data-testid="scn-missing-back">{t('back')}</button>} />}
    {id && one.error && one.error.status !== 404 && <ErrorState error={one.error} onRetry={one.refetch} />}
    {id && one.data && <Record key={one.data.id} one={one.data} id={id} />}
    {!rows.length ? <EmptyState title={t('empty')} message={t('emptyBody')} action={<button type="button" className="btn btn-primary" onClick={() => go({ tab: 'builder' })}>{t('tab.builder')}</button>} /> : <>
      <p className="muted" data-testid="scn-scope">{t('listScope', { n: rows.length, total: q.data.total })}</p>
      <div className="actions-row"><button type="button" className="btn" disabled={pick.length < 2} onClick={() => go({ tab: 'compare', ids: pick.join(','), id: '' })} data-testid="scn-compare">{t('compareN', { n: pick.length })}</button>{pick.length < 2 && <span className="muted small">{t('pickTwoHint')}</span>}</div>
      <Scroll label={t('tab.saved')}><table className="data-table" data-testid="scn-list">
        <caption className="sr-only">{t('tab.saved')}</caption>
        <thead><tr><th scope="col"><span className="sr-only">{t('pick')}</span></th><th scope="col">{t('r.scenario')}</th><th scope="col">{t('f.project')}</th><th scope="col" className="num">{t('t.eacChange')}</th><th scope="col" className="num">{t('t.finish')}</th><th scope="col">{t('status')}</th></tr></thead>
        <tbody>{rows.map((s) => <tr key={s.id} data-testid="scn-row" data-status={s.status} aria-current={String(s.id) === id ? 'true' : undefined}>
          <td data-label={t('pick')}><label className="check"><input type="checkbox" aria-label={t('pickOne', { name: `${s.docNo} ${s.name}` })} checked={pick.includes(s.id)} onChange={(e) => setPick(e.target.checked ? [...pick, s.id].slice(-6) : pick.filter((x) => x !== s.id))} /></label></td>
          <td data-label={t('r.scenario')}><Link to={`/bi/scenarios?tab=saved&id=${s.id}`}>{s.docNo}</Link> {s.name}</td><td data-label={t('f.project')}>{s.project}</td>
          <td data-label={t('t.eacChange')} className="num">{sign(s.summary.eacDelta)}</td><td data-label={t('t.finish')} className="num">{s.summary.finishDeltaDays == null ? '—' : t('later', { n: s.summary.finishDeltaDays })}</td>
          <td data-label={t('status')}><StatusBadge status={s.status === 'SAVED' ? 'APPROVED' : s.status === 'DRAFT' ? 'DRAFT' : 'CANCELLED'} label={t(`st.${s.status}`)} size="sm" /></td>
        </tr>)}</tbody>
        <tfoot><tr data-testid="scn-total"><th scope="row" colSpan={3}>{t('listTotal', { n: rows.length })}</th><td className="num">{sign(total)}</td><td colSpan={2} className="small muted">{t('listTotalBody')}</td></tr></tfoot>
      </table></Scroll></>}
  </>;
}

function Compare() {
  const t = useT('scn');
  const { money, date } = useFormat();
  const ids = useSearch().get('ids') ?? '';
  const q = useQuery({ queryKey: ['bi', 'scn-compare', ids], queryFn: () => read(`/bi/scenarios/compare?ids=${ids}`), enabled: /^\d+(,\d+)+$/.test(ids), retry: false });
  const [format, setFormat] = useState('xlsx');
  const dl = useAct(); const [exported, setExported] = useState(null);
  if (!/^\d+(,\d+)+$/.test(ids)) return <EmptyState title={t('pickTwo')} message={t('pickTwoBody')} action={<button type="button" className="btn" onClick={() => go({ tab: 'saved' })} data-testid="scn-to-saved">{t('tab.saved')}</button>} />;
  if (q.isPending) return <Skeleton label={t('tab.compare')} rows={5} />;
  if (q.error?.status === 404) return <EmptyState title={t('compareMissing')} message={t('compareMissingBody')} action={<button type="button" className="btn" onClick={() => go({ tab: 'saved', ids: '' })} data-testid="scn-to-saved">{t('tab.saved')}</button>} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const c = q.data; const inr = (v) => (v == null ? '—' : money(String(v)));
  const download = async () => { setExported(null); if (await dl.go(() => downloadReport(`/api/v1/bi/scenarios/compare/export?ids=${ids}&format=${format}`, `scenario-comparison.${format}`).then(() => true))) setExported(t('exported', { n: c.scenarios.length, format: format.toUpperCase() })); };
  const chart = { categories: c.scenarios.map((s) => s.docNo), unit: '₹', series: [{ name: t('r.change'), values: c.scenarios.map((s) => s.cost?.eacDelta ?? 0) }] };
  const rows = [['t.eac', (s) => inr(s.cost?.eac), inr(c.base?.eac)], ['t.margin', (s) => inr(s.cost?.margin), inr(c.base?.margin)], ['t.finish', (s) => (s.schedule?.finish ? date(s.schedule.finish) : '—'), c.base?.finish ? date(c.base.finish) : '—'],
    ['t.cash', (s) => inr(s.cash?.lowest), inr(c.base?.lowest)]];
  const projects = [...new Set(c.scenarios.map((s) => s.project).filter(Boolean))];
  return <>
    <p className="muted" data-testid="scn-compare-scope">{t('compareScope', { n: c.scenarios.length, projects: projects.join(', ') || '—' })}</p>
    <div className="actions-row"><label className="sr-only" htmlFor="scn-format">{t('format')}</label><select id="scn-format" value={format} onChange={(e) => setFormat(e.target.value)}>{['xlsx', 'csv', 'pdf'].map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select>
      <button type="button" className="btn" onClick={download} disabled={dl.busy} aria-busy={dl.busy || undefined} data-testid="scn-export">{dl.busy ? t('exporting') : t('export')}</button></div>
    {exported && <p role="status" data-testid="scn-exported">{exported}</p>}
    <FormErrors error={dl.error} labels={{}} testid="scn-export-errors" />
    {!c.sameProject && <p className="muted" role="note">{t('differentProjects')}</p>}
    <Card title={t('c.eacChange')} testid="scn-compare-chart"><Chart type="bar" data={chart} title={t('c.eacChange')} exportName="scenario-eac-change" /></Card>
    <Scroll label={t('compareTitle')}><table className="data-table" data-testid="scn-compare-table">
      <caption className="sr-only">{t('compareTitle')}</caption>
      <thead><tr><th scope="col">{t('c.figure')}</th><th scope="col" className="num">{t('r.base')}</th>{c.scenarios.map((s) => <th key={s.id} scope="col" className="num">{s.docNo}<br /><span className="muted small">{s.name}</span></th>)}</tr></thead>
      <tbody>{rows.map(([k, fn, base]) => <tr key={k}><th scope="row">{t(k)}</th><td data-label={t('r.base')} className="num">{base}</td>{c.scenarios.map((s) => <td key={s.id} data-label={s.docNo} className="num">{fn(s)}</td>)}</tr>)}
        <tr data-testid="scn-compare-change"><th scope="row">{t('t.eacChange')}</th><td className="num">—</td>{c.scenarios.map((s) => <td key={s.id} data-label={s.docNo} className="num">{s.cost ? `${s.cost.eacDelta > 0 ? '+' : ''}${inr(s.cost.eacDelta)}` : '—'}</td>)}</tr>
        <tr><th scope="row">{t('c.drivers')}</th><td />{c.scenarios.map((s) => <td key={s.id} data-label={s.docNo} className="small">{s.drivers.map((d) => t(`d.${d.type}`)).join(', ')}</td>)}</tr></tbody>
    </table></Scroll>
  </>;
}

export function ScenarioBuilder() {
  const t = useT('scn');
  const search = useSearch();
  const tab = ['saved', 'compare'].includes(search.get('tab')) ? search.get('tab') : 'builder';
  usePageTitle(t('title'));
  const defs = useQuery({ queryKey: ['bi', 'scn-drivers'], queryFn: () => read('/bi/scenarios/drivers'), retry: false });
  if (defs.error?.status === 403) return <NoPermission what={t('noPermission')} permission="bi.scenario.view" />;
  if (defs.isPending) return <section><PageHeader title={t('title')} /><Skeleton label={t('title')} rows={6} /></section>;
  if (defs.error) return <section><PageHeader title={t('title')} /><ErrorState error={defs.error} onRetry={defs.refetch} /></section>;
  return <section aria-labelledby="scn-h" className="fin-page fin-masters bi-scn" data-testid="bi-scenarios" data-tab={tab}>
    <PageHeader id="scn-h" title={tab === 'compare' ? t('compareTitle') : t('title')} subtitle={t('subtitle')} />
    <div role="tablist" aria-label={t('title')} className="tabs" data-testid="scn-tabs">
      {['builder', 'saved', 'compare'].map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} data-tab={k} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => go({ tab: k === 'builder' ? '' : k, id: '', saved: '' })}>{t(`tab.${k}`)}</button>)}
    </div>
    {tab === 'builder' && <Builder projects={defs.data.projects} defs={defs.data.drivers} can={defs.data.can} />}
    {tab === 'saved' && <Saved />}
    {tab === 'compare' && <Compare />}
  </section>;
}
