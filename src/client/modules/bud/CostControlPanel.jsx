import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { cc, inr } from './api.js';
import { ShareBar } from './parts.jsx';

// PACK-69 (ff.bud.pack69): budget control per cost code on the ledger page: budget, committed, actual, what is left and the share used, the
// level (80 % watch, 90 % warning, 100 % over), and the alerts with their acknowledgement. With the flag off the server answers 404 and the
// panel is not shown at all.
const TONE = { OK: 'APPROVED', WATCH: 'SUBMITTED', WARN: 'AT_RISK', OVER: 'REJECTED', OPEN: 'AT_RISK', ACKNOWLEDGED: 'SUBMITTED', CLEARED: 'APPROVED' };

export default function CostControlPanel({ projectId }) {
  const t = useT('bud'); const cache = useQueryClient(); const [note, setNote] = useState({});
  const q = useQuery({ queryKey: ['bud', 'cost-control', projectId], queryFn: () => cc.view(projectId), enabled: Boolean(projectId), retry: false });
  const aq = useQuery({ queryKey: ['bud', 'cost-alerts', projectId], queryFn: () => cc.alerts(projectId), enabled: Boolean(projectId) && q.isSuccess, retry: false });
  const ack = useMutation({ mutationFn: (a) => cc.acknowledge(a.id, { version: a.version, ...(note[a.id] ? { note: note[a.id] } : {}) }), onSuccess: () => cache.invalidateQueries({ queryKey: ['bud'] }) });
  if (!projectId || q.error?.status === 404) return null;
  if (q.isPending) return <Skeleton label={t('cc.title')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const open = (aq.data?.rows ?? []).filter((a) => a.status !== 'CLEARED');
  return (
    <section className="mdm-panel" aria-labelledby="cc-h" data-testid="bud-cost-control">
      <h2 id="cc-h">{t('cc.title')}</h2>
      <p className="muted small">{t('cc.body', { thresholds: d.thresholds.join(', ') })}</p>
      {d.rows.length === 0 ? <p className="muted" data-testid="cc-none">{t('cc.none')}</p> : (
        <div className="table-scroll"><table className="data-table" data-testid="cc-table"><caption className="sr-only">{t('cc.title')}</caption>
          <thead><tr><th scope="col">{t('cc.costCode')}</th><th scope="col" className="num">{t('av.budget')}</th><th scope="col" className="num">{t('av.committed')}</th><th scope="col" className="num">{t('av.actual')}</th><th scope="col" className="num">{t('av.available')}</th><th scope="col">{t('cc.used')}</th><th scope="col">{t('cc.level')}</th></tr></thead>
          <tbody>{d.rows.map((r) => (
            <tr key={r.costCodeId ?? 0} data-testid="cc-row" data-level={r.level}>
              <td>{r.costCode ?? t('cc.noCode')}</td><td className="num">{inr(r.budget)}</td><td className="num">{inr(r.committed)}</td><td className="num">{inr(r.actual)}</td>
              <td className={`num${Number(r.available) < 0 ? ' field-error' : ''}`}>{inr(r.available)}</td>
              <td style={{ minWidth: '6rem' }}>{r.usedPct == null ? (Number(r.committed) + Number(r.actual) > 0 ? t('cc.noBudget') : '—') : <><ShareBar pct={Math.min(r.usedPct, 100)} label={`${r.usedPct} %`} /> {r.usedPct} %</>}</td>
              <td><StatusBadge status={TONE[r.level]} label={t(`cc.level.${r.level}`)} /></td>
            </tr>))}
            <tr><th scope="row">{t('gen.t.total')}</th><td className="num">{inr(d.totals.budget)}</td><td className="num">{inr(d.totals.committed)}</td><td className="num">{inr(d.totals.actual)}</td><td className="num">{inr(d.totals.available)}</td><td /><td /></tr>
          </tbody></table></div>)}
      <h3>{t('cc.alerts')}</h3>
      {ack.error && <ErrorState error={ack.error} />}
      {aq.isPending ? <Skeleton label={t('cc.alerts')} rows={2} /> : open.length === 0 ? <p className="muted" data-testid="cc-no-alerts">{t('cc.noAlerts')}</p> : (
        <ul className="stack" data-testid="cc-alerts">{open.map((a) => (
          <li key={a.id} data-testid="cc-alert" data-threshold={a.thresholdPct} data-status={a.status}>
            <StatusBadge status={TONE[a.status]} label={t(`cc.status.${a.status}`)} /> <strong>{a.costCode}</strong>{' '}
            {a.noBudget ? t('cc.alertNoBudget') : t('cc.alertText', { pct: a.thresholdPct, used: a.usedPct })} <span className="muted small">{t('cc.raised', { at: a.raisedAt.slice(0, 10) })}</span>
            {a.status === 'ACKNOWLEDGED' && <span className="muted small"> — {t('cc.acked', { by: a.acknowledgedBy })}{a.note ? `: ${a.note}` : ''}</span>}
            {a.status === 'OPEN' && d.canAcknowledge && (
              <span className="actions-row">
                <label className="sr-only" htmlFor={`cc-note-${a.id}`}>{t('cc.note')}</label>
                <input id={`cc-note-${a.id}`} maxLength={500} placeholder={t('cc.note')} value={note[a.id] ?? ''} onChange={(e) => setNote({ ...note, [a.id]: e.target.value })} data-testid="cc-note" />
                <button type="button" className="btn btn-small" disabled={ack.isPending} onClick={() => ack.mutate(a)} data-testid="cc-ack">{t('cc.ack')}</button>
              </span>
            )}
          </li>))}
        </ul>)}
    </section>
  );
}
