import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ItemSelector from '../../platform/items/ItemSelector.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { addDays, fmtQty, pc } from './api.js';
import { checkMr } from './mr-checks.js';
import { FormSummary, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './proc-cls.css';

// New Material Request (part 15.01, FR-01), a phone screen: the site, the day it is needed, the work authorisation, and the items with their quantity; under each line the free stock at the site, in nearby stores and in the central warehouse.
// It is saved as a draft or sent for approval to the construction manager.
// P410: the request checked before it is saved (the site, a required-by date not before today, at least one line, each with a quantity above zero) in a summary whose lines move to the field, what was
// typed kept when the server refuses; sending asked first; both buttons with a working label and never pressed twice; every control at 44 px by class and the sending buttons at the large target; each
// line a labelled group. The stock shown, the approval and who may raise a request stay the server's.
function Stock({ t, projectId, siteId, line }) {
  const q = useQuery({ queryKey: ['proc', 'avail', projectId, siteId, line.itemId], queryFn: () => pc.availability(projectId, siteId, line.itemId), enabled: Boolean(projectId && siteId && line.itemId), retry: false });
  if (q.isError) return <p className="muted small" role="status" data-testid="mr-stock-error">{t('mrn.stockFailed')}</p>;
  if (!q.data) return <p className="muted small" aria-live="polite">{q.isPending && siteId ? t('p.loadingStock') : t('p.chooseSite')}</p>;
  const a = q.data; const need = Number(line.qty) || 0;
  return (
    <section className="mdm-panel" data-testid="mr-stock" aria-label={`${t('p.stock')}: ${line.code}`}>
      <strong>{t('p.stock')}</strong>
      {a.stores.length === 0 ? <p className="muted">{t('p.noStock')}</p> : <ul>{a.stores.map((s) => <li key={s.storeCode} data-testid="mr-store">{s.storeName} ({t(`p.rel.${s.relation}`)}): <strong>{fmtQty(s.freeQty)}</strong> {line.uom}</li>)}</ul>}
      {need > 0 && a.controlQty >= need && <p><StatusBadge status="AT_RISK" label={t('p.coversNeed', { n: fmtQty(a.controlQty) })} /></p>}
    </section>
  );
}

export default function MaterialRequestNewPage() {
  const t = useT('proc'); usePageTitle(t('p.mrNew'));
  const pq = useQuery({ queryKey: ['proc', 'projects'], queryFn: pc.projects, retry: false });
  const [f, setF] = useState({ projectId: '', siteId: '', requiredBy: addDays(3), priority: 'NORMAL', waId: '', purpose: '' }); const [lines, setLines] = useState([]); const [picking, setPicking] = useState(false);
  const act = useAct('proc'); const { busy, error } = act;
  const projects = (pq.data ?? []).filter((p) => p.canRaiseMr); const projectId = f.projectId || (projects[0] ? String(projects[0].id) : '');
  const oq = useQuery({ queryKey: ['proc', 'mr-options', projectId], queryFn: () => pc.mrOptions(projectId), enabled: Boolean(projectId), retry: false });
  const o = oq.data; const siteId = f.siteId || (o?.sites?.length === 1 ? String(o.sites[0].id) : '');
  if (pq.error?.status === 403) return <NoPermission what={t('p.mrNew')} permission="proc.material_request.create" />;
  if (pq.isPending) return <Skeleton label={t('p.mrNew')} rows={4} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  const set = (k, v) => setF({ ...f, [k]: v }); const setLine = (i, k, v) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const pick = (items) => setLines([...lines, ...items.filter((it) => !lines.some((l) => l.itemId === it.id)).map((it) => ({ itemId: it.id, code: it.code, name: it.name, uoms: it.uoms ?? [it.uom], uom: it.uom, qty: '', wbsId: '', costCodeId: '' }))]);
  const body = () => ({ projectId: Number(projectId), siteId: Number(siteId), requiredBy: f.requiredBy, priority: f.priority, waId: f.waId ? Number(f.waId) : null, purpose: f.purpose.trim() || null, lines: lines.map((l) => ({ itemId: l.itemId, qty: Number(l.qty), uom: l.uom, wbsId: l.wbsId ? Number(l.wbsId) : null, costCodeId: l.costCodeId ? Number(l.costCodeId) : null })) });
  const save = async (send) => {
    const found = checkMr({ ...f, projectId, siteId }, lines, { today: o?.today ?? null });
    if (Object.keys(found).length) { act.setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(found).map(([k, v]) => [k, t(`check.${v}`)])) }); return; }
    if (send && !act.ask(t('mrn.sendAsk', { n: lines.length }))) return;
    const d = await act.run(send ? 'send' : 'save', async () => { const x = await pc.mrCreate(body()); if (send) await pc.mrAct(x.id, 'submit'); return x; }, null);
    if (d?.id) navigateTo(`/proc/material-requests?id=${d.id}`);
  };
  const was = (o?.was ?? []).filter((w) => !siteId || String(w.siteId) === String(siteId));
  const fieldOf = { projectId: ['mrn-project', t('p.project')], siteId: ['mrn-site', t('p.site')], requiredBy: ['mrn-required', t('p.requiredBy')], priority: ['mrn-priority', t('p.priority')], waId: ['mrn-wa', t('p.wa')], purpose: ['mrn-purpose', t('p.purpose')], lines: ['mrn-add', t('p.lines')] };
  lines.forEach((l, i) => { fieldOf[`lines.${i}.qty`] = [`mrn-qty-${i}`, `${t('p.qty')} · ${l.code}`]; fieldOf[`lines.${i}.uom`] = [`mrn-uom-${i}`, `${t('p.uom')} · ${l.code}`]; fieldOf[`lines.${i}.wbsId`] = [`mrn-wbs-${i}`, `${t('p.wbs')} · ${l.code}`]; fieldOf[`lines.${i}.costCodeId`] = [`mrn-code-${i}`, `${t('p.costCode')} · ${l.code}`]; fieldOf[`lines.${i}.itemId`] = [`mrn-qty-${i}`, l.code]; });
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [...(fieldOf[k] ?? ['mrn-save', k]), m]);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="mrn-h" data-testid="proc-mr-new">
      <PageHeader id="mrn-h" title={t('p.mrNew')} subtitle={t('p.mrNewHelp')} />
      {projects.length === 0 && <section className="mdm-panel" aria-labelledby="mrn-none-h" data-testid="mrn-none"><h2 id="mrn-none-h">{t('p.noProject')}</h2><p className="muted">{t('p.noProjectBody')}</p></section>}
      <form className="mdm-panel pr-form" onSubmit={(e) => { e.preventDefault(); save(false); }} aria-labelledby="mrn-h" noValidate>
        <FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="mrn-error" />
        <div className="form-grid">
          <Field label={t('p.project')} name="projectId" error={error}><select id="mrn-project" value={projectId} onChange={(e) => setF({ ...f, projectId: e.target.value, siteId: '', waId: '' })} data-testid="mrn-project">{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
          <Field label={t('p.site')} name="siteId" error={error}><select id="mrn-site" value={siteId} onChange={(e) => setF({ ...f, siteId: e.target.value, waId: '' })} data-testid="mrn-site"><option value="">{t('p.choose')}</option>{(o?.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}</select></Field>
          <Field label={t('p.requiredBy')} name="requiredBy" error={error}><input id="mrn-required" type="date" value={f.requiredBy} min={o?.today} onChange={(e) => set('requiredBy', e.target.value)} data-testid="mrn-required" /></Field>
          <Field label={t('p.priority')} name="priority" error={error}><select id="mrn-priority" value={f.priority} onChange={(e) => set('priority', e.target.value)} data-testid="mrn-priority">{['LOW', 'NORMAL', 'HIGH', 'URGENT'].map((x) => <option key={x} value={x}>{t(`p.pri.${x}`)}</option>)}</select></Field>
          <Field label={t('p.wa')} name="waId" error={error}><select id="mrn-wa" value={f.waId} onChange={(e) => set('waId', e.target.value)} data-testid="mrn-wa"><option value="">{t('p.noWa')}</option>{was.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</select></Field>
          <Field label={t('p.purpose')} name="purpose" error={error}><input id="mrn-purpose" value={f.purpose} maxLength={500} onChange={(e) => set('purpose', e.target.value)} data-testid="mrn-purpose" /></Field>
        </div>
        <h2 id="mrn-lines-h">{t('p.lines')} ({lines.length})</h2>
        {lines.length === 0 && <p className="muted" data-testid="mrn-no-lines">{t('p.noLines')}</p>}
        {lines.map((l, i) => (
          <fieldset key={l.itemId} className="mdm-panel pr-line" data-testid="mrn-line">
            <legend>{l.code} · {l.name}</legend>
            <div className="form-grid">
              <Field label={t('p.qty')} name={`lines.${i}.qty`} error={error}><input id={`mrn-qty-${i}`} type="number" inputMode="decimal" min="0" step="0.001" value={l.qty} onChange={(e) => setLine(i, 'qty', e.target.value)} data-testid="mrn-qty" /></Field>
              <Field label={t('p.uom')} name={`lines.${i}.uom`} error={error}><select id={`mrn-uom-${i}`} value={l.uom} onChange={(e) => setLine(i, 'uom', e.target.value)} data-testid="mrn-uom">{l.uoms.map((u) => <option key={u} value={u}>{u}</option>)}</select></Field>
              <Field label={t('p.wbs')} name={`lines.${i}.wbsId`} error={error}><select id={`mrn-wbs-${i}`} value={l.wbsId} onChange={(e) => setLine(i, 'wbsId', e.target.value)} data-testid="mrn-wbs"><option value="">{t('p.none')}</option>{(o?.wbs ?? []).map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</select></Field>
              <Field label={t('p.costCode')} name={`lines.${i}.costCodeId`} error={error}><select id={`mrn-code-${i}`} value={l.costCodeId} onChange={(e) => setLine(i, 'costCodeId', e.target.value)} data-testid="mrn-code"><option value="">{t('p.none')}</option>{(o?.costCodes ?? []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
            </div>
            <Stock t={t} projectId={projectId} siteId={siteId} line={l} />
            <div className="pr-actions"><button type="button" className="btn" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label={t('mrn.removeOf', { c: l.code })} data-testid="mrn-remove">{t('p.removeLine')}</button></div>
          </fieldset>
        ))}
        <div className="pr-actions pr-big"><button type="button" id="mrn-add" className="btn" onClick={() => setPicking(true)} data-testid="mrn-add">{t('p.addItems')}</button></div>
        <ItemSelector open={picking} onClose={() => setPicking(false)} onPick={pick} types={['MATERIAL', 'CONSUMABLE', 'SPARE', 'TOOL', 'RETURNABLE']} title={t('p.addItems')} />
        <div className="actions-row pr-actions pr-big">
          <button type="submit" id="mrn-save" className="btn" disabled={Boolean(busy) || projects.length === 0} aria-busy={busy === 'save'} data-testid="mrn-save">{busy === 'save' ? t('cls.working') : t('p.saveDraft')}</button>
          <button type="button" className="btn btn-primary" disabled={Boolean(busy) || projects.length === 0} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="mrn-send">{busy === 'send' ? t('cls.working') : t('p.send')}</button>
        </div>
      </form>
    </section>
  );
}
