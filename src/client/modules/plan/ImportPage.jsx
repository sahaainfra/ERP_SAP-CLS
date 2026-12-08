import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ApiError } from '../../platform/api/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { RES_TYPES, fmtDate, pl, uploadSchedule } from './api.js';
import { checkImportFile } from './checks.js';
import { SchedulePicker, useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, whenIST, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Import Schedule (part 13.03, FR-04, BR-02): a file of MS Project (XML) or Primavera P6 (XML or XER) in three steps. 1 the file is read and checked for a working schedule: nothing changes yet;
// 2 the mapping (calendars, WBS nodes, resources, the field of the activity code, replace or merge) with the validation report worked out again by the server for every change;
// 3 the file is applied in one go and the schedule calculated. A file is only ever read into a draft or returned schedule, never into a baseline.
// P375: the schedule and the open import in the address (a reload, a shared link and Back return to the same step); read in India time with Refresh and the earlier files in India time; reading a file
// checked before sending (a working schedule, a file, a name up to 200) in a summary linked to the field; applying and discarding asked first, with what applying does (it was one press with no
// question); each mapping change, apply and discard saying they are working, one at a time; the mapping and earlier tables labelled regions with row headers and controls named for their row; 44 px
// targets. The formats are what the server reads: MS Project XML, Primavera P6 XML and XER; the validation report, the mapping, the calendars and holidays and the calculation after applying stay
// the server's.
const IMP_TONE = { ANALYSED: 'DRAFT', IMPORTED: 'APPROVED', DISCARDED: 'CANCELLED' };
const WBS_SHOWN = 200;

function Notes({ t, kind, rows, total }) {
  if (!total) return null;
  return (
    <div data-testid={`imp-${kind}`} role={kind === 'errors' ? 'alert' : undefined}>
      <h3>{t(`imp.${kind}`, { n: total })}</h3>
      <ul className={kind === 'errors' ? 'field-error' : 'muted'}>{rows.map((n, i) => <li key={i}>{n.message}</li>)}</ul>
      {total > rows.length && <p className="muted">{t('imp.more', { n: total - rows.length })}</p>}
    </div>
  );
}

function Mapping({ t, imp, onChange, busy }) {
  const o = imp.options; const m = imp.mapping; const set = (patch) => onChange(patch);
  return (
    <form className="mdm-panel pl-params" onSubmit={(e) => e.preventDefault()} aria-label={t('imp.step2')} data-testid="imp-mapping">
      <h2>{t('imp.step2')}</h2>
      <div className="form-grid">
        <Field label={t('imp.mode')} name="mode"><select value={m.mode} disabled={busy} onChange={(e) => set({ mode: e.target.value })} data-testid="imp-mode"><option value="MERGE">{t('imp.mode.MERGE')}</option><option value="REPLACE">{t('imp.mode.REPLACE')}</option></select></Field>
        {o.codeFrom.length > 0 && <Field label={t('imp.codeFrom')} name="codeFrom"><select value={m.codeFrom} disabled={busy} onChange={(e) => set({ codeFrom: e.target.value })} data-testid="imp-codefrom">{o.codeFrom.map((c) => <option key={c.code} value={c.code}>{t(`imp.codeFrom.${c.code}`)}</option>)}</select></Field>}
        <label className="pl-check"><input type="checkbox" checked={m.useFileStart} disabled={busy || !o.file.start} onChange={(e) => set({ useFileStart: e.target.checked })} data-testid="imp-usestart" /> {t('imp.useFileStart', { d: fmtDate(o.file.start) })}</label>
        <label className="pl-check"><input type="checkbox" checked={m.progress} disabled={busy} onChange={(e) => set({ progress: e.target.checked })} data-testid="imp-progress" /> {t('imp.progress')}</label>
        <label className="pl-check"><input type="checkbox" checked={m.resourcesOn !== false} disabled={busy} onChange={(e) => set({ resourcesOn: e.target.checked })} data-testid="imp-resources-on" /> {t('imp.resourcesOn')}</label>
      </div>
      <div className="table-scroll" role="region" aria-label={t('imp.calendars')} tabIndex={0}><table className="data-table" data-testid="imp-calendars"><caption>{t('imp.calendars')}</caption>
        <thead><tr><th scope="col">{t('imp.inFile')}</th><th scope="col">{t('imp.week')}</th><th scope="col" className="num">{t('imp.holidays')}</th><th scope="col" className="num">{t('f.activities')}</th><th scope="col">{t('imp.mapsTo')}</th></tr></thead>
        <tbody>{o.fileCalendars.map((c) => (
          <tr key={c.key}><th scope="row">{c.name}{c.isDefault ? ` · ${t('imp.default')}` : ''}</th><td>{c.workWeek}</td><td className="num">{c.holidays}</td><td className="num">{c.activities}</td>
            <td><select aria-label={t('imp.mapCalendar', { n: c.name })} value={m.calendars[c.key] ?? ''} disabled={busy} onChange={(e) => set({ calendars: { [c.key]: e.target.value ? Number(e.target.value) : null } })} data-testid="imp-cal-map"><option value="">{t('imp.scheduleCalendar')}</option>{o.calendars.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></td></tr>
        ))}</tbody></table></div>
      {o.fileWbs.length > 0 && (
        <div className="table-scroll" role="region" aria-label={t('imp.wbs')} tabIndex={0}><table className="data-table" data-testid="imp-wbs"><caption>{t('imp.wbs')}</caption>
          <thead><tr><th scope="col">{t('imp.inFile')}</th><th scope="col" className="num">{t('f.activities')}</th><th scope="col">{t('imp.mapsTo')}</th></tr></thead>
          <tbody>{o.fileWbs.slice(0, WBS_SHOWN).map((w) => (
            <tr key={w.key}><th scope="row">{w.code} {w.name}</th><td className="num">{w.activities}</td>
              <td><select aria-label={t('imp.mapWbs', { n: w.code })} value={m.wbs[w.key] ?? ''} disabled={busy} onChange={(e) => set({ wbs: { [w.key]: e.target.value ? Number(e.target.value) : null } })} data-testid="imp-wbs-map"><option value="">{t('act.noWbs')}</option>{o.wbs.map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></td></tr>
          ))}</tbody></table>{o.fileWbs.length > WBS_SHOWN && <p className="muted">{t('imp.more', { n: o.fileWbs.length - WBS_SHOWN })}</p>}</div>
      )}
      {o.fileResources.length > 0 && m.resourcesOn !== false && (
        <div className="table-scroll" role="region" aria-label={t('imp.resources')} tabIndex={0}><table className="data-table pl-grid" data-testid="imp-res"><caption>{t('imp.resources')}</caption>
          <thead><tr><th scope="col">{t('imp.inFile')}</th><th scope="col" className="num">{t('imp.assignments')}</th><th scope="col">{t('f.type')}</th><th scope="col">{t('imp.trade')}</th><th scope="col">{t('f.uom')}</th><th scope="col">{t('imp.skip')}</th></tr></thead>
          <tbody>{o.fileResources.map((r) => { const x = m.resources[r.key] ?? {}; const put = (p) => set({ resources: { [r.key]: { type: x.type, itemId: x.itemId ?? null, trade: x.trade ?? null, uom: x.uom ?? null, skip: Boolean(x.skip), ...p } } }); return (
            <tr key={r.key}><th scope="row">{r.code ? `${r.code} · ` : ''}{r.name}</th><td className="num">{r.assignments}</td>
              <td><select aria-label={`${t('f.type')} ${r.name}`} value={x.type} disabled={busy || Boolean(x.itemId)} onChange={(e) => put({ type: e.target.value })} data-testid="imp-res-type">{RES_TYPES.map((k) => <option key={k} value={k}>{t(`r.type.${k}`)}</option>)}</select></td>
              <td>{x.itemId ? t('imp.itemMatched') : <input aria-label={`${t('imp.trade')} ${r.name}`} defaultValue={x.trade ?? ''} disabled={busy} maxLength={80} onBlur={(e) => e.target.value.trim() !== (x.trade ?? '') && put({ trade: e.target.value.trim() || null })} />}</td>
              <td><input aria-label={`${t('f.uom')} ${r.name}`} className="pl-num" defaultValue={x.uom ?? ''} disabled={busy} maxLength={20} onBlur={(e) => e.target.value.trim() !== (x.uom ?? '') && put({ uom: e.target.value.trim() || null })} /></td>
              <td><input type="checkbox" aria-label={`${t('imp.skip')} ${r.name}`} checked={Boolean(x.skip)} disabled={busy} onChange={(e) => put({ skip: e.target.checked })} /></td></tr>
          ); })}</tbody></table></div>
      )}
    </form>
  );
}

export default function ImportPage() {
  const t = useT('plan');
  usePageTitle(t('imp.title'));
  const sp = useSearch(); const qc = useQueryClient();
  const [projectId, setProjectId] = useState(null); const [scheduleId, setSchedule0] = useState(Number(sp.get('scheduleId')) || null); const [importId, setImport0] = useState(Number(sp.get('importId')) || null);
  const setScheduleId = (v) => { setSchedule0(v); writeParam('scheduleId', v ? String(v) : '', ''); };
  const setImportId = (v) => { setImport0(v); writeParam('importId', v ? String(v) : '', ''); };
  const [file, setFile] = useState(null); const [format, setFormat] = useState(''); const act = useAct('plan'); const { error, busy, note } = act;
  const sq = useQuery({ queryKey: ['plan', 'schedule', scheduleId], queryFn: () => pl.schedule(scheduleId), enabled: Boolean(scheduleId), retry: false });
  const lq = useQuery({ queryKey: ['plan', 'imports', scheduleId], queryFn: () => pl.imports(scheduleId), enabled: Boolean(scheduleId) && sq.isSuccess, retry: false });
  const iq = useQuery({ queryKey: ['plan', 'import', importId], queryFn: () => pl.importOf(importId), enabled: Boolean(importId), retry: false });
  useEffect(() => { if (iq.data && !scheduleId) setScheduleId(iq.data.scheduleId); }, [iq.data, scheduleId]);
  if (lq.error?.status === 403 || iq.error?.status === 403) return <NoPermission what={t('imp.title')} permission="plan.schedule.import" />;
  const s = sq.data; const imp = iq.data; const pid = projectId ?? s?.projectId ?? null; const working = s && ['DRAFT', 'RETURNED'].includes(s.status);
  const fresh = (x) => { qc.setQueryData(['plan', 'import', x.id], x); qc.invalidateQueries({ queryKey: ['plan', 'imports'] }); };
  const label = { scheduleId: t('f.schedule'), file: t('imp.file'), fileName: t('imp.file'), format: t('imp.format') };
  const FIELD = { scheduleId: 'imp-schedule', file: 'imp-file', fileName: 'imp-file', format: 'imp-format' };
  const read = async (e) => {
    e.preventDefault();
    const bad = checkImportFile({ scheduleId, file }); if (Object.keys(bad).length) { act.setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, t(`check.${v}`)])) }); return; }
    // what the server found wrong with the file, in its words, with the reference for support (a plain error read "Something went wrong")
    const x = await act.run('read', async () => { try { return await uploadSchedule(scheduleId, file, format); } catch (y) { throw new ApiError({ status: y.status ?? 0, code: 'IMPORT', message: [y.message, ...(y.details ?? []).map((z) => z.message)].join(' '), correlationId: y.correlationId ?? null }); } }, null);
    if (x && x.id) { fresh(x); setImportId(x.id); setFile(null); }
  };
  const run = async (key, fn, done = null) => { const x = await act.run(key, fn, done); if (x && x.id) fresh(x); return x; };
  const rep = imp?.result?.report; const ap = imp?.result?.applied;
  return (
    <section aria-labelledby="imp-h" data-testid="plan-import" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="imp-h" title={t('imp.title')} subtitle={t('imp.intro')} />
      <form className="mdm-panel no-print pl-params" onSubmit={read} aria-label={t('imp.step1')} data-testid="imp-step1" noValidate>
        <h2>{t('imp.step1')}</h2>
        <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k] ?? 'imp-file', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="imp-error" />
        {note && <p className="mdm-banner" role="status" data-testid="imp-note">{note}</p>}
        <SchedulePicker projectId={pid} scheduleId={scheduleId} onProject={(v) => { setProjectId(v); setScheduleId(null); setImportId(null); }} onSchedule={(v) => { setScheduleId(v); setImportId(null); }} editableOnly testId="imp" />
        {s && !working && <p className="field-error" role="alert" data-testid="imp-locked">{t('imp.locked', { d: s.docNo, s: t(`st.${s.status}`) })}</p>}
        <div className="form-grid">
          <Field label={t('imp.file')} name="file"><input id="imp-file" type="file" accept=".xml,.xer,application/xml,text/xml" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required aria-invalid={Boolean(error?.fields?.file)} data-testid="imp-file" /></Field>
          <Field label={t('imp.format')} name="format"><select id="imp-format" value={format} onChange={(e) => setFormat(e.target.value)} data-testid="imp-format"><option value="">{t('imp.format.auto')}</option><option value="MSP_XML">{t('import.msProjectXml')}</option><option value="P6_XML">{t('import.primaveraP6Xml')}</option><option value="P6_XER">{t('import.primaveraP6Xer')}</option></select></Field>
        </div>
        <p className="muted">{t('imp.formatsHint')}</p>
        <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy) || !working} aria-busy={busy === 'read'} data-testid="imp-read">{busy === 'read' ? t('cls.working') : t('imp.read')}</button></div>
      </form>
      {importId && iq.isPending && <Skeleton label={t('imp.title')} rows={4} />}
      {iq.isError && iq.error?.status !== 403 && <ErrorState error={iq.error} onRetry={iq.refetch} />}
      {imp && (
        <div data-testid="imp-current" data-status={imp.status}>
          <h2>{imp.fileName} <StatusBadge status={IMP_TONE[imp.status]} label={t(`imp.st.${imp.status}`)} /></h2>
          <AsOf query={iq} t={t} testid="imp-asof" />
          {rep && (
            <dl className="kv" data-testid="imp-summary">
              <div><dt>{t('imp.format')}</dt><dd>{imp.formatLabel}</dd></div><div><dt>{t('f.schedule')}</dt><dd>{imp.scheduleDocNo}</dd></div><div><dt>{t('f.activities')}</dt><dd data-testid="imp-n-acts">{rep.summary.activities}</dd></div>
              <div><dt>{t('bl.links')}</dt><dd>{rep.summary.links}</dd></div><div><dt>{t('imp.calendars')}</dt><dd>{rep.summary.calendars}</dd></div><div><dt>{t('imp.wbsMatched')}</dt><dd>{rep.summary.wbsMatched} / {rep.summary.wbsNodes}</dd></div>
              <div><dt>{t('imp.assignments')}</dt><dd>{rep.summary.assignments}</dd></div><div><dt>{t('f.start')}</dt><dd>{fmtDate(rep.summary.start)}</dd></div><div><dt>{t('f.finish')}</dt><dd>{fmtDate(rep.summary.finish)}</dd></div>
              <div><dt>{t('imp.willAdd')}</dt><dd>{rep.summary.toAdd}</dd></div><div><dt>{t('imp.willUpdate')}</dt><dd>{rep.summary.toUpdate}</dd></div><div><dt>{t('imp.willRemove')}</dt><dd>{rep.summary.toRemove}</dd></div>
            </dl>
          )}
          {imp.status === 'ANALYSED' && imp.options && <Mapping t={t} imp={imp} busy={Boolean(busy)} onChange={(patch) => run('map', () => pl.updateImport(imp.id, { mapping: patch, rowVersion: imp.rowVersion }))} />}
          {rep && (
            <div className="mdm-panel" data-testid="imp-report">
              <h2>{t('imp.report')}</h2>
              {rep.errorCount === 0 && <p className="mdm-banner" role="status" data-testid="imp-ok">{t('imp.noErrors', { n: rep.warningCount })}</p>}
              <Notes t={t} kind="errors" rows={rep.errors} total={rep.errorCount} /><Notes t={t} kind="warnings" rows={rep.warnings} total={rep.warningCount} /><Notes t={t} kind="info" rows={rep.info} total={rep.info.length} />
            </div>
          )}
          {imp.status === 'ANALYSED' && (
            <div className="mdm-panel no-print" data-testid="imp-step3">
              <h2>{t('imp.step3')}</h2><p className="muted">{t('imp.applyHint', { d: imp.scheduleDocNo })}</p>
              <div className="actions">
                <button type="button" className="btn btn-primary" disabled={Boolean(busy) || !imp.can.apply} aria-busy={busy === 'apply'} onClick={() => { if (act.ask(t('imp.applyAsk', { f: imp.fileName, d: imp.scheduleDocNo, a: rep?.summary.toAdd ?? 0, u: rep?.summary.toUpdate ?? 0, r: rep?.summary.toRemove ?? 0 }))) run('apply', () => pl.importAct(imp.id, 'apply', { rowVersion: imp.rowVersion }), t('imp.appliedNote')); }} data-testid="imp-apply">{busy === 'apply' ? t('cls.working') : t('imp.apply')}</button>
                <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'discard'} onClick={() => { if (act.ask(t('imp.discardAsk', { f: imp.fileName }))) run('discard', () => pl.importAct(imp.id, 'discard'), t('imp.discardedNote')); }} data-testid="imp-discard">{busy === 'discard' ? t('cls.working') : t('imp.discard')}</button>
              </div>
            </div>
          )}
          {ap && (
            <div className="mdm-panel" data-testid="imp-result">
              <h2>{t('imp.applied')}</h2>
              <dl className="kv">
                <div><dt>{t('imp.created')}</dt><dd data-testid="imp-created">{ap.created}</dd></div><div><dt>{t('imp.updated')}</dt><dd>{ap.updated}</dd></div><div><dt>{t('imp.removed')}</dt><dd>{ap.removed}</dd></div><div><dt>{t('bl.links')}</dt><dd>{ap.links}</dd></div><div><dt>{t('imp.assignments')}</dt><dd>{ap.resources}</dd></div>
                <div><dt>{t('f.finish')}</dt><dd data-testid="imp-finish">{fmtDate(ap.finish)}</dd></div><div><dt>{t('imp.fileFinish')}</dt><dd>{fmtDate(ap.fileFinish)}</dd></div><div><dt>{t('imp.datesDiffer')}</dt><dd data-testid="imp-differ">{ap.datesDiffer} / {ap.datesCompared}</dd></div>
              </dl>
              {ap.sample.length > 0 && (
                <div className="table-scroll" role="region" aria-label={t('imp.differCaption')} tabIndex={0}><table className="data-table"><caption>{t('imp.differCaption')}</caption><thead><tr><th scope="col">{t('f.code')}</th><th scope="col">{t('imp.fileDates')}</th><th scope="col">{t('imp.hereDates')}</th></tr></thead>
                  <tbody>{ap.sample.map((x) => <tr key={x.code}><th scope="row">{x.code}</th><td>{fmtDate(x.fileStart)} – {fmtDate(x.fileFinish)}</td><td>{fmtDate(x.start)} – {fmtDate(x.finish)}</td></tr>)}</tbody></table></div>
              )}
              <p className="hr-links"><Link to={`/plan/gantt?scheduleId=${imp.scheduleId}`}>{t('g.title')}</Link> · <Link to={`/plan/activities?scheduleId=${imp.scheduleId}`}>{t('act.title')}</Link> · <Link to={`/plan/variance?scheduleId=${imp.scheduleId}&tab=quality`}>{t('q.title')}</Link></p>
            </div>
          )}
        </div>
      )}
      {!scheduleId && <p className="muted hr-links" data-testid="imp-choose">{t('imp.choose')} <Link to="/plan/schedules">{t('sch.title')}</Link></p>}
      {lq.data && lq.data.rows.length > 0 && (
        <div className="table-scroll" role="region" aria-label={t('imp.earlier')} tabIndex={0}><table className="data-table" data-testid="imp-list"><caption>{t('imp.earlier')}</caption>
          <thead><tr><th scope="col">{t('imp.file')}</th><th scope="col">{t('imp.format')}</th><th scope="col">{t('f.status')}</th><th scope="col" className="num">{t('f.activities')}</th><th scope="col">{t('bl.who')}</th><th scope="col">{t('bl.when')}</th></tr></thead>
          <tbody>{lq.data.rows.map((x) => <tr key={x.id} aria-current={x.id === importId ? 'true' : undefined}><th scope="row"><button type="button" className="btn btn-link" aria-pressed={x.id === importId} onClick={() => setImportId(x.id)} data-testid="imp-open">{x.fileName}</button></th><td>{x.formatLabel}</td><td>{t(`imp.st.${x.status}`)}</td><td className="num">{x.activities}</td><td>{x.importedBy ?? x.createdBy}</td><td>{whenIST(x.importedAt ?? x.createdAt)}</td></tr>)}</tbody></table></div>
      )}
    </section>
  );
}
