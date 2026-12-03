import { useEffect, useState } from 'react';
import { useIntegrityRuns, useIntegritySummary, useRunIntegrity } from '../api/index.js';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './DataHealthPage.css';

const STATUS_LABEL = { pass: 'Passed', fail: 'Failed', not_applicable: 'Nothing to check yet', never: 'Not run yet' };
const SKELETON = [0, 1, 2, 3, 4];

const statusOf = (check) => check.last?.status ?? 'never';

function sampleText(sample) {
  return Object.entries(sample)
    .map(([k, v]) => `${k}: ${typeof v === 'object' && v !== null ? JSON.stringify(v) : v}`)
    .join(', ');
}

function History({ check, triggerId }) {
  const t = useT('core');
  const q = useIntegrityRuns({ check });
  if (q.isPending) return <p className="muted" role="status">{t('dataHealth.loadingHistory')}</p>;
  if (q.isError) {
    const retry = () => {
      document.getElementById(triggerId)?.focus();
      q.refetch();
    };
    return (
      <div>
        <p className="field-error" role="alert">
          {t('dataHealth.couldNotLoadThe')} {q.error.message}
          {q.error.correlationId && <> {t('dataHealth.correlationId')} <code>{q.error.correlationId}</code>)</>}
        </p>
        <button className="btn" type="button" onClick={retry}>{t('dataHealth.tryAgain')}</button>
      </div>
    );
  }
  if (q.data.data.length === 0) return <p className="muted">{t('dataHealth.thisCheckHasNot')}</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>{t('dataHealth.runAtIst')}</th><th>{t('dataHealth.result')}</th><th className="num">{t('dataHealth.checked')}</th><th className="num">{t('dataHealth.failures')}</th><th>{t('dataHealth.runBy')}</th></tr></thead>
        <tbody>
          {q.data.data.map((r) => (
            <tr key={r.id}>
              <td data-label="Run at">{formatDateTime(r.runAt)}</td>
              <td data-label="Result">{STATUS_LABEL[r.status]}</td>
              <td data-label="Checked" className="num">{r.checked}</td>
              <td data-label="Failures" className="num">{r.failures}</td>
              <td data-label="Run by">{r.triggeredBy}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DataHealthPage({ session }) {
  const t = useT('core');
  const canRun = session?.permissions?.includes('core.integrity.run');
  const query = useIntegritySummary();
  const run = useRunIntegrity();
  const [open, setOpen] = useState(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    document.title = 'Data Health - Administration - ERP';
  }, []);

  const runNow = async () => {
    setNotice('');
    try {
      const out = await run.mutateAsync();
      const s = out.data.summary;
      setNotice(t('dataHealth.finished', s));
    } catch {
      /* the error is shown below from run.error */
    }
  };

  const d = query.data;
  const counts = { pass: 0, fail: 0, not_applicable: 0, never: 0 };
  for (const c of d?.checks ?? []) counts[statusOf(c)]++;

  const exportCsv = () => {
    const csv = toCsv(
      ['Check', 'Code', 'Severity', 'Result', 'Checked', 'Failures', 'Last run (IST)'],
      d.checks.map((c) => [c.name, c.code, c.severity, STATUS_LABEL[statusOf(c)], c.last?.checked ?? '', c.last?.failures ?? '', c.last ? formatDateTime(c.last.runAt) : '']),
    );
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'data-health.csv' }).click();
    URL.revokeObjectURL(url);
  };

  let body;
  if (query.isError) {
    const e = query.error;
    body =
      e.status === 403 ? (
        <div className="state" role="alert"><h2>{t('dataHealth.youDoNotHave')}</h2><p>{t('dataHealth.itNeedsTheCore')}</p></div>
      ) : e.status === 404 ? (
        <div className="state" role="alert"><h2>{t('dataHealth.dataHealthIsNot')}</h2><p>{e.message}</p></div>
      ) : (
        <div className="state state-error" role="alert">
          <h2>{t('dataHealth.couldNotLoadThe2')}</h2>
          <p>{e.message}</p>
          {e.correlationId && <p className="muted">{t('dataHealth.correlationId2')}{' '}<code>{e.correlationId}</code></p>}
          <button type="button" className="btn" onClick={() => query.refetch()}>{t('dataHealth.tryAgain')}</button>
        </div>
      );
  } else if (!d) {
    body = <div className="skeleton" aria-busy="true" aria-label={t('dataHealth.loadingTheIntegrityReport')}>{SKELETON.map((i) => <div key={i} className="skeleton-row" />)}</div>;
  } else {
    body = (
      <>
        {!d.runAt && (
          <div className="state">
            <h2>{t('dataHealth.noIntegrityRunYet')}</h2>
            <p>{t('dataHealth.runTheChecksTo')}</p>

          </div>
        )}
        <div className="table-wrap">
          <table data-testid="checks-table">
            <thead><tr><th>{t('dataHealth.check')}</th><th>{t('dataHealth.severity')}</th><th>{t('dataHealth.result')}</th><th className="num">{t('dataHealth.checked')}</th><th className="num">{t('dataHealth.failures')}</th><th>{t('dataHealth.details')}</th></tr></thead>
            <tbody>
              {d.checks.map((c) => {
                const status = statusOf(c);
                return (
                  <tr key={c.code} data-testid={`check-${c.code}`} className={status === 'fail' ? 'row-bad' : ''}>
                    <td data-label="Check"><strong>{c.name}</strong><div className="muted small">{c.description}</div><code className="small">{c.code}</code></td>
                    <td data-label="Severity"><span className={`chip ${c.severity === 'Critical' ? 'chip-bad' : 'chip-off'}`}>{c.severity}</span></td>
                    <td data-label="Result"><span className={`chip chip-${status}`}>{STATUS_LABEL[status]}</span></td>
                    <td data-label="Checked" className="num">{c.last?.checked ?? '-'}</td>
                    <td data-label="Failures" className="num">{c.last?.failures ?? '-'}</td>
                    <td data-label="Details">
                      {c.last?.samples?.length > 0 && (
                        <details>
                          <summary>{t('dataHealth.failureSSamples', { failures: c.last.failures ?? '' })}</summary>
                          <ul>{c.last.samples.map((s, i) => <li key={i}><code>{sampleText(s)}</code></li>)}</ul>
                        </details>
                      )}
                      {status === 'not_applicable' && <span className="muted small">{t('dataHealth.noTablesOrRules')}</span>}
                      <button type="button" className="btn btn-small" id={`toggle-${c.code}`} aria-controls={open === c.code ? `history-${c.code}` : undefined} aria-expanded={open === c.code} onClick={() => setOpen(open === c.code ? null : c.code)}>
                        {open === c.code ? t('dataHealth.hideHistory') : t('dataHealth.history')}
                      </button>
                      {open === c.code && <div id={`history-${c.code}`}><History check={c.code} triggerId={`toggle-${c.code}`} /></div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  return (
    <section className="data-health" aria-labelledby="page-title">
      <nav aria-label={t('dataHealth.breadcrumb')} className="breadcrumb">{t('dataHealth.administrationDataHealth')}</nav>
      <PageHeader id="page-title" title={t('dataHealth.databaseIntegrityReport')} subtitle={t('dataHealth.findsOrphanLinksDuplicate')} />
      {d && !query.isError && (
        <>
          <KpiRow label={t('dataHealth.summaryOfTheLast')}>
            <KpiTile label={t('dataHealth.passed')} value={counts.pass} valueTestid="count-pass" tone="success" />
            <KpiTile label={t('dataHealth.failed')} value={counts.fail} valueTestid="count-fail" tone={counts.fail ? 'error' : 'neutral'} />
            <KpiTile label={t('dataHealth.nothingToCheckYet')} value={counts.not_applicable} valueTestid="count-na" />
            {counts.never > 0 && <KpiTile label={t('dataHealth.notRunYet')} value={counts.never} valueTestid="count-never" />}
          </KpiRow>
          <p className="muted" data-testid="last-run">
            {d.runAt ? t('dataHealth.lastRunBy', { runAt: formatDateTime(d.runAt), triggeredBy: d.triggeredBy ?? '' }) + '.' : t('dataHealth.theChecksHaveNot')}
            {' '}{t('dataHealth.samplesShowIdentifiersOnly')}
          </p>
        </>
      )}
      <div className="toolbar">
        <button
          type="button"
          className="btn btn-primary"
          onClick={runNow}
          disabled={!canRun || run.isPending}
          aria-busy={run.isPending}
          title={canRun ? '' : t('dataHealth.onlyTheItAdministrator')}
        >
          {run.isPending ? t('dataHealth.running') : t('dataHealth.runChecksNow')}
        </button>
        <button type="button" className="btn" onClick={exportCsv} disabled={!d}>{t('dataHealth.exportCsv')}</button>
      </div>
      {!canRun && <p className="muted">{t('dataHealth.onlyTheItAdministrator')}</p>}
      <p role="status" className="notice">{run.isPending ? t('dataHealth.running') : notice}</p>
      {run.isError && (
        <p className="field-error" role="alert">{t('dataHealth.couldNotRunThe')}{' '}{run.error.message}
          {run.error.correlationId && <>{' '}{t('dataHealth.correlationId')}{' '}<code>{run.error.correlationId}</code>)</>}
        </p>
      )}
      {body}
    </section>
  );
}
