import { useT } from '../../../platform/i18n/index.js';
// "Show calculation" (FR-04): how a computed value came about, step by step, with the formula version that produced it.
export function TraceView({ trace }) {
  const t = useT('plat');
  return (
    <div className="trace" data-testid="trace">
      <p>
        <strong><code>{trace.formula.code}</code></strong>{' '}{t('traceView.version')}{' '}<strong data-testid="trace-version">{trace.formula.version}</strong>
        {trace.formula.description ? ` - ${trace.formula.description}` : ''}
      </p>
      <p className="muted small">{t('traceView.rounding')}{' '}{trace.policy === 'bankers' ? t('traceView.bankerSHalfEven') : trace.policy === 'down' ? t('traceView.down') : trace.policy === 'up' ? t('traceView.up') : t('traceView.halfUp')}{t('traceView.everyValueIsAn')}</p>
      <h4>{t('traceView.inputs')}</h4>
      <div className="table-wrap">
        <table>
          <caption className="sr-only">{t('traceView.inputsOfTheCalculation')}</caption>
          <thead><tr><th>{t('traceView.input')}</th><th className="num">{t('traceView.value')}</th></tr></thead>
          <tbody>{Object.entries(trace.inputs).map(([k, v]) => <tr key={k}><td data-label={t('traceView.input')}><code>{k}</code></td><td data-label={t('traceView.value')} className="num">{v}</td></tr>)}</tbody>
        </table>
      </div>
      <h4>{t('traceView.steps')}</h4>
      <div className="table-wrap">
        <table>
          <caption className="sr-only">{t('traceView.stepsOfTheCalculation')}</caption>
          <thead><tr><th>{t('traceView.step')}</th><th>{t('traceView.formula')}</th><th className="num">{t('traceView.value')}</th></tr></thead>
          <tbody>{trace.steps.map((s) => <tr key={s.name}><td data-label={t('traceView.step')}><code>{s.name}</code></td><td data-label={t('traceView.formula')}><code>{s.formula}</code></td><td data-label={t('traceView.value')} className="num">{s.value}</td></tr>)}</tbody>
        </table>
      </div>
      {trace.rounding.length > 0 && (
        <>
          <h4>{t('traceView.roundedAtTheEnd')}</h4>
          <ul className="plain">{trace.rounding.map((r) => <li key={r.name}><code>{r.name}</code>: {r.from}{' '}{t('traceView.becomes')}{' '}<strong>{r.to}</strong> ({r.mode.toLowerCase().replace('_', ' ')}, {r.places}{' '}{t('traceView.places')}</li>)}</ul>
        </>
      )}
      <h4>{t('traceView.result')}</h4>
      <ul className="plain">{Object.entries(trace.outputs).map(([k, v]) => <li key={k}><code>{k}</code> = <strong>{v}</strong></li>)}</ul>
    </div>
  );
}
