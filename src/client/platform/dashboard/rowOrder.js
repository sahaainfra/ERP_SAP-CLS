// Widget feeds are snapshots. Order just the returned rows without mutating the query cache.
const fields = {
  label: r => r.title ?? r.label,
  due: r => r.due,
  date: r => r.createdAt ?? r.date ?? r.at,
  value: r => r.amount ?? r.value,
};
const present = v => v !== undefined && v !== null && v !== '';
const read = (key, row) => {
  const v = fields[key](row);
  if (!present(v)) return null;
  if (key === 'label') return String(v);
  const n = key === 'value' ? Number(v) : Date.parse(v);
  return Number.isFinite(n) ? n : null;
};

export function sortFields(rows) {
  return Object.keys(fields).filter(key => rows.filter(r => read(key, r) !== null).length > 1);
}

export function orderedRows(rows, order, locale) {
  const [key, direction] = order.split('.');
  if (!Object.hasOwn(fields, key)) return rows;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return [...rows].sort((a, b) => {
    const x = read(key, a);
    const y = read(key, b);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return (direction === 'desc' ? -1 : 1) * (key === 'label' ? collator.compare(x, y) : x - y);
  });
}
