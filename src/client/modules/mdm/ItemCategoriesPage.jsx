import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { items, keyMaker } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './ItemCategoriesPage.css';

// Item Categories & Attribute Templates (Administration, part 06.03, FR-02): the category tree of the company (copied from the system tree the first time) and, for the chosen category, its code, code prefix
// (the series of its item codes), item types, steward role (who approves its new items), default HSN/SAC, GL mapping and the attribute template its items fill in (key, label, text/number/choice, unit,
// required). The procurement manager, the estimator and the system administrator change them with a reason; every change is in the history.
// P162: the chosen category (or a new one under a parent) is in the address; the form is checked on the page with an error summary that links to the field or attribute cell; opening another category with
// unsaved edits asks first; a save carries one key per body (a retry after a lost answer saves once) and the version read (someone else's change is a conflict, the entries stay, Reload shows theirs);
// people who may not change categories read them with that said.
const STEWARDS = [['PROCMGR', 'Procurement manager'], ['STOREMGR', 'Stores manager'], ['EST', 'Estimator'], ['PLANTMGR', 'Plant manager']];
const fresh = (parentId = null) => ({ id: null, parentId, code: '', name: '', nameHi: '', codePrefix: '', itemTypes: [], attributes: [], defaultHsn: '', glCode: '', stewardRole: 'PROCMGR', status: 'ACTIVE', reason: '' });
const fromCategory = (c) => ({ ...c, nameHi: c.nameHi ?? '', defaultHsn: c.defaultHsn ?? '', glCode: c.glCode ?? '', attributes: (c.attributes ?? []).map((a) => ({ ...a, options: Array.isArray(a.options) ? a.options.join(', ') : a.options ?? '', unit: a.unit ?? '' })), reason: '' });
const fromUrl = () => { const p = new URLSearchParams(window.location.search); const c = Number(p.get('category')); const n = p.get('new'); return c ? { category: c } : n != null ? { parent: Number(n) || null } : {}; };
const optionsOf = (a) => String(a.options ?? '').split(',').map((o) => o.trim()).filter(Boolean);
const shape = (e) => JSON.stringify(e ? [e.parentId ?? null, e.code, e.name, e.nameHi, e.codePrefix, [...e.itemTypes].sort(), e.attributes.map((a) => [a.key, a.label, a.type, a.type === 'enum' ? optionsOf(a) : [], a.unit ?? '', Boolean(a.required)]), e.defaultHsn, e.glCode, e.stewardRole, e.status] : null);

/** What is wrong with a category before it is sent; paths are the server's (attributes.<i>.<field>). */
export function checkCategory(e, tt) {
  const out = {};
  if (!/^[A-Z][A-Z0-9_]{1,19}$/.test(e.code.trim().toUpperCase())) out.code = tt('itemCategories.errCode');
  if (e.name.trim().length < 2) out.name = tt('itemCategories.errName');
  if (!/^[A-Z]{2,6}$/.test(e.codePrefix.trim().toUpperCase())) out.codePrefix = tt('itemCategories.errPrefix');
  if (!e.itemTypes.length) out.itemTypes = tt('itemCategories.errTypes');
  if (e.defaultHsn && !/^\d{4,8}$/.test(e.defaultHsn.trim())) out.defaultHsn = tt('itemCategories.errHsn');
  const keys = new Map();
  e.attributes.forEach((a, i) => {
    const k = a.key.trim();
    if (!/^[a-z][a-zA-Z0-9]{0,29}$/.test(k)) out[`attributes.${i}.key`] = tt('itemCategories.errKey');
    else if (keys.has(k)) out[`attributes.${i}.key`] = tt('itemCategories.errKeyTwice', { row: keys.get(k) + 1 });
    if (k && !keys.has(k)) keys.set(k, i);
    if (!a.label.trim()) out[`attributes.${i}.label`] = tt('itemCategories.errLabel');
    if (a.type === 'enum' && !optionsOf(a).length) out[`attributes.${i}.options`] = tt('itemCategories.errOptions');
  });
  if (e.reason.trim().length < 5) out.reason = tt('itemCategories.errReason');
  return out;
}

export default function ItemCategoriesPage() {
  const tt = useT('mdm');
  usePageTitle(tt('itemCategories.itemCategoriesAttributeTemplates'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['mdm', 'items', 'categories'], queryFn: items.categories, retry: false });
  const [edit, setEdit] = useState(null);
  const [base, setBase] = useState(null);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(null);
  const [want, setWant] = useState(fromUrl);
  const keyOf = useRef(keyMaker()).current;
  const hist = useQuery({ queryKey: ['mdm', 'items', 'category-history', edit?.id], queryFn: () => items.categoryHistory(edit.id), enabled: Boolean(edit?.id), retry: false });
  const dirty = Boolean(edit) && shape(edit) !== shape(base);
  // the address names what is open: ?category=<id>, or ?new=<parent id> (empty for a top category)
  useEffect(() => {
    if (!q.data || !want) return;
    if (want.category) { const c = q.data.rows.find((x) => x.id === want.category); if (c) { const e = fromCategory(c); setEdit(e); setBase(e); } else setNote(tt('itemCategories.unknown')); }
    else if ('parent' in want && q.data.canEdit) { const e = fresh(want.parent); setEdit(e); setBase(e); }
    setWant(null);
  }, [q.data, want, tt]);
  const where = !edit ? '' : edit.id ? `category=${edit.id}` : `new=${edit.parentId ?? ''}`;
  useEffect(() => {
    if (want) return; // the address is read first
    const p = new URLSearchParams(window.location.search);
    p.delete('category'); p.delete('new');
    if (where) { const [k, v] = where.split('='); p.set(k, v); }
    const url = `${window.location.pathname}${p.toString() ? `?${p}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [where, want]);
  useEffect(() => { if (!dirty) return undefined; const warn = (ev) => { ev.preventDefault(); ev.returnValue = ''; }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty]);
  if (q.error?.status === 403) return <NoPermission what="the item categories" permission="mdm.record.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={tt('itemCategories.loadingTheCategories')} rows={4} />;
  const { rows, types, canEdit } = q.data;
  const show = (e) => { setError(null); setNote(null); setAsked(null); setEdit(e); setBase(e); };
  const open = (c) => { const e = c.id ? fromCategory(c) : c; if (dirty && (edit.id !== e.id || e.id == null)) { setAsked(e); return; } show(e); };
  const set = (p) => setEdit((cur) => ({ ...cur, ...p }));
  const setAttr = (i, p) => set({ attributes: edit.attributes.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  const reload = async () => { const out = await q.refetch(); const c = out.data?.rows.find((x) => x.id === edit.id); if (c) show(fromCategory(c)); };
  const save = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    setNote(null);
    const problems = checkCategory(edit, tt);
    if (Object.keys(problems).length) { setError({ form: tt('itemCategories.correctTheFields'), fields: problems }); return; }
    setBusy(true); setError(null);
    const b = { parentId: edit.parentId ?? null, code: edit.code.trim(), name: edit.name.trim(), nameHi: edit.nameHi.trim() || null, codePrefix: edit.codePrefix.trim(), itemTypes: edit.itemTypes,
      attributes: edit.attributes.map((a) => ({ key: a.key.trim(), label: a.label.trim(), type: a.type, ...(a.type === 'enum' ? { options: optionsOf(a) } : {}), ...(a.unit?.trim() ? { unit: a.unit.trim() } : {}), required: Boolean(a.required) })),
      defaultHsn: edit.defaultHsn.trim() || null, glCode: edit.glCode.trim() || null, stewardRole: edit.stewardRole, status: edit.status, ...(edit.id ? { version: edit.rowVersion } : {}), reason: edit.reason.trim() };
    try {
      const out = await items.saveCategory(edit.id, b, keyOf(JSON.stringify([edit.id, b])));
      qc.invalidateQueries({ queryKey: ['mdm', 'items'] });
      show(fromCategory(out));
      setNote(tt('itemCategories.saved', { name: out.name, at: formatDateTime(new Date().toISOString()) }));
    } catch (err) {
      if (!err?.status) setError({ form: tt('itemCategories.notSent'), fields: {} });
      else if (err.status === 409) setError({ ...errorInfo(err), conflict: Boolean(edit.id) });
      else setError(errorInfo(err));
    } finally { setBusy(false); }
  };
  const fields = error?.fields ?? {};
  const err = { fields };
  const inv = (k) => (fields[k] ? { 'aria-invalid': true } : {});
  const labelOf = (p) => {
    const m = /^attributes\.(\d+)\.(\w+)$/.exec(p);
    if (m) return tt('itemCategories.attrRow', { n: Number(m[1]) + 1, field: { key: tt('itemCategories.key'), label: tt('itemCategories.label'), options: tt('itemCategories.choices'), type: tt('itemCategories.kind') }[m[2]] ?? m[2] });
    return { code: tt('itemCategories.codeRequired'), name: tt('itemCategories.nameRequired'), codePrefix: tt('itemCategories.codePrefixRequired'), itemTypes: tt('itemCategories.itemTypesRequired'), defaultHsn: tt('itemCategories.defaultHsnSac'), reason: tt('itemCategories.reasonRequired'), parentId: tt('itemCategories.under'), stewardRole: tt('itemCategories.stewardApprovesNewItems') }[p] ?? p;
  };
  const tree = (parent, depth) => rows.filter((c) => c.parentId === parent).map((c) => (
    <li key={c.id} className={`ic-depth-${Math.min(depth, 4)}`}><button type="button" className={`btn btn-small item-tree-node${edit?.id === c.id ? ' btn-primary' : ''}`} aria-current={edit?.id === c.id ? 'true' : undefined} onClick={() => open(c)} data-testid="ic-node">{c.name} <span className="muted small">{c.codePrefix} · {tt('itemCategories.itemsCount', { n: c.items })}</span>{c.status !== 'ACTIVE' ? ' ' + tt('itemCategories.notInUse') : ''}</button>
      {rows.some((x) => x.parentId === c.id) && <ul className="item-tree">{tree(c.id, depth + 1)}</ul>}</li>));
  const typeErr = fields.itemTypes;
  return (
    <section aria-labelledby="ic-title" data-testid="item-categories" className="ic-page">
      <PageHeader id="ic-title" title={tt('itemCategories.itemCategoriesAttributeTemplates')} />
      {!canEdit && <p className="muted small" data-testid="ic-readonly">{tt('itemCategories.readOnly')}</p>}
      {asked && <div className="mdm-banner ic-ask" role="alert" data-testid="ic-unsaved"><p>{tt('itemCategories.unsaved', { name: edit.name || edit.code || tt('itemCategories.newCategory') })}</p><div className="actions"><button type="button" className="btn" onClick={() => setAsked(null)} data-testid="ic-stay">{tt('itemCategories.stay')}</button><button type="button" className="btn btn-primary" onClick={() => show(asked)} data-testid="ic-discard">{tt('itemCategories.discardAndOpen')}</button></div></div>}
      <div className="item-master">
        <nav aria-label={tt('itemCategories.categories')} className="item-tree-pane"><p className="small muted" data-testid="ic-count">{tt('itemCategories.countLine', { n: rows.length, active: rows.filter((c) => c.status === 'ACTIVE').length })}</p><ul className="item-tree">{tree(null, 0)}</ul>{canEdit && <button type="button" className="btn btn-small" onClick={() => open(fresh(null))} data-testid="ic-new">{tt('itemCategories.newTopCategory')}</button>}</nav>
        <div className="item-list-pane">
          {note && !edit && <p className="mdm-banner" role="status" data-testid="ic-note">{note}</p>}
          {!edit ? <EmptyState title={tt('itemCategories.chooseACategory')} message={tt('itemCategories.chooseMessage')} /> : (
            <form onSubmit={save} aria-label={tt('itemCategories.category')} data-testid="ic-form" noValidate>
              <div className="ic-head"><h2>{edit.id ? edit.name : edit.parentId ? tt('itemCategories.newUnder', { name: rows.find((c) => c.id === edit.parentId)?.name ?? '' }) : tt('itemCategories.newCategory')}</h2>{edit.id && canEdit && <button type="button" className="btn btn-small" onClick={() => open(fresh(edit.id))} data-testid="ic-sub">{tt('itemCategories.addASubCategory')}</button>}</div>
              {note && <p className="mdm-banner" role="status" data-testid="ic-note">{note}</p>}
              <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
              {error?.conflict && <div className="actions"><button type="button" className="btn" onClick={reload} data-testid="ic-reload">{tt('itemCategories.reloadTheirs')}</button></div>}
              <fieldset className="mdm-fields" disabled={!canEdit}>
                <Field label={tt('itemCategories.codeRequired')} name="code" error={err} hint={tt('itemCategories.codeHint')}><input id="f-code" value={edit.code} maxLength={20} onChange={(e) => set({ code: e.target.value.toUpperCase() })} {...inv('code')} data-testid="ic-code" /></Field>
                <Field label={tt('itemCategories.nameRequired')} name="name" error={err}><input id="f-name" value={edit.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} {...inv('name')} data-testid="ic-name" /></Field>
                <Field label={tt('itemCategories.nameHindi')} name="nameHi" error={err}><input id="f-nameHi" lang="hi" value={edit.nameHi} maxLength={80} onChange={(e) => set({ nameHi: e.target.value })} /></Field>
                <Field label={tt('itemCategories.codePrefixRequired')} name="codePrefix" error={err} hint={edit.items ? tt('itemCategories.fixedTheCategoryHas') : tt('itemCategories.itemCodesArePrefix')}><input id="f-codePrefix" value={edit.codePrefix} maxLength={6} disabled={Boolean(edit.items)} onChange={(e) => set({ codePrefix: e.target.value.toUpperCase() })} {...inv('codePrefix')} data-testid="ic-prefix" /></Field>
                <Field label={tt('itemCategories.under')} name="parentId" error={err}><select id="f-parentId" value={edit.parentId ?? ''} onChange={(e) => set({ parentId: e.target.value ? Number(e.target.value) : null })} data-testid="ic-parent"><option value="">{tt('itemCategories.topLevel')}</option>{rows.filter((c) => c.id !== edit.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
                <Field label={tt('itemCategories.stewardApprovesNewItems')} name="stewardRole" error={err}><select id="f-stewardRole" value={edit.stewardRole} onChange={(e) => set({ stewardRole: e.target.value })} data-testid="ic-steward">{STEWARDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                <Field label={tt('itemCategories.defaultHsnSac')} name="defaultHsn" error={err}><input id="f-defaultHsn" inputMode="numeric" maxLength={8} value={edit.defaultHsn} onChange={(e) => set({ defaultHsn: e.target.value })} {...inv('defaultHsn')} data-testid="ic-hsn" /></Field>
                <Field label={tt('itemCategories.glMappingCode')} name="glCode" error={err}><input id="f-glCode" value={edit.glCode} maxLength={20} onChange={(e) => set({ glCode: e.target.value })} /></Field>
                <Field label={tt('itemCategories.inUse')} name="status" error={err}><select id="f-status" value={edit.status} onChange={(e) => set({ status: e.target.value })}><option value="ACTIVE">{tt('itemCategories.yes')}</option><option value="INACTIVE">{tt('itemCategories.no')}</option></select></Field>
              </fieldset>
              <fieldset disabled={!canEdit} data-field="f-itemTypes" aria-describedby={typeErr ? 'ic-types-err' : undefined}><legend>{tt('itemCategories.itemTypesRequired')}</legend>{typeErr && <span className="field-error" id="ic-types-err">{typeErr}</span>}<div className="actions-row">{types.map((t) => <label key={t.code} className="check"><input type="checkbox" checked={edit.itemTypes.includes(t.code)} onChange={(e) => set({ itemTypes: e.target.checked ? [...edit.itemTypes, t.code] : edit.itemTypes.filter((x) => x !== t.code) })} data-testid={`ic-type-${t.code}`} /> {t.label}</label>)}</div></fieldset>
              <fieldset disabled={!canEdit}><legend>{tt('itemCategories.attributeTemplate')}</legend>
                {edit.attributes.length === 0 ? <p className="muted small" data-testid="ic-no-attr">{tt('itemCategories.noAttributes')}</p> : (
                  <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('itemCategories.attributes')}><table className="grid ic-grid"><thead><tr><th>{tt('itemCategories.key')}</th><th>{tt('itemCategories.label')}</th><th>{tt('itemCategories.kind')}</th><th>{tt('itemCategories.choicesCommaSeparated')}</th><th>{tt('itemCategories.unit')}</th><th>{tt('itemCategories.required')}</th>{canEdit && <th><span className="sr-only">{tt('itemCategories.remove')}</span></th>}</tr></thead>
                    <tbody>{edit.attributes.map((a, i) => <tr key={i} data-testid="ic-attr">
                      <td data-label={tt('itemCategories.key')}><input id={`f-attributes-${i}-key`} aria-label={tt('itemCategories.keyOf', { n: i + 1 })} value={a.key} maxLength={30} onChange={(e) => setAttr(i, { key: e.target.value })} {...inv(`attributes.${i}.key`)} data-testid="ic-attr-key" />{fields[`attributes.${i}.key`] && <span className="field-error">{fields[`attributes.${i}.key`]}</span>}</td>
                      <td data-label={tt('itemCategories.label')}><input id={`f-attributes-${i}-label`} aria-label={tt('itemCategories.labelOf', { n: i + 1 })} value={a.label} maxLength={60} onChange={(e) => setAttr(i, { label: e.target.value })} {...inv(`attributes.${i}.label`)} data-testid="ic-attr-label" />{fields[`attributes.${i}.label`] && <span className="field-error">{fields[`attributes.${i}.label`]}</span>}</td>
                      <td data-label={tt('itemCategories.kind')}><select aria-label={tt('itemCategories.kindOf', { n: i + 1 })} value={a.type} onChange={(e) => setAttr(i, { type: e.target.value })} data-testid="ic-attr-type"><option value="text">{tt('itemCategories.text')}</option><option value="number">{tt('itemCategories.number')}</option><option value="enum">{tt('itemCategories.choice')}</option></select></td>
                      <td data-label={tt('itemCategories.choices')}>{a.type === 'enum' ? <><input id={`f-attributes-${i}-options`} aria-label={tt('itemCategories.choicesOf', { n: i + 1 })} value={a.options ?? ''} onChange={(e) => setAttr(i, { options: e.target.value })} {...inv(`attributes.${i}.options`)} data-testid="ic-attr-options" />{fields[`attributes.${i}.options`] && <span className="field-error">{fields[`attributes.${i}.options`]}</span>}</> : '—'}</td>
                      <td data-label={tt('itemCategories.unit')}><input aria-label={tt('itemCategories.unitOf', { n: i + 1 })} value={a.unit ?? ''} maxLength={10} onChange={(e) => setAttr(i, { unit: e.target.value })} /></td>
                      <td data-label={tt('itemCategories.required')}><label className="check"><input type="checkbox" checked={Boolean(a.required)} onChange={(e) => setAttr(i, { required: e.target.checked })} /><span className="sr-only">{tt('itemCategories.requiredOf', { n: i + 1 })}</span></label></td>
                      {canEdit && <td><button type="button" className="btn btn-small" aria-label={tt('itemCategories.removeOf', { n: i + 1 })} onClick={() => set({ attributes: edit.attributes.filter((_, j) => j !== i) })}>{tt('itemCategories.remove')}</button></td>}</tr>)}</tbody></table></div>)}
                {canEdit && <button type="button" className="btn btn-small" onClick={() => set({ attributes: [...edit.attributes, { key: '', label: '', type: 'text', options: '', unit: '', required: false }] })} data-testid="ic-attr-add">{tt('itemCategories.addAnAttribute')}</button>}
              </fieldset>
              {canEdit && <><Field label={tt('itemCategories.reasonRequired')} name="reason" error={err}><input id="f-reason" maxLength={300} value={edit.reason} onChange={(e) => set({ reason: e.target.value })} {...inv('reason')} data-testid="ic-reason" /></Field>
                <div className="actions"><button type="button" className="btn" onClick={() => { if (dirty) show(base); else setEdit(null); }} disabled={busy} data-testid="ic-cancel">{dirty ? tt('itemCategories.undoChanges') : tt('itemCategories.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="ic-save">{busy ? tt('itemCategories.saving') : tt('itemCategories.save')}</button></div></>}
              {edit.id && <p className="small ic-links"><Link to={`/admin/items?category=${edit.id}`}>{tt('itemCategories.itemsOfThisCategory')}</Link></p>}
              {hist.data?.rows?.length > 0 && <><h3>{tt('itemCategories.history')}</h3><ul className="mdm-list" data-testid="ic-history">{hist.data.rows.map((h, i) => <li key={i}>{formatDateTime(h.at)} · {h.action} · {h.by}{h.reason ? `: ${h.reason}` : ''}</li>)}</ul></>}
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
