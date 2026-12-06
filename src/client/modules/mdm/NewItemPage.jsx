import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { formatDateTime } from '../../platform/format.js';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { items, keyMaker, mdm } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './NewItemPage.css';

// New Item (Administration, part 06.03): a wizard. 1 Category and type; 2 the attributes of the category's template (required ones marked, choices offered); 3 name, units (base and item conversions), tax
// codes (the category's HSN/SAC by default, its GST rate on the date) and tracking; 4 review, with the near-identical items of the category found by the server (FR-07) before anything is sent. Sending makes a
// request that the steward of the category approves. A draft of the wizard is kept in this browser until it is sent.
// P161: the step is in the address; a draft kept from before is offered (resume or start again) rather than filled in silently; each step is checked on the page with an error summary that links to the
// field (attributes by name, units with their factor, numbers as numbers) and the server's answer for a field lands on it; "Start again" asks on the page; sending carries one key per body (a retry after a lost
// answer makes one request) and says so while it is sent.
const STEPS = ['category', 'specification', 'units', 'review'];
const DRAFT_KEY = 'erp.mdm.new-item';
const NUM = /^\d{1,13}(\.\d{1,4})?$/;
const blank = (category) => ({ categoryId: category ?? '', itemType: '', spec: {}, name: '', nameHi: '', description: '', baseUom: '', uoms: [], hsnSac: '', gstRate: '', stockTracked: false, batchTracked: false, serialTracked: false, shelfLifeDays: '', reorderLevel: '', reorderQuantity: '', standardRate: '', preferredBrands: '', justification: '' });
const touched = (v) => Boolean(v && (v.categoryId || v.name || v.itemType || Object.values(v.spec ?? {}).some(Boolean)));
/** The draft kept in this browser: { v, step, at }, or a bare wizard value from before P161. */
const readDraft = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null'); if (!d) return null; return d.v ? d : { v: d, step: 0, at: null }; } catch { return null; } };

/** What is wrong with one step of the wizard (paths are the server's field names; spec.<key> for an attribute, uoms.<i>.<field> for a unit). */
export function checkStep(step, v, cat, tt) {
  const e = {};
  if (step === 0) {
    if (!cat) e.categoryId = tt('newItem.errCategory');
    if (!v.itemType) e.itemType = tt('newItem.errType');
  }
  if (step === 1 && cat) for (const a of cat.attributes) {
    const x = String(v.spec[a.key] ?? '').trim();
    if (a.required && !x) e[`spec.${a.key}`] = tt('newItem.errAttr', { label: a.label });
    else if (x && a.type === 'number' && !/^-?\d+(\.\d+)?$/.test(x)) e[`spec.${a.key}`] = tt('newItem.errNumber');
  }
  if (step === 2) {
    if (!v.name.trim()) e.name = tt('newItem.errName');
    if (!v.baseUom) e.baseUom = tt('newItem.errUom');
    v.uoms.forEach((u, i) => {
      if (!u.uom && !String(u.factorToBase).trim()) return;
      if (!u.uom) e[`uoms.${i}.uom`] = tt('newItem.errAltUom');
      else if (u.uom === v.baseUom) e[`uoms.${i}.uom`] = tt('newItem.errAltSame');
      else if (v.uoms.findIndex((x) => x.uom === u.uom) !== i) e[`uoms.${i}.uom`] = tt('newItem.errAltTwice');
      if (!NUM.test(String(u.factorToBase).trim()) || Number(u.factorToBase) <= 0) e[`uoms.${i}.factorToBase`] = tt('newItem.errFactor');
    });
    if (v.hsnSac && !/^\d{4,8}$/.test(v.hsnSac.trim())) e.hsnSac = tt('newItem.errHsn');
    for (const k of ['standardRate', 'reorderLevel', 'reorderQuantity']) if (String(v[k] ?? '').trim() && !NUM.test(String(v[k]).trim())) e[k] = tt('newItem.errAmount');
    if (v.shelfLifeDays && !/^\d{1,5}$/.test(String(v.shelfLifeDays).trim())) e.shelfLifeDays = tt('newItem.errDays');
  }
  return e;
}

export default function NewItemPage() {
  const tt = useT('mdm');
  usePageTitle(tt('newItem.newItem'));
  const cats = useQuery({ queryKey: ['mdm', 'items', 'categories'], queryFn: items.categories, retry: false });
  const units = useQuery({ queryKey: ['mdm', 'common', 'uom', 'all'], queryFn: () => mdm.common('uom', { limit: 200, offset: 0 }), retry: false, staleTime: 300_000 });
  const sp = new URLSearchParams(window.location.search);
  // from Item Migration: the old material the new item replaces (a conversion keeps its code; a sample request line gives the name and the unit)
  const legacy = sp.get('legacySource') ? { source: sp.get('legacySource'), key: sp.get('legacyKey') ?? '' } : null;
  const fromCategory = Number(sp.get('category')) || '';
  // a draft from before is offered, not used silently (it may be someone's half-finished item from last week)
  const [kept, setKept] = useState(() => { if (legacy) return null; const d = readDraft(); return d && touched(d.v) ? d : null; });
  const [v, setV] = useState(() => {
    if (legacy) { const [desc, unit] = legacy.source === 'sample-request-line' ? legacy.key.split('|') : ['', '']; return { ...blank(Number(sp.get('category')) || ''), name: desc ?? '', baseUom: unit ?? '' }; }
    return blank(fromCategory);
  });
  // the step follows into the address; a reload offers the kept draft, which resumes at its step
  const [step, setStep] = useState(0);
  const [check, setCheck] = useState(null);
  const [ack, setAck] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const keyOf = useRef(keyMaker()).current;
  useEffect(() => { if (legacy || kept) return; try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ v, step, at: new Date().toISOString() })); } catch { /* storage off */ } }, [v, step, legacy, kept]);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (step === 0) p.delete('step'); else p.set('step', STEPS[step]);
    const url = `${window.location.pathname}${p.toString() ? `?${p}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [step]);
  if (cats.error?.status === 403) return <NoPermission what="the item catalogue" permission="mdm.record.view" />;
  if (cats.isError) return <ErrorState error={cats.error} onRetry={cats.refetch} />;
  if (cats.isPending) return <Skeleton label={tt('newItem.loadingTheCategories')} rows={4} />;
  const cat = cats.data.rows.find((c) => c.id === Number(v.categoryId));
  const set = (p) => setV((cur) => ({ ...cur, ...p }));
  const body = () => ({ categoryId: Number(v.categoryId), itemType: v.itemType, name: v.name.trim(), nameHi: v.nameHi || null, description: v.description || null, spec: Object.fromEntries(Object.entries(v.spec).filter(([, x]) => x !== '')), baseUom: v.baseUom,
    hsnSac: v.hsnSac.trim() || null, gstRate: v.gstRate || null, stockTracked: v.stockTracked, batchTracked: v.batchTracked, serialTracked: v.serialTracked, shelfLifeDays: v.shelfLifeDays ? Number(v.shelfLifeDays) : null,
    reorderLevel: v.reorderLevel || undefined, reorderQuantity: v.reorderQuantity || undefined, standardRate: v.standardRate || undefined, preferredBrands: v.preferredBrands.split(',').map((b) => b.trim()).filter(Boolean), uoms: v.uoms.filter((u) => u.uom && u.factorToBase) });
  const fail = (fields) => setError({ form: tt('newItem.correctTheFields'), fields });
  const next = async () => {
    if (busy) return;
    setError(null);
    const problems = checkStep(step, v, cat, tt);
    if (Object.keys(problems).length) { fail(problems); return; }
    if (step === 2) {
      setBusy(true);
      try { const c = await items.check(body()); setCheck(c); setAck(false); if (c.errors.length) { fail(Object.fromEntries(c.errors.map((e) => [e.field, e.message]))); return; } } catch (e) { setError(e?.status ? errorInfo(e) : { form: tt('newItem.notChecked'), fields: {} }); return; } finally { setBusy(false); }
    }
    setStep(step + 1);
  };
  const send = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    const b = { ...body(), justification: v.justification.trim() || undefined, acknowledgeDuplicates: ack, ...(legacy ? { legacy: { ...legacy, ...(legacy.source === 'conversion' ? { code: legacy.key } : {}) } } : {}) };
    try {
      const r = await items.create(b, keyOf(JSON.stringify(b)));
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* storage off */ }
      navigateTo(`/admin/items/item?id=${r.item.id}&sent=1`, { force: true });
    } catch (e) {
      if (!e?.status) setError({ form: tt('newItem.notSent'), fields: {} });
      else if (e.code === 'DUPLICATE_WARNING') setError({ ...errorInfo(e), form: e.message });
      else setError(errorInfo(e));
    } finally { setBusy(false); }
  };
  const resume = () => { setV({ ...blank(null), ...kept.v }); setStep(Math.min(Math.max(0, kept.step ?? 0), 2)); setKept(null); setError(null); };
  const startAgain = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* storage off */ } setV(blank(fromCategory)); setStep(0); setKept(null); setCheck(null); setAck(false); setError(null); setAsking(false); };
  const fields = error?.fields ?? {};
  const labelOf = (p) => {
    const m = /^spec\.(.+)$/.exec(p); if (m) return cat?.attributes.find((a) => a.key === m[1])?.label ?? m[1];
    const u = /^uoms\.(\d+)\.(\w+)$/.exec(p); if (u) return tt('newItem.unitRow', { n: Number(u[1]) + 1, field: u[2] === 'uom' ? tt('newItem.unit') : tt('newItem.factor') });
    return { categoryId: tt('newItem.categoryRequired'), itemType: tt('newItem.typeRequired'), name: tt('newItem.nameRequired'), baseUom: tt('newItem.baseUnitRequired'), hsnSac: tt('newItem.hsnSac'), gstRate: tt('newItem.gstRate'), standardRate: tt('newItem.standardRatePerBase'), reorderLevel: tt('newItem.reorderLevel'), reorderQuantity: tt('newItem.reorderQuantity'), shelfLifeDays: tt('newItem.shelfLifeDays'), justification: tt('newItem.whyIsThisItem'), spec: tt('newItem.specification') }[p] ?? p;
  };
  const err = { fields };
  const inv = (k) => (fields[k] ? { 'aria-invalid': true } : {});
  const catLabel = (c) => `${cats.data.rows.find((p) => p.id === c.parentId)?.name ? `${cats.data.rows.find((p) => p.id === c.parentId).name} › ` : ''}${c.name}`;
  return (
    <section aria-labelledby="ni-title" data-testid="new-item" className="ni-page">
      <PageHeader id="ni-title" title={tt('newItem.newItem')} />
      {legacy && <p className="mdm-banner" role="note" data-testid="ni-legacy">{tt('newItem.replacesTheOldMaterial')}{legacy.key.replace('|', ', unit ')}”{legacy.source === 'conversion' ? `; the item keeps the code ${legacy.key} and its conversions` : ''}{tt('newItem.onceApprovedTheOld')}</p>}
      {kept && <div className="mdm-banner ni-kept" role="status" data-testid="ni-draft"><p>{kept.at ? tt('newItem.draftFrom', { at: formatDateTime(kept.at), name: kept.v.name || tt('newItem.noNameYet') }) : tt('newItem.draftKept', { name: kept.v.name || tt('newItem.noNameYet') })}</p><div className="actions"><button type="button" className="btn btn-primary" onClick={resume} data-testid="ni-resume">{tt('newItem.resume')}</button><button type="button" className="btn" onClick={startAgain} data-testid="ni-fresh">{tt('newItem.startAgain')}</button></div></div>}
      <ol className="wizard-steps" aria-label={tt('newItem.steps')}>{STEPS.map((s, i) => <li key={s} aria-current={i === step ? 'step' : undefined} className={i === step ? 'is-current' : i < step ? 'is-done' : ''}>{i + 1}. {tt(`newItem.step_${s}`)}</li>)}</ol>
      {error && <div data-testid="ni-error"><ErrorSummary formError={error.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} /></div>}
      {step === 0 && (
        <fieldset className="mdm-fields"><legend>{tt('newItem.categoryAndType')}</legend>
          <Field label={tt('newItem.categoryRequired')} name="categoryId" error={err}><select id="f-categoryId" value={v.categoryId} onChange={(e) => set({ categoryId: e.target.value, itemType: '', spec: {} })} {...inv('categoryId')} data-testid="ni-category"><option value="">{tt('newItem.choose')}</option>{cats.data.rows.filter((c) => c.status === 'ACTIVE').map((c) => <option key={c.id} value={c.id}>{catLabel(c)}</option>)}</select></Field>
          <Field label={tt('newItem.typeRequired')} name="itemType" error={err}><select id="f-itemType" value={v.itemType} onChange={(e) => set({ itemType: e.target.value })} disabled={!cat} {...inv('itemType')} data-testid="ni-type"><option value="">{tt('newItem.choose')}</option>{(cat?.itemTypes.length ? cat.itemTypes : cats.data.types.map((t) => t.code)).map((t) => <option key={t} value={t}>{cats.data.types.find((x) => x.code === t)?.label ?? t}</option>)}</select></Field>
          {cat && <p className="muted small">{tt('newItem.approvedByThe')}{' '}{cat.stewardRole === 'PROCMGR' ? tt('newItem.procurementManager') : cat.stewardRole === 'STOREMGR' ? tt('newItem.storesManager') : cat.stewardRole === 'EST' ? tt('newItem.estimator') : tt('newItem.plantManager')}{tt('newItem.codeFromTheSeries', { codePrefix: cat.codePrefix ?? '' })}</p>}
        </fieldset>
      )}
      {step === 1 && (
        <fieldset className="mdm-fields"><legend>{tt('newItem.specificationOf', { name: cat.name ?? '' })}</legend>
          {cat.attributes.length === 0 && <p className="muted">{tt('newItem.thisCategoryHasNo')}</p>}
          {cat.attributes.map((a) => (
            <Field key={a.key} label={`${a.label}${a.unit ? ` (${a.unit})` : ''}${a.required ? ` (${tt('newItem.required')})` : ''}`} name={`spec.${a.key}`} error={err}>
              {a.type === 'enum' ? <select id={`f-spec-${a.key}`} value={v.spec[a.key] ?? ''} onChange={(e) => set({ spec: { ...v.spec, [a.key]: e.target.value } })} {...inv(`spec.${a.key}`)} data-testid={`ni-spec-${a.key}`}><option value="">{tt('newItem.choose')}</option>{a.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
                : <input id={`f-spec-${a.key}`} inputMode={a.type === 'number' ? 'decimal' : undefined} value={v.spec[a.key] ?? ''} onChange={(e) => set({ spec: { ...v.spec, [a.key]: e.target.value } })} {...inv(`spec.${a.key}`)} data-testid={`ni-spec-${a.key}`} />}
            </Field>))}
        </fieldset>
      )}
      {step === 2 && (
        <fieldset className="mdm-fields"><legend>{tt('newItem.nameUnitsAndTax')}</legend>
          <Field label={tt('newItem.nameRequired')} name="name" error={err}><input id="f-name" value={v.name} maxLength={160} onChange={(e) => set({ name: e.target.value })} {...inv('name')} data-testid="ni-name" /></Field>
          <Field label={tt('newItem.nameHindi')} name="nameHi" error={err}><input id="f-nameHi" lang="hi" value={v.nameHi} maxLength={160} onChange={(e) => set({ nameHi: e.target.value })} /></Field>
          <Field label={tt('newItem.description')} name="description" error={err}><textarea id="f-description" rows="2" value={v.description} maxLength={1000} onChange={(e) => set({ description: e.target.value })} /></Field>
          <Field label={tt('newItem.baseUnitRequired')} name="baseUom" error={err} hint={tt('newItem.baseUnitHint')}><select id="f-baseUom" value={v.baseUom} onChange={(e) => set({ baseUom: e.target.value })} {...inv('baseUom')} data-testid="ni-uom"><option value="">{tt('newItem.choose')}</option>{(units.data?.rows ?? []).map((u) => <option key={u.id} value={u.code}>{u.code} {u.name}</option>)}</select></Field>
          <div className="mdm-card ni-units"><h3 className="small">{tt('newItem.otherUnitsOfThis')}</h3>
            {v.uoms.map((u, i) => <div key={i} className="actions-row" data-testid="ni-alt-row"><Field label={tt('newItem.unit')} name={`uoms.${i}.uom`} error={err}><select id={`f-uoms-${i}-uom`} value={u.uom} onChange={(e) => set({ uoms: v.uoms.map((x, j) => (j === i ? { ...x, uom: e.target.value } : x)) })} {...inv(`uoms.${i}.uom`)} data-testid="ni-alt-uom"><option value="">{tt('newItem.choose')}</option>{(units.data?.rows ?? []).map((x) => <option key={x.id} value={x.code}>{x.code}</option>)}</select></Field><Field label={tt('newItem.factorLabel', { uom: u.uom || tt('newItem.unit'), base: v.baseUom || tt('newItem.baseUnits') })} name={`uoms.${i}.factorToBase`} error={err}><input id={`f-uoms-${i}-factorToBase`} inputMode="decimal" value={u.factorToBase} onChange={(e) => set({ uoms: v.uoms.map((x, j) => (j === i ? { ...x, factorToBase: e.target.value } : x)) })} {...inv(`uoms.${i}.factorToBase`)} data-testid="ni-alt-factor" /></Field><button type="button" className="btn btn-small" aria-label={tt('newItem.removeUnit', { n: i + 1 })} onClick={() => set({ uoms: v.uoms.filter((_, j) => j !== i) })}>{tt('newItem.remove')}</button></div>)}
            <button type="button" className="btn btn-small" onClick={() => set({ uoms: [...v.uoms, { uom: '', factorToBase: '' }] })} data-testid="ni-add-uom">{tt('newItem.addAUnit')}</button></div>
          <Field label={tt('newItem.hsnSac')} name="hsnSac" error={err} hint={cat?.defaultHsn ? tt('newItem.hsnDefault', { hsn: cat.defaultHsn }) : null}><input id="f-hsnSac" inputMode="numeric" value={v.hsnSac} maxLength={8} onChange={(e) => set({ hsnSac: e.target.value })} {...inv('hsnSac')} data-testid="ni-hsn" /></Field>
          <Field label={tt('newItem.gstRate')} name="gstRate" error={err} hint={tt('newItem.gstDefault')}><input id="f-gstRate" value={v.gstRate} maxLength={12} onChange={(e) => set({ gstRate: e.target.value.toUpperCase() })} /></Field>
          <Field label={tt('newItem.standardRatePerBase')} name="standardRate" error={err} hint={tt('newItem.rateHint', { uom: v.baseUom || tt('newItem.baseUnit') })}><input id="f-standardRate" inputMode="decimal" value={v.standardRate} onChange={(e) => set({ standardRate: e.target.value })} {...inv('standardRate')} data-testid="ni-rate" /></Field>
          <label className="check"><input type="checkbox" checked={v.stockTracked} onChange={(e) => set({ stockTracked: e.target.checked, ...(e.target.checked ? {} : { batchTracked: false, serialTracked: false }) })} data-testid="ni-stock" />{' '}{tt('newItem.keptInStock')}</label>
          <label className="check"><input type="checkbox" checked={v.batchTracked} disabled={!v.stockTracked} onChange={(e) => set({ batchTracked: e.target.checked })} />{' '}{tt('newItem.batchTracked')}</label>
          <label className="check"><input type="checkbox" checked={v.serialTracked} disabled={!v.stockTracked} onChange={(e) => set({ serialTracked: e.target.checked })} />{' '}{tt('newItem.serialNumbers')}</label>
          {v.batchTracked && <Field label={tt('newItem.shelfLifeDays')} name="shelfLifeDays" error={err}><input id="f-shelfLifeDays" inputMode="numeric" value={v.shelfLifeDays} onChange={(e) => set({ shelfLifeDays: e.target.value })} {...inv('shelfLifeDays')} /></Field>}
          {v.stockTracked && <><Field label={tt('newItem.reorderLevelIn', { uom: v.baseUom || tt('newItem.baseUnit') })} name="reorderLevel" error={err}><input id="f-reorderLevel" inputMode="decimal" value={v.reorderLevel} onChange={(e) => set({ reorderLevel: e.target.value })} {...inv('reorderLevel')} data-testid="ni-reorder" /></Field><Field label={tt('newItem.reorderQuantityIn', { uom: v.baseUom || tt('newItem.baseUnit') })} name="reorderQuantity" error={err}><input id="f-reorderQuantity" inputMode="decimal" value={v.reorderQuantity} onChange={(e) => set({ reorderQuantity: e.target.value })} {...inv('reorderQuantity')} /></Field></>}
          <Field label={tt('newItem.preferredBrandsCommaSeparated')} name="preferredBrands" error={err}><input id="f-preferredBrands" value={v.preferredBrands} onChange={(e) => set({ preferredBrands: e.target.value })} /></Field>
        </fieldset>
      )}
      {step === 3 && (
        <div data-testid="ni-review">
          <dl className="kv-list"><div className="kv"><dt>{tt('newItem.category')}</dt><dd>{cat.name}</dd></div><div className="kv"><dt>{tt('newItem.type')}</dt><dd>{cats.data.types.find((t) => t.code === v.itemType)?.label}</dd></div><div className="kv"><dt>{tt('newItem.name')}</dt><dd>{v.name}</dd></div>
            <div className="kv"><dt>{tt('newItem.specification')}</dt><dd>{Object.entries(v.spec).filter(([, x]) => x).map(([k, x]) => `${cat.attributes.find((a) => a.key === k)?.label ?? k}: ${x}`).join(' · ') || '—'}</dd></div><div className="kv"><dt>{tt('newItem.units')}</dt><dd>{v.baseUom}{v.uoms.filter((u) => u.uom).map((u) => `, 1 ${u.uom} = ${u.factorToBase} ${v.baseUom}`).join('')}</dd></div>
            <div className="kv"><dt>{tt('newItem.hsnSac')}</dt><dd>{v.hsnSac || (cat.defaultHsn ? tt('newItem.hsnDefault', { hsn: cat.defaultHsn }) : '—')}</dd></div>{v.standardRate && <div className="kv"><dt>{tt('newItem.standardRatePerBase')}</dt><dd className="num">₹{v.standardRate} / {v.baseUom}</dd></div>}</dl>
          {check?.duplicates?.length ? <div className="mdm-check" role="status" data-testid="ni-duplicates"><p><strong>{tt('newItem.thisLooksLike')}</strong></p><ul>{check.duplicates.map((d) => <li key={d.id}><a href={`/admin/items/item?id=${d.id}`} onClick={(e) => { e.preventDefault(); navigateTo(`/admin/items/item?id=${d.id}`); }}>{d.code} {d.name}</a> · {d.rule}</li>)}</ul><label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="ni-ack" />{' '}{tt('newItem.iCheckedThisIs')}</label></div> : <p className="muted" data-testid="ni-no-duplicates">{tt('newItem.noItemOfThis')}</p>}
          <Field label={tt('newItem.whyIsThisItem')} name="justification" error={err}><textarea id="f-justification" rows="2" value={v.justification} maxLength={500} onChange={(e) => set({ justification: e.target.value })} data-testid="ni-why" /></Field>
        </div>
      )}
      {asking && <div className="mdm-banner" role="alert" data-testid="ni-ask"><p>{tt('newItem.throwAway')}</p><div className="actions"><button type="button" className="btn" onClick={() => setAsking(false)} data-testid="ni-keep">{tt('newItem.keepTheDraft')}</button><button type="button" className="btn btn-primary" onClick={startAgain} data-testid="ni-discard">{tt('newItem.startAgain')}</button></div></div>}
      <div className="actions ni-actions">
        <button type="button" className="btn" onClick={() => setAsking(true)} disabled={busy} data-testid="ni-cancel">{tt('newItem.cancel')}</button>
        {step > 0 && <button type="button" className="btn" onClick={() => { setError(null); setStep(step - 1); }} disabled={busy} data-testid="ni-back">{tt('newItem.back')}</button>}
        {step < 3 ? <button type="button" className="btn btn-primary" onClick={next} disabled={busy || Boolean(kept)} aria-busy={busy} data-testid="ni-next">{busy ? tt('newItem.checking') : tt('newItem.next')}</button> : <button type="button" className="btn btn-primary" disabled={busy || (check?.duplicates?.length > 0 && !ack)} aria-busy={busy} onClick={send} data-testid="ni-send">{busy ? tt('newItem.sending') : tt('newItem.sendForApproval')}</button>}
      </div>
    </section>
  );
}
