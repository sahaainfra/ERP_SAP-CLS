import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { LEVEL_TONE, dayIST, inr, rk } from './api.js';
import { checkPeriod, checkRiskSettings } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, useAct } from '../bd/cls.js';
import ProjectPicker from './ProjectPicker.jsx';
import { APPROVAL_TONE, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './proj-cls.css';

// Risk Dashboard (part 10.06): the heat map of the open risks (probability against the worst impact, each cell opens the register for that cell), the tiles, the top risks, the EMV against the contingency, the exposure trend of the reviewed months,
// the thresholds and the contingency pool of the project (BR-01) and the monthly review (FR-06).
// P324: read in India time with Refresh; the tiles first (the decision figures on a phone), each a 44 px link to the register or the issue log narrowed to it; the heat-map counts 44 px links; the exposure
// trend drawn to a fixed scale with its axis (one month filled the panel) and the same figures as a table; the thresholds and pool checked before sending (an amount; medium 2 to 24, high 3 to 25, critical
// 4 to 25, each above the one before) in a summary linked to the field, the values kept, and asked first because every risk is re-levelled; a review's month checked; sending a review asked first and
// withdrawing it asks why on the page (a dismissed prompt sent nothing and said nothing); one action at a time, each saying it is working; the tables labelled regions. Every figure is the server's.
const cellTone = (score, th) => (score >= th.critical ? 'critical' : score >= th.high ? 'high' : score >= th.medium ? 'medium' : 'low');
const TONE_VAR = { low: 'success', medium: 'warning', high: 'warning', critical: 'danger' };
const reg = (p, f) => `/proj/risks?filter[projectId]=${p}${Object.entries(f).map(([k, v]) => `&filter[${k}]=${encodeURIComponent(v)}`).join('')}`;
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const CFG_FIELD = { pool: 'rk-cfg-pool', medium: 'rk-cfg-medium', high: 'rk-cfg-high', critical: 'rk-cfg-critical', contingencyPool: 'rk-cfg-pool' };
export default function RiskDashboardPage() {
  const t = useT('proj');
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const projectId = Number(useSearch().get('projectId')) || null;
  usePageTitle(t('rk.dashTitle'));
  const q = useQuery({ queryKey: ['proj', 'riskdash', projectId], queryFn: () => rk.dashboard(projectId), enabled: Boolean(projectId), retry: false });
  const rv = useQuery({ queryKey: ['proj', 'riskreviews', projectId], queryFn: () => rk.reviews(projectId), enabled: Boolean(projectId) && perms.includes('proj.risk.view'), retry: false });
  const act = useAct('proj'); const { error, note, busy } = act;
  const [cfg, setCfg] = useState(null); const [period, setPeriod] = useState(dayIST().slice(0, 7)); const [where, setWhere] = useState(null);
  const head = (
    <header>
      <PageHeader id="rk-dash-h" title={t('rk.dashTitle')} />
      <div className="actions-row no-print"><ProjectPicker route="/proj/risk-dashboard" projectId={projectId} testId="rk-project" /><span className="hr-links"><Link to={projectId ? `/proj/risks?filter[projectId]=${projectId}` : '/proj/risks'}>{t('rk.registerTitle')}</Link> · <Link to={projectId ? `/proj/issues?filter[projectId]=${projectId}` : '/proj/issues'}>{t('rk.issuesTitle')}</Link></span></div>
    </header>
  );
  if (!projectId) return <section aria-labelledby="rk-dash-h" data-testid="risk-dashboard" className="hr-cls bd-pages">{head}<p className="muted">{t('rk.chooseProject')}</p></section>;
  if (q.error?.status === 403) return <NoPermission what={t('rk.dashTitle')} permission="proj.risk.view" />;
  if (q.isPending) return <Skeleton label={t('rk.dashTitle')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const th = d.thresholds; const form = cfg ?? { pool: d.contingency.pool, medium: String(th.medium), high: String(th.high), critical: String(th.critical) };
  const maxTrend = Math.max(1, ...d.trend.map((x) => Number(x.riskEmv)));
  const run = (fn, done, key = 'work') => act.run(key, fn, done);
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const fail = (bad, at) => { setWhere(at); act.setError(mineOf(t, bad)); };
  const saveCfg = async (e) => {
    e.preventDefault();
    const bad = checkRiskSettings(form); if (Object.keys(bad).length) { fail(bad, 'cfg'); return; }
    if (!act.ask(t('rk.cfgAsk', { pool: inr(form.pool), medium: form.medium, high: form.high, critical: form.critical }))) return;
    setWhere('cfg');
    if (await run(() => rk.putSettings({ projectId, contingencyPool: String(form.pool).trim(), thresholds: { medium: Number(form.medium), high: Number(form.high), critical: Number(form.critical) } }), t('rk.cfgSaved'), 'cfg')) setCfg(null);
  };
  const newReview = () => {
    const bad = checkPeriod(period); if (Object.keys(bad).length) { fail(bad, 'review'); return; }
    setWhere('review'); run(() => rk.createReview({ projectId, period }), t('rk.reviewMade'), 'review-new');
  };
  const asking = act.asking && (rv.data ?? []).find((r) => `withdraw-${r.id}` === act.asking);
  const summary = (at, fields, labels, testid) => where === at && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [fields[k] ?? Object.values(fields)[0], labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} />;
  const cfgLabel = { pool: t('rk.pool'), contingencyPool: t('rk.pool'), medium: t('rk.cfgMedium'), high: t('rk.cfgHigh'), critical: t('rk.cfgCritical') };
  const tileHref = (x) => (x.page === 'issues' ? `/proj/issues?filter[projectId]=${projectId}${Object.entries(x.filter).map(([k, v]) => `&filter[${k}]=${encodeURIComponent(v)}`).join('')}` : reg(projectId, x.filter));
  return (
    <section aria-labelledby="rk-dash-h" data-testid="risk-dashboard" className="hr-cls bd-pages rk-dash" aria-busy={Boolean(busy)}>
      {head}
      <AsOf query={q} t={t} testid="rk-asof" />
      {!where && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="rk-error" />}
      {note && <p className="mdm-banner" role="status" data-testid="rk-note">{note}</p>}
      {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
      <p className="muted">{d.projectCode} · {d.projectName}</p>
      <ul className="rk-tiles" data-testid="rk-tiles" aria-label={t('rk.tiles')}>
        {d.tiles.map((x) => <li key={x.key} className="mdm-panel"><a href={tileHref(x)} data-testid={`rk-tile-${x.key}`}><strong className="rk-tile-value">{x.value}</strong><span>{t(`rk.tile.${x.key}`)}</span></a></li>)}
      </ul>
      <div className="rk-grid">
        <div className="mdm-panel" data-testid="rk-heat">
          <h2>{t('rk.heatMap')}</h2>
          <div className="table-wrap" role="region" aria-label={t('rk.heatMap')} tabIndex={0}>
            <table className="rk-heat">
              <caption>{t('rk.heatHelp')}</caption>
              <thead><tr><th scope="col">{t('rk.pxi')}</th>{[1, 2, 3, 4, 5].map((i) => <th key={i} scope="col">{i}</th>)}</tr></thead>
              <tbody>
                {[5, 4, 3, 2, 1].map((p) => (
                  <tr key={p}>
                    <th scope="row">{p}</th>
                    {[1, 2, 3, 4, 5].map((i) => {
                      const n = d.heat[p - 1][i - 1]; const tone = cellTone(p * i, th);
                      return <td key={i} className={`rk-cell rk-cell-${TONE_VAR[tone]}${tone === 'critical' || tone === 'high' ? ' rk-cell-strong' : ''}`} data-testid={`rk-cell-${p}-${i}`} data-count={n}>{n > 0 ? <a href={reg(projectId, { type: 'RISK', status: 'OPEN', probability: p, impact: i })} aria-label={t('rk.cellOpen', { p, i, n })}>{n}</a> : <span aria-label={t('rk.cellNone', { p, i })}>·</span>}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">{t('rk.heatLegend', { medium: th.medium, high: th.high, critical: th.critical })}</p>
          <ul aria-label={t('rk.byLevel')} className="muted" data-testid="rk-by-level">{['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((l) => <li key={l}>{t(`rk.level.${l}`)}: {d.byLevel[l]}</li>)}</ul>
        </div>
        <div className="mdm-panel" data-testid="rk-emv">
          <h2>{t('rk.emvVs')}</h2>
          <dl className="rk-dl">
            <dt>{t('rk.riskEmv')}</dt><dd data-testid="rk-risk-emv">{inr(d.riskEmv)}</dd>
            <dt>{t('rk.oppEmv')}</dt><dd data-testid="rk-opp-emv">{inr(d.opportunityEmv)}</dd>
            <dt>{t('rk.exposureMl')}</dt><dd>{inr(d.exposureCostMl)} · {d.exposureDaysMl} {t('rk.days')}</dd>
            <dt>{t('rk.pool')}</dt><dd data-testid="rk-pool">{inr(d.contingency.pool)}</dd>
            <dt>{t('rk.allocated')}</dt><dd>{inr(d.contingency.allocated)}</dd>
            <dt>{t('rk.drawn')}</dt><dd>{inr(d.contingency.drawn)}</dd>
            <dt>{t('rk.left')}</dt><dd>{inr(d.contingency.left)}</dd>
          </dl>
          <p role="status" data-testid="rk-covered">{d.emvVsContingency.covered ? t('rk.covered') : t('rk.gap', { gap: inr(d.emvVsContingency.gap) })}</p>
        </div>
      </div>
      <div className="mdm-panel" data-testid="rk-top">
        <h2>{t('rk.top')}</h2>
        {d.top.length === 0 ? <p className="muted">{t('rk.noRisks')}</p> : (
          <div className="table-wrap" role="region" aria-label={t('rk.top')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('rk.top')}</caption><thead><tr><th scope="col">{t('rk.col.no')}</th><th scope="col">{t('rk.col.title')}</th><th scope="col">{t('rk.col.score')}</th><th scope="col" className="num">{t('rk.col.emv')}</th><th scope="col">{t('rk.col.owner')}</th></tr></thead>
            <tbody>{d.top.map((r) => <tr key={r.id} data-testid="rk-top-row"><td><Link to={`/proj/risk?id=${r.id}`}>{r.docNo}</Link></td><th scope="row">{r.title}</th><td><StatusBadge status={LEVEL_TONE[r.level]} label={`${r.score} · ${t(`rk.level.${r.level}`)}`} /></td><td className="num">{inr(r.emv)}</td><td>{r.owner}</td></tr>)}</tbody></table></div>
        )}
      </div>
      <div className="mdm-panel" data-testid="rk-trend">
        <h2>{t('rk.trend')}</h2>
        {d.trend.length > 0 && (
          <svg role="img" aria-label={t('rk.trendAlt', { max: inr(maxTrend) })} viewBox={`0 0 ${Math.max(6, d.trend.length) * 70 + 60} 130`} className="rk-trend-svg" data-testid="rk-trend-svg">
            <line x1="56" y1="10" x2="56" y2="100" stroke="currentColor" opacity="0.5" /><line x1="56" y1="100" x2={Math.max(6, d.trend.length) * 70 + 56} y2="100" stroke="currentColor" opacity="0.5" />
            <text x="52" y="14" fontSize="9" textAnchor="end">{inr(maxTrend).replace(/\.00$/, '')}</text><text x="52" y="100" fontSize="9" textAnchor="end">0</text>
            {d.trend.map((x, i) => { const h = (Number(x.riskEmv) / maxTrend) * 90; return <g key={x.period}><rect x={i * 70 + 70} y={100 - h} width="40" height={h} fill="currentColor" opacity="0.6"><title>{`${x.period}: ${inr(x.riskEmv)}`}</title></rect><text x={i * 70 + 90} y="116" fontSize="10" textAnchor="middle">{x.period === 'live' ? t('rk.live') : x.period}</text></g>; })}
          </svg>
        )}
        <div className="table-wrap" role="region" aria-label={t('rk.trendTable')} tabIndex={0}><table className="data-table" data-testid="rk-trend-table"><caption className="sr-only">{t('rk.trendTable')}</caption><thead><tr><th scope="col">{t('rk.month')}</th><th scope="col" className="num">{t('rk.riskEmv')}</th></tr></thead>
          <tbody>{d.trend.map((x) => <tr key={x.period}><th scope="row">{x.period === 'live' ? t('rk.live') : x.period}</th><td className="num">{inr(x.riskEmv)}</td></tr>)}</tbody></table></div>
      </div>
      {perms.includes('proj.risk.approve') && (
        <form className="mdm-panel" noValidate aria-label={t('rk.cfg')} data-testid="rk-cfg" onSubmit={saveCfg}>
          <h2>{t('rk.cfg')}</h2>
          {summary('cfg', CFG_FIELD, cfgLabel, 'rk-cfg-error')}
          <div className="form-grid">
            <Field label={t('rk.pool')} name="pool" error={where === 'cfg' ? error : null}><input value={form.pool} onChange={(e) => setCfg({ ...form, pool: e.target.value })} inputMode="decimal" id="rk-cfg-pool" data-testid="rk-cfg-pool" /></Field>
            <Field label={t('rk.cfgMedium')} name="medium" error={where === 'cfg' ? error : null}><input inputMode="numeric" value={form.medium} onChange={(e) => setCfg({ ...form, medium: e.target.value })} id="rk-cfg-medium" data-testid="rk-cfg-medium" /></Field>
            <Field label={t('rk.cfgHigh')} name="high" error={where === 'cfg' ? error : null}><input inputMode="numeric" value={form.high} onChange={(e) => setCfg({ ...form, high: e.target.value })} id="rk-cfg-high" data-testid="rk-cfg-high" /></Field>
            <Field label={t('rk.cfgCritical')} name="critical" error={where === 'cfg' ? error : null}><input inputMode="numeric" value={form.critical} onChange={(e) => setCfg({ ...form, critical: e.target.value })} id="rk-cfg-critical" data-testid="rk-cfg-critical" /></Field>
          </div>
          <div className="actions">{cfg && <button type="button" className="btn" onClick={() => { setCfg(null); act.setError(null); }}>{t('mtg.undo')}</button>}<button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'cfg'} data-testid="rk-cfg-save">{w('cfg', t('act.save'))}</button></div>
        </form>
      )}
      <div className="mdm-panel" data-testid="rk-reviews">
        <h2>{t('rk.reviews')}</h2>
        {(rv.data ?? []).length === 0 ? <p className="muted">{t('rk.noReviews')}</p> : (
          <div className="table-wrap" role="region" aria-label={t('rk.reviews')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('rk.reviews')}</caption><thead><tr><th scope="col">{t('rk.month')}</th><th scope="col">{t('rk.col.status')}</th><th scope="col" className="num">{t('rk.riskEmv')}</th><th scope="col">{t('wbs.actions')}</th></tr></thead>
            <tbody>{rv.data.map((r) => (
              <tr key={r.id} data-testid={`rk-review-${r.period}`}><th scope="row">{r.period}</th><td><StatusBadge status={APPROVAL_TONE[r.status]} label={r.statusLabel} /></td><td className="num">{inr(r.data.riskEmv)}</td>
                <td>{r.can.submit && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `submit-${r.id}`} onClick={() => { if (act.ask(t('rk.reviewAsk', { period: r.period, emv: inr(r.data.riskEmv) }))) { setWhere(null); run(() => rk.reviewAct(r.id, 'submit'), t('rk.reviewSent'), `submit-${r.id}`); } }} data-testid={`rk-review-submit-${r.period}`}>{w(`submit-${r.id}`, t('act.submit'))}</button>}
                  {r.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason(`withdraw-${r.id}`)} data-testid={`rk-review-withdraw-${r.period}`}>{t('act.withdraw')}</button>}</td></tr>
            ))}</tbody></table></div>
        )}
        {asking && <ReasonPanel title={`${t('act.withdraw')}: ${t('rk.reviews')} ${asking.period}`} label={t('obj.reason')} short={t('check.reason5')} go={t('act.withdraw')} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (x) => Boolean(await act.run(act.asking, () => rk.reviewAct(asking.id, 'withdraw', { reason: x }), t('rk.reviewWithdrawn'), act.setAskError))} onClose={act.stop} testid="rk-review-reason" />}
        {perms.includes('proj.risk.create') && (
          <div className="no-print">
            {summary('review', { period: 'rk-review-period' }, { period: t('rk.month') }, 'rk-review-error')}
            <div className="actions-row">
              <Field label={t('rk.month')} name="period" error={where === 'review' ? error : null}><input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} id="rk-review-period" data-testid="rk-review-period" /></Field>
              <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'review-new'} onClick={newReview} data-testid="rk-review-new">{w('review-new', t('rk.reviewNew'))}</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
