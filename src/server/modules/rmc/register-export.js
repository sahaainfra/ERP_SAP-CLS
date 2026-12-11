import { countList, runList } from '../../platform/list/index.js';

export function registerExport(db, list, req, permission, options) {
  return {
    title: list.label, permission,
    columns: Object.entries(list.columns).map(([key, column]) => ({ key, label: column.label, type: column.type })),
    count: () => countList(db, list, req, options),
    rows: () => runList(db, list, req, { ...options, limit: null }).data,
    describe: () => [req.q, ...req.filters.map(f => [f.key, f.op, f.raw].join(' '))].filter(Boolean).join(', '),
  };
}
