import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { fmtDate, fmtQty, fmtRs, pc } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region, mineOf, useAddressParams } from '../site/records-parts.jsx';
import { checkConsolidate } from './proc-checks.js';
import { Related, Said } from './proc-parts.jsx';

// Consolidate MRs into PR (part 15.01, FR-03, T-03): the approved material requests of a project that still have something to buy; the chosen ones are grouped by item, unit, delivery site, WBS node and cost code into one draft
// requisition, and every line keeps the request lines it came from. Nothing is created until the preview is accepted.
// P413: the project and the requests chosen are kept in the address (a reload or Back shows the same); the list says when it was read; at least one request (at most 50) is checked before the preview;
// the requisition is made only after the preview and a question, with a working label and never twice (a second press, or a request taken by someone else meanwhile, is said by the server and the
// choice stays); the tables have row headers and scroll on a phone. The grouping, the stock and the requisition stay the server's.
const idsOf = (s) => String(s ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);

export default function ConsolidatePage() {
  const t = useT('proc'); usePageTitle(t('p.consolidate'));
  const [p, setP] = useAddressParams({ projectId: '', mr: '' });
  const pq = useQuery({ queryKey: ['proc', 'projects'], queryFn: pc.projects, retry: false });
  const [prev, setPrev] = useState(null); const act = useAct('proc');
  const projects = (pq.data ?? []).filter((x) => x.canRaisePr); const pid = p.projectId || (projects[0] ? String(projects[0].id) : '');
  const mq = useQuery({ queryKey: ['proc', 'approved-mrs', pid], queryFn: () => pc.approvedMrs(pid), enabled: Boolean(pid), retry: false });
  if (pq.error?.status === 403) return <NoPermission what={t('p.consolidate')} permission="proc.requisition.create" />;
  if (pq.isPending) return <Skeleton label={t('p.consolidate')} rows={4} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  const sel = new Set(idsOf(p.mr));
  const mrs = (mq.data ?? []).filter((m) => m.fulfilment !== 'COVERED');
  const choose = (next) => { setP({ mr: [...next].join(',') }); setPrev(null); act.setError(null); };
  const toggle = (id) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); choose(n); };
  const checked = () => { const found = checkConsolidate([...sel]); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return false; } return true; };
  const preview = async () => { if (!checked()) return; const d = await act.run('preview', () => pc.preview({ mrIds: [...sel] }), null); if (d && d !== true) setPrev(d); };
  const create = async () => {
    if (!checked() || !act.ask(t('con.createAsk', { n: prev.lineCount, k: prev.sourceCount }))) return;
    const d = await act.run('create', () => pc.consolidate({ mrIds: [...sel] }), null);
    if (d?.id) navigateTo(`/proc/requisitions?id=${d.id}`);
  };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="con-h" data-testid="proc-consolidate">
      <PageHeader id="con-h" title={t('p.consolidate')} subtitle={t('p.consolidateHelp')} />
      <Related t={t} links={[{ to: '/proc/material-requests', text: t('p.mrTitle'), testid: 'con-mrs' }, { to: '/proc/requisitions', text: t('p.prTitle'), testid: 'con-prs' }]} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('p.params')}>
        <Field label={t('p.project')} name="projectId"><select id="con-project-i" value={pid} onChange={(e) => { setP({ projectId: e.target.value, mr: '' }); setPrev(null); }} data-testid="con-project">{projects.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></Field>
      </form>
      {mq.data && <AsOf query={mq} t={t} testid="con-asof" />}
      {projects.length === 0 && <div className="mdm-panel" data-testid="con-no-project"><h2>{t('p.noProject')}</h2><p className="muted">{t('p.noProjectBody')}</p></div>}
      {mq.isPending && pid && <Skeleton label={t('p.mrTitle')} rows={3} />}
      {mq.isError && <ErrorState error={mq.error} onRetry={mq.refetch} />}
      {mq.data && (mrs.length === 0 ? <div className="mdm-panel" data-testid="con-empty"><h2>{t('p.conEmptyTitle')}</h2><p className="muted">{t('p.conEmptyBody')}</p><Link to="/proc/material-requests" className="st-tab">{t('p.mrTitle')}</Link></div> : (
        <Region label={t('p.approvedMrs')} testid="con-list-region"><table className="data-table" data-testid="con-list"><caption>{t('p.approvedMrs')} <span className="muted small" data-testid="con-count">{t('con.chosen', { n: sel.size, of: mrs.length })}</span></caption><thead><tr><th scope="col"><span className="sr-only">{t('p.choose')}</span></th><th scope="col">{t('p.docNo')}</th><th scope="col">{t('p.site')}</th><th scope="col">{t('p.requiredBy')}</th><th scope="col">{t('p.priority')}</th><th scope="col">{t('p.fulfilment')}</th></tr></thead>
          <tbody>{mrs.map((m) => <tr key={m.id} data-testid="con-mr"><td><label className="pr-pick"><input type="checkbox" checked={sel.has(m.id)} onChange={() => toggle(m.id)} aria-label={m.docNo} data-testid="con-check" /></label></td><th scope="row"><Link to={`/proc/material-requests?id=${m.id}`}>{m.docNo}</Link></th><td>{m.site}</td><td>{fmtDate(m.requiredBy)}</td><td>{t(`p.pri.${m.priority}`)}</td><td>{m.fulfilment ? t(`p.f.${m.fulfilment}`) : ''}</td></tr>)}</tbody></table></Region>
      ))}
      <Said t={t} act={act} fieldOf={{ mrIds: ['con-preview', t('p.approvedMrs')] }} fallback="con-preview" testid="con" />
      <div className="pr-actions pr-big no-print"><button type="button" id="con-preview" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === 'preview'} onClick={preview} data-testid="con-preview">{act.busy === 'preview' ? t('cls.working') : t('p.preview', { n: sel.size })}</button></div>
      {prev && (
        <section className="mdm-panel" aria-labelledby="con-prev-h" data-testid="con-preview-panel"><h2 id="con-prev-h">{t('p.willMake', { n: prev.lineCount, k: prev.sourceCount })}</h2>
          {prev.skipped.length > 0 && <p className="muted" data-testid="con-skipped">{t('p.skipped')}: {prev.skipped.map((x) => `${x.docNo ?? x.mrId} (${x.reason})`).join('; ')}</p>}
          <Region label={t('p.lines')} testid="con-groups-region"><table className="data-table"><caption className="sr-only">{t('p.lines')}</caption><thead><tr><th scope="col">{t('p.item')}</th><th scope="col" className="num">{t('p.qty')}</th><th scope="col">{t('p.site')}</th><th scope="col">{t('p.requiredBy')}</th>{prev.canCost && <th scope="col" className="num">{t('p.estAmount')}</th>}<th scope="col">{t('p.freeStock')}</th><th scope="col">{t('p.fromRequests')}</th></tr></thead>
            <tbody>{prev.groups.map((g) => <tr key={g.key} data-testid="con-group"><th scope="row">{g.itemCode} · {g.itemName}</th><td className="num">{fmtQty(g.qty)} {g.uom}</td><td>{g.site}</td><td>{fmtDate(g.requiredBy)}</td>{prev.canCost && <td className="num">{fmtRs(g.estAmount)}</td>}<td>{fmtQty(g.freeStock)} {g.stockCovers && <StatusBadge status="AT_RISK" label={t('p.covers')} />}</td><td>{g.sources.map((x) => <div key={x.mrLineId}>{x.mrNo} ({fmtQty(x.qty)})</div>)}</td></tr>)}</tbody></table></Region>
          <div className="pr-actions pr-big"><button type="button" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'create'} onClick={create} data-testid="con-create">{act.busy === 'create' ? t('cls.working') : t('p.createPr')}</button></div>
        </section>
      )}
    </section>
  );
}
