// PACK-55: the checksums shared by the copy to PostgreSQL (scripts/pg_migrate_data.mjs) and the copy back (scripts/pg_to_sqlite.mjs, D-921).
// A table's checksum is the sum, modulo 2^64, of each row's SHA-256 over canonical values: order-independent, so the two engines need not
// read rows in the same order, and the same for a value whichever side it comes from.
import { createHash } from 'node:crypto';

export const MOD = 1n << 64n;
const canon = (v) => {
  if (v === null || v === undefined) return '\u0000';
  if (v instanceof Uint8Array) return `x${Buffer.from(v).toString('hex')}`;
  if (typeof v === 'bigint' || typeof v === 'number') return `n${String(v)}`;
  if (typeof v === 'boolean') return `n${v ? 1 : 0}`;
  return `s${v}`;
};
export const rowHash = (vals) => BigInt(`0x${createHash('sha256').update(vals.map(canon).join('\u0001')).digest('hex').slice(0, 16)}`);
export const numericType = (t) => ['bigint', 'integer', 'smallint', 'double precision', 'numeric', 'real'].includes(t);

/** A SQLite value as PostgreSQL will hand it back for a column of that type. */
export function fromSqlite(v, type) {
  if (v === null || v === undefined) return null;
  if (numericType(type)) {
    if (typeof v === 'string' && /^-?\d+$/.test(v)) return BigInt(v);
    if (typeof v === 'string' && /^-?\d+\.\d+$/.test(v)) return Number(v);
    if (typeof v === 'number' && Number.isInteger(v) && type === 'bigint') return BigInt(v);
    return v;
  }
  if (type === 'bytea') return v;
  if (typeof v === 'bigint' || typeof v === 'number') return String(v);
  if (v instanceof Uint8Array) return Buffer.from(v).toString('utf8');
  return v;
}

/** A PostgreSQL value (read with int8 as text) in the same canonical form. */
export function fromPg(v, type) {
  if (v === null || v === undefined) return null;
  if (type === 'bigint') return BigInt(v);
  if (type === 'numeric') return /^-?\d+$/.test(v) ? BigInt(v) : Number(v);
  return v;
}

/** The columns of every table of a schema: Map(table -> Map(column -> { type, generated, identity })). */
export async function pgColumns(client, schema) {
  const out = new Map();
  for (const r of (await client.query('SELECT table_name, column_name, data_type, is_generated, is_identity FROM information_schema.columns WHERE table_schema = $1 ORDER BY ordinal_position', [schema])).rows) {
    if (!out.has(r.table_name)) out.set(r.table_name, new Map());
    out.get(r.table_name).set(r.column_name, { type: r.data_type, generated: r.is_generated === 'ALWAYS', identity: r.is_identity === 'YES' });
  }
  return out;
}
export const copyColumns = (types) => [...types.entries()].filter(([, c]) => !c.generated).map(([n]) => n);

/** A table's count and checksum on PostgreSQL, read through a cursor 5,000 rows at a time (D-922). The client must not be in a transaction. */
export async function pgChecksum(client, table, types) {
  const cols = copyColumns(types);
  let sum = 0n; let count = 0;
  await client.query('BEGIN');
  try {
    await client.query(`DECLARE verify_rows NO SCROLL CURSOR FOR SELECT ${cols.map((c) => `"${c}"`).join(', ')} FROM "${table}"`);
    for (;;) {
      const r = await client.query('FETCH 5000 FROM verify_rows');
      for (const x of r.rows) sum = (sum + rowHash(cols.map((c) => fromPg(x[c], types.get(c).type)))) % MOD;
      count += r.rowCount;
      if (r.rowCount < 5000) break;
    }
    await client.query('CLOSE verify_rows');
  } finally { await client.query('COMMIT'); }
  return { rows: count, checksum: sum.toString(16) };
}

/** The same on a SQLite table, each value read as PostgreSQL would return it for that column's type. */
export function sqliteChecksum(db, table, types) {
  const cols = copyColumns(types);
  const st = db.prepare(`SELECT ${cols.map((c) => `"${c}"`).join(', ')} FROM "${table}"`);
  st.setReadBigInts(true);
  let sum = 0n; let count = 0;
  for (const r of st.iterate()) { sum = (sum + rowHash(cols.map((c) => fromSqlite(r[c], types.get(c).type)))) % MOD; count += 1; }
  return { rows: count, checksum: sum.toString(16) };
}
