// PACK-48: per-spec data. The E2E run shares one throw-away database per run (per CI shard), so a spec that writes into company 1 can
// change what a later spec sees. A spec that owns its data makes a company of its own here and works only in it; 205 specs already
// do this inline. `node scripts/e2e_isolation_audit.mjs` lists the specs that still use the shared company.
const header = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `fx-${Date.now()}-${Math.random().toString(36).slice(2)}` });

/** A new company for this spec (code made unique per run and project) and the headers of a person in it. */
export async function isolatedCompany(request, prefix, info) {
  const code = `${prefix}${(info?.project?.name ?? 'x').slice(0, 1).toUpperCase()}${Date.now().toString(36).slice(-5).toUpperCase()}`.slice(0, 20);
  const res = await request.post('/api/v1/iam/org/companies', { headers: header('SYSADM', 1, 'e2e-fixture'), data: { code, legalName: `${code} Infra Pvt Ltd`, shortName: code.slice(0, 20) } });
  if (!res.ok()) throw new Error(`The company for the spec could not be made: ${res.status()} ${await res.text()}`);
  const id = (await res.json()).data.id;
  return { id, code, headers: (roles = 'SYSADM', user = `${prefix.toLowerCase()}-user`) => header(roles, id, user), identity: (roles = 'SYSADM', user = `${prefix.toLowerCase()}-user`) => ({ user, roles, company: String(id) }) };
}

/** Complete initial setup so page sweeps can open business routes without an onboarding redirect. */
export async function configureCompany(request, company) {
  const path = '/api/v1/core/company-settings';
  const headers = () => company.headers('SYSADM', 'e2e-setup');
  const current = await request.get(path, { headers: headers() });
  const version = current.ok() ? (await current.json()).data?.version : undefined;
  const data = { legalName: `${company.code} Infra Pvt Ltd`, reason: 'initial set-up', version };
  const saved = await request.put(path, { headers: headers(), data });
  if (!saved.ok()) throw new Error(`Could not configure ${company.code}: ${saved.status()} ${await saved.text()}`);
}
