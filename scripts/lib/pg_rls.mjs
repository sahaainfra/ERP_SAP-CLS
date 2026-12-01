// PACK-55: row-level security by company as defence in depth (ADR-810), for a later cut-over; not applied by the baseline.
// Every table with a company_id column gets a policy: a row is visible and writable when its company is the one the transaction set
// (`SET LOCAL erp.company_id = '<id>'`), and rows of no company (shared master data) stay visible. It binds a role that does not own
// the tables (the application's login role, here erp_app): the owner and superusers bypass it, so migrations and the copy are unaffected.
// Without the setting, a session of that role sees only the shared rows: forgetting to set it fails closed.

/** The statements that turn the policies on for the tables of `schema` that have a company_id. */
export async function rlsStatements(q, schema, { role = 'erp_app' } = {}) {
  const tables = (await q.query(
    "SELECT table_name FROM information_schema.columns WHERE table_schema = $1 AND column_name = 'company_id' AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE') ORDER BY table_name",
    [schema],
  )).rows.map((r) => r.table_name);
  const cond = "company_id IS NULL OR company_id = NULLIF(current_setting('erp.company_id', true), '')::bigint";
  const st = [];
  for (const t of tables) {
    st.push(`ALTER TABLE ${schema}."${t}" ENABLE ROW LEVEL SECURITY`);
    st.push(`DROP POLICY IF EXISTS company_isolation ON ${schema}."${t}"`);
    st.push(`CREATE POLICY company_isolation ON ${schema}."${t}" TO ${role} USING (${cond}) WITH CHECK (${cond})`);
  }
  return { tables, statements: st };
}
