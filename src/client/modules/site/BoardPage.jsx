import { useCallback, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { FRONT_TONE, WA_STATUSES, WA_TONE, fmtDate, fmtQty, st, today } from './api.js';
import { checkFront } from './checks.js';
import { SiteDay, useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Site Work Board (part 14.01, FR-06): the work authorised on a site for a day, by work front, for a tablet on site. A WA in draft is dragged to another front (the server checks the move;
// Undo moves it back). Filters by status, a compact zoom, a legend and printing.
// P385: the site, day, status and zoom in the address (a reload or a shared link opens the same board); read in India time with Refresh; a card moved with a labelled "Move to" list as well as by
// dragging (the list was hidden from sight, so a keyboard reached a control no one could see), one move at a time with a working label and Undo; the lanes and cards through classes, one column on a
// phone; the work fronts' new front checked before sending (a code of 1 to 30, a name of 2 to 120) in a summary linked to the field, renamed on the page (it was a browser prompt) and removed only when
// asked first; 44 px targets. The move's checks, the fronts, the status of each WA and who may move or manage stay the server's.
const MAX_ZOOM = ['', 'compact'];
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });

/** The work fronts of a site (FR-01): their location, the activities still open there, the status and the open constraints; added and renamed by those who manage fronts. */
function Fronts({ t, siteId }) {
  const q = useQuery({ queryKey: ['site', 'fronts', siteId], queryFn: () => st.fronts(siteId), retry: false });
  const oq = useQuery({ queryKey: ['site', 'options', siteId, 'fronts'], queryFn: () => st.options(siteId, today()), retry: false });
  const [f, setF] = useState({ code: '', name: '', locationId: '' }); const [ren, setRen] = useState(null); const act = useAct('site'); const renAct = useAct('site'); const { error, busy } = act;
  if (q.isPending) return <Skeleton label={t('wf.title')} rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const add = async (e) => {
    e.preventDefault();
    const b = checkFront(f); if (Object.keys(b).length) { act.setError(mineOf(t, b)); return; }
    if (await act.run('add', () => st.createFront({ siteId, code: f.code.trim(), name: f.name.trim(), locationId: f.locationId ? Number(f.locationId) : null }), t('wf.added'))) setF({ code: '', name: '', locationId: '' });
  };
  const rename = async (e, x) => {
    e.preventDefault();
    if (ren.name.trim().length < 2 || ren.name.trim().length > 120) { renAct.setError({ form: t('cls.fixFirst'), fields: { name: t('check.name120') } }); return; }
    if (await renAct.run('rename', () => st.updateFront(x.id, { name: ren.name.trim(), rowVersion: x.rowVersion }), t('wf.renamed'))) setRen(null);
  };
  return (
    <section className="mdm-panel" aria-labelledby="wf-h" data-testid="wf-panel"><h2 id="wf-h">{t('wf.title')}</h2>
      {(act.note || renAct.note) && <p className="mdm-banner" role="status" data-testid="wf-note">{act.note || renAct.note}</p>}
      {q.data.fronts.length === 0 ? <p className="muted">{t('wf.empty')}</p> : (
        <div className="table-scroll" role="region" aria-label={t('wf.title')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('wf.title')}</caption><thead><tr><th scope="col">{t('wf.code')}</th><th scope="col">{t('wf.name')}</th><th scope="col">{t('wf.location')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('wf.activities')}</th><th scope="col">{t('wf.constraints')}</th>{q.data.canManage && <th scope="col"><span className="sr-only">{t('act.actions')}</span></th>}</tr></thead>
          <tbody>{q.data.fronts.map((x) => <tr key={x.id} data-testid="wf-row"><th scope="row">{x.code}</th><td>{ren?.id === x.id ? (
            <form className="st-inline" onSubmit={(e) => rename(e, x)} aria-label={t('wf.rename')} noValidate>
              <label className="sr-only" htmlFor={`wf-rename-${x.id}`}>{t('wf.rename')}</label><input id={`wf-rename-${x.id}`} value={ren.name} aria-invalid={Boolean(renAct.error?.fields?.name)} onChange={(e) => setRen({ ...ren, name: e.target.value })} maxLength={120} data-testid="wf-rename-input" />
              <button type="submit" className="btn btn-primary" disabled={Boolean(renAct.busy)} aria-busy={renAct.busy === 'rename'} data-testid="wf-rename-save">{renAct.busy === 'rename' ? t('cls.working') : t('act.save')}</button><button type="button" className="btn" onClick={() => { setRen(null); renAct.setError(null); }}>{t('act.close')}</button>
              <FormSummary title={renAct.error?.form ?? ''} items={Object.entries(renAct.error?.fields ?? {}).map(([, m]) => [`wf-rename-${x.id}`, t('wf.name'), m])} correlationId={renAct.error?.correlationId} correlationLabel={t('cls.correlationId')} testid="wf-rename-error" />
            </form>) : x.name}</td><td>{x.location ?? '—'}</td><td><StatusBadge status={FRONT_TONE[x.status]} label={t(`fs.${x.status}`)} /></td><td>{x.activities.map((a) => `${a.code} (${a.pct} %)`).join(', ') || '—'}</td><td>{x.constraintsSummary ?? '—'}</td>
            {q.data.canManage && <td className="st-row-actions"><button type="button" className="btn" onClick={() => { setRen({ id: x.id, name: x.name }); renAct.setError(null); }} aria-label={t('wf.renameOf', { c: x.code })} data-testid="wf-rename">{t('wf.renameBtn')}</button> <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `rm-${x.id}`} onClick={() => { if (act.ask(t('wf.removeAsk'))) act.run(`rm-${x.id}`, () => st.removeFront(x.id), t('wf.removed')); }} aria-label={t('wf.removeOf', { c: x.code })} data-testid="wf-remove">{busy === `rm-${x.id}` ? t('cls.working') : t('act.remove')}</button></td>}</tr>)}</tbody></table></div>
      )}
      {q.data.canManage && (
        <form className="st-params" onSubmit={add} aria-label={t('wf.add')} noValidate>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'name' ? 'wf-name' : k === 'locationId' ? 'wf-location' : 'wf-code', k === 'name' ? t('wf.name') : k === 'locationId' ? t('wf.location') : t('wf.code'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="wf-error" />
          <div className="form-grid">
            <Field label={t('wf.code')} name="code"><input id="wf-code" value={f.code} aria-invalid={Boolean(error?.fields?.code)} onChange={(e) => setF({ ...f, code: e.target.value })} maxLength={30} data-testid="wf-code" /></Field>
            <Field label={t('wf.name')} name="name"><input id="wf-name" value={f.name} aria-invalid={Boolean(error?.fields?.name)} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} data-testid="wf-name" /></Field>
            <Field label={t('wf.location')} name="locationId"><select id="wf-location" value={f.locationId} onChange={(e) => setF({ ...f, locationId: e.target.value })} data-testid="wf-location"><option value="">—</option>{(oq.data?.locations ?? []).map((l) => <option key={l.id} value={l.id}>{l.code} {l.name}</option>)}</select></Field>
          </div>
          <div className="actions"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'add'} data-testid="wf-add">{busy === 'add' ? t('cls.working') : t('wf.add')}</button></div>
        </form>
      )}
    </section>
  );
}

export default function BoardPage() {
  const t = useT('site'); usePageTitle(t('bd.title'));
  const sp = useSearch();
  const [siteId, setSite0] = useState(Number(sp.get('siteId')) || null); const [date, setDate0] = useState(/^\d{4}-\d{2}-\d{2}$/.test(sp.get('date') ?? '') ? sp.get('date') : today());
  const s0 = sp.get('status') ?? ''; const [status, setStatus0] = useState(WA_STATUSES.includes(s0) ? s0 : ''); const [compact, setCompact0] = useState(MAX_ZOOM.includes(sp.get('zoom') ?? '') && sp.get('zoom') === 'compact');
  const [undo, setUndo] = useState(null); const [over, setOver] = useState(null); const [fronts, setFronts] = useState(false);
  const act = useAct('site'); const { error, busy, note } = act;
  const dragged = useRef(null);
  const onSite = useCallback((v) => { setSite0(v); writeParam('siteId', v ? String(v) : '', ''); }, []);
  const setDate = (v) => { setDate0(v); writeParam('date', v, today()); };
  const setStatus = (v) => { setStatus0(v); writeParam('status', v, ''); };
  const setCompact = (v) => { setCompact0(v); writeParam('zoom', v ? 'compact' : '', ''); };
  const q = useQuery({ queryKey: ['site', 'board', siteId, date], queryFn: () => st.board(siteId, date), enabled: Boolean(siteId), retry: false });
  const move = async (w, to, from, back = false) => {
    const r = await act.run(`move-${w.id}`, () => st.move(w.id, to), back ? t('bd.movedBack', { w: w.waNo }) : t('bd.moved', { w: w.waNo }));
    if (r) setUndo(back ? null : { w, from, to });
  };
  if (q.error?.status === 403) return <NoPermission what={t('bd.title')} permission="site.work_authorisation.view" />;
  const b = q.data; const show = (w) => !status || w.status === status;
  const laneName = (id) => (id == null ? t('bd.noFront') : (b?.lanes.find((l) => l.id === id) ?? {}).code ?? '');
  const Card = ({ w, lane }) => {
    const movable = w.movable && b.can.move;
    return (
      <li className={`mdm-panel st-card${compact ? ' is-compact' : ''}${w.emergency ? ' is-emergency' : ''}${movable ? ' is-movable' : ''}`} draggable={movable}
        onDragStart={(e) => { dragged.current = { w, from: lane }; e.dataTransfer.setData('text/plain', String(w.id)); }} data-testid="bd-card" data-wa={w.waNo} data-status={w.status}>
        <div><Link to={`/site/work-authorisations?id=${w.id}`}>{w.waNo}</Link> <StatusBadge status={WA_TONE[w.status]} label={t(`wst.${w.status}`)} />{w.overdue && <> <StatusBadge status="OVERDUE" label={t('wa.overdue')} /></>}</div>
        <div><strong>{w.activity}</strong></div>
        {!compact && <div className="muted">{w.startTime}–{w.endTime} · {fmtQty(w.plannedQty)} {w.uom ?? ''}{w.actualQty != null ? ` · ${t('wa.done')} ${fmtQty(w.actualQty)}` : ''} · {w.supervisor}</div>}
        {!compact && w.crews.length > 0 && <div className="muted">{w.crews.join('; ')}</div>}
        {(w.checksFailed > 0 || !w.inPlan) && <div className="muted">{w.checksFailed > 0 ? t('bd.failed', { n: w.checksFailed }) : ''}{!w.inPlan ? ` ${w.emergency ? t('wa.emergency') : t('wa.outside')}` : ''}</div>}
        {movable && b.lanes.length > 0 && (
          <div className="st-move no-print"><label htmlFor={`bd-move-${w.id}`}>{t('bd.moveTo')}</label>
            <select id={`bd-move-${w.id}`} value={lane ?? ''} disabled={Boolean(busy)} aria-busy={busy === `move-${w.id}`} onChange={(e) => move(w, e.target.value ? Number(e.target.value) : null, lane)} data-testid="bd-move"><option value="">{t('bd.noFront')}</option>{b.lanes.map((l) => <option key={l.id} value={l.id}>{l.code} {l.name}</option>)}</select>
          </div>
        )}
      </li>
    );
  };
  const Lane = ({ id, title, sub, tone, toneLabel, items, summary }) => (
    <section className={`mdm-panel st-lane${over === (id ?? 'none') ? ' is-over' : ''}`} aria-label={t('bd.laneOf', { f: title, n: items.length })} data-testid="bd-lane" data-front={title}
      onDragOver={(e) => { if (dragged.current) { e.preventDefault(); setOver(id ?? 'none'); } }} onDragLeave={() => setOver(null)}
      onDrop={(e) => { e.preventDefault(); setOver(null); const d = dragged.current; dragged.current = null; if (d && d.from !== id) move(d.w, id, d.from); }}>
      <h2 className="st-lane-h">{title} {tone && <StatusBadge status={tone} label={toneLabel} />}</h2>
      {sub && <p className="muted">{sub}</p>}{summary && <p className="muted" data-testid="bd-constraints">{summary}</p>}
      {items.length === 0 ? <p className="muted">{t('bd.none')}</p> : <ul className="st-cards">{items.map((w) => <Card key={w.id} w={w} lane={id} />)}</ul>}
    </section>
  );
  return (
    <section aria-labelledby="bd-h" data-testid="site-board" className={`hr-cls bd-pages${compact ? ' st-compact' : ''}`} aria-busy={Boolean(busy)}>
      <PageHeader id="bd-h" title={t('bd.title')} />
      <div className="no-print st-params"><SiteDay siteId={siteId} date={date} onSite={onSite} onDate={setDate} testId="bd" /></div>
      <div className="actions-row no-print st-params">
        <Field label={t('f.status')} name="status"><select id="bd-status" value={status} onChange={(e) => setStatus(e.target.value)} data-testid="bd-status"><option value="">{t('f.all')}</option>{WA_STATUSES.map((k) => <option key={k} value={k}>{t(`wst.${k}`)}</option>)}</select></Field>
        <button type="button" className="btn" aria-pressed={compact} onClick={() => setCompact(!compact)} data-testid="bd-zoom">{compact ? t('bd.zoomIn') : t('bd.zoomOut')}</button>
        <button type="button" className="btn" disabled={!undo || Boolean(busy)} onClick={() => undo && move(undo.w, undo.from, undo.to, true)} data-testid="bd-undo">{undo ? t('bd.undoOf', { w: undo.w.waNo, f: laneName(undo.from) }) : t('bd.undo')}</button>
        <button type="button" className="btn" onClick={() => window.print()} data-testid="bd-print">{t('act.print')}</button>
        {b?.can.create && <Link className="btn" to={`/site/work-authorisations?new=1&siteId=${siteId}&date=${date}`} data-testid="bd-new">{t('wa.new')}</Link>}
        {siteId && <button type="button" className="btn" aria-expanded={fronts} onClick={() => setFronts(!fronts)} data-testid="bd-fronts">{t('wf.title')}</button>}
      </div>
      <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bd-error" />
      {note && <p className="mdm-banner" role="status" data-testid="bd-note">{note}</p>}
      {fronts && siteId && <Fronts t={t} siteId={siteId} />}
      {!siteId && <p className="muted" data-testid="bd-pick">{t('f.chooseSiteFirst')}</p>}
      {siteId && q.isPending && <Skeleton label={t('bd.title')} rows={4} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {b && (
        <>
          <AsOf query={q} t={t} testid="bd-asof" />
          <p data-testid="bd-totals">{b.site.projectCode} · {b.site.code} {b.site.name} · {fmtDate(b.date)}: {t('bd.totals', { a: b.totals.authorised, w: b.totals.waiting, d: b.totals.draft, c: b.totals.closed, e: b.totals.emergencies })}</p>
          <p className="muted st-legend" data-testid="bd-legend">{t('bd.legend')} {['APPROVED', 'EMERGENCY', 'SUBMITTED', 'DRAFT', 'CLOSED'].map((k) => <StatusBadge key={k} status={WA_TONE[k]} label={t(`wst.${k}`)} />)}</p>
          {b.lanes.length === 0 && b.unassigned.length === 0 ? <p className="muted hr-links" data-testid="bd-empty">{t('bd.empty')} {b.can.create && <Link to={`/site/daily-plans?siteId=${siteId}&date=${date}`}>{t('dp.title')}</Link>}</p> : (
            <div className="st-board">
              {b.lanes.map((l) => <Lane key={l.id} id={l.id} title={`${l.code} ${l.name}`} sub={l.location} tone={FRONT_TONE[l.status]} toneLabel={t(`fs.${l.status}`)} summary={l.constraintsSummary} items={l.was.filter(show)} />)}
              {(b.unassigned.length > 0 || b.lanes.length === 0) && <Lane id={null} title={t('bd.noFront')} items={b.unassigned.filter(show)} />}
            </div>
          )}
        </>
      )}
    </section>
  );
}
