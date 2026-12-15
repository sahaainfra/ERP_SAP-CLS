import Truncate from '../../platform/design/Truncate.jsx';
import { readAt } from './hrAddress.js';

// P231-P240: "Read on dd-Mon-yyyy at HH:MM" (India time) of the data a page shows, with the button that reads it again. `t` is the page's translator; `keys` names its three texts
// (the text takes {at} and {time}).
/** @param {{ query: { dataUpdatedAt: number, isFetching: boolean, refetch: () => unknown }, t: (k: string, v?: object) => string, keys?: [string, string, string], testid: string }} props */
export default function AsOf({ query, t, keys = ['cls.readAt', 'cls.refresh', 'cls.refreshing'], testid }) {
  if (!query.dataUpdatedAt) return null;
  const [said, again, busy] = keys;
  return (
    <p className="muted small hr-asof hr-said" data-testid={testid}>
      <span>{t(said, readAt(query.dataUpdatedAt))}</span>
      <button type="button" className="btn btn-small" onClick={() => query.refetch()} disabled={query.isFetching} data-testid={`${testid}-refresh`}><Truncate text={query.isFetching ? t(busy) : t(again)} /></button>
    </p>
  );
}
