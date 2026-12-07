import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { WP_TYPES, ordered, st } from './api.js';
import { checkWorkPackage } from './checks.js';
import { AsOf, FormSummary, useAct } from '../bd/cls.js';
import ProjectPicker from './ProjectPicker.jsx';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Work Package (part 10.03, FR-03): one work package: code, name, type (self, subcontract, procurement), owner and the WBS nodes it groups. A node is in one work package of each type; closed work packages are reopened before they change.
// P313: read in India time with Refresh; one action at a time, each saying it is working; closing, reopening and deleting asked first, closing and reopening sent with the version read (a change by another
// person is refused, not overwritten); the work package checked before sending (a code of up to 40, a name) in a summary linked to the field, the values kept; the nodes a labelled group; 44 px targets.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { code: 'wp-f-code', name: 'wp-f-name', type: 'wp-f-type', ownerUser: 'wp-f-owner', wbsIds: 'wp-nodes' };
export default function WorkPackagePage() {
  const t = useT('proj');
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const pidParam = Number(sp.get('projectId')) || null;
  const wq = useQuery({ queryKey: ['proj', 'wp', id], queryFn: () => st.wp(id), enabled: Boolean(id), retry: false });
  const w = wq.data; const projectId = w?.projectId ?? pidParam;
  const tq = useQuery({ queryKey: ['proj', 'wbs', projectId], queryFn: () => st.tree(projectId), enabled: Boolean(projectId), retry: false });
  const [f, setF] = useState(null); const act = useAct('proj'); const { error, note, busy } = act;
  usePageTitle(w ? `${w.code} ${w.name}` : t('wp.new'));
  if (id && wq.error?.status === 403) return <NoPermission what={t('wp.title')} permission="proj.wbs.view" />;
  if (id && wq.isPending) return <Skeleton label={t('wp.title')} rows={4} />;
  if (id && wq.isError) return <ErrorState error={wq.error} onRetry={wq.refetch} />;
  if (!id && !projectId) return <section aria-labelledby="wp-h" data-testid="wp-pick" className="hr-cls bd-pages"><PageHeader id="wp-h" title={t('wp.new')} /><ProjectPicker route="/proj/work-package" projectId={null} testId="wp-project" /></section>;
  if (tq.isPending && projectId) return <Skeleton label={t('wp.title')} rows={4} />;
  if (tq.isError) return tq.error?.status === 403 ? <NoPermission what={t('wp.title')} permission="proj.wbs.view" /> : <ErrorState error={tq.error} onRetry={tq.refetch} />;
  const tree = tq.data; const can = tree.can.edit; const form = f ?? { code: w?.code ?? '', name: w?.name ?? '', type: w?.type ?? 'SELF', ownerUser: w?.ownerUser ?? '', description: w?.description ?? '', wbsIds: w?.wbsIds ?? [], status: w?.status ?? 'ACTIVE' };
  const set = (k, v) => setF({ ...form, [k]: v });
  const run = (fn, done, key = 'save') => act.run(key, fn, done);
  const label = { code: t('wbs.code'), name: t('f.name'), type: t('f.type'), ownerUser: t('wp.owner'), wbsIds: t('wp.nodes') };
  const closed = w?.status === 'CLOSED';
  const submit = async (e) => {
    e.preventDefault();
    const bad = checkWorkPackage(form); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const b = { code: form.code.trim(), name: form.name.trim(), type: form.type, ownerUser: form.ownerUser || null, description: form.description.trim() || null, wbsIds: form.wbsIds };
    if (w) { const r = await run(() => st.updateWp(w.id, { ...b, version: w.rowVersion }), t('wbs.saved')); if (r) setF(null); }
    else { const r = await run(() => st.createWp({ projectId, ...b }), t('wp.created')); if (r) navigateTo(`/proj/work-package?id=${r.id}`, { force: true }); }
  };
  const nodes = ordered(tree.nodes).filter((n) => n.status === 'ACTIVE');
  const leaf = (n) => !tree.nodes.some((c) => c.parentId === n.id);
  return (
    <section aria-labelledby="wp-h" data-testid="work-package" data-status={w?.status} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="wp-h" title={<>{w ? `${w.code} · ${w.name}` : t('wp.new')} {w && <StatusBadge status={w.status === 'ACTIVE' ? 'ACTIVE' : w.status === 'CLOSED' ? 'COMPLETED' : 'DRAFT'} label={w.statusLabel} />}</>} subtitle={<>{tree.project.code} · {tree.project.name}{w ? ` · ${w.typeLabel}` : ''}</>} />
      {w && <AsOf query={wq} t={t} testid="wp-asof" />}
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k] ?? 'wp-f-code', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="wp-error" />
      {note && <p className="mdm-banner" role="status" data-testid="wp-note">{note}</p>}
      {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
      <form className="mdm-panel" onSubmit={submit} noValidate aria-label={t('wp.title')} data-testid="wp-form">
        <div className="form-grid">
          <Field label={t('wbs.code')} name="code" error={error}><input value={form.code} onChange={(e) => set('code', e.target.value)} maxLength={40} required disabled={!can || closed} id="wp-f-code" data-testid="wp-f-code" /></Field>
          <Field label={t('f.name')} name="name" error={error}><input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={200} required disabled={!can || closed} id="wp-f-name" data-testid="wp-f-name" /></Field>
          <Field label={t('f.type')} name="type" error={error}><select value={form.type} onChange={(e) => set('type', e.target.value)} disabled={!can || closed} id="wp-f-type" data-testid="wp-f-type">{WP_TYPES.map((k) => <option key={k} value={k}>{t(`wp.type.${k}`)}</option>)}</select></Field>
          <LookupField id="wp-f-owner" label={t('wp.owner')} lookup="proj/people" valueKey="code" value={form.ownerUser} onChange={(v) => set('ownerUser', v)} />
        </div>
        <fieldset data-testid="wp-nodes" id="wp-nodes" tabIndex={-1}><legend>{t('wp.nodes')}</legend>
          {nodes.length === 0 ? <p className="muted">{t('wp.noNodes')} <Link to={`/proj/wbs?projectId=${projectId}`}>{t('wbs.title')}</Link></p> : (
            <ul className="mdm-list">{nodes.map((n) => <li key={n.id}><label><input type="checkbox" checked={form.wbsIds.includes(n.id)} disabled={!can || closed} onChange={(e) => set('wbsIds', e.target.checked ? [...form.wbsIds, n.id] : form.wbsIds.filter((i) => i !== n.id))} data-testid={`wp-node-${n.code}`} /> <span style={{ paddingInlineStart: `${(n.level - 1) * 12}px` }}>{n.code} {n.name}{leaf(n) ? '' : ` (${t('wp.group')})`}</span></label></li>)}</ul>
          )}
        </fieldset>
        {can && <div className="actions">
          {w && !closed && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'close'} onClick={() => { if (act.ask(t('wp.closeAsk', { code: w.code }))) run(() => st.updateWp(w.id, { status: 'CLOSED', version: w.rowVersion }), t('wp.closed'), 'close'); }} data-testid="wp-close">{t('wp.close')}</button>}
          {w && closed && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'reopen'} onClick={() => { if (act.ask(t('wp.reopenAsk', { code: w.code }))) run(() => st.updateWp(w.id, { status: 'ACTIVE', version: w.rowVersion }), t('wp.reopened'), 'reopen'); }} data-testid="wp-reopen">{t('wp.reopen')}</button>}
          {w && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('wp.deleteAsk', { code: w.code, n: (w.wbsIds ?? []).length }))) { const r = await run(() => st.removeWp(w.id), null, 'delete'); if (r) navigateTo('/proj/work-packages', { force: true }); } }} data-testid="wp-delete">{t('act.delete')}</button>}
          {!closed && <button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="wp-save">{busy === 'save' ? t('cls.working') : t('bl.save')}</button>}
        </div>}
      </form>
      <p className="small hr-links"><Link to="/proj/work-packages">{t('wp.title')}</Link> · <Link to={`/proj/wbs?projectId=${projectId}`}>{t('wbs.title')}</Link></p>
    </section>
  );
}
