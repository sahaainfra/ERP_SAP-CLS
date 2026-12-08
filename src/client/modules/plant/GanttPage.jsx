import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, pa } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { Act, Related, Said, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkPeriod } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Equipment availability Gantt (part 17.02, FR-06): every machine against the calendar, its allocations as bars and the expiry of its mandatory certificates as markers. A draft or returned allocation is moved by dragging
// (or with the arrow keys); the server checks the new dates against the other allocations and the certificates, and the move can be undone. Zoom, filters, print and CSV.
// P493: the period, project, class and zoom are kept in the address; a period that is not a real one in order is said at its field and nothing is asked of the server. Bars keep 44 px so a finger can
// take them, and every bar is also a row of the table below the calendar, where a movable one is moved a day earlier or later with a 44 px button (the same move as a drag or an arrow key). A move
// sends the version the page read: when someone changed the allocation meanwhile the server refuses, it is said, and the calendar is read again. When the calendar was read is shown.
const DAY = 86_400_000; const iso = (ms) => new Date(ms).toISOString().slice(0, 10); const ms = (d) => Date.parse(`${d}T00:00:00Z`); const addDays = (d, n) => iso(ms(d) + n * DAY); const diff = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
const ZOOM = { week: 28, month: 12, quarter: 5 }; const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const STATES = ['DRAFT', 'RETURNED', 'SUBMITTED', 'APPROVED'];
export default function GanttPage() {
  const t = useT('plant'); usePageTitle(t('a.ganttTitle'));
  const [f, setF] = useAddress({ from: addDays(today(), -7), to: addDays(today(), 83), projectId: '', classItemId: '', zoom: 'month' }); const zoom = ZOOM[f.zoom] ? f.zoom : 'month';
  const [drag, setDrag] = useState(null); const [undo, setUndo] = useState([]); const [sel, setSel] = useState(null); const start = useRef(null); const act = usePlantAct();
  const bad = checkPeriod(f); const ok = Object.keys(bad).length === 0; const query = { from: f.from, to: f.to, projectId: f.projectId, classItemId: f.classItemId };
  const q = useQuery({ queryKey: ['plant', 'gantt', query], queryFn: () => pa.gantt(query), enabled: ok, retry: false }); const oq = useQuery({ queryKey: ['plant', 'alloc-options'], queryFn: pa.options, retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('a.ganttTitle')} permission="plant.allocation.view" />;
  const shown = { ...act, error: act.error ?? (ok ? null : mineOf(t, bad)) };
  const fieldOf = { from: ['gt-from-i', t('a.from')], to: ['gt-to-i', t('a.to')], fromDate: ['gt-from-i', t('a.from')], toDate: ['gt-to-i', t('a.to')] };
  const g = q.data; const w = ZOOM[zoom]; const days = g ? Math.max(1, diff(g.from, g.to) + 1) : 1; const width = days * w; const off = (d) => (g ? diff(g.from, d) * w : 0);
  const move = async (bar, delta) => {
    if (!delta) return; const prev = { fromDate: bar.from, toDate: bar.to };
    const r = await act.run(`move:${bar.id}:${delta}`, () => pa.allocDates(bar.id, { fromDate: addDays(bar.from, delta), toDate: addDays(bar.to, delta), rowVersion: bar.version }), t('a.moved', { d: bar.docNo }));
    if (r) setUndo((u) => [...u, { id: bar.id, docNo: bar.docNo, ...prev }]); q.refetch();
  };
  const doUndo = async () => { const last = undo.at(-1); if (!last) { act.setNote(t('a.nothingToUndo')); return; } const r = await act.run('undo', () => pa.allocDates(last.id, { fromDate: last.fromDate, toDate: last.toDate }), t('a.undone', { d: last.docNo })); if (r) setUndo((u) => u.slice(0, -1)); q.refetch(); };
  const onDown = (ev, bar) => { setSel(bar.id); if (!bar.editable) return; ev.currentTarget.setPointerCapture?.(ev.pointerId); start.current = { x: ev.clientX, bar }; setDrag({ id: bar.id, dx: 0 }); };
  const onMove = (ev) => { if (start.current) setDrag({ id: start.current.bar.id, dx: ev.clientX - start.current.x }); };
  const onUp = (ev) => { const s = start.current; start.current = null; setDrag(null); if (!s) return; const delta = Math.round((ev.clientX - s.x) / w); if (delta) move(s.bar, delta); };
  const onKey = (ev, bar) => { if (ev.key === 'Enter') { navigateTo(`/plant/allocations?id=${bar.id}`); return; } if (!bar.editable) return; if (ev.key === 'ArrowLeft') { ev.preventDefault(); move(bar, -1); } if (ev.key === 'ArrowRight') { ev.preventDefault(); move(bar, 1); } };
  const ticks = []; if (g) for (let i = 0; i < days; i += (zoom === 'week' ? 1 : zoom === 'month' ? 7 : 14)) ticks.push({ i, d: addDays(g.from, i) }); const todayOff = g ? diff(g.from, today()) : -1;
  const bars = g ? g.rows.flatMap((r) => r.bars.map((b) => ({ ...b, assetCode: r.assetCode }))).sort((a, b) => a.from.localeCompare(b.from) || a.assetCode.localeCompare(b.assetCode)) : [];
  const where = (b) => `${b.project}${b.site ? `/${b.site}` : ''}`;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="gt-h" data-testid="plant-gantt"><PageHeader id="gt-h" title={t('a.ganttTitle')} subtitle={t('a.ganttIntro')} />
      <Related t={t} links={[{ to: '/plant/allocations', text: t('a.allocTitle'), testid: 'gt-allocs' }, { to: '/plant/requisitions', text: t('a.reqTitle'), testid: 'gt-reqs' }, { to: '/plant/allocations/new', text: t('a.allocNew'), testid: 'gt-new' }]} testid="gt-related" />
      <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('filters')} data-testid="gt-filters"><div className="form-grid">
        <Field label={t('project')} name="projectId" error={null}><select id="gt-project-i" value={f.projectId} onChange={(ev) => setF('projectId', ev.target.value)} data-testid="gt-project"><option value="">{t('allProjects')}</option>{(oq.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
        <Field label={t('class')} name="classItemId" error={null}><select id="gt-class-i" value={f.classItemId} onChange={(ev) => setF('classItemId', ev.target.value)} data-testid="gt-class"><option value="">{t('a.allClasses')}</option>{(g?.classes ?? []).map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></Field>
        <Field label={t('a.from')} name="from" error={shown.error}><input id="gt-from-i" type="date" value={f.from} onChange={(ev) => setF('from', ev.target.value)} data-testid="gt-from" /></Field>
        <Field label={t('a.to')} name="to" error={shown.error}><input id="gt-to-i" type="date" value={f.to} min={f.from || undefined} onChange={(ev) => setF('to', ev.target.value)} data-testid="gt-to" /></Field>
        <Field label={t('a.zoom')} name="zoom" error={null}><select id="gt-zoom-i" value={zoom} onChange={(ev) => setF('zoom', ev.target.value)} data-testid="gt-zoom">{Object.keys(ZOOM).map((z) => <option key={z} value={z}>{t(`a.z.${z}`)}</option>)}</select></Field></div></form>
      <div className="pr-actions pr-big no-print"><Act t={t} act={act} k="undo" label={`${t('a.undo')}${undo.length ? ` (${undo.length})` : ''}`} onClick={doUndo} testid="gt-undo" /><button type="button" className="btn" onClick={() => window.print()} data-testid="gt-print">{t('print')}</button>{ok && <ExportButton query={query} name="equipment-availability.csv" path="/gantt/export" testId="gt-export" />}</div>
      <Said t={t} act={shown} fieldOf={fieldOf} fallback="gt-h" testid="gt" />
      {!ok ? null : q.isPending ? <Skeleton label={t('a.ganttTitle')} rows={6} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
        <AsOf query={q} t={t} testid="gt-asof" />
        <ul className="pl-legend" data-testid="gt-legend">{STATES.map((s) => <li key={s}><span aria-hidden="true" className={`pl-swatch pl-st-${s}`} />{t(`rs.${s}`)}</li>)}<li><span aria-hidden="true">◆</span> {t('a.expiry')}</li><li>{t('a.dragHint')}</li></ul>
        {g.rows.length === 0 ? <div className="mdm-panel" data-testid="gt-empty"><h2>{t('a.ganttEmptyTitle')}</h2><p className="muted">{t('a.ganttEmptyBody')}</p><Link to="/plant/allocations/new">{t('a.allocNew')}</Link></div> : <>
          <div className="pl-gantt" data-testid="gt-scroll"><div className="pl-gantt-inner" style={{ minWidth: `calc(9.5rem + ${width}px)` }}>
            <div className="pl-gantt-head"><div className="pl-gantt-name"><strong>{t('assetCode')}</strong></div><div className="pl-gantt-ticks" style={{ width }}>{ticks.map((k) => <span key={k.i} className="muted small pl-gantt-tick" style={{ insetInlineStart: k.i * w }}>{fmtDate(k.d).slice(0, 6)}</span>)}</div></div>
            {g.rows.map((r) => <div key={r.equipmentId} className="pl-gantt-row" data-testid="gt-row"><div className="pl-gantt-name"><Link to={`/plant/equipment?id=${r.equipmentId}`}>{r.assetCode}</Link><div className="muted small">{r.stateLabel}</div></div>
              <div className="pl-gantt-lane" style={{ width }} data-testid="gt-lane">
                {todayOff >= 0 && todayOff < days && <span aria-hidden="true" className="pl-gantt-today" style={{ insetInlineStart: todayOff * w }} />}
                {r.expiries.map((x) => <span key={`${x.docType}${x.date}`} title={`${t(`dt.${x.docType}`)} ${fmtDate(x.date)}`} role="img" aria-label={`${t('a.expiry')}: ${t(`dt.${x.docType}`)} ${fmtDate(x.date)}`} data-testid="gt-expiry" className="pl-gantt-expiry" style={{ insetInlineStart: off(x.date) - 5 }}>◆</span>)}
                {r.bars.map((b) => { const left = Math.max(0, off(b.from)) + (drag?.id === b.id ? drag.dx : 0); const right = Math.min(width, off(b.to) + w); const wid = Math.max(w, right - Math.max(0, off(b.from))); return (
                  <button key={b.id} type="button" className={`pl-gantt-bar pl-st-${b.status}${sel === b.id ? ' is-picked' : ''}`} data-testid="gt-bar" data-id={b.id} data-editable={b.editable} data-status={b.status} aria-label={`${b.docNo} ${where(b)} ${fmtDate(b.from)} – ${fmtDate(b.to)} ${t(`rs.${b.status}`)}${b.editable ? `. ${t('a.movable')}` : ''}`} title={`${b.docNo} · ${where(b)} · ${fmtDate(b.from)} – ${fmtDate(b.to)}${b.kind === 'TRANSFER' ? ` · ${t('a.transfer')}` : ''}`}
                    onPointerDown={(ev) => onDown(ev, b)} onPointerMove={onMove} onPointerUp={onUp} onKeyDown={(ev) => onKey(ev, b)} onDoubleClick={() => navigateTo(`/plant/allocations?id=${b.id}`)} style={{ insetInlineStart: left, width: wid }}>{where(b)}{b.kind === 'TRANSFER' ? ' ⇄' : ''}</button>); })}
              </div></div>)}
          </div></div>
          {sel && (() => { const bar = bars.find((b) => b.id === sel); return bar ? <p className="muted" data-testid="gt-selected">{bar.docNo} · {where(bar)} · {fmtDate(bar.from)} – {fmtDate(bar.to)} · <Link to={`/plant/allocations?id=${bar.id}`}>{t('a.open')}</Link></p> : null; })()}
          <Region label={t('a.barsTitle')} testid="gt-list-region"><table className="data-table" data-testid="gt-list"><caption>{t('a.barsTitle')} · {fmtDate(g.from)} – {fmtDate(g.to)}</caption><thead><tr><th scope="col">{t('a.allocation')}</th><th scope="col">{t('assetCode')}</th><th scope="col">{t('a.where')}</th><th scope="col">{t('a.period')}</th><th scope="col">{t('state')}</th><th scope="col"><span className="sr-only">{t('a.move')}</span></th></tr></thead>
            <tbody>{bars.length === 0 ? <tr><td colSpan={6} className="muted">{t('a.noBars')}</td></tr> : bars.map((b) => <tr key={b.id} data-testid="gt-list-row"><th scope="row" data-label={t('a.allocation')}><Link to={`/plant/allocations?id=${b.id}`}>{b.docNo}</Link></th><td data-label={t('assetCode')}>{b.assetCode}</td><td data-label={t('a.where')}>{where(b)}</td><td data-label={t('a.period')}>{fmtDate(b.from)} – {fmtDate(b.to)}</td><td data-label={t('state')}>{t(`rs.${b.status}`)}</td>
              <td>{b.editable && <span className="pr-actions"><Act t={t} act={act} k={`move:${b.id}:-1`} label={t('a.earlier')} onClick={() => move(b, -1)} testid="gt-earlier" /><Act t={t} act={act} k={`move:${b.id}:1`} label={t('a.later')} onClick={() => move(b, 1)} testid="gt-later" /></span>}</td></tr>)}</tbody></table></Region></>}</>}
    </section>
  );
}
