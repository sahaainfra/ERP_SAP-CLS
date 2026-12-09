import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import ListReport from '../../platform/list/ListReport.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf, whenIST } from '../bd/cls.js';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { ANOM_TONE, fmtDate, fmtQty, fmtRs, fu } from './api.js';
import { Act, Decide, Related, Said, Why, usePlantAct } from './plant-cls.jsx';
import { checkExplain } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Fuel anomalies (part 17.04, FR-05): what the detection rules raised. The plant manager explains an anomaly; the plant supervisor and then the project manager accept the explanation; or the project manager confirms a loss after investigation.
// P503: the list keeps its search, filters, sort and page in the address, so Back from an anomaly shows the same rows; the open, waiting and high counts lead and each opens the list filtered by the
// server. On an anomaly, the explanation is checked first (a reason; 5 characters, 15 for "other") and said in a summary linked to the field with what was typed kept; sending it is asked first. A loss
// is confirmed with what was found asked on the page, never in a browser prompt. A return or rejection says why; a second decision refused by the server is said. The evidence is labelled, the
// history in IST, and each view says when it was read. Who may explain, accept or confirm stays the server's.
const REASONS = ['METER_FAULT', 'HEAVY_DUTY', 'SPARE_CAN', 'LEAK_FIXED', 'MEASUREMENT', 'LOG_LATE', 'OTHER'];
const DETAIL = ['consumption', 'norm', 'deviationPct', 'meterType', 'previousMeter', 'meter', 'litres', 'reason', 'other', 'otherAt', 'minutes', 'issuedIn24h', 'tank', 'limit', 'book', 'dip'];
function Anomaly({ id }) {
  const t = useT('plant'); const q = useQuery({ queryKey: ['plant', 'fuel-anomaly', id], queryFn: () => fu.anomaly(id), retry: false }); const hq = useQuery({ queryKey: ['plant', 'fuel-anomaly-history', id, q.data?.status], queryFn: () => fu.anomalyHistory(id), enabled: q.isSuccess, retry: false });
  const act = usePlantAct(); const [reason, setReason] = useState('HEAVY_DUTY'); const [text, setText] = useState(''); usePageTitle(t('f.anomalyDetail'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('f.anomalyDetail')} permission="plant.fuel.report" />; if (q.isPending) return <Skeleton label={t('f.anomalyDetail')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can;
  const explain = () => {
    const found = checkExplain({ reasonCode: reason, explanation: text }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!act.ask(t('f.explainAsk', { doc: x.docNo, reason: t(`f.ar.${reason}`) }))) return;
    act.run('explain', () => fu.anomalyAct(x.id, 'explain', { reasonCode: reason, explanation: text.trim() }), t('f.explained'));
  };
  const confirm = async (_action, note) => { const d = await fu.anomalyAct(x.id, 'confirm', { note }); act.setNote(t('f.confirmed')); act.stop(); return d ?? true; };
  const kv = (k, v, testid) => <div><dt>{t(k)}</dt><dd data-testid={testid}>{v ?? '—'}</dd></div>;
  const history = hq.data ? [...hq.data.approvals.map((h) => ({ at: h.at, who: h.actor, what: `${h.event}${h.step_code ? ` (${h.step_code})` : ''}`, c: h.comment })), ...hq.data.audit.map((h) => ({ at: h.at, who: h.actor, what: h.action, c: h.reason }))].sort((a, b) => String(a.at).localeCompare(String(b.at))) : [];
  const fieldOf = { reasonCode: ['fa-reason-i', t('f.reason')], explanation: ['fa-text-i', t('f.explanation')], comment: ['fa-comment-i', t('comment')] };
  return (
    <div data-testid="fa-object" data-status={x.status}><PageHeader id="fa-h" title={<>{x.docNo} <StatusBadge status={ANOM_TONE[x.status]} label={t(`f.as.${x.status}`)} /></>} subtitle={<>{t(`f.rule.${x.rule}`)} · {x.assetCode ?? x.tank} · {x.project ?? '—'}{x.site ? `/${x.site}` : ''}</>} />
      <Related t={t} links={[{ to: '/plant/fuel-anomalies', text: t('f.anomaliesTitle'), testid: 'fa-back' }, { to: `/plant/fuel-issues?id=${x.issueId}`, text: t('f.openIssue'), testid: 'fa-issue', show: Boolean(x.issueId) }, { to: '/plant/fuel-reports', text: t('f.reportsTitle'), testid: 'fa-reports' }]} testid="fa-related" />
      <AsOf query={q} t={t} testid="fa-asof" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="fa-h" testid="fa" />
      <Why t={t} act={act} titles={{ confirm: t('f.confirmLoss') }} send={confirm} testid="fa-why" />
      {x.reviewComment && <p className="mdm-banner" role="alert" data-testid="fa-returned">{t('f.returnedWith', { c: x.reviewComment })}</p>}
      <dl className="kv" data-testid="fa-details">{kv('f.severity', t(`f.sev.${x.severity}`))}{kv('f.detected', fmtDate(x.detectedOn))}{kv('f.age', t('f.ageDays', { n: x.ageDays }))}{kv('f.litresAtRisk', `${fmtQty(x.litresAtRisk)} l`, 'fa-litres')}{x.valueAtRisk != null && kv('f.valueAtRisk', fmtRs(x.valueAtRisk))}{x.reasonLabel && kv('f.reason', x.reasonLabel)}{x.explanation && kv('f.explanation', x.explanation)}{x.explainedBy && kv('f.explainedBy', x.explainedBy)}{x.confirmNote && kv('f.confirmNote', x.confirmNote)}</dl>
      {Object.keys(x.details).length > 0 && <section className="mdm-panel" aria-labelledby="fa-ev-h"><h2 id="fa-ev-h">{t('f.evidence')}</h2><dl className="kv" data-testid="fa-evidence">{Object.entries(x.details).map(([k, v]) => <div key={k}><dt>{DETAIL.includes(k) ? t(`f.det.${k}`) : k}</dt><dd>{typeof v === 'number' ? fmtQty(v) : String(v)}</dd></div>)}</dl></section>}
      {can.explain && <form className="mdm-panel no-print pr-form" noValidate onSubmit={(e) => { e.preventDefault(); explain(); }} aria-labelledby="fa-ex-h" data-testid="fa-explain"><h2 id="fa-ex-h">{t('f.explainTitle')}</h2>
        <Field label={t('f.reason')} name="reasonCode" error={act.error}><select id="fa-reason-i" value={reason} onChange={(ev) => setReason(ev.target.value)} data-testid="fa-reason">{REASONS.map((k) => <option key={k} value={k}>{t(`f.ar.${k}`)}</option>)}</select></Field>
        <Field label={t('f.explanation')} name="explanation" error={act.error} hint={reason === 'OTHER' ? t('f.explainHint15') : t('f.explainHint5')}><textarea id="fa-text-i" value={text} onChange={(ev) => setText(ev.target.value)} rows={3} maxLength={500} className="pl-wide" data-testid="fa-text" /></Field>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="explain" primary label={t('f.sendExplanation')} onClick={explain} testid="fa-send" />{can.confirm && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('confirm')} data-testid="fa-confirm">{t('f.confirmLoss')}</button>}</div></form>}
      {!can.explain && can.confirm && <div className="pr-actions pr-big no-print"><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('confirm')} data-testid="fa-confirm">{t('f.confirmLoss')}</button></div>}
      {x.approve && x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="fa" approveLabel={t('f.accept')} />}
      {hq.data && history.length > 0 && <Region label={t('approvals')} testid="fa-history"><table className="data-table"><caption>{t('approvals')} <span className="muted">({t('istNote')})</span></caption><thead><tr><th scope="col">{t('when')}</th><th scope="col">{t('who')}</th><th scope="col">{t('event')}</th><th scope="col">{t('comment')}</th></tr></thead><tbody>{history.map((r, i) => <tr key={i}><th scope="row" data-label={t('when')}>{whenIST(r.at)}</th><td data-label={t('who')}>{r.who}</td><td data-label={t('event')}>{r.what}</td><td data-label={t('comment')}>{r.c ?? ''}</td></tr>)}</tbody></table></Region>}
    </div>
  );
}
export default function FuelAnomaliesPage() {
  const t = useT('plant'); usePageTitle(t('f.anomaliesTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  const sq = useQuery({ queryKey: ['plant', 'fuel-anomaly-summary'], queryFn: fu.anomalySummary, retry: false, enabled: !id });
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="fa-h" data-testid="plant-fa"><Anomaly key={id} id={id} /></section>;
  if (sq.error?.status === 403) return <NoPermission what={t('f.anomaliesTitle')} permission="plant.fuel.report" />;
  const s = sq.data; const filtered = (st) => `/plant/fuel-anomalies?filter[status]=${st}`;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="fal-h" data-testid="plant-fuel-anomalies"><PageHeader id="fal-h" title={t('f.anomaliesTitle')} subtitle={t('f.anomaliesIntro')} />
      <Related t={t} links={[{ to: '/plant/fuel-reports', text: t('f.reportsTitle'), testid: 'fal-reports' }, { to: '/plant/fuel-issues', text: t('f.issuesTitle'), testid: 'fal-issues' }, { to: '/plant/fuel-tanks', text: t('f.tanksTitle'), testid: 'fal-tanks' }]} testid="fal-related" />
      {s && <><AsOf query={sq} t={t} testid="fal-asof" />
        <KpiRow testid="fa-summary" label={t('f.summary', { open: s.open, waiting: s.waiting, high: s.high })}>
          <KpiTile label={t('f.sumOpen')} value={String(s.open)} tone={s.open ? 'warning' : 'neutral'} to={filtered('OPEN')} testid="fa-sum-open" />
          <KpiTile label={t('f.sumWaiting')} value={String(s.waiting)} to={filtered('SUBMITTED')} testid="fa-sum-waiting" />
          <KpiTile label={t('f.sumHigh')} value={String(s.high)} tone={s.high ? 'error' : 'neutral'} testid="fa-sum-high" />
        </KpiRow></>}
      <ListReport key={sp.get('filter[status]') ?? ''} listCode="plant.fuel_anomalies" endpoint="/plant/fuel/anomalies" exportEndpoint="/ui/lists/plant.fuel_anomalies/export" title={t('f.anomaliesTitle')} session={session.data} address rowHref={(r) => `/plant/fuel-anomalies?id=${r.id}`} onOpen={(r) => navigateTo(`/plant/fuel-anomalies?id=${r.id}`)} cardFields={['docNo', 'rule', 'assetCode', 'status']} statusKey="status" dateKey="detected" empty={{ title: t('f.anomaliesEmptyTitle'), text: t('f.anomaliesEmptyBody') }} />
    </section>
  );
}
