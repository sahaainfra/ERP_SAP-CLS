import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region } from '../site/records-parts.jsx';
import { AsOf, whenIST } from '../bd/cls.js';
import { FUEL_TONE, fmtDate, fmtQty, fmtRs, fu, pl } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { Act, Decide, Related, Said, Why, useAddress, usePlantAct } from './plant-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Fuel issues (part 17.04): the list of issues and the issue with its meter, consumption against the norm, flags, cost and history; the plant supervisor verifies it here (the maker never does).
// P500: the list's search, sort and page are kept in the address (Back from an issue shows the same rows). On an issue, sending is asked first; withdraw, cancel and amend (the authorised correction
// of a verified issue: a meter is never edited in place) say their reason on the page, never in a browser prompt; a return or rejection says why. The consumption is shown only where there is a rate
// to show: with no earlier reading or a meter that did not move it says there is nothing to divide by. The flags link to their anomalies. Each view says when it was read; times are in IST.
function Issue({ id }) {
  const t = useT('plant'); const q = useQuery({ queryKey: ['plant', 'fuel-issue', id], queryFn: () => fu.issue(id), retry: false }); const hq = useQuery({ queryKey: ['plant', 'fuel-issue-history', id, q.data?.status], queryFn: () => fu.history(id), enabled: q.isSuccess, retry: false });
  const act = usePlantAct(); usePageTitle(t('f.issueDetail'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('f.issueDetail')} permission="plant.issue.view" />; if (q.isPending) return <Skeleton label={t('f.issueDetail')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can;
  const send = async (action, reason) => { const r = await fu.act(x.id, action, { reason }); act.setNote(t({ withdraw: 'withdrawn', cancel: 'f.cancelled', amend: 'f.amended' }[action])); act.stop(); return r ?? true; };
  const submit = () => { if (act.ask(t('f.sendAsk', { doc: x.docNo, l: fmtQty(x.litres), asset: x.assetCode }))) act.run('submit', () => fu.act(x.id, 'submit'), t('submitted')); };
  const print = () => act.run('print', () => pl.exportFile({}, `${x.docNo.replaceAll('/', '-')}.pdf`, `/issues/${x.id}/print`), t('cls.fileReady'));
  const kv = (k, v, testid) => <div><dt>{t(k)}</dt><dd data-testid={testid}>{v ?? '—'}</dd></div>;
  const history = hq.data ? [...hq.data.approvals.map((h) => ({ at: h.at, who: h.actor, what: `${h.event}${h.step_code ? ` (${h.step_code})` : ''}`, c: h.comment })), ...hq.data.audit.map((h) => ({ at: h.at, who: h.actor, what: h.action, c: h.reason }))].sort((a, b) => String(a.at).localeCompare(String(b.at))) : [];
  return (
    <div data-testid="fi-object" data-status={x.status}><PageHeader id="fis-h" title={<>{x.docNo} <StatusBadge status={FUEL_TONE[x.status]} label={t(`rs.${x.status}`)} /></>} subtitle={<>{x.assetCode} · {x.tank} · {x.project}{x.site ? `/${x.site}` : ''}</>} />
      <Related t={t} links={[{ to: '/plant/fuel-issues', text: t('f.issuesTitle'), testid: 'fis-back' }, { to: `/plant/equipment?id=${x.equipmentId}`, text: x.assetCode, testid: 'fis-machine' }, { to: '/plant/fuel-reports', text: t('f.reportsTitle'), testid: 'fis-reports' }]} testid="fis-related" />
      <AsOf query={q} t={t} testid="fis-asof" />
      <Said t={t} act={act} fieldOf={{ comment: ['fis-comment-i', t('comment')] }} fallback="fis-h" testid="fis" />
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel'), amend: t('amend') }} send={send} testid="fis-why" />
      {x.anomalies.length > 0 && <div className="mdm-banner" role="alert" data-testid="fis-flags"><strong>{t('f.flagged')}</strong><ul className="pl-list">{x.anomalies.map((a) => <li key={a.id}><Link to={`/plant/fuel-anomalies?id=${a.id}`}>{a.docNo}</Link> {a.label}</li>)}</ul></div>}
      <div className="pr-actions pr-big no-print">{can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={submit} testid="fis-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="fis-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="fis-cancel">{t('cancel')}</button>}{can.amend && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('amend')} data-testid="fis-amend">{t('amend')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('print')} onClick={print} testid="fis-print" />}</div>
      {x.approve && x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="fis" />}
      <dl className="kv" data-testid="fis-details">{kv('f.when', `${fmtDate(x.issueAt.slice(0, 10))} ${x.issueAt.slice(11, 16)} IST`)}{kv('f.litres', fmtQty(x.litres))}{kv('f.meter', fmtQty(x.meterReading))}{kv('f.previousMeter', x.previousMeter == null ? null : fmtQty(x.previousMeter))}
        {kv('f.consumptionLabel', x.consumption == null ? t('f.noRate') : `${fmtQty(x.consumption)} ${x.normUnit}`, 'fis-consumption')}{kv('f.normLabel', x.norm == null ? null : `${fmtQty(x.norm)} ${x.normUnit}`)}{kv('f.deviation', x.deviationPct == null ? null : `${x.deviationPct}%`)}{kv('f.issuedBy', x.issuedBy)}{kv('f.receivedBy', x.receivedBy)}{x.cost != null && kv('f.cost', fmtRs(x.cost))}{x.noAdvanceReason && kv('f.noAdvance', x.noAdvanceReason)}
        {x.photoFileId && <div><dt>{t('f.photo')}</dt><dd><a href={`/api/v1/core/files/${x.photoFileId}/download`} target="_blank" rel="noreferrer" data-testid="fis-photo">{t('open')}</a></dd></div>}</dl>
      {hq.data && <Region label={t('approvals')} testid="fis-history"><table className="data-table"><caption>{t('approvals')} <span className="muted">({t('istNote')})</span></caption><thead><tr><th scope="col">{t('when')}</th><th scope="col">{t('who')}</th><th scope="col">{t('event')}</th><th scope="col">{t('comment')}</th></tr></thead><tbody>{history.map((r, i) => <tr key={i}><th scope="row" data-label={t('when')}>{whenIST(r.at)}</th><td data-label={t('who')}>{r.who}</td><td data-label={t('event')}>{r.what}</td><td data-label={t('comment')}>{r.c ?? ''}</td></tr>)}</tbody></table></Region>}
    </div>
  );
}
export default function FuelIssuesPage() {
  const t = useT('plant'); usePageTitle(t('f.issuesTitle')); const [a] = useAddress({ id: '' }); const id = Number(a.id) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="fis-h" data-testid="plant-fis"><Issue key={id} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="fil-h" data-testid="plant-fuel-issues"><PageHeader id="fil-h" title={t('f.issuesTitle')} subtitle={t('f.issuesIntro')} />
      <Related t={t} links={[{ to: '/plant/fuel-issue', text: t('f.issueTitle'), testid: 'fil-new', show: perms.includes('plant.issue.create') }, { to: '/plant/fuel-dip', text: t('f.dipTitle'), testid: 'fil-dip', show: perms.includes('plant.fuel.dip') }, { to: '/plant/fuel-tanks', text: t('f.tanksTitle'), testid: 'fil-tanks' }, { to: '/plant/fuel-reports', text: t('f.reportsTitle'), testid: 'fil-reports', show: perms.includes('plant.fuel.report') }]} testid="fil-related" />
      <div className="pr-actions pr-big no-print"><ExportButton query={{}} name="fuel-issues.csv" path="/issues/export" testId="fis-export" /></div>
      <ListReport listCode="plant.fuel_issues" endpoint="/plant/issues" title={t('f.issuesTitle')} session={session.data} address rowHref={(r) => `/plant/fuel-issues?id=${r.id}`} onOpen={(r) => navigateTo(`/plant/fuel-issues?id=${r.id}`)} cardFields={['docNo', 'assetCode', 'litres', 'status']} statusKey="status" dateKey="date" empty={{ title: t('f.issuesEmptyTitle'), text: t('f.issuesEmptyBody') }} />
    </section>
  );
}
