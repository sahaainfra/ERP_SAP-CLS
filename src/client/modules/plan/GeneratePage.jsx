import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { pl } from './api.js';
import { checkGenerate } from './checks.js';
import { SchedulePicker, useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Generate Activities from Template (part 13.01, FR-03): a template in force repeated per WBS node or per location (a floor cycle: shuttering, reinforcement, concreting, curing, deshuttering), with its links and the chain from one floor to the next,
// or one activity per WBS node that carries BOQ quantities, with its BOQ lines; the server shows what it will make before it makes it, and an activity already there is skipped.
// P370: the schedule in the address (a reload, a shared link and Back return to it; the activities lead here with it); the schedule read in India time with Refresh; what to make checked before the
// preview (a template, at least one WBS node or location, a duration of 0 to 3650 days, a prefix of up to 10 letters, digits, dot, dash or underscore) in a summary linked to the field with the values
// kept (Preview was greyed out without saying why); the WBS and location pickers 44 px in labelled groups with the WBS level as indent from the design tokens; the preview a labelled table with the code
// as the row header; Generate asked first with how many it makes and links, saying it is working and sent once, the activities linked after; 44 px targets. The rows, the links, the chain and what is
// skipped stay the server's; generated links feed its CPM pass (lags, the calendar's holidays, loops refused).
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { mode: 'pg-mode-TEMPLATE', templateId: 'pg-template', wbsId: 'pg-wbs', wbsIds: 'pg-wbs-pick-0', locationIds: 'pg-loc-pick-0', duration: 'pg-duration', prefix: 'pg-prefix', chain: 'pg-chain' };
export default function GeneratePage() {
  const t = useT('plan');
  usePageTitle(t('gen.title'));
  const sp = useSearch();
  const [projectId, setProjectId] = useState(null); const [scheduleId, setSchedule0] = useState(Number(sp.get('scheduleId')) || null);
  const setScheduleId = (v) => { setSchedule0(v); writeParam('scheduleId', v ? String(v) : '', ''); };
  const [f, setF] = useState({ mode: 'TEMPLATE', templateId: '', wbsIds: [], locationIds: [], wbsId: '', chain: true, duration: '5', prefix: '' });
  const [preview, setPreview] = useState(null);
  const act = useAct('plan'); const { error, note, busy } = act;
  const sq = useQuery({ queryKey: ['plan', 'schedule', scheduleId], queryFn: () => pl.schedule(scheduleId), enabled: Boolean(scheduleId), retry: false });
  const pid = projectId ?? sq.data?.projectId ?? null;
  const oq = useQuery({ queryKey: ['plan', 'options', pid], queryFn: () => pl.options(pid), enabled: Boolean(pid), retry: false });
  const tpl = oq.data?.templates.find((x) => x.id === Number(f.templateId));
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setPreview(null); };
  const toggle = (k, id) => set(k, f[k].includes(id) ? f[k].filter((x) => x !== id) : [...f[k], id]);
  const body = () => ({ mode: f.mode, templateId: f.templateId ? Number(f.templateId) : null, wbsIds: f.wbsIds, locationIds: f.locationIds, wbsId: f.wbsId ? Number(f.wbsId) : null, chain: f.chain, duration: Number(f.duration || 0), prefix: f.prefix.trim() });
  const label = { mode: t('gen.mode'), templateId: t('gen.template'), wbsId: t('gen.underWbs'), wbsIds: f.mode === 'BOQ' ? t('gen.wbsBoq') : t('gen.wbsTargets'), locationIds: t('gen.locTargets'), duration: t('gen.duration'), prefix: t('gen.prefix'), chain: t('gen.chain') };
  const show = async (e) => {
    e.preventDefault(); setPreview(null); act.setNote(null);
    const bad = checkGenerate(f, f.mode === 'TEMPLATE' ? tpl?.target : null); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const p = await act.run('preview', () => pl.preview(scheduleId, body()), null);
    if (p && p !== true) setPreview(p);
  };
  const make = async () => {
    if (!act.ask(t('gen.ask', { c: preview.create, l: preview.links.length, no: sq.data?.docNo ?? '' }))) return;
    const r = await act.run('make', () => pl.generate(scheduleId, body()), null);
    if (r && r !== true) { act.setNote(t('gen.done', { c: r.created, l: r.linked, s: r.skipped })); setPreview(null); }
  };
  const editable = sq.data && sq.data.can.edit;
  return (
    <section aria-labelledby="pg-h" data-testid="plan-generate" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="pg-h" title={t('gen.title')} />
      <form className="mdm-panel pl-params" onSubmit={(e) => e.preventDefault()} aria-label={t('f.schedule')}>
        <SchedulePicker projectId={pid} scheduleId={scheduleId} onProject={(v) => { setProjectId(v); setScheduleId(null); setPreview(null); }} onSchedule={(v) => { setScheduleId(v); setPreview(null); }} editableOnly testId="pg" />
      </form>
      {!scheduleId && <p className="muted hr-links" data-testid="pg-choose">{t('gen.choose')} <Link to="/plan/schedules">{t('sch.title')}</Link></p>}
      {scheduleId && (sq.isPending || (pid && oq.isPending)) && <Skeleton label={t('gen.title')} rows={4} />}
      {sq.isError && <ErrorState error={sq.error} onRetry={sq.refetch} />}
      {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
      {sq.data && <AsOf query={sq} t={t} testid="pg-asof" />}
      {sq.data && !editable && <p className="field-error" role="alert" data-testid="pg-locked">{t('gen.locked')} <Link to={`/plan/activities?scheduleId=${scheduleId}`}>{t('act.title')}</Link></p>}
      {note && <p className="mdm-banner hr-links" role="status" data-testid="pg-note">{note} <Link to={`/plan/activities?scheduleId=${scheduleId}`} data-testid="pg-open">{t('act.title')}</Link></p>}
      {editable && oq.data && (
        <form className="mdm-panel pl-params" onSubmit={show} data-testid="pg-form" aria-label={t('gen.what')} noValidate>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'pg-template', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="pg-error" />
          <fieldset className="pl-pick"><legend>{t('gen.mode')}</legend>
            {['TEMPLATE', 'BOQ'].map((m) => <label key={m}><input id={`pg-mode-${m}`} type="radio" name="mode" value={m} checked={f.mode === m} onChange={() => set('mode', m)} data-testid={`pg-mode-${m}`} /> {t(`gen.mode.${m}`)}</label>)}
          </fieldset>
          <div className="form-grid">
            {f.mode === 'TEMPLATE' && <Field label={t('gen.template')} name="templateId"><select id="pg-template" value={f.templateId} onChange={(e) => set('templateId', e.target.value)} required data-testid="pg-template"><option value="">—</option>{oq.data.templates.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name} ({t(`gen.target.${x.target}`)})</option>)}</select></Field>}
            {f.mode === 'TEMPLATE' && tpl?.target === 'LOCATION' && <Field label={t('gen.underWbs')} name="wbsId"><select id="pg-wbs" value={f.wbsId} onChange={(e) => set('wbsId', e.target.value)} data-testid="pg-wbs"><option value="">—</option>{oq.data.wbs.map((w) => <option key={w.id} value={w.id}>{w.code} {w.name}</option>)}</select></Field>}
            {f.mode === 'BOQ' && <Field label={t('gen.duration')} name="duration"><input id="pg-duration" type="number" inputMode="numeric" min="0" max="3650" step="1" value={f.duration} onChange={(e) => set('duration', e.target.value)} data-testid="pg-duration" /></Field>}
            <Field label={t('gen.prefix')} name="prefix"><input id="pg-prefix" value={f.prefix} onChange={(e) => set('prefix', e.target.value)} maxLength={10} data-testid="pg-prefix" /></Field>
          </div>
          <label className="pl-check"><input id="pg-chain" type="checkbox" checked={f.chain} onChange={(e) => set('chain', e.target.checked)} data-testid="pg-chain" /> {f.mode === 'BOQ' ? t('gen.chainBoq') : t('gen.chain')}</label>
          {((f.mode === 'TEMPLATE' && tpl?.target === 'WBS') || f.mode === 'BOQ') && (
            <fieldset className="pl-pick"><legend>{f.mode === 'BOQ' ? t('gen.wbsBoq') : t('gen.wbsTargets')}</legend>
              {oq.data.wbs.length === 0 ? <p className="muted">{t('gen.noWbs')}</p> : oq.data.wbs.map((w, i) => <label key={w.id} style={{ '--pl-level': Math.max(0, (w.level ?? 1) - 1) }}><input id={`pg-wbs-pick-${i}`} type="checkbox" checked={f.wbsIds.includes(w.id)} onChange={() => toggle('wbsIds', w.id)} data-testid="pg-wbs-pick" /> {w.code} {w.name}</label>)}
            </fieldset>
          )}
          {f.mode === 'TEMPLATE' && tpl?.target === 'LOCATION' && (
            <fieldset className="pl-pick"><legend>{t('gen.locTargets')}</legend>
              {oq.data.locations.length === 0 ? <p className="muted">{t('gen.noLocations')}</p> : oq.data.locations.map((l, i) => <label key={l.id}><input id={`pg-loc-pick-${i}`} type="checkbox" checked={f.locationIds.includes(l.id)} onChange={() => toggle('locationIds', l.id)} data-testid="pg-loc-pick" /> {l.code} {l.name} <span className="muted">({l.type})</span></label>)}
            </fieldset>
          )}
          <div className="actions"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'preview'} data-testid="pg-preview">{busy === 'preview' ? t('cls.working') : t('gen.preview')}</button></div>
        </form>
      )}
      {preview && (
        <div className="mdm-panel" data-testid="pg-result">
          <h2>{t('gen.willMake', { c: preview.create, s: preview.skip, l: preview.links.length })}</h2>
          <div className="table-scroll" role="region" aria-label={t('gen.preview')} tabIndex={0}><table className="data-table" data-testid="pg-rows"><caption className="sr-only">{t('gen.preview')}</caption><thead><tr><th scope="col">{t('f.code')}</th><th scope="col">{t('f.activity')}</th><th scope="col" className="num">{t('f.dur')}</th><th scope="col">{t('gen.boq')}</th><th scope="col">{t('gen.state')}</th></tr></thead>
            <tbody>{preview.rows.map((r) => <tr key={r.code} data-testid="pg-row" data-exists={r.exists ? '1' : '0'}><th scope="row">{r.code}</th><td>{r.name}</td><td className="num">{r.duration}</td><td>{(r.boq ?? []).map((b) => `${b.itemCode} ${b.qty}`).join(', ') || '—'}</td><td>{r.exists ? t('gen.exists') : t('gen.new')}</td></tr>)}</tbody></table></div>
          <p className="muted" data-testid="pg-links">{t('gen.links')}: {preview.links.map((l) => `${l.pred} → ${l.succ}`).slice(0, 30).join(' · ')}{preview.links.length > 30 ? ' …' : ''}</p>
          {preview.create === 0 && <p className="muted" id="pg-nothing" data-testid="pg-nothing">{t('gen.nothing')}</p>}
          <div className="actions"><button type="button" className="btn btn-primary" onClick={make} disabled={Boolean(busy) || preview.create === 0} aria-describedby={preview.create === 0 ? 'pg-nothing' : undefined} aria-busy={busy === 'make'} data-testid="pg-run">{busy === 'make' ? t('cls.working') : t('gen.run', { n: preview.create })}</button></div>
        </div>
      )}
    </section>
  );
}
