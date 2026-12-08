import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { fmtDate, fmtQty, pc } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, Summary, mineOf, useAddressParams } from '../site/records-parts.jsx';
import { checkAccept, checkProposal } from './proc-checks.js';
import { Related, Said, Why } from './proc-parts.jsx';

// PR Proposals (part 15.02, FR-04, FR-06, BR-01): what the runs propose to buy, oldest order-by date first, with a colour for the ones whose order-by date has passed and for long-lead items. The planner accepts the ones chosen (a DRAFT requisition of
// 15.01 is made: MRP never makes an approved one), changes a quantity, a date or takes an approved alternate in stock, or rejects with a reason.
// P415: the project, decision and run shown are kept in the address; the list says when it was read; a change is checked first (a quantity above zero, a date, a note up to 300) and a change made by
// someone else meanwhile is said by the server with what was typed kept; rejecting asks the reason on the page; accepting is checked (1 to 100 chosen) and asked first; each action has a working label
// and is never sent twice; the change form takes the focus and gives it back to the row. The proposals, their urgency and the requisition made stay the server's.
const urgencyTone = (p) => (p.late ? 'REJECTED' : p.longLead ? 'RETURNED' : 'DRAFT');

function Modify({ t, id, act, onDone, onCancel }) {
  const q = useQuery({ queryKey: ['proc', 'proposal', id], queryFn: () => pc.proposalGet(id), retry: false });
  const [f, setF] = useState(null); const head = useRef(null);
  useEffect(() => { if (q.isSuccess) head.current?.focus(); }, [q.isSuccess]);
  if (q.isPending) return <Skeleton label={t('p.modify')} rows={2} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const p = q.data; const form = f ?? { qty: String(p.qty), requiredBy: p.requiredBy, substituteItemId: p.substituteItemId ? String(p.substituteItemId) : '', note: '' };
  const save = async (e) => {
    e.preventDefault();
    const found = checkProposal(form);
    if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('modify', () => pc.proposalModify(id, { qty: Number(form.qty), requiredBy: form.requiredBy, substituteItemId: form.substituteItemId ? Number(form.substituteItemId) : null, note: form.note.trim() || undefined, rowVersion: p.rowVersion }), t('prop.changed'))) onDone();
  };
  const fieldOf = { qty: ['prop-qty-i', t('p.qty')], requiredBy: ['prop-required-i', t('p.requiredBy')], substituteItemId: ['prop-sub-i', t('p.substitute')], note: ['prop-note-i', t('p.comment')] };
  return (
    <form className="mdm-panel pr-form" onSubmit={save} data-testid="prop-modify" aria-labelledby="prop-modify-h" noValidate><h2 id="prop-modify-h" tabIndex={-1} ref={head}>{t('p.modifyOf', { i: p.itemCode })}</h2>
      <Summary t={t} error={act.error} fieldOf={fieldOf} fallback="prop-save" testid="prop-error" />
      <div className="form-grid">
        <Field label={t('p.qty')} name="qty" error={act.error}><input id="prop-qty-i" type="number" inputMode="decimal" min="0" step="0.001" value={form.qty} onChange={(e) => setF({ ...form, qty: e.target.value })} data-testid="prop-qty" /></Field>
        <Field label={t('p.requiredBy')} name="requiredBy" error={act.error}><input id="prop-required-i" type="date" value={form.requiredBy} onChange={(e) => setF({ ...form, requiredBy: e.target.value })} data-testid="prop-required" /></Field>
        <Field label={t('p.substitute')} name="substituteItemId" error={act.error}><select id="prop-sub-i" value={form.substituteItemId} onChange={(e) => setF({ ...form, substituteItemId: e.target.value })} data-testid="prop-sub"><option value="">{t('p.noSubstitute')}</option>{p.alternates.map((a) => <option key={a.itemId} value={a.itemId}>{a.code} · {a.name} ({t('p.freeN', { n: fmtQty(a.freeQty) })})</option>)}</select></Field>
        <Field label={t('p.comment')} name="note" error={act.error}><input id="prop-note-i" value={form.note} maxLength={300} onChange={(e) => setF({ ...form, note: e.target.value })} data-testid="prop-note" /></Field>
      </div>
      <div className="pr-actions pr-big"><button type="submit" id="prop-save" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'modify'} data-testid="prop-save">{act.busy === 'modify' ? t('cls.working') : t('p.save')}</button><button type="button" className="btn" onClick={onCancel} data-testid="prop-modify-close">{t('p.cancel')}</button></div>
    </form>
  );
}

export default function MrpProposalsPage() {
  const t = useT('proc'); usePageTitle(t('p.proposals'));
  const [a, setA] = useAddressParams({ projectId: '', decision: 'OPEN', runId: '', siteId: '' }); const runId = Number(a.runId) || null;
  const pq = useQuery({ queryKey: ['proc', 'mrp-projects'], queryFn: pc.mrpProjects, retry: false });
  const [sel, setSel] = useState(new Set()); const [editing, setEditing] = useState(null); const act = useAct('proc'); const opener = useRef(null);
  const projects = pq.data ?? []; const pid = a.projectId || (projects[0] ? String(projects[0].id) : '');
  const query = new URLSearchParams({ ...(pid ? { 'filter[projectId]': pid } : {}), ...(runId ? { 'filter[runId]': String(runId) } : {}), ...(a.decision ? { 'filter[decision]': a.decision } : {}), sort: 'orderBy', pageSize: '100' }).toString();
  const lq = useQuery({ queryKey: ['proc', 'proposals', query], queryFn: () => pc.proposals(query), enabled: Boolean(pid), retry: false });
  const oq = useQuery({ queryKey: ['proc', 'run-options', pid], queryFn: () => pc.runOptions(pid), enabled: Boolean(pid), retry: false });
  if (pq.error?.status === 403) return <NoPermission what={t('p.proposals')} permission="proc.run.view" />;
  if (pq.isPending) return <Skeleton label={t('p.proposals')} rows={4} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  const rows = lq.data ?? []; const canDecide = oq.data?.canDecide; const toggle = (id) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setSel(n); };
  const closeEdit = () => { setEditing(null); opener.current?.focus(); };
  const reload = () => { setSel(new Set()); closeEdit(); };
  const accept = async () => {
    const found = checkAccept([...sel]);
    if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!act.ask(t('prop.acceptAsk', { n: sel.size }))) return;
    const r = await act.run('accept', () => pc.accept({ ids: [...sel], siteId: a.siteId ? Number(a.siteId) : null }), null);
    if (r?.prId) { setSel(new Set()); navigateTo(`/proc/requisitions?id=${r.prId}`); }
  };
  const send = async (k, reason) => { await pc.proposalReject(Number(k.slice(7)), reason); act.setNote(t('p.rejected')); reload(); return true; };
  const rejecting = rows.find((p) => act.asking === `reject-${p.id}`);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="prop-h" data-testid="proc-proposals">
      <PageHeader id="prop-h" title={t('p.proposals')} subtitle={t('p.proposalsIntro')} />
      <Related t={t} links={[{ to: '/proc/mrp', text: t('p.mrpTitle'), testid: 'prop-to-mrp' }, { to: `/proc/mrp?id=${runId}`, text: t('prop.theRun'), testid: 'prop-to-run', show: Boolean(runId) }, { to: '/proc/mrp-heatmap', text: t('p.heatmap'), testid: 'prop-to-heatmap' }]} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('p.params')}>
        <div className="form-grid">
          <Field label={t('p.project')} name="projectId"><select id="prop-project-i" value={pid} onChange={(e) => { setA({ projectId: e.target.value, runId: '' }); setSel(new Set()); }} data-testid="prop-project">{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
          <Field label={t('p.decision')} name="decision"><select id="prop-decision-i" value={a.decision} onChange={(e) => { setA({ decision: e.target.value }); setSel(new Set()); }} data-testid="prop-decision">{['OPEN', 'ACCEPTED', 'REJECTED', 'SUPERSEDED', ''].map((x) => <option key={x} value={x}>{x ? t(`p.dec.${x}`) : t('p.all')}</option>)}</select></Field>
          {canDecide && <Field label={t('p.deliverTo')} name="siteId"><select id="prop-site-i" value={a.siteId} onChange={(e) => setA({ siteId: e.target.value })} data-testid="prop-site"><option value="">{t('p.none')}</option>{(oq.data?.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>}
        </div>
      </form>
      {runId && <p className="muted" data-testid="prop-of-run">{t('p.ofRun')} #{runId}</p>}
      {lq.data && <AsOf query={lq} t={t} testid="prop-asof" />}
      {!editing && <Said t={t} act={act} fieldOf={{ ids: ['prop-accept', t('p.proposals')] }} fallback="prop-accept" testid="prop-list" />}
      {editing && act.note && <p className="mdm-banner" role="status" data-testid="prop-list-note">{act.note}</p>}
      {lq.isPending && pid && <Skeleton label={t('p.proposals')} rows={4} />}{lq.isError && <ErrorState error={lq.error} onRetry={lq.refetch} />}
      {lq.data && (rows.length === 0 ? <div className="mdm-panel" data-testid="prop-empty"><h2>{t('p.noProposals')}</h2><p className="muted">{t('p.noProposalsBody')}</p><Link to="/proc/mrp" className="st-tab">{t('p.mrpTitle')}</Link></div> : (
        <Region label={t('p.proposals')} testid="prop-list-region"><table className="data-table" data-testid="prop-list"><caption className="sr-only">{t('p.proposals')}</caption><thead><tr><th scope="col"><span className="sr-only">{t('p.choose')}</span></th><th scope="col">{t('p.item')}</th><th scope="col" className="num">{t('p.qty')}</th><th scope="col">{t('p.requiredBy')}</th><th scope="col">{t('p.orderBy')}</th><th scope="col">{t('p.urgency')}</th><th scope="col">{t('p.run')}</th><th scope="col">{t('p.decision')}</th><th scope="col"><span className="sr-only">{t('p.actions')}</span></th></tr></thead>
          <tbody>{rows.map((p) => <tr key={p.id} data-testid="prop-row" data-urgency={p.urgency}><td>{p.decision === 'OPEN' && canDecide && <label className="pr-pick"><input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} aria-label={`${p.item} ${fmtDate(p.orderBy)}`} data-testid="prop-check" /></label>}</td><th scope="row">{p.item} · {p.itemName}</th><td className="num">{fmtQty(p.qty)} {p.uom}</td><td>{fmtDate(p.requiredBy)}</td><td>{fmtDate(p.orderBy)}</td>
            <td><StatusBadge status={urgencyTone({ late: p.urgency === 'LATE', longLead: p.urgency === 'LONG_LEAD' })} label={t(`p.urg.${p.urgency}`)} /> {p.decision === 'OPEN' && <span className="muted small">{p.daysToOrder < 0 ? t('p.daysLate', { n: -p.daysToOrder }) : t('p.daysLeft', { n: p.daysToOrder })}</span>}</td><td><Link to={`/proc/mrp?id=${p.runId}`}>{p.run}</Link></td>
            <td>{p.decision === 'ACCEPTED' && p.prNo ? <>{t('p.dec.ACCEPTED')}: <Link to={`/proc/requisitions?id=${p.prId ?? ''}`}>{p.prNo}</Link></> : t(`p.dec.${p.decision}`)}</td>
            <td>{p.decision === 'OPEN' && canDecide && <span className="pr-row-actions"><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={(e) => { opener.current = e.currentTarget; act.setError(null); setEditing(p.id); }} aria-label={`${t('p.modify')} ${p.item}`} data-testid="prop-modify-open">{t('p.modify')}</button><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`reject-${p.id}`)} aria-label={`${t('p.reject')} ${p.item}`} data-testid="prop-reject">{t('p.reject')}</button></span>}</td></tr>)}</tbody></table></Region>
      ))}
      {rejecting && <Why t={t} act={act} send={send} testid="prop-reason-panel" titles={{ [act.asking]: t('prop.rejectOf', { i: rejecting.item }) }} />}
      {editing && <Modify key={editing} t={t} id={editing} act={act} onDone={reload} onCancel={closeEdit} />}
      {canDecide && <div className="pr-actions pr-big no-print"><button type="button" id="prop-accept" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'accept'} onClick={accept} data-testid="prop-accept">{act.busy === 'accept' ? t('cls.working') : t('p.acceptN', { n: sel.size })}</button></div>}
    </section>
  );
}
