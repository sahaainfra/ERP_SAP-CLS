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
import { ISSUE_TONE, download, fmtDate, fmtQty, fmtRs, is } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkSiteReturn } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Site Returns (part 16.04, FR-04): unused, damaged or scrap material coming back from site with its condition and reason, at the rate it was issued; the store manager approves.
// P461: the list keeps its search, sort and page in the address, so Back from a return shows the same rows. A new return is checked before it is sent (a reason of 5 or more, at least one line, no line
// above what was issued and not yet returned), each problem linked to its line, and what was typed stays; the lines chosen are counted. A return says when it was read and adds up its lines when they
// share a unit. Withdrawing and cancelling ask the reason on the page; a return or a rejection says why; every action goes once with a working label. The stock put back and its rate stay the server's.
const CONDS = ['GOOD', 'DAMAGED', 'SCRAP'];
function ReturnForm({ t, issueId }) {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ['inv', 'issue', issueId], queryFn: () => is.issue(issueId), retry: false }); const [cond, setCond] = useState('GOOD'); const [reason, setReason] = useState(''); const [qty, setQty] = useState({}); const [error, setError] = useState(null); const [busy, setBusy] = useState(null); const [made, setMade] = useState(null); usePageTitle(t('i.newReturn'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('i.newReturn')} permission="inv.site_return.create" />;
  if (q.isPending) return <Skeleton label={t('i.newReturn')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const g = q.data; const rows = g.lines.filter((l) => l.qty > l.returnedQty); const chosen = rows.filter((l) => Number(qty[l.id]) > 0);
  const save = async (send) => {
    if (busy) return;
    if (!made) { const found = checkSiteReturn(rows, qty, reason); if (Object.keys(found).length) { setError(mineOf(t, found)); return; } } else if (!send) { navigateTo(`/inv/site-returns?id=${made.id}`); return; }
    setError(null); setBusy(send ? 'send' : 'save');
    try { let d = made ?? await is.retCreate({ issueId: g.id, condition: cond, reason: reason.trim(), lines: chosen.map((l) => ({ issueLineId: l.id, qty: Number(qty[l.id]) })) }); setMade(d); if (send) d = await is.retAct(d.id, 'submit'); qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] }); navigateTo(`/inv/site-returns?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(null); }
  };
  const fieldOf = { reason: ['sr-reason-i', t('reason')], condition: ['sr-cond-i', t('i.condition')], lines: [rows[0] ? `sr-qty-${rows[0].lineNo}-i` : 'sr-h', t('r.lines')], ...Object.fromEntries(rows.map((l) => [`lines.${l.id}`, [`sr-qty-${l.lineNo}-i`, l.item]])) };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="sr-h" data-testid="return-form"><PageHeader id="sr-h" title={t('i.newReturn')} subtitle={t('i.returnHelp')} meta={<>{g.issuedTo}</>} />
      <Related t={t} links={[{ to: `/inv/issues?id=${g.id}`, text: g.docNo, testid: 'sr-issue' }, { to: '/inv/site-returns', text: t('i.returnsPageTitle'), testid: 'sr-list' }]} />
      {rows.length === 0 ? <p className="muted" data-testid="sr-none">{t('i.nothingToReturn')}</p> : (
        <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
          <Summary t={t} error={error} fieldOf={fieldOf} fallback="sr-h" testid="sr-error" />
          {made && <p className="mdm-banner" role="status" data-testid="sr-made">{t('tr.madeAs', { no: made.docNo })} <Link to={`/inv/site-returns?id=${made.id}`}>{t('i.openReturn')}</Link></p>}
          <Region label={t('r.lines')} testid="sr-lines-region"><table className="data-table" data-testid="sr-lines"><caption>{t('r.lines')} <span className="muted" data-testid="sr-chosen">{t('r.chosenOf', { n: chosen.length, of: rows.length })}</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('i.qty')}</th><th scope="col" className="num">{t('i.returned')}</th><th scope="col">{t('uom')}</th><th scope="col" className="num">{t('i.returnQty')}</th></tr></thead>
            <tbody>{rows.map((l) => <tr key={l.id}><th scope="row" data-label={t('item')}>{l.item}</th><td className="num" data-label={t('i.qty')}>{fmtQty(l.qty)}</td><td className="num" data-label={t('i.returned')}>{fmtQty(l.returnedQty)}</td><td data-label={t('uom')}>{l.uom}</td><td data-label={t('i.returnQty')}><input id={`sr-qty-${l.lineNo}-i`} aria-label={`${l.item} · ${t('i.returnQty')}`} aria-invalid={Boolean(error?.fields?.[`lines.${l.id}`])} type="number" inputMode="decimal" min="0" step="0.001" max={l.qty - l.returnedQty} value={qty[l.id] ?? ''} onChange={(ev) => setQty({ ...qty, [l.id]: ev.target.value })} className="pr-cell" data-testid={`sr-qty-${l.lineNo}`} /></td></tr>)}</tbody></table></Region>
          <div className="form-grid"><Field label={t('i.condition')} name="condition" error={error}><select id="sr-cond-i" value={cond} onChange={(ev) => setCond(ev.target.value)} data-testid="sr-cond">{CONDS.map((c) => <option key={c} value={c}>{t(`i.cond.${c}`)}</option>)}</select></Field>
            <Field label={t('reason')} name="reason" error={error}><input id="sr-reason-i" required value={reason} onChange={(ev) => setReason(ev.target.value)} maxLength={1000} data-testid="sr-reason" /></Field></div>
          <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="sr-save">{busy === 'save' ? t('cls.working') : t('saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="sr-send">{busy === 'send' ? t('cls.working') : t('sendForApproval')}</button></div></form>)}</section>
  );
}

function Return({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'sreturn', id], queryFn: () => is.ret(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'sreturn-history', id, q.data?.status], queryFn: () => is.retHistory(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); usePageTitle(t('i.returnsPageTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('i.returnsPageTitle')} permission="inv.site_return.view" />;
  if (q.isPending) return <Skeleton label={t('i.returnsPageTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can; const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const units = new Set(r.lines.map((l) => l.uom)); const one = units.size === 1 && r.lines.length > 1;
  return (
    <div data-testid="return-object" data-status={r.status}>
      <PageHeader id="srv-h" title={<>{r.docNo} <StatusBadge status={ISSUE_TONE[r.status === 'APPROVED' ? 'POSTED' : r.status]} label={t(`rs.${r.status}`)} /></>} meta={<>{r.store} · {r.fromName}</>} />
      <Related t={t} links={[{ to: '/inv/site-returns', text: t('i.returnsPageTitle'), testid: 'return-list' }, { to: `/inv/issues?id=${r.issueId}`, text: r.issueNo, testid: 'return-issue' }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('approval'), testid: 'return-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="return-asof" />
      <Said t={t} act={act} fieldOf={{ comment: ['return-comment-i', t('comment')] }} fallback="srv-h" testid="return" />
      <dl className="kv"><div><dt>{t('i.condition')}</dt><dd data-testid="return-cond">{t(`i.cond.${r.condition}`)}</dd></div><div><dt>{t('reason')}</dt><dd>{r.reason}</dd></div>{r.totalValue != null && <div><dt>{t('r.valueRs')}</dt><dd data-testid="return-value">{fmtRs(r.totalValue)}</dd></div>}<div><dt>{t('g.requestedBy')}</dt><dd>{r.requestedBy}</dd></div>{r.approvedBy && <div><dt>{t('approvedBy')}</dt><dd>{r.approvedBy}</dd></div>}<div><dt>{t('r.date')}</dt><dd>{fmtDate(r.date)}</dd></div></dl>
      <Region label={t('r.lines')} testid="return-lines-region"><table className="data-table" data-testid="return-lines"><caption>{t('r.lines')} <span className="muted">({r.lines.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('i.qty')}</th><th scope="col">{t('uom')}</th><th scope="col" className="num">{t('i.rate')}</th></tr></thead>
        <tbody>{r.lines.map((l) => <tr key={l.issueLineId}><th scope="row" data-label={t('item')}>{l.item}</th><td className="num" data-label={t('i.qty')}>{fmtQty(l.qty)}</td><td data-label={t('uom')}>{l.uom}</td><td className="num" data-label={t('i.rate')}>{l.rate == null ? '—' : fmtRs(l.rate)}</td></tr>)}</tbody>
        {one && <tfoot><tr data-testid="return-lines-total"><th scope="row">{t('total')}</th><td className="num">{fmtQty(r.lines.reduce((s, l) => s + Number(l.qty || 0), 0))}</td><td>{[...units][0]}</td><td /></tr></tfoot>}</table></Region>
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={(action, reason) => is.retAct(r.id, action, { reason }).then((x) => { act.setNote(done[action]); return x; })} testid="return-why" />
      <div className="pr-actions pr-big pr-form no-print" data-testid="return-actions">{can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => act.run('submit', () => is.retAct(r.id, 'submit'), t('submitted'))} testid="return-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="return-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="return-cancel">{t('cancel')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => act.run('print', () => download(`/site-returns/${r.id}/print`, `${r.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'))} testid="return-print" />}</div>
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="return" />}
      <History t={t} data={hq.data} testId="return-history" />
    </div>
  );
}

export default function SiteReturnsPage() {
  const t = useT('inv'); usePageTitle(t('i.returnsPageTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const issue = Number(sp.get('issue')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1' && issue) return <ReturnForm key={issue} t={t} issueId={issue} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="srv-h" data-testid="site-returns"><Return key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="srs-h" data-testid="site-returns"><PageHeader id="srs-h" title={t('i.returnsPageTitle')} subtitle={t('i.returnsIntro')} />
      <Related t={t} links={[{ to: '/inv/issues', text: t('i.issuesTitle'), testid: 'srs-issues', show: perms.includes('inv.issue.view') }]} />
      <ListReport listCode="inv.site_returns" endpoint="/inv/site-returns" exportEndpoint="/ui/lists/inv.site_returns/export" title={t('i.returnsPageTitle')} session={session.data} rowHref={(r) => `/inv/site-returns?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/site-returns?id=${r.id}`)} cardFields={['docNo', 'issue', 'from', 'status']} statusKey="status" dateKey="date" empty={{ title: t('i.returnsEmptyTitle'), text: t('i.returnsEmptyBody') }} address /></section>
  );
}
