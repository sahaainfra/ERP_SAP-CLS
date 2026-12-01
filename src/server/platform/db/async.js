// PACK-54: the engine-neutral, asynchronous data access layer (ADR-809). Code written against it runs on SQLite (the production engine today,
// node:sqlite under the hood) and on PostgreSQL (pg), chosen by DB_ENGINE; nothing changes for the modules that still use `db.prepare`.
//
//   const adb = asyncDbOf(db);                       // the layer over the application's database
//   await adb.many('SELECT * FROM t WHERE company_id = ?', [c]);
//   await adb.one('SELECT ...', [...]);              // the first row or null
//   const { changes, rows } = await adb.query('UPDATE ... RETURNING id', [...]);
//   await adb.tx(async (t) => { await t.query(...); });  // all or nothing; nested calls are savepoints
//
// The SQL is the subset both engines read alike: `?` placeholders (numbered for PostgreSQL here), INSERT ... RETURNING id for new ids
// (never lastInsertRowid), ON CONFLICT ... DO NOTHING (never INSERT OR IGNORE), times and dates as ISO text written by the code (never
// strftime/datetime in SQL), no json_extract, no PRAGMA. scripts/db_inventory.mjs counts what the rest of the code still uses.
// SQLite and a transaction: statements run synchronously, so the body of tx() must await only this layer (a timer or a network call inside it
// would let another request's statements in); PostgreSQL gives the transaction its own connection.

/** `?` placeholders to PostgreSQL's numbered ones; a `?` inside a quoted string literal is left alone. */
export function toPg(sql) {
  let n = 0; let out = ''; let quoted = false;
  for (const ch of sql) {
    if (ch === "'") quoted = !quoted;
    if (ch === '?' && !quoted) { n += 1; out += `$${n}`; } else out += ch;
  }
  return out;
}

/**
 * The layer over a node:sqlite DatabaseSync. One connection serves every request, so a transaction holds a gate: calls made through
 * the layer by other requests while it is open wait for it to finish rather than run inside it (the transaction's own calls go
 * through the handle tx() passes to its body). Code still on `db.prepare` runs whole within one turn of the event loop and cannot
 * land inside an open transaction as long as the body awaits only this layer.
 */
export function sqliteDriver(db) {
  let gate = null; // the promise of the open top-level transaction
  const run = (sql, params = []) => {
    const st = db.prepare(sql);
    if (st.columns().length) { const rows = st.all(...params); return { rows, changes: rows.length }; }
    const r = st.run(...params); return { rows: [], changes: Number(r.changes) };
  };
  const handle = (inTx, depth) => {
    const exec = async (sql, params) => {
      if (!inTx) while (gate) await gate.catch(() => {}); // re-checked after every wait, and the statement runs in the same step
      return run(sql, params);
    };
    const api = {
      engine: 'sqlite',
      query: exec,
      many: async (sql, params) => (await exec(sql, params)).rows,
      one: async (sql, params) => (await exec(sql, params)).rows[0] ?? null,
      async tx(fn) {
        if (inTx) {
          const sp = `adb_${depth}`; db.exec(`SAVEPOINT ${sp}`);
          try { const r = await fn(handle(true, depth + 1)); db.exec(`RELEASE ${sp}`); return r; }
          catch (e) { db.exec(`ROLLBACK TO ${sp}; RELEASE ${sp}`); throw e; }
        }
        while (gate) await gate.catch(() => {}); // the check and the taking of the gate below run in one step: no other caller slips between
        const p = (async () => {
          // inside a transaction opened by code still on db.prepare (a test, a migration): join it with a savepoint
          const joined = db.isTransaction;
          db.exec(joined ? 'SAVEPOINT adb_0' : 'BEGIN IMMEDIATE');
          try { const r = await fn(handle(true, 1)); db.exec(joined ? 'RELEASE adb_0' : 'COMMIT'); return r; }
          catch (e) { db.exec(joined ? 'ROLLBACK TO adb_0; RELEASE adb_0' : 'ROLLBACK'); throw e; }
        })();
        gate = p;
        try { return await p; } finally { if (gate === p) gate = null; }
      },
      lock: async () => {}, // SQLite has one writer at a time already
      close: async () => {},
    };
    return api;
  };
  return handle(false, 0);
}

/** The layer over a pg Pool (or a client inside a transaction). */
export function postgresDriver(pool) {
  const wrap = (q, inTx, depth = 0) => {
    const query = async (sql, params = []) => { const r = await q.query(toPg(sql), params); return { rows: r.rows, changes: r.rowCount ?? 0 }; };
    const api = {
      engine: 'postgres',
      query,
      many: async (sql, params) => (await query(sql, params)).rows,
      one: async (sql, params) => (await query(sql, params)).rows[0] ?? null,
      async tx(fn) {
        if (inTx) {
          const sp = `adb_${depth}`; await q.query(`SAVEPOINT ${sp}`);
          try { const r = await fn(wrap(q, true, depth + 1)); await q.query(`RELEASE SAVEPOINT ${sp}`); return r; }
          catch (e) { await q.query(`ROLLBACK TO SAVEPOINT ${sp}`); throw e; }
        }
        const client = await pool.connect();
        try { await client.query('BEGIN'); const r = await fn(wrap(client, true, 1)); await client.query('COMMIT'); return r; }
        catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
        finally { client.release(); }
      },
      /** A lock held to the end of the transaction (the audit chain takes one, so two transactions never pick the same sequence number). */
      lock: async (key) => { await q.query('SELECT pg_advisory_xact_lock($1)', [key]); },
      close: async () => { if (!inTx) await pool.end(); },
    };
    return api;
  };
  return wrap(pool, false);
}

/** A PostgreSQL pool with the numbers ERP code expects: BIGINT and COUNT(*) as JavaScript numbers (ids and counts stay below 2^53). */
export async function postgresPool(url, { schema = null, max = Number(process.env.DB_POOL_MAX ?? 10) } = {}) {
  const pg = (await import('pg')).default;
  pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v))); // int8
  return new pg.Pool({ connectionString: url, max, ...(schema ? { options: `-c search_path=${schema},public` } : {}) });
}

const layers = new WeakMap();
/** The async layer of the application's database (SQLite today); a PostgreSQL layer is made with postgresDriver(await postgresPool(url)). */
export function asyncDbOf(db) {
  if (!layers.has(db)) layers.set(db, sqliteDriver(db));
  return layers.get(db);
}
