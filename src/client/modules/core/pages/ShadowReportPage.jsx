import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { ActionBar } from '../../../platform/forms/layout.jsx';
import { useState } from 'react';
import { useCompareVersions, useFormula, useFormulas, useShadowSummary } from '../api/index.js';
import { toCsv } from '../../../platform/format.js';
import { Field, Link, QueryState, Tile, downloadCsv, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './ShadowReportPage.css';

/**
 * Differences between two versions of a formula on sample data (FR-05): the cases you paste plus the inputs of recent real
 * calculations. Below it, what a version running in shadow mode has found on live calculations so far.
 */
export default function ShadowReportPage() {
  const t = useT('core');
  usePageTitle(t('shadowReport.shadowComparisonReport'));
  const params = new URLSearchParams(window.location.search);
  const [formulaChoice, setCode] = useState(params.get('code') ?? '');
  const [baselineChoice, setBaseline] = useState('');
  const [candidateChoice, setCandidate] = useState(params.get('candidate') ?? '');
  const [casesText, setCasesText] = useState('[\n  { "quantity": "12.5", "rate": "101.2345" }\n]');
  const [recent, setRecent] = useState('20');
  const [validation, setValidation] = useState(null);
  const formulas = useFormulas({});
  const choices = formulas.data?.data ?? [];
  const code = formulaChoice || choices[0]?.code || '';
  const detail = useFormula(code || null);
  const versions = detail.data?.versions ?? [];
  const baseline = baselineChoice || String((versions.find(v => v.state === 'current') ?? versions.at(-1))?.version ?? '');
  const suggested = versions.find(v => String(v.version) !== baseline) ?? versions[0];
  const candidate = candidateChoice || String(suggested?.version ?? '');
  const knownCandidate = versions.some(v => String(v.version) === candidate);
  const live = useShadowSummary(knownCandidate ? code : null, Number(candidate));
  const compare = useCompareVersions();
  const error = validation ?? (compare.isError ? errorInfo(compare.error) : null);
  const versionHint = versions.length === 1 ? t('shadowReport.needTwo') :
    versions.length && !knownCandidate ? t('shadowReport.unknownVersion') :
      baseline && baseline === candidate ? t('shadowReport.pickDistinct') : '';

  const resetReport = () => {
    setValidation(null);
    compare.reset();
  };
  const run = e => {
    e.preventDefault();
    if (compare.isPending || !knownCandidate || baseline === candidate) return;
    const invalidCases = message => {
      setValidation({ form: t('shadowReport.correctCases'), fields: { cases: message } });
      e.currentTarget.elements.namedItem('cases').focus();
    };
    let cases;
    try {
      cases = casesText.trim() ? JSON.parse(casesText) : [];
    } catch {
      return invalidCases(t('shadowReport.casesFormat'));
    }
    if (!Array.isArray(cases) || cases.length > 500 || cases.some(row =>
      row === null || typeof row !== 'object' || Array.isArray(row) ||
      Object.values(row).some(value => !['string', 'number', 'boolean'].includes(typeof value)))) {
      return invalidCases(t('shadowReport.casesFormat'));
    }
    if (!cases.length && !Number(recent)) return invalidCases(t('shadowReport.needInputs'));
    setValidation(null);
    compare.mutate({ code, baselineVersion: Number(baseline), candidateVersion: Number(candidate), cases, useRecent: Number(recent) });
  };
  const r = compare.data;
  const exportCsv = () => {
    const rows = r.results.flatMap(x => {
      const prefix = [x.index, JSON.stringify(x.inputs)];
      if (x.differences.length) return x.differences.map(d => [...prefix, d.field, d.baseline, d.candidate, d.difference]);
      return [[...prefix, x.baselineError || x.candidateError ? 'error' : '', x.baselineError ?? '', x.candidateError ?? '', '']];
    });
    downloadCsv('shadow-comparison.csv', toCsv(['Case', 'Inputs', 'Field', `v${r.baselineVersion}`, `v${r.candidateVersion}`, 'Difference'], rows), undefined, rows.length);
  };

  return (
    <section data-setup-page="" aria-labelledby="page-title" className="shadow-report">
      <nav aria-label={t('shadowReport.breadcrumb')} className="breadcrumb">{t('shadowReport.administrationCalculationsShadowComparison')}</nav>
      <PageHeader id="page-title" title={t('shadowReport.shadowComparisonReport')} actions={<><Link to="/admin/formulas">{t('shadowReport.backToTheRegistry')}</Link></>} subtitle={t('shadowReport.runTwoVersionsOf')} />

      <QueryState query={formulas} what={t('ui.theFormulaRegistry')} permission="core.calc.view" />
      {code && <QueryState query={detail} what={t('ui.theFormulaVersions')} permission="core.calc.view" />}
      {formulas.isSuccess && !formulas.data.data.length && <p role="status">{t('shadowReport.noFormulas')}</p>}
      <form onChange={resetReport} onSubmit={run} className="form-grid" aria-label={t('shadowReport.comparisonParameters')}>
        <div className="row">
          <Field label={t('shadowReport.formula')} name="code" error={error}>
            <select value={code} onChange={(e) => { setCode(e.target.value); setBaseline(''); setCandidate(''); }} data-testid="cmp-code">
              {formulaChoice && !choices.some(f => f.code === formulaChoice) && <option value={formulaChoice}>{formulaChoice}</option>}
              {choices.map(f => <option key={f.code} value={f.code}>{f.code}</option>)}
            </select>
          </Field>
          <Field label={t('shadowReport.baselineVersion')} name="baselineVersion" error={error}><select value={baseline} onChange={(e) => setBaseline(e.target.value)} data-testid="cmp-baseline">{versions.map((v) => <option key={v.version} value={v.version}>v{v.version} ({v.state})</option>)}</select></Field>
          <Field label={t('shadowReport.candidateVersion')} name="candidateVersion" error={error} hint={versionHint || undefined}><select value={candidate} onChange={(e) => setCandidate(e.target.value)} data-testid="cmp-candidate">{candidateChoice && !knownCandidate && <option value={candidateChoice} disabled>{candidateChoice}</option>}{versions.map((v) => <option key={v.version} value={v.version}>v{v.version} ({v.state})</option>)}</select></Field>
          <Field label={t('shadowReport.recentRealCalculations')} name="useRecent" error={error} hint={t('ui.0To200')}><input type="number" min="0" max="200" value={recent} onChange={(e) => setRecent(e.target.value)} /></Field>
        </div>
        <Field label={t('shadowReport.sampleCasesJsonList')} name="cases" error={error}><textarea name="cases" rows="6" className="mono" value={casesText} onChange={(e) => setCasesText(e.target.value)} data-testid="cmp-cases" /></Field>
        {error?.form && <p className="field-error" role="alert">{error.form}{error.correlationId && <>{' '}{t('shadowReport.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
        <ActionBar><button type="submit" className="btn btn-primary" disabled={compare.isPending || !knownCandidate || !baseline || baseline === candidate}>{compare.isPending ? t('shadowReport.comparing') : t('shadowReport.compare')}</button></ActionBar>
      </form>

      {r && (
        <section aria-labelledby="result-title" data-testid="cmp-result">
          <h2 id="result-title">v{r.baselineVersion}{' '}{t('shadowReport.againstV', { candidateVersion: r.candidateVersion ?? '' })}</h2>
          <KpiRow role="group" aria-label={t('shadowReport.summary')}>
            <Tile label={t('shadowReport.cases')} value={r.summary.cases} testId="cmp-cases-count" />
            <Tile label={t('shadowReport.identical2')} value={r.summary.identical} status="ok" testId="cmp-identical" />
            <Tile label={t('shadowReport.different')} value={r.summary.differing} status={r.summary.differing ? 'warn' : 'ok'} testId="cmp-differing" />
            <Tile label={t('shadowReport.errors')} value={r.summary.errors} status={r.summary.errors ? 'error' : 'ok'} />
            <Tile label={t('shadowReport.largestDifference')} value={r.summary.maxDifference} />
          </KpiRow>
          <div className="actions"><button type="button" className="btn" onClick={exportCsv}><Truncate text={t('shadowReport.exportCsv')} /></button></div>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('shadowReport.eachCaseWithThe')}</caption>
              <thead><tr><th className="num">{t('shadowReport.case')}</th><th>{t('shadowReport.inputs')}</th><th>{t('shadowReport.field')}</th><th className="num">v{r.baselineVersion}</th><th className="num">v{r.candidateVersion}</th><th className="num">{t('shadowReport.difference')}</th></tr></thead>
              <tbody>
                {r.results.map((x) => {
                  const inputs = Object.entries(x.inputs).map(([k, v]) => `${k}=${v}`).join(', ');
                  if (x.differences.length === 0) {
                    return (
                      <tr key={x.index} data-testid={`case-${x.index}`} className={x.baselineError || x.candidateError ? 'row-bad' : ''}>
                        <td data-label={t('shadowReport.case')} className="num">{x.index}</td><td data-label={t('shadowReport.inputs')}>{inputs}</td>
                        <td colSpan="4" data-label={t('operationsHealth.result')}>{x.baselineError || x.candidateError ? <span className="field-error">{x.baselineError ?? x.candidateError}</span> : <span className="chip chip-on">{t('shadowReport.identical')}</span>}</td>
                      </tr>
                    );
                  }
                  return x.differences.map((d, i) => (
                    <tr key={`${x.index}-${d.field}`} data-testid={`case-${x.index}`} className="row-bad">
                      <td data-label={t('shadowReport.case')} className="num">{i === 0 ? x.index : ''}</td><td data-label={t('shadowReport.inputs')}>{i === 0 ? inputs : ''}</td><td data-label={t('shadowReport.field')}><code>{d.field}</code></td>
                      <td data-label={`v${r.baselineVersion}`} className="num">{d.baseline}</td><td data-label={`v${r.candidateVersion}`} className="num">{d.candidate}</td><td data-label={t('shadowReport.difference')} className="num">{d.difference ?? '-'}</td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section aria-labelledby="live-title" className="card">
        <h2 id="live-title">{t('shadowReport.liveShadowResults')}{' '}{candidate ? `for v${candidate}` : ''}</h2>
        {knownCandidate && <QueryState query={live} what={t('ui.theLiveShadowResults')} permission="core.calc.view" />}
        {knownCandidate && live.data && (
          live.data.runs === 0 ? (
            <p className="muted" data-testid="live-empty">{t('shadowReport.nothingHasBeenCompared')}</p>
          ) : (
            <>
              <p data-testid="live-summary">{t('shadowReport.realCalculationSCompared', { runs: live.data.runs ?? '' })}{' '}<strong>{live.data.differing}</strong>{' '}{t('shadowReport.differ')}{live.data.errors ? `, ${live.data.errors} failed in the candidate` : ''}.</p>
              {live.data.latestDifferences.length > 0 && (
                <div className="table-wrap">
                  <table>
                    <caption className="sr-only">{t('shadowReport.latestDifferencesFoundOn')}</caption>
                    <thead><tr><th>{t('shadowReport.inputs')}</th><th>{t('shadowReport.activeVersion')}</th><th>{t('shadowReport.candidate')}</th></tr></thead>
                    <tbody>{live.data.latestDifferences.map((d) => <tr key={d.id}><td data-label={t('shadowReport.inputs')}>{Object.entries(d.inputs).map(([k, v]) => `${k}=${v}`).join(', ')}</td><td data-label={t('shadowReport.activeVersion')}><code>{JSON.stringify(d.baseline)}</code></td><td data-label={t('shadowReport.candidate')}><code>{d.candidateError ?? JSON.stringify(d.candidate)}</code></td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </>
          )
        )}
      </section>
    </section>
  );
}
