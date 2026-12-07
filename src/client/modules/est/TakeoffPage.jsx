import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { DISCIPLINES, est, measurePreview, mto, qty } from './api.js';
import { DrawingViewer, RevisePanel, lineLabel, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from '../hr/AsOf.jsx';
import FormSummary from '../hr/FormSummary.jsx';
import ReasonPanel from '../hr/ReasonPanel.jsx';
import useAct from '../hr/useAct.js';
import '../hr/hr-pages.css';
import { checkSheetHead, checkTakeoffLines } from './checks.js';

// Take-off Sheet (part 09.02, FR-01, FR-03, FR-05, FR-06): the measurement lines of a drawing revision, each by a formula template (concrete volume, plaster area, excavation and so on: number x length x breadth x height
// less deductions), beside the drawing; an engineering MTO lists line items with specs and quantities as given (typed or pasted from the design tool). The checker releases a revision; a new drawing revision is a new revision
// of the sheet with its delta; a released take-off explodes into materials and feeds the quantities of a draft estimate.
// P295: the header and the lines checked first (title, project, drawing; each line described, its dimensions from 0, deductions not above the measured quantity, a quantity as given with its item on a take-off,
// the unit) in a summary naming the line and field, linked to the cell, the server's refusals worded the same way, what was typed kept; sending, deleting and applying ask first; withdraw and cancel ask their
// reason on the page, a new revision its drawing revision (and, released, why) on the page; one action at a time; read time in India time; the estimate and BBS links by right; 44 px targets.
const FIELD = { boqItemRef: ['ref', 'to.boqRef'], description: ['desc', 'items.description'], location: ['location', 'to.location'], template: ['tpl', 'to.template'], spec: ['spec', 'to.spec'], nos: ['nos', 'to.nos'], length: ['length', 'dim.length'], breadth: ['breadth', 'dim.breadth'], height: ['height', 'dim.height'], deduction: ['ded', 'to.deduct'], quantity: ['direct', 'items.qty'], uom: ['uom', 'items.uom'], workItemId: ['work', 'to.workItem'], materialItemId: ['desc', 'to.workItem'] };
const HEAD = { title: ['to-f-title', 'head.title'], projectId: ['to-project', 'new.project'], drawingRef: ['to-f-drawing', 'to.drawingRef'], drawingRev: ['to-f-rev', 'to.drawingRev'], kind: ['to-f-kind', 'to.kind'], discipline: ['to-f-discipline', 'to.discipline'] };
export const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', SUPERSEDED: 'CANCELLED' };
const fromLine = (l) => ({ boqItemRef: l.boqItemRef ?? '', description: l.description, location: l.location ?? '', template: l.template, workItemId: l.workItemId, materialItemId: l.materialItemId, spec: l.spec ?? '', nos: l.nos ?? '1', length: l.length ?? '', breadth: l.breadth ?? '', height: l.height ?? '', deduction: l.deduction ?? '0', quantity: l.template === 'DIRECT' ? l.quantity : '', uom: l.uom, saved: l.quantity });
const blank = (template) => ({ boqItemRef: '', description: '', location: '', template, workItemId: null, materialItemId: null, spec: '', nos: '1', length: '', breadth: '', height: '', deduction: '0', quantity: '', uom: '', saved: null });
const s = (v) => (v === '' || v == null ? null : String(v));
const toBody = (l) => ({ boqItemRef: s(l.boqItemRef), description: l.description.trim(), location: s(l.location), template: l.template, workItemId: l.workItemId || null, materialItemId: l.materialItemId || null, spec: s(l.spec), nos: s(l.nos) ?? '1', length: s(l.length), breadth: s(l.breadth), height: s(l.height), deduction: s(l.deduction) ?? '0', quantity: l.template === 'DIRECT' ? s(l.quantity) : null, uom: s(l.uom) });
/** Rows pasted from a design tool: tag, description, spec, quantity, unit (tab-separated). */
const pasted = (text) => String(text).split(/\r?\n/).filter((x) => x.trim()).map((x) => x.split('\t')).filter((c) => !/^tag|^ref/i.test(c[0] ?? '')).map((c) => ({ ...blank('DIRECT'), boqItemRef: (c[0] ?? '').trim(), description: (c[1] ?? '').trim(), spec: (c[2] ?? '').trim(), quantity: (c[3] ?? '').trim().replace(/,/g, ''), uom: (c[4] ?? '').trim() }));

export default function TakeoffPage() {
  const t = useT('est');
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const sp = useSearch(); const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['est', 'takeoff', id], queryFn: () => mto.takeoff(id), enabled: Boolean(id), retry: false });
  const tq = useQuery({ queryKey: ['est', 'templates'], queryFn: mto.templates, retry: false });
  const dq = useQuery({ queryKey: ['est', 'drafts'], queryFn: () => est.list({ 'filter[status]': 'DRAFT', pageSize: 100 }), enabled: q.data?.status === 'APPROVED' && perms.includes('est.estimate.view'), retry: false });
  const x = q.data; const tpls = x?.templates ?? tq.data ?? [];
  usePageTitle(x ? x.ref : t('to.new'));
  const act = useAct('est'); const { busy, run, ask, error, setError, note, setNote } = act;
  const [h, setH] = useState({ kind: 'TAKEOFF', discipline: 'CIVIL', title: '', projectId: sp.get('projectId') ? Number(sp.get('projectId')) : null, drawingRef: '', drawingRev: '' });
  const [lines, setLines] = useState([]); const [paste, setPaste] = useState(''); const [estimateId, setEstimateId] = useState(''); const [revising, setRevising] = useState(false); const [reviseError, setReviseError] = useState(null);
  useEffect(() => { if (x) { setLines(x.lines.map(fromLine)); setEstimateId(x.estimateId ?? ''); } }, [x?.id, x?.rowVersion]);
  const go = (r) => { if (r?.id) navigateTo(`/est/takeoff?id=${r.id}`, { force: true }); };
  const working = (k, label) => (busy === k ? t('cls.working') : label);
  const words = (local) => Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`)]));
  const links = <p className="small hr-links" data-testid="to-links"><Link to="/est/takeoffs">{t('to.list')}</Link>{perms.includes('est.bb.view') && <> · <Link to="/est/bbs">{t('bbs.list')}</Link></>}{perms.includes('est.estimate.view') && <> · <Link to="/est/estimates">{t('list.title')}</Link></>}</p>;
  if (!id) {
    const save = async (e) => {
      e.preventDefault();
      const local = checkSheetHead(h);
      if (Object.keys(local).length) { setError({ form: t('cls.fixFirst'), fields: words(local) }); return; }
      go(await run('create', () => mto.createTakeoff({ ...h, title: h.title.trim(), drawingRef: h.drawingRef.trim(), drawingRev: h.drawingRev.trim() || null })));
    };
    return (
      <section aria-labelledby="to-new-h" data-testid="takeoff-new" className="hr-cls bd-pages">
        <PageHeader id="to-new-h" title={t('to.new')} />
        <form className="mdm-panel mdm-fields" noValidate onSubmit={save} aria-label={t('to.new')}>
          <div className="hr-full"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [HEAD[k]?.[0] ?? 'to-f-title', HEAD[k] ? t(HEAD[k][1]) : k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="to-error" /></div>
          <Field label={t('to.kind')} name="kind" error={error}><select id="to-f-kind" value={h.kind} onChange={(e) => setH({ ...h, kind: e.target.value })} data-testid="to-kind"><option value="TAKEOFF">{t('kind.TAKEOFF')}</option><option value="ENGINEERING">{t('kind.ENGINEERING')}</option></select></Field>
          <Field label={t('to.discipline')} name="discipline" error={error}><select id="to-f-discipline" value={h.discipline} onChange={(e) => setH({ ...h, discipline: e.target.value })} data-testid="to-discipline">{DISCIPLINES.map((d) => <option key={d} value={d}>{t(`disc.${d}`)}</option>)}</select></Field>
          <Field label={t('head.title')} name="title" error={error}><input id="to-f-title" value={h.title} maxLength={200} onChange={(e) => setH({ ...h, title: e.target.value })} required data-testid="to-title" /></Field>
          <LookupField id="to-project" label={t('new.project')} lookup="iam/projects" value={h.projectId} onChange={(v) => setH({ ...h, projectId: v })} required error={error?.fields?.projectId} />
          <Field label={t('to.drawingRef')} name="drawingRef" error={error}><input id="to-f-drawing" value={h.drawingRef} maxLength={60} onChange={(e) => setH({ ...h, drawingRef: e.target.value })} required data-testid="to-drawing" /></Field>
          <Field label={t('to.drawingRev')} name="drawingRev" error={error}><input id="to-f-rev" value={h.drawingRev} maxLength={40} onChange={(e) => setH({ ...h, drawingRev: e.target.value })} data-testid="to-drawing-rev" /></Field>
          <div className="actions hr-full"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => navigateTo('/est/takeoffs')} data-testid="to-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="to-create">{working('create', t('to.create'))}</button></div>
        </form>
        {links}
      </section>
    );
  }
  if (q.error?.status === 403) return <NoPermission what={t('to.list')} permission="est.takeoff.view" />;
  if (q.isPending) return <Skeleton label={t('to.list')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const edit = x.can.edit; const eng = x.kind === 'ENGINEERING';
  const set = (i, patch) => setLines(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const tplOf = (code) => tpls.find((p) => p.code === code);
  const ASKS = {
    withdraw: { go: t('act.withdraw'), send: (r) => mto.takeoffAct(id, 'withdraw', { reason: r }), done: t('obj.withdrawn') },
    cancel: { go: t('act.cancel'), send: (r) => mto.takeoffAct(id, 'cancel', { reason: r }), done: t('obj.cancelled') },
  };
  const asked = act.asking && ASKS[act.asking];
  const item = (k) => { const l = lineLabel(t, k, lines, Object.fromEntries(Object.entries(FIELD).map(([f, [, lb]]) => [f, lb])), (r) => r.boqItemRef || r.description); return l ? [`to-${FIELD[l.field]?.[0] ?? 'desc'}-${l.i}`, l.label] : [HEAD[k]?.[0] ?? 'to-lines', HEAD[k] ? t(HEAD[k][1]) : t(`fld.${k}`, { defaultValue: k })]; };
  const summary = <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [...item(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="to-error" />;
  const save = (e) => {
    e.preventDefault();
    const local = checkTakeoffLines(lines, tpls, { kind: x.kind });
    if (Object.keys(local).length) { setError({ form: t('cls.fixFirst'), fields: words(local) }); return; }
    run('save', () => mto.takeoffLines(id, { lines: lines.map(toBody), version: x.rowVersion }), t('to.saved'));
  };
  const total = x.items.reduce((a, it) => a + Number(it.qty), 0);
  const targets = (dq.data?.data ?? []).filter((r) => !x.projectId || r.projectId === x.projectId);
  const cell = (i, f) => `to-${f}-${i}`;
  return (
    <section aria-labelledby="to-h" data-testid="takeoff" data-status={x.status} className="hr-cls bd-pages">
      <header>
        <PageHeader id="to-h" title={<>{t(`kind.${x.kind}`)} {x.ref} <StatusBadge status={TONE[x.status]} label={x.statusLabel} /></>} subtitle={<>{x.title} · {x.project?.name ?? x.tender?.docNo} · {t('to.drawingIs', { ref: x.drawingRef, rev: x.drawingRev ?? '–' })} · {x.disciplineLabel}</>} />
        <AsOf query={q} t={t} testid="to-asof" />
        {summary}{note && <p className="mdm-banner" role="status" data-testid="to-note">{note}</p>}
        <div className="actions-row no-print" data-testid="to-actions">
          {x.can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (ask(t('to.sendAsk', { ref: x.ref, n: x.lines.length }))) run('submit', () => mto.takeoffAct(id, 'submit'), t('to.sent')); }} data-testid="to-submit">{working('submit', t('to.send'))}</button>}
          {x.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="to-withdraw">{t('act.withdraw')}</button>}
          {x.can.revise && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setReviseError(null); setRevising(true); }} data-testid="to-revise">{t('to.revise')}</button>}
          <button type="button" className="btn" onClick={() => navigateTo(`/est/mto-delta?kind=takeoff&id=${id}`)} data-testid="to-delta">{t('to.delta')}</button>
          <button type="button" className="btn" onClick={() => navigateTo(`/est/mto-explosion?kind=takeoff&id=${id}`)} data-testid="to-explosion">{t('to.explosion')}</button>
          {x.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="to-cancel">{t('act.cancel')}</button>}
          {x.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} onClick={async () => { if (ask(t('act.confirmDelete'))) { const r = await run('delete', () => mto.removeTakeoff(id)); if (r) navigateTo('/est/takeoffs', { force: true }); } }} data-testid="to-delete">{t('act.delete')}</button>}
          {x.can.print && <a className="btn" href={`/api/v1/est/takeoffs/${id}/print`} target="_blank" rel="noreferrer" data-testid="to-print">{t('act.print')}</a>}
        </div>
        {asked && <ReasonPanel title={`${asked.go}: ${x.ref}`} label={t('act.reason')} short={t('act.why')} go={asked.go} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (r) => Boolean(await run(act.asking, () => asked.send(r), asked.done, act.setAskError))} onClose={act.stop} testid="to-reason" />}
        {revising && <RevisePanel title={`${t('to.revise')}: ${x.ref}`} needsReason={x.status === 'APPROVED'} busy={Boolean(busy)} error={reviseError?.form}
          onSend={async (b) => { const r = await run('revise', () => mto.takeoffAct(id, x.status === 'APPROVED' ? 'amend' : 'revisions', b), t('to.revised'), setReviseError); if (r) go(r); return Boolean(r); }} onClose={() => setRevising(false)} testid="to-revise-panel" />}
      </header>
      <div className="split-view" style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 26.25rem), 1fr))' }}>
        <form noValidate onSubmit={save} aria-label={t('to.lines')} data-testid="to-lines" id="to-lines" tabIndex={-1}>
          <h2>{t('to.lines')}</h2>
          <div className="table-wrap" role="region" aria-label={t('to.lines')} tabIndex={0}><table className="data-table">
            <caption className="sr-only">{t('to.linesCaption', { n: lines.length })}</caption>
            <thead><tr><th scope="col">{t('to.boqRef')}</th><th scope="col">{t('items.description')}</th><th scope="col">{t('to.location')}</th><th scope="col">{t('to.template')}</th>{eng ? <th scope="col">{t('to.spec')}</th> : <><th scope="col">{t('to.nos')}</th><th scope="col">{t('dim.length')}</th><th scope="col">{t('dim.breadth')}</th><th scope="col">{t('to.hd')}</th><th scope="col">{t('to.deduct')}</th></>}<th scope="col">{t('items.qty')}</th><th scope="col">{t('items.uom')}</th>{edit && <th scope="col"><span className="sr-only">{t('act.remove')}</span></th>}</tr></thead>
            <tbody>{lines.map((l, i) => {
              const tpl = tplOf(l.template); const v = measurePreview(tpl, l); const dis = (d) => !edit || !tpl?.dims.includes(d);
              const bad = (f) => Boolean(error?.fields?.[`lines.${i}.${f}`]) || undefined;
              return (
                <tr key={i} data-testid={`to-row-${i}`}>
                  <td data-label={t('to.boqRef')}><input id={cell(i, 'ref')} value={l.boqItemRef} onChange={(e) => set(i, { boqItemRef: e.target.value })} disabled={!edit} size={6} maxLength={40} aria-label={t('to.boqRef')} aria-invalid={bad('boqItemRef')} data-testid={`to-ref-${i}`} /></td>
                  <td data-label={t('items.description')}><input id={cell(i, 'desc')} value={l.description} onChange={(e) => set(i, { description: e.target.value })} disabled={!edit} aria-label={t('items.description')} aria-invalid={bad('description')} data-testid={`to-desc-${i}`} />{!eng && edit && <LookupField id={cell(i, 'work')} label={t('to.workItem')} lookup="mdm/items" value={l.workItemId} onChange={(w) => set(i, { workItemId: w })} compact />}</td>
                  <td data-label={t('to.location')}><input id={cell(i, 'location')} value={l.location} onChange={(e) => set(i, { location: e.target.value })} disabled={!edit} maxLength={200} aria-label={t('to.location')} data-testid={`to-location-${i}`} /></td>
                  <td data-label={t('to.template')}><select id={cell(i, 'tpl')} value={l.template} onChange={(e) => set(i, { template: e.target.value, uom: '' })} disabled={!edit} aria-label={t('to.template')} aria-invalid={bad('template')} data-testid={`to-tpl-${i}`}>{tpls.filter((p) => (eng ? p.code === 'DIRECT' : true)).map((p) => <option key={p.code} value={p.code}>{t(`tpl.${p.code}`)}</option>)}</select></td>
                  {eng ? <td data-label={t('to.spec')}><input id={cell(i, 'spec')} value={l.spec} onChange={(e) => set(i, { spec: e.target.value })} disabled={!edit} aria-label={t('to.spec')} data-testid={`to-spec-${i}`} /></td> : <>
                    <td data-label={t('to.nos')}><input id={cell(i, 'nos')} type="number" min="0" step="0.001" inputMode="decimal" value={l.nos} onChange={(e) => set(i, { nos: e.target.value })} disabled={!edit || l.template === 'DIRECT'} size={4} aria-label={t('to.nos')} aria-invalid={bad('nos')} data-testid={`to-nos-${i}`} /></td>
                    {['length', 'breadth', 'height'].map((d) => <td key={d} data-label={t(`dim.${d}`)}><input id={cell(i, d)} type="number" min="0" step="0.001" inputMode="decimal" value={l[d]} onChange={(e) => set(i, { [d]: e.target.value })} disabled={dis(d)} size={5} aria-label={t(`dim.${d}`)} aria-invalid={bad(d)} data-testid={`to-${d}-${i}`} /></td>)}
                    <td data-label={t('to.deduct')}><input id={cell(i, 'ded')} type="number" min="0" step="0.001" inputMode="decimal" value={l.deduction} onChange={(e) => set(i, { deduction: e.target.value })} disabled={!edit || l.template === 'DIRECT'} size={5} aria-label={t('to.deduct')} aria-invalid={bad('deduction')} data-testid={`to-ded-${i}`} /></td></>}
                  <td data-label={t('items.qty')} data-testid={`to-qty-${i}`}>{l.template === 'DIRECT' ? <input id={cell(i, 'direct')} type="number" min="0" step="0.001" inputMode="decimal" value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} disabled={!edit} size={6} aria-label={t('items.qty')} aria-invalid={bad('quantity')} data-testid={`to-direct-${i}`} /> : v == null ? '—' : qty(v)}</td>
                  <td data-label={t('items.uom')}><input id={cell(i, 'uom')} value={l.uom || tpl?.uom || ''} onChange={(e) => set(i, { uom: e.target.value })} disabled={!edit} size={4} maxLength={20} aria-label={t('items.uom')} aria-invalid={bad('uom')} data-testid={`to-uom-${i}`} /></td>
                  {edit && <td><button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => setLines(lines.filter((_, k) => k !== i))} aria-label={t('items.removeRow', { no: l.boqItemRef || l.description || i + 1 })} data-testid={`to-remove-${i}`}>✕</button></td>}
                </tr>);
            })}</tbody>
          </table></div>
          {lines.length === 0 && <p className="muted" data-testid="to-no-lines">{t('to.noLines')}</p>}
          {edit && <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => setLines([...lines, blank(eng ? 'DIRECT' : 'CONCRETE_VOLUME')])} data-testid="to-add">{t('to.addLine')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="to-save">{working('save', t('to.saveLines'))}</button></div>}
          {edit && eng && (<div className="mdm-fields"><Field label={t('to.paste')} name="paste" hint={t('to.pasteHint')}><textarea rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} data-testid="to-paste" /></Field><button type="button" className="btn" disabled={!paste.trim()} onClick={() => { const add = pasted(paste); setLines([...lines, ...add]); setPaste(''); setNote(t('to.pasted', { n: add.length })); }} data-testid="to-paste-add">{t('to.pasteAdd')}</button> {perms.includes('xl.import.use') && <Link to="/import">{t('imp.center')}</Link>}</div>)}
          <h2>{t('to.byItem')}</h2>
          <ul className="mdm-list" data-testid="to-items">{x.items.map((it) => <li key={`${it.ref}|${it.uom}`}>{it.ref ?? it.description}: <strong>{qty(it.qty)}</strong> {it.uom} <span className="muted small">({t('to.lineCount', { n: it.lines })})</span></li>)}</ul>
          {x.items.length > 0 && <p className="small muted" data-testid="to-saved-note">{t('to.savedFigures', { n: x.lines.length, q: qty(Math.round(total * 1000) / 1000) })}</p>}
          {x.status === 'APPROVED' && perms.includes('est.estimate.view') && (
            <div className="mdm-panel mdm-fields" data-testid="to-apply">
              <h2>{t('to.applyTitle')}</h2>
              <Field label={t('to.estimateId')} name="estimateId" hint={targets.length ? t('to.applyHint') : t('to.noDraft')}><select id="to-estimate" value={estimateId} onChange={(e) => setEstimateId(e.target.value)} data-testid="to-estimate"><option value="">–</option>{targets.map((r) => <option key={r.id} value={r.id}>{r.ref} · {r.title}</option>)}</select></Field>
              <button type="button" className="btn btn-primary" disabled={Boolean(busy) || !estimateId} aria-busy={busy === 'apply'} onClick={async () => { const e = targets.find((r) => String(r.id) === String(estimateId)); if (!ask(t('to.applyAsk', { ref: x.ref, est: e?.ref ?? estimateId }))) return; const r = await run('apply', () => mto.takeoffAct(id, 'apply', { estimateId: Number(estimateId) || null })); if (r) setNote(t('to.applied', { n: r.matched.length, m: r.unmatched.length })); }} data-testid="to-apply-go">{working('apply', t('to.apply'))}</button>
            </div>)}
        </form>
        <DrawingViewer entity="mto_takeoff" entityId={id} canEdit={edit} />
      </div>
      <h2>{t('tab.versions')}</h2>
      <ul className="mdm-list" data-testid="to-revisions">{x.revisions.map((r) => <li key={r.id}>{r.id === id ? <strong>R{r.revisionNo}</strong> : <Link to={`/est/takeoff?id=${r.id}`}>R{r.revisionNo}</Link>} · {r.drawingRev ?? '–'} · {r.statusLabel} · {r.createdBy}</li>)}</ul>
      {links}
    </section>
  );
}
