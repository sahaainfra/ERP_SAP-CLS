import { useT } from '../i18n/index.js';

export function Skeleton({ shape = 'line', rows = 1, label, testid }) {
  const t = useT('common');
  return <div role="status" aria-busy="true" aria-label={label ?? t('loading')} data-testid={testid} className="ui-placeholder">
    {Array.from({ length: rows }, (_, i) => <div key={i} className={`ui-placeholder-${shape}`} aria-hidden="true">
      {shape === 'table-row' ? <><span /><span /><span /></> : <span />}
      {(shape === 'card' || shape === 'kpi') && <span />}
    </div>)}
  </div>;
}
export default Skeleton;
