import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { qa } from './api.js';
import { sel } from './QaParts.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// NCR Analysis (part 18.04, FR-05): open and closed, ageing, closure time, by type and by responsible party, the repeats, and the cost where the person may see it.
const Table = ({ rows, label, testId, t }) => <div className="table-scroll"><table className="data-table" data-testid={testId}><caption>{label}</caption><thead><tr><th>{t('nca.group')}</th><th className="num">{t('nca.count')}</th><th className="num">{t('nca.open')}</th></tr></thead><tbody>{rows.length === 0 ? <tr><td colSpan={3}>{t('nca.none')}</td></tr> : rows.map((b) => <tr key={b.code} data-testid={`${testId}-row`}><td>{b.label}</td><td className="num">{b.count}</td><td className="num">{b.open}</td></tr>)}</tbody></table></div>;
const mf = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); const rs = (v) => `₹ ${mf.format(v ?? 0)}`;
/** PACK-31: the cost of poor quality: rectification less back-charges, by type and by party (only for those who may see costs). */
function CostOfQuality({ c, t }) {
  const rows = (list, testId, label) => <div className="table-scroll"><table className="data-table" data-testid={testId}><caption>{label}</caption><thead><tr><th>{t('nca.group')}</th><th className="num">{t('nca.count')}</th><th className="num">{t('nca.cq.rect')}</th><th className="num">{t('nca.cq.back')}</th><th className="num">{t('nca.cq.net')}</th></tr></thead><tbody>{list.length === 0 ? <tr><td colSpan={5}>{t('nca.none')}</td></tr> : list.map((b) => <tr key={b.code} data-testid={`${testId}-row`}><td>{b.label}</td><td className="num">{b.ncrs}</td><td className="num">{rs(b.rectification)}</td><td className="num">{rs(b.backcharge)}</td><td className="num">{rs(b.net)}</td></tr>)}</tbody></table></div>;
  return <div data-testid="nca-coq"><h2>{t('nca.cq.title')}</h2><KpiRow><KpiTile label={t('nca.cq.rect')} value={rs(c.rectification)} testid="nca-cq-rect" /><KpiTile label={t('nca.cq.back')} value={rs(c.backcharge)} testid="nca-cq-back" /><KpiTile label={t('nca.cq.recovered')} value={rs(c.recovered)} testid="nca-cq-recovered" /><KpiTile label={t('nca.cq.net')} value={rs(c.net)} testid="nca-cq-net" /></KpiRow>{rows(c.byType, 'nca-cq-type', t('nca.byType'))}{rows(c.byResponsible, 'nca-cq-party', t('nca.byParty'))}</div>;
}
export default function NcrAnalysisPage() {
  const t = useT('qa'); usePageTitle(t('nca.title')); const [projectId, setProjectId] = useState(''); const oq = useQuery({ queryKey: ['qa', 'projects'], queryFn: () => qa.get('/projects').then((p) => ({ projects: p })), retry: false });
  const q = useQuery({ queryKey: ['qa', 'ncr-analysis', projectId], queryFn: () => qa.get(`/ncr-analysis${projectId ? `?projectId=${projectId}` : ''}`), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('nca.title')} permission="qa.ncr.view" />; if (q.isPending) return <Skeleton label={t('nca.title')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const a = q.data; const tile = (k, v, to) => <KpiTile key={k} label={t(`nca.${k}`)} value={v} to={to} testid={`nca-${k}`} />;
  return (
    <section aria-labelledby="nca-h" data-testid="qa-ncr-analysis"><PageHeader id="nca-h" title={t('nca.title')} subtitle={<Link to="/qa/ncrs">{t('ncr.title')}</Link>} />
      <div className="mdm-panel no-print"><label>{t('project')}<select value={projectId} onChange={(e) => setProjectId(e.target.value)} style={sel} data-testid="nca-project"><option value="">{t('allProjects')}</option>{(oq.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></label></div>
      <KpiRow>{tile('total', a.total, '/qa/ncrs')}{tile('openNcr', a.open, '/qa/ncrs?filter[status]=OPEN')}{tile('closed', a.closed, '/qa/ncrs?filter[status]=CLOSED')}{tile('critical', a.criticalOpen, '/qa/ncrs?filter[severity]=CRITICAL')}{tile('avgDays', a.avgClosureDays ?? '—')}{a.rectificationCost != null && tile('cost', a.rectificationCost)}{a.backcharge != null && tile('backcharge', a.backcharge)}</KpiRow>
      <div className="table-scroll"><table className="data-table" data-testid="nca-ageing"><caption>{t('nca.ageing')}</caption><thead><tr><th>{t('ira.days')}</th><th className="num">{t('ira.count')}</th></tr></thead><tbody>{a.ageing.map((b) => <tr key={b.label}><td>{b.label}</td><td className="num">{b.count}</td></tr>)}</tbody></table></div>
      <Table rows={a.bySeverity} label={t('nca.bySeverity')} testId="nca-severity" t={t} /><Table rows={a.byType} label={t('nca.byType')} testId="nca-type" t={t} /><Table rows={a.byResponsible} label={t('nca.byParty')} testId="nca-party" t={t} /><Table rows={a.repeats} label={t('nca.repeats')} testId="nca-repeats" t={t} />
      {a.costOfQuality && <CostOfQuality c={a.costOfQuality} t={t} />}
    </section>
  );
}
