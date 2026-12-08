import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf, whenIST } from '../bd/cls.js';
import { ISSUE_TONE, download, fmtDate, fmtQty, fmtRs, is } from './api.js';
import { filePhoto } from './GateParts.jsx';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkAck } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import DocumentFlow from '../../platform/object/DocumentFlow.jsx';

// Material Issues (part 16.04): the list, and the issue slip with the lines, the authorisation it was issued against, the receiver acknowledgement (code or signature), the stock postings and the returns.
// P460: the list keeps its search, sort and page in the address, so Back from a slip shows the same rows; the figures say when they were read. A slip says when it was read; its lines are named by their
// row header and, when they share a unit, added up. The receiver's code (six digits) or the signature (a name and the photo) is checked before it is sent, each problem linked to its field, and the typed
// code stays when the server refuses it; the acknowledgement time is India time. Withdrawing and cancelling ask the reason on the page; a return or a rejection says why; every action goes once with a
// working label. Free stock, the rate, the posting and the code stay the server's.
function Issue({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'issue', id], queryFn: () => is.issue(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'issue-history', id, q.data?.status], queryFn: () => is.history(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); const [otp, setOtp] = useState(''); const [sig, setSig] = useState({ name: '', file: null }); const [sent, setSent] = useState(null); usePageTitle(t('i.issuesTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('i.issuesTitle')} permission="inv.issue.view" />;
  if (q.isPending) return <Skeleton label={t('i.issuesTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const g = q.data; const can = g.can; const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const makeCode = () => act.run('code', async () => { const r = await is.act(g.id, 'ack-code'); setSent(r); return r; }, t('i.codeMade'));
  const ackOtp = () => { const found = checkAck('OTP', { otp }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } act.run('otp', () => is.act(g.id, 'acknowledge', { method: 'OTP', otp }), t('i.issuedDone')); };
  const ackSig = () => { const found = checkAck('SIGNATURE', { name: sig.name, file: sig.file }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } act.run('sig', async () => { const up = await filePhoto(sig.file, 'inv_issue', g.id); return is.act(g.id, 'acknowledge', { method: 'SIGNATURE', receiverName: sig.name.trim(), signatureFileId: up.id }); }, t('i.issuedDone')); };
  const units = new Set(g.lines.map((l) => l.uom)); const one = units.size === 1 && g.lines.length > 1; const sum = (k) => g.lines.reduce((s, l) => s + Number(l[k] || 0), 0);
  const fieldOf = { comment: ['issue-comment-i', t('comment')], otp: ['issue-otp-i', t('i.code')], receiverName: ['issue-sig-name-i', t('i.receiverName')], signatureFileId: ['issue-sig-file-i', t('i.signature')] };
  return (
    <div data-testid="issue-object" data-status={g.status}>
      <PageHeader id="iss-h" title={<>{g.docNo} <StatusBadge status={ISSUE_TONE[g.status]} label={t(`is.${g.status}`)} /></>} meta={<>{g.store} · {t(`i.it.${g.type}`)} · {g.issuedTo}</>} />
      <Related t={t} links={[{ to: '/inv/issues', text: t('i.issuesTitle'), testid: 'issue-list' }, { to: '/inv/ledger', text: t('ledgerTitle'), testid: 'issue-ledger', show: g.postings.length > 0 }, { to: `/workflow/instance?id=${g.workflowInstanceId}`, text: t('approval'), testid: 'issue-approval', show: Boolean(g.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="issue-asof" />
      <DocumentFlow type="ISSUE" id={g.id} />
      {g.exceptionNeeded && <p className="mdm-banner" role="status" data-testid="issue-exception">{t('i.exceptionNote')}</p>}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="iss-h" testid="issue" />
      <dl className="kv"><div><dt>{t('i.wa')}</dt><dd>{g.waNo ?? g.mrNo ?? t('i.noWa')}</dd></div><div><dt>{t('i.date')}</dt><dd>{fmtDate(g.date)}</dd></div>{g.totalValue != null && <div><dt>{t('r.valueRs')}</dt><dd data-testid="issue-value">{fmtRs(g.totalValue)}</dd></div>}{g.recoverableValue > 0 && <div><dt>{t('i.recoverableRs')}</dt><dd>{fmtRs(g.recoverableValue)}</dd></div>}<div><dt>{t('g.requestedBy')}</dt><dd>{g.requestedBy}</dd></div>{g.acknowledged && <div><dt>{t('i.receivedBy')}</dt><dd data-testid="issue-ack">{g.receiverName} ({t(`i.am.${g.ackMethod}`)}) · {whenIST(g.ackAt)}</dd></div>}</dl>
      <Region label={t('r.lines')} testid="issue-lines-region"><table className="data-table" data-testid="issue-lines"><caption>{t('r.lines')} <span className="muted">({g.lines.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('i.qty')}</th><th scope="col">{t('uom')}</th><th scope="col" className="num">{t('i.authorised')}</th><th scope="col" className="num">{t('i.before')}</th><th scope="col" className="num">{t('i.excess')}</th><th scope="col" className="num">{t('i.returned')}</th><th scope="col" className="num">{t('i.rateRs')}</th></tr></thead>
        <tbody>{g.lines.map((l) => <tr key={l.id} data-testid={`issue-line-${l.lineNo}`}><th scope="row" data-label={t('item')}>{l.item}{l.batchNo ? ` · ${l.batchNo}` : ''}</th><td className="num" data-label={t('i.qty')}>{fmtQty(l.qty)}</td><td data-label={t('uom')}>{l.uom}</td><td className="num" data-label={t('i.authorised')}>{fmtQty(l.authorisedQty)}</td><td className="num" data-label={t('i.before')}>{fmtQty(l.issuedBefore)}</td><td className="num" data-label={t('i.excess')}>{fmtQty(l.excessQty)}</td><td className="num" data-label={t('i.returned')}>{fmtQty(l.returnedQty)}</td><td className="num" data-label={t('i.rateRs')}>{l.rate == null ? '—' : fmtRs(l.rate)}</td></tr>)}</tbody>
        {one && <tfoot><tr data-testid="issue-lines-total"><th scope="row">{t('total')}</th><td className="num">{fmtQty(sum('qty'))}</td><td>{[...units][0]}</td><td className="num">{fmtQty(sum('authorisedQty'))}</td><td className="num">{fmtQty(sum('issuedBefore'))}</td><td className="num">{fmtQty(sum('excessQty'))}</td><td className="num">{fmtQty(sum('returnedQty'))}</td><td /></tr></tfoot>}</table></Region>
      {can.acknowledge && <section className="mdm-panel pr-form no-print" aria-labelledby="issue-ack-h" data-testid="issue-ack-panel"><h2 id="issue-ack-h">{t('i.handOver')}</h2><p className="muted">{t('i.handOverHelp')}</p>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="code" label={t('i.makeCode')} onClick={makeCode} testid="issue-code" />{sent && <span role="status" data-testid="issue-code-sent">{sent.sentTo ? t('i.codeSentTo', { who: sent.sentTo }) : t('i.codeNoReceiver')}</span>}</div>
        <div className="form-grid"><Field label={t('i.code')} name="otp" error={act.error}><input id="issue-otp-i" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(ev) => setOtp(ev.target.value.replace(/\D/g, ''))} style={{ fontSize: 20 }} data-testid="issue-otp" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="otp" primary label={t('i.ackCode')} onClick={ackOtp} testid="issue-ack-otp" /></div>
        <h3>{t('i.orSignature')}</h3>
        <div className="form-grid"><Field label={t('i.receiverName')} name="receiverName" error={act.error}><input id="issue-sig-name-i" value={sig.name} onChange={(ev) => setSig({ ...sig, name: ev.target.value })} maxLength={120} data-testid="issue-sig-name" /></Field></div>
        <div className="pr-actions pr-big"><label className="btn" htmlFor="issue-sig-file-i">{sig.file ? `✓ ${t('i.signature')}` : t('i.signature')}<input id="issue-sig-file-i" type="file" accept="image/*" capture="environment" className="sr-only" data-testid="issue-sig-file" onChange={(ev) => setSig({ ...sig, file: ev.target.files?.[0] ?? null })} /></label><Act t={t} act={act} k="sig" label={t('i.ackSignature')} onClick={ackSig} testid="issue-ack-sig" /></div></section>}
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={(action, reason) => is.act(g.id, action, { reason }).then((r) => { act.setNote(done[action]); return r; })} testid="issue-why" />
      <div className="pr-actions pr-big pr-form no-print" data-testid="issue-actions">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('i.makeReady')} onClick={() => act.run('submit', () => is.act(g.id, 'submit'), t('submitted'))} testid="issue-submit" />}
        {can.returnToStore && <Link to={`/inv/site-returns?new=1&issue=${g.id}`} className="btn" data-testid="issue-return">{t('i.returnToStore')}</Link>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="issue-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="issue-cancel">{t('cancel')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => act.run('print', () => download(`/issues/${g.id}/print`, `${g.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'))} testid="issue-print" />}</div>
      {g.taskId && <Decide t={t} act={act} taskId={g.taskId} testid="issue" />}
      {g.postings.length > 0 && <Region label={t('r.postings')} testid="issue-postings-region"><table className="data-table" data-testid="issue-postings"><caption>{t('r.postings')} <span className="muted">({g.postings.length})</span></caption><thead><tr><th scope="col">{t('r.entry')}</th><th scope="col" className="num">{t('qty')}</th><th scope="col">{t('r.date')}</th></tr></thead><tbody>{g.postings.map((p) => <tr key={p.docNo}><th scope="row"><Link to="/inv/ledger">{p.docNo}</Link></th><td className="num">{fmtQty(p.qty)}</td><td>{fmtDate(p.date)}</td></tr>)}</tbody></table></Region>}
      {g.returns.length > 0 && <section className="mdm-panel" aria-labelledby="issue-returns-h" data-testid="issue-returns"><h2 id="issue-returns-h">{t('i.returnsTitle')} <span className="muted">({g.returns.length})</span></h2><ul>{g.returns.map((r) => <li key={r.id}><Link to={`/inv/site-returns?id=${r.id}`} className="st-tab">{r.docNo}</Link> · {t(`i.cond.${r.condition}`)} · {t(`rs.${r.status}`)}</li>)}</ul></section>}
      <History t={t} data={hq.data} testId="issue-history" />
    </div>
  );
}
export default function IssuesPage() {
  const t = useT('inv'); usePageTitle(t('i.issuesTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  const sm = useQuery({ queryKey: ['inv', 'issue-summary'], queryFn: is.summary, retry: false, enabled: !id });
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="iss-h" data-testid="issues"><Issue key={id} t={t} id={id} /></section>;
  const k = sm.data;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="isss-h" data-testid="issues"><PageHeader id="isss-h" title={t('i.issuesTitle')} subtitle={t('i.issuesIntro')} />
      <Related t={t} links={[{ to: '/inv/issue-new', text: t('i.newTitle'), testid: 'issue-new-link', show: perms.includes('inv.issue.create') }, { to: '/inv/site-returns', text: t('i.returnsPageTitle'), testid: 'issue-returns-link', show: perms.includes('inv.site_return.view') }, { to: '/inv/free-issue', text: t('i.freeTitle'), testid: 'issue-free-link', show: perms.includes('inv.free_issue.view') }]} />
      <AsOf query={sm} t={t} testid="issue-kpis-asof" />
      {sm.isError && sm.error?.status !== 403 && <ErrorState error={sm.error} onRetry={sm.refetch} />}
      {k && <ul className="kpi-row iv-rows-reset" aria-label={t('g.figures')} data-testid="issue-kpis">{['awaitingApproval', 'readyToHandOver', 'issuedToday', 'withoutAuthorisation'].map((key) => <li key={key} className="kpi-tile iv-kpi" data-testid={`issue-kpi-${key}`}><span className="kpi-value">{k[key]}</span><span className="kpi-label">{t(`i.kpi.${key}`)}</span></li>)}</ul>}
      <ListReport listCode="inv.issues" endpoint="/inv/issues" exportEndpoint="/ui/lists/inv.issues/export" title={t('i.issuesTitle')} session={session.data} rowHref={(r) => `/inv/issues?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/issues?id=${r.id}`)} cardFields={['docNo', 'issuedTo', 'store', 'status']} statusKey="status" dateKey="date" empty={{ title: t('i.issuesEmptyTitle'), text: t('i.issuesEmptyBody') }} address /></section>
  );
}
