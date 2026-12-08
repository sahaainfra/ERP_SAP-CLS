import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { STORE_TONE, iv } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkBin, checkStore, checkStoreChange } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Stores and bins (part 16.01, FR-01, FR-02): the store master (type, project and site, keepers, valuation, negative stock) approved by a store manager, the bins of each store, and change requests for the settings that affect the books.
// P445: the list keeps its search in the address (ListReport) and Back returns to it. A store says when it was read; sending it for approval and removing a bin are asked first; withdrawing,
// cancelling, closing and reopening ask their reason on the page (no browser prompt) and keep it when the server refuses; a return or a rejection says why first; a bin, a change request and the
// store form are checked before anything is sent, each problem linked to its field, and what was typed stays. Every action goes once with a working label. Rights and statuses stay the server's.
const BLANK_BIN = { code: '', zone: '', rack: '', shelf: '' };

function Store({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'store', id], queryFn: () => iv.store(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'store-history', id, q.data?.status], queryFn: () => iv.storeHistory(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); const [bin, setBin] = useState(BLANK_BIN); const [chg, setChg] = useState({ valuationMethod: '', allowNegative: '', reason: '' });
  usePageTitle(t('storeTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('storeTitle')} permission="inv.store.view" />;
  if (q.isPending) return <Skeleton label={t('storeTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const s = q.data; const can = s.can; const name = `${s.code} ${s.name}`;
  const addBin = async () => {
    const found = checkBin(bin); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('bin', () => iv.binAdd(s.id, { code: bin.code.trim(), zone: bin.zone || null, rack: bin.rack || null, shelf: bin.shelf || null }), t('binAdded'))) setBin(BLANK_BIN);
  };
  const removeBin = (b) => { if (act.ask(t('binRemoveAsk', { bin: b.code, store: s.code }))) act.run(`rm-${b.id}`, () => iv.binRemove(b.id), t('binRemoved')); };
  const change = async () => {
    const found = checkStoreChange(chg); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const b = { reason: chg.reason.trim() }; if (chg.valuationMethod) b.valuationMethod = chg.valuationMethod; if (chg.allowNegative) b.allowNegative = chg.allowNegative === 'yes';
    if (await act.run('change', () => iv.storeAct(s.id, 'change', b), t('changeSent'))) setChg({ valuationMethod: '', allowNegative: '', reason: '' });
  };
  const submit = () => { if (act.ask(t('sendAsk', { no: name }))) act.run('submit', () => iv.storeAct(s.id, 'submit'), t('submitted')); };
  const done = { withdraw: t('withdrawn'), cancel: t('cancelled'), deactivate: t('closed'), reactivate: t('reopened') };
  const fieldOf = { code: ['st-bin-code-i', t('bin')], zone: ['st-bin-zone-i', t('zone')], rack: ['st-bin-rack-i', t('rack')], shelf: ['st-bin-shelf-i', t('shelf')], valuationMethod: ['st-chg-val-i', t('valuation')], allowNegative: ['st-chg-neg-i', t('negative')], reason: ['st-chg-reason-i', t('reason')], comment: ['st-comment-i', t('comment')] };
  return (
    <div data-testid="st-object" data-status={s.status}>
      <PageHeader id="st-h" title={<>{name} <StatusBadge status={STORE_TONE[s.status]} label={t(`s.${s.status}`)} /></>} meta={<Link to="/inv/stores">{t('back')}</Link>} />
      <AsOf query={q} t={t} testid="st-asof" />
      <dl className="kv" data-testid="st-figures"><div><dt>{t('type')}</dt><dd>{t(`ty.${s.type}`)}</dd></div><div><dt>{t('project')}</dt><dd>{s.project}</dd></div><div><dt>{t('site')}</dt><dd>{s.site ?? '—'}</dd></div><div><dt>{t('keepers')}</dt><dd>{s.keepers.join(', ') || '—'}</dd></div><div><dt>{t('valuation')}</dt><dd>{t(`va.${s.valuation}`)}</dd></div><div><dt>{t('negative')}</dt><dd>{s.allowNegative ? t('allowed') : t('blocked')}</dd></div>{s.address && <div><dt>{t('address')}</dt><dd>{s.address}</dd></div>}</dl>
      <Said t={t} act={act} fieldOf={fieldOf} fallback="st-h" testid="st" />
      <h2>{t('bins')} <span className="muted">({s.bins.length})</span></h2>
      <Region label={t('bins')} testid="st-bins-region"><table className="data-table" data-testid="st-bins"><caption className="sr-only">{t('bins')}</caption><thead><tr><th scope="col">{t('bin')}</th><th scope="col">{t('zone')}</th><th scope="col">{t('rack')}</th><th scope="col">{t('shelf')}</th><th scope="col" className="num">{t('capacity')}</th><th scope="col"><span className="sr-only">{t('remove')}</span></th></tr></thead>
        <tbody>{s.bins.map((b) => <tr key={b.id} data-testid="st-bin"><th scope="row">{b.code}{b.isDefault && <span className="muted"> · {t('default')}</span>}</th><td>{b.zone ?? ''}</td><td>{b.rack ?? ''}</td><td>{b.shelf ?? ''}</td><td className="num">{b.capacity ?? ''}</td><td>{can.bins && !b.isDefault && <button type="button" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === `rm-${b.id}`} aria-label={`${t('remove')} ${b.code}`} onClick={() => removeBin(b)} data-testid="st-bin-remove">{act.busy === `rm-${b.id}` ? t('cls.working') : t('remove')}</button>}</td></tr>)}</tbody></table></Region>
      {can.bins && <section className="mdm-panel no-print pr-form" aria-labelledby="st-bin-add-h" data-testid="st-bin-add"><h2 id="st-bin-add-h">{t('addBin')}</h2><div className="form-grid">{[['code', 'bin'], ['zone', 'zone'], ['rack', 'rack'], ['shelf', 'shelf']].map(([k, l]) => <Field key={k} label={t(l)} name={k} error={act.error}><input id={`st-bin-${k}-i`} value={bin[k]} maxLength={k === 'code' ? 20 : 30} onChange={(ev) => setBin({ ...bin, [k]: ev.target.value })} data-testid={`st-bin-${k}`} /></Field>)}</div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="bin" label={t('save')} onClick={addBin} testid="st-bin-save" /></div></section>}
      {s.changes.length > 0 && <Region label={t('changes')} testid="st-changes-region"><table className="data-table" data-testid="st-changes"><caption>{t('changes')}</caption><thead><tr><th scope="col">{t('request')}</th><th scope="col">{t('change')}</th><th scope="col">{t('reason')}</th><th scope="col">{t('status')}</th></tr></thead><tbody>{s.changes.map((c) => <tr key={c.id}><th scope="row">{c.docNo}</th><td>{Object.entries(c.changes).map(([k, v]) => `${k}: ${v}`).join('; ')}</td><td>{c.reason}</td><td>{c.status}</td></tr>)}</tbody></table></Region>}
      {can.change && <section className="mdm-panel no-print pr-form" aria-labelledby="st-change-h" data-testid="st-change"><h2 id="st-change-h">{t('requestChange')}</h2><p className="muted">{t('changeHelp')}</p><div className="form-grid">
        <Field label={t('valuation')} name="valuationMethod" error={act.error}><select id="st-chg-val-i" value={chg.valuationMethod} onChange={(ev) => setChg({ ...chg, valuationMethod: ev.target.value })} data-testid="st-chg-val"><option value="">{t('keep')}</option><option value="WAVG">{t('va.WAVG')}</option><option value="FIFO">{t('va.FIFO')}</option></select></Field>
        <Field label={t('negative')} name="allowNegative" error={act.error}><select id="st-chg-neg-i" value={chg.allowNegative} onChange={(ev) => setChg({ ...chg, allowNegative: ev.target.value })} data-testid="st-chg-neg"><option value="">{t('keep')}</option><option value="yes">{t('allowed')}</option><option value="no">{t('blocked')}</option></select></Field>
        <Field label={t('reason')} name="reason" error={act.error}><input id="st-chg-reason-i" value={chg.reason} maxLength={1000} onChange={(ev) => setChg({ ...chg, reason: ev.target.value })} data-testid="st-chg-reason" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="change" label={t('sendRequest')} onClick={change} testid="st-chg-send" /></div></section>}
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel'), deactivate: t('closeStore'), reactivate: t('reopen') }} send={(action, reason) => iv.storeAct(s.id, action, { reason }).then((r) => { act.setNote(done[action]); return r; })} testid="st-why" />
      <div className="pr-actions pr-big pr-form no-print" data-testid="st-actions">
        {can.edit && ['DRAFT', 'RETURNED'].includes(s.status) && <Link to={`/inv/stores?new=1&edit=${s.id}`} className="btn" data-testid="st-edit">{t('edit')}</Link>}
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('submit')} onClick={submit} testid="st-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="st-withdraw">{t('withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="st-cancel">{t('cancel')}</button>}
        {can.deactivate && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('deactivate')} data-testid="st-deactivate">{t('closeStore')}</button>}
        {can.reactivate && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('reactivate')} data-testid="st-reactivate">{t('reopen')}</button>}
        {s.workflowInstanceId && <Link to={`/workflow/instance?id=${s.workflowInstanceId}`} className="btn" data-testid="st-approval">{t('approval')}</Link>}
      </div>
      {s.taskId && <Decide t={t} act={act} taskId={s.taskId} testid="st" />}
      <History t={t} data={hq.data} testId="st-history" />
    </div>
  );
}

function StoreForm({ t, editId }) {
  const qc = useQueryClient();
  const oq = useQuery({ queryKey: ['inv', 'store-options'], queryFn: iv.storeOptions, retry: false }); const eq = useQuery({ queryKey: ['inv', 'store', editId], queryFn: () => iv.store(editId), enabled: Boolean(editId), retry: false }); const e = eq.data;
  const [f, setF] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(null);
  usePageTitle(t('newStore'));
  if (oq.error?.status === 403) return <NoPermission what={t('newStore')} permission="inv.store.create" />;
  if (oq.isPending || (editId && eq.isPending)) return <Skeleton label={t('newStore')} rows={4} />;
  if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const o = oq.data; const form = f ?? { code: e?.code ?? '', name: e?.name ?? '', type: e?.type ?? 'SITE_STORE', projectId: e?.projectId ? String(e.projectId) : '', siteId: e?.siteId ? String(e.siteId) : '', address: e?.address ?? '', keepers: e?.keepers.join(', ') ?? '', valuation: e?.valuation ?? 'WAVG', allowNegative: e?.allowNegative ?? false }; const set = (k, v) => setF({ ...form, [k]: v });
  const sites = o.sites.filter((x) => !form.projectId || String(x.projectId) === form.projectId);
  const body = () => ({ name: form.name.trim(), type: form.type, projectId: form.projectId ? Number(form.projectId) : null, siteId: form.siteId ? Number(form.siteId) : null, address: form.address || null, keepers: form.keepers.split(',').map((x) => x.trim()).filter(Boolean), valuation: form.valuation, allowNegative: form.allowNegative });
  const save = async (send) => {
    if (busy) return;
    const found = checkStore(form, { editing: Boolean(editId) }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    if (send && !window.confirm(t('sendAsk', { no: `${form.code} ${form.name}`.trim() }))) return;
    setError(null); setBusy(send ? 'send' : 'save');
    try { let d = editId ? await iv.storeUpdate(editId, { ...body(), rowVersion: e.rowVersion }) : await iv.storeCreate({ code: form.code.trim(), ...body() }); if (send) d = await iv.storeAct(d.id, 'submit'); qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/inv/stores?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(null); }
  };
  const fieldOf = { code: ['stn-code-i', t('code')], name: ['stn-name-i', t('name')], type: ['stn-type-i', t('type')], projectId: ['stn-project-i', t('project')], siteId: ['stn-site-i', t('site')], keepers: ['stn-keepers-i', t('keepers')], valuation: ['stn-valuation-i', t('valuation')], address: ['stn-address-i', t('address')] };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="stn-h" data-testid="inv-st-form"><PageHeader id="stn-h" title={editId ? t('edit') : t('newStore')} subtitle={t('newStoreHelp')} meta={<Link to="/inv/stores">{t('back')}</Link>} />
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="stn-h" testid="stn-error" />
        <div className="form-grid">
          <Field label={t('code')} name="code" error={error}><input id="stn-code-i" value={form.code} disabled={Boolean(editId)} maxLength={20} onChange={(ev) => set('code', ev.target.value)} data-testid="stn-code" /></Field>
          <Field label={t('name')} name="name" error={error}><input id="stn-name-i" value={form.name} maxLength={120} onChange={(ev) => set('name', ev.target.value)} data-testid="stn-name" /></Field>
          <Field label={t('type')} name="type" error={error}><select id="stn-type-i" value={form.type} onChange={(ev) => set('type', ev.target.value)} data-testid="stn-type">{Object.keys(o.types).map((k) => <option key={k} value={k}>{t(`ty.${k}`)}</option>)}</select></Field>
          <Field label={t('project')} name="projectId" error={error}><select id="stn-project-i" value={form.projectId} onChange={(ev) => setF({ ...form, projectId: ev.target.value, siteId: '' })} data-testid="stn-project"><option value="">{t('commonPool')}</option>{o.projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
          <Field label={t('site')} name="siteId" error={error}><select id="stn-site-i" value={form.siteId} onChange={(ev) => set('siteId', ev.target.value)} data-testid="stn-site"><option value="">—</option>{sites.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></Field>
          <Field label={t('keepers')} name="keepers" error={error} hint={t('keepersHelp')}><input id="stn-keepers-i" value={form.keepers} onChange={(ev) => set('keepers', ev.target.value)} data-testid="stn-keepers" /></Field>
          <Field label={t('valuation')} name="valuation" error={error}><select id="stn-valuation-i" value={form.valuation} onChange={(ev) => set('valuation', ev.target.value)} data-testid="stn-valuation"><option value="WAVG">{t('va.WAVG')}</option><option value="FIFO">{t('va.FIFO')}</option></select></Field>
          <Field label={t('address')} name="address" error={error}><input id="stn-address-i" value={form.address} maxLength={300} onChange={(ev) => set('address', ev.target.value)} data-testid="stn-address" /></Field></div>
        <label className="pr-check"><input type="checkbox" checked={form.allowNegative} onChange={(ev) => set('allowNegative', ev.target.checked)} data-testid="stn-negative" /> {t('allowNegativeHelp')}</label>
        <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="stn-save">{busy === 'save' ? t('cls.working') : t('saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="stn-send">{busy === 'send' ? t('cls.working') : t('sendForApproval')}</button></div></form></section>
  );
}

export default function StoresPage() {
  const t = useT('inv'); usePageTitle(t('storesTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <StoreForm key={sp.get('edit') ?? 'new'} t={t} editId={Number(sp.get('edit')) || null} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="st-h" data-testid="inv-st"><Store key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="sts-h" data-testid="inv-st"><PageHeader id="sts-h" title={t('storesTitle')} subtitle={t('storesIntro')} />
      <Related t={t} links={[{ to: '/inv/stores?new=1', text: t('newStore'), testid: 'st-new', show: perms.includes('inv.store.create') }, { to: '/inv/dashboard', text: t('dashTitle'), testid: 'st-dash' }, { to: '/inv/balances', text: t('balancesTitle'), testid: 'st-balances' }]} />
      <ListReport listCode="inv.stores" endpoint="/inv/stores" exportEndpoint="/ui/lists/inv.stores/export" title={t('storesTitle')} session={session.data} rowHref={(r) => `/inv/stores?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/stores?id=${r.id}`)} cardFields={['code', 'name', 'typeLabel', 'project']} statusKey="status" empty={{ title: t('storesEmptyTitle'), text: t('storesEmptyBody') }} address /></section>
  );
}
